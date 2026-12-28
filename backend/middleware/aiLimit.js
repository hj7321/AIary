const { createHmac } = require("node:crypto");
const net = require("node:net");
const AiUsage = require("../models/AiUsage");
const { verifyToken } = require("./auth");

const DAY_MS = 24 * 60 * 60 * 1000;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

// 글이 길수록 답도 길어진다. 2,000자면 답이 llmRouter의 출력 한도 안에 들어온다.
const LIMITS = {
  analyze: {
    name: "첨삭", user: 30, guest: 5,
    field: "content", empty: "일기 내용을 입력해 주세요.",
    maxLength: { content: 2000, title: 100 },
    tooLong: "첨삭은 본문 2,000자, 제목 100자까지 받을 수 있어요. 글을 줄여 주세요.",
  },
  translate: {
    name: "뜻 번역", user: 100, guest: 20,
    field: "phrase", empty: "표현이 비어 있습니다.",
    maxLength: { phrase: 300 },
    tooLong: "뜻은 300자까지 번역할 수 있어요.",
  },
};

// IPv6는 한 회선이 /64 대역을 통째로 쓰므로 주소를 바꿔도 같은 사람으로 센다.
function ipGroup(ip) {
  if (!net.isIPv6(ip)) return ip;
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return mapped[1];
  const [head, tail] = ip.split("%")[0].split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const zeros = tail === undefined ? 0 : 8 - left.length - right.length;
  return [...left, ...Array(Math.max(0, zeros)).fill("0"), ...right]
    .slice(0, 4).map((part) => parseInt(part, 16).toString(16)).join(":");
}

// Render 앞단의 Cloudflare가 직접 적는 헤더다. 요청자가 적어 보내면 Cloudflare가 거절한다.
// X-Forwarded-For는 요청자가 적은 값도 그대로 남으므로 쓰지 않는다.
function clientIp(req) {
  const ip = req.get("cf-connecting-ip")?.trim();
  if (ip && net.isIP(ip)) return ip;
  if (process.env.RENDER) console.warn("CF-Connecting-IP가 없어 비회원을 구분하지 못합니다.");
  return req.socket.remoteAddress || "unknown";
}

function visitorKey(req) {
  const user = verifyToken(req);
  if (user) return { key: `user:${user.userId}`, isUser: true };
  // IP는 개인정보이므로 원래 값을 알 수 없게 바꿔 저장한다.
  const hash = createHmac("sha256", process.env.JWT_SECRET || "local")
    .update(ipGroup(clientIp(req))).digest("hex").slice(0, 32);
  return { key: `ip:${hash}`, isUser: false };
}

// 읽고 쓰는 사이에 다른 요청이 끼어들지 않도록 $inc 한 번으로 세고 결과를 받는다.
async function countUse(id, expireAt) {
  const add = () => AiUsage.findOneAndUpdate(
    { _id: id },
    { $inc: { count: 1 }, $setOnInsert: { expireAt } },
    { upsert: true, returnDocument: "after" },
  ).lean();
  try {
    return (await add()).count;
  } catch (err) {
    // 그날의 첫 요청 둘이 동시에 문서를 만들면 한쪽이 실패하므로 다시 센다.
    if (err.code !== 11000) throw err;
    return (await add()).count;
  }
}

function checkInput(limit, body) {
  const value = body?.[limit.field];
  if (typeof value !== "string" || !value.trim()) return limit.empty;
  for (const [field, max] of Object.entries(limit.maxLength)) {
    const text = body[field] ?? "";
    if (typeof text !== "string" || text.trim().length > max) return limit.tooLong;
  }
  return null;
}

// AI를 부르기 전에 글 길이와 오늘 쓴 횟수를 확인한다. 실패한 첨삭도 요금이 나갈 수 있어
// 횟수를 돌려주지 않는다.
function limitAi(kind) {
  const limit = LIMITS[kind];
  return async (req, res, next) => {
    const invalid = checkInput(limit, req.body);
    if (invalid) return res.status(400).json({ status: "fail", error: invalid });

    const { key, isUser } = visitorKey(req);
    const now = Date.now();
    const today = Math.floor((now + KST_OFFSET_MS) / DAY_MS);
    const resetAt = (today + 1) * DAY_MS - KST_OFFSET_MS; // 다음 한국 시간 자정
    const day = new Date(today * DAY_MS).toISOString().slice(0, 10);
    let count;
    try {
      count = await countUse(`${kind}:${day}:${key}`, new Date(resetAt + DAY_MS));
    } catch (err) {
      // 횟수를 셀 수 없을 때 통과시키면 제한이 사라지므로 막는다.
      console.error("AI 사용량 확인 실패:", err);
      return res.status(503).json({
        status: "fail",
        error: "지금은 AI를 쓸 수 없어요. 잠시 후 다시 시도해 주세요.",
      });
    }

    const max = isUser ? limit.user : limit.guest;
    if (count > max) {
      res.set("Retry-After", String(Math.ceil((resetAt - now) / 1000)));
      const hint = isUser ? "" : ` 로그인하면 하루 ${limit.user}번까지 쓸 수 있어요.`;
      return res.status(429).json({
        status: "fail",
        error: `오늘 쓸 수 있는 ${limit.name} ${max}번을 모두 썼어요. 내일 다시 쓸 수 있어요.${hint}`,
      });
    }
    next();
  };
}

module.exports = { LIMITS, ipGroup, limitAi };
