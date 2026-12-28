import assert from "node:assert/strict";
import test from "node:test";
import { missedDates, prepareImport } from "../src/components/guestImport.mjs";

const guest = {
  entries: {
    "2026-12-01": { title: "One", content: "First", history: [{ id: "h1" }] },
    "2026-12-02": { title: "Two", content: "Second", history: [] },
  },
  vocab: [
    { phrase: "Wiped out", meaning: "m", sourceDateKey: "2026-12-01", sourceHistoryId: "h1" },
    { phrase: "hit the spot", meaning: "m", sourceDateKey: "2026-12-02", source: "Two" },
  ],
};

test("only selected records are copied, and vocab follows a moved diary", () => {
  const result = prepareImport(guest, {}, [], { "2026-12-01": "2026-12-05" }, ["wiped out"]);
  assert.deepEqual(Object.keys(result.entries), ["2026-12-05"]);
  assert.deepEqual(result.entries["2026-12-05"].history, [{ id: "h1" }]);
  assert.equal(result.vocab.length, 1);
  assert.equal(result.vocab[0].sourceDateKey, "2026-12-05");
});

test("vocab whose diary is not imported loses its link", () => {
  const { vocab } = prepareImport(guest, {}, [], {}, ["hit the spot"]);
  assert.equal(vocab[0].sourceDateKey, null);
});

test("a date used by the account or chosen twice is refused", () => {
  const entries = { "2026-12-01": {} };
  assert.ok(prepareImport(guest, entries, [], { "2026-12-01": "2026-12-01" }, []).error);
  const same = { "2026-12-01": "2026-12-05", "2026-12-02": "2026-12-05" };
  assert.ok(prepareImport(guest, {}, [], same, []).error);
});

test("dates the server skipped are reported", () => {
  const drafts = { a: { title: "", content: "A" }, b: { title: "B", content: "B" }, c: { content: "C" } };
  const saved = { a: { title: "", content: "A" }, b: { title: "B", content: "Other device" } };
  assert.deepEqual(missedDates(drafts, saved), ["b", "c"]);
});
