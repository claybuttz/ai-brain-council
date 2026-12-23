#!/usr/bin/env node
/**
 * The nightly review, run on this PC instead of on GitHub (2026-12-04).
 *
 * Why here: the Claude seats can then sit on your Claude account (the "local"
 * lineup) instead of the API key, and the reports land in reports/ where the
 * scoreboard reads them. The review itself is tools/github-review.mjs, the same
 * script the GitHub Action runs - this file only gives it what GitHub would:
 * a clean copy of the repo, the range to review, and its settings.
 *
 *   node tools/nightly-local.mjs            the nightly: everything since the last finished review
 *   node tools/nightly-local.mjs --dry      a trial: lists what would be reviewed and the rough cost; no model is asked, nothing posted or remembered
 *   node tools/nightly-local.mjs --base <commit>    compare against this commit instead
 *
 * Settings: nightly.local.json beside council.config.json.
 * No code changed since the last review -> it stops in seconds: no sitting, no cost.
 * A night the PC was off is not lost: the next run reviews from the same place.
 *
 * The repo copy is this script's own clone under %LOCALAPPDATA% - never your
 * working folder, which may hold half-finished edits. It reviews what
 * is on GitHub.
 *
 * Posting the verdict as an issue needs GITHUB_TOKEN in .env (a fine-grained
 * token for the reviewed repo: Issues read and write, Contents read). Without
 * it the review still runs and is saved here; it is just not posted.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
// The engine's lock and running-sitting test (2026-12-20 self-review B5/B20/Dn4).
import { takeLock, sittingRunning } from "../council.mjs";

const HERE = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2);
const DRY = argv.includes("--dry");
const askedBase = argv.includes("--base") ? String(argv[argv.indexOf("--base") + 1] ?? "") : "";

const reports = path.join(HERE, "reports");
const logDir = path.join(reports, "nightly-logs");
// The day a log belongs to, in COUNCIL_TIMEZONE (an IANA name such as "Europe/Paris") or, unset, this PC's own.
const TZ = (() => { const z = process.env.COUNCIL_TIMEZONE; if (!z) return undefined; try { new Intl.DateTimeFormat("en-CA", { timeZone: z }); return z; } catch { return undefined; } })();
const day = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const logFile = path.join(logDir, `${day}.log`);
const log = (line) => {
  const text = `[${new Date().toISOString()}] ${line}`;
  console.log(text);
  try { fs.mkdirSync(logDir, { recursive: true }); fs.appendFileSync(logFile, `${text}\n`); } catch { /* the console still has it */ }
};

/** Settings, with the values the GitHub workflow used as the defaults. */
export function readSettings(file = path.join(HERE, "nightly.local.json")) {
  if (!fs.existsSync(file)) throw new Error(`${path.basename(file)} is not there yet: copy nightly.local.example.json to nightly.local.json and put your repository in it`);
  const s = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!/^[\w.-]+\/[\w.-]+$/.test(String(s.repo ?? ""))) throw new Error(`nightly.local.json: "repo" must be owner/name, got ${JSON.stringify(s.repo)}`);
  // Starts with a letter or digit: a "branch" beginning with "-" would be read by git as an option.
  if (!/^\w[\w./-]*$/.test(String(s.branch ?? "main"))) throw new Error(`nightly.local.json: "branch" is not a plain branch name`);
  if (!/^[a-z0-9-]+$/.test(String(s.lineup ?? "local"))) throw new Error(`nightly.local.json: "lineup" is not a lineup name`);
  return { branch: "main", lineup: "local", paths: "", ignore: "", monthlyBudget: 60, maxFiles: 40, diffChars: 60000, ...s };
}

/** Where the last finished review got to, per repo. */
const stateFile = path.join(reports, "nightly-local.json");
export function readState(file = stateFile) { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return {}; } }

/** Never wait for someone to type a password: a scheduled run has nobody there. */
const GIT_ENV = { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" };
const git = (cwd, ...args) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", env: GIT_ENV, maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] }).trim();

/** A clean copy of the branch as it is on GitHub. The folder is this script's alone, so it is simply made to match. */
function freshCopy(settings) {
  const root = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), ".cache"), "ai-brain-council", "nightly");
  const dir = path.join(root, settings.repo.replace("/", "--"));
  const url = `https://github.com/${settings.repo}.git`;
  if (!fs.existsSync(path.join(dir, ".git"))) {
    fs.mkdirSync(root, { recursive: true });
    log(`First run: cloning ${settings.repo} into ${dir}`);
    execFileSync("git", ["clone", "--quiet", "--branch", settings.branch, url, dir], { env: GIT_ENV, stdio: ["ignore", "pipe", "pipe"] });
  } else {
    git(dir, "fetch", "--quiet", "--prune", "origin", settings.branch);
  }
  git(dir, "checkout", "--quiet", "--force", "--detach", `origin/${settings.branch}`);
  git(dir, "clean", "-fdq");
  return dir;
}

/** One run at a time: a second start (the task firing while a hand run is going) leaves. */
/*  2026-12-19 (self-review A24, D11): the lock is taken by creating the file
    (flag "wx"), so two runs started together cannot both read "no lock" and
    both go on; a stale lock (its process gone, or over four hours old) is
    removed and the create tried once more; the lock is released only by the
    run that holds it; and reports/ is made first (on a fresh copy it did not
    exist, and the lock's write failed). */
/** A sitting running now in this reports folder - the page's, the connector's or another
    nightly's (2026-12-20, whole-code review B27/A20/C9/D3): its running.lock names a live process. */
export function sittingRunningIn(dir = reports) {
  let names = [];
  try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { return null; }
  // The engine's own test, process and heartbeat (2026-12-20 self-review B5): a pid alone was trusted forever.
  for (const n of names) {
    const held = sittingRunning(path.join(dir, n));
    if (held && held.pid !== process.pid) return n;
  }
  return null;
}

/** Move the lock at `file` aside only if it is still the one judged stale (its token); true when this run did. */
export function moveAsideIfStill(file, judged, token) {
  const aside = `${file}.${token}.stale`;
  try { fs.renameSync(file, aside); } catch { return false; }
  let moved = null;
  try { moved = JSON.parse(fs.readFileSync(aside, "utf8")).token ?? null; } catch { /* unreadable: it was the stale one */ }
  if (moved !== judged) { try { fs.renameSync(aside, file); } catch { /* the holder's lock is gone; it notices on release */ } return false; }
  try { fs.rmSync(aside, { force: true }); } catch { /* left beside it */ }
  return true;
}
export function lock(dir = reports) {
  const file = path.join(dir, "nightly-local.lock");
  fs.mkdirSync(dir, { recursive: true });
  /*  The engine's lock (2026-12-20 self-review B20, Dn4): a heartbeat instead of "a live pid, forever",
      and a recovery gate instead of moving a lock aside and back. */
  const mine = takeLock(file);
  return mine ? mine.release : null;
}
/** The lock as it was before 2026-12-20, kept for the tests of moveAsideIfStill; not used. */
export function lockOld(dir = reports) {
  const file = path.join(dir, "nightly-local.lock");
  fs.mkdirSync(dir, { recursive: true });
  const token = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const take = () => { try { fs.writeFileSync(file, JSON.stringify({ pid: process.pid, at: Date.now(), token }), { flag: "wx" }); return true; } catch (e) { if (e.code === "EEXIST") return false; throw e; } };
  if (!take()) {
    let stale = true, judged = null;
    try {
      const held = JSON.parse(fs.readFileSync(file, "utf8"));
      judged = held.token ?? null;
      let alive = false;
      try { process.kill(held.pid, 0); alive = true; } catch { /* that process is gone */ }
      // A live holder keeps its lock, however long it has run (2026-12-20, whole-code review
      // A18/C8): a paid nightly past four hours lost it and a second run started beside it.
      stale = !alive;
    } catch { /* unreadable: stale */ }
    if (!stale) return null;
    /*  Moved aside, not deleted (2026-12-20, whole-code review B28/A19): two runs that both judged
        the lock stale could each delete it, the second deleting the first one's fresh lock. A
        rename succeeds for one of them only, and the one that moved a lock it did not judge puts
        it back. */
    if (!moveAsideIfStill(file, judged, token)) return null;
    if (!take()) return null;
  }
  return () => {
    try { if (JSON.parse(fs.readFileSync(file, "utf8")).token === token) fs.rmSync(file, { force: true }); } catch { /* gone or not ours */ }
  };
}

async function main() {
  const settings = readSettings();
  const { loadEnv } = await import(pathToFileURL(path.join(HERE, "council.mjs")).href);
  loadEnv();
  const release = lock();
  if (!release) { log("Another nightly run is still going; this one leaves."); return 0; }
  try {
    const busy = sittingRunningIn();
    if (busy) { log(`Sitting ${busy} is running now (on the page or from Claude); this nightly leaves and the next one starts from the same place.`); return 0; }
    log(`Nightly ${DRY ? "(dry run: no model is asked, nothing posted, nothing remembered) " : ""}for ${settings.repo}@${settings.branch}, lineup "${settings.lineup}"`);
    const ws = freshCopy(settings);
    const head = git(ws, "rev-parse", "HEAD");
    const state = readState();
    let base = askedBase;
    if (!base) {
      const last = state[settings.repo]?.lastReviewedHead;
      // Only if it is still in this branch's history (a force-push can remove it).
      if (last) { try { git(ws, "merge-base", "--is-ancestor", last, head); base = last; } catch { log(`The last reviewed commit ${String(last).slice(0, 7)} is no longer in ${settings.branch}; falling back.`); } }
    }
    const token = DRY ? "" : (process.env.GITHUB_TOKEN || "");
    if (!token && !DRY) log("No GITHUB_TOKEN in .env: the verdict will be saved here but not posted as an issue.");
    log(`Head ${head.slice(0, 7)}${base ? `, since ${base.slice(0, 7)}` : ", since the last review GitHub knows of (or the last 24 hours)"}`);

    const outFile = path.join(os.tmpdir(), `council-nightly-${process.pid}.out`);
    fs.writeFileSync(outFile, "");
    const env = { ...process.env };
    for (const k of Object.keys(env)) if (/^(GITHUB_|INPUT_|RUNNER_)/.test(k)) delete env[k];
    Object.assign(env, {
      GITHUB_WORKSPACE: ws,
      GITHUB_REPOSITORY: settings.repo,
      GITHUB_EVENT_NAME: "schedule",
      GITHUB_SHA: head,
      GITHUB_OUTPUT: outFile,
      INPUT_LINEUP: settings.lineup,
      INPUT_BASE: base,
      INPUT_PATHS: settings.paths,
      INPUT_IGNORE: settings.ignore,
      INPUT_MAX_FILES: String(settings.maxFiles),
      INPUT_DIFF_CHARS: String(settings.diffChars),
      INPUT_MONTHLY_BUDGET: String(settings.monthlyBudget),
      ...(token ? { GITHUB_TOKEN: token } : {}),
      // --dry: the review stops before any model is asked (A10/C7/C30).
      ...(DRY ? { COUNCIL_DRY: "1" } : {}),
    });
    const code = await new Promise((resolve) => {
      const child = spawn(process.execPath, [path.join(HERE, "tools", "github-review.mjs")], { cwd: HERE, env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
      const pipe = (stream) => { let buf = ""; stream.setEncoding("utf8"); stream.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { log(`  ${buf.slice(0, i).trimEnd()}`); buf = buf.slice(i + 1); } }); stream.on("end", () => { if (buf.trim()) log(`  ${buf.trimEnd()}`); }); };
      pipe(child.stdout); pipe(child.stderr);
      child.on("error", (e) => { log(`Could not start the review: ${e.message}`); resolve(1); });
      // Killed by a signal: code is null, which must not read as success (2026-12-20, whole-code review B29/A21).
      child.on("close", (c) => resolve(c ?? 1));
    });
    const out = Object.fromEntries(fs.readFileSync(outFile, "utf8").split(/\r?\n/).filter(Boolean).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
    fs.rmSync(outFile, { force: true });
    log(`Ended: ${code === 0 ? out.result ?? "no result given" : `failed (exit ${code})`}${out["report-dir"] ? ` · report in ${out["report-dir"]}` : ""}`);
    /*  Remember how far the review got - only when it finished, or found nothing
        to review. A run the budget skipped, or one that failed, starts from the
        same place next time. */
    if (!DRY && code === 0 && (out.result === "reviewed" || out.result === "nothing")) {
      state[settings.repo] = { lastReviewedHead: out.head || head, at: new Date().toISOString(), result: out.result };
      fs.writeFileSync(stateFile, `${JSON.stringify(state, null, 2)}\n`);
    }
    return code;
  } finally {
    release();
  }
}

// Run only when started as a program (the tests import readSettings).
const same = (x, y) => (process.platform === "win32" ? x.toLowerCase() === y.toLowerCase() : x === y);
if (process.argv[1] && same(path.resolve(process.argv[1]), fileURLToPath(import.meta.url))) {
  main().then((code) => process.exit(code ?? 0)).catch((e) => { log(`Nightly failed: ${e.stack || e.message}`); process.exit(1); });
}
