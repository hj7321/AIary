require("dotenv").config({ override: true });
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");

const { analyzeDiary } = require("./services/llmRouter");
const OpenAI = require("openai");
const Anthropic = require("@anthropic-ai/sdk");

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

const dataRoutes = require("./routes/data");
app.use("/api", dataRoutes);
const authRoutes = require("./routes/auth");
app.use("/api/auth", authRoutes);

// 서버 동작 확인용 엔드포인트
app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    dbConnected: mongoose.connection.readyState === 1,
  });
});

app.post("/api/diary/analyze", async (req, res) => {
  try {
    const { title, content, plan = "pro" } = req.body;
    if (!content || !content.trim()) {
      return res
        .status(400)
        .json({ status: "fail", error: "일기 내용을 입력해 주세요." });
    }
    const result = await analyzeDiary({ title, content: content.trim(), plan });
    return res.json({ status: "success", data: result });
  } catch (err) {
    console.error("[/api/diary/analyze]", err);
    return res.status(500).json({ status: "fail", error: err.message });
  }
});

app.post("/api/vocab/translate", async (req, res) => {
  try {
    const { phrase } = req.body;
    if (!phrase || !phrase.trim()) {
      return res
        .status(400)
        .json({ status: "fail", error: "표현이 비어 있습니다." });
    }

    const prompt = `Translate this English word/phrase/sentence into natural Korean for a Korean English learner. Return ONLY the Korean meaning (1-2 concise lines, no extra notes).\n\n"${phrase.trim()}"`;

    if (process.env.ANTHROPIC_API_KEY) {
      const anthropic = new Anthropic({
        apiKey: process.env.ANTHROPIC_API_KEY,
      });
      const msg = await anthropic.messages.create({
        model:
          process.env.LLM_FAST_MODEL &&
          process.env.LLM_FAST_MODEL.startsWith("claude")
            ? process.env.LLM_FAST_MODEL
            : process.env.LLM_PRO_MODEL || "claude-sonnet-5-5",
        max_tokens: 200,
        messages: [{ role: "user", content: prompt }],
      });
      const text =
        msg.content.find((b) => b.type === "text")?.text?.trim() || "";
      return res.json({ status: "success", data: { meaningKo: text } });
    }

    if (process.env.OPENAI_API_KEY) {
      const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
      const completion = await openai.chat.completions.create({
        model: process.env.LLM_FAST_MODEL || "gpt-6-luna",
        messages: [{ role: "user", content: prompt }],
      });
      return res.json({
        status: "success",
        data: { meaningKo: completion.choices[0].message.content.trim() },
      });
    }

    return res
      .status(500)
      .json({ status: "fail", error: "API 키가 설정되어 있지 않습니다." });
  } catch (err) {
    console.error("[/api/vocab/translate]", err);
    return res.status(500).json({ status: "fail", error: err.message });
  }
});

async function startServer() {
  if (process.env.MONGODB_URI) {
    try {
      await mongoose.connect(process.env.MONGODB_URI);
      console.log("MongoDB 연결 완료");
    } catch (err) {
      console.error("MongoDB 연결 실패:", err.message);
    }
  } else {
    console.log("MONGODB_URI가 비어 있어 DB 없이 서버만 실행합니다.");
  }

  app.listen(PORT, () => {
    console.log(`서버 실행 중: http://localhost:${PORT}`);
  });
}

startServer();
