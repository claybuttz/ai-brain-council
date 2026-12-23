# Troubleshooting

**The page will not open.**
The terminal window that ran `npm start` (or the .bat) must stay open. If it
says the port is in use, another copy is already running: use that one, or
close it. The page answers only at `http://localhost:4747`, not at the
machine's name or network address.

**"need at least two members that can sit".**
Fewer than two reviewers have a way to answer. Add an API key to `.env`, or sign
a subscription program in. The key panel and the Sign-ins panel on the page show
what is missing.

**The key panel says a key is refused, or a model is not listed.**
Refused: the key is wrong, expired or out of credit. Not listed: the vendor has
renamed or retired the model, or your account cannot use it. Run
`npm run models` to see what your keys can use, and correct the lineup file.

**Every row says a stand-in answered (`fellBack`).**
The seat's subscription program is not installed or not signed in to the plan,
so the API key answered instead. That is the design. To stop the warnings, sign
the program in, or pick the `api` lineup.

**A reviewer was dropped from a round.**
It ran past the stage's time limit. The sitting carries on without it. If it
keeps happening, raise that stage's `timeoutSec` or lower that seat's `effort`
in the lineup file.

**A reviewer's answer was cut off, or it returned nothing.**
It ran out of `maxTokens`. Some models count their thinking inside that limit
and can spend all of it before writing a word. Raise the stage's `maxTokens`
for that seat. `scorecard.json` shows how close each came.

**"Convene" does nothing.**
Click once more; the first click is sometimes lost. If a sitting is already
running, here or from the nightly, a new one is refused until it finishes.

**The sitting stopped half-way.**
Open **Continue a sitting**, choose it and press **Resume**. What was paid for
is read back and only the missing parts run.

**A file I wanted reviewed was left out.**
Preview says why: over the size limit, a type not in `includeExtensions`, in an
ignored folder, a link, or secret-looking. Give big files as a line range
(`file:120-480`) or one function (`file#name`).

**The cost shows "no price" or looks low.**
A model has no row in the lineup's `pricing` table. Add it.

**Video or music: "ffmpeg is missing".**
Install it (`winget install Gyan.FFmpeg` on Windows) and restart the page.

**Video or music: no overall score for a song.**
The listening seat did not hear it: no Gemini key, or the vendor refused the
sound. The council gives no score rather than invent one.

**The connector says the page is not running, or nobody is watching.**
Start the page and open it in a browser, then ask again. That refusal is a rule,
not a fault.

**`COUNCIL_FACTS.md` was "read as evidence, not as settled facts".**
The repository is not one you have named as yours. Add its GitHub account to
`COUNCIL_TRUSTED_OWNERS`, or its parent folder to `COUNCIL_TRUSTED_FOLDERS`, in
`.env`, and restart the page.

**Tests fail after I changed a shipped lineup.**
The tests hold the shipped lineups to rules. Change the matching test in the
same commit, or keep your change in a lineup of your own under a new name.

**Something else.**
Run `npm test`. It calls no model and costs nothing, and it tells you whether
the program itself is sound on your machine.
