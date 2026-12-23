import assert from "node:assert/strict";
import test from "node:test";
import { loadAccount } from "../src/lib/account.mjs";

const api = "https://example.test";
const cache = { entries: { today: { title: "Draft" } }, vocab: [] };

test("a failed guest sync can be retried without posting the cache", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw new TypeError("Failed to fetch");
  });
  await assert.rejects(loadAccount(api, {}), /Failed to fetch/);
  fetch.mock.mockImplementation(async (url) =>
    Response.json(url.endsWith("/diaries") ? { entries: cache.entries } : { items: [] }),
  );
  assert.deepEqual(await loadAccount(api, {}), cache);
  assert.ok(fetch.mock.calls.every(({ arguments: [, options] }) => !options.method));
});

test("failed migration stops before empty server data can replace local data", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: "Unavailable" }, { status: 503 }),
  );
  await assert.rejects(loadAccount(api, { migration: cache }), /503/);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(fetch.mock.calls[0].arguments[0], api + "/api/sync/migrate");
});

test("one invalid list prevents applying a partial account snapshot", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) =>
    Response.json(url.endsWith("/diaries") ? { entries: {} } : { items: null }),
  );
  await assert.rejects(loadAccount(api, {}), /Invalid account data/);
});

test("an expired login cannot upload a private cache as a guest", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({}, { status: 401 }),
  );
  await assert.rejects(
    loadAccount(api, {
      userId: "test-user",
      headers: { Authorization: "Bearer expired" },
      migration: cache,
    }),
    /401/,
  );
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(fetch.mock.calls[0].arguments[0], api + "/api/auth/me");
});
