# Seats on a subscription

If you already pay for a Claude, ChatGPT or SuperGrok plan, a seat can use the
plan's allowance instead of API tokens. The council does this by running the
vendor's own command-line program, signed in as you, for one answer at a time.

| `vendor` in the lineup | Program | Plan | Sign in with |
|---|---|---|---|
| `claude-code` | Claude Code (`claude`) | Claude | `claude auth login --claudeai` |
| `codex` | Codex (`codex`) | ChatGPT | `codex login` |
| `grok-build` | Grok Build (`grok`) | SuperGrok | `grok login` |

Gemini has no subscription seat. It is always on its API key.

**Check each vendor's terms for your plan before you rely on this.** The council
only ever runs the vendor's own official program in its documented
non-interactive mode, but what a plan allows is between you and the vendor, and
it can change.

## Which lineups use it

`default`, `local`, `security`, `self`, `books`, `video` and `music` seat Claude
and GPT on the subscription first. `local`, `security`, `books` and `self` seat
Grok that way too. The `api` lineup never starts a subscription program.

## Stand-ins

A subscription seat names the same model on an API key as its stand-in:

```json
{ "id": "chair", "vendor": "claude-code", "model": "claude-opus-5-6",
  "fallback": { "vendor": "anthropic", "model": "claude-opus-5-6" } }
```

The stand-in answers, and is billed to the API key, when the program is not
installed, is not signed in to the plan, fails, or the plan's limit is reached.
The ledger row then names the API model and carries `fellBack` with the reason,
and the page warns. This is why the default lineup still runs with API keys
alone.

A timeout or a refusal is final: no stand-in is tried. A stand-in is always an
API seat.

With no stand-in and no working program, the seat is skipped.

## What "signed in" means

The council asks the program itself (`claude auth status`, `codex login status`,
`grok models`), about once a minute. A seat sits on the plan only when the
program says it is signed in to the **plan**. Signed out, signed in with an API
key or a console account, or not installed: the stand-in sits. The council never
reads a credentials file to decide this.

If the program's status cannot be read, the seat still sits on the plan, and
every charge it makes is marked "unknown" with a warning, never recorded as $0.

## The Sign-ins panel

Under the lineup's seats the page shows each of the three programs: signed in or
not, and which lineups seat it. On Windows, **Sign in** opens that program's own
sign-in in its own window, and you finish it there. On other systems the panel
tells you the command to run in a terminal.

- Only the subscription sign-ins are ever started. Never an API-key or console
  sign-in: that would put the seat on the API bill, which the button exists to
  avoid.
- Nothing you type on the page reaches the command; only which of the three.
- It is refused while a sitting runs, and a sitting is refused while a sign-in
  window is open.

## No tools, ever

This is the rule that makes these seats safe, and it must not be loosened.

The evidence a reviewer reads is other people's code and web pages. It can
contain text written to manipulate the model reading it. A signed-in account can
have connectors to your mail, your files and your business systems. So a
subscription seat is run with nothing it could act with:

- **Claude Code**: no tools (`--tools ""`), no MCP servers
  (`--strict-mcp-config` with none given), no user or project settings, nothing
  saved as a session. The council reads the program's start-up report and
  refuses the seat if a tool or connector is listed, or if the answer took more
  than one turn.
- **Codex**: your own config and rules ignored, a read-only sandbox, ChatGPT
  apps, browser use and computer use switched off, nothing saved. If its event
  stream shows a tool, a search or a file change, the answer is not used.
- **Grok Build**: no tools, no web search, no memory, no subagents, one turn.
- Each runs in an empty temporary folder, and is given no API key and no other
  login from your environment.
- A seat that called a tool is refused **with no stand-in**: the evidence is not
  sent again to a paid seat to get round it.

Never add a flag that grants a permission, and never add
`--dangerously-skip-permissions`.

## What it costs

- **Claude account seats**: the ledger shows the program's list-price figure,
  marked **(Claude account)**. It is billed to your Claude account: the plan's
  allowance while your weekly limits have room, extra usage at list price once a
  weekly limit is spent. Extra usage is real money. Do not read it as free.
- **Past a weekly limit**, a Claude account seat is stopped rather than charged.
  The program announces that a call would be extra usage before it answers; the
  council stops that call and remembers the model until the limit resets. The
  stand-in answers instead. A seat with `"extraUsage": true` runs anyway, and
  you pay.
- **ChatGPT plan and SuperGrok plan seats**: the ledger shows $0, marked with
  the plan. The plan's allowance is used, not the API bill.
- An answer with no cost figure is recorded as "charge unknown", never $0.
- Monthly budgets for automatic reviews count the API bill only.

## Text only

A seat on a subscription is sent no pictures: no screenshots, no stills. It is
told so, and in the video lineup it gives no picture score. If you need a seat
to see pictures, put it on an API key.

## A model that exists only on an account

Claude Mythos 5.2 sits in the `security` lineup as a `claude-code` seat with no
stand-in, because it is not on the API. Where Claude Code is not signed in, or
the account is past a limit, that seat is skipped.

Claude Opus 5.6 needs Claude Code 2.1.354 or later (`claude update`).
