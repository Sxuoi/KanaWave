// Service worker: default settings, lookups (covers, timed lyrics) and the keyboard shortcut.
importScripts('timed.js'); // Timed.rankTimed: picks the best timed lyrics

const DEFAULTS = {
  noVideo: false,        // audio-only mode
  preferSong: true,      // on YouTube Music, press the "Song" side of the Song/Video switch
  romanize: true,        // romanize Japanese / Korean / Chinese lyrics
  showOriginal: true,    // side panel: show the original line under the romanized one
  ytLyrics: 'under',     // lyrics on the sites: 'under' | 'replace' | 'off'
  syncedLyrics: true     // YouTube Music Lyrics tab: moving lyrics in time with the song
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

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type !== 'romanize' || msg.target) return;
  (async () => {
    try {
      await ensureOffscreen();
      reply(await chrome.runtime.sendMessage({ target: 'offscreen', type: 'romanize', text: msg.text }));
    } catch (e) {
      reply({ error: String(e?.message || e) });
    }
  })();
  return true;
});

// ---- Album cover lookup (Apple's public iTunes Search API) for music videos,
// whose YouTube "thumbnail" is just a frame of the video.
const NOISE = /[(\[【（][^)\]】）]*[)\]】）]|official.*$|\bm\/?v\b.*$/gi;
const norm = (s) => (s || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
const coverMem = new Map();

async function itunes(term, country) {
  const u = `https://itunes.apple.com/search?entity=song&limit=10&country=${country}&term=${encodeURIComponent(term)}`;
  const r = await fetch(u);
  if (!r.ok) return [];
  return (await r.json()).results || [];
}

async function findCover(rawTitle, rawArtist) {
  let title = (rawTitle || '').normalize('NFKC');
  let artist = (rawArtist || '').normalize('NFKC').replace(/\s*-\s*Topic$/i, '');
  const jp = title.match(/^(.*?)[「『](.+?)[」』]/);
  if (jp) { artist = artist || jp[1]; title = jp[2]; }
  title = title.replace(NOISE, ' ').split(/\s+[-–—]\s+/).pop().trim();
  const parts = artist.split(/\s*[\/,&•]\s*|\s+x\s+/).map(norm).filter(Boolean);
  const key = norm(title) + '|' + norm(artist);
  if (coverMem.has(key)) return coverMem.get(key);
  const stored = (await chrome.storage.local.get('art:' + key))['art:' + key];
  if (stored !== undefined) { coverMem.set(key, stored); return stored; }

  const countries = ['US'];
  if (/[぀-ヿ]/.test(title + artist)) countries.unshift('JP');
  else if (/[가-힣]/.test(title + artist)) countries.unshift('KR');
  else if (/[一-鿿]/.test(title + artist)) countries.push('TW');
  countries.push('ID');

  let url = null;
  outer: for (const c of countries) {
    const list = await itunes(`${title} ${parts.length ? artist.split(/\s*[\/,&]\s*/).pop() : ''}`.trim(), c);
    const artistOk = (r) => !parts.length || parts.some((p) => norm(r.artistName).includes(p) || p.includes(norm(r.artistName)));
    const titleOk = (r) => { const a = norm(r.trackName), b = norm(title); return a && b && (a.includes(b) || b.includes(a)); };
    const hit = list.find((r) => artistOk(r) && titleOk(r)) || list.find(artistOk);
    if (hit?.artworkUrl100) { url = hit.artworkUrl100.replace(/\/\d+x\d+bb\./, '/1000x1000bb.'); break outer; }
  }
  coverMem.set(key, url);
  await chrome.storage.local.set({ ['art:' + key]: url });
  return url;
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type !== 'coverArt') return;
  findCover(msg.title, msg.artist).then((url) => reply({ url })).catch(() => reply({ url: null }));
  return true;
});

// ---- Timed lyrics (LRCLIB) for the synced view in YouTube Music's Lyrics tab.
const timedMem = new Map();

function cleanMeta(rawTitle, rawArtist) {
  let title = (rawTitle || '').normalize('NFKC');
  let artist = (rawArtist || '').normalize('NFKC').replace(/\s*-\s*Topic$/i, '');
  const jp = title.match(/^(.*?)[「『](.+?)[」』]/);
  if (jp) { artist = artist || jp[1]; title = jp[2]; }
  title = title.replace(NOISE, ' ').split(/\s+[-–—]\s+/).pop().replace(/\s+/g, ' ').trim();
  const mainArtist = artist.split(/\s*[\/,&•]\s*|\s+x\s+/).map((s) => s.trim()).filter(Boolean).pop() || '';
  return { title, artist, mainArtist };
}

async function lrclibSearch(params) {
  const r = await fetch('https://lrclib.net/api/search?' + new URLSearchParams(params));
  if (!r.ok) throw new Error('LRCLIB answered ' + r.status); // busy, not "no lyrics": the page asks again
  return r.json();
}

// Usable versions of the song's timed lyrics, best first. `pinnedId` is the version the
// user fixed or chose for this song earlier: it goes first, so their fix keeps fitting.
async function findTimed({ title: rawTitle, artist: rawArtist, duration, pinnedId }) {
  const { title, artist, mainArtist } = cleanMeta(rawTitle, rawArtist);
  const key = norm(rawTitle) + '|' + norm(artist) + '|' + Math.round(duration || 0);
  let versions = timedMem.get(key);
  if (!versions) {
    const about = { title, rawTitle, artist, duration };
    versions = Timed.rankTimed(await lrclibSearch({ track_name: title, artist_name: mainArtist }), about);
    if (!versions.length) versions = Timed.rankTimed(await lrclibSearch({ q: `${title} ${mainArtist}`.trim() }), about);
    timedMem.set(key, versions);
    if (timedMem.size > 100) timedMem.delete(timedMem.keys().next().value);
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
});

chrome.commands.onCommand.addListener(async (cmd) => {
  if (cmd !== 'toggle-video') return;
  const { noVideo } = await chrome.storage.sync.get('noVideo');
  await chrome.storage.sync.set({ noVideo: !noVideo });
});
