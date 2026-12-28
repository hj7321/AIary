const assert = require("node:assert/strict");
const test = require("node:test");
const { checkAnalysis } = require("../services/llmRouter");

const correction = {
  originalSentence: "I waked up.", correctedSentence: "I woke up.", type: "grammar",
  reason: "불규칙 동사예요.", similarExpressions: [], extraExamples: [],
};
const rewrites = { casual: "a", professional: "b", native: "c" };
const full = {
  corrections: [correction], rewrites, comment: "Nice!", commentKo: "좋아요!", grammarPatterns: [],
};
const pro = { complete: true, wantRewrites: true };

test("a complete Pro result is accepted", () => {
  assert.deepEqual(checkAnalysis(full, pro), full);
});

test("a result cut off after the corrections is rejected", () => {
  assert.throws(() => checkAnalysis({ corrections: [correction] }, pro), /중간에 끊겼어요/);
  assert.throws(() => checkAnalysis(full, { ...pro, complete: false }), /중간에 끊겼어요/);
});

test("Pro requires all three tones, Free does not", () => {
  for (const missing of [null, { ...rewrites, native: "" }]) {
    assert.throws(() => checkAnalysis({ ...full, rewrites: missing }, pro), /중간에 끊겼어요/);
  }
  assert.equal(checkAnalysis({ ...full, rewrites: null }, { complete: true, wantRewrites: false }).rewrites, null);
});
