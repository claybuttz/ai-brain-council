# Contributing

Thank you for looking. Issues and pull requests are welcome.

## Setting up

```bash
npm install
npm test
```

`npm test` runs six test files. No model is called and nothing is spent: the
subscription programs are replaced by stand-ins (`tests/fake-claude.mjs`,
`fake-codex.mjs`, `fake-grok.mjs`). The video and music tests need ffmpeg and
skip those parts, saying so, without it.

## The layout

| File | What |
|---|---|
| `council.mjs` | The engine: evidence, the three rounds, the checks, the report |
| `serve.mjs`, `ui.html` | The page server and the page |
| `signin.mjs` | The Sign-ins panel and the API key check |
| `media.mjs` | Turning a video or audio file into evidence with ffmpeg |
| `mcp.mjs` | The connector for Claude Code |
| `tools/github-review.mjs` | The review the GitHub Action and the nightly run |
| `tools/nightly-local.mjs` | The nightly review on your own PC |
| `tools/scoreboard.py` | The scoreboard |
| `council.config*.json` | The lineups |
| `action.yml` | The GitHub Action |

## Before you open a pull request

- **Run the tests** after any change to `council.mjs`, `serve.mjs`, `mcp.mjs`,
  `signin.mjs`, `media.mjs` or a lineup.
- **A new guard comes with a test, and you prove the test by breaking the
  guard.** Take the guard out, see the test fail, put it back. A test that
  passes with the guard removed is not testing it.
- **Read [AGENTS.md](AGENTS.md).** It lists the rules that must not be loosened:
  no tools for subscription seats, no reviewer shown another's score, nothing
  started that nobody can watch, and so on. A pull request that loosens one
  needs to say why, plainly, at the top.
- **Do not make a seat work by putting it on an API key.** If a subscription
  seat is failing, say what is failing.
- **Changing a shipped lineup** usually means changing the matching test in
  `tests/council.test.mjs` in the same commit.
- **Keep comments about why.** The code's comments record the reason for each
  guard and the mistake that led to it. Add yours in the same way.
- **No secrets, no private material.** Never commit `.env`, anything from
  `reports/` or `inputs/`, or a real key in a test (the tests build fake ones).

## Trying a change that affects review quality

A change to a prompt, a limit or a lineup is a claim that reviews get better.
Show it: run the same targets with the same question before and after, more than
once, and say what changed in what was found, what was missed and what it cost.
See [After a sitting](docs/after-a-sitting.md).

## Reporting a bug

Say what you ran, what you expected and what happened. The sitting's folder in
`reports/` has everything, but it also holds a copy of what you reviewed: share
`ledger.json` and `scorecard.json` freely, and the rest only if it is not
confidential.

Security problems: see [SECURITY.md](SECURITY.md).
