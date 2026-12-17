# KanaWave — Romaji Lyrics & Audio Mode (Chrome extension)

For YouTube Music (music.youtube.com) and the Spotify Web Player (open.spotify.com).

## What it does
- **Audio only**: hides the video and shows the cover art instead. On YouTube Music it also presses the
  "Song" side of the Song/Video switch when a song has one; when it doesn't, it drops the video to the
  lowest quality (144p, about 60 kbps of video) so it uses very little data. On Spotify it hides Canvas
  loops and music-video pictures. Shortcut: **Alt+Shift+V**.
- **The sites' own lyrics**: in YouTube Music's Lyrics tab and in Spotify's lyrics view, Japanese / Korean /
  Chinese lines get their romaji right under them (or, under ⚙ in the popup, choose "Romaji only" or
  "Leave as is"). On Spotify the romaji scrolls and lights up with the line.
- **Moving lyrics on YouTube Music**: the Lyrics tab scrolls and lights up the current line in time with the
  song, like Spotify (timings from LRCLIB, matched to the song's length). Click a line to jump there;
  −0.5s / +0.5s nudge the timing if it's off. Songs with no timed lyrics keep YouTube's normal lyrics.
  Turn it off under ⚙ in the popup.
- **Romanized lyrics in a small popup**: click the extension's icon (top right) and a little window drops
  down with the lyrics of what's playing. The audio-only switch is at its top; the ⚙ button holds the
  other settings. Lyrics come from:
  1. Genius Romanizations (the romanized versions people write on Genius), if there is one
  2. otherwise the original lyrics from Genius, romanized automatically:
     Japanese → romaji (kuromoji + wanakana), Korean → Revised Romanization, Chinese → pinyin with tone marks
  3. otherwise LRCLIB
  English, Indonesian and other Latin-script lyrics are shown as they are.

## Install
1. Open `chrome://extensions`, turn on **Developer mode** (top right).
2. Click **Load unpacked** and choose this folder (the one with `manifest.json`).
3. Reload any YouTube Music / Spotify tab that was already open.
4. Pin it (puzzle-piece icon → pin) and click it while a song plays.

If lyrics say "Genius search failed (403)", open genius.com once in a normal tab, then press ↻ in the popup.

## Files
- `content/` – page scripts (audio-only mode, now-playing detection, YouTube Music Lyrics tab)
- `popup.*` – the drop-down window; `lyrics.js` – Genius/LRCLIB search; `romanize.js` – romanization
- `offscreen.*` – hidden page that keeps the Japanese dictionary loaded (used by the popup and the Lyrics tab)
- `lib/` – kuromoji (Apache-2.0) with its dictionary, wanakana (MIT), pinyin-pro (MIT)
