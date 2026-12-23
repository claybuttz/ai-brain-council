// Signing the subscription programs in from the page (signin.mjs, 2026-12-19).
// No program is started and no window opens: the status answers are fixed text and
// the window is a stand-in for spawn.
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
process.env.COUNCIL_CLAUDE_CLI = path.join(here, "fake-claude.mjs");
process.env.COUNCIL_CODEX_CLI = path.join(here, "fake-codex.mjs");
process.env.COUNCIL_GROK_CLI = path.join(here, "fake-grok.mjs");
process.env.ANTHROPIC_API_KEY = "test-not-a-key"; process.env.OPENAI_API_KEY = "test-not-a-key";
const { readStatus, signInCommand, startSignIn, findProgram, lineupsUsing, PROGRAMS } = await import("../signin.mjs");

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ok  ", m); } else { fail++; console.log("  FAIL", m); } };
const later = new Date(Date.now() + 30 * 864e5).toISOString(), earlier = new Date(Date.now() - 864e5).toISOString();

console.log("\n== what each program says about its sign-in ==");
{
  const c = (o) => readStatus("claude-code", { out: JSON.stringify(o), err: "" });
  ok(c({ loggedIn: true, authMethod: "claude.ai", subscriptionType: "max", loginExpiresAt: later }).state === "signed-in", "Claude Code signed in to the subscription is signed in");
  ok(c({ loggedIn: false }).state === "signed-out", "not logged in is not signed in");
  ok(c({ loggedIn: true, authMethod: "claude.ai", loginExpiresAt: earlier }).state === "signed-out", "a sign-in that has run out is not signed in (the self-review's seats fell back on one)");
  ok(c({ loggedIn: true, authMethod: "console" }).state === "not-on-plan", "signed in to the Console (API billing) is not on the plan");
  ok(readStatus("claude-code", { out: "oops", err: "" }).state === "unknown", "an answer it cannot read is \"cannot tell\", never signed in");
  const x = (out) => readStatus("codex", { out, err: "" }).state;
  ok(x("Logged in using ChatGPT\n") === "signed-in", "Codex with ChatGPT is signed in");
  ok(x("Logged in using an API key - sk-...\n") === "not-on-plan", "Codex on an API key is not on the plan (self-review B19)");
  ok(x("Not logged in\n") === "signed-out" && x("") === "unknown", "and not logged in, or no answer, is said so");
  const g = (out, file = true) => readStatus("grok-build", { out, err: "" }, { grokAuthFile: file }).state;
  ok(g("You are logged in with grok.com.\n\nDefault model: grok-4.7\n") === "signed-in", "Grok Build signed in with grok.com is signed in (what grok models says)");
  ok(g("You are logged in with an API key.\n") === "not-on-plan" && g("Error: not logged in. Run grok login.\n") === "signed-out", "on an API key it is not on the plan; logged out it says so");
  ok(g("", true) === "unknown" && g("", false) === "signed-out", "with no answer: \"cannot tell\" when its sign-in file is there, not signed in when it is not");
  ok(PROGRAMS.find((p) => p.vendor === "grok-build").status.join(" ") === "models", "its status is asked with grok models, which calls no model");
}

console.log("\n== the sign-in is the program's own, on the plan, never the API ==");
{
  ok(PROGRAMS.find((p) => p.vendor === "claude-code").login.join(" ") === "auth login --claudeai", "Claude Code signs in to the subscription (--claudeai), never the Console");
  ok(PROGRAMS.every((p) => !p.login.some((a) => /console|api-key|access-token/i.test(a))), "no sign-in that would put a seat on the API bill");
  const prog = { cmd: "C:\\Program Files\\nodejs\\node.exe", pre: ["C:\\Users\\x\\codex.js"] };
  const cmd = signInCommand("codex", prog, "C:\\Temp\\a\\sign-in.cmd");
  ok(cmd.file === "cmd.exe" && cmd.args.at(-1) === 'start "Sign in to Codex for the AI Brain Council" "C:\\Temp\\a\\sign-in.cmd"', "it opens in a window of its own, through start");
  ok(cmd.script.includes('"C:\\Program Files\\nodejs\\node.exe" "C:\\Users\\x\\codex.js" login') && /\r\npause\r\n$/.test(cmd.script), "the window runs the program by its quoted path, and stays open to be read");
  let refused = "";
  try { signInCommand("codex", { cmd: "C:\\bad&calc.exe", pre: [] }, "C:\\Temp\\a.cmd"); } catch (e) { refused = e.message; }
  ok(/cannot be given safely/.test(refused), "a path cmd.exe would read as a command is refused");
  try { signInCommand("someone-else", prog, "C:\\Temp\\a.cmd"); refused = ""; } catch (e) { refused = e.message; }
  ok(/no sign-in for/.test(refused), "and so is a program that is not one of the three");
}

console.log("\n== starting it ==");
{
  const calls = [];
  const fake = (file, args, opts) => { calls.push({ file, args, opts }); return { on() {}, once(ev, fn) { if (ev === "spawn") setTimeout(fn, 5); }, unref() {} }; };
  if (process.platform === "win32") {
    const r = await startSignIn("claude-code", { spawnImpl: fake, waitMs: 50 });
    const c = calls[0];
    ok(r.name === "Claude Code" && c.file === "cmd.exe" && c.opts.windowsHide === false && c.opts.detached === true, "the window is visible and does not hold up the page");
    ok(!("ANTHROPIC_API_KEY" in c.opts.env) && !("OPENAI_API_KEY" in c.opts.env) && !Object.keys(c.opts.env).some((k) => /^COUNCIL_/.test(k)), "no API key goes into it (the keys were there to take)");
    // A38: a window that fails to start is not reported as open.
    const broken = (file, args, opts) => ({ on(ev, fn) { if (ev === "error") setTimeout(() => fn(new Error("spawn cmd.exe ENOENT")), 5); }, once() {}, unref() {} });
    const why = await startSignIn("claude-code", { spawnImpl: broken, waitMs: 500 }).then(() => "", (e) => e.message);
    ok(/could not be opened: spawn cmd.exe ENOENT/.test(why), "a sign-in window that fails to start is said, not reported as open (A38)");
    const silent = (file, args, opts) => ({ on() {}, once() {}, unref() {} });
    const quiet = await startSignIn("claude-code", { spawnImpl: silent, waitMs: 50 }).then(() => "", (e) => e.message);
    ok(/did not confirm it started/.test(quiet), "no word from Windows in time is not reported as open (D28)");
  } else ok(/open a terminal and run: claude auth login --claudeai/.test(await startSignIn("claude-code", { spawnImpl: fake }).then(() => "", (e) => e.message)), "off Windows it says what to run instead");
  ok(Boolean(findProgram("codex")) && lineupsUsing("claude-code").includes("default") && lineupsUsing("grok-build").includes("self") && !lineupsUsing("grok-build").includes("default"), "it knows where each program is and which lineups seat it");
}

console.log("\n== the API keys (rows under the sign-ins) ==");
{
  const { readKeyCheck, apiUses, keyStatus } = await import("../signin.mjs");
  const neon = [{ model: "gemini-4-neon", role: "seat", lineups: ["default"] }];
  const standIn = [{ model: "grok-4.7", role: "stand-in", lineups: ["self"] }];
  ok(readKeyCheck({ present: true, keyName: "GEMINI_API_KEY", ids: ["gemini-4-neon", "x"] }, neon).state === "works", "a key the vendor accepts, listing every model asked of it, works");
  ok(readKeyCheck({ present: false, keyName: "GEMINI_API_KEY" }, neon).state === "missing" && /gemini-4-neon \(seat, default\) cannot sit/.test(readKeyCheck({ present: false, keyName: "GEMINI_API_KEY" }, neon).detail), "a missing key a seat needs is missing, and says which seat cannot sit");
  ok(readKeyCheck({ present: false, keyName: "XAI_API_KEY" }, standIn).state === "missing-ok", "a missing key that is only a stand-in is a warning, not a failure");
  ok(readKeyCheck({ present: true, keyName: "XAI_API_KEY", status: 401, error: "bad" }, standIn).state === "refused" && readKeyCheck({ present: true, keyName: "XAI_API_KEY", status: 500, error: "down" }, standIn).state === "unreachable", "a refused key is refused; a vendor that is down is \"could not check\", not a bad key");
  ok(readKeyCheck({ present: true, keyName: "XAI_API_KEY", ids: ["grok-4.6"] }, standIn).state === "model-missing", "a key that works but whose vendor does not list a model the lineups use says so");
  const u = apiUses("google");
  ok(u.some((x) => x.model === "gemini-4-neon" && x.role === "seat" && x.lineups.includes("books") && !x.lineups.includes("default")), "it finds the Gemini seat in the lineups that seat it, and not where it is benched");
  ok(apiUses("openai").some((x) => x.role === "transcriber" && x.model === "whisper-1") && apiUses("anthropic").some((x) => x.role === "stand-in"), "and the transcriber and the stand-ins");
  const secret = "sk-test-SHOULD-NEVER-APPEAR-0123456789";
  const rows = await keyStatus({ checkImpl: async (v) => (v === "openai" ? { present: true, status: 401, error: `Incorrect API key provided: ${secret}` } : { present: true, ids: [] }) });
  const page = JSON.stringify(rows);
  ok(rows.length === 4 && rows.find((r) => r.vendor === "openai").state === "refused", "every key gets a row");
  const { checkApiKey } = await import("../council.mjs");
  const saved = process.env.XAI_API_KEY; delete process.env.XAI_API_KEY;
  const none = await checkApiKey("xai");
  process.env.XAI_API_KEY = saved;
  ok(none.present === false && !("ids" in none), "with no key nothing is asked of the vendor");
  ok(!JSON.stringify(none).includes("test-not-a-key"), "the check never answers with the key itself");
  ok(!page.includes(secret) && !page.includes("SHOULD-NEVER") && /\[key\]|\[REDACTED\]/.test(page), "a key quoted in a vendor's error never reaches the page");
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
