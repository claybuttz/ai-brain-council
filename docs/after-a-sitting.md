# After a sitting

Two habits make the council better over time.

## 1. Check the limits

Open `reports/<time>/scorecard.json` and look at `limits`. For each reviewer it
says whether it hit the finding cap (`hitFindingCap`) and how close it came to
its token limit and its timeout.

A reviewer that keeps hitting the finding cap had more to say. One that comes
within about 85% of `maxTokens` or the timeout is at risk of being cut off, and
a cut-off answer is lost. Raise `maxFindings` or the stage's `knobs` in the
lineup file. See [Lineups](lineups.md).

## 2. Record what you did about the findings

Counting findings tells you nothing about a reviewer. A reviewer that raises
forty things you ignore is worse than one that raises five you fix. What matters
is which findings led to a fix, and what the fix was worth.

Every sitting writes `outcomes.draft.json`: one entry for each group of
duplicate findings, with its ids and authors.

```json
{
  "ids": ["A3", "C7"],
  "outcome": "open",
  "value": null,
  "what": "A second press of Pay submits the order again ...",
  "standing": "confirmed",
  "severity": "high",
  "where": "src/routes/checkout.tsx:212",
  "authors": ["claude", "grok"]
}
```

When you have dealt with the findings, set for each group:

- `outcome`: `fixed`, `open`, `decided` (you chose to leave it) or `dismissed`
  (it was wrong or not worth it);
- `value`: what fixing it was worth: `high`, `medium`, `low` or `none`.

Save the file as `outcomes.json` in the same folder. An unfinished draft never
counts.

## The scoreboard

```bash
python3 tools/scoreboard.py
```

reads every sitting's `outcomes.json` with its ledger and writes
`reports/scoreboard.md`: for each reviewer, the value of what it found that got
fixed, how much of that it found alone, and the value per dollar.

That is how to decide who keeps a seat. A reviewer whose fixed findings were
nearly all found by someone else too is a candidate for the bench. A reviewer
that costs more but alone finds the things that matter is worth it.

## Trying a change

Change one thing at a time (a model, an effort level, a limit) and run the same
targets with the same question before and after. Keep a small set of targets
where you already know what a good review should find; a sitting on it is a
fair test of a new model or setting. A single sitting is noisy. Look at several
before you conclude anything.
