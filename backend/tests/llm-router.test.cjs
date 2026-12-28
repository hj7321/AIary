const assert = require("node:assert/strict");
const test = require("node:test");
const Anthropic = require("@anthropic-ai/sdk");
const OpenAI = require("openai");
const { checkAnalysis, parseMeaning, translatePhrase } = require("../services/llmRouter");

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

test("only the meaning is taken from a complete answer", () => {
  assert.equal(parseMeaning('{"meaningKo":" 흠뻑 젖다 "}', true), "흠뻑 젖다");
  const bad = ["흠뻑 젖다\n\nLet me give a correct answer:", '{"meaningKo":"흠뻑', '{"meaningKo":" "}', "null", undefined];
  for (const text of bad) assert.throws(() => parseMeaning(text, true), /뜻을 불러오지 못했어요/);
  assert.throws(() => parseMeaning('{"meaningKo":"흠뻑 젖다"}', false), /뜻을 불러오지 못했어요/);
});

function useKeys(t, keys) {
  for (const name of ["ANTHROPIC_API_KEY", "OPENAI_API_KEY"]) {
    const previous = process.env[name];
    if (keys[name]) process.env[name] = keys[name];
    else delete process.env[name];
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
}

test("translation sends the phrase as data and rejects a cut-off answer", async (t) => {
  useKeys(t, { ANTHROPIC_API_KEY: "test-only" });
  const messages = Object.getPrototypeOf(new Anthropic({ apiKey: "test-only" }).messages);
  let stopReason = "end_turn";
  const create = t.mock.method(messages, "create", async () => ({
    stop_reason: stopReason,
    content: [{ type: "thinking", thinking: "" }, { type: "text", text: '{"meaningKo":"흠뻑 젖다"}' }],
  }));
  t.mock.method(console, "error", () => {});

  assert.equal(await translatePhrase("get soaked"), "흠뻑 젖다");
  const [request] = create.mock.calls[0].arguments;
  assert.deepEqual(request.messages, [{ role: "user", content: "get soaked" }]);
  assert.equal(request.output_config.format.type, "json_schema");

  stopReason = "max_tokens";
  await assert.rejects(translatePhrase("get soaked"), /뜻을 불러오지 못했어요/);
});

test("OpenAI translation uses the same format and rejects a cut-off answer", async (t) => {
  useKeys(t, { OPENAI_API_KEY: "test-only" });
  const completions = Object.getPrototypeOf(new OpenAI({ apiKey: "test-only" }).chat.completions);
  let finishReason = "stop";
  const create = t.mock.method(completions, "create", async () => ({
    choices: [{ finish_reason: finishReason, message: { content: '{"meaningKo":"흠뻑 젖다"}' } }],
  }));
  t.mock.method(console, "error", () => {});

  assert.equal(await translatePhrase("get soaked"), "흠뻑 젖다");
  const [request] = create.mock.calls[0].arguments;
  assert.equal(request.messages.at(-1).content, "get soaked");
  assert.equal(request.response_format.json_schema.strict, true);

  finishReason = "length";
  await assert.rejects(translatePhrase("get soaked"), /뜻을 불러오지 못했어요/);
});
