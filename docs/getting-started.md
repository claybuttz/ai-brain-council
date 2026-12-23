# Getting started

This takes about ten minutes, most of it getting API keys.

## 1. Install

You need [Node.js](https://nodejs.org) 20 or later.

```bash
git clone https://github.com/claybuttz/ai-brain-council.git
cd ai-brain-council
npm install
```

## 2. Give it keys

Copy `.env.example` to `.env` and fill in the keys you have.

| Line in `.env` | Where the key comes from | Which seats use it |
|---|---|---|
| `ANTHROPIC_API_KEY` | console.anthropic.com | Claude reviewers, the checker, the chair |
| `OPENAI_API_KEY` | platform.openai.com | GPT reviewers; the transcript for video and music |
| `XAI_API_KEY` | console.x.ai | Grok |
| `GEMINI_API_KEY` | Google AI Studio, "Get API key" | Gemini (books, video and music lineups) |

`.env` is git-ignored. Never commit it.

You do not need all four. A reviewer whose vendor has no key is skipped, and a
sitting needs at least two reviewers. The chair and the checker are Claude models
in every shipped lineup, so you want an Anthropic key or a signed-in Claude
subscription. If you have neither, put another vendor's model in `chair` and
`verifier` in the lineup file (see [Lineups](lineups.md)).

**Have a subscription instead of, or as well as, keys?** A Claude, ChatGPT or
SuperGrok plan can do the reviewing. See [Seats on a subscription](subscriptions.md).

## 3. Start the page

```bash
npm start
```

or, on Windows, double-click `The AI Brain Council.bat`. Then open
<http://localhost:4747>. Leave the terminal window open: closing it stops the
page and any sitting in progress. What a stopped sitting had paid for is saved
and can be resumed.

Under the lineup's seats the page shows, for each API key, whether it is there,
whether the vendor accepts it, and whether the vendor lists every model the
lineups ask of it. That check lists models, which is free. Fix anything it
flags before you spend money.

## 4. Check the model names and prices

Vendors rename and retire models. If the key panel says a model is not listed:

```bash
npm run models
```

prints the models each of your keys can see. Put the right ids in the lineup
file (see [Lineups](lineups.md)), and check the `pricing` table in the same file
against each vendor's pricing page.

## 5. Your first sitting

Pick something small: one feature, a few files. A lineup caps the evidence at
about 430,000 characters; review one route or feature at a time rather than a
whole repository.

1. **Lineup**: `default`, or `api` if you want API keys only.
2. **Targets**, one per line:

   ```
   C:\projects\my-app\docs\CHECKOUT_SPEC.md
   C:\projects\my-app\src\routes\checkout.tsx
   C:\projects\my-app\src\server\handlers.ts:480-920
   C:\projects\my-app\src\lib\money.ts#roundToCents
   https://staging.example.com/checkout
   ```

   A folder, a file, a URL, `file:120-480` for a line range, `file#name` for one
   function, class or constant.
3. **Question**. Number your questions. For example:

   ```
   1. Can a customer be charged twice if they press Pay twice?
   2. Is the tax rounding the same on the page and on the server?
   3. What would you fix first?
   ```
4. **Checked facts** (optional). Paste test, lint or type-check output, or
   anything you know to be true ("the payment provider retries webhooks for 24
   hours"). Reviewers treat these as settled.
5. **Preview**. You see every file that will be sent, every file left out and
   why (too large, secret-looking, over the limit), and a rough cost.
6. **Convene the council.** If the status stays "idle", click once more.

Each reviewer streams into its own card, then the checks, the votes and the
verdict. The header keeps a running token and cost meter.

## 6. Read the result

The verdict is on the page and saved in `reports/<time>/`:

- `verdict.md` — the chair's answer to each question, then the findings by
  standing, and an order of work.
- `report.md` — the verdict plus the complete lists and the ledger.
- `findings-final.json` — every finding with its checks and votes.
- `ledger.json` — every call: who, tokens, seconds, cost.

The standings:

| Standing | Means |
|---|---|
| Confirmed | The checker found the claim supported (or supported but overstated) and no reviewer disagreed with evidence. |
| Disputed | The checker supports it but a reviewer disagreed with evidence, or the checker contradicted it while every voter agreed with it. Read both sides. |
| Needs verification | The evidence shown was not enough to settle it. Often a claim about something outside the code. |
| Rejected | The checker found the code contradicts the claim. |
| Withdrawn | Its own author took it back in round 2. |

"Confirmed" means several models and a checker agree that the code shown does
what the finding says. It is strong evidence, not proof. Reproduce a finding
before you rely on it.

## 7. Continue a sitting

The **Continue a sitting** panel on the page:

- **Resume** a sitting that stopped part-way. Whatever was paid for is read back
  from its folder and only the missing parts run. It reviews the saved copy of
  the evidence even if your files have changed since.
- **Ask the chair a follow-up** about any saved sitting. Tick "re-read all the
  evidence" for a question that needs the whole bundle again; it costs more.

## Next

- [How a sitting works](how-it-works.md)
- [Lineups](lineups.md), to change who sits
- [Safety and privacy](safety-and-privacy.md), before reviewing anything confidential
