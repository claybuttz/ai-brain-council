// The page server's guards (security review of 2026-12-04). Starts serve.mjs on
// a spare port, sends it the requests that used to stop it or get past it, and
// stops it again. No model is called and nothing is written outside a test
// folder it removes. Run: node tests/serve.test.mjs
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 4791;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ok  ", m); } else { fail++; console.log("  FAIL", m); } };

let exited = null;
const child = spawn(process.execPath, ["serve.mjs"], { cwd: HERE, env: { ...process.env, PORT: String(PORT) } });
child.on("exit", (code) => { exited = code; });
child.stderr.on("data", () => {});
await new Promise((resolve, reject) => {
  child.stdout.on("data", (d) => { if (String(d).includes("sitting at")) resolve(); });
  setTimeout(() => reject(new Error("the page did not start")), 15000);
});

const req = (pathName, { method = "GET", headers = {}, body } = {}) => new Promise((resolve) => {
  const r = http.request({ host: "127.0.0.1", port: PORT, path: pathName, method, headers: { Host: `localhost:${PORT}`, ...headers } }, (res) => {
    let data = ""; res.on("data", (c) => (data += c)); res.on("end", () => resolve({ status: res.statusCode, data }));
  });
  r.on("error", (e) => resolve({ status: 0, data: e.code }));
  if (body) r.write(body);
  r.end();
});
const alive = async () => { await new Promise((r) => setTimeout(r, 250)); return exited === null && (await req("/lineups")).status === 200; };

// A folder inside reports/ whose name ends .md: the only way to reach the "is it a file?" check.
const reports = path.join(HERE, "reports");
const hadReports = fs.existsSync(reports);
const trapDir = path.join(reports, "_test-folder.md");
const trapFile = path.join(reports, "_test-report.md");
fs.mkdirSync(trapDir, { recursive: true });
fs.writeFileSync(trapFile, "# a test report\n");

try {
  console.log("\n== nothing a request does stops the page ==");
  ok((await req("//")).status === 400, "a path that is not a URL (\"//\") is answered 400");
  ok(await alive(), "and the page is still running (it used to exit, taking any sitting with it)");
  ok((await req("/reports/_test-folder.md")).status === 404, "a folder under /reports/ is \"no such report\"");
  ok(await alive(), "and the page is still running");
  ok((await req("/reports/2026-01-01T00-00-00")).status === 404, "a sitting's folder name is not a report");
  ok((await req("/reports/_test-report.md")).data.includes("a test report"), "a real report is still served");
  ok((await req("/config?lineup=../.env")).status === 400, "a lineup name that is a path is refused");
  {
    // A lineup with a trial seat, for this check only (D12): the page showed and priced a seat a sitting skips.
    const trialFile = path.join(HERE, "council.config.zz-trial-test.json");
    fs.writeFileSync(trialFile, JSON.stringify({ members: [{ id: "one", vendor: "anthropic", model: "x" }, { id: "two", vendor: "openai", model: "y" }, { id: "tried", vendor: "xai", model: "z", trial: true }], chair: "one", includeExtensions: [".md"] }));
    try {
      const c = JSON.parse((await req("/config?lineup=zz-trial-test")).data);
      ok(c.members.map((m) => m.id).join() === "one,two", "a trial seat is not shown as part of the lineup");
      const p = JSON.parse((await req("/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ target: trapFile, lineup: "zz-trial-test" }) })).data);
      ok(Array.isArray(p.estimate?.members) && !p.estimate.members.some((m) => m.member === "tried"), "and it is not priced in the preview");
    } finally { fs.rmSync(trialFile, { force: true }); }
  }

  console.log("\n== sign-ins (no window is opened here) ==");
  {
    const s = await req("/signin");
    const list = s.status === 200 ? JSON.parse(s.data) : [];
    ok(list.map((p) => p.vendor).join() === "claude-code,codex,grok-build" && list.every((p) => p.state && p.detail && Array.isArray(p.usedBy)), "the page is told each program's sign-in and which lineups use it");
    const post = (body, headers = {}) => req("/signin", { method: "POST", headers: { "content-type": "application/json", ...headers }, body });
    ok((await post(JSON.stringify({ vendor: "anthropic" }))).status === 400 && (await post(JSON.stringify({ vendor: "calc.exe" }))).status === 400 && (await post("[]")).status === 400, "only the three programs can be signed in; nothing else typed reaches a command");
    ok((await post(JSON.stringify({ vendor: "codex" }), { "sec-fetch-site": "cross-site" })).status === 403, "another site cannot open a sign-in window");
    ok((await req("/signin", { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ vendor: "codex" }) })).status === 403, "nor a form post (text/plain needs no preflight)");
  }

  console.log("\n== only this machine, by name ==");
  ok((await req("/reports", { headers: { Host: `attacker.example:${PORT}` } })).status === 403, "a request under another host name is refused (a rebinding page could read the reports)");
  ok((await req("/reports/_test-report.md", { headers: { Host: `attacker.example:${PORT}` } })).status === 403, "including a report itself");
  ok((await req("/reports", { headers: { Host: `127.0.0.1:${PORT}` } })).status === 200, "127.0.0.1 is this machine too");
  ok((await req("/reports", { headers: { Host: "localhost:9999" } })).status === 403, "the port has to be this server's");

  console.log("\n== another site cannot make it do anything ==");
  ok((await req("/models", { headers: { "sec-fetch-site": "cross-site" } })).status === 403, "/models (which calls four vendors with the keys) refuses a cross-site request");
  ok((await req("/reports", { headers: { "sec-fetch-site": "same-site" } })).status === 403, "another port on localhost is another site");
  ok((await req("/reports", { headers: { "sec-fetch-site": "same-origin" } })).status === 200, "the page's own requests pass");
  ok((await req("/", { headers: { "sec-fetch-site": "none" } })).status === 200, "typing the address passes");
  const post = (headers, body = JSON.stringify({ target: path.join(HERE, "README.md") })) => req("/preview", { method: "POST", headers: { "content-type": "application/json", ...headers }, body });
  ok((await post({ Origin: "https://attacker.example", "sec-fetch-site": "cross-site" })).status === 403, "a sitting cannot be previewed or started from another site");
  ok((await post({ Origin: `http://localhost:${PORT}`, "sec-fetch-site": "same-origin" })).status === 200, "the page itself can preview");
  ok((await post({ Origin: `http://localhost:${PORT}`, "sec-fetch-site": "same-origin" }, "{not json")).status === 400, "bad JSON is a 400");
  ok(await alive(), "and the page is still running");

  console.log("\n== a start request that is not an object cannot jam the page (self-review 2026-12-19, B17/A19) ==");
  const start = (route, body) => req(route, { method: "POST", headers: { "content-type": "application/json", Origin: `http://localhost:${PORT}`, "sec-fetch-site": "same-origin" }, body });
  ok((await start("/run", "null")).status === 400, "/run with a body of null is a 400");
  ok((await start("/resume", "null")).status === 400, "/resume with null is a 400 - not 409: the first did not leave the slot claimed");
  ok((await start("/followup", "[1]")).status === 400, "a list is not a body either");
  ok((await start("/resume", JSON.stringify({ dir: ".." }))).status === 400, "a sitting called \"..\" is refused (A8)");
  ok((await start("/run", "null")).status === 400, "and a start is still answered, not 409");
  ok(await alive(), "and the page is still running");

  console.log("\n== nothing starts beside a sitting run elsewhere (2026-12-20 self-review B33/C9) ==");
  {
    const other = path.join(HERE, "reports", "2099-01-01T00-00-11");
    fs.mkdirSync(other, { recursive: true });
    fs.writeFileSync(path.join(other, "running.lock"), JSON.stringify({ pid: process.pid, at: Date.now(), beat: Date.now(), token: "test" }));
    try {
      const run = await start("/run", "null"), resume = await start("/resume", "null"), follow = await start("/followup", "null");
      ok(run.status === 409 && resume.status === 409 && follow.status === 409, `a new sitting, a resume and a follow-up are refused while the nightly or another run has a sitting going (${run.status}, ${resume.status}, ${follow.status})`);
    } finally { fs.rmSync(other, { recursive: true, force: true }); }
    ok((await start("/run", "null")).status === 400, "and once it has finished they are answered again");
  }

  console.log("\n== recorded walks ==");
  const walk = (headers, body) => req("/walk/step", { method: "POST", headers: { "content-type": "application/json", ...headers }, body });
  ok((await walk({ Origin: "https://attacker.example" }, "{}")).status === 403, "a walk step from a site that is not the app is refused");
  ok((await walk({}, "{}")).status === 403, "and one with no origin at all");
  ok((await walk({ Origin: "http://localhost:5173" }, "null")).status === 400, "a body that is not an object is a 400, not a crash");
  ok(await alive(), "and the page is still running");
} finally {
  child.kill();
  fs.rmdirSync(trapDir);
  fs.unlinkSync(trapFile);
  if (!hadReports) { try { fs.rmdirSync(reports); } catch { /* not empty: leave it */ } }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
