// The sitting that every page can follow, and the connector (mcp.mjs) on top of
// it (2026-12-19). The page server runs in this process on a spare port with a
// stand-in sitting; the connector is started as Claude Code would start it and
// spoken to in its own protocol. No model is called, and the stand-in's sitting
// is saved in a test folder that is removed. Run: node tests/connector.test.mjs
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 4792;
process.env.PORT = String(PORT);
process.env.COUNCIL_SERVE_NO_LISTEN = "1";
const { server, setEngineForTests } = await import("../serve.mjs");

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ok  ", m); } else { fail++; console.log("  FAIL", m); } };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "council-connector-"));
const reports = path.join(tmp, "reports");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(25); } return false; };

/*  The stand-in sitting: emits what a real one emits, saves the files the
    connector reads, and waits at a gate so a test can look at it mid-way. */
let gate = null;       // a promise the sitting waits on after round 1, when a test sets one
let calls = [];
const NAME = "2026-12-19T10-00-00";
setEngineForTests({
  runCouncil: async ({ target, question, config, onEvent, resume }) => {
    calls.push({ target, question, lineup: config?._lineupName, resume });
    if (target === "explode") throw new Error("fewer than two reviews came back; nothing to compare");
    if (target === "chairfail") { onEvent({ type: "sitting", name: NAME }); return { chairFailed: true }; }
    const dir = path.join(reports, NAME);
    fs.mkdirSync(dir, { recursive: true });
    onEvent({ type: "sitting", name: NAME });
    onEvent({ type: "status", text: "Round 1: 2 independent reviews" });
    onEvent({ type: "start", round: 1, member: "one", model: "m1", role: "story" });
    onEvent({ type: "delta", round: 1, member: "one", text: "{\"findings\":[]}" });
    if (gate) await gate;
    onEvent({ type: "done", round: 1, member: "one" });
    onEvent({ type: "warn", round: 1, member: "two", message: "answer was cut off at the token limit" });
    onEvent({ type: "usage", round: 1, member: "one", model: "m1", input: 10, output: 5, usd: 1.234, priced: true, seconds: 1, totals: { input: 10, output: 5, usd: 1.234 } });
    const rating = { target: 9, overall: { score: 7, low: 6, high: 8.5, n: 3, split: true }, dimensions: [], reviewers: [] };
    onEvent({ type: "rating", rating, history: [] });
    fs.writeFileSync(path.join(dir, "question.txt"), question ?? "");
    fs.writeFileSync(path.join(dir, "ledger.json"), JSON.stringify([{ usd: 1.234 }]));
    fs.writeFileSync(path.join(dir, "rating.json"), JSON.stringify({ sitting: NAME, ...rating }));
    fs.writeFileSync(path.join(dir, "verdict.md"), `## The council's rating: 7 / 10\n\n${"The chair's words. ".repeat(200)}\nTHE-END`);
    fs.writeFileSync(path.join(dir, "findings-final.json"), JSON.stringify([
      { id: "A1", standing: "confirmed", severity: "high", claim: "Anna's age goes backwards.", file: "ch1.md", line: 6, fix: "Make her thirty.", verify: { verdict: "supported" } },
      { id: "B1", standing: "rejected", severity: "low", claim: "The well is impossible.", file: "ch1.md", line: 4, fix: "Cut it.", verify: { verdict: "contradicted" } },
    ]));
    fs.writeFileSync(path.join(dir, "report.md"), "# report");
    onEvent({ type: "report", file: path.join(reports, `council-${NAME}.md`), markdown: "# report", totals: { usd: 1.234 }, seconds: 1 });
  },
  followUp: async ({ dir, question, onEvent }) => {
    onEvent({ type: "start", round: 4, member: "chair", model: "c", role: "follow-up" });
    fs.writeFileSync(path.join(reports, dir, "followup-1.md"), `# Follow-up 1\n**Question:** ${question}\n\nBecause line 3 says thirty.`);
    onEvent({ type: "done", round: 4, member: "chair" });
  },
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));

const req = (pathName, { method = "GET", headers = {}, body } = {}) => new Promise((resolve) => {
  const r = http.request({ host: "127.0.0.1", port: PORT, path: pathName, method, headers: { Host: `localhost:${PORT}`, ...headers } }, (res) => {
    let data = ""; res.on("data", (c) => (data += c)); res.on("end", () => resolve({ status: res.statusCode, data }));
  });
  r.on("error", (e) => resolve({ status: 0, data: e.code }));
  if (body) r.write(body);
  r.end();
});
const post = (pathName, obj, headers = {}) => req(pathName, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(obj) });
const status = async () => JSON.parse((await req("/status")).data);
/** An open page: holds /watch open and keeps what it is sent. */
const openPage = () => new Promise((resolve) => {
  const got = [];
  const r = http.request({ host: "127.0.0.1", port: PORT, path: "/watch", headers: { Host: `localhost:${PORT}` } }, (res) => {
    let buf = "";
    res.on("data", (c) => { buf += c; let i; while ((i = buf.indexOf("\n\n")) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 2); if (l.startsWith("data: ")) got.push(JSON.parse(l.slice(6))); } });
    resolve({ got, status: res.statusCode, close: () => r.destroy() });
  });
  r.end();
});

/** The connector, started as Claude Code starts it, spoken to in JSON-RPC over stdio. */
function connector(port = PORT) {
  const child = spawn(process.execPath, [path.join(HERE, "mcp.mjs")], { env: { ...process.env, COUNCIL_PORT: String(port), COUNCIL_REPORTS_DIR: reports } });
  let buf = ""; const got = []; let n = 0; let noise = "";
  child.stdout.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (!l.trim()) continue; try { got.push(JSON.parse(l)); } catch { noise += l; } } });
  child.stderr.on("data", () => {});
  const send = (o) => child.stdin.write(`${JSON.stringify(o)}\n`);
  const ask = async (method, params) => { const id = ++n; send({ jsonrpc: "2.0", id, method, params }); let m; await until(() => (m = got.find((x) => x.id === id)), 70000); return m; };
  const call = async (name, args = {}) => { const m = await ask("tools/call", { name, arguments: args }); return { text: m?.result?.content?.[0]?.text ?? "", isError: Boolean(m?.result?.isError) }; };
  const start = async () => { const init = await ask("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "0" } }); send({ jsonrpc: "2.0", method: "notifications/initialized" }); return init; };
  return { start, ask, call, stop: () => child.kill(), noise: () => noise };
}

try {
  console.log("\n== a sitting belongs to the server: every open page can follow it ==");
  ok((await status()).current === null && (await status()).watchers === 0, "before anything runs: no sitting, no page open");
  const refused = await post("/run", { target: "book", lineup: "books", detach: true });
  ok(refused.status === 409 && /Nobody has the council page open/.test(refused.data) && calls.length === 0, "a detached start with no page open is refused, and nothing runs: the user could not have watched it");
  ok((await status()).running === false, "and the slot is free again");

  const pageA = await openPage();
  await until(() => pageA.got.some((m) => m.hello));
  ok(pageA.status === 200 && (await status()).watchers === 1, "an open page is counted");

  let open; gate = new Promise((r) => (open = r));
  const started = await post("/run", { target: "book", lineup: "books", question: "1. Is it ready?\n2. What next?", detach: true });
  ok(started.status === 200 && JSON.parse(started.data).started === true && JSON.parse(started.data).watchers === 1, "with a page open, a detached start answers at once instead of holding the request for the whole sitting");
  await until(() => pageA.got.some((m) => m.e?.type === "delta"));
  const attach = pageA.got.find((m) => m.attach);
  ok(attach && attach.attach.startedBy === "connector" && attach.attach.lineup === "books" && attach.attach.question === "1. Is it ready?", "the open page is told a sitting has started, who started it, and its first question");
  ok(pageA.got.filter((m) => m.e).map((m) => m.e.type).join() === "sitting,status,start,delta", "and is sent its events as they happen");
  const mid = await status();
  ok(mid.running && mid.current.sitting === NAME && mid.current.stage === "Round 1: 2 independent reviews" && mid.current.working.join() === "round 1: one" && mid.current.startedBy === "connector", "/status says where it has got to: the stage, and who is working");
  ok((await post("/run", { target: "book", detach: true })).status === 409 && (await post("/run", { target: "book" })).status === 409 && calls.length === 1, "one sitting at a time: a second start, from the connector or a page, is refused");

  const pageB = await openPage();
  await until(() => pageB.got.some((m) => m.e?.type === "delta"));
  ok(pageB.got.filter((m) => m.e).map((m) => m.e.type).join() === "sitting,status,start,delta" && pageB.got.find((m) => m.attach).attach.startedAt === attach.attach.startedAt, "a page opened half-way is caught up from the first event, with the sitting's own start time");

  open(); gate = null;
  await until(async () => !(await status()).running);
  const done = await status();
  ok(done.current.finished && !done.current.failed && done.current.usd === 1.23 && done.current.report.endsWith(`council-${NAME}.md`), "when it has finished, /status has the cost and the report");
  ok(done.current.rating.score === 7 && done.current.rating.low === 6 && done.current.rating.high === 8.5 && done.current.rating.split === true, "and the rating with its range, marked split");
  ok(done.current.notes.some((n) => /two: answer was cut off/.test(n)), "warnings are kept, so a cut-off answer is not lost on a caller that was not watching");
  ok(pageA.got.at(-1).end === true && pageA.got.at(-2).e.type === "finished" && pageB.got.at(-1).end === true, "every page is told it has ended");

  const before = pageA.got.length;
  const own = await post("/run", { target: "book", lineup: "books" });
  ok(own.status === 200 && own.data.split("\n\n").filter(Boolean).map((l) => JSON.parse(l.slice(6)).type).join() === "sitting,status,start,delta,done,warn,usage,rating,report,finished", "a page that starts a sitting itself still gets the whole stream on its own request, as before");
  await until(() => pageA.got.at(-1).end === true && pageA.got.length > before);
  ok(pageA.got.slice(before).find((m) => m.attach).attach.startedBy === "page", "and the other open pages see that one too");

  // A sitting whose chair failed is not reported as finished (2026-12-20, whole-code review A1/C7/D1/B2).
  await post("/run", { target: "chairfail", detach: true });
  await until(async () => !(await status()).running);
  const cf = (await status()).current;
  ok(cf.chairFailed === true && cf.finished === false && /chair failed/.test(cf.failed ?? ""), "a sitting whose chair failed is not called finished on /status, and says why");
  await post("/run", { target: "explode", detach: true });
  await until(async () => !(await status()).running);
  ok(/fewer than two reviews/.test((await status()).current.failed) && (await status()).running === false, "a sitting that fails says why, and frees the slot");

  console.log("\n== the new routes keep the page's guards ==");
  ok((await req("/watch", { headers: { "sec-fetch-site": "cross-site" } })).status === 403 && (await req("/status", { headers: { "sec-fetch-site": "cross-site" } })).status === 403, "another site cannot watch a sitting or ask its status");
  ok((await req("/status", { headers: { Host: `attacker.example:${PORT}` } })).status === 403, "nor a page under another host name");
  ok((await post("/run", { target: "book", detach: true }, { Origin: "https://attacker.example", "sec-fetch-site": "cross-site" })).status === 403, "a detached start from another site is refused like any other start");
  ok((await req("/run", { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ target: "book", detach: true }) })).status === 403, "and so is one that is not a JSON request (a form on any web page can send text/plain)");
  pageB.close();
  await until(async () => (await status()).watchers === 1);
  ok((await status()).watchers === 1, "a page that is closed stops being counted");

  console.log("\n== the connector, as Claude Code starts it ==");
  calls = [];
  const c = connector();
  const init = await c.start();
  ok(init?.result?.serverInfo?.name === "ai-brain-council" && /Never start a sitting any other way/.test(init.result.instructions) && /report it with the reviewers' range/.test(init.result.instructions), "it introduces itself with the rules: sittings only through the page, a rating always with its range");
  const tools = (await c.ask("tools/list")).result.tools;
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  ok(tools.map((t) => t.name).sort().join() === "council_convene,council_followup,council_lineups,council_preview,council_result,council_resume,council_sittings,council_status", "eight tools");
  const spend = ["council_convene", "council_followup", "council_resume"], read = ["council_lineups", "council_preview", "council_result", "council_sittings", "council_status"];
  ok(spend.every((n) => byName[n]._meta?.["anthropic/requiresUserInteraction"] === true) && read.every((n) => !byName[n]._meta?.["anthropic/requiresUserInteraction"]), "the three tools that spend money are marked to ask the user on every call; the five that only read are not");
  ok(spend.every((n) => byName[n].annotations.readOnlyHint === false) && read.every((n) => byName[n].annotations.readOnlyHint === true), "and only the five that read are marked read-only");
  ok(/SPENDS REAL MONEY/.test(byName.council_convene.description) && /council_preview first/.test(byName.council_convene.description), "convene says it spends money and to preview first");

  const lineups = await c.call("council_lineups");
  ok(!lineups.isError && /"name": "books"[\s\S]*?"rates": true/.test(lineups.text) && /"name": "default"[\s\S]*?"rates": false/.test(lineups.text), "it lists the lineups and which of them rate");
  const preview = await c.call("council_preview", { targets: path.join(HERE, "README.md"), lineup: "books" });
  ok(!preview.isError && /Evidence: 1 of 1 item/.test(preview.text) && /Rough cost/.test(preview.text), "preview says what would be sent and roughly what it would cost");
  ok((await c.call("council_preview", { targets: path.join(HERE, "README.md"), lineup: "no-such" })).isError, "a lineup that does not exist is an error it can read, not a crash");
  const keyed = path.join(tmp, "with-a-key.md");
  fs.writeFileSync(keyed, `# notes\nthe key is AKIA${"Q".repeat(16)} for now\n`);
  const red = await c.call("council_preview", { targets: keyed, lineup: "books" });
  ok(/Every file is sent whole/.test(red.text) && /Blanked out as possible secrets: [^\n]*with-a-key\.md \(1 place\)/.test(red.text), "a file sent whole but with a secret blanked out is said to be blanked (An5)");
  ok(!/Blanked out/.test(preview.text), "and a file with nothing blanked says nothing about it");

  pageA.close();
  await until(async () => (await status()).watchers === 0);
  const nobody = await c.call("council_convene", { targets: "C:\\books\\my-novel", lineup: "books" });
  ok(nobody.isError && /Nobody has the council page open/.test(nobody.text) && nobody.text.includes(`localhost:${PORT}`) && calls.length === 0, "convene with no page open: not started, and it is told to ask the user to open the page");

  const pageC = await openPage();
  await until(async () => (await status()).watchers === 1);
  gate = new Promise((r) => (open = r));
  const conv = await c.call("council_convene", { targets: "C:\\books\\my-novel", lineup: "books", question: "1. Is it ready?" });
  ok(!conv.isError && /has started/.test(conv.text) && /council_status/.test(conv.text) && calls.length === 1 && calls[0].target === "C:\\books\\my-novel" && calls[0].lineup === "books" && calls[0].question === "1. Is it ready?", "convene with a page open starts the sitting with the targets, lineup and question it was given, and returns at once");
  await until(() => pageC.got.some((m) => m.e?.type === "delta"));
  ok(pageC.got.find((m) => m.attach)?.attach.startedBy === "connector", "and it streams into the user's open page");
  const again = await c.call("council_convene", { targets: "C:\\books\\Other" });
  ok(again.isError && /already sitting/.test(again.text), "a second convene while one runs is refused");
  const running = await c.call("council_status");
  ok(/RUNNING/.test(running.text) && /Working now: round 1: one/.test(running.text) && /Pages open to watch: 1/.test(running.text), "status while it runs: who is working, and that someone is watching");
  setTimeout(() => { open(); gate = null; }, 400);
  const waited = await c.call("council_status", { wait_seconds: 20 });
  ok(/FINISHED/.test(waited.text) && /Rating: 7 \/ 10 \(3 reviewers, 6 to 8\.5; target 9\) - the reviewers are SPLIT/.test(waited.text) && waited.text.includes(`council_result (sitting "${NAME}")`), "status with a wait comes back when it has finished, with the rating, its range and the split");

  const verdict = await c.call("council_result", { sitting: NAME, max_chars: 1000 });
  ok(verdict.text.startsWith("## The council's rating: 7 / 10") && /call again with offset 1000/.test(verdict.text) && !/THE-END/.test(verdict.text), "the verdict is read a page at a time");
  const rest = await c.call("council_result", { sitting: NAME, offset: 3000, max_chars: 2000 });
  ok(/THE-END$/.test(rest.text), "and the last page ends where the verdict ends");
  const confirmed = await c.call("council_result", { sitting: NAME, part: "findings", standing: "confirmed" });
  ok(/A1 \[confirmed\]/.test(confirmed.text) && !/B1/.test(confirmed.text) && /fix: Make her thirty/.test(confirmed.text), "findings can be read by where they stand");
  ok(/"score": ?7/.test((await c.call("council_result", { sitting: NAME, part: "rating" })).text), "the rating is read from the sitting's rating.json");
  const sittings = await c.call("council_sittings");
  ok(sittings.text.includes(`${NAME} · finished · $1.23 · rated 7/10`), "saved sittings are listed with their cost and rating");
  for (const bad of ["../../secrets", "2026-12-19T10-00-00/../..", "C:\\Windows", ""]) {
    const r = await c.call("council_result", { sitting: bad });
    if (!r.isError || /The chair's words/.test(r.text)) { ok(false, `a sitting name that is a path is refused (${bad})`); }
  }
  ok(true, "a sitting name that is a path (../.., C:\\Windows) is refused before any file is read");
  ok((await c.call("council_result", { sitting: "2020-01-01T00-00-00" })).isError, "a sitting that does not exist is an error it can read");

  const fu = await c.call("council_followup", { sitting: NAME, question: "Why is A1 confirmed?", wait_seconds: 20 });
  ok(!fu.isError && /Because line 3 says thirty/.test(fu.text), "a follow-up is asked through the page and its answer comes back");
  ok(pageC.got.some((m) => m.attach?.kind === "followup"), "and the user's page shows the follow-up too");
  ok(c.noise() === "", "nothing but the protocol was written to the connector's output");
  c.stop();

  const lost = connector(4793);
  await lost.start();
  const down = await lost.call("council_convene", { targets: "C:\\books\\my-novel" });
  ok(down.isError && /page is not running/.test(down.text) && /The AI Brain Council\.bat/.test(down.text) && /Do not run a sitting any other way/.test(down.text), "with the council page not running: nothing started, ask the user to start it, and do not go round it");
  ok((await lost.call("council_sittings")).text.includes(NAME), "saved sittings can still be read with the page not running");
  lost.stop();
  pageC.close();
} finally {
  server.close();
  server.closeAllConnections?.();
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
