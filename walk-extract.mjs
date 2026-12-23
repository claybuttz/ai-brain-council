// Extract a walk step from a saved browser-tool result file.
//   node walk-extract.mjs <tool-result.txt> <walk> <step> <name> [notes-file]
// The browser pane cannot POST to localhost from an https page, so a capture
// comes back as the script's return value; oversize results are saved to a
// file by the harness, and this pulls {img, txt} out of that file.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [file, walk, step, name, notesFile] = process.argv.slice(2);
if (!file || !walk || !step || !name) {
  console.error("usage: node walk-extract.mjs <tool-result.txt> <walk> <step> <name> [notes-file]");
  process.exit(1);
}
// A walk or step name is one plain folder or file name (2026-12-20, whole-code review B38/C29): "../" wrote outside inputs/walks.
const plain = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
for (const [what, v] of [["walk", walk], ["name", name], ["step", String(step)]]) {
  if (!plain.test(v) || v.includes("..")) { console.error(`${what} must be letters, digits, ".", "_" or "-" (got ${JSON.stringify(v)})`); process.exit(1); }
}
const outer = JSON.parse(fs.readFileSync(file, "utf8"));
const text = outer.find((b) => b.type === "text")?.text ?? "";
// The result object is the JSON up to the harness's trailing "(captured at origin ...)" line.
const end = text.lastIndexOf("\n\n(captured at origin");
let payload = JSON.parse(end > 0 ? text.slice(0, end) : text);
if (typeof payload === "string") payload = JSON.parse(payload); // the capture returned JSON.stringify(...)
const img = payload.img ?? payload.c0;
if (!img) { console.error("no img in payload; keys: " + Object.keys(payload)); process.exit(1); }

const dir = path.join(HERE, "inputs", "walks", walk);
fs.mkdirSync(dir, { recursive: true });
const base = `step-${String(step).padStart(2, "0")}-${name}`;
fs.writeFileSync(path.join(dir, `${base}.jpg`), Buffer.from(img, "base64"));
const notes = notesFile ? fs.readFileSync(notesFile, "utf8") : "(none)";
fs.writeFileSync(path.join(dir, `${base}.txt`), `# ${name}\n\n## What I did / expected\n${notes}\n\n${payload.txt ?? ""}`, "utf8");
// byteLength with "base64" is already the decoded size (D21): the * 0.75 under-reported it by a quarter.
console.log(`${base}.jpg (${Math.round(Buffer.byteLength(img, "base64") / 1024)} KB) + ${base}.txt`);
