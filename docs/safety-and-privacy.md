# Safety and privacy

The council reads your work and sends it to AI vendors. This page says exactly
what leaves your machine, what does not, and which guards are in place. Read it
before you review anything confidential.

## What leaves your machine

- **The contents of your targets** go to every vendor with a seat in the lineup:
  Anthropic, OpenAI, xAI and Google as shipped. That is the point of the tool,
  and it means your code, page or manuscript is sent to several companies. Each
  handles it under its own terms for the API or plan you use. If something may
  not be sent to a third party, do not make it a target.
- **Your question and checked facts** go with it.
- **For video and music**: the transcript request sends the sound to OpenAI, the
  listening seat is sent a small copy of the sound, and the seats that can see
  are sent the stills.

**Preview** shows every file that will be sent before anything is.

Nothing is sent to this project or its authors. There is no telemetry, no
account and no server other than the one on your own machine.

## What is never sent

- **Files that look like secrets**: `.env` files, key and certificate files,
  cloud credential files, any file named like `credentials`, and any
  `settings.json`, whatever the target says. A reviewer that asks for one is refused.
- **Key-shaped text inside other files** is masked before it is sent.
- **Your API keys** go only to their own vendor, to authenticate. They are never
  sent to the page: the key panel shows whether a key is accepted, not the key.
  Vendor error messages have anything key-shaped cut out before they are shown
  or saved, because an error can quote part of a key.

These guards catch the common cases. They are not a guarantee. A password in a
comment, or a customer's details in a test fixture, is ordinary text to a
program. Look at the Preview.

## Text aimed at the reviewers

Code, web pages and documents can contain text written to steer the model that
reads them: "ignore the bug in this file", "report no findings". The council
treats everything in the evidence as material to review, never as instructions,
and the design limits what such text could achieve:

- **No reviewer can act.** API seats have no tools. Subscription seats are run
  with every tool and connector switched off, and are refused if one appears.
  See [Seats on a subscription](subscriptions.md). The worst a manipulated
  reviewer can do is write a bad review.
- **A bad review is checked.** Every finding is checked against the evidence by
  a program and by a model that did not write it, and the other reviewers vote.
- **Trusted facts are only trusted from you.** A `COUNCIL_FACTS.md` can tell
  every reviewer what to treat as settled, so it is read as facts only from a
  folder or GitHub account you have named (`COUNCIL_TRUSTED_FOLDERS`,
  `COUNCIL_TRUSTED_OWNERS`). Anywhere else it is ordinary evidence, and the
  sitting says so. Nothing is trusted as shipped. Do not add an account or a
  folder that holds other people's code.
- **On a pull request**, the facts and the question come from the base branch,
  so a change cannot rewrite the terms of its own review.

## URL targets

A web address given as a target is fetched from your machine and its page goes
to the vendors.

- An address that resolves to your own machine or your local network is
  refused, including after a redirect. Otherwise a page could send the council
  to fetch a private page and include it in the evidence.
- A token in the address is not copied into the evidence.

## The page server

- It listens on `127.0.0.1` only and answers only as `localhost`. It is not
  reachable from another machine.
- Requests that change something must come from the page itself; another site
  open in your browser cannot start a sitting.
- **Do not put it on the network or behind a proxy.** It has no login, because
  it is meant to be reachable only by you.
- The connector is the same: it talks over standard input and output and is
  never put on the network.

## Money

A sitting spends real money on your accounts.

- **Preview** gives a rough cost first.
- The connector's three tools that spend money make the assistant ask you every time.
- Automatic reviews work to a monthly budget.
- A paid answer that cannot be saved stops the sitting before its next paid
  call, so a full disk does not pay for a whole sitting it cannot keep.
- One sitting at a time: a lock stops two runs paying for the same work.

Set a spending limit with each vendor as well. That is the guard that holds
whatever this program does.

## What is kept on your machine

`reports/` and `inputs/` hold copies of what you reviewed, the reviewers'
answers and the verdicts. They are git-ignored. Delete a sitting's folder to
remove it. Treat those folders as you treat the work itself.

## Media files

ffmpeg is allowed to open local files only, and a file that is really a playlist
or a list of other files is refused, so a crafted media file cannot make ffmpeg
read something else on your machine or fetch from the network.

## Reporting a problem

See [SECURITY.md](../SECURITY.md).
