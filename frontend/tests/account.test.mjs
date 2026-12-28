import assert from "node:assert/strict";
import test from "node:test";
import { createClient, loadAccount } from "../src/lib/account.mjs";

const api = "https://example.test";
const entry = { title: "Draft", content: "Hello", history: [], revision: 0 };
const cache = { entries: { today: entry }, vocab: [] };

function client(overrides = {}) {
  return createClient(api, {
    token: "test-token",
    signal: new AbortController().signal,
    onExpired: () => {},
    ...overrides,
  });
}

function reply(url, overrides = {}) {
  const path = url.slice(`${api}/api/`.length);
  return Response.json({
    "auth/me": { user: { id: "test-user" } },
    "sync/migrate": { ok: true },
    diaries: { entries: cache.entries },
    vocab: { items: [] },
    ...overrides,
  }[path]);
}

test("a failed sync can be retried", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw new TypeError("Failed to fetch");
  });
  await assert.rejects(loadAccount(client(), "test-user"), /연결하지 못했어요/);
  fetch.mock.mockImplementation(async (url) => reply(url));
  assert.deepEqual(await loadAccount(client(), "test-user"), cache);
  assert.ok(fetch.mock.calls.every(({ arguments: [, options] }) => options.method === "GET"));
});

test("failed migration stops before empty server data can replace local data", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (url) =>
    url.endsWith("/migrate") ? Response.json({}, { status: 503 }) : reply(url),
  );
  await assert.rejects(loadAccount(client(), "test-user", () => cache), { status: 503 });
  assert.deepEqual(
    fetch.mock.calls.map(({ arguments: [url] }) => url),
    [`${api}/api/auth/me`, `${api}/api/sync/migrate`],
  );
});

test("migration uploads the cached entries", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (url) => reply(url));
  await loadAccount(client(), "test-user", () => cache);
  const { body, headers } = fetch.mock.calls[1].arguments[1];
  assert.deepEqual(JSON.parse(body), cache);
  assert.equal(headers["Content-Type"], "application/json");
});

test("migration is read after the server answers, not before", async (t) => {
  let answered = false;
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url.endsWith("/auth/me")) answered = true;
    return reply(url);
  });
  await loadAccount(client(), "test-user", () => {
    assert.equal(answered, true);
    return null;
  });
});

test("one invalid list prevents applying a partial account snapshot", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => reply(url, { vocab: { items: null } }));
  await assert.rejects(loadAccount(client(), "test-user"), /기록을 확인하지 못했어요/);
});

test("an expired login cannot upload a private cache", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({}, { status: 401 }));
  const onExpired = t.mock.fn();
  await assert.rejects(loadAccount(client({ onExpired }), "test-user", () => cache), { status: 401 });
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(onExpired.mock.callCount(), 1);
});
