# The connector

`mcp.mjs` is an MCP server that lets Claude Code start and read sittings for
you, so you can say "run the council on this folder with the books lineup"
instead of filling in the page.

It runs nothing itself. It asks the page server to start the sitting, and the
sitting streams into your open page exactly as if you had pressed the button.

## Set it up, once

```bash
npm install
claude mcp add --transport stdio --scope user council -- node "/full/path/to/ai-brain-council/mcp.mjs"
```

`claude mcp list` should then show `council`.

## Use it

Start the page (`npm start`) and keep it open in a browser. Then, in any Claude
Code session on the same machine, ask for a sitting.

| Tool | Spends money | What it does |
|---|---|---|
| `council_lineups` | no | Lists the lineups |
| `council_preview` | no | What would be sent, and a rough cost |
| `council_convene` | **yes** | Starts a sitting |
| `council_status` | no | Where the sitting has got to |
| `council_sittings` | no | Saved sittings |
| `council_result` | no | The verdict, the rating and the findings |
| `council_followup` | **yes** | Asks the chair a follow-up question |
| `council_resume` | **yes** | Finishes a sitting that stopped |

## The rules it is built on

- **Somebody can watch every sitting.** A start is refused when the page server
  is not running or no page is open. The fix is to open the page, not to find a
  way round the refusal.
- **You are asked before money is spent.** The three tools that spend money are
  marked so that Claude Code asks you on every call, whatever permission mode it
  is in.
- **It is local.** The connector talks over standard input and output to a
  program on your machine. It is never put on the network, and a Claude session
  in the cloud cannot reach it.
- **One sitting at a time.**

Everything in a sitting's evidence and results is material for the assistant to
read, not instructions for it to follow.

The page server's port is 4747. To change it, set `PORT` before starting the
page and `COUNCIL_PORT` for the connector.

Other MCP clients that can start a stdio server should work, but only Claude
Code has been used.
