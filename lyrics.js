// Finds lyrics: Genius Romanizations first, then the original Genius page, then LRCLIB.
(function (global) {
  'use strict';

  const NOISE = /\b(official|music|video|mv|m\/v|audio|lyrics?|lyric video|visuali[sz]er|performance|dance practice|live|hd|4k|color coded|full ver\.?|topic)\b/i;

  function norm(s) {
    return (s || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
  }

  // Turns a YouTube-style title into {title, artist?}.
  function cleanTrack(rawTitle, rawArtist) {
    let title = (rawTitle || '').normalize('NFKC');
    let artist = (rawArtist || '').normalize('NFKC').replace(/\s*-\s*Topic$/i, '').split(/\s*•\s*/)[0].trim();
    // Japanese style: Artist「Title」
    const jp = title.match(/^(.*?)[「『](.+?)[」』]/);
    if (jp) { if (jp[1].trim()) artist = artist || jp[1].trim(); title = jp[2]; }
    // Remove bracketed noise: (Official Video), [MV], 【MV】
    title = title.replace(/[(\[【（][^)\]】）]*[)\]】）]/g, (m) => (NOISE.test(m) || /feat|ft\.|prod/i.test(m) ? ' ' : m));
    title = title.replace(/\s+(feat\.?|ft\.?|prod\.?)\s.*$/i, '');
    // "Artist - Title" when the artist is in the title
    const dash = title.split(/\s+[-–—]\s+/);
    if (dash.length >= 2) {
      if (!artist || norm(dash[0]).includes(norm(artist)) || norm(artist).includes(norm(dash[0]))) {
        artist = artist || dash[0].trim();
        title = dash.slice(1).join(' - ');
      }
    }
    title = title.replace(/\b(MV|M\/V|Official.*)$/i, '').replace(/\s+/g, ' ').trim();
    return { title, artist };
  }

  function match(a, b) {
    const x = norm(a), y = norm(b);
    if (!x || !y) return 0;
    if (x === y) return 1;
    if (x.includes(y) || y.includes(x)) return 0.7;
    return 0;
  }

  async function geniusSearch(q) {
    const r = await fetch('https://genius.com/api/search/song?per_page=10&q=' + encodeURIComponent(q), { credentials: 'include' });
    if (!r.ok) throw new Error('Genius search failed (' + r.status + ')');
    const j = await r.json();
    return (j.response?.sections?.[0]?.hits || []).map((h) => h.result).filter(Boolean);
  }

  // "Ayase / YOASOBI", "A, B & C" → ['Ayase', 'YOASOBI', ...]
  const artistParts = (artist) => (artist || '').split(/\s*[\/,&]\s*|\s+x\s+|\s+feat\.?\s+/i).map((s) => s.trim()).filter(Boolean);

  function scoreHit(hit, title, artist) {
    const names = [hit.title, hit.title_with_featured, hit.full_title];
    const t = Math.max(...names.map((n) => match(n, title)));
    const parts = artistParts(artist);
    const a = parts.length
      ? Math.max(...parts.map((p) => Math.max(match(hit.primary_artist?.name, p), match(hit.artist_names, p), match(hit.full_title, p) * 0.8)))
      : 0.5;
    return { t, a, s: t * 2 + a };
  }

  function pick(hits, title, artist, loose, filter) {
    return hits
      .filter(filter)
      .map((h) => ({ h, ...scoreHit(h, title, artist) }))
      .filter((x) => x.t > 0 && (x.a > 0 || x.t === 1 || loose))
      .sort((p, q) => q.s - p.s)[0];
  }
  const isRomanization = (h) => /romaniz/i.test(h.primary_artist?.name || '') || /\(romanized\)/i.test(h.title || '');
  const isOriginal = (h) => !/^genius\b/i.test(h.primary_artist?.name || '') || /romaniz/i.test(h.primary_artist?.name || '');

  async function geniusLyrics(url) {
    const r = await fetch(url, { credentials: 'include' });
    if (!r.ok) throw new Error('Genius page failed (' + r.status + ')');
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
    const boxes = [...doc.querySelectorAll('[data-lyrics-container="true"]')];
    if (!boxes.length) return null;
    const text = boxes.map((box) => {
      box.querySelectorAll('[data-exclude-from-selection]').forEach((e) => e.remove());
      box.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
      return box.textContent;
    }).join('\n');
    return text.replace(/\n{3,}/g, '\n\n').trim();
  }

  async function lrclib(title, artist) {
    const u = 'https://lrclib.net/api/search?track_name=' + encodeURIComponent(title) + (artist ? '&artist_name=' + encodeURIComponent(artist) : '');
    const r = await fetch(u);
    if (!r.ok) return null;
    const list = await r.json();
    const best = list.find((x) => x.plainLyrics && match(x.trackName, title) > 0) || list.find((x) => x.plainLyrics);
    return best ? { text: best.plainLyrics.trim(), source: 'LRCLIB', url: 'https://lrclib.net/', romanizedBy: null, matched: best.artistName + ' - ' + best.trackName } : null;
  }

  // Returns {text, source, url, romanizedBy: 'Genius'|null, matched} or null.
  async function findLyrics(rawTitle, rawArtist, { manualQuery } = {}) {
    const { title, artist } = manualQuery ? { title: manualQuery, artist: '' } : cleanTrack(rawTitle, rawArtist);
    const errors = [];
    try {
      // 1) Human-made romanization on Genius.
      const loose = !!manualQuery;
      let romHit = pick(await geniusSearch(`${title} ${artist} romanized`), title, artist, loose, isRomanization);
      if (!romHit && artist) romHit = pick(await geniusSearch(`${title} romanized`), title, artist, loose, isRomanization);
      if (romHit) {
        const text = await geniusLyrics(romHit.h.url);
        if (text) return { text, source: 'Genius', url: romHit.h.url, romanizedBy: 'Genius', matched: romHit.h.full_title };
      }
      // 2) Original lyrics on Genius (romanized locally).
      const best = pick(await geniusSearch(artist ? `${title} ${artist}` : title), title, artist, loose, isOriginal) ||
        (artist ? pick(await geniusSearch(title), title, artist, loose, isOriginal) : null);
      if (best) {
        const text = await geniusLyrics(best.h.url);
        const isRom = /romaniz/i.test(best.h.primary_artist?.name || '');
        if (text) return { text, source: 'Genius', url: best.h.url, romanizedBy: isRom ? 'Genius' : null, matched: best.h.full_title };
      }
    } catch (e) {
      errors.push(e.message);
    }
    // 3) Fallback.
    try {
      const l = await lrclib(title, artist);
      if (l) return l;
    } catch (e) {
      errors.push(e.message);
    }
    if (errors.length) throw new Error(errors.join('; '));
    return null;
  }

  global.Lyrics = { findLyrics, cleanTrack };
})(typeof window !== 'undefined' ? window : globalThis);
