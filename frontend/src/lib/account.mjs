export async function loadAccount(
  apiBase,
  { headers = {}, signal, migration, userId },
) {
  async function request(path, options) {
    const response = await fetch(`${apiBase}/api/${path}`, {
      headers,
      signal,
      ...options,
    });
    if (!response.ok) {
      throw new Error(`Account sync failed (${path}, ${response.status})`);
    }
    return response.json();
  }

  // 데이터 API는 만료된 토큰도 게스트로 처리하므로 계정을 먼저 확인한다.
  if (userId || headers.Authorization) {
    const { user } = await request("auth/me");
    if (!userId || user?.id !== userId) throw new Error("Account mismatch");
  }

  // 이관에 실패하면 서버의 빈 목록으로 로컬 데이터를 덮어쓰지 않는다.
  if (
    migration &&
    (Object.keys(migration.entries).length || migration.vocab.length)
  ) {
    await request("sync/migrate", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(migration),
    });
  }

  const [{ entries }, { items }] = await Promise.all([
    request("diaries"),
    request("vocab"),
  ]);
  if (
    !entries ||
    typeof entries !== "object" ||
    Array.isArray(entries) ||
    !Array.isArray(items)
  ) {
    throw new Error("Invalid account data");
  }
  return { entries, vocab: items };
}
