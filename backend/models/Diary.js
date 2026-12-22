const mongoose = require("mongoose");

const diarySchema = new mongoose.Schema(
  {
    userId: { type: String, default: "demo", index: true },
    dateKey: { type: String, required: true }, // 예: "2026-12-19"
    title: { type: String, default: "" },
    content: { type: String, default: "" },
    isPublic: { type: Boolean, default: true },
    history: { type: [mongoose.Schema.Types.Mixed], default: [] },
  },
  { timestamps: true },
);

diarySchema.index({ userId: 1, dateKey: 1 }, { unique: true });

module.exports = mongoose.model("Diary", diarySchema);
