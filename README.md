# KanaWave

A Chrome extension for **YouTube Music** and the **Spotify Web Player**. It puts romanized lyrics under
Japanese, Korean and Chinese songs, moves YouTube Music's lyrics in time with the song, and can hide the
video so you only listen.

| Original | What KanaWave adds |
|---|---|
| 君は東京へ行ってしまった | kimi wa toukyou e itteshimatta |
| 사랑해요 | saranghaeyo |
| 我爱你 | wǒ ài nǐ |

## Features

| | YouTube Music | Spotify Web Player |
|---|:---:|:---:|
| Romanized lyrics in the site's own lyrics view | ✅ | ✅ |
| Lyrics that move with the song | ✅ added by KanaWave | built into Spotify |
| Lyrics popup from the toolbar | ✅ | ✅ |
| Audio-only mode | ✅ | ✅ |
| Ad blocker | ✅ on by default | ⚠️ optional, off by default |

### Romanized lyrics
- Japanese becomes romaji, Korean uses Revised Romanization, and Chinese becomes pinyin with tone marks.
- Words are read the way songs use them: 一人 is *hitori*, 側に is *soba ni*, 二十歳 is *hatachi*. If the lyrics
  spell out a reading, like 真実(うそ), that one is used.
- The romanized line sits under the original. You can also show only the romanized line, or turn it off.
- English, Indonesian and other Latin-script lyrics stay as they are.

### Moving lyrics on YouTube Music
- The Lyrics tab scrolls by itself and lights up the current line.
- Click a line to jump to that part of the song.
- If the timing is off, press **Fix timing** and click the line you hear. The lyrics line up and the fix is
  saved for that song.
- **Later** and **Sooner** shift the lyrics by half a second, **Version** tries another upload of the timed
  lyrics, and **Reset** removes your fix. These are saved per song too.
- Songs without timed lyrics keep YouTube Music's normal lyrics, with the romanized lines added.

### Lyrics popup
- Click the extension's icon to see the lyrics of the song that's playing, without leaving the page.
- It looks for a version romanized by people on Genius first. If there isn't one, it romanizes the original
  lyrics from Genius, and uses LRCLIB as a backup.
- A result only counts if the artist matches too, so a song never gets the lyrics of another song with the same
  title. Names are compared by how they're read, so 藤井 風 and Fujii Kaze count as the same artist.
- If it still picks the wrong song, search for the right one in the box at the top. Your choice is saved for
  that song, and ↻ undoes it.

### Audio-only mode
- Hides the video and shows the album cover instead.
- On YouTube Music it lowers the hidden video to 144p to save data. The player won't play without any
  video at all, so a small amount still downloads.
- On Spotify it hides Canvas loops and music-video pictures.
- Turn it on or off in the popup, or press **Alt+Shift+V**.

### Ad blocker
- **YouTube Music:** removes the ads before each song, so it starts right away. On by default.
- **Spotify:** mutes audio ads and skips to their end. **Off by default**, because Spotify's
  [rules](https://www.spotify.com/us/legal/user-guidelines/) forbid blocking ads and they can suspend accounts
  that do it. To use it at your own risk, tick **Spotify: block ads** under ⚙ in the popup, then reload the
  Spotify tab. It's experimental: so far it has only been tested on a mock page, not with real Spotify ads.

## Installation

KanaWave isn't in the Chrome Web Store, so you load it from a folder. You need Chrome 116 or newer. Other
Chromium browsers, such as Edge and Brave, should work too.

1. **Download it.** On this page, click **Code → Download ZIP**, then unzip it. Or use Git:
   ```
   git clone https://github.com/Sxuoi/KanaWave.git
   ```
2. **Put the folder somewhere permanent.** The browser loads the extension from there, so it stops working
   if you move or delete the folder.
3. **Open the extensions page.** Go to `chrome://extensions` and turn on **Developer mode** (top right).
4. **Load it.** Click **Load unpacked** and choose the folder that has `manifest.json` directly inside. After
   unzipping, that can be a `KanaWave-main` folder inside another `KanaWave-main` folder.
5. **Pin it.** Click the puzzle-piece icon in the toolbar, then the pin next to KanaWave.
6. **Reload** any YouTube Music or Spotify tab that was already open, and play a song.

### Updating
1. Download the new ZIP and replace the files in your folder, or run `git pull` inside it.
2. On `chrome://extensions`, press the reload button ↻ on the KanaWave card.
3. Reload your YouTube Music or Spotify tab.

## How to use it

- **Lyrics on the site:** open the **Lyrics** tab on YouTube Music, or the lyrics view (microphone button) on
  Spotify.
- **Lyrics in the popup:** click the KanaWave icon while a song plays.
- **Audio only:** use the switch at the top right of the popup, or press **Alt+Shift+V**.

Press ⚙ in the popup for the settings:

| Setting | What it does | Default |
|---|---|:---:|
| Romanize Japanese, Korean, Chinese | Turns romanized lyrics on or off everywhere | On |
| Show original line under the romaji | Shows both lines in the popup | On |
| YouTube Music: moving lyrics in time with the song | Scrolls and lights up the Lyrics tab | On |
| YouTube Music: switch music videos to "Song" | In audio-only mode, presses YouTube Music's own Song button when it's available | On |
| YouTube Music: block ads | Removes the ads before songs | On |
| Spotify: block ads | Mutes audio ads and skips to their end (Spotify can suspend your account for this) | Off |
| Lyrics on YouTube Music & Spotify | Romaji under original, Romaji only, or Leave as is | Romaji under original |

## Troubleshooting

- **Nothing shows up:** reload the YouTube Music or Spotify tab. Tabs that were open before you installed or
  updated KanaWave need one reload.
- **"Genius search failed (403)":** open [genius.com](https://genius.com) once in a normal tab, then press ↻ in
  the popup.
- **The moving lyrics are early or late:** press **Fix timing** and click the line you hear. If they start right
  and drift later in the song, try another **Version**.
- **No lyrics for a song you know has them:** KanaWave shows nothing when it can't confirm the song. Search for it
  in the popup with the title and the artist.
- **YouTube Music won't play, or complains about ad blockers:** turn off **YouTube Music: block ads** under ⚙ and
  reload the tab.
- **An ad still plays on Spotify:** the Spotify ad blocker is off unless you turn it on. If it's on, reload the
  Spotify tab.
- **The first Japanese song is slow:** the Japanese dictionary takes about 2 seconds to load the first time.
- **A romanized word looks wrong:** many kanji have several readings, and singers sometimes use their own (運命 sung
  as *sadame*), so some words will still be wrong. Please [open an issue](https://github.com/Sxuoi/KanaWave/issues)
  with the word and the song.
- **It stopped working on a site:** YouTube Music or Spotify may have changed their page. Please
  [open an issue](https://github.com/Sxuoi/KanaWave/issues) with the song and what you see.

This is an early version, so bug reports are welcome.

## Privacy

KanaWave has no account, ads or tracking. To find lyrics and covers, it sends the song's title and artist to
[Genius](https://genius.com), [LRCLIB](https://lrclib.net) and Apple's iTunes Search. Automatic romanization
happens on your computer, and your timing fixes are stored in your browser.

## Project files

| Path | Purpose |
|---|---|
| `content/` | Scripts for the YouTube Music and Spotify pages |
| `popup.*` | The toolbar popup |
| `background.js` | Timed lyrics, album covers, default settings and the shortcut |
| `timed.js` | Picks the best timed lyrics when a song has several uploads |
| `lyrics.js` | Lyrics search on Genius and LRCLIB |
| `match.js` | Decides whether a search result is really the song that's playing |
| `romanize.js`, `offscreen.*` | Romanization, and the hidden page that keeps the dictionary loaded |
| `readings.js` | Corrects Japanese words, numbers and rare kanji that the dictionary misreads |
| `lib/` | Bundled libraries and the Japanese dictionary, with their licenses |

## Credits

- [kuromoji.js](https://github.com/takuyaa/kuromoji.js) (Apache-2.0) with the IPADIC dictionary: splits and
  reads Japanese text
- [WanaKana](https://github.com/WaniKani/WanaKana) (MIT): kana to romaji
- [pinyin-pro](https://github.com/zh-lx/pinyin-pro) (MIT): Chinese to pinyin
- [Unihan database](https://www.unicode.org/charts/unihan.html) (Unicode License): readings of rare kanji
- Lyrics from Genius and LRCLIB, album covers from Apple's iTunes Search

KanaWave isn't affiliated with YouTube, Spotify, Genius, LRCLIB or Apple.
