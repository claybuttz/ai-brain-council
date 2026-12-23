/*  Video and music as evidence (2026-12-19: "now add video and music").

    A reviewer is a model that reads text and looks at pictures; one seat can
    also be sent sound. None of them can be handed an .mp4. So before a sitting
    a program (ffmpeg, on this PC, free) turns the file into things a reviewer
    can read, look at and QUOTE - every finding still has to quote a line, and
    the quote is still checked:

      about.txt     what was measured: length, picture size, loudness, silences
      words.txt     what is said or sung, with times - the author's own sheet
                    when there is one next to the file, else a machine transcript
      timeline.txt  one line per stretch of time: how loud, how bright or boomy
      shots.txt     video: where the cuts fall and how long each shot runs
      frames.txt    video: the stills taken, one line each (the stills are
                    attached as images under those names)
      audio.mp3     a small copy of the sound, for a seat that can listen

    Nothing here calls a model or costs money. The transcript is the one paid
    step and it is the engine's (council.mjs), at the start of a sitting.

    What this cannot do, said in the files themselves: a still shows an
    instant, not movement; a measurement is not an ear.                      */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VERSION = 1; // raise it when the evidence files change shape: old folders are rebuilt

export const VIDEO_EXT = [".mp4", ".mov", ".m4v", ".webm", ".mkv", ".avi"];
export const AUDIO_EXT = [".mp3", ".wav", ".m4a", ".flac", ".ogg", ".aac", ".aiff", ".aif", ".opus", ".wma"];
/** "video", "audio" or null, from the file's name alone (ffprobe has the last word). */
export function mediaKind(file) {
  const ext = path.extname(String(file)).toLowerCase();
  return VIDEO_EXT.includes(ext) ? "video" : AUDIO_EXT.includes(ext) ? "audio" : null;
}

/** Where the evidence folders are kept: inputs/ is never on GitHub. */
export const mediaRoot = () => process.env.COUNCIL_MEDIA_DIR || path.join(HERE, "inputs", "media");

// ---------- ffmpeg ----------

let found;
/** { ffmpeg, ffprobe } - from COUNCIL_FFMPEG / COUNCIL_FFPROBE, a tools/ffmpeg folder here, or the PATH. null when missing. */
export function ffTools({ fresh = false } = {}) {
  if (found !== undefined && !fresh) return found;
  const exe = process.platform === "win32" ? ".exe" : "";
  const pick = (name, env) => {
    const tries = [process.env[env], path.join(HERE, "tools", "ffmpeg", `${name}${exe}`), path.join(HERE, "tools", "ffmpeg", "bin", `${name}${exe}`), name].filter(Boolean);
    for (const t of tries) {
      if (t !== name && !fs.existsSync(t)) continue;
      try { if (spawnSync(t, ["-version"], { stdio: "ignore", windowsHide: true }).status === 0) return t; } catch { /* next */ }
    }
    return null;
  };
  const ffmpeg = pick("ffmpeg", "COUNCIL_FFMPEG");
  const ffprobe = pick("ffprobe", "COUNCIL_FFPROBE");
  found = ffmpeg && ffprobe ? { ffmpeg, ffprobe } : null;
  return found;
}
export const NO_FFMPEG = "ffmpeg is not installed on this PC, and a video or a song cannot be reviewed without it. Install it once (in a terminal: winget install Gyan.FFmpeg), then close the council's window and double-click The AI Brain Council.bat again.";

/** Run a program; stderr is kept (ffmpeg reports there), stdout is kept or streamed to `onOut`. */
function run(cmd, args, { onOut = null, timeoutSec = 900, keep = 24_000_000 } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let err = "", out = [];
    const timer = setTimeout(() => { p.kill("SIGKILL"); reject(new Error(`${path.basename(cmd)} ran past ${timeoutSec} s and was stopped`)); }, timeoutSec * 1000);
    p.stderr.on("data", (d) => { if (err.length < keep) err += d.toString("utf8"); });
    p.stdout.on("data", (d) => { if (onOut) onOut(d); else out.push(d); });
    p.on("error", (e) => { clearTimeout(timer); reject(e); });
    p.on("close", (code) => { clearTimeout(timer); resolve({ code, err, out: onOut ? null : Buffer.concat(out).toString("utf8") }); });
  });
}

/*  The file is someone's, and may not be what its name says. A "video" that is
    really a playlist (HLS, concat) tells ffmpeg to open OTHER files, or
    addresses on the network, and stitch them in - a known way to make a
    program that only meant to read one file read another. So: ffmpeg may open
    local files only (no network), and a file whose real format is not a plain
    container of sound and picture is refused before anything is taken from it. */
const LOCAL_ONLY = ["-protocol_whitelist", "file"];
const CONTAINERS = new Set(["mov", "mp4", "m4a", "3gp", "3g2", "mj2", "matroska", "webm", "avi", "mp3", "wav", "w64", "flac", "ogg", "aac", "aiff", "asf", "mpegts", "mpeg"]);
// Every name in it, not any one (2026-12-20, whole-code review D23): "hls,mp4" passed on its mp4.
export const plainContainer = (formatName) => { const parts = String(formatName ?? "").split(",").map((f) => f.trim()).filter(Boolean); return parts.length > 0 && parts.every((f) => CONTAINERS.has(f)); };

// ---------- small helpers ----------

/** 75.4 -> "01:15"; past an hour "1:02:03". `tenths` keeps one decimal ("01:15.4"). */
export function clock(sec, tenths = false) {
  const s = Math.max(0, Number(sec) || 0);
  const whole = tenths ? Math.floor(s) : Math.round(s);
  const h = Math.floor(whole / 3600), m = Math.floor((whole % 3600) / 60), r = whole % 60;
  const frac = tenths ? `.${Math.min(9, Math.floor((s - Math.floor(s)) * 10))}` : "";
  const mm = String(m).padStart(2, "0"), ss = String(r).padStart(2, "0");
  return `${h ? `${h}:` : ""}${mm}:${ss}${frac}`;
}
const db = (x) => (x > 0 ? 10 * Math.log10(x) : -Infinity);
const fmtDb = (x) => (Number.isFinite(x) ? x.toFixed(1) : "-inf");
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "file";

/** A window length that keeps the timeline to about 200 lines. */
export function windowSeconds(duration, lines = 200) {
  const need = duration / lines;
  return [1, 2, 5, 10, 15, 30, 60, 120, 300].find((w) => w >= need) ?? 600;
}

/**
 * Which instants to take stills at. One or more per shot, in proportion to how
 * long the shot runs, never more than `max` in all; the first still is the
 * opening of the video, because that is what decides whether anyone keeps watching.
 */
export function frameTimes(shots, duration, max = 20) {
  if (!shots.length || !(duration > 0) || max < 1) return [];
  let times = [];
  shots.forEach((s, i) => {
    const len = Math.max(0, s.end - s.start);
    // In proportion to its length, but never closer together than three seconds: a ten-second clip does not need twenty stills.
    const k = Math.max(1, Math.min(Math.round((len / duration) * max), Math.ceil(len / 3)));
    for (let j = 0; j < k; j++) {
      const t = i === 0 && j === 0 ? s.start + Math.min(0.4, len / 2) : s.start + (len * (j + 0.5)) / k;
      times.push({ at: Number(Math.min(t, Math.max(0, duration - 0.05)).toFixed(2)), shot: i + 1 });
    }
  });
  if (times.length > max) {
    const keep = [];
    for (let i = 0; i < max; i++) keep.push(times[Math.round((i * (times.length - 1)) / Math.max(1, max - 1))]);
    times = [...new Map(keep.map((t) => [t.at, t])).values()];
  }
  return times;
}

/** Shots from the cut times: [{ start, end }]. Cuts closer than 0.3 s to the one before are one cut. */
export function shotsFrom(cuts, duration) {
  const clean = [];
  for (const c of [...cuts].sort((a, b) => a - b)) if (c > 0.3 && c < duration - 0.1 && (!clean.length || c - clean.at(-1) > 0.3)) clean.push(c);
  const edges = [0, ...clean, duration];
  return edges.slice(0, -1).map((start, i) => ({ start, end: edges[i + 1] }));
}

// ---------- the words ----------

const SIDECARS = [".lyrics.txt", ".words.txt", ".script.txt", ".txt", ".lrc", ".srt", ".vtt"];
/** The author's own words for a file: "song.mp3" -> "song.lyrics.txt", "song.txt", "song.srt"... next to it. */
export function findSidecar(file) {
  const base = path.join(path.dirname(file), path.basename(file, path.extname(file)));
  for (const ext of SIDECARS) {
    const p = base + ext;
    /*  A name that looks like a secret is never read (2026-12-19, self-review
        B28): every other evidence file passes council.mjs's SECRET_FILE test,
        and this one skipped it. (media.mjs cannot import council.mjs, which
        imports it; this is the part of that test a words file can match.) */
    if (/(^|[\\/])(\.env|secrets?|credentials?|passwords?)([._-]|$)/i.test(path.basename(p))) continue;
    try { const st = fs.lstatSync(p); if (st.isFile() && !st.isSymbolicLink() && st.size < 2_000_000) return p; } catch { /* next */ }
  }
  return null;
}

/** .srt / .vtt cues as "[mm:ss] text" lines; anything else is returned as it is. */
export function cuesToLines(text, ext) {
  const raw = String(text).replace(/^\uFEFF/, "").replace(/\r/g, "");
  if (ext !== ".srt" && ext !== ".vtt") return raw.split("\n");
  const out = [];
  const stampRe = /^(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})\s*-->/;
  let at = null, buf = [];
  const flush = () => { if (at != null && buf.length) out.push(`[${clock(at)}] ${buf.join(" ").replace(/<[^>]+>/g, "").trim()}`); buf = []; at = null; };
  for (const line of raw.split("\n")) {
    const m = stampRe.exec(line.trim());
    if (m) { flush(); at = Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]); continue; }
    if (!line.trim()) { flush(); continue; }
    if (at != null) buf.push(line.trim());
  }
  flush();
  return out;
}

const WORDS_AUTHOR = (from) => [
  `# The words, from the author's own file (${from}). These are what the author MEANT to be said or sung.`,
  `# No program has checked them against the sound: a line here may differ from what is actually performed.`,
  ``,
];
const WORDS_MACHINE = (model) => [
  `# The words, as a machine heard them (${model}). The times are where each line starts and ends.`,
  `# A transcript can mishear, most of all sung words, names and quiet passages. A word that looks wrong here`,
  `# may be the machine's mistake, not the author's: say so rather than report it as a typo.`,
  ``,
];

/** Save a transcript for a prepared file and (re)write its words.txt. segments: [{ start, end, text }]. */
export function saveTranscript(dir, { model, segments = [], text = "" }) {
  const segs = segments.map((s) => ({ start: Number(s.start) || 0, end: Number(s.end) || 0, text: String(s.text ?? "").trim() })).filter((s) => s.text);
  fs.writeFileSync(path.join(dir, "transcript.json"), JSON.stringify({ model, segments: segs, text: String(text ?? "") }, null, 1), "utf8");
  writeMachineWords(dir);
}
function writeMachineWords(dir) {
  const t = JSON.parse(fs.readFileSync(path.join(dir, "transcript.json"), "utf8"));
  const body = t.segments.length ? t.segments.map((s) => `[${clock(s.start)}–${clock(s.end)}] ${s.text}`)
    : t.text.trim() ? t.text.trim().split(/\n+/)
    : ["(The machine heard no words. Either there are none - an instrumental - or it could not make them out.)"];
  fs.writeFileSync(path.join(dir, "words.txt"), [...WORDS_MACHINE(t.model ?? "a transcription model"), ...body].join("\n"), "utf8");
  return { source: "machine", from: t.model ?? null, lines: t.segments.length };
}

/** Bring words.txt up to date: the author's sheet wins; else a saved transcript; else there is none yet. */
function settleWords(file, dir) {
  const out = path.join(dir, "words.txt");
  const side = findSidecar(file);
  if (side) {
    const ext = SIDECARS.find((x) => side.toLowerCase().endsWith(x)) ?? ".txt";
    const lines = cuesToLines(fs.readFileSync(side, "utf8"), ext === ".srt" || ext === ".vtt" ? ext : "");
    fs.writeFileSync(out, [...WORDS_AUTHOR(path.basename(side)), ...lines].join("\n"), "utf8");
    return { source: "author", from: path.basename(side) };
  }
  if (fs.existsSync(path.join(dir, "transcript.json"))) { try { return writeMachineWords(dir); } catch { /* fall through: no words */ } }
  fs.rmSync(out, { force: true });
  return { source: null, from: null };
}

// ---------- measuring ----------

/** A Butterworth biquad (12 dB an octave), low-pass or high-pass; `twice` runs two in a row for a steeper edge. */
function biquad(type, fc, fs_) {
  const w = (2 * Math.PI * fc) / fs_, c = Math.cos(w), al = Math.sin(w) / Math.SQRT2, a0 = 1 + al;
  const k = type === "low" ? (1 - c) / 2 : (1 + c) / 2;
  const b0 = k / a0, b1 = (type === "low" ? 1 - c : -(1 + c)) / a0, b2 = b0, a1 = (-2 * c) / a0, a2 = (1 - al) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => { const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}
const twice = (type, fc, fs_) => { const f = biquad(type, fc, fs_), g = biquad(type, fc, fs_); return (x) => g(f(x)); };

/** The sound, window by window: level, peak and a rough low / mid / high balance. */
async function meterWindows(tools, file, win) {
  const RATE = 22050;
  const low = twice("low", 250, RATE), high = twice("high", 4000, RATE);
  const per = win * RATE;
  const rows = [];
  let n = 0, sq = 0, lo = 0, hi = 0, peak = 0, carry = null;
  // The middle is what is left: the two filtered bands are far enough apart for their energies to add up.
  const close = () => { if (n) rows.push({ n, level: db(sq / n), peak: db(peak * peak), lo, mid: Math.max(0, sq - lo - hi), hi }); n = 0; sq = lo = hi = peak = 0; };
  const feed = (buf) => {
    if (carry) { buf = Buffer.concat([carry, buf]); carry = null; }
    const even = buf.length - (buf.length % 2);
    if (even < buf.length) carry = buf.subarray(even);
    for (let i = 0; i < even; i += 2) {
      const x = buf.readInt16LE(i) / 32768;
      const l = low(x), h = high(x);
      sq += x * x; lo += l * l; hi += h * h;
      const a = x < 0 ? -x : x; if (a > peak) peak = a;
      if (++n >= per) close();
    }
  };
  const r = await run(tools.ffmpeg, ["-hide_banner", "-nostats", "-v", "error", ...LOCAL_ONLY, "-i", file, "-vn", "-sn", "-dn", "-map", "0:a:0", "-ac", "1", "-ar", String(RATE), "-f", "s16le", "-"], { onOut: feed, timeoutSec: 1800 });
  if (r.code !== 0) throw new Error(`could not read the sound: ${r.err.trim().split("\n").at(-1) ?? "ffmpeg failed"}`);
  // A last sliver under a quarter of a window says little: fold it away rather than print a misleading line.
  if (n >= per / 4 || !rows.length) close();
  return rows;
}

/** Whole-file loudness (EBU R128) and the silences. */
async function meterWhole(tools, file) {
  const r = await run(tools.ffmpeg, ["-hide_banner", "-nostats", ...LOCAL_ONLY, "-i", file, "-vn", "-sn", "-dn", "-map", "0:a:0", "-af", "silencedetect=noise=-50dB:d=1,loudnorm=print_format=json", "-f", "null", "-"], { timeoutSec: 1800 });
  const out = { lufs: null, lra: null, truePeak: null, silences: [] };
  const j = /\{\s*"input_i"[\s\S]*?\}/.exec(r.err);
  if (j) { try { const v = JSON.parse(j[0]); const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : null); out.lufs = num(v.input_i); out.lra = num(v.input_lra); out.truePeak = num(v.input_tp); } catch { /* left null */ } }
  let start = null;
  for (const line of r.err.split("\n")) {
    const s = /silence_start:\s*(-?[\d.]+)/.exec(line);
    if (s) { start = Math.max(0, Number(s[1])); continue; }
    const e = /silence_end:\s*([\d.]+)/.exec(line);
    if (e && start != null) { out.silences.push({ start, end: Number(e[1]) }); start = null; }
  }
  if (start != null) out.silences.push({ start, end: null }); // runs to the end of the file
  return out;
}

async function findCuts(tools, file) {
  const r = await run(tools.ffmpeg, ["-hide_banner", "-nostats", ...LOCAL_ONLY, "-i", file, "-an", "-sn", "-dn", "-map", "0:v:0", "-vf", "scale=320:-2,select='gt(scene,0.3)',showinfo", "-f", "null", "-"], { timeoutSec: 3600 });
  if (r.code !== 0) throw new Error(`could not read the picture: ${r.err.trim().split("\n").at(-1) ?? "ffmpeg failed"}`);
  return [...r.err.matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(m[1]));
}

/** Largest of these bitrates that keeps the copy under `bytes`; 0 when even the smallest does not. */
export function audioBitrate(duration, bytes) {
  const fit = (bytes * 8) / Math.max(1, duration) / 1000;
  return [128, 96, 64, 48, 32].find((k) => k <= fit) ?? 0;
}

// ---------- the intake ----------

/**
 * Turn one video or audio file into an evidence folder (or find the one made
 * before: the folder is named for the file's path, size and date, so an edited
 * file is measured afresh). Returns what the engine needs to bundle it.
 *
 * opts.maxFrames  stills per video (20)
 * opts.listenBytes  the most the listening copy may weigh (13 MB: a request
 *                   that carries it must stay under the vendor's 20 MB)
 */
/*  One intake per file at a time (2026-12-19, self-review B7/A23/D9): a Preview
    and a sitting (or two previews) on the same new file both ran the intake,
    and the second deleted the folder the first was filling. A second caller in
    this process now waits for the first and gets the same result. (The page
    server runs both; the nightly does not take media.) */
const intakes = new Map();
export function prepareMedia(file, opts = {}) {
  const k = JSON.stringify([path.resolve(file), opts.maxFrames ?? null, opts.listenBytes ?? null]);
  if (!intakes.has(k)) intakes.set(k, buildMedia(file, opts).finally(() => intakes.delete(k)));
  return intakes.get(k);
}

async function buildMedia(file, opts = {}) {
  const tools = ffTools();
  if (!tools) throw new Error(NO_FFMPEG);
  const abs = path.resolve(file);
  const st = fs.statSync(abs);
  const maxFrames = Math.max(0, Math.min(40, Number(opts.maxFrames ?? 20)));
  const listenBytes = Number(opts.listenBytes ?? 13_000_000);
  const key = crypto.createHash("sha1").update(JSON.stringify([abs, st.size, Math.round(st.mtimeMs), VERSION, maxFrames, listenBytes])).digest("hex").slice(0, 10);
  const dir = path.join(mediaRoot(), `${slug(path.basename(abs, path.extname(abs)))}-${key}`);
  const done = path.join(dir, "intake.json");
  const finish = (info) => {
    const words = settleWords(abs, dir);
    const has = (n) => fs.existsSync(path.join(dir, n));
    return {
      ...info, dir, source: abs, cached: info.cached ?? false, words,
      needsTranscript: info.hasAudio && !words.source,
      texts: ["about.txt", "words.txt", "timeline.txt", "shots.txt", "frames.txt"].filter(has).map((n) => ({ name: n, path: path.join(dir, n) })),
      frames: (info.frames ?? []).filter((f) => has(f.name)).map((f) => ({ ...f, path: path.join(dir, f.name) })),
      audio: info.audio && has(info.audio.name) ? { ...info.audio, path: path.join(dir, info.audio.name) } : null,
      speech: info.speech && has(info.speech.name) ? { ...info.speech, path: path.join(dir, info.speech.name) } : null,
    };
  };
  if (fs.existsSync(done)) { try { return finish({ ...JSON.parse(fs.readFileSync(done, "utf8")), cached: true }); } catch { /* rebuild */ } }

  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const put = (name, lines) => fs.writeFileSync(path.join(dir, name), lines.join("\n"), "utf8");

  const pr = await run(tools.ffprobe, ["-v", "error", ...LOCAL_ONLY, "-print_format", "json", "-show_format", "-show_streams", abs], { timeoutSec: 120 });
  let probe; try { probe = JSON.parse(pr.out); } catch { probe = null; }
  if (pr.code !== 0 || !probe?.streams?.length) throw new Error(`${path.basename(abs)} could not be read as video or audio (${pr.err.trim().split("\n").at(-1) || "no streams found"})`);
  if (!plainContainer(probe.format?.format_name)) throw new Error(`${path.basename(abs)} is not a plain video or audio file (it is "${probe.format?.format_name ?? "unknown"}" inside - a playlist or a list of other files is not read)`);
  const v = probe.streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
  const a = probe.streams.find((s) => s.codec_type === "audio");
  if (!v && !a) throw new Error(`${path.basename(abs)} has no picture and no sound in it`);
  const duration = Number(probe.format?.duration) || Number(v?.duration) || Number(a?.duration) || 0;
  if (!(duration > 0)) throw new Error(`${path.basename(abs)}: its length could not be read`);
  const kind = v ? "video" : "audio";
  const name = path.basename(abs);
  const notes = [];
  const fps = (() => { const m = /^(\d+)\/(\d+)$/.exec(v?.avg_frame_rate ?? ""); return m && Number(m[2]) ? Number(m[1]) / Number(m[2]) : null; })();

  // The sound.
  let whole = null, rows = [], win = windowSeconds(duration);
  if (a) {
    whole = await meterWhole(tools, abs);
    rows = await meterWindows(tools, abs, win);
  }

  // The picture.
  let shots = [], frames = [];
  if (v) {
    shots = shotsFrom(await findCuts(tools, abs), duration);
    const pad = String(Math.max(2, String(maxFrames).length));
    const want = frameTimes(shots, duration, maxFrames);
    let i = 0;
    for (const t of want) {
      const fname = `frame-${String(++i).padStart(Number(pad), "0")}_${clock(t.at).replaceAll(":", "-")}.jpg`;
      const r = await run(tools.ffmpeg, ["-hide_banner", "-nostats", "-v", "error", "-ss", String(t.at), ...LOCAL_ONLY, "-i", abs, "-map", "0:v:0", "-frames:v", "1", "-vf", "scale='min(1280,iw)':-2", "-q:v", "5", "-y", path.join(dir, fname)], { timeoutSec: 120 });
      if (r.code === 0 && fs.existsSync(path.join(dir, fname))) frames.push({ name: fname, at: t.at, shot: t.shot });
    }
    if (frames.length < want.length) notes.push(`${want.length - frames.length} still(s) could not be taken`);
  }

  // A small copy of the sound: for a seat that listens, and for the transcript.
  let audio = null, speech = null, audioNote = null;
  if (a) {
    const k = audioBitrate(duration, listenBytes);
    if (k) {
      const mono = k <= 48;
      const r = await run(tools.ffmpeg, ["-hide_banner", "-nostats", "-v", "error", ...LOCAL_ONLY, "-i", abs, "-vn", "-sn", "-dn", "-map", "0:a:0", ...(mono ? ["-ac", "1"] : []), "-c:a", "libmp3lame", "-b:a", `${k}k`, "-y", path.join(dir, "audio.mp3")], { timeoutSec: 1800 });
      if (r.code === 0 && fs.existsSync(path.join(dir, "audio.mp3"))) audio = { name: "audio.mp3", format: "mp3", kbps: k, mono, bytes: fs.statSync(path.join(dir, "audio.mp3")).size };
      else audioNote = `the listening copy could not be made (${r.err.trim().split("\n").at(-1) || "ffmpeg failed"})`;
    } else audioNote = `at ${clock(duration)} it is too long to send to a listening seat in one piece (the limit is about ${Math.floor(listenBytes * 8 / 32000 / 60)} minutes)`;
    if (audio) speech = audio;
    else if (duration <= 130 * 60) {
      const r = await run(tools.ffmpeg, ["-hide_banner", "-nostats", "-v", "error", ...LOCAL_ONLY, "-i", abs, "-vn", "-sn", "-dn", "-map", "0:a:0", "-ac", "1", "-ar", "16000", "-c:a", "libmp3lame", "-b:a", "24k", "-y", path.join(dir, "speech.mp3")], { timeoutSec: 1800 });
      if (r.code === 0 && fs.existsSync(path.join(dir, "speech.mp3"))) speech = { name: "speech.mp3", format: "mp3", kbps: 24, mono: true, bytes: fs.statSync(path.join(dir, "speech.mp3")).size };
    }
    if (audioNote) notes.push(audioNote);
  }

  // ---- the files a reviewer reads ----
  if (a && rows.length) {
    const cutsIn = (i) => shots.slice(1).filter((s) => s.start >= i * win && s.start < (i + 1) * win).length;
    const lines = [
      `# The sound of ${name}, ${win} second${win === 1 ? "" : "s"} to a line. Measured by a program (ffmpeg), not heard.`,
      `# level = how loud that stretch is on average, in dB below the loudest a file can hold (nearer 0 is louder;`,
      `#   6 dB is a clear step, about 10 dB sounds twice as loud). peak = its loudest instant.`,
      `# low / mid / high = a rough share of the sound's energy below 250 Hz (bass, kick, rumble), between, and`,
      `#   above 4 kHz (cymbals, breath, hiss, the edge of consonants).${v ? " cuts = picture cuts in that stretch." : ""}`,
      ``,
    ];
    rows.forEach((r, i) => {
      const tot = r.lo + r.mid + r.hi;
      const silent = !(r.level > -55);
      // No balance for a silent stretch: a share of nothing reads like a finding.
      const pct = (x) => (tot > 0 && !silent ? `${String(Math.round((x / tot) * 100)).padStart(3)}%` : "   –");
      const start = i * win, end = Math.min(duration, start + r.n / 22050);
      lines.push(`${clock(start)}–${clock(end)} | level ${fmtDb(r.level).padStart(6)} dB | peak ${fmtDb(r.peak).padStart(6)} dB | low ${pct(r.lo)} | mid ${pct(r.mid)} | high ${pct(r.hi)}${v ? ` | cuts ${cutsIn(i)}` : ""}${silent ? " | silent" : ""}`);
    });
    put("timeline.txt", lines);
  }
  if (v) {
    const lens = shots.map((s) => s.end - s.start);
    const longest = lens.indexOf(Math.max(...lens)), shortest = lens.indexOf(Math.min(...lens));
    put("shots.txt", [
      `# The shots in ${name}: where a program found a cut (a big change from one frame to the next).`,
      `# It can miss a soft cut - a dissolve, a slow fade - and can take a fast pan or a flash for one.`,
      `# ${shots.length} shot${shots.length === 1 ? "" : "s"} in ${clock(duration)}; average ${(duration / shots.length).toFixed(1)} s; shortest ${lens[shortest].toFixed(1)} s (shot ${shortest + 1}); longest ${lens[longest].toFixed(1)} s (shot ${longest + 1}).`,
      ``,
      ...shots.map((s, i) => `shot ${String(i + 1).padStart(2, "0")} | ${clock(s.start, true)}–${clock(s.end, true)} | ${(s.end - s.start).toFixed(1)} s`),
    ]);
    put("frames.txt", [
      // Not "each one is attached" (2026-12-19, self-review A32): a seat that reads text only, and a still over the image limit, get no image.
      `# Stills taken from ${name} by a program, one line each. A still that was sent to you is attached as an image under the name at the start of its line; your instructions say which were not.`,
      `# A still is one instant. It cannot show movement, a transition, how long a caption stays up, or anything`,
      `# that happens between two stills. To report something seen in a still, cite its line here and quote it.`,
      ``,
      ...frames.map((f) => { const s = shots[f.shot - 1]; return `${f.name} | at ${clock(f.at)} | shot ${f.shot} of ${shots.length} (${clock(s.start)}–${clock(s.end)})`; }),
    ]);
  }
  const ch = a ? ({ 1: "mono", 2: "stereo" }[a.channels] ?? `${a.channels} channels`) : null;
  const kb = (x) => (Number(x) > 0 ? `, ${Math.round(Number(x) / 1000)} kb/s` : "");
  const sil = (whole?.silences ?? []).map((s) => {
    const end = s.end ?? duration;
    const where = s.start < 0.05 ? " (the very start)" : end > duration - 0.3 ? " (to the end)" : "";
    return `${clock(s.start, true)}–${clock(end, true)}, ${(end - s.start).toFixed(1)} s${where}`;
  });
  const levels = rows.filter((r) => r.level > -55).map((r) => r.level);
  put("about.txt", [
    `# What a program (ffmpeg) measured about this file. Facts, not opinions - and not the same as hearing or watching it.`,
    `File: ${name}`,
    `Kind: ${kind}`,
    `Length: ${clock(duration)} (${duration.toFixed(1)} s)`,
    ...(v ? [`Picture: ${v.codec_name ?? "?"}, ${v.width}x${v.height}${v.width && v.height ? (v.height > v.width ? " (upright, as on a phone)" : v.height === v.width ? " (square)" : " (wide)") : ""}${fps ? `, ${Number(fps.toFixed(2))} frames a second` : ""}${kb(v.bit_rate)}`] : []),
    ...(a ? [`Sound: ${a.codec_name ?? "?"}, ${a.sample_rate ?? "?"} Hz, ${ch}${kb(a.bit_rate)}`] : [`Sound: none - the file has no sound track`]),
    ...(a ? [
      `Loudness of the whole file: ${whole.lufs != null ? `${whole.lufs.toFixed(1)} LUFS` : "could not be measured (too short or silent)"}${whole.lra != null ? `; loudness range ${whole.lra.toFixed(1)} LU (how far the quiet parts sit below the loud ones)` : ""}${whole.truePeak != null ? `; true peak ${whole.truePeak.toFixed(1)} dBTP` : ""}`,
      `  For scale: the big streaming and video services play things back at about -14 LUFS (they turn louder files down),`,
      `  and a true peak above -1 dBTP risks distortion once the file is converted for streaming. Check the service's own page.`,
      ...(levels.length > 1 ? [`Level, window by window (see timeline.txt): quietest ${fmtDb(Math.min(...levels))} dB, loudest ${fmtDb(Math.max(...levels))} dB`] : []),
      `Silences of a second or more: ${sil.length ? sil.join("; ") : "none"}`,
    ] : []),
    ...(v ? [`Shots: ${shots.length} (see shots.txt). Stills taken: ${frames.length} (see frames.txt).`] : []),
    ...(notes.length ? [`Notes: ${notes.join("; ")}`] : []),
  ]);

  const info = { version: VERSION, kind, name, duration, hasAudio: Boolean(a), hasVideo: Boolean(v), width: v?.width ?? null, height: v?.height ?? null, shots: shots.length, window: win, loudness: whole ? { lufs: whole.lufs, lra: whole.lra, truePeak: whole.truePeak } : null, frames, audio, speech, audioNote, notes };
  fs.writeFileSync(done, JSON.stringify(info, null, 1), "utf8");
  return finish(info);
}
