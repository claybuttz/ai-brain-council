# Automatic reviews

Two ways to have the council review a repository without anyone pressing a
button. Both run the same review script (`tools/github-review.mjs`) and both
work to a monthly budget.

An automatic sitting has nobody watching it. That is why it is limited to what
changed, capped by a budget, and posts what it did where you will see it.

## 1. The GitHub Action

The repository is itself a GitHub Action. It reviews what a push or pull request
changed and posts the verdict:

- **push, or a run started by hand**: an issue labelled `council`;
- **pull request**: a PR review, with a line comment on each confirmed finding
  that sits on a changed line;
- **schedule**: one review of everything that changed since the last one.

The run's Summary page always has the verdict, and the full report folder is
kept as a downloadable artifact for 90 days.

Copy [`examples/council-workflow.yml`](../examples/council-workflow.yml) to
`.github/workflows/council.yml` in the repository you want reviewed, and add
your API keys as repository secrets (Settings, then Secrets and variables, then
Actions): `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `XAI_API_KEY`, and optionally
`GEMINI_API_KEY`.

On GitHub no subscription program is signed in, so every seat's API stand-in
answers. Everything is billed to the keys.

### Inputs

| Input | Default | |
|---|---|---|
| `github-token` | required | Pass `secrets.GITHUB_TOKEN`. Used to post the verdict. |
| `base` | blank | The commit to compare against. Blank is the push's previous commit, or the PR's merge base. |
| `paths` | blank | Only changed files under these folders, comma-separated. Blank is everywhere. |
| `ignore` | blank | Changed files never sent, comma-separated. Generated files belong here. |
| `max-files` | 40 | At most this many changed files, biggest changes first. |
| `diff-chars` | 60000 | The diff goes in first, cut at this many characters. |
| `facts-file` | `.council/facts.md` | Extra facts for this repository. `COUNCIL_FACTS.md` in the root is always read. |
| `question-file` | `.council/question.md` | The question to answer. Otherwise a general "what could go wrong" review. |
| `monthly-budget` | 60 | Dollars a month for automatic runs. 0 is no limit. |
| `timezone` | UTC | The zone dates are written in, such as `Europe/Paris`. |

### The budget

Automatic runs (schedule, push, pull request) stop when the month's spend
reaches `monthly-budget`, and say so once. A run you start by hand is not
limited. The spend is read from the month's council issues; if it cannot be
read, an automatic run is skipped rather than risk overspending. It counts the
API bill only.

### Pull requests

A pull request can change `COUNCIL_FACTS.md` or the question file to tell the
reviewers what to ignore. So for a pull request those files are read from the
base branch, never from the change being reviewed. Trigger on `pull_request`;
`pull_request_target` is not supported.

The Action never fails your workflow because of what the council found.
Findings are for people to read. It fails only when the sitting could not run.

## 2. The nightly review on your own PC

`tools/nightly-local.mjs` does the same review on your machine. The reason to
run it there: the seats can then sit on your subscriptions, and the reports land
in `reports/` beside your other sittings.

### Set it up

1. Copy `nightly.local.example.json` to `nightly.local.json` and fill it in:

   ```json
   {
     "repo": "your-account/your-repo",
     "branch": "main",
     "lineup": "local",
     "paths": "src",
     "ignore": "",
     "monthlyBudget": 60
   }
   ```

2. Try it. This asks no model and spends nothing; it lists the files that would
   be reviewed and a rough cost:

   ```bash
   node tools/nightly-local.mjs --dry
   ```

3. Schedule it. On Windows, with Task Scheduler:

   ```
   schtasks /Create /TN "AI Brain Council nightly" /SC DAILY /ST 22:17 /TR "\"C:\full\path\to\ai-brain-council\tools\nightly-local.cmd\""
   ```

   On macOS or Linux, a cron line that runs `node tools/nightly-local.mjs`.

The PC has to be on and you have to be signed in to it (locked is fine).

### How it behaves

- It reviews **GitHub's copy** of the branch, cloned into a folder of its own,
  never your working folder, which may be half-way through an edit.
- It reviews everything since the last finished review. Nothing new: it stops in
  seconds, with no sitting and no cost.
- A night the PC was off is not lost. The next run starts from the same place.
- Where it got to is in `reports/nightly-local.json`. The log is
  `reports/nightly-logs/<date>.log`.
- `--base <commit>` compares against that commit instead.

### Posting the verdict

To post the verdict as an issue, put a `GITHUB_TOKEN` in `.env`: a fine-grained
token for the reviewed repository with Issues read and write, and Contents read.
Without it the review still runs and is saved, unposted, and the monthly budget
is counted from this PC's own record.

### Do not run both

If the Action's schedule and the nightly task are both on, both review every
night and you pay twice. Pick one.

## Nothing else starts by itself

A sitting running anywhere holds a lock. While the nightly or a command-line run
has a sitting going, the page refuses a new sitting, a resume and a follow-up.
