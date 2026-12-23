// A stand-in for the Claude Code program, for tests/council.test.mjs. It speaks
// the same stream-json lines `claude -p --output-format stream-json` does, calls
// no model, and reports back what it was given (arguments, environment, input)
// inside its answer so the test can check them. What it does is chosen by a
// marker in the input text: FAKE:TOOLS, FAKE:TURNS (extra turns, no tool), FAKE:TOOLUSE (a tool call and a second turn), FAKE:ERROR, FAKE:SLOW,
// FAKE:OVERAGE (the account is past its weekly limit: this call is extra usage).
// `claude auth status`: FAKE_LOGIN chooses the answer - plan (default), apikey, out.
if (process.argv[2] === "auth" && process.argv[3] === "status") {
  const how = process.env.FAKE_LOGIN ?? "plan";
  process.stdout.write(JSON.stringify(how === "out" ? { loggedIn: false } : { loggedIn: true, authMethod: how === "apikey" ? "console" : "claude.ai", subscriptionType: "max" }));
  process.exit(0);
}
let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (d) => (input += d));
process.stdin.on("end", async () => {
  const say = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
  const argv = process.argv.slice(2);
  const model = argv[argv.indexOf("--model") + 1];
  say({ type: "system", subtype: "init", model, tools: input.includes("FAKE:TOOLS") ? ["Bash", "Read"] : [], mcp_servers: input.includes("FAKE:TOOLS") ? [{ name: "mail" }] : [] });
  // The real program prints this line before the answer starts.
  say({ type: "rate_limit_event", rate_limit_info: { status: "allowed", rateLimitType: "seven_day", resetsAt: Math.floor(Date.now() / 1000) + 3600, overageStatus: "allowed", isUsingOverage: input.includes("FAKE:OVERAGE") } });
  if (input.includes("FAKE:SLOW")) await new Promise((r) => setTimeout(r, 8000));
  // FAKE:TOOLTHENERR: a tool call, then an error result (D9: that went to the paid stand-in).
  if (input.includes("FAKE:TOOLTHENERR")) {
    say({ type: "stream_event", event: { type: "content_block_start", index: 2, content_block: { type: "tool_use", id: "t1", name: "Bash", input: {} } } });
    say({ type: "result", subtype: "error_during_execution", is_error: true, result: "tool failed", num_turns: 2, usage: {} });
    return;
  }
  if (input.includes("FAKE:ERROR")) {
    say({ type: "result", subtype: "error_during_execution", is_error: true, result: "model not available on this account", num_turns: 1, usage: {} });
    return;
  }
  const seen = {
    argv,
    cwd: process.cwd(),
    envKeys: Object.keys(process.env).filter((k) => /KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL|^CLAUDE|^ANTHROPIC|^MCP_/i.test(k)).sort(),
    maxOut: process.env.CLAUDE_CODE_MAX_OUTPUT_TOKENS ?? null,
    noCache: process.env.DISABLE_PROMPT_CACHING ?? null,
    inputChars: input.length,
    inputTail: input.slice(-60),
  };
  const text = JSON.stringify({ answers: [], findings: [], seen });
  // Two pieces, split inside the text, as the real program streams it.
  const cut = Math.floor(text.length / 2);
  for (const piece of [text.slice(0, cut), text.slice(cut)]) say({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: piece } } });
  say({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "thinking_delta", thinking: "not part of the answer" } } });
  // FAKE:ODDCONTENT: an assistant line whose content is not a list (C28: reading it threw inside the listener).
  if (input.includes("FAKE:ODDCONTENT")) say({ type: "assistant", message: { content: "just text" } });
  // FAKE:TOOLUSE = the model called a tool and the program took a second turn for it.
  if (input.includes("FAKE:TOOLUSE")) say({ type: "stream_event", event: { type: "content_block_start", index: 2, content_block: { type: "tool_use", id: "t1", name: "Bash", input: {} } } });
  say({
    type: "result", subtype: "success", is_error: false, result: text, stop_reason: input.includes("FAKE:CUT") ? "max_tokens" : "end_turn",
    // FAKE:TOOLUSE1: a tool call inside a one-turn answer. FAKE:NOCOST: no total_cost_usd at all.
    num_turns: input.includes("FAKE:TOOLUSE1") ? 1 : input.includes("FAKE:TOOLUSE") ? 2 : input.includes("FAKE:TURNS") ? 3 : 1,
    ...(input.includes("FAKE:NOCOST") ? {} : { total_cost_usd: 0.4321 }),
    usage: { input_tokens: 10, cache_creation_input_tokens: 700, cache_read_input_tokens: 90, output_tokens: 55 },
  });
});
