// Finds lyrics: Genius Romanizations first, then the original Genius page, then LRCLIB.
// match.js decides whether a result is really the song that's playing.
(function (global) {
  'use strict';

  const { cleanTrack, judgeAll, norm, CJK } = global.Match;

  async function geniusSearch(q) {
    const r = await fetch('https://genius.com/api/search/song?per_page=10&q=' + encodeURIComponent(q), { credentials: 'include' });
    if (!r.ok) throw new Error('Genius search failed (' + r.status + ')');
    const j = await r.json();
    return (j.response?.sections?.[0]?.hits || []).map((h) => h.result).filter(Boolean);
  }

  const isRomanization = (h) => /romaniz/i.test(h.primary_artist?.name || '') || /\(romanized\)/i.test(h.title || '');
  const isOriginal = (h) => !/^genius\b/i.test(h.primary_artist?.name || '') && !isRomanization(h); // not a translation

  // Title and artists of a Genius hit. Romanized pages are called "Artist - Title (Romanized)".
  function toCand(h) {
    const title = (h.title || '').replace(/\s*\(romanized\)\s*/i, ' ').trim();
    const cut = isRomanization(h) ? title.match(/^(.+?)\s+[-–—]\s+(.+)$/) : null;
    if (cut) return { title: cut[2], artists: [cut[1]] };
    return { title, artists: [h.primary_artist?.name, h.artist_names] };
  }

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

  async function fromGenius(h, extra) {
    const text = await geniusLyrics(h.url);
    return text ? { text, source: 'Genius', url: h.url, romanizedBy: isRomanization(h) ? 'Genius' : null, matched: h.full_title, ...extra } : null;
  }

  async function lrclibSearch(params) {
    const r = await fetch('https://lrclib.net/api/search?' + new URLSearchParams(params));
    if (!r.ok) throw new Error('LRCLIB search failed (' + r.status + ')');
    return (await r.json()).filter((x) => x.plainLyrics);
  }
  const lrclibCand = (x) => ({ title: x.trackName, artists: [x.artistName] });
  const fromLrclib = (x) => ({ text: x.plainLyrics.trim(), source: 'LRCLIB', url: 'https://lrclib.net/', romanizedBy: null, matched: x.artistName + ' - ' + x.trackName });

  const best = (judged, verdict) => judged.filter((j) => j.verdict === verdict).sort((a, b) => b.score - a.score)[0]?.item;

  // Returns {text, source, url, romanizedBy: 'Genius'|null, matched, unsure?} or null.
  // `getReadings(names)` gives the Latin readings of Japanese/Korean/Chinese names.
  async function findLyrics(rawTitle, rawArtist, { manualQuery, duration = 0, getReadings } = {}) {
    if (manualQuery) return findManual(manualQuery);
    const track = cleanTrack(rawTitle, rawArtist);
    const { title, artist } = track;
    const errors = [];
    const maybes = [];

    // 1) Human-made romanization on Genius. 2) Original lyrics on Genius (romanized locally).
    try {
      for (const [word, filter] of [[' romanized', isRomanization], ['', isOriginal]]) {
        for (const q of artist ? [`${title} ${artist}`, title] : [title]) {
          const judged = await judgeAll(track, (await geniusSearch(q + word)).filter(filter), toCand, getReadings);
          const hit = best(judged, 'yes');
          const res = hit && await fromGenius(hit);
          if (res) return res;
          const maybe = best(judged, 'maybe');
          if (maybe) maybes.push(maybe);
        }
      }
    } catch (e) {
      errors.push(e.message);
    }

    // 3) LRCLIB, closest length first.
    try {
      const who = artist.split(/\s*[\/,&•×]\s*|\s+x\s+/).map((s) => s.trim()).filter(Boolean).pop() || '';
      for (const params of [...[title, ...track.alts].map((t) => ({ track_name: t, artist_name: who })), { q: `${title} ${who}`.trim() }]) {
        const judged = await judgeAll(track, await lrclibSearch(params), lrclibCand, getReadings);
        const ok = judged.filter((j) => j.verdict === 'yes');
        const cjk = ok.filter((j) => CJK.test(j.item.plainLyrics));
        const list = cjk.length >= ok.length * 0.25 ? cjk : ok; // original script, unless those are a few translations
        const off = (j) => (duration ? Math.abs((j.item.duration || 0) - duration) : 0);
        list.sort((a, b) => (Math.round(b.score) - Math.round(a.score)) || off(a) - off(b));
        if (list[0]) return fromLrclib(list[0].item);
      }
    } catch (e) {
      errors.push(e.message);
    }

    // 4) Same title by an artist we can't compare (a stage name spelled another way). The
    // lyrics must at least be in an Asian language, or it's likely an English namesake.
    for (const h of maybes) {
      const res = await fromGenius(h, { unsure: true }).catch(() => null);
      if (res && (res.romanizedBy || CJK.test(res.text))) return res;
    }
    if (errors.length) throw new Error(errors.join('; '));
    return null;
  }

  // The user typed a title and maybe an artist: every word has to be in the result.
  async function findManual(query) {
    const want = query.split(/\s+/).map(norm).filter(Boolean);
    const fits = (c) => { const all = norm([c.title, ...c.artists].join(' ')); return want.every((w) => all.includes(w)); };
    const errors = [];
    try {
      for (const [word, filter] of [[' romanized', isRomanization], ['', isOriginal]]) {
        const hit = (await geniusSearch(query + word)).filter(filter).find((h) => fits(toCand(h)));
        const res = hit && await fromGenius(hit);
        if (res) return res;
      }
    } catch (e) {
      errors.push(e.message);
    }
    try {
      const hit = (await lrclibSearch({ q: query })).find((x) => fits(lrclibCand(x)));
      if (hit) return fromLrclib(hit);
    } catch (e) {
      errors.push(e.message);
    }
    if (errors.length) throw new Error(errors.join('; '));
    return null;
  }

  global.Lyrics = { findLyrics };
})(typeof window !== 'undefined' ? window : globalThis);
