// Service worker: default settings and the keyboard shortcut.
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
const CJK_RE = /[぀-ヿ㐀-䶿一-鿿가-힣]/;
const syncedMem = new Map();

function cleanMeta(rawTitle, rawArtist) {
  let title = (rawTitle || '').normalize('NFKC');
  let artist = (rawArtist || '').normalize('NFKC').replace(/\s*-\s*Topic$/i, '');
  const jp = title.match(/^(.*?)[「『](.+?)[」』]/);
  if (jp) { artist = artist || jp[1]; title = jp[2]; }
  title = title.replace(NOISE, ' ').split(/\s+[-–—]\s+/).pop().replace(/\s+/g, ' ').trim();
  const mainArtist = artist.split(/\s*[\/,&•]\s*|\s+x\s+/).map((s) => s.trim()).filter(Boolean).pop() || '';
  return { title, artist, mainArtist };
}

// "[01:02.34] text" → [{t: 62.34, text}]; a line may carry several time tags.
function parseLrc(lrc) {
  const out = [];
  for (const raw of lrc.split('\n')) {
    const tags = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!tags.length) continue;
    const text = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of tags) out.push({ t: Number(m[1]) * 60 + Number(m[2]), text });
  }
  return out.sort((a, b) => a.t - b.t);
}

async function lrclibSearch(params) {
  const r = await fetch('https://lrclib.net/api/search?' + new URLSearchParams(params));
  return r.ok ? r.json() : [];
}

async function findSynced(rawTitle, rawArtist, duration) {
  const { title, artist, mainArtist } = cleanMeta(rawTitle, rawArtist);
  const key = norm(title) + '|' + norm(artist) + '|' + Math.round(duration || 0);
  if (syncedMem.has(key)) return syncedMem.get(key);

  let list = await lrclibSearch({ track_name: title, artist_name: mainArtist });
  if (!list.some((r) => r.syncedLyrics)) list = await lrclibSearch({ q: `${title} ${mainArtist}`.trim() });
  const parts = artist.split(/\s*[\/,&•]\s*|\s+x\s+/).map(norm).filter(Boolean);
  let cands = list.filter((r) => r.syncedLyrics && !r.instrumental)
    .filter((r) => !parts.length || parts.some((p) => norm(r.artistName).includes(p) || p.includes(norm(r.artistName))));
  // Same length as what's playing (within 8 s), or the timings won't line up.
  if (duration) cands = cands.filter((r) => Math.abs((r.duration || 0) - duration) <= 8);
  // Prefer original-script lyrics (romaji is added by us) and the closest length.
  cands.sort((a, b) =>
    (CJK_RE.test(b.syncedLyrics) - CJK_RE.test(a.syncedLyrics)) ||
    (Math.abs((a.duration || 0) - duration) - Math.abs((b.duration || 0) - duration)));
  const best = cands[0];
  const result = best ? { lines: parseLrc(best.syncedLyrics), duration: best.duration, name: `${best.artistName} - ${best.trackName}` } : null;
  syncedMem.set(key, result);
  if (syncedMem.size > 100) syncedMem.delete(syncedMem.keys().next().value);
  return result;
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type !== 'syncedLyrics') return;
  findSynced(msg.title, msg.artist, msg.duration)
    .then((res) => reply({ result: res }))
    .catch((e) => reply({ result: null, error: String(e?.message || e) }));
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
