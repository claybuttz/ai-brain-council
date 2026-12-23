# The rating

A lineup with a `"rating"` block scores the work out of 10 and says what would
take it to the target. The `books`, `video` and `music` lineups have one. The
code lineups do not.

## How the number is made

1. In round 1 each reviewer scores alone: overall, and for each dimension.
2. In round 2 each reviewer scores again, after seeing every finding and its
   checks.
3. The council's number is the **middle of the reviewers' final scores**, worked
   out by the program.
4. The chair gives no score. It writes what the number means and the path to the
   target: the changes that would lift the score most, and whether fixing every
   confirmed finding would be enough.

Three rules keep the number honest:

- **No reviewer is ever shown another reviewer's score**, in any round. Round 2
  shows each its own round 1 scores only.
- **Nobody is told an earlier sitting's score.** A new sitting is scored fresh.
  The program, not a model, lines sittings up afterwards.
- **A finding the checks rejected does not count against the work.** Each
  reviewer names the findings that cost the points, and a rejected one is not
  accepted as a reason.

## Reading it

`reports/<time>/rating.json` has the council's score, every reviewer's score,
what each gave before the findings were shared, and which findings each says
cost the points.

- **Read the score with its range.** "7, reviewers between 6 and 8" says more
  than "7".
- **A split of two points or more means the reviewers disagree** about the work,
  and the middle hides that. Read why.
- **After you revise and run a new sitting, a change smaller than the spread
  between reviewers is noise.** Do not call the work better because 7.0 became
  7.5 when the reviewers were a point apart.

## The settings

```json
"rating": {
  "enabled": true,
  "target": 9,
  "work": "novel",
  "reader": "an adult who buys and reads this kind of book, and paid for this one ...",
  "dimensions": [
    { "id": "story", "name": "Story and pacing", "what": "does it pull the reader through; ..." },
    { "id": "prose", "name": "Prose", "what": "clear, clean sentences in the author's own voice; ..." }
  ]
}
```

| Field | |
|---|---|
| `enabled` | `false` runs the lineup with no rating. |
| `target` | The score the chair writes the path to. |
| `work` | What is being rated, in a word. |
| `reader` | Who it is scored for. This matters more than anything else here: a thriller scored for a literary-prize judge gets a different number. |
| `dimensions` | What is scored, each with an `id`, a `name` and `what` it means. |
| `byEar`, `byEye` | Scores only a seat that heard, or was shown the stills, may give. See [Video and music](video-and-music.md). |
| `caveat` | A sentence printed under the score every time. |

To rate something else (a short story, a pitch, a set of slides), copy a rated
lineup and change `rating`, `kinds` and `roles`.
