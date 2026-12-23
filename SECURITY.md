# Security

## Reporting a problem

Please do not open a public issue for a security problem. Use GitHub's private
reporting instead: on the repository page, open the **Security** tab and choose
**Report a vulnerability**.

Say what you did, what happened and what you expected. A small set of files that
shows it is the most useful thing you can send. Do not include real API keys or
anything confidential.

## What counts

The council handles API keys, runs vendors' programs signed in to your accounts,
reads files you point it at and fetches web addresses. Problems in any of these
are in scope:

- a way for the evidence (a file, a page, a media file, a pull request) to make
  a reviewer seat use a tool, a connector or the network;
- a way for the evidence to be read as trusted facts or as the question when it
  should not be;
- a secret-looking file or a key being sent to a vendor, shown on the page or
  written to a report;
- a way for another website or another machine to reach the page server or the
  connector, or to start something that spends money;
- a target that makes the council read or fetch something outside what was asked
  for (a link out of a folder, a redirect to a private address, a crafted media file).

## The design

[Safety and privacy](docs/safety-and-privacy.md) describes the guards.
[AGENTS.md](AGENTS.md) lists the rules that must not be loosened. A change that
loosens one of them needs a very good reason and a test.
