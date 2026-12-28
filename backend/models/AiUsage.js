const mongoose = require("mongoose");

// 하루 동안 AI를 부른 횟수. _id는 "기능:날짜:사용자"라서 같은 날의 요청은 한 문서에 모인다.
const aiUsageSchema = new mongoose.Schema({
  _id: String,
  count: Number,
  expireAt: { type: Date, expires: 0 }, // 이 시각이 지나면 MongoDB가 지운다.
});

module.exports = mongoose.model("AiUsage", aiUsageSchema);
