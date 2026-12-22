const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    googleId: { type: String, required: true, unique: true, index: true },
    email: { type: String, required: true, unique: true },
    name: { type: String, default: "" },
    picture: { type: String, default: "" },
    plan: { type: String, enum: ["free", "pro"], default: "free" },
  },
  { timestamps: true },
);

module.exports = mongoose.model("User", userSchema);
