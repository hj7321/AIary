// Render 무료 플랜은 15분간 요청이 없으면 잠들고, 깨어나는 데 약 1분이 걸린다.
const PROBE_MS = 1000;
const SLOW_MS = 3000;
const AWAKE_MS = 10 * 60 * 1000;
const AWAKE_TIMEOUT_MS = 20000;
const WAKE_TIMEOUT_MS = 90000;

// 서버가 아직 뜨지 않았을 때 게이트웨이가 대신 돌려주는 응답이다.
const GATEWAY_ERRORS = [502, 503, 504];

const slow = new Set();
const listeners = new Set();
let awakeUntil = 0;
let probing = false;

function emit() {
  for (const listener of listeners) listener();
}

function markAwake() {
  awakeUntil = Date.now() + AWAKE_MS;
  // 응답이 하나라도 오면 나머지는 서버를 깨우는 중이 아니라 처리 중인 요청이다.
  slow.clear();
  emit();
}

// AI 첨삭처럼 원래 오래 걸리는 요청과 서버가 깨어나는 중인 상황을 구분한다.
async function probe(url) {
  if (probing || Date.now() < awakeUntil) return;
  probing = true;
  try {
    const response = await fetch(new URL("/api/health", url), {
      cache: "no-store",
      signal: AbortSignal.timeout(WAKE_TIMEOUT_MS),
    });
    if (!GATEWAY_ERRORS.includes(response.status)) markAwake();
  } catch {
    // 원래 요청이 실패를 알린다.
  } finally {
    probing = false;
  }
}

export function subscribeWaking(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isWaking() {
  return slow.size > 0;
}

export function requestTimeout() {
  return Date.now() < awakeUntil ? AWAKE_TIMEOUT_MS : WAKE_TIMEOUT_MS;
}

// fetch와 같지만, 잠든 서버의 응답이 늦어지면 isWaking()이 true가 된다.
export async function wakeFetch(url, options) {
  const id = Symbol();
  const probeTimer = setTimeout(() => probe(url), PROBE_MS);
  const slowTimer = setTimeout(() => {
    if (Date.now() < awakeUntil) return;
    slow.add(id);
    emit();
  }, SLOW_MS);
  try {
    const response = await fetch(url, options);
    if (!GATEWAY_ERRORS.includes(response.status)) markAwake();
    return response;
  } finally {
    clearTimeout(probeTimer);
    clearTimeout(slowTimer);
    if (slow.delete(id)) emit();
  }
}
