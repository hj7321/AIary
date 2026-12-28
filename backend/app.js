require("dotenv").config({ override: true });
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");

const { analyzeDiary, translatePhrase } = require("./services/llmRouter");
const { limitAi } = require("./middleware/aiLimit");

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());

const dataRoutes = require("./routes/data");
app.use("/api", dataRoutes);
app.use(express.json());
const authRoutes = require("./routes/auth");
app.use("/api/auth", authRoutes);

// 서버 동작 확인용 엔드포인트
app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    dbConnected: mongoose.connection.readyState === 1,
  });
});

app.post("/api/diary/analyze", limitAi("analyze"), async (req, res) => {
  try {
    const { title, content, plan = "pro" } = req.body;
    const result = await analyzeDiary({ title, content: content.trim(), plan });
    return res.json({ status: "success", data: result });
  } catch (err) {
    console.error("[/api/diary/analyze]", err);
    return res.status(500).json({ status: "fail", error: err.message });
  }
});

app.post("/api/vocab/translate", limitAi("translate"), async (req, res) => {
  try {
    const meaningKo = await translatePhrase(req.body.phrase.trim());
    return res.json({ status: "success", data: { meaningKo } });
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
