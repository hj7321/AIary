const mongoose = require("mongoose");

// 게시한 시점에 확인한 필드만 보관한다. 이후 일기 수정은 이 사본을 바꾸지 않는다.
const publicationSchema = new mongoose.Schema(
  {
    title: { type: String, default: "" },
    content: { type: String, required: true },
    author: { type: String, required: true },
    publishedAt: { type: Date, required: true },
  },
  { _id: false },
);

const diarySchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    dateKey: { type: String, required: true }, // 예: "2026-12-19"
    title: { type: String, default: "" },
    content: { type: String, default: "" },
    revision: { type: Number, default: 0 },
    isPublic: { type: Boolean, default: false },
    publication: { type: publicationSchema, default: null },
    history: { type: [mongoose.Schema.Types.Mixed], default: [] },
  },
  { timestamps: true },
);

diarySchema.index({ userId: 1, dateKey: 1 }, { unique: true });

module.exports = mongoose.model("Diary", diarySchema);
