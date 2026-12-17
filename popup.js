// Toolbar popup: switches + romanized lyrics of what's playing on YouTube Music / Spotify.
const $ = (id) => document.getElementById(id);
const MUSIC_URLS = ['https://music.youtube.com/*', 'https://open.spotify.com/*'];
const CACHE_MAX = 150;
const TOGGLES = ['noVideo', 'preferSong', 'romanize', 'showOriginal', 'syncedLyrics', 'blockAdsYt', 'blockAdsSpotify'];
const DEFAULTS = { noVideo: false, preferSong: true, romanize: true, showOriginal: true, ytLyrics: 'under', syncedLyrics: true, blockAdsYt: true, blockAdsSpotify: false };

let settings = { ...DEFAULTS };
let track = null;      // {site, title, artist, artwork, playing}
let result = null;     // lyrics result
let manualQuery = '';
let reqId = 0;

const keyOf = (t, q) => 'lyrics:' + (q ? 'q:' + q : t.title + '|' + t.artist).toLowerCase();

async function cacheGet(key) {
  return (await chrome.storage.local.get(key))[key] || null;
}
async function cachePut(key, value) {
  await chrome.storage.local.set({ [key]: { ...value, at: Date.now() } });
  const all = await chrome.storage.local.get(null);
  const keys = Object.keys(all).filter((k) => k.startsWith('lyrics:'));
  if (keys.length > CACHE_MAX) {
    keys.sort((a, b) => all[a].at - all[b].at);
    await chrome.storage.local.remove(keys.slice(0, keys.length - CACHE_MAX));
  }
}

function setStatus(s) { $('status').textContent = s || ''; }

function showTrack() {
  $('title').textContent = track ? track.title : 'Nothing playing';
  $('artist').textContent = track ? `${track.artist}${track.site ? ' · ' + track.site : ''}` : 'Play a song on YouTube Music or Spotify';
  if (track?.artwork) $('art').src = track.artwork; else $('art').removeAttribute('src');
}

async function load({ force = false } = {}) {
  const my = ++reqId;
  $('lyrics').textContent = '';
  $('source').textContent = '';
  result = null;
  if (!track && !manualQuery) return;
  const key = keyOf(track || {}, manualQuery);
  try {
    let res = force ? null : await cacheGet(key);
    if (!res) {
      setStatus('Searching Genius…');
      res = await Lyrics.findLyrics(track?.title, track?.artist, { manualQuery, duration: track?.duration, getReadings });
      if (my !== reqId) return;
      if (res) {
        if (manualQuery && track) {
          // The user corrected this song: keep their choice for next time (↻ undoes it).
          res.chosen = true;
          await cachePut(keyOf(track), res);
        }
        await cachePut(key, res);
      }
    }
    if (my !== reqId) return;
    result = res;
    if (!res) { setStatus('No lyrics found. Try the search box with the song title in its own language.'); return; }
    await render(my);
  } catch (e) {
    if (my === reqId) setStatus('Could not load lyrics: ' + e.message + '. If Genius asks for a check, open genius.com once in a tab, then press ↻.');
  }
}

async function getReadings(names) {
  const res = await chrome.runtime.sendMessage({ type: 'readings', names });
  if (!res?.lists) throw new Error(res?.error || 'no readings');
  return res.lists;
}

async function romanizeLines(text) {
  // Done by the extension's background page, which keeps the Japanese dictionary loaded.
  const res = await chrome.runtime.sendMessage({ type: 'romanize', text });
  if (!res?.lines) throw new Error(res?.error || 'romanizer did not answer');
  return res.lines;
}

async function render(my = reqId) {
  if (!result) return;
  let lines;
  const { lang } = Romanizer.analyze(result.text);
  if (settings.romanize && !result.romanizedBy && lang !== 'latin') {
    setStatus(lang === 'ja' ? 'Romanizing… (the first Japanese song takes a few seconds)' : 'Romanizing…');
    lines = await romanizeLines(result.text);
    if (my !== reqId) return;
  } else {
    lines = result.text.split('\n').map((orig) => ({ orig, roman: null, header: /^\s*\[.*\]\s*$/.test(orig) }));
  }
  setStatus('');
  const frag = document.createDocumentFragment();
  for (const l of lines) {
    const div = document.createElement('div');
    if (!l.orig.trim()) { div.className = 'gap'; }
    else if (l.header) { div.className = 'header'; div.textContent = l.orig.replace(/^\s*\[|\]\s*$/g, ''); }
    else if (l.roman) {
      div.className = 'line';
      const r = document.createElement('div'); r.className = 'roman'; r.textContent = l.roman; div.appendChild(r);
      if (settings.showOriginal) { const o = document.createElement('div'); o.className = 'orig'; o.textContent = l.orig; div.appendChild(o); }
    } else { div.className = 'line plain'; div.textContent = l.orig; }
    frag.appendChild(div);
  }
  $('lyrics').replaceChildren(frag);

  const src = $('source');
  src.textContent = '';
  const a = document.createElement('a');
  a.href = result.url; a.target = '_blank'; a.textContent = result.matched || result.source;
  src.append('Lyrics: ', a, ' (' + result.source + ')');
  if (result.romanizedBy) src.append(' · romanized by Genius');
  else if (settings.romanize && lang !== 'latin') src.append(' · romanized automatically');
  if (result.chosen) src.append(' · your choice, saved for this song (↻ to undo)');
  else if (result.unsure) src.append(" · same title, but I couldn't confirm the artist");
}

function setTrack(t) {
  if (!t) return;
  if (track && t.title === track.title && t.artist === track.artist) { track = t; showTrack(); return; }
  track = t;
  manualQuery = '';
  $('query').value = '';
  showTrack();
  load();
}

// Ask open music tabs what they are playing (the playing one wins).
async function findPlaying() {
  const tabs = await chrome.tabs.query({ url: MUSIC_URLS });
  let first = null;
  for (const tab of tabs) {
    try {
      const t = await chrome.tabs.sendMessage(tab.id, { type: 'getNowPlaying' });
      if (t?.playing) return setTrack(t);
      first = first || t;
    } catch (_) { /* tab opened before the extension was loaded */ }
  }
  if (first) setTrack(first);
  else if (tabs.length) setStatus('Reload the YouTube Music / Spotify tab once so the extension can see it.');
}

// Song changes while the popup is open.
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'nowPlaying') setTrack(msg.track);
});

// ---- Controls
for (const k of TOGGLES) {
  $(k).addEventListener('change', () => chrome.storage.sync.set({ [k]: $(k).checked }));
}
$('ytLyrics').addEventListener('change', () => chrome.storage.sync.set({ ytLyrics: $('ytLyrics').value }));

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync') return;
  for (const [k, { newValue }] of Object.entries(changes)) settings[k] = newValue;
  if ('romanize' in changes || 'showOriginal' in changes) render();
});

$('gear').addEventListener('click', () => {
  $('settings').hidden = !$('settings').hidden;
  $('gear').classList.toggle('on', !$('settings').hidden);
});
$('refresh').addEventListener('click', () => {
  manualQuery = '';
  $('query').value = '';
  load({ force: true });
});
$('searchForm').addEventListener('submit', (e) => {
  e.preventDefault();
  manualQuery = $('query').value.trim();
  load();
});

(async () => {
  settings = { ...DEFAULTS, ...(await chrome.storage.sync.get(null)) };
  for (const k of TOGGLES) $(k).checked = !!settings[k];
  $('ytLyrics').value = settings.ytLyrics || 'under';
  showTrack();
  findPlaying();
})();
