const assert = require("node:assert/strict");
const test = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");
const AiUsage = require("../models/AiUsage");
const { installMemoryDb } = require("./support/memory-db.cjs");
const { LIMITS, ipGroup, limitAi } = require("../middleware/aiLimit");

async function setup(t) {
  process.env.JWT_SECRET = "test-only";
  const db = installMemoryDb();
  const app = express();
  let aiCalls = 0;
  app.use(express.json());
  for (const kind of ["analyze", "translate"]) {
    app.post(`/${kind}`, limitAi(kind), (_req, res) => {
      aiCalls += 1;
      res.json({ status: "success" });
    });
  }
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => { server.close(); server.closeAllConnections(); db.restore(); });

  async function call(kind, body, { user, ip = "198.51.100.1", headers = {} } = {}) {
    const all = { "Content-Type": "application/json", "CF-Connecting-IP": ip, ...headers };
    if (user) all.Authorization = `Bearer ${jwt.sign({ userId: user }, process.env.JWT_SECRET)}`;
    const res = await fetch(`http://127.0.0.1:${server.address().port}/${kind}`, {
      method: "POST", headers: all, body: JSON.stringify(body),
    });
    return { ...(await res.json()), status: res.status, retryAfter: res.headers.get("retry-after") };
  }
  const repeat = (times, ...args) => Promise.all(Array.from({ length: times }, () => call(...args)));
  return { db, call, repeat, aiCalls: () => aiCalls };
}

const diary = { title: "T", content: "Hello." };

test("a guest is stopped after the daily limit, even with parallel requests", async (t) => {
  const { repeat, aiCalls } = await setup(t);
  const results = await repeat(LIMITS.analyze.guest + 3, "analyze", diary);
  const blocked = results.filter(({ status }) => status === 429);
  assert.equal(blocked.length, 3);
  assert.equal(aiCalls(), LIMITS.analyze.guest);
  assert.match(blocked[0].error, /로그인하면 하루 30번/);
  assert.ok(Number(blocked[0].retryAfter) > 0);
});

test("guests are counted by IP, and a forged X-Forwarded-For does not help", async (t) => {
  const { call, repeat } = await setup(t);
  await repeat(LIMITS.analyze.guest, "analyze", diary);
  const forged = { headers: { "X-Forwarded-For": "203.0.113.7" } };
  assert.equal((await call("analyze", diary, forged)).status, 429);
  assert.equal((await call("analyze", diary, { ip: "198.51.100.2" })).status, 200);
});

test("members are counted by account, not by IP", async (t) => {
  const { call, repeat } = await setup(t);
  await repeat(LIMITS.analyze.guest, "analyze", diary);
  const results = await repeat(LIMITS.analyze.user, "analyze", diary, { user: "A" });
  assert.ok(results.every(({ status }) => status === 200));
  const moved = await call("analyze", diary, { user: "A", ip: "198.51.100.9" });
  assert.equal(moved.status, 429);
  assert.doesNotMatch(moved.error, /로그인/);
  assert.equal((await call("analyze", diary, { user: "B" })).status, 200);
});

test("an invalid token is counted as a guest", async (t) => {
  const { call, repeat } = await setup(t);
  await repeat(LIMITS.analyze.guest, "analyze", diary);
  const headers = { Authorization: "Bearer forged" };
  assert.equal((await call("analyze", diary, { headers })).status, 429);
});

test("analysis and translation have separate counts", async (t) => {
  const { call, repeat } = await setup(t);
  await repeat(LIMITS.analyze.guest, "analyze", diary);
  assert.equal((await call("translate", { phrase: "get soaked" })).status, 200);
});

test("empty, oversized or non-text input is rejected without using a turn", async (t) => {
  const { db, call, aiCalls } = await setup(t);
  const bad = [{}, { content: "  " }, { content: ["a"] }, { content: "a".repeat(2001) },
    { content: "a", title: "t".repeat(101) }, { content: "a", title: {} }];
  for (const body of bad) assert.equal((await call("analyze", body)).status, 400);
  assert.equal((await call("translate", { phrase: "a".repeat(301) })).status, 400);
  assert.equal(aiCalls(), 0);
  assert.equal(db.usage.size, 0);
  assert.equal((await call("analyze", { content: "a".repeat(2000) })).status, 200);
});

test("the count restarts at midnight in Korea", async (t) => {
  const { call, repeat } = await setup(t);
  const realNow = Date.now;
  t.after(() => { Date.now = realNow; });
  Date.now = () => Date.parse("2026-12-29T14:59:00Z"); // 한국 시간 23:59
  await repeat(LIMITS.analyze.guest, "analyze", diary);
  const blocked = await call("analyze", diary);
  assert.deepEqual([blocked.status, blocked.retryAfter], [429, "60"]);
  Date.now = () => Date.parse("2026-12-29T15:00:00Z");
  assert.equal((await call("analyze", diary)).status, 200);
});

test("the stored key does not contain the IP and expires", async (t) => {
  const { db, call } = await setup(t);
  await call("analyze", diary);
  const [row] = db.usage.values();
  assert.doesNotMatch(row._id, /198\.51/);
  assert.ok(row.expireAt > new Date());
});

test("AI is not called when usage cannot be counted", async (t) => {
  const { call, aiCalls } = await setup(t);
  t.mock.method(console, "error", () => {});
  AiUsage.findOneAndUpdate = () => { throw new Error("DB down"); };
  assert.equal((await call("analyze", diary)).status, 503);
  assert.equal(aiCalls(), 0);
});

test("IPv6 addresses in one /64 are one visitor", () => {
  assert.equal(ipGroup("2001:db8:1:2::1"), ipGroup("2001:0db8:1:2:ffff::9"));
  assert.notEqual(ipGroup("2001:db8:1:2::1"), ipGroup("2001:db8:1:3::1"));
  assert.equal(ipGroup("::1"), "0:0:0:0");
  assert.equal(ipGroup("::ffff:198.51.100.1"), "198.51.100.1");
});
