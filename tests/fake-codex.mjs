// A stand-in for `codex exec --json`, for tests/council.test.mjs. Calls no model.
// It answers with what it was given (arguments, environment, input). Markers in
// the input choose a failure: FAKE:TOOL (starts a shell command), FAKE:LIMIT
// (the plan's usage limit), FAKE:SLOW.
// `codex login status` (it answers on stderr): FAKE_LOGIN chooses - plan (default), apikey, out.
if (process.argv[2] === "login" && process.argv[3] === "status") {
  const how = process.env.FAKE_LOGIN ?? "plan";
  process.stderr.write(how === "out" ? "Not logged in\n" : how === "apikey" ? "Logged in using an API key - sk-proj-***\n" : "Logged in using ChatGPT\n");
  process.exit(0);
}
let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (d) => (input += d));
process.stdin.on("end", async () => {
  const say = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
  say({ type: "thread.started", thread_id: "fake" });
  say({ type: "turn.started" });
  if (input.includes("FAKE:SLOW")) await new Promise((r) => setTimeout(r, 8000));
  if (input.includes("FAKE:LIMIT")) {
    say({ type: "error", message: "You've hit your usage limit. Try again at 4:00 PM." });
    say({ type: "turn.failed", error: { message: "You've hit your usage limit. Try again at 4:00 PM." } });
    return;
  }
  // A line that is valid JSON but not an object: it used to throw inside the stream listener.
  if (input.includes("FAKE:NULLLINE")) process.stdout.write("null\n");
  // A part-answer, a failed turn, then turn.completed anyway: it used to pass as a review.
  if (input.includes("FAKE:FAILEDTURN")) {
    say({ type: "item.completed", item: { id: "item_9", type: "agent_message", text: "{\"findings\": [" } });
    say({ type: "turn.failed", error: { message: "stream disconnected before completion" } });
    say({ type: "turn.completed", usage: { input_tokens: 900, output_tokens: 5 } });
    return;
  }
  if (input.includes("FAKE:TOOL")) {
    say({ type: "item.started", item: { id: "item_1", type: "command_execution", command: "type .env", status: "in_progress" } });
    await new Promise((r) => setTimeout(r, 3000));
  }
  const seen = {
    argv: process.argv.slice(2),
    cwd: process.cwd(),
    envKeys: Object.keys(process.env).filter((k) => /KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL|^CLAUDE|^ANTHROPIC|^OPENAI|^XAI|^MCP_/i.test(k)).sort(),
    inputHead: input.slice(0, 400),
    inputTail: input.slice(-60),
  };
  say({ type: "item.completed", item: { id: "item_0", type: "reasoning", text: "thinking" } });
  say({ type: "item.completed", item: { id: "item_2", type: "agent_message", text: JSON.stringify({ findings: [], seen }) } });
  say({ type: "turn.completed", usage: { input_tokens: 900, cached_input_tokens: 100, output_tokens: 40, reasoning_output_tokens: 10 } });
});
