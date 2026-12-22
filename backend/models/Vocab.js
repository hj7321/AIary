const mongoose = require("mongoose");

const vocabSchema = new mongoose.Schema(
  {
    userId: { type: String, default: "demo", index: true },
    phrase: { type: String, required: true },
    meaning: { type: String, default: "내 일기 추천 표현" },
    meaningKo: { type: String, default: "" },
    source: { type: String, default: "" },
    sourceDateKey: { type: String, default: null },
    sourceHistoryId: { type: mongoose.Schema.Types.Mixed, default: null },

    // ts-fsrs 간격 반복 스케줄 필드
    due: { type: Date, default: Date.now, index: true },
    fsrsCard: { type: mongoose.Schema.Types.Mixed, default: null },
    reviewCount: { type: Number, default: 0 },
    lastReviewedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

vocabSchema.index({ userId: 1, phrase: 1 }, { unique: true });

module.exports = mongoose.model("Vocab", vocabSchema);
