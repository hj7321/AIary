const OpenAI = require("openai");
const Anthropic = require("@anthropic-ai/sdk");
const { z } = require("zod");

const FAST_MODEL = process.env.LLM_FAST_MODEL || "gpt-6-luna";
const PRO_MODEL = process.env.LLM_PRO_MODEL || "claude-sonnet-5-5";

const DiaryAnalysisSchema = z.object({
  corrections: z.array(
    z.object({
      originalSentence: z.string(),
      correctedSentence: z.string(),
      type: z.enum(["grammar", "expression"]).default("grammar"),
      reason: z.string(),
      similarExpressions: z.array(z.string()).default([]),
      extraExamples: z.array(z.string()).default([]),
    }),
  ),
  rewrites: z
    .object({
      casual: z.string(),
      professional: z.string(),
      native: z.string(),
    })
    .nullable()
    .default(null),
  comment: z.string().default(""),
  commentKo: z.string().default(""),
  grammarPatterns: z.array(z.string()).default([]),
});

const JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    corrections: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          originalSentence: { type: "string" },
          correctedSentence: { type: "string" },
          type: { type: "string", enum: ["grammar", "expression"] },
          reason: { type: "string" },
          similarExpressions: { type: "array", items: { type: "string" } },
          extraExamples: { type: "array", items: { type: "string" } },
        },
        required: [
          "originalSentence",
          "correctedSentence",
          "type",
          "reason",
          "similarExpressions",
          "extraExamples",
        ],
      },
    },
    rewrites: {
      anyOf: [
        { type: "null" },
        {
          type: "object",
          additionalProperties: false,
          properties: {
            casual: { type: "string" },
            professional: { type: "string" },
            native: { type: "string" },
          },
          required: ["casual", "professional", "native"],
        },
      ],
    },
    comment: { type: "string" },
    commentKo: { type: "string" },
    grammarPatterns: { type: "array", items: { type: "string" } },
  },
  required: [
    "corrections",
    "rewrites",
    "comment",
    "commentKo",
    "grammarPatterns",
  ],
};

const SYSTEM_PROMPT = `You are Aiary, a warm native English writing coach for Korean learners.
Analyze the entire diary as a cohesive story so tense, pronouns, and emotional tone stay consistent.
1. Return sentence-by-sentence corrections in "corrections".
2. Write "reason" in friendly, concise Korean explaining WHY native speakers prefer the corrected phrasing.
3. Provide up to 3 "similarExpressions" and up to 2 "extraExamples" per sentence.
4. Write a warm, empathetic English "comment" reacting to the writer's day (2-3 sentences), and its natural Korean translation in "commentKo".
5. Tag recurring mistake categories in "grammarPatterns" (snake_case English tags).
6. If 3-tone rewrites are requested, fill "rewrites" with casual, professional, and native versions; otherwise set it to null.
7. Set each correction's "type" to "grammar" if there is an actual grammatical, tense, article, preposition, or word-form error; set it to "expression" if the original sentence is grammatically acceptable and only polished to sound more natural like a native speaker.`;

async function callClaude(userPrompt) {
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const res = await anthropic.messages.create({
    model: PRO_MODEL,
    max_tokens: 2048,
    system: [
      {
        type: "text",
        text: SYSTEM_PROMPT,
        cache_control: { type: "ephemeral" },
      },
    ],
    tools: [
      {
        name: "save_diary_analysis",
        description:
          "Save structured diary corrections, 3-tone rewrites, and comment",
        input_schema: JSON_SCHEMA,
      },
    ],
    tool_choice: { type: "auto" },
    messages: [
      {
        role: "user",
        content: `${userPrompt}\n\nAlways return your final result by calling the save_diary_analysis tool.`,
      },
    ],
  });

  const toolUse = res.content.find((b) => b.type === "tool_use");
  if (toolUse) {
    return {
      ...DiaryAnalysisSchema.parse(toolUse.input),
      modelUsed: PRO_MODEL,
    };
  }

  // 혹시 텍스트로 JSON을 돌려준 경우 안전장치
  const text = res.content.find((b) => b.type === "text")?.text || "";
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("Claude가 구조화된 응답을 반환하지 않았습니다.");
  return {
    ...DiaryAnalysisSchema.parse(JSON.parse(match[0])),
    modelUsed: PRO_MODEL,
  };
}

async function callOpenAI(userPrompt) {
  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const completion = await openai.chat.completions.create({
    model: FAST_MODEL,
    temperature: 0.3,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: userPrompt },
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "diary_analysis",
        strict: true,
        schema: JSON_SCHEMA,
      },
    },
  });

  const parsed = JSON.parse(completion.choices[0].message.content);
  return { ...DiaryAnalysisSchema.parse(parsed), modelUsed: FAST_MODEL };
}

async function analyzeDiary({ title = "", content, plan = "free" }) {
  const hasAnthropic = Boolean(process.env.ANTHROPIC_API_KEY);
  const hasOpenAI = Boolean(process.env.OPENAI_API_KEY);

  if (!hasAnthropic && !hasOpenAI) {
    throw new Error(
      ".env에 OPENAI_API_KEY 또는 ANTHROPIC_API_KEY를 먼저 입력해 주세요.",
    );
  }

  const wantRewrites = plan === "pro" || plan === "lifetime";
  const userPrompt = [
    `Request 3-tone rewrites: ${wantRewrites ? "YES" : "NO"}`,
    title ? `Title: ${title}` : "",
    `Diary:\n${content}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  if (wantRewrites && hasAnthropic) {
    try {
      return await callClaude(userPrompt);
    } catch (err) {
      if (!hasOpenAI) throw err;
      console.error("Claude 실패, OpenAI로 폴백:", err.message);
    }
  }

  if (hasOpenAI) return callOpenAI(userPrompt);
  return callClaude(userPrompt);
}

module.exports = { analyzeDiary };
