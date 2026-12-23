# Council facts

Copy this file to the root of your repository as `COUNCIL_FACTS.md`. Every
sitting on the repository reads it as settled: reviewers do not argue with what
is written here. Keep it short and true. Every line is something the council
would otherwise raise again, or get wrong.

It is only read as facts from a repository you have named as your own
(`COUNCIL_TRUSTED_OWNERS` or `COUNCIL_TRUSTED_FOLDERS` in the council's `.env`).

## How outside services behave

- The payment provider retries a failed webhook for 24 hours, with the same event id.
- The billing API leaves a field out when it is empty; it does not send null.

## Decisions already made

- Prices are stored in cents as integers. Do not suggest decimals.
- The admin pages are desktop only. Mobile layout there is out of scope.

## Accepted risks

- The nightly export holds a table lock for about 20 seconds. Accepted: it runs at 03:00.

## What is checked elsewhere

- Type errors and lint are checked in CI on every push. Do not report them.
