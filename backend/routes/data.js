const express = require("express");
const { fsrs, createEmptyCard, Rating } = require("ts-fsrs");
const Diary = require("../models/Diary");
const Vocab = require("../models/Vocab");
const User = require("../models/User");
const { optionalAuth, requireAuth } = require("../middleware/auth");

const router = express.Router();
const DEFAULT_USER_ID = "demo";
const scheduler = fsrs();

// app.js에서 전역 파서보다 먼저 등록되므로 본문을 여기서 읽는다.
// 일기는 쌓인 첨삭 기록까지 함께 보내므로 로그인한 요청에만 한도를 늘린다.
const diaryJson = express.json({ limit: "5mb" });
router.post("/sync/migrate", requireAuth, diaryJson);
router.put("/diaries/:dateKey", requireAuth, diaryJson);
router.use(express.json());
router.use(optionalAuth);

// 개인 기록 라우트는 모두 requireAuth를 거친다. 공용 계정으로 대신 저장하면
// 로그인이 만료된 사용자의 일기를 누구나 읽을 수 있게 된다.
function getUserId(req) {
  return req.user.userId;
}

function toFsrsCard(doc) {
  if (!doc?.fsrsCard) return createEmptyCard(new Date());
  const c = { ...doc.fsrsCard };
  if (c.due) c.due = new Date(c.due);
  if (c.last_review) c.last_review = new Date(c.last_review);
  return c;
}

function formatInterval(dueDate, now) {
  const diffMin = Math.max(1, Math.round((new Date(dueDate) - now) / 60000));
  if (diffMin < 60) return `${diffMin}분`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}시간`;
  const diffDay = Math.round(diffHr / 24);
  if (diffDay < 30) return `${diffDay}일`;
  return `${Math.round(diffDay / 30)}개월`;
}

// ── 일기 API ───────────────────────────────
router.get("/diaries", requireAuth, async (req, res) => {
  try {
    const userId = getUserId(req);
    const docs = await Diary.find({ userId }).lean();
    const entries = {};
    for (const d of docs) {
      entries[d.dateKey] = {
        title: d.title || "",
        content: d.content || "",
        publication: d.publication ?? null,
        history: Array.isArray(d.history) ? d.history : [],
        revision: d.revision ?? 0,
      };
    }
    res.json({ entries });
  } catch (err) {
    console.error("GET /api/diaries error:", err);
    res.status(500).json({ error: "일기 목록을 불러오지 못했습니다." });
  }
});

router.put("/diaries/:dateKey", requireAuth, async (req, res) => {
  try {
    const userId = getUserId(req);
    const { dateKey } = req.params;
    const {
      title = "",
      content = "",
      history = [],
    } = req.body || {};

    const doc = await Diary.findOneAndUpdate(
      { userId, dateKey },
      { $set: { title, content, history } },
      { upsert: true, new: true },
    ).lean();

    res.json({ ok: true, dateKey: doc.dateKey });
  } catch (err) {
    console.error("PUT /api/diaries error:", err);
    res.status(500).json({ error: "일기를 저장하지 못했습니다." });
  }
});

router.delete("/diaries/:dateKey", requireAuth, async (req, res) => {
  try {
    const userId = getUserId(req);
    await Diary.deleteOne({ userId, dateKey: req.params.dateKey });
    res.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/diaries error:", err);
    res.status(500).json({ error: "일기를 삭제하지 못했습니다." });
  }
});

// 게시: 작성자가 미리 보고 확인한 제목과 본문만 공개 사본으로 저장한다.
router.put("/diaries/:dateKey/publication", requireAuth, async (req, res) => {
  try {
    const { userId, name } = req.user;
    const { dateKey } = req.params;
    const { title = "", content } = req.body || {};
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(dateKey) ||
      typeof title !== "string" ||
      typeof content !== "string" ||
      !content.trim()
    ) {
      return res.status(400).json({ error: "게시할 일기 내용이 없습니다." });
    }

    const publication = {
      title,
      content,
      author: name || "학습자",
      publishedAt: new Date(),
    };
    // 일기 저장 요청보다 먼저 도착해도 게시할 수 있도록 없으면 함께 만든다.
    await Diary.findOneAndUpdate(
      { userId, dateKey },
      { $set: { publication }, $setOnInsert: { title, content } },
      { upsert: true, new: true },
    ).lean();

    res.json({ ok: true, publication });
  } catch (err) {
    console.error("PUT /api/diaries/publication error:", err);
    res.status(500).json({ error: "일기를 게시하지 못했습니다." });
  }
});

router.delete("/diaries/:dateKey/publication", requireAuth, async (req, res) => {
  try {
    await Diary.updateOne(
      { userId: req.user.userId, dateKey: req.params.dateKey },
      { $set: { publication: null } },
    );
    res.json({ ok: true, publication: null });
  } catch (err) {
    console.error("DELETE /api/diaries/publication error:", err);
    res.status(500).json({ error: "공개를 취소하지 못했습니다." });
  }
});

// ── 모두의 일기 (실제 공개 일기) ───────────
router.get("/community", optionalAuth, async (req, res) => {
  try {
    // 비로그인 시 반드시 null (DEFAULT_USER_ID 등으로 fallback 하지 않기)
    const currentUserId = req.user?.userId || null;

    // 직접 게시한 사본만 내보낸다. 예전 공개 기본값(isPublic)만 있는 일기는 제외한다.
    const docs = await Diary.find({
      publication: { $ne: null },
      userId: { $ne: DEFAULT_USER_ID },
    })
      .sort({ "publication.publishedAt": -1 })
      .limit(50)
      .lean();

    const items = docs.map((d) => ({
      id: String(d._id),
      dateKey: d.dateKey,
      title: d.publication.title,
      content: d.publication.content,
      author: d.publication.author,
      publishedAt: d.publication.publishedAt,
      isMine: Boolean(currentUserId && d.userId === currentUserId),
    }));

    return res.json({ items });
  } catch (err) {
    console.error("GET /api/community error:", err);
    return res.status(500).json({ error: "공개 일기를 불러오지 못했습니다." });
  }
});

// ── 단어장 API ─────────────────────────────
router.get("/vocab", requireAuth, async (req, res) => {
  try {
    const userId = getUserId(req);
    const items = await Vocab.find({ userId }).sort({ createdAt: -1 }).lean();
    res.json({ items });
  } catch (err) {
    console.error("GET /api/vocab error:", err);
    res.status(500).json({ error: "단어장을 불러오지 못했습니다." });
  }
});

router.post("/vocab", requireAuth, async (req, res) => {
  try {
    const userId = getUserId(req);
    const {
      phrase,
      meaning = "내 일기 추천 표현",
      meaningKo = "",
      source = "",
      sourceDateKey = null,
      sourceHistoryId = null,
    } = req.body || {};

    if (!phrase || !phrase.trim()) {
      return res.status(400).json({ error: "phrase is required" });
    }

    const item = await Vocab.findOneAndUpdate(
      { userId, phrase: phrase.trim() },
      {
        $set: {
          meaning,
          source,
          sourceDateKey,
          sourceHistoryId,
          ...(meaningKo ? { meaningKo } : {}),
        },
      },
      { upsert: true, new: true },
    ).lean();

    res.json({ ok: true, item });
  } catch (err) {
    console.error("POST /api/vocab error:", err);
    res.status(500).json({ error: "단어를 저장하지 못했습니다." });
  }
});

router.patch("/vocab/meaning", requireAuth, async (req, res) => {
  try {
    const userId = getUserId(req);
    const { phrase, meaningKo } = req.body || {};
    if (!phrase) return res.status(400).json({ error: "phrase is required" });

    await Vocab.updateOne(
      { userId, phrase: phrase.trim() },
      { $set: { meaningKo: meaningKo || "" } },
    );
    res.json({ ok: true });
  } catch (err) {
    console.error("PATCH /api/vocab/meaning error:", err);
    res.status(500).json({ error: "한국어 뜻을 저장하지 못했습니다." });
  }
});

router.delete("/vocab", requireAuth, async (req, res) => {
  try {
    const userId = getUserId(req);
    const { phrase } = req.body || {};
    if (!phrase) return res.status(400).json({ error: "phrase is required" });

    await Vocab.deleteOne({ userId, phrase: phrase.trim() });
    res.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/vocab error:", err);
    res.status(500).json({ error: "단어를 삭제하지 못했습니다." });
  }
});

// ── ts-fsrs 복습 API ───────────────────────
router.get("/vocab/due", requireAuth, async (req, res) => {
  try {
    const userId = getUserId(req);
    const now = new Date();
    const docs = await Vocab.find({
      userId,
      $or: [{ due: { $lte: now } }, { due: { $exists: false } }, { due: null }],
    })
      .sort({ due: 1, createdAt: 1 })
      .lean();

    const items = docs.map((doc) => {
      const card = toFsrsCard(doc);
      const preview = scheduler.repeat(card, now);
      return {
        ...doc,
        intervals: {
          1: formatInterval(preview[Rating.Again].card.due, now),
          2: formatInterval(preview[Rating.Hard].card.due, now),
          3: formatInterval(preview[Rating.Good].card.due, now),
          4: formatInterval(preview[Rating.Easy].card.due, now),
        },
      };
    });

    res.json({ count: items.length, items });
  } catch (err) {
    console.error("GET /api/vocab/due error:", err);
    res.status(500).json({ error: "복습할 단어를 불러오지 못했습니다." });
  }
});

router.post("/vocab/review", requireAuth, async (req, res) => {
  try {
    const userId = getUserId(req);
    const { phrase, rating } = req.body || {};
    const numRating = Number(rating);

    if (!phrase || ![1, 2, 3, 4].includes(numRating)) {
      return res
        .status(400)
        .json({ error: "유효한 phrase와 rating(1~4)이 필요합니다." });
    }

    const doc = await Vocab.findOne({ userId, phrase: phrase.trim() }).lean();
    if (!doc) {
      return res.status(404).json({ error: "단어를 찾을 수 없습니다." });
    }

    const now = new Date();
    const currentCard = toFsrsCard(doc);
    const { card: nextCard } = scheduler.repeat(currentCard, now)[numRating];

    await Vocab.updateOne(
      { _id: doc._id },
      {
        $set: {
          fsrsCard: nextCard,
          due: nextCard.due,
          lastReviewedAt: now,
        },
        $inc: { reviewCount: 1 },
      },
    );

    const remainingDue = await Vocab.countDocuments({
      userId,
      $or: [{ due: { $lte: now } }, { due: { $exists: false } }, { due: null }],
    });

    res.json({
      ok: true,
      due: nextCard.due,
      nextLabel: formatInterval(nextCard.due, now),
      remainingDue,
    });
  } catch (err) {
    console.error("POST /api/vocab/review error:", err);
    res.status(500).json({ error: "복습 결과를 저장하지 못했습니다." });
  }
});

// ── 기존 localStorage 데이터 1회 이관용 ────
router.post("/sync/migrate", requireAuth, async (req, res) => {
  try {
    const userId = getUserId(req);
    const { entries = {}, vocab = [] } = req.body || {};

    for (const [dateKey, entry] of Object.entries(entries)) {
      await Diary.findOneAndUpdate(
        { userId, dateKey },
        {
          $setOnInsert: {
            title: entry.title || "",
            content: entry.content || "",
            history: Array.isArray(entry.history) ? entry.history : [],
          },
        },
        { upsert: true },
      );
    }

    for (const v of vocab) {
      if (!v?.phrase) continue;
      await Vocab.findOneAndUpdate(
        { userId, phrase: v.phrase.trim() },
        {
          $setOnInsert: {
            meaning: v.meaning || "내 일기 추천 표현",
            meaningKo: v.meaningKo || "",
            source: v.source || "",
            sourceDateKey: v.sourceDateKey || null,
            sourceHistoryId: v.sourceHistoryId ?? null,
          },
        },
        { upsert: true },
      );
    }

    res.json({ ok: true });
  } catch (err) {
    console.error("POST /api/sync/migrate error:", err);
    res.status(500).json({ error: "마이그레이션에 실패했습니다." });
  }
});

// ── 주간 영어 DNA 리포트 API (최근 7일 집계) ────
router.get("/report/weekly", requireAuth, async (req, res) => {
  try {
    const userId = getUserId(req);
    const now = new Date();
    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(now.getDate() - 6);
    const startKey = sevenDaysAgo.toISOString().slice(0, 10);
    const endKey = now.toISOString().slice(0, 10);

    const diaries = await Diary.find({
      userId,
      dateKey: { $gte: startKey, $lte: endKey },
    })
      .sort({ dateKey: -1 })
      .lean();

    let totalWords = 0;
    let grammarCount = 0;
    let expressionCount = 0;
    const patternCounts = {};
    const grammarMistakes = [];

    for (const d of diaries) {
      const words = (d.content || "").trim();
      if (words) totalWords += words.split(/\s+/).length;

      const latest = d.history?.[0]?.result;
      if (!latest) continue;

      for (const tag of latest.grammarPatterns || []) {
        patternCounts[tag] = (patternCounts[tag] || 0) + 1;
      }

      for (const c of latest.corrections || []) {
        if (c.type === "grammar") {
          grammarCount += 1;
          if (grammarMistakes.length < 5) {
            grammarMistakes.push({
              dateKey: d.dateKey,
              originalSentence: c.originalSentence,
              correctedSentence: c.correctedSentence,
              reason: c.reason,
            });
          }
        } else if (c.type === "expression") {
          expressionCount += 1;
        }
      }
    }

    const topPatterns = Object.entries(patternCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([tag, count]) => ({ tag, count }));

    const [vocabTotal, vocabReviewed, dueNowCount] = await Promise.all([
      Vocab.countDocuments({ userId }),
      Vocab.countDocuments({ userId, reviewCount: { $gt: 0 } }),
      Vocab.countDocuments({
        userId,
        $or: [
          { due: { $lte: now } },
          { due: { $exists: false } },
          { due: null },
        ],
      }),
    ]);

    res.json({
      range: { startKey, endKey },
      diaryCount: diaries.length,
      totalWords,
      totalCorrections: grammarCount + expressionCount,
      grammarCount,
      expressionCount,
      topPatterns,
      grammarMistakes,
      vocabTotal,
      vocabReviewed,
      dueNowCount,
    });
  } catch (err) {
    console.error("GET /api/report/weekly error:", err);
    res.status(500).json({ error: "주간 리포트를 불러오지 못했습니다." });
  }
});

module.exports = router;
