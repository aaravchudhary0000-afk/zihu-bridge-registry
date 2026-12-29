// Zihu bridge registry — tiny Render web service for the Hinglish AI (Zihu) app.
// POST /register  {url}  Authorization: Bearer <REGISTER_SECRET>   <- Kaggle bridge registers its current public tunnel URL
// GET  /zihu/bridge                                                   -> {url, bridge_url, updated_at, age_s}  <- app auto-discovers the bridge URL
// GET  /healthz                                                       -> {ok:true}
// State is kept in memory and mirrored to STATE_FILE (default /tmp) so a restart on the same instance keeps it.
const http = require("http");
const fs = require("fs");
const STATE_FILE = process.env.STATE_FILE || "/tmp/zihu_bridge_state.json";
const SECRET = process.env.REGISTER_SECRET || "";
let state = { url: "", updated_at: 0, version: "" };
try { state = Object.assign(state, JSON.parse(fs.readFileSync(STATE_FILE, "utf8"))); } catch (e) {}

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" });
  res.end(body);
}
function safeEq(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && require("crypto").timingSafeEqual(x, y);
}
const server = http.createServer((req, res) => {
  const path = (req.url || "/").split("?")[0];
  if (req.method === "OPTIONS") return send(res, 204, {});
  if (req.method === "GET" && (path === "/healthz" || path === "/")) return send(res, 200, { ok: true, service: "zihu-bridge-registry", registered: !!state.url });
  if (req.method === "GET" && (path === "/zihu/bridge" || path === "/lookup")) {
    if (!state.url) return send(res, 404, { ok: false, error: "no_bridge_registered" });
    return send(res, 200, { ok: true, url: state.url, bridge_url: state.url, updated_at: state.updated_at, age_s: Math.round((Date.now() - state.updated_at) / 1000), version: state.version });
  }
  if (req.method === "POST" && path === "/register") {
    if (!SECRET) return send(res, 503, { ok: false, error: "register_secret_not_configured" });
    const auth = req.headers.authorization || "";
    if (!safeEq(auth.replace(/^Bearer\s+/i, ""), SECRET)) return send(res, 401, { ok: false, error: "unauthorized" });
    let body = "";
    req.on("data", (c) => { body += c; if (body.length > 4096) req.destroy(); });
    req.on("end", () => {
      let j = {};
      try { j = JSON.parse(body || "{}"); } catch (e) { return send(res, 400, { ok: false, error: "bad_json" }); }
      const u = String(j.url || "").trim().replace(/\/+$/, "");
      if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(u)) return send(res, 400, { ok: false, error: "bad_url" });
      state = { url: u, updated_at: Date.now(), version: String(j.version || "").slice(0, 40) };
      try { fs.writeFileSync(STATE_FILE, JSON.stringify(state)); } catch (e) {}
      return send(res, 200, { ok: true, url: state.url });
    });
    return;
  }
  send(res, 404, { ok: false, error: "not_found" });
});
const port = process.env.PORT || 10000;
server.listen(port, "0.0.0.0", () => console.log("zihu-bridge-registry listening on " + port));
