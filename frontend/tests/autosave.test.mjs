import assert from "node:assert/strict";
import test from "node:test";
import { createAutosave, isBlank, mergeUnsaved, recordEdit } from "../src/lib/autosave.mjs";

const DAY = "2026-12-29";
const entry = (content, history = []) => ({ title: "T", content, history });
const text = (content) => ({ title: "T", content });

function memoryStore(records = {}) {
  let data = records;
  return { read: () => data, write: (next) => { data = next; } };
}

function setup(t, request, options = {}) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const store = memoryStore();
  const states = [];
  const saver = createAutosave({
    userId: "A", store, request, onState: (state) => states.push(state), ...options,
  });
  const write = (value, previous) => {
    recordEdit(store, DAY, value, previous);
    saver.schedule(DAY);
  };
  return { store, saver, states, write };
}

test("typing sends one request with the final text", async (t) => {
  const request = t.mock.fn(async () => ({ ok: true }));
  const { store, saver, states, write } = setup(t, request);
  write(entry("H"));
  t.mock.timers.tick(500);
  write(entry("Hello"));
  t.mock.timers.tick(999);
  assert.equal(request.mock.callCount(), 0);
  t.mock.timers.tick(1);
  await saver.flush();
  assert.equal(request.mock.callCount(), 1);
  assert.deepEqual(request.mock.calls[0].arguments,
    [`diaries/${DAY}`, { method: "PUT", body: entry("Hello") }]);
  assert.deepEqual(store.read(), {});
  assert.deepEqual(states.at(-1), { status: "saved" });
});

test("text typed during a request is sent after it, never beside it", async (t) => {
  const finish = [];
  const request = t.mock.fn(() => new Promise((resolve) => finish.push(resolve)));
  const { store, saver, write } = setup(t, request);
  write(entry("one"));
  saver.flush();
  await Promise.resolve();
  write(entry("two"));
  const done = saver.flush();
  await Promise.resolve();
  assert.equal(request.mock.callCount(), 1);
  finish[0]({ ok: true });
  while (finish.length < 2) await Promise.resolve();
  assert.deepEqual(store.read()[DAY].base, text("one"));
  finish[1]({ ok: true });
  await done;
  assert.equal(request.mock.calls[1].arguments[1].body.content, "two");
  assert.deepEqual(store.read(), {});
});

test("a failed save keeps the text and can be retried", async (t) => {
  const request = t.mock.fn(async () => { throw new Error("offline"); });
  const { store, saver, states, write } = setup(t, request);
  write(entry("keep me"));
  await saver.flush();
  assert.deepEqual(states.at(-1), { status: "failed", message: "offline" });
  assert.equal(store.read()[DAY].entry.content, "keep me");
  request.mock.mockImplementation(async () => ({ ok: true }));
  saver.retry();
  await saver.flush();
  assert.deepEqual(states.at(-1), { status: "saved" });
  assert.deepEqual(store.read(), {});
});

test("stop sends what is waiting and leaves later edits for the next sync", async (t) => {
  const request = t.mock.fn(async () => ({ ok: true }));
  const { store, saver, write } = setup(t, request);
  write(entry("before"));
  await saver.stop();
  write(entry("after"));
  t.mock.timers.tick(5000);
  await saver.flush();
  assert.equal(request.mock.callCount(), 1);
  assert.equal(store.read()[DAY].entry.content, "after");
});

test("a null entry deletes the diary", async (t) => {
  const request = t.mock.fn(async () => ({ ok: true }));
  const { saver, write } = setup(t, request);
  write(null, entry("old"));
  await saver.flush();
  assert.equal(request.mock.calls[0].arguments[1].method, "DELETE");
});

test("a conflict is held until the user picks a side", async (t) => {
  const request = t.mock.fn(async () => ({ ok: true }));
  const { store, saver, write } = setup(t, request, { held: [DAY] });
  write(entry("mine"));
  await saver.flush();
  assert.equal(request.mock.callCount(), 0);
  saver.keepMine(DAY, entry("theirs"));
  await saver.flush();
  assert.equal(request.mock.calls[0].arguments[1].body.content, "mine");
  assert.deepEqual(store.read(), {});
});

test("unsaved text is applied when the server text has not changed", () => {
  const unsaved = { [DAY]: { entry: entry("new"), base: text("old") } };
  const result = mergeUnsaved({ [DAY]: { ...entry("old"), publication: { content: "old" } } }, unsaved);
  assert.equal(result.entries[DAY].content, "new");
  assert.deepEqual(result.entries[DAY].publication, { content: "old" });
  assert.deepEqual(result.conflicts, {});
  assert.ok(result.unsaved[DAY]);
});

test("text changed on another device is reported, not overwritten", () => {
  const server = { [DAY]: entry("theirs") };
  const result = mergeUnsaved(server, { [DAY]: { entry: entry("mine"), base: null } });
  assert.deepEqual(result.conflicts, server);
  assert.equal(result.entries[DAY].content, "mine");
});

test("a save whose response was lost is not a conflict", () => {
  const result = mergeUnsaved({ [DAY]: entry("sent") },
    { [DAY]: { entry: entry("sent and more"), base: null, sent: text("sent") } });
  assert.deepEqual(result.conflicts, {});
  assert.equal(result.entries[DAY].content, "sent and more");
});

test("analysis history from both devices is kept, newest first", () => {
  const a = { id: "a", createdAt: "2026-12-29T01:00:00Z" };
  const b = { id: "b", createdAt: "2026-12-29T02:00:00Z" };
  const result = mergeUnsaved({ [DAY]: entry("same", [b]) },
    { [DAY]: { entry: entry("same", [a]), base: text("same") } });
  assert.deepEqual(result.unsaved[DAY].entry.history, [b, a]);
});

test("an old delete never removes a changed or published diary", () => {
  const record = { [DAY]: { entry: null, base: text("old") } };
  for (const server of [entry("changed"), { ...entry("old"), publication: { content: "old" } }]) {
    const result = mergeUnsaved({ [DAY]: server }, record);
    assert.equal(result.entries[DAY], server);
    assert.deepEqual(result.unsaved, {});
  }
  assert.deepEqual(mergeUnsaved({ [DAY]: entry("old") }, record).entries, {});
});

test("text typed and erased before the first sync leaves the server diary alone", () => {
  const server = { [DAY]: entry("theirs") };
  const blank = { title: "", content: "", history: [] };
  const result = mergeUnsaved(server, { [DAY]: { entry: blank, base: null } });
  assert.deepEqual(result, { entries: server, unsaved: {}, conflicts: {} });
});

test("only a diary with no text, analysis or public copy is blank", () => {
  assert.equal(isBlank({ title: " ", content: "", history: [] }), true);
  assert.equal(isBlank({ title: "", content: "", history: [{}] }), false);
  assert.equal(isBlank({ title: "", content: "", publication: { content: "x" } }), false);
});
