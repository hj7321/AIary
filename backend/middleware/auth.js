const jwt = require("jsonwebtoken");

function verifyToken(req) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) return null;
  const token = header.slice(7).trim();
  if (!token) return null;
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (typeof payload.userId !== "string" || !payload.userId.trim() || payload.userId === "demo") {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function optionalAuth(req, _res, next) {
  req.user = verifyToken(req); // 유효하지 않으면 null
  next();
}

function requireAuth(req, res, next) {
  const payload = verifyToken(req);
  if (!payload) {
    return res.status(401).json({ error: "로그인이 필요합니다." });
  }
  req.user = payload;
  next();
}

module.exports = { optionalAuth, requireAuth, verifyToken };
