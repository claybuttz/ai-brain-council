// The AI Brain Council - local web UI.
//   node serve.mjs            -> http://localhost:4747
// Watch the three reviews stream in side by side, the critiques, the chair's
// verdict, and a running token / cost meter. Reports are still saved to reports/.

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv, loadConfig, listLineups, runCouncil, listModels, buildBundle, estimate, hasKey, seatFor, followUp, listSittings, isSittingName, sittingRunning, lockIsLive } from "./council.mjs";
import { signInStatus, startSignIn, PROGRAMS, keyStatus } from "./signin.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4747);
loadEnv();

let running = false;
/*  A sign-in window this page opened, until its program reads signed in or three minutes pass
    (2026-12-20, whole-code review C13): a sitting started while it was open used the sign-in
    being changed under it. */
let signInOpen = null;
const signInBusy = () => (signInOpen && Date.now() < signInOpen.until ? signInOpen : null);
const SIGNIN_OPEN = "a sign-in window is open: finish signing in (or wait up to three minutes), then start the sitting";
/** A sitting run by something other than this page - the nightly or a command line - that is still alive (D13). */
function otherSittingRunning() {
  const root = path.join(HERE, "reports");
  try {
    for (const d of fs.readdirSync(root)) if (isSittingName(d) && sittingRunning(path.join(root, d))) return d;
    // The engine's test, process and heartbeat (2026-12-20 self-review B5/B20).
    if (lockIsLive(JSON.parse(fs.readFileSync(path.join(root, "nightly-local.lock"), "utf8")))) return "the nightly";
    return null;
  } catch { return null; }
}
/** What the sign-in panel last showed, answered while a sitting runs instead of asking the programs (C14). */
let lastSignIn = null;
/** What a program's sign-in said, to tell a new sign-in from the one it already had. */
const signInMark = (r) => (r ? `${r.state}|${r.expiresAt ?? ""}|${r.detail ?? ""}` : "none");

/*  The sitting in progress belongs to the server, not to the tab that started it
    (2026-12-19: an easier way for an AI to use the council).

    It used to live in one HTTP answer: the tab that pressed Convene saw it, a
    second tab saw "already running" and nothing else, and Claude had to click
    through the page to start one. Now every event is kept in `job` and sent to
    every open page (/watch), so:
      - any page shows the sitting in progress, whoever started it, from the
        first event - a page opened half-way is caught up;
      - the connector (mcp.mjs) can start one with "detach": the request
        returns at once and the sitting streams into the user's open page. A
        detached sitting is refused when no page is open: the rule is that
        a person can watch every sitting, and that is checked here, not left to the
        caller to remember;
      - /status says in a few lines where the sitting has got to.
    The guards are unchanged: the same Host and same-site checks, and only a
    JSON POST from this machine starts anything. */
let engine = { runCouncil, followUp };
/** Tests only: stand-ins for the sitting and the follow-up, so the page server can be exercised with no model. */
export function setEngineForTests(e) { engine = e ?? { runCouncil, followUp }; }

let job = null;            // the sitting in progress, or the last one: { id, kind, startedBy, startedAt, events, done, listeners }
let jobSeq = 0;
const watchers = new Set(); // open pages (their /watch connections)
const SSE = { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" };
const push = (res, obj) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch { /* that page has gone */ } };
/** A start request's body: a plain JSON object (2026-12-19, self-review B17/A19: JSON.parse("null") succeeds). */
const isBody = (p) => p !== null && typeof p === "object" && !Array.isArray(p);
const jobHead = (j) => ({ kind: j.kind, startedBy: j.startedBy, startedAt: j.startedAt, lineup: j.lineup ?? null, question: j.question ?? "" });

/** Start a sitting, a resume or a follow-up. The caller has already claimed `running`. */
function startJob(kind, meta, fn) {
  const j = { id: ++jobSeq, kind, startedAt: Date.now(), events: [], done: false, listeners: new Set(), ...meta };
  job = j;
  const send = (e) => {
    j.events.push(e);
    for (const l of j.listeners) push(l, e);
    for (const w of watchers) push(w, { job: j.id, e });
  };
  for (const w of watchers) push(w, { job: j.id, attach: jobHead(j) });
  (async () => {
    try {
      const out = await fn(send);
      // A sitting whose chair failed is not finished (2026-12-20, whole-code review A1/C7/D1/B2).
      if (out?.chairFailed) send({ type: "chairFailed", seconds: Math.round((Date.now() - j.startedAt) / 1000), message: "the chair failed: resume this sitting to have the chair write its verdict" });
      else send({ type: "finished", seconds: Math.round((Date.now() - j.startedAt) / 1000) });
    } catch (e) {
      send({ type: "fatal", message: e?.message ?? String(e) });
    } finally {
      running = false;
      j.done = true;
      j.endedAt = Date.now();
      for (const l of j.listeners) { try { l.end(); } catch { /* gone */ } }
      j.listeners.clear();
      for (const w of watchers) push(w, { job: j.id, end: true });
    }
  })();
  return j;
}

/** Answer a start request: the page that asked streams the sitting; the connector ("detach") gets one line back. */
function answerStart(res, j, detach) {
  if (detach) {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ started: true, job: j.id, watchers: watchers.size }));
    return;
  }
  res.writeHead(200, SSE);
  for (const e of j.events) push(res, e);
  if (j.done) { res.end(); return; }
  j.listeners.add(res);
  res.on("close", () => j.listeners.delete(res));
}

const NOBODY_WATCHING = `Nobody has the council page open, so nobody could watch this sitting. Ask the user to open http://localhost:${PORT} in their browser, then ask again.`;

/** Where the sitting has got to, in a few lines (for /status and the connector). */
function jobSummary(j) {
  if (!j) return null;
  const last = (type) => { for (let i = j.events.length - 1; i >= 0; i--) if (j.events[i].type === type) return j.events[i]; return null; };
  const seats = new Map();
  for (const e of j.events) {
    if (!["start", "done", "error"].includes(e.type)) continue;
    seats.set(`${e.round}:${e.member}`, { round: e.round, member: e.member, state: e.type === "start" ? "working" : e.type === "done" ? "done" : "failed" });
  }
  const r = last("rating")?.rating;
  return {
    job: j.id, kind: j.kind, startedBy: j.startedBy, running: !j.done,
    sitting: last("sitting")?.name ?? j.dir ?? null,
    lineup: j.lineup ?? null, question: j.question ?? "",
    seconds: Math.round(((j.endedAt ?? Date.now()) - j.startedAt) / 1000),
    stage: last("status")?.text ?? null,
    working: [...seats.values()].filter((x) => x.state === "working").map((x) => `round ${x.round}: ${x.member}`),
    // The newest of a call's usage and a resume's opening totals (D12): a resume showed $0 until its first new call.
    usd: Number((([...j.events].reverse().find((e) => e.type === "usage" || e.type === "totals"))?.totals?.usd ?? 0).toFixed(2)),
    // What the figure leaves out (2026-12-20 fifth self-review A19/C27): charges nobody knows, calls with no price.
    unknownCharges: ([...j.events].reverse().find((e) => e.type === "usage" || e.type === "totals"))?.totals?.unknownCharges ?? 0,
    unpriced: Boolean(([...j.events].reverse().find((e) => e.type === "usage" || e.type === "totals"))?.totals?.unpriced),
    planUsd: Number((([...j.events].reverse().find((e) => e.type === "usage" || e.type === "totals"))?.totals?.planUsd ?? 0).toFixed(2)),
    notes: j.events.filter((e) => ["warn", "error", "skip"].includes(e.type)).slice(-20).map((e) => `${e.member ?? "council"}: ${e.message ?? e.reason ?? ""}`),
    // score is null for a song nobody listened to; `ear` says how many listeners the by-ear scores rest on.
    // n: how many reviewers gave the overall score (2026-12-19, self-review A38) - one score is one reviewer's opinion.
    rating: r ? { score: r.overall.score, low: r.overall.low, high: r.overall.high, n: r.overall.n ?? null, target: r.target, split: Boolean(r.overall.split), ...(r.ear ? { ear: { names: r.ear.names, heardBy: r.ear.heardBy.length, of: r.ear.of } } : {}), ...(r.eye ? { eye: { names: r.eye.names, seenBy: r.eye.seenBy.length, shown: (r.eye.shown ?? []).length, of: r.eye.of } } : {}), ...(r.caveat ? { caveat: r.caveat } : {}) } : null,
    report: last("report")?.file ?? null,
    finished: Boolean(last("finished")),
    chairFailed: Boolean(last("chairFailed")),
    failed: last("fatal")?.message ?? last("chairFailed")?.message ?? null,
  };
}

/*  Only this page may start a sitting (v2). v1 accepted a POST from any web page
    the browser had open: a text/plain body needs no preflight and still parsed. */
const MAX_BODY = 25 * 1024 * 1024;
function fromThisPage(req) {
  const origin = req.headers.origin;
  const site = req.headers["sec-fetch-site"];
  if (origin && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return false;
  if (site && !["same-origin", "none"].includes(site)) return false;
  return /application\/json/.test(req.headers["content-type"] ?? "");
}
async function readBody(req) {
  let body = "";
  for await (const c of req) {
    body += c;
    if (body.length > MAX_BODY) throw new Error("body too large");
  }
  return body;
}

/*  Nothing a request does may stop the server (2026-12-04, security review).
    The handler is async, and an error thrown inside it used to be an unhandled
    rejection, which ends the Node process: a request for "//" (not a URL) or
    for /reports/<a sitting's folder> (a directory, not a file) killed the page
    and any sitting in progress with it - and any web page open in the browser
    could send the first one. Every error now answers 500 and is logged. */
const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    console.error(`[${new Date().toISOString()}] ${req.method} ${req.url}: ${e?.stack ?? e}`);
    try {
      if (!res.headersSent) res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      res.end("the council page hit an error handling that request; it is still running");
    } catch { /* the connection is gone */ }
  });
});

async function handle(req, res) {
  /*  Only requests addressed to this machine by name are answered. Without
      this, a web page under another name that is made to resolve to 127.0.0.1
      ("DNS rebinding") is same-origin with this server as far as the browser
      is concerned, and could read the saved reports - code and security
      findings - through it. Proven on a copy: a foreign Host got a report. */
  const host = String(req.headers.host ?? "").toLowerCase();
  if (host !== `localhost:${PORT}` && host !== `127.0.0.1:${PORT}`) { res.writeHead(403); res.end("this page answers only as localhost"); return; }

  let url;
  try { url = new URL(req.url, `http://localhost:${PORT}`); } catch { res.writeHead(400); res.end("not a path"); return; }

  /*  Another site may not make this server do anything, even where it could
      not read the answer: /models calls four vendors with the API keys, and a
      request is all it takes. Browsers say where a request came from;
      "same-origin" is this page, "none" is the address bar. /walk/step is the
      one route another site is meant to call, and it checks its own origin. */
  const site = req.headers["sec-fetch-site"];
  if (url.pathname !== "/walk/step" && site && !["same-origin", "none"].includes(site)) { res.writeHead(403); res.end("only this page"); return; }

  if (url.pathname === "/" && req.method === "GET") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(fs.readFileSync(path.join(HERE, "ui.html"), "utf8"));
    return;
  }

  /*  A recorded walk: a signed-in browser tab captures itself (html2canvas)
      and posts each step here. Cross-origin on purpose — the app page lives
      on its own https address and this server on localhost, which Chrome
      treats as trustworthy from https. Writes only under inputs/walks/. */
  if (url.pathname === "/walk/step") {
    // access-control-allow-private-network: Chrome's Private Network Access
    // check for a public https page calling localhost; without it "Failed to fetch".
    /*  Only the app being walked and this machine may post a step (2026-11-26,
        self-review D17/B26/C8/A33). It was "*", so any website a browser had
        open could write files into inputs/walks/ through localhost. */
    // The app's address goes in council.config.json "walkOrigins", e.g. ["https://app.example.com"].
    // Nothing is listed as shipped: until you add one, only this machine may post.
    const origin = req.headers.origin ?? "";
    const walkOrigins = loadConfig().walkOrigins ?? [];
    const okOrigin = walkOrigins.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    if (!okOrigin) { res.writeHead(403); res.end("origin not allowed"); return; }
    const cors = { "access-control-allow-origin": origin, "vary": "Origin", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type", "access-control-allow-private-network": "true" };
    if (req.method === "OPTIONS") { res.writeHead(204, cors); res.end(); return; }
    if (req.method !== "POST") { res.writeHead(405, cors); res.end(); return; }
    let step;
    try { step = JSON.parse(await readBody(req)); } catch { res.writeHead(400, cors); res.end("bad or too large"); return; }
    // `null` or a bare number parsed fine and then threw on step.walk, inside an unguarded handler (D18).
    if (!step || typeof step !== "object" || Array.isArray(step)) { res.writeHead(400, cors); res.end("expected an object"); return; }
    const safe = (s) => String(s ?? "").replace(/[^a-z0-9-]+/gi, "-").replace(/^-|-$/g, "").slice(0, 60);
    const walk = safe(step.walk) || "walk";
    const n = String(Number(step.step) || 0).padStart(2, "0");
    const name = `step-${n}-${safe(step.name) || "step"}`;
    const dir = path.join(HERE, "inputs", "walks", walk);
    fs.mkdirSync(dir, { recursive: true });
    // A walk is a few dozen steps. A cap, so a page that goes wrong (or is made to) cannot fill the disk.
    if (fs.readdirSync(dir).length >= 400) { res.writeHead(413, cors); res.end("this walk already has 400 files; start a new walk name"); return; }
    const written = [];
    if (typeof step.png === "string" && step.png.startsWith("data:image/png;base64,")) {
      fs.writeFileSync(path.join(dir, `${name}.png`), Buffer.from(step.png.slice("data:image/png;base64,".length), "base64"));
      written.push(`${name}.png`);
    }
    if (typeof step.text === "string") {
      fs.writeFileSync(path.join(dir, `${name}.txt`), step.text, "utf8");
      written.push(`${name}.txt`);
    }
    res.writeHead(200, { ...cors, "content-type": "application/json" });
    res.end(JSON.stringify({ dir, written }));
    return;
  }

  if (url.pathname === "/config") {
    let config;
    try { config = loadConfig(url.searchParams.get("lineup") || "default"); }
    catch (e) { res.writeHead(400, { "content-type": "application/json" }); res.end(JSON.stringify({ error: e.message })); return; }
    // "claude-code": a seat that sits through the Claude Code program rather than an API key.
    const keys = { anthropic: hasKey("anthropic"), openai: hasKey("openai"), xai: hasKey("xai"), google: hasKey("google"), "claude-code": hasKey("claude-code"), codex: hasKey("codex"), "grok-build": hasKey("grok-build") };
    res.writeHead(200, { "content-type": "application/json" });
    // A "trial" member never sits in a sitting, so it is not shown or priced as if it would (2026-12-19, self-review D12).
    res.end(JSON.stringify({ lineup: config._lineupName, members: config.members.filter((m) => !m.trial), chair: config.chair, verifier: config.verifier ?? null, keys, running, rates: Boolean(config.rating && config.rating.enabled !== false) }));
    return;
  }

  // The lineups the page can pick from (council.config.json = "default", and council.config.<name>.json).
  if (url.pathname === "/lineups") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(listLineups()));
    return;
  }

  if (url.pathname === "/models") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(await listModels(loadConfig())));
    return;
  }

  if (url.pathname === "/reports") {
    const dir = path.join(HERE, "reports");
    const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".md")).sort().reverse() : [];
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(files));
    return;
  }

  if (url.pathname.startsWith("/reports/")) {
    // A report is a .md FILE directly in reports/ - not a sitting's folder, and nothing outside it.
    const name = path.basename(url.pathname);
    const f = path.join(HERE, "reports", name);
    if (!name.endsWith(".md") || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); res.end("no such report"); return; }
    res.writeHead(200, { "content-type": "text/markdown; charset=utf-8" });
    res.end(fs.readFileSync(f, "utf8"));
    return;
  }

  /*  Every open page holds this open. It is caught up on a sitting already in
      progress, then sent each event as it happens - whoever started it. */
  if (url.pathname === "/watch" && req.method === "GET") {
    res.writeHead(200, SSE);
    push(res, { hello: true });
    if (job && !job.done) {
      push(res, { job: job.id, attach: jobHead(job) });
      for (const e of job.events) push(res, { job: job.id, e });
    }
    watchers.add(res);
    req.on("close", () => watchers.delete(res));
    return;
  }

  if (url.pathname === "/status" && req.method === "GET") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ running, watchers: watchers.size, current: jobSummary(job) }));
    return;
  }

  /* What would be sent, and a rough cost, before anything is spent. */
  if (url.pathname === "/preview" && req.method === "POST") {
    if (!fromThisPage(req)) { res.writeHead(403); res.end("only this page"); return; }
    try {
      const params = JSON.parse(await readBody(req));
      const config = loadConfig(params.lineup || "default");
      const b = await buildBundle(params.target, config);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ files: b.files, totalFiles: b.totalFiles, chars: b.chars, images: b.images.length, manifest: b.manifest, estimate: estimate(b, config, config.members.filter((m) => !m.trial).map(seatFor).filter(Boolean)) }));
    } catch (e) {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  /*  Sign-ins (2026-12-19): whether Claude Code, Codex and Grok Build are
      signed in to your plans, and a button that opens a program's own sign-in in a
      window of its own (signin.mjs has the rules). Nothing from the request reaches
      the command but which of the three programs; not while a sitting runs, since
      a seat may be using that sign-in. */
  if (url.pathname === "/signin" && req.method === "GET") {
    res.writeHead(200, { "content-type": "application/json" });
    // Any sitting, this page's or one run elsewhere (2026-12-20 fifth self-review B7/C25).
    const busy = running || Boolean(otherSittingRunning());
    // While a sitting runs the programs are not asked (C14): the panel shows what it last saw, marked so.
    if (busy && lastSignIn) { res.end(JSON.stringify(lastSignIn.map((r) => ({ ...r, asOf: "before this sitting" })))); return; }
    // Never read before this sitting began (2026-12-20 self-review B18/D27): still not asked now.
    if (busy) { res.end(JSON.stringify(PROGRAMS.map((p) => ({ vendor: p.vendor, name: p.name, account: p.account, state: "unknown", detail: "Not checked while a sitting runs: look again when it has finished.", asOf: "not checked during this sitting" })))); return; }
    const list = await signInStatus();
    lastSignIn = list;
    /*  The block lifts when the program reads signed in AND its status changed since the window was
        opened (2026-12-20 fifth self-review A8/C24): one already signed in lifted it on the next look,
        while the window was still open. Otherwise it lasts its three minutes. */
    if (signInOpen && list.some((r) => r.vendor === signInOpen.vendor && r.state === "signed-in" && signInMark(r) !== signInOpen.before)) signInOpen = null;
    res.end(JSON.stringify(list));
    return;
  }
  // The API keys in .env: there, accepted, and listing the models the lineups use. Free; the key never leaves this server.
  if (url.pathname === "/keys" && req.method === "GET") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(await keyStatus()));
    return;
  }
  if (url.pathname === "/signin" && req.method === "POST") {
    if (!fromThisPage(req)) { res.writeHead(403); res.end("only this page"); return; }
    let p;
    try { p = JSON.parse(await readBody(req)); } catch { res.writeHead(400); res.end("bad json"); return; }
    const vendor = isBody(p) ? p.vendor : null;
    if (!PROGRAMS.some((x) => x.vendor === vendor)) { res.writeHead(400); res.end("not a program the council signs in"); return; }
    if (running) { res.writeHead(409); res.end("a sitting is running: sign in after it finishes"); return; }
    const other = otherSittingRunning();
    if (other) { res.writeHead(409); res.end(`a sitting is running (${other}): sign in after it finishes`); return; }
    // One window at a time (D26), and the block on sittings set before it opens (B27/D25/A6).
    if (signInBusy()) { res.writeHead(409); res.end(`a sign-in window for ${PROGRAMS.find((x) => x.vendor === signInOpen.vendor)?.name ?? signInOpen.vendor} is already open: finish it first (or wait up to three minutes)`); return; }
    signInOpen = { vendor, until: Date.now() + 3 * 60_000, before: signInMark(lastSignIn?.find((r) => r.vendor === vendor)) };
    try {
      const r = await startSignIn(vendor);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, ...r }));
    } catch (e) { signInOpen = null; res.writeHead(400, { "content-type": "application/json" }); res.end(JSON.stringify({ error: e.message })); }
    return;
  }

  if (url.pathname === "/sittings") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(listSittings().slice(0, 30)));
    return;
  }

  /* Resume a stopped sitting, or ask its chair a follow-up — streamed like /run, one at a time. */
  if ((url.pathname === "/resume" || url.pathname === "/followup") && req.method === "POST") {
    if (!fromThisPage(req)) { res.writeHead(403); res.end("only this page"); return; }
    if (running) { res.writeHead(409); res.end("a council is already sitting"); return; }
    if (signInBusy()) { res.writeHead(409); res.end(SIGNIN_OPEN); return; }
    { const other = otherSittingRunning(); if (other) { res.writeHead(409); res.end(`a sitting is running (${other}): start this after it finishes`); return; } }
    running = true;
    let params;
    try { params = JSON.parse(await readBody(req)); } catch { running = false; res.writeHead(400); res.end("bad json"); return; }
    if (!isBody(params)) { running = false; res.writeHead(400); res.end("the body must be a JSON object"); return; }
    if (!params.dir) { running = false; res.writeHead(400); res.end("dir required"); return; }
    if (!isSittingName(path.basename(String(params.dir)))) { running = false; res.writeHead(400); res.end("not a sitting's name"); return; }
    if (params.detach && !watchers.size) { running = false; res.writeHead(409); res.end(NOBODY_WATCHING); return; }
    const resume = url.pathname === "/resume";
    const j = startJob(resume ? "resume" : "followup", { startedBy: params.detach ? "connector" : "page", dir: path.basename(String(params.dir)), question: resume ? "" : String(params.question ?? "").slice(0, 200) }, (send) =>
      resume ? engine.runCouncil({ resume: params.dir, config: loadConfig(), onEvent: send })
        : engine.followUp({ dir: params.dir, question: params.question, deep: Boolean(params.deep), config: loadConfig(), onEvent: send }));
    answerStart(res, j, Boolean(params.detach));
    return;
  }

  if (url.pathname === "/run" && req.method === "POST") {
    if (!fromThisPage(req)) { res.writeHead(403); res.end("only this page may start a sitting"); return; }
    // Claim the slot before reading the body, so two quick presses cannot both start.
    if (running) { res.writeHead(409); res.end("a council is already sitting"); return; }
    if (signInBusy()) { res.writeHead(409); res.end(SIGNIN_OPEN); return; }
    // The nightly or a sitting from a command line (2026-12-20 self-review B33/C9): it was refused only for sign-in.
    { const other = otherSittingRunning(); if (other) { res.writeHead(409); res.end(`a sitting is running (${other}): start this after it finishes`); return; } }
    running = true;
    let params;
    try { params = JSON.parse(await readBody(req)); } catch { running = false; res.writeHead(400); res.end("bad json"); return; }
    if (!isBody(params)) { running = false; res.writeHead(400); res.end("the body must be a JSON object"); return; }
    if (!params.target) { running = false; res.writeHead(400); res.end("target required"); return; }
    let config;
    try { config = loadConfig(params.lineup || "default"); } catch (e) { running = false; res.writeHead(400); res.end(e.message); return; }

    if (params.detach && !watchers.size) { running = false; res.writeHead(409); res.end(NOBODY_WATCHING); return; }
    const j = startJob("run", { startedBy: params.detach ? "connector" : "page", lineup: config._lineupName, question: String(params.question ?? "").split(/\r?\n/)[0].slice(0, 200) }, (send) =>
      engine.runCouncil({ target: params.target, question: params.question || undefined, facts: params.facts || undefined, config, onEvent: send }));
    answerStart(res, j, Boolean(params.detach));
    return;
  }

  res.writeHead(404); res.end("not found");
}

export { server };
// The tests import this file and listen on a port of their own.
if (!process.env.COUNCIL_SERVE_NO_LISTEN) {
  server.listen(PORT, "127.0.0.1", () => {
    console.log(`The AI Brain Council is sitting at http://localhost:${PORT}`);
  });
}
