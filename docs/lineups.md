# Lineups

A lineup is one JSON file that says who sits, in which role, with which limits.
You pick one in the page's **Lineup** dropdown. A sitting saves the exact lineup
it ran with as `config.json` in its folder, and a resume uses that copy.

- `council.config.json` is the lineup called `default`. The GitHub Action reads
  this one.
- Every other lineup is `council.config.<name>.json`. The name is lowercase
  letters, digits and `-`.

A change to a lineup file is read at the next sitting; the page does not need
restarting. A change to `council.mjs` or `serve.mjs` does.

## The lineups that ship

| Name | For | Notes |
|---|---|---|
| `default` | code | Claude and GPT on a subscription first, API key as stand-in; Grok on its API key |
| `code` | code | A spare copy of `default`, so you can change one and keep the other |
| `api` | code | Every seat on an API key. No subscription program is ever started |
| `local` | code | Every seat, Grok included, on a subscription first |
| `security` | security review | Adds Claude Mythos 5.2, which exists only on a Claude account |
| `self` | the council's own code | Claude Fable 5.2 in the correctness seat |
| `books` | a novel manuscript | Rated out of 10. Four reviewers with editors' roles |
| `video` | a video file | Rated out of 10. Needs ffmpeg |
| `music` | a song | Rated out of 10. Needs ffmpeg |

## Make your own

Copy the nearest lineup to `council.config.<name>.json` and edit it. It appears
in the dropdown at once. Do not copy a lineup over `council.config.json` to
switch: pick it in the dropdown instead.

The fields starting with `_` (`_lineup`, `_note`, `_comment`) are notes for
people. The program ignores them.

## Seats

`members` is the list of reviewers. `chair` writes the verdict. `verifier` is
the checker. Each is a seat:

```json
{
  "id": "claude",
  "vendor": "claude-code",
  "model": "claude-sonnet-5-6",
  "role": "correctness",
  "fallback": { "vendor": "anthropic", "model": "claude-sonnet-5-6" },
  "knobs": { "review": { "effort": "medium" } }
}
```

| Field | |
|---|---|
| `id` | A short name, unique in the lineup. It names the seat on the page and in the report files. |
| `vendor` | Where the model is reached. See the table below. |
| `model` | The vendor's model id. `npm run models` lists what your keys can see. |
| `role` | Which prompt in `roles` this reviewer gets. Not used by the chair or the checker. |
| `fallback` | A stand-in on an API key for a subscription seat. See [Seats on a subscription](subscriptions.md). |
| `knobs` | Limits for this seat only, overriding the lineup's `knobs`. |
| `hears` | `true` on the one seat that is sent the sound, in the video and music lineups. |
| `extraUsage` | `true` lets a Claude account seat run past a weekly limit and be charged for it. Off unless you add it. |

| `vendor` | Reaches | Needs |
|---|---|---|
| `anthropic` | Claude on the API | `ANTHROPIC_API_KEY` |
| `openai` | GPT on the API | `OPENAI_API_KEY` |
| `xai` | Grok on the API | `XAI_API_KEY` |
| `google` | Gemini on the API | `GEMINI_API_KEY` |
| `claude-code` | Claude on your Claude account | the Claude Code program, signed in |
| `codex` | GPT on your ChatGPT plan | the Codex program, signed in |
| `grok-build` | Grok on your SuperGrok plan | the Grok Build program, signed in |

A seat that cannot sit (no key, program not signed in and no stand-in) is
skipped. A sitting needs at least two reviewers that can.

`benched` is a list of seats that are not in the lineup. It is a place to keep
a seat's settings while it is out. Move an entry into `members` to seat it.

## Roles

`roles` maps a role name to the prompt that reviewer gets:

```json
"roles": {
  "correctness": "You are the correctness reviewer. Hunt for bugs, wrong logic, ...",
  "adversary": "You are the adversary. Assume the code and design are wrong and try to prove it: ..."
}
```

Give reviewers different jobs. Four reviewers with the same prompt find the same
things. Every `role` a member names must have a prompt here.

## Limits

```json
"knobs": {
  "review": { "maxTokens": 64000, "effort": "high",   "timeoutSec": 1200 },
  "verify": { "maxTokens": 6000,  "effort": "low",    "timeoutSec": 180 },
  "settle": { "maxTokens": 12000, "effort": "medium", "timeoutSec": 300 },
  "vote":   { "maxTokens": 8000,  "effort": "low",    "timeoutSec": 240 },
  "chair":  { "maxTokens": 16000, "effort": "medium", "timeoutSec": 600 }
}
```

One block per stage. `effort` is `low`, `medium`, `high` or `max`. A member that
runs past `timeoutSec` is dropped from that stage and the sitting carries on.
Some vendors count thinking inside `maxTokens`; a seat that thinks a lot needs
more room, or its answer is cut off.

| Setting | |
|---|---|
| `maxFindings` | Findings each reviewer may give in round 1. |
| `maxBundleChars` | The cap on the evidence. Only round 1 reads all of it, so this is most of the cost. |
| `maxFileChars` | A single file longer than this is cut. |
| `includeExtensions` | File types taken from a folder target. |
| `ignoreDirs` | Folder names skipped. |
| `imageExtensions`, `maxImages` | Which pictures are taken, and how many. |
| `requestChars` | How much of the files a reviewer asked for may be added. |
| `voteWindowChars` | How much code around the citations round 2 may see. |
| `walkOrigins` | Web origins allowed to post a recorded walk step, e.g. `["https://app.example.com"]`. Empty as shipped. |

After a sitting, `scorecard.json` shows how close each reviewer came to these.
See [After a sitting](after-a-sitting.md).

## Prices

```json
"pricing": {
  "claude-opus-5-6": { "input": 4, "output": 20, "cacheWrite": 5, "cacheRead": 0.2 },
  "grok-4.7": { "input": 2, "output": 6 }
}
```

US dollars per million tokens, keyed by model id. These were list prices when
the file was written. **Check them**: the cost meter and the estimate are only
as right as this table. A model with no row shows as "no price" and the total is
flagged as low.

## Kinds of finding

The code lineups label a finding `code`, `screen` or `product`. A lineup for
something else names its own:

```json
"kinds": {
  "list": ["continuity", "story", "line", "facts"],
  "explain": "\"continuity\" is a fact the book contradicts: ... \"facts\" is the world outside the book: ..."
}
```

`explain` is given to every reviewer. Each kind should say what to cite.

## Other blocks

| Block | See |
|---|---|
| `rating` | [The rating](rating.md) |
| `media` | [Video and music](video-and-music.md) |
| `verifyNote`, `chairNote` | Extra instructions for the checker and the chair, used by the video and music lineups to say that the evidence is not code |
| `finalSweep` | One more model that reads everything after round 2 and looks only for what the reviewers missed. Off as shipped |

## Fitting the book lineup to your book

The shipped `books` lineup is written for a novel in general. To fit yours, copy
it and change:

- `rating.reader`: who the book is for. This is who the score is given for.
- `rating.dimensions`: what is scored.
- `kinds`: add one for something particular to your genre, and say what to cite.
- `roles`: tell the facts editor what to check hardest (period detail, legal
  procedure, a quoted source).

You can also say the genre and the reader in the Question box for one sitting.

## The tests hold the shipped lineups to rules

`npm test` reads the nine shipped lineups and fails if one breaks a rule the
maintainers set, for example that every subscription seat has an API stand-in,
or that the `api` lineup never names a subscription program. A lineup of your
own under a new name is not judged by those tests. If you change a shipped
lineup, expect to change the matching test in `tests/council.test.mjs` in the
same commit.

## Trying a new model

Put it in a copy of a lineup and run a sitting on something you know well, where
you already know what a good review should find. Compare what it found alone,
what it missed and what it cost. See [After a sitting](after-a-sitting.md) for
keeping score over several sittings.
