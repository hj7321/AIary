const assert = require("node:assert/strict");
const test = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");
const { installMemoryDb } = require("./support/memory-db.cjs");

// app.js와 같은 순서: 데이터 라우트가 전역 JSON 파서보다 먼저 등록된다.
async function setup(t) {
  process.env.JWT_SECRET = "test-only";
  const db = installMemoryDb();
  const app = express();
  app.use("/api", require("../routes/data"));
  app.use(express.json());
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => { server.close(); server.closeAllConnections(); db.restore(); });

  const api = `http://127.0.0.1:${server.address().port}/api`;
  // user가 없으면 비회원 요청이다.
  async function call(user, method, path, body) {
    const headers = { "Content-Type": "application/json" };
    if (user) {
      const token = jwt.sign({ userId: user, name: "Learner " + user }, process.env.JWT_SECRET);
      headers.Authorization = `Bearer ${token}`;
    }
    const response = await fetch(`${api}/${path}`, { method, headers, body: JSON.stringify(body) });
    return { status: response.status, ...(await response.json()) };
  }
  return { call, db };
}

const day = "diaries/2026-12-28";

test("migrated entries are stored and returned with a revision", async (t) => {
  const { call } = await setup(t);
  const migrated = await call("A", "POST", "sync/migrate", {
    entries: { "2026-12-28": { title: "T", content: "Hello" } }, vocab: [],
  });
  assert.equal(migrated.status, 200);
  const { entries } = await call("A", "GET", "diaries");
  assert.equal(entries["2026-12-28"].content, "Hello");
  assert.equal(entries["2026-12-28"].revision, 0);
});

test("a published diary exposes only the confirmed fields", async (t) => {
  const { call } = await setup(t);
  await call("A", "PUT", day, { title: "T", content: "Hello", history: [{ id: "secret" }] });
  assert.deepEqual((await call(null, "GET", "community")).items, []);

  const posted = await call("A", "PUT", `${day}/publication`, { title: "T", content: "Hello" });
  assert.equal(posted.status, 200);
  const { items } = await call("B", "GET", "community");
  assert.equal(items.length, 1);
  const { id, publishedAt, ...rest } = items[0];
  assert.ok(id);
  assert.ok(!Number.isNaN(Date.parse(publishedAt)));
  assert.deepEqual(rest, {
    dateKey: "2026-12-28", title: "T", content: "Hello", author: "Learner A", isMine: false,
  });
  assert.equal((await call("A", "GET", "community")).items[0].isMine, true);
  assert.equal((await call("A", "GET", "diaries")).entries["2026-12-28"].publication.content, "Hello");
});

test("later edits stay private until the diary is published again", async (t) => {
  const { call } = await setup(t);
  await call("A", "PUT", `${day}/publication`, { title: "T", content: "First" });
  await call("A", "PUT", day, { title: "T", content: "Second" });
  assert.equal((await call(null, "GET", "community")).items[0].content, "First");
  await call("A", "PUT", `${day}/publication`, { title: "T", content: "Second" });
  assert.equal((await call(null, "GET", "community")).items[0].content, "Second");
});

test("only the author can withdraw a post, and the diary survives", async (t) => {
  const { call } = await setup(t);
  await call("A", "PUT", `${day}/publication`, { title: "T", content: "Hello" });
  await call("B", "DELETE", `${day}/publication`);
  assert.equal((await call(null, "GET", "community")).items.length, 1);
  await call("A", "DELETE", `${day}/publication`);
  assert.deepEqual((await call(null, "GET", "community")).items, []);
  assert.equal((await call("A", "GET", "diaries")).entries["2026-12-28"].content, "Hello");
});

test("diaries saved under the old public default are not listed", async (t) => {
  const { call, db } = await setup(t);
  db.diaries.push({ _id: "1", userId: "A", dateKey: "2026-12-01", content: "Old", isPublic: true });
  assert.deepEqual((await call(null, "GET", "community")).items, []);
});

test("guests and empty diaries cannot be published", async (t) => {
  const { call } = await setup(t);
  assert.equal((await call(null, "PUT", `${day}/publication`, { content: "Hello" })).status, 401);
  assert.equal((await call("A", "PUT", `${day}/publication`, { content: "  " })).status, 400);
  assert.equal((await call("A", "PUT", "diaries/bad/publication", { content: "Hello" })).status, 400);
});

test("private records need a valid login", async (t) => {
  const { call, db } = await setup(t);
  const word = { phrase: "wiped out" };
  for (const [method, path, body] of [
    ["GET", "diaries"], ["PUT", day, { content: "Private" }], ["DELETE", day],
    ["DELETE", `${day}/publication`], ["GET", "vocab"], ["POST", "vocab", word],
    ["PATCH", "vocab/meaning", word], ["DELETE", "vocab", word], ["GET", "vocab/due"],
    ["POST", "vocab/review", word], ["GET", "report/weekly"],
    ["POST", "sync/migrate", { entries: { "2026-12-28": { content: "Private" } } }],
  ]) {
    assert.equal((await call(null, method, path, body)).status, 401, `${method} ${path}`);
  }
  assert.equal(db.diaries.length + db.vocab.length, 0);
  assert.equal((await call(null, "GET", "community")).status, 200);
});

test("a large import is accepted and never replaces an existing diary", async (t) => {
  const { call } = await setup(t);
  await call("A", "PUT", day, { title: "Mine", content: "Keep" });
  const history = [{ id: "h", result: { comment: "x".repeat(300_000) } }];
  const imported = await call("A", "POST", "sync/migrate", {
    entries: {
      "2026-12-28": { title: "Guest", content: "Replace" },
      "2026-12-27": { title: "Guest", content: "New", history },
    },
  });
  assert.equal(imported.status, 200);
  const { entries } = await call("A", "GET", "diaries");
  assert.equal(entries["2026-12-28"].content, "Keep");
  assert.equal(entries["2026-12-27"].history[0].result.comment.length, 300_000);
  assert.equal(entries["2026-12-27"].publication, null);
  // 가져온 일기는 이후에도 저장할 수 있어야 한다.
  const saved = await call("A", "PUT", "diaries/2026-12-27", { title: "Guest", content: "Edited", history });
  assert.equal(saved.status, 200);
});
