// Signing the subscription programs in from the council page (2026-12-19: "add a
// button for Claude auth login if it's needed or GPT auth login if needed").
//
// Three kinds of seat run a program signed in as you instead of calling an API:
// Claude Code (your Claude account), Codex (your ChatGPT plan) and Grok Build (your
// SuperGrok plan). When one is not signed in, its seats fall back to the API key and
// cost money. This file says, per program, whether it is signed in, and opens the
// program's OWN sign-in in a window of its own, where you finish it.
//
// Rules that must not be loosened:
//  - Only each program's subscription sign-in: `claude auth login --claudeai`,
//    `codex login`, `grok login`. Never `--console`, `--with-api-key` or
//    `--with-access-token` - those would put a seat on the API bill, which is
//    what the button exists to avoid. Nothing typed on the page reaches the command.
//  - No API key or other login goes into its environment (cliEnv).
//  - The window is visible: the sign-in may ask a question or show a code.
//  - Gemini 4 Neon and the API stand-ins have no sign-in here: they use the keys in .env.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, execFile } from "node:child_process";
import { cliEnv, CLI_VENDOR, CODEX_VENDOR, GROK_VENDOR, loadConfig, listLineups, planStatusOf, notePlanStatus, cleanVendorError } from "./council.mjs";

export const PROGRAMS = [
  { vendor: CLI_VENDOR, name: "Claude Code", account: "Claude account", login: ["auth", "login", "--claudeai"], status: ["auth", "status"], envVar: "COUNCIL_CLAUDE_CLI" },
  { vendor: CODEX_VENDOR, name: "Codex", account: "ChatGPT plan", login: ["login"], status: ["login", "status"], envVar: "COUNCIL_CODEX_CLI" },
  // `grok models` says who it is signed in as and lists the models, without calling one (2026-12-19:
  // `grok usage` refuses outside its own screen, which first left Grok reading "cannot tell").
  { vendor: GROK_VENDOR, name: "Grok Build", account: "SuperGrok plan", login: ["login"], status: ["models"], envVar: "COUNCIL_GROK_CLI" },
];
const NEVER = /--console|--with-api-key|--with-access-token|api[-_]?key/i;

const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const pathDirs = () => String(process.env.PATH ?? "").split(path.delimiter).filter(Boolean);
const forcedProgram = (p) => (isFile(p) ? (/\.(mjs|js)$/i.test(p) ? { cmd: process.execPath, pre: [p] } : { cmd: p, pre: [] }) : null);

/** Where a program is installed, signed in or not: { cmd, pre } or null. */
export function findProgram(vendor) {
  const p = PROGRAMS.find((x) => x.vendor === vendor);
  if (!p) return null;
  if (process.env[p.envVar]) return forcedProgram(process.env[p.envVar]);
  const win = process.platform === "win32";
  if (vendor === CLI_VENDOR) {
    const exe = win ? "claude.exe" : "claude";
    const hit = [...pathDirs(), path.join(os.homedir(), ".local", "bin")].map((d) => path.join(d, exe)).find(isFile);
    return hit ? { cmd: hit, pre: [] } : null;
  }
  if (vendor === CODEX_VENDOR) {
    for (const d of [...pathDirs(), process.env.APPDATA ? path.join(process.env.APPDATA, "npm") : ""].filter(Boolean)) {
      const js = path.join(d, "node_modules", "@openai", "codex", "bin", "codex.js");
      if (isFile(js)) return { cmd: process.execPath, pre: [js] };
      const exe = path.join(d, win ? "codex.exe" : "codex");
      if (isFile(exe)) return { cmd: exe, pre: [] };
    }
    return null;
  }
  const exe = path.join(os.homedir(), ".grok", "bin", win ? "grok.exe" : "grok");
  return isFile(exe) ? { cmd: exe, pre: [] } : null;
}

/** Which lineups seat a program anywhere: reviewer, chair or checker. */
export function lineupsUsing(vendor) {
  const out = [];
  for (const l of listLineups()) {
    try {
      const c = loadConfig(l.name);
      const seats = [...(c.members ?? []).filter((m) => !m.trial), typeof c.chair === "object" ? c.chair : null, c.verifier ?? null].filter(Boolean);
      if (seats.some((s) => s.vendor === vendor)) out.push(l.name);
    } catch { /* unreadable lineup */ }
  }
  return out;
}

const runQuiet = (cmd, args, timeoutSec = 20) => new Promise((resolve) => {
  execFile(cmd, args, { env: cliEnv(), cwd: os.tmpdir(), timeout: timeoutSec * 1000, windowsHide: true, encoding: "utf8", maxBuffer: 1024 * 1024 }, (err, stdout, stderr) =>
    resolve({ code: err ? (typeof err.code === "number" ? err.code : -1) : 0, out: String(stdout ?? ""), err: String(stderr ?? ""), timedOut: Boolean(err?.killed) }));
});

/** The status reader lives in council.mjs, so a seat is seated on exactly what this panel shows (2026-12-20, whole-code review D4/A10, D5). */
export const readStatus = planStatusOf;

/** Every program, with whether it is installed, signed in, and which lineups seat it. */
export async function signInStatus() {
  return Promise.all(PROGRAMS.map(async (p) => {
    const prog = findProgram(p.vendor);
    const base = { vendor: p.vendor, name: p.name, account: p.account, usedBy: lineupsUsing(p.vendor), installed: Boolean(prog), command: [p.vendor === CODEX_VENDOR ? "codex" : p.vendor === GROK_VENDOR ? "grok" : "claude", ...p.login].join(" ") };
    if (!prog) return { ...base, state: "not-installed", detail: `${p.name} is not installed on this PC: its seats run on the API key.` };
    const ask = async () => readStatus(p.vendor, p.status ? await runQuiet(prog.cmd, [...prog.pre, ...p.status]) : { code: 0, out: "", err: "" }, { grokAuthFile: isFile(path.join(os.homedir(), ".grok", "auth.json")) });
    /*  "Not signed in" is asked once more after a moment (2026-12-19, seen on the first
        look at the page): Codex rewrites its sign-in file while it answers, and a
        check that landed in that instant said Codex was signed out when it was not. */
    let s = await ask();
    if (s.state === "signed-out") { await new Promise((r) => setTimeout(r, 1500)); s = await ask(); }
    // What the panel saw is what seating uses next (D30/B7: a sign-out used to be ignored while the page ran).
    notePlanStatus(p.vendor, s.state);
    return { ...base, ...s };
  }));
}

/**
 * The sign-in, as a small .cmd file that `start` opens in a window of its own, and
 * the command that starts it. A file, not one long cmd.exe line: the program's path
 * has spaces (C:\Program Files\nodejs\node.exe for Codex), and quotes inside quotes
 * inside `start` are where a command line goes wrong. Pure, for the tests.
 */
export function signInCommand(vendor, prog, bat) {
  const p = PROGRAMS.find((x) => x.vendor === vendor);
  if (!p) throw new Error(`no sign-in for ${vendor}`);
  if (p.login.some((a) => NEVER.test(a))) throw new Error("that sign-in would bill the API");
  const parts = [prog.cmd, ...prog.pre, bat];
  // These are paths this file found, never page input; still, nothing cmd.exe would read as a command.
  if (parts.some((x) => /["&|<>^%!\r\n]/.test(x))) throw new Error(`${p.name}'s path has a character the sign-in window cannot be given safely`);
  const q = (x) => `"${x}"`;
  const title = `Sign in to ${p.name} for the AI Brain Council`;
  const script = [
    "@echo off",
    `title ${title}`,
    `echo ${p.name}: signing in to your ${p.account}. A browser page may open - finish there.`,
    "echo.",
    `${[prog.cmd, ...prog.pre].map(q).join(" ")} ${p.login.join(" ")}`,
    "echo.",
    "echo When it says you are signed in, press Check again on the council page.",
    "pause",
    "",
  ].join("\r\n");
  return { file: "cmd.exe", args: ["/d", "/c", `start ${q(title)} ${q(bat)}`], title, script };
}

/** Open the program's sign-in in a visible window. Returns at once; the page checks again. */
export async function startSignIn(vendor, { spawnImpl = spawn, waitMs = 3000 } = {}) {
  const p = PROGRAMS.find((x) => x.vendor === vendor);
  if (!p) throw new Error("not a program the council signs in");
  const prog = findProgram(vendor);
  if (!prog) throw new Error(`${p.name} is not installed on this PC`);
  if (process.platform !== "win32") throw new Error(`open a terminal and run: ${[vendor === CODEX_VENDOR ? "codex" : vendor === GROK_VENDOR ? "grok" : "claude", ...p.login].join(" ")}`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-brain-council-signin-"));
  const bat = path.join(dir, "sign-in.cmd");
  const c = signInCommand(vendor, prog, bat);
  fs.writeFileSync(bat, c.script, "utf8");
  // Removed later: the window reads it as it runs. Nothing secret is in it.
  setTimeout(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* still open */ } }, 30 * 60 * 1000).unref?.();
  const child = spawnImpl(c.file, c.args, { env: cliEnv(), cwd: os.homedir(), detached: true, stdio: "ignore", windowsHide: false, windowsVerbatimArguments: true });
  /*  Said opened only once Windows has started it (2026-12-20, whole-code review A38): a window
      that failed to start was reported as open. */
  const failed = await new Promise((resolve) => {
    let done = false;
    const fin = (e) => { if (!done) { done = true; resolve(e); } };
    child.on?.("error", (e) => fin(e));
    child.once?.("spawn", () => fin(null));
    // No word from Windows in time is not "opened" (2026-12-20 self-review D28).
    /*  A window Windows never confirmed is stopped, not left to open unannounced after the page has
        dropped its block (2026-12-20 fifth self-review A17/D11). */
    const timer = setTimeout(() => { try { child.kill?.(); } catch { /* gone */ } fin(new Error(`Windows did not confirm it started within ${Math.round(waitMs / 1000) || 1} s`)); }, waitMs);
    child.once?.("spawn", () => clearTimeout(timer));
    child.on?.("error", () => clearTimeout(timer));
  });
  child.unref?.();
  if (failed) throw new Error(`the sign-in window for ${p.name} could not be opened: ${String(failed.message ?? failed).slice(0, 160)}`);
  return { name: p.name, title: c.title };
}

// ---------- API keys (2026-12-19: "yes add the key check rows") ----------
// Gemini 4 Neon sits on its API key in every lineup (Google suspends accounts that use
// its plan through other software), and every Claude, GPT and Grok seat has the same
// model on the API key as its stand-in. These rows say whether each key in .env is
// there and accepted, and whether the vendor lists the models the lineups ask it for.
// Listing models is free: nothing is charged. The key itself is never sent to the page.
export const API_VENDORS = [
  { vendor: "anthropic", name: "Anthropic (Claude)", keyName: "ANTHROPIC_API_KEY" },
  { vendor: "openai", name: "OpenAI (GPT, transcripts)", keyName: "OPENAI_API_KEY" },
  { vendor: "xai", name: "xAI (Grok)", keyName: "XAI_API_KEY" },
  { vendor: "google", name: "Google (Gemini)", keyName: "GEMINI_API_KEY" },
];

/** What the lineups ask of one API vendor: [{ model, role: "seat"|"stand-in"|"transcriber", lineups }]. */
export function apiUses(vendor, lineups = listLineups().map((l) => l.name)) {
  const out = new Map();
  const add = (model, role, lineup) => {
    const k = `${role}:${model}`;
    if (!out.has(k)) out.set(k, { model, role, lineups: [] });
    if (!out.get(k).lineups.includes(lineup)) out.get(k).lineups.push(lineup);
  };
  for (const name of lineups) {
    let c;
    try { c = loadConfig(name); } catch { continue; }
    const seats = [...(c.members ?? []).filter((m) => !m.trial), typeof c.chair === "object" ? c.chair : null, c.verifier ?? null].filter(Boolean);
    for (const s of seats) {
      if (s.vendor === vendor) add(s.model, "seat", name);
      if (s.fallback?.vendor === vendor) add(s.fallback.model, "stand-in", name);
    }
    if (c.media?.transcribe?.vendor === vendor) add(c.media.transcribe.model, "transcriber", name);
  }
  return [...out.values()];
}

/** A vendor's error text with anything that looks like a key taken out (it can quote part of one). */
const cleanError = (t) => cleanVendorError(t, 160);

/** A key check, in words. Pure, so it is tested without the network. */
export function readKeyCheck(r0, uses = []) {
  const r = { ...r0, error: r0.error ? cleanError(r0.error) : r0.error };
  const seats = uses.filter((u) => u.role !== "stand-in");
  const what = (list) => list.map((u) => `${u.model} (${u.role}${u.lineups.length ? `, ${u.lineups.join(", ")}` : ""})`).join("; ");
  if (!r.present) {
    return seats.length
      ? { state: "missing", detail: `No ${r.keyName} in .env: ${what(seats)} cannot sit.` }
      : uses.length ? { state: "missing-ok", detail: `No ${r.keyName} in .env. It is only a stand-in here, so a seat whose program fails has nothing to fall back on.` }
        : { state: "missing-ok", detail: `No ${r.keyName} in .env, and no lineup uses it.` };
  }
  if (r.error) {
    return r.status === 401 || r.status === 403
      ? { state: "refused", detail: `${r.keyName} was refused (${r.status}): the key is wrong, revoked or out of credit. ${r.error}` }
      : { state: "unreachable", detail: `Could not check ${r.keyName}${r.status ? ` (${r.status})` : ""}: ${r.error}` };
  }
  const ids = new Set(r.ids ?? []);
  const absent = uses.filter((u) => !ids.has(u.model));
  if (absent.length) return { state: "model-missing", detail: `${r.keyName} works, but the vendor does not list ${what(absent)}: those calls would fail.` };
  return { state: "works", detail: `${r.keyName} works${uses.length ? `, and every model the lineups ask of it is listed: ${[...new Set(uses.map((u) => u.model))].join(", ")}` : ""}. Listing models costs nothing.` };
}

/** Every API key's row for the page. checkImpl is the network call (council.mjs checkApiKey). */
export async function keyStatus({ checkImpl } = {}) {
  const check = checkImpl ?? (await import("./council.mjs")).checkApiKey;
  return Promise.all(API_VENDORS.map(async (v) => {
    const uses = apiUses(v.vendor);
    let r;
    try { r = await check(v.vendor); } catch (e) { r = { vendor: v.vendor, keyName: v.keyName, present: true, error: String(e?.message ?? e).slice(0, 160) }; }
    return { ...v, uses, ...readKeyCheck({ ...r, keyName: v.keyName }, uses) };
  }));
}
