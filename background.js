// Service worker: default settings, lookups (covers, timed lyrics) and the keyboard shortcut.
importScripts('match.js', 'timed.js'); // is it the same song? / which timed lyrics are best?

const DEFAULTS = {
  noVideo: false,        // audio-only mode
  preferSong: true,      // on YouTube Music, press the "Song" side of the Song/Video switch
  romanize: true,        // romanize Japanese / Korean / Chinese lyrics
  showOriginal: true,    // popup: show the original line under the romanized one
  ytLyrics: 'under',     // lyrics on the sites: 'under' | 'replace' | 'off'
  syncedLyrics: true,    // YouTube Music Lyrics tab: moving lyrics in time with the song
  blockAdsYt: true,      // YouTube Music ad blocker
  blockAdsSpotify: false // Spotify ad blocker: their rules forbid it and accounts can be suspended, so it's opt-in
};

// ---- Romanizing for content scripts, done in an offscreen page (needs DOM + dictionary files).
let creating = null;
async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  if (!creating) {
    creating = chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['DOM_PARSER'],
      justification: 'Romanize lyrics using a Japanese dictionary'
    }).finally(() => { creating = null; });
  }
  await creating;
}

async function askOffscreen(msg) {
  await ensureOffscreen();
  return chrome.runtime.sendMessage({ ...msg, target: 'offscreen' });
}

// How names are read in Latin letters, to compare 藤井 風 with Fujii Kaze.
async function getReadings(names) {
  const res = await askOffscreen({ type: 'readings', names });
  if (!res?.lists) throw new Error(res?.error || 'no readings');
  return res.lists;
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (!['romanize', 'readings'].includes(msg?.type) || msg.target) return;
  askOffscreen(msg).then(reply).catch((e) => reply({ error: String(e?.message || e) }));
  return true;
});

// ---- Album cover lookup (Apple's public iTunes Search API) for music videos,
// whose YouTube "thumbnail" is just a frame of the video.
const coverMem = new Map();

// "Ayase / YOASOBI" → "YOASOBI": searches work best with one artist.
const mainArtist = (track) => track.artist.split(/\s*[\/,&•×]\s*|\s+x\s+/).map((s) => s.trim()).filter(Boolean).pop() || '';

async function itunes(term, country) {
  const u = `https://itunes.apple.com/search?entity=song&limit=10&country=${country}&term=${encodeURIComponent(term)}`;
  const r = await fetch(u);
  if (!r.ok) throw new Error('iTunes answered ' + r.status); // don't remember "no cover"
  return (await r.json()).results || [];
}

async function findCover(rawTitle, rawArtist) {
  const track = Match.cleanTrack(rawTitle, rawArtist);
  const key = 'cover:' + Match.norm(track.title) + '|' + Match.norm(track.artist);
  if (coverMem.has(key)) return coverMem.get(key);
  const stored = (await chrome.storage.local.get(key))[key];
  if (stored !== undefined) { coverMem.set(key, stored); return stored; }

  const countries = ['US'];
  const names = track.title + track.artist;
  if (/[\u3040-\u30FF]/.test(names)) countries.unshift('JP');
  else if (/[\uAC00-\uD7A3]/.test(names)) countries.unshift('KR');
  else if (/[\u4E00-\u9FFF]/.test(names)) countries.unshift('JP', 'TW');
  countries.push('ID');

  let url = null;
  for (const c of countries) {
    const list = (await itunes(`${track.title} ${mainArtist(track)}`.trim(), c)).filter((r) => r.artworkUrl100);
    const judged = await Match.judgeAll(track, list, (r) => ({ title: r.trackName, artists: [r.artistName] }), getReadings);
    const best = judged.filter((j) => j.verdict === 'yes').sort((x, y) => y.score - x.score)[0];
    if (best) { url = best.item.artworkUrl100.replace(/\/\d+x\d+bb\./, '/1000x1000bb.'); break; }
  }
  coverMem.set(key, url);
  await chrome.storage.local.set({ [key]: url });
  return url;
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type !== 'coverArt') return;
  findCover(msg.title, msg.artist).then((url) => reply({ url })).catch(() => reply({ url: null }));
  return true;
});

// ---- Timed lyrics (LRCLIB) for the synced view in YouTube Music's Lyrics tab.
const TIMED_MAX = 100; // songs kept, so a replay or reload doesn't need LRCLIB

async function keepTimed(key, versions) {
  await chrome.storage.local.set({ [key]: { versions, at: Date.now() } });
  const all = await chrome.storage.local.get(null);
  const keys = Object.keys(all).filter((k) => k.startsWith('timed:')).sort((a, b) => all[a].at - all[b].at);
  if (keys.length > TIMED_MAX) await chrome.storage.local.remove(keys.slice(0, keys.length - TIMED_MAX));
}

async function lrclibSearch(params) {
  const r = await fetch('https://lrclib.net/api/search?' + new URLSearchParams(params), { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error('LRCLIB answered ' + r.status); // busy, not "no lyrics": the page asks again
  return r.json();
}

// Usable versions of the song's timed lyrics, best first. `pinnedId` is the version the
// user fixed or chose for this song earlier: it goes first, so their fix keeps fitting.
async function findTimed({ title, artist, duration, pinnedId }) {
  const track = Match.cleanTrack(title, artist);
  const key = 'timed:' + Match.norm(track.rawTitle) + '|' + Match.norm(track.artist) + '|' + Math.round(duration || 0);
  let versions = (await chrome.storage.local.get(key))[key]?.versions;
  if (!versions) {
    versions = [];
    const who = mainArtist(track);
    const searches = [track.title, ...track.alts].map((t) => ({ track_name: t, artist_name: who }));
    searches.push({ q: `${track.title} ${who}`.trim() });
    for (const s of searches) {
      versions = await Timed.rankTimed(await lrclibSearch(s), track, duration, getReadings);
      if (versions.length) break;
    }
    if (versions.length) await keepTimed(key, versions);
  }
  const bestId = versions[0]?.id;
  if (!pinnedId) return { versions, bestId };
  let pinned = versions.find((v) => v.id === pinnedId);
  if (!pinned) {
    const r = await fetch('https://lrclib.net/api/get/' + encodeURIComponent(pinnedId)).catch(() => null);
    pinned = r?.ok ? Timed.oneVersion(await r.json(), duration) : null;
  }
  return { versions: pinned ? [pinned, ...versions.filter((v) => v !== pinned)] : versions, bestId };
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type !== 'timedLyrics') return;
  findTimed(msg)
    .then(reply)
    .catch((e) => reply({ versions: [], error: String(e?.message || e) }));
  return true;
});

chrome.runtime.onInstalled.addListener(async () => {
  const cur = await chrome.storage.sync.get(null);
  const missing = {};
  for (const [k, v] of Object.entries(DEFAULTS)) if (!(k in cur)) missing[k] = v;
  if (Object.keys(missing).length) await chrome.storage.sync.set(missing);
  await chrome.storage.sync.remove('spotifyAdsOff'); // a test version's name for blockAdsSpotify
  // Before 1.5 wrong songs could be saved here; they're looked up again when needed.
  const old = Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith('cache:') || k.startsWith('art:'));
  if (old.length) await chrome.storage.local.remove(old);
});

chrome.commands.onCommand.addListener(async (cmd) => {
  if (cmd !== 'toggle-video') return;
  const { noVideo } = await chrome.storage.sync.get('noVideo');
  await chrome.storage.sync.set({ noVideo: !noVideo });
});
