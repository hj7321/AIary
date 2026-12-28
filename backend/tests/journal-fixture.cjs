// Local browser fixture. Run Next on 127.0.0.1:34139 with
// NEXT_PUBLIC_API_URL=http://127.0.0.1:54139, then node tests/journal-fixture.cjs
// from backend. Open http://127.0.0.1:54139/qa. No dotenv, DB or AI provider.
const http = require("node:http");
const net = require("node:net");
const { randomBytes } = require("node:crypto");
const express = require("express");
const jwt = require("jsonwebtoken");
const { installMemoryDb } = require("./support/memory-db.cjs");
const { requireAuth } = require("../middleware/auth");
const { limitAi } = require("../middleware/aiLimit");

function createFixture() {
  const app = express();
  const db = installMemoryDb();
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = randomBytes(32).toString("hex");
  const state = { failure: 0, analysis: 100, save: 0, writes: 0, cold: 0, coldUntil: 0 };
  const switches = {
    Normal: { failure: 0 },
    "Fail writes 500": { failure: 500 },
    "Fail writes 401": { failure: 401 },
    "Slow analysis (5s)": { analysis: 5000 },
    "Fast analysis": { analysis: 100 },
    "Slow saves (3s)": { save: 3000 },
    "Fast saves": { save: 0 },
    "Cold start (25s)": { cold: 25000, coldUntil: 0 },
  };
  app.use(express.json());
  app.get("/qa", (_req, res) => res.type("html").send(`
    <!doctype html><meta charset="utf-8"><title>Journal QA</title>
    <h1>Local test accounts</h1>
    <button onclick="signIn('A')">Sign in A</button>
    <button onclick="signIn('B')">Sign in B</button>
    <button onclick="signIn('guest')">Guest</button>
    <h2>In-memory API</h2>
    ${Object.keys(switches).map(label => '<button onclick="toggle(this.textContent)">' + label + '</button>').join(" ")}
    <pre id="status">${JSON.stringify(state)}</pre>
    <script>
      async function signIn(id) {
        if (id === 'guest') {
          localStorage.removeItem('aiary_user');
          localStorage.removeItem('aiary_token');
        } else {
          const res = await fetch('/qa/session/' + id, {method:'POST'});
          const session = await res.json();
          localStorage.setItem('aiary_user', JSON.stringify(session.user));
          localStorage.setItem('aiary_token', session.token);
        }
        location.assign('/journal');
      }
      async function toggle(mode) {
        const res = await fetch('/qa/mode', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({mode})});
        document.getElementById('status').textContent = await res.text();
      }
    </script>`));
  app.post("/qa/mode", (req, res) => {
    if (!Object.hasOwn(switches, req.body.mode)) return res.sendStatus(400);
    res.json(Object.assign(state, switches[req.body.mode]));
  });
  app.post("/qa/session/:id", (req, res) => {
    const { id } = req.params;
    if (!["A", "B"].includes(id)) return res.sendStatus(404);
    const user = { id, name: "Learner " + id, email: id + "@example.test" };
    const token = jwt.sign({ ...user, userId: id }, process.env.JWT_SECRET, { expiresIn: "1h" });
    res.json({ user, token });
  });
  // The first request wakes the server; every request waits until it is up.
  app.use("/api", (_req, _res, next) => {
    if (state.cold) {
      state.coldUntil = Date.now() + state.cold;
      state.cold = 0;
    }
    setTimeout(next, Math.max(0, state.coldUntil - Date.now()));
  });
  app.get("/api/auth/me", requireAuth, (req, res) => {
    const { userId, name, email } = req.user;
    res.json({ user: { id: userId, name, email } });
  });
  app.post("/api/diary/analyze", limitAi("analyze"), (req, res) => {
    const { content, plan } = req.body;
    const corrections = content.split(/(?<=\.)\s+/).map((sentence) => ({
      originalSentence: sentence,
      correctedSentence: sentence.replace("forgot bringing", "forgot to bring").replace("so hard", "heavily"),
      type: sentence.includes("forgot bringing") ? "grammar" : "expression",
      reason: "테스트 첨삭",
      similarExpressions: ["get soaked"],
      extraExamples: [],
    }));
    const data = {
      corrections, comment: "Reviewed: " + content, commentKo: "테스트 코멘트",
      rewrites: plan === "pro" ? { casual: "Casual " + content, professional: "Formal " + content, native: "Native " + content } : null,
      grammarPatterns: [],
      modelUsed: "fixture",
    };
    setTimeout(() => res.json({ status: "success", data }), state.analysis);
  });
  app.post("/api/vocab/translate", limitAi("translate"), (_req, res) => {
    res.json({ status: "success", data: { meaningKo: "테스트 뜻" } });
  });
  app.use("/api", (req, res, next) => {
    if (req.method === "GET") return next();
    state.writes++;
    if (state.failure) return res.status(state.failure).json({ error: "Simulated failure" });
    setTimeout(next, state.save);
  }, require("../routes/data"));
  app.use("/api", (_req, res) => res.sendStatus(404));

  // Proxy the local Next document and development WebSocket on the QA origin.
  const target = { host: "127.0.0.1", port: 34139 };
  app.get("/{*path}", (req, res) => {
    const request = http.get({ ...target, path: req.url, headers: req.headers }, (upstream) => {
      res.writeHead(upstream.statusCode, upstream.headers);
      upstream.pipe(res);
    });
    request.on("error", () => res.sendStatus(502));
  });
  const server = http.createServer(app);
  server.on("upgrade", (req, socket, head) => {
    const upstream = net.connect(target, () => {
      const headers = Object.entries(req.headers).map(([key, val]) => key + ": " + val);
      upstream.write("GET " + req.url + " HTTP/1.1\r\n" + headers.join("\r\n") + "\r\n\r\n");
      upstream.write(head);
      socket.pipe(upstream).pipe(socket);
    });
    upstream.on("error", () => socket.destroy());
    socket.on("error", () => upstream.destroy());
  });
  server.on("close", () => {
    db.restore();
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  return server;
}

if (require.main === module) {
  createFixture().listen(54139, "127.0.0.1", () => console.log("http://127.0.0.1:54139/qa"));
}

module.exports = { createFixture };
