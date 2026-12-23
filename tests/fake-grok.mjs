// A stand-in for `grok --prompt-file ... --output-format json`, for tests/council.test.mjs. Calls no model.
// It answers with what it was given (arguments, environment, the two files). Markers in
// the prompt choose a failure: FAKE:TOOL (a second turn), FAKE:LIMIT (the plan's limit), FAKE:SLOW.
import fs from "node:fs";
const argv = process.argv.slice(2);
// `grok models`: FAKE_LOGIN chooses - plan (default), apikey, out.
if (argv[0] === "models") {
  const how = process.env.FAKE_LOGIN ?? "plan";
  process.stdout.write(how === "out" ? "Not logged in. Run `grok login` first.\n" : how === "apikey" ? "You are logged in with an API key (XAI_API_KEY).\ngrok-4.7\n" : "You are logged in with grok.com.\ngrok-4.7\n");
  process.exit(0);
}
const at = (f) => argv[argv.indexOf(f) + 1];
const prompt = fs.readFileSync(at("--prompt-file"), "utf8"), system = fs.readFileSync(at("--system-prompt-file"), "utf8");
const say = (o) => process.stdout.write(`${JSON.stringify(o, null, 2)}\n`);
const all = system + prompt;
// FAKE:BRACE: a line with a brace in it before the answer (it used to make the answer unreadable).
if (all.includes("FAKE:BRACE")) process.stdout.write("loading {cache} done\n");
if (all.includes("FAKE:SLOW")) await new Promise((r) => setTimeout(r, 8000));
// FAKE:TOOLERR: a second turn (a tool), then an error (2026-12-20 fifth self-review C4/B3).
if (all.includes("FAKE:TOOLERR")) { say({ type: "result", subtype: "error", is_error: true, num_turns: 2, result: "tool failed" }); process.exit(1); }
if (all.includes("FAKE:LIMIT")) { say({ type: "result", subtype: "error", is_error: true, result: "You have reached your usage limit. Try again in 3 hours." }); process.exit(1); }
const seen = {
  argv, cwd: process.cwd(),
  envKeys: Object.keys(process.env).filter((k) => /KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL|^CLAUDE|^ANTHROPIC|^OPENAI|^XAI|^MCP_/i.test(k)).sort(),
  systemHead: system.slice(0, 400), systemTail: system.slice(-400), prompt,
};
say({ text: "x", type: "result", subtype: "success", is_error: false, num_turns: all.includes("FAKE:TOOL") ? 2 : 1,
  result: JSON.stringify({ findings: [], seen }),
  usage: { input_tokens: 800, cache_read_input_tokens: 50, output_tokens: 30, reasoning_tokens: 20 }, total_cost_usd: 0.04 });
