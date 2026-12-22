const express = require("express");
const jwt = require("jsonwebtoken");
const { OAuth2Client } = require("google-auth-library");
const User = require("../models/User");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

router.post("/google", async (req, res) => {
  try {
    const { credential } = req.body || {};
    if (!credential) {
      return res.status(400).json({ error: "Google 인증 토큰이 없습니다." });
    }

    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    if (!payload?.sub || !payload?.email) {
      return res
        .status(401)
        .json({ error: "유효하지 않은 Google 계정 정보입니다." });
    }

    const user = await User.findOneAndUpdate(
      { googleId: payload.sub },
      {
        $set: {
          email: payload.email,
          name: payload.name || payload.email.split("@")[0],
          picture: payload.picture || "",
        },
        $setOnInsert: { plan: "free" },
      },
      { upsert: true, new: true },
    ).lean();

    const token = jwt.sign(
      {
        userId: String(user._id),
        email: user.email,
        name: user.name,
        picture: user.picture,
      },
      process.env.JWT_SECRET,
      { expiresIn: "30d" },
    );

    res.json({
      token,
      user: {
        id: String(user._id),
        email: user.email,
        name: user.name,
        picture: user.picture,
        plan: user.plan,
      },
    });
  } catch (err) {
    console.error("POST /api/auth/google error:", err);
    res.status(401).json({ error: "Google 로그인 검증에 실패했습니다." });
  }
});

router.get("/me", requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).lean();
    if (!user)
      return res.status(404).json({ error: "사용자를 찾을 수 없습니다." });
    res.json({
      user: {
        id: String(user._id),
        email: user.email,
        name: user.name,
        picture: user.picture,
        plan: user.plan,
      },
    });
  } catch (err) {
    console.error("GET /api/auth/me error:", err);
    res.status(500).json({ error: "사용자 정보를 불러오지 못했습니다." });
  }
});

module.exports = router;
