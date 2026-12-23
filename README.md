# The AI Brain Council

Several AI models from different vendors review the same thing — your code, a
web page, a novel manuscript, a video, a song — without seeing each other's
work. A program and a separate checker model test every claim against the
evidence. The reviewers then vote on each other's findings, and a chair writes
one verdict: what is confirmed, what is disputed, what was rejected, and what to
do first.

It runs on your own computer, with your own API keys or subscriptions. You watch
it work in a page in your browser.

![rounds](docs/rounds.svg)

## Why a council and not one model

One model reviewing your work gives you a confident list in which real problems
and invented ones look the same. The council is built so that you can tell them
apart:

- **Independent reviews.** Each reviewer reads the whole evidence alone. Models
  from different families make different mistakes.
- **Every finding must quote the evidence.** A finding names a file and line and
  quotes it. A program looks the quote up. A quote that is not there counts
  against the finding.
- **A separate checker reads each claim beside the code it cites** and says
  supported, overstated, contradicted or insufficient.
- **Votes need reasons.** A reviewer who disagrees with a finding must cite
  evidence, or the vote counts as "unsure".
- **Where a finding stands is set by the checks, not by a show of hands.** A
  finding only one reviewer raised stays if it is verified.
- **Fixed rounds.** An open-ended chat between models drifts toward agreement.
  Three fixed rounds do not.

## What you need

- [Node.js](https://nodejs.org) 20 or later.
- At least two of these: an Anthropic, OpenAI, xAI or Google (Gemini) API key —
  or a Claude, ChatGPT or SuperGrok subscription with that vendor's command-line
  program installed and signed in. See [Seats on a subscription](docs/subscriptions.md).
- For the video and music lineups only: [ffmpeg](https://ffmpeg.org).

Built and used on Windows 11. The engine and the page are plain Node and should
run on macOS and Linux, but that is not tested. The **Sign in** buttons on the
page are Windows only.

## Quick start

```bash
git clone https://github.com/claybuttz/ai-brain-council.git
cd ai-brain-council
npm install
cp .env.example .env        # Windows: copy .env.example .env
```

Open `.env` and paste in the API keys you have. Then start the page:

```bash
npm start
```

On Windows you can double-click `The AI Brain Council.bat` instead. Open
<http://localhost:4747>.

1. Pick a **Lineup**. `default` reviews code. If you have API keys and no
   subscriptions, or do not want your subscriptions used, pick `api`.
2. Paste **Targets**, one per line: a folder, a file, a URL, `file:120-480` for
   a line range, or `file#name` for one function.
3. Write a **Question**. Number the questions; the chair answers each one.
4. Press **Preview**. It shows what will be sent, what was left out and why, and
   a rough cost. Nothing is spent yet.
5. Press **Convene the council** and watch.

A code sitting takes 5 to 40 minutes and costs a few dollars at list prices. A
whole novel costs more. The page keeps a running cost meter, and every report
has a ledger of each call.

The full walk-through is in [Getting started](docs/getting-started.md).

## A sitting, stage by stage

| Stage | Who | What happens |
|---|---|---|
| Round 1: reviews | every reviewer, in parallel | Each reads the whole evidence and returns findings: one claim each, with file, line, the exact quote, the proof, a severity and a fix. |
| Checks | a program, then the checker model | The program finds each quote at its file and line. The checker reads each claim beside the code it cites. |
| Round 2: votes | every reviewer, in parallel | Each votes on every finding, seeing the findings, the checks and the code around each citation. |
| Round 3: verdict | the chair | Answers to your questions, then Confirmed / Disputed / Needs verification / Rejected, and an order of work. |

More in [How a sitting works](docs/how-it-works.md).

## Lineups

A lineup is one file that says which models sit, in which roles, with which
limits. Nine ship with the council:

| Lineup | For | Reviewers |
|---|---|---|
| `default` | code | Claude Sonnet 5.6, Grok 4.7, GPT-6.3 Astra |
| `api` | code, API keys only | the same, never touching a subscription |
| `local` | code, every seat on a subscription first | the same |
| `security` | security review | adds Claude Mythos 5.2 |
| `self` | the council's own code | Claude Fable 5.2, GPT-6.3 Astra, Grok 4.7 |
| `code` | a spare copy of `default` | |
| `books` | a novel manuscript, rated out of 10 | Fable 5.2, GPT-6.3 Astra, Grok 4.7, Gemini 4 Neon |
| `video` | a video file, rated out of 10 | the same four |
| `music` | a song, rated out of 10 | the same four |

Claude Opus 5.6 chairs and checks in all of them. Make your own by copying one:
see [Lineups](docs/lineups.md).

## Documentation

| | |
|---|---|
| [Getting started](docs/getting-started.md) | Install, keys, your first sitting, reading the report |
| [How a sitting works](docs/how-it-works.md) | The rounds, the checks, how a finding's standing is decided, the files a sitting saves |
| [Lineups](docs/lineups.md) | Every setting in a lineup file, and how to make your own |
| [Seats on a subscription](docs/subscriptions.md) | Using a Claude, ChatGPT or SuperGrok plan instead of API tokens |
| [The rating](docs/rating.md) | The score out of 10 in the books, video and music lineups |
| [Video and music](docs/video-and-music.md) | What the council can and cannot perceive |
| [The connector](docs/connector.md) | Letting Claude Code start and read sittings |
| [Automatic reviews](docs/automation.md) | The GitHub Action and the nightly review on your own PC |
| [After a sitting](docs/after-a-sitting.md) | Limits, outcomes and the scoreboard that judges the reviewers |
| [Safety and privacy](docs/safety-and-privacy.md) | What leaves your machine, and the guards |
| [Troubleshooting](docs/troubleshooting.md) | Common problems |

## What it deliberately does not do

- It does not run your tests, lint or type checker. Paste those results into
  **Checked facts**; models are not the place for arithmetic or execution.
- It does not edit anything. The verdict is a report.
- It is not a service. The page answers only on `localhost`, on your machine.

## What leaves your machine

The contents of your targets are sent to the vendors whose models sit in the
lineup. Files that look like secrets (`.env`, key files, credentials files,
`settings.json`) are never sent, and key-shaped text is masked. Use **Preview**
to see exactly what will go. Read [Safety and privacy](docs/safety-and-privacy.md)
before you review anything confidential.

## Costs

You pay the vendors directly; this project charges nothing. Prices in the lineup
files were list prices when they were written. Check them against each vendor's
pricing page: the cost meter is only as right as that table.

## Supporting the project

If the council is useful to you, the **Sponsor** button at the top of the
repository page is the way to say so. It is entirely optional.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security problems: see
[SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE).
