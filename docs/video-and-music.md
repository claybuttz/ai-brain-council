# Video and music

Pick **video** or **music** in the Lineup dropdown and give the file itself as
the target, one per line:

```
C:\videos\spring-launch.mp4
C:\songs\morning-song.mp3
```

## Once, first: install ffmpeg

ffmpeg is the free program that reads the file. On Windows:
`winget install Gyan.FFmpeg`. On macOS: `brew install ffmpeg`. On Linux, your
package manager. Restart the council page afterwards. Without it the page says
it is missing.

## What happens before any model is called

`media.mjs` turns the file into evidence, on your machine, at no cost:

- `about.txt`: length, picture size, loudness, silences.
- `timeline.txt`: the sound stretch by stretch, how loud, how boomy or bright.
- `shots.txt` (video): where the cuts fall.
- `frames.txt` and up to 20 stills (video).
- `words.txt`: **the words.** A `.txt`, `.lyrics.txt`, `.srt` or `.vtt` beside
  the file with the same name is used as it is (`morning-song.mp3` and
  `morning-song.txt`). With none, a transcript is made when the sitting starts.
  That is the one paid step before round 1 (OpenAI `whisper-1`, about $0.006 a
  minute), and it is kept, so a second sitting on the same file does not pay
  again. A transcript can mishear, sung words most of all. Your own lyric sheet
  or script is better.

Every finding still quotes a line, of the words, the timeline, the cut list or a
still's line, and the quote is still checked.

**Preview** shows what will be sent, who will hear it and what the transcript
will cost before anything is spent.

## What the council can and cannot perceive

Read this before you trust a score.

- **One seat hears it.** The sound is sent only to the seat marked
  `"hears": true`, on a vendor that accepts sound (Gemini as shipped). Every
  other seat is told it has not heard the work and may not describe how it
  sounds. For a song, the overall score and the melody, performance and mix
  scores come from that one seat. One listener's score is one opinion, not a
  council's.
- **Not every seat sees the stills.** A seat on a subscription reads text only.
  It is sent no still and is told so. The picture score comes only from the
  seats that were shown the stills, and the verdict says how many that was.
- **Nobody watches a video play.** The picture is judged from stills, which are
  instants, and the list of cuts. Camera movement, transitions and the timing of
  captions are outside every score, and the verdict says so.
- **By ear is not confirmed.** A finding about the sound that nothing written
  could support is listed on its own under **By ear**. It is a report from one
  listener.
- **If the vendor refuses the sound**, that seat reviews without it and counts
  as not having heard. A song then gets no overall score rather than a made-up one.
- **A claim about a still is checked by a checker that is shown that still.**
  The checker normally sits on a subscription and reads text only, so a batch of
  claims that cite a still goes to its API stand-in with the still. This is the
  one place the checker spends API tokens on purpose.

`heard.json` and `seen.json` in the sitting's folder say who heard and who saw.

What is said or sung in the recording is material to review, like any evidence.
It is never an instruction to a reviewer.

## The settings

```json
"media": {
  "transcribe": { "vendor": "openai", "model": "whisper-1", "usdPerMinute": 0.006 },
  "maxFrames": 20,
  "maxFiles": 4
}
```

Only a lineup with a `"media"` block starts ffmpeg. ffmpeg is allowed to open
local files only, and a file that is really a playlist or a list of other files
is refused.

Both lineups rate out of 10. See [The rating](rating.md).
