import assert from "node:assert/strict";
import test from "node:test";

const settle = () => new Promise((resolve) => setImmediate(resolve));

// 모듈이 상태를 갖고 있어 테스트마다 새로 불러온다.
async function setup(t) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  const pending = [];
  const probes = [];
  t.mock.method(globalThis, "fetch", (url) =>
    new Promise((resolve, reject) => {
      const isProbe = String(url).endsWith("/api/health");
      (isProbe ? probes : pending).push({ resolve, reject });
    }),
  );
  const wake = await import(`../src/lib/serverWake.mjs?${encodeURIComponent(t.name)}`);
  return { ...wake, pending, probes, tick: (ms) => t.mock.timers.tick(ms) };
}

test("a slow first request shows the notice until the server answers", async (t) => {
  const { wakeFetch, isWaking, requestTimeout, subscribeWaking, pending, tick } = await setup(t);
  const seen = [];
  subscribeWaking(() => seen.push(isWaking()));
  assert.equal(requestTimeout(), 90000);
  const request = wakeFetch("https://example.test/a");
  tick(2999);
  assert.equal(isWaking(), false);
  tick(1);
  assert.equal(isWaking(), true);
  pending[0].resolve(new Response("{}"));
  await request;
  assert.equal(isWaking(), false);
  assert.equal(requestTimeout(), 20000);
  assert.deepEqual(seen, [true, false]);
});

test("a slow request to an awake server shows nothing until it may sleep again", async (t) => {
  const { wakeFetch, isWaking, requestTimeout, pending, tick } = await setup(t);
  const first = wakeFetch("https://example.test/a");
  pending[0].resolve(new Response("{}"));
  await first;
  wakeFetch("https://example.test/analyze");
  tick(5000);
  assert.equal(isWaking(), false);
  tick(10 * 60 * 1000);
  assert.equal(requestTimeout(), 90000);
  wakeFetch("https://example.test/later");
  tick(3000);
  assert.equal(isWaking(), true);
});

test("one answer clears the notice for every waiting request", async (t) => {
  const { wakeFetch, isWaking, pending, tick } = await setup(t);
  const first = wakeFetch("https://example.test/a");
  wakeFetch("https://example.test/b");
  tick(3000);
  pending[0].resolve(new Response("{}"));
  await first;
  await settle();
  assert.equal(isWaking(), false);
});

test("a failed or gateway response clears the notice but keeps the long timeout", async (t) => {
  const { wakeFetch, isWaking, requestTimeout, pending, tick } = await setup(t);
  const failed = wakeFetch("https://example.test/a");
  tick(3000);
  pending[0].reject(new TypeError("Failed to fetch"));
  await assert.rejects(failed, /Failed to fetch/);
  assert.equal(isWaking(), false);
  const gateway = wakeFetch("https://example.test/b");
  pending[1].resolve(new Response("", { status: 503 }));
  await gateway;
  assert.equal(requestTimeout(), 90000);
});

test("a slow AI request to an awake server never shows the notice", async (t) => {
  const { wakeFetch, isWaking, probes, tick } = await setup(t);
  wakeFetch("https://example.test/analyze");
  tick(1000);
  assert.equal(probes.length, 1);
  probes[0].resolve(new Response("{}"));
  await settle();
  tick(10000);
  assert.equal(isWaking(), false);
});

test("the notice clears when the server wakes even if the request is still running", async (t) => {
  const { wakeFetch, isWaking, probes, tick } = await setup(t);
  wakeFetch("https://example.test/analyze");
  wakeFetch("https://example.test/vocab");
  tick(1000);
  tick(2000);
  assert.equal(isWaking(), true);
  assert.equal(probes.length, 1);
  probes[0].resolve(new Response("{}"));
  await settle();
  assert.equal(isWaking(), false);
});
