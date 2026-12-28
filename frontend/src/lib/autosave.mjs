// 아직 서버에 저장하지 못한 일기를 날짜별로 보관하고, 입력이 멈추면 차례로 보낸다.
// 기록 하나는 { entry, base, sent }이다.
//   entry: 저장할 일기. null이면 삭제한다.
//   base:  고치기 전 서버에 있던 글. 다른 기기에서 바뀌었는지 비교할 때 쓴다.
//   sent:  마지막으로 보낸 글. 응답만 끊겼을 때 내 글을 충돌로 보지 않게 한다.
const SAVE_DELAY_MS = 1000;

function text(entry) {
  return { title: entry?.title || "", content: entry?.content || "" };
}

function sameText(a, b) {
  const left = text(a);
  const right = text(b);
  return left.title === right.title && left.content === right.content;
}

export function isBlank(entry) {
  const { title, content } = text(entry);
  return !title.trim() && !content.trim() &&
    !entry?.history?.length && !entry?.publication;
}

function recordId(record) {
  return record?.id ?? record?.createdAt;
}

// 두 기기에서 받은 첨삭을 모두 남긴다.
function mergeHistory(local = [], server = []) {
  const ids = new Set(local.map(recordId));
  return [...local, ...server.filter((record) => !ids.has(recordId(record)))]
    .sort((a, b) => String(b?.createdAt || "").localeCompare(String(a?.createdAt || "")));
}

// 서버 기록 위에 저장하지 못한 글을 얹는다. 양쪽이 모두 바뀐 날짜는 덮어쓰지 않고
// conflicts에 서버 글을 담아 사용자가 고르게 한다.
export function mergeUnsaved(serverEntries, unsaved) {
  const entries = { ...serverEntries };
  const remaining = {};
  const conflicts = {};

  for (const [date, record] of Object.entries(unsaved)) {
    const server = serverEntries[date];
    const { entry } = record;
    const unchanged = !server || sameText(server, record.base) ||
      Boolean(record.sent && sameText(server, record.sent));

    if (!entry) {
      // 다른 곳에서 고치거나 게시한 일기는 예전 삭제 요청으로 지우지 않는다.
      if (!server || !unchanged || server.publication) continue;
      delete entries[date];
      remaining[date] = record;
      continue;
    }

    const history = mergeHistory(entry.history, server?.history);
    const merged = { ...server, ...text(entry), history };
    const emptied = !merged.title.trim() && !merged.content.trim();
    if (emptied && !unchanged) continue;
    if (isBlank(merged)) {
      delete entries[date];
      if (server) remaining[date] = { ...record, entry: null };
      continue;
    }

    entries[date] = merged;
    if (server && sameText(server, entry) && history.length === server.history?.length) continue;
    remaining[date] = { ...record, entry: { ...text(entry), history } };
    if (!unchanged && !sameText(server, entry)) conflicts[date] = server;
  }
  return { entries, unsaved: remaining, conflicts };
}

const stores = new Map();

// 저장 공간이 가득 차도 이 탭에서는 계속 서버로 보낼 수 있게 메모리에 남긴다.
export function unsavedStore(key) {
  if (!stores.has(key)) {
    let memory = null;
    stores.set(key, {
      read() {
        if (memory) return memory;
        try {
          return JSON.parse(localStorage.getItem(key)) || {};
        } catch {
          return {};
        }
      },
      write(records) {
        try {
          if (Object.keys(records).length) localStorage.setItem(key, JSON.stringify(records));
          else localStorage.removeItem(key);
          memory = null;
        } catch {
          memory = records;
        }
      },
    });
  }
  return stores.get(key);
}

export function recordEdit(store, date, entry, previous) {
  const records = store.read();
  const base = records[date] ? records[date].base : previous ? text(previous) : null;
  store.write({ ...records, [date]: { ...records[date], entry, base } });
}

function forget(store, date) {
  const records = { ...store.read() };
  delete records[date];
  store.write(records);
}

// 로그인한 계정 하나를 맡는다. 요청을 한 번에 하나씩 보내 늦게 도착한 예전 글이
// 새 글을 덮어쓰지 않게 한다.
export function createAutosave({
  userId, store, request, held = [], onState = () => {}, delay = SAVE_DELAY_MS,
}) {
  const waiting = new Map();
  const holding = new Set(held);
  let queue = Promise.resolve();
  let queued = 0;
  let stopped = false;
  const failures = new Map();

  function report() {
    const busy = queued > 0 || waiting.size > 0;
    onState(busy ? { status: "saving" }
      : failures.size ? { status: "failed", message: [...failures.values()].at(-1) }
        : { status: "saved" });
  }

  async function push(date) {
    const record = store.read()[date];
    if (!record || holding.has(date)) return;
    const { entry } = record;
    store.write({ ...store.read(), [date]: { ...record, sent: text(entry) } });
    const path = `diaries/${encodeURIComponent(date)}`;
    await request(path, entry ? { method: "PUT", body: entry } : { method: "DELETE" });

    const records = store.read();
    const latest = records[date];
    if (!latest) return;
    if (JSON.stringify(latest.entry) === JSON.stringify(entry)) forget(store, date);
    // 보내는 동안 더 쓴 글은 방금 저장한 글을 기준으로 다시 보낸다.
    else store.write({ ...records, [date]: { ...latest, base: text(entry) } });
  }

  function enqueue(date) {
    clearTimeout(waiting.get(date));
    waiting.delete(date);
    queued += 1;
    queue = queue
      .then(() => push(date))
      .then(() => { failures.delete(date); }, (err) => { failures.set(date, err.message); })
      .then(() => { queued -= 1; report(); });
  }

  function schedule(date, wait = delay) {
    if (stopped || holding.has(date)) return;
    clearTimeout(waiting.get(date));
    waiting.set(date, setTimeout(() => enqueue(date), wait));
    report();
  }

  function flush() {
    for (const date of [...waiting.keys()]) enqueue(date);
    return queue;
  }

  return {
    userId,
    schedule,
    flush,
    // 저장하지 못하고 남은 글을 모두 다시 보낸다.
    retry() {
      for (const date of Object.keys(store.read())) schedule(date, 0);
    },
    // 남은 글을 보낸 뒤 더 받지 않는다. 이후의 글은 store에 남아 다음 동기화가 보낸다.
    stop() {
      const done = flush();
      stopped = true;
      return done;
    },
    // 이미 다른 요청으로 처리한 날짜의 남은 저장을 버린다.
    drop(date) {
      clearTimeout(waiting.get(date));
      waiting.delete(date);
      failures.delete(date);
      forget(store, date);
      report();
    },
    // 충돌한 날짜에서 내 글을 고르면 서버 글을 기준으로 다시 저장한다.
    keepMine(date, server) {
      holding.delete(date);
      const records = store.read();
      if (records[date]) store.write({ ...records, [date]: { ...records[date], base: text(server) } });
      schedule(date, 0);
    },
    keepServer(date) {
      holding.delete(date);
      forget(store, date);
    },
  };
}
