# How a sitting works

A sitting is one review: one set of targets, one question, one lineup. It has
three fixed rounds with checks between them.

## Before round 1: the evidence

The targets are read into one bundle of line-numbered text.

- A **folder** is walked. Only file types in the lineup's `includeExtensions`
  are taken; folders in `ignoreDirs` are skipped; links (symlinks, junctions)
  are not followed.
- A **file** is taken whole, or in part with `file:120-480` or `file#name`.
- A **URL** is fetched and its page text is taken. A URL that resolves to your
  own machine or your local network is refused.
- **Images** in a folder (screenshots) go to the seats that can be shown a
  picture, up to `maxImages`.
- Files that look like secrets are never sent, and key-shaped text in any file
  is masked. See [Safety and privacy](safety-and-privacy.md).
- A file over `maxFileChars` is cut, and the bundle stops at `maxBundleChars`.
  **Preview** lists what was left out and why.

Two more things are added:

- **Checked facts**: what you typed in that box.
- **Project facts**: a `COUNCIL_FACTS.md` in the target's repository root, if
  the repository is one you have named as trusted. It holds what the council
  should treat as settled: decisions already made, accepted risks, how an
  outside service really behaves. See [Project facts](#project-facts) below.

## Round 1: reviews

Every reviewer gets the whole bundle, your question and its own role (a
correctness reviewer, an adversary, a product reviewer and so on; the roles are
prompts in the lineup file). They work in parallel and none sees another.

Each returns JSON:

- **Findings**, each with one claim: `kind`, `claim`, `file`, `line`, the exact
  `quote` from that line, the `proof`, a `severity` (critical, high, medium,
  low), whether it is `exploitable_now`, and a `fix`. At most `maxFindings` each.
- **Answers** to your numbered questions.
- **Requests** for files it was not given. Requested files are pulled from the
  targets' own repositories, never from elsewhere, and never a secret-looking file.

A reviewer that runs past its time limit is dropped from that round and the
sitting carries on.

## The checks

**The quote check** is a program, not a model. It looks for each finding's quote
at the cited file and line. A quote that is not there, or a file that was not in
the evidence, is recorded against the finding.

**The checker** is a separate model that did not review. It reads each claim
beside the function it cites and gives one of four verdicts:

| Verdict | Means |
|---|---|
| supported | The code shown does what the claim says. |
| overstated | The claim is real but smaller than stated. |
| contradicted | The code shown does the opposite. The checker must cite the line. |
| insufficient | Settling it needs code, data or outside behaviour that is not shown. |

The checker also marks findings that make the same claim, so duplicates are
grouped rather than counted twice.

## Round 2: votes

Every reviewer votes on every finding: agree, disagree or unsure. They see the
findings without knowing who wrote them, the checks, and the code around each
citation. They do not get the whole bundle again; that is what keeps round 2
cheap.

- A **disagree** must cite evidence. Without it the vote counts as unsure.
- A reviewer may **withdraw** its own finding. A withdrawal is overruled when
  the checker supported the finding and another reviewer agreed with it.
- A reviewer may raise **new findings** it noticed while voting. They go through
  the same checks.

## The settle pass

After the votes, the checker takes the findings the first check could not
settle and checks them again with more of the surrounding code.

## How a finding's standing is decided

By a fixed rule in the program, from the checks and the votes:

| Standing | Rule |
|---|---|
| withdrawn | Its author withdrew it and was not overruled. |
| rejected | The checker contradicted it, citing a line. |
| disputed | The checker contradicted it but every voter agreed with it; or the checker supported it and a reviewer disagreed with evidence. |
| confirmed | The checker found it supported or overstated, and nobody disagreed with evidence. |
| needs verification | Everything else: the evidence shown could not settle it. |

A finding whose quote could not be found is not confirmed on the checker's word
alone unless the checker cites the line itself.

The number of reviewers who raised a finding does not decide its standing. A
finding that one reviewer alone raised is confirmed if it is verified.

## Round 3: the verdict

The chair reads every finding with its checks and votes and writes the verdict
in plain language: an answer to each numbered question, what matters most, where
the reviewers disagree, and an order of work. The complete lists of confirmed,
disputed and rejected findings are added by the program, so the chair cannot
leave one out or describe a finding as standing differently from how it stands.

## What a sitting saves

Everything is saved as it arrives in `reports/<time>/`, so a sitting that stops
can be resumed without paying twice.

| File | What |
|---|---|
| `verdict.md` | The chair's verdict |
| `report.md` | The verdict, the full finding lists and the ledger |
| `findings-final.json` | Every finding with checks, votes and standing |
| `groups.json` | Findings that make the same claim, grouped |
| `ledger.json` | Every call: seat, model, tokens, seconds, cost |
| `scorecard.json` | Per reviewer: findings, how close it came to its limits |
| `outcomes.draft.json` | A form to fill in after you fix things: see [After a sitting](after-a-sitting.md) |
| `bundle.txt`, `manifest.json` | The evidence exactly as it was sent, and the list of files |
| `question.txt`, `facts.txt`, `project-facts.txt`, `targets.txt` | What you asked |
| `config.json` | The exact lineup the sitting ran with; a resume uses this |
| `round1-<seat>.txt`, `round2-<seat>.txt` | Each reviewer's raw answers |
| `followup-N.md` | Answers to follow-up questions |

`reports/` is git-ignored. It holds copies of whatever you reviewed.

## Project facts

Reviewers keep relearning the same things about a project: that a field is
allowed to be empty, that a slow query was accepted, that the mobile layout is
out of scope. Write those once in `COUNCIL_FACTS.md` in the repository root and
every sitting on that repository reads them as settled.

Because that file can tell every reviewer what to ignore, it is only trusted
from a place you have named as your own:

- the council's own folder;
- a folder listed in `COUNCIL_TRUSTED_FOLDERS` in `.env`;
- a repository whose `origin` is on a GitHub account listed in
  `COUNCIL_TRUSTED_OWNERS`.

Anywhere else the file is read as ordinary evidence, and the sitting says so.
Nothing is trusted as shipped. An example is in
[`examples/COUNCIL_FACTS.example.md`](../examples/COUNCIL_FACTS.example.md).

## Reviewing screens: recorded walks

The product reviewer can judge screens as well as code. A "walk" is a folder of
steps through an app, each a screenshot and the page's text:

```
inputs/walks/checkout/step-01-cart.png
inputs/walks/checkout/step-01-cart.txt
inputs/walks/checkout/step-02-pay.png
inputs/walks/checkout/step-02-pay.txt
```

Give the walk's folder as a target, with the code. You can make these files any
way you like. The page server also accepts them from a browser: `POST
/walk/step` with JSON `{ "walk", "step", "name", "text", "png" }` (`png` is a
`data:image/png;base64,` URL) writes one step. Only this machine may post,
plus the origins you list in `walkOrigins` in the lineup file.

## The command line

The page is the way to run a sitting, because you can watch it. The engine can
also be run directly:

```bash
node council.mjs <targets> --question "..." --facts facts.txt
node council.mjs --preview <targets>
node council.mjs --list-models
```
