import { requestTimeout, wakeFetch } from "./serverWake.mjs";

export class RequestError extends Error {
  constructor(message, status, current) {
    super(message);
    this.status = status;
    this.current = current;
  }
}

// One client per signed-in session. Never pick up another tab's token mid-request.
export function createClient(apiBase, { token, signal, onExpired }) {
  return async (path, { method = "GET", body, timeout = requestTimeout() } = {}) => {
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    if (body !== undefined) headers["Content-Type"] = "application/json";

    let response;
    try {
      signal.throwIfAborted();
      response = await wakeFetch(`${apiBase}/api/${path}`, {
        method,
        headers,
        cache: "no-store",
        body: JSON.stringify(body),
        signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
      });
    } catch {
      throw new RequestError("서버에 연결하지 못했어요. 연결을 확인하고 다시 시도해 주세요.");
    }
    const json = await response.json().catch(() => null);
    signal.throwIfAborted();
    if (response.status === 401) {
      onExpired();
      throw new RequestError("로그인이 만료됐어요. 다시 로그인해 주세요.", 401);
    }
    if (!response.ok) {
      const message = response.status === 409
        ? "다른 곳에서 일기가 변경됐어요. 두 원고를 확인해 주세요."
        : response.status === 413
          ? "저장할 내용이 너무 커요. 분량을 줄여 주세요."
          : "서버에서 요청을 처리하지 못했어요. 다시 시도해 주세요.";
      throw new RequestError(message, response.status, json?.current);
    }

    const ai = path === "diary/analyze" || path === "vocab/translate";
    if (!json || (ai && (json.status !== "success" || !json.data)) ||
        (!ai && method !== "GET" && json.ok !== true)) {
      throw new RequestError("서버 응답을 확인하지 못했어요. 다시 시도해 주세요.");
    }
    return json;
  };
}

export async function loadAccount(request, userId, readMigration) {
  if (!userId) throw new RequestError("로그인이 필요해요.", 401);
  const { user } = await request("auth/me");
  if (user?.id !== userId) throw new RequestError("계정이 일치하지 않아요. 다시 로그인해 주세요.", 401);

  const migration = readMigration?.();
  if (migration && (Object.keys(migration.entries).length || migration.vocab.length)) {
    await request("sync/migrate", { method: "POST", body: migration });
  }
  const [{ entries }, { items }] = await Promise.all([
    request("diaries"),
    request("vocab"),
  ]);
  if (!entries || typeof entries !== "object" || Array.isArray(entries) ||
      !Array.isArray(items) || items.some(item => !item?.phrase) ||
      Object.values(entries).some(entry => !entry || typeof entry.content !== "string" ||
        !Number.isSafeInteger(entry.revision) || !Array.isArray(entry.history))) {
    throw new RequestError("기록을 확인하지 못했어요. 다시 시도해 주세요.");
  }
  return { entries, vocab: items };
}
