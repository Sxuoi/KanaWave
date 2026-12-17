// Decides whether a search result really is the song that's playing. Used for Genius,
// LRCLIB and album covers. Many songs share a title, so the artist has to match too.
// Names in different scripts are compared by how they're read: 藤井 風 = Fujii Kaze.
// No Chrome APIs here, so it also runs in Node. Readings come from romanize.js.
(function (global) {
  'use strict';

  const CJK = /[぀-ヿ㐀-䶿一-鿿가-힣]/;
  const NOISE = /\b(official|music|video|mv|m\/v|audio|lyrics?|visuali[sz]er|performance|dance practice|live|hd|4k|color coded|full ver\.?|topic)\b|公式/i;
  const FEAT = /\b(feat|ft|prod|with)\b\.?/i;
  // Another recording of the song, or just a note about this one.
  const VARIANT = /\b(remix|live|sped ?up|speed ?up|slowed|nightcore|acoustic|instrumental|karaoke|off vocal|cover|piano|demo|english ver\w*)\b|ライブ|リミックス|カラオケ/i;
  const SUFFIX = /^(from|live|remix|tv|movie|theme|opening|ending|ost|acoustic|instrumental|edit|remaster|radio|single|album|bonus)\b|\b(ver\.?|version|mix|size|edit|remaster(ed)?|take)$/i;
  const CHANNEL = /\b(official|channel|vevo|topic|youtube|staff)\b|公式|チャンネル/gi;
  const BRACKETS = /[(\[（【]([^)\]）】]*)[)\]）】]/g;

  const nfkc = (s) => (s || '').normalize('NFKC');
  const norm = (s) => nfkc(s).toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
  const unique = (a) => [...new Set(a)];

  // Spellings of the same reading: Yūri / Yuuri, Ōmori / Oomori / Omori, Leo / Reo.
  const loose = (s) => norm(s).normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/ou|oo|oh(?![aeiou])/g, 'o').replace(/uu/g, 'u').replace(/aa/g, 'a').replace(/ii/g, 'i').replace(/l/g, 'r');
  const words = (s) => nfkc(s).toLowerCase().split(/[\s\p{P}\p{S}]+/u).filter(Boolean);
  const sorted = (s, f) => words(s).map(f).sort().join(' ');

  // One name can hold several: "米津玄師 (Kenshi Yonezu)", "Kenshi Yonezu 米津玄師".
  function forms(name) {
    const s = nfkc(name).trim();
    const out = [s];
    const inside = [...s.matchAll(BRACKETS)].map((m) => m[1]).filter((x) => !NOISE.test(x) && !FEAT.test(x) && !VARIANT.test(x) && !SUFFIX.test(x));
    for (const p of [s.replace(BRACKETS, ' '), ...inside]) {
      out.push(p);
      const tok = p.split(/\s+/).filter((t) => norm(t));
      const cjk = tok.filter((t) => CJK.test(t)), latin = tok.filter((t) => !CJK.test(t));
      if (cjk.length && latin.length) out.push(cjk.join(' '), latin.join(' '));
    }
    return unique(out.map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => norm(x)));
  }

  const splitArtists = (s) => nfkc(s).split(/\s*[\/,&•×]\s*|\s+x\s+|\s+(?:feat|ft)\.?\s+/i).map((x) => x.trim()).filter((x) => norm(x));
  const artistForms = (names) => unique(names.filter(Boolean).flatMap((n) => [n, ...splitArtists(n)])
    .flatMap((n) => [n, n.replace(CHANNEL, ' ')]).flatMap(forms));

  // A YouTube-style title and channel → {title, alts, artist, rawTitle}.
  function cleanTrack(rawTitle, rawArtist) {
    let title = nfkc(rawTitle);
    let artist = nfkc(rawArtist).replace(/\s*-\s*Topic$/i, '').split(/\s*•\s*/)[0].trim();
    const alts = [];
    const isArtist = (s) => { const a = artistForms([artist]).map(norm); return artistForms([s]).some((f) => a.includes(norm(f))); };
    title = title.replace(BRACKETS, (m) => (NOISE.test(m) || FEAT.test(m) ? ' ' : m));
    const jp = title.match(/^(.*?)[「『](.+?)[」』]/); // Artist「Title」
    if (jp) { artist = artist || jp[1].trim(); title = jp[2]; }
    title = title.replace(/\s+(feat\.?|ft\.?|prod\.?)\s.*$/i, '');
    // "Title / Artist" and "Artist | Title"
    const slash = title.split(/\s+[\/|｜]\s+/).filter((s) => norm(s));
    if (slash.length > 1) title = slash.find((s) => !isArtist(s)) || slash[0];
    const dash = title.split(/\s+[-–—]\s+/).filter((s) => norm(s));
    if (dash.length > 1) {
      const last = dash[dash.length - 1];
      if (!artist || isArtist(dash[0])) { // "Artist - Title"
        artist = artist || dash[0].trim();
        title = dash.slice(1).join(' - ');
      } else if (SUFFIX.test(last.trim())) { // "Title - From THE FIRST TAKE"
        title = dash.slice(0, -1).join(' - ');
      } else if (dash.length === 2 && CJK.test(dash[0]) !== CJK.test(dash[1])) { // "アイドル - Idol"
        title = dash[0];
        alts.push(dash[1].trim());
      }
    }
    title = title.replace(/\b(MV|M\/V|Official.*)$/i, '').replace(/\s+/g, ' ').trim();
    return { title, alts, artist, rawTitle: nfkc(rawTitle) };
  }

  // Latin spellings of a form: itself, or its readings when it isn't Latin.
  const latinOf = (f, readings) => (CJK.test(f) ? readings?.get(f) || [] : [f]);

  function sameReading(a, b, readings) {
    return latinOf(a, readings).some((x) => latinOf(b, readings).some((y) =>
      loose(x) === loose(y) || (words(x).length > 1 && sorted(x, loose) === sorted(y, loose))));
  }

  // 0..1: how alike two readings look (shared letter pairs). Catches Official髭男dism / HIGE DANdism.
  function alike(a, b, readings) {
    const pairs = (s) => { const t = loose(s), o = []; for (let i = 0; i < t.length - 1; i++) o.push(t.slice(i, i + 2)); return o; };
    let best = 0;
    for (const x of latinOf(a, readings)) for (const y of latinOf(b, readings)) {
      const p = pairs(x), q = pairs(y);
      if (p.length < 3 || q.length < 3) continue;
      const left = [...q];
      const hits = p.filter((k) => { const i = left.indexOf(k); if (i < 0) return false; left.splice(i, 1); return true; }).length;
      best = Math.max(best, (2 * hits) / (p.length + q.length));
    }
    return best;
  }

  const trackTitles = (track) => unique([track.title, ...(track.alts || [])].flatMap(forms));

  // 1 same title, 0.95 same reading, 0.7 similar reading, 0.6 one contains the other, 0 different
  function titleScore(track, title, readings) {
    const A = trackTitles(track), B = forms(title);
    if (A.some((x) => B.some((y) => norm(x) === norm(y)))) return 1;
    if (A.some((x) => B.some((y) => CJK.test(x) !== CJK.test(y) && sameReading(x, y, readings)))) return 0.95;
    // Stylised spellings: 死ぬのがいいわ / Shinunoga E-Wa
    if (A.some((x) => B.some((y) => CJK.test(x) !== CJK.test(y) && alike(x, y, readings) >= 0.65))) return 0.7;
    return A.some((x) => B.some((y) => {
      const [s, l] = [norm(x), norm(y)].sort((p, q) => p.length - q.length);
      return s.length >= (CJK.test(s) ? 2 : 4) && l.includes(s) && s.length / l.length >= 0.5;
    })) ? 0.6 : 0;
  }

  // 1 same artist, 0.5 unknown artist (manual search), 0 different
  function artistScore(track, names, readings) {
    if (track.anyArtist) return 0.5;
    const A = artistForms([track.artist]), B = artistForms(names);
    const tidy = (s) => sorted(s, (w) => w);
    if (A.some((x) => B.some((y) => norm(x) === norm(y) || (words(x).length > 1 && tidy(x) === tidy(y))))) return 1;
    // The uploader's channel is often not the artist, but the title names them.
    const raw = ` ${words(track.rawTitle).join(' ')} `;
    if (B.some((y) => (CJK.test(y) ? norm(y).length > 1 && norm(track.rawTitle).includes(norm(y)) : norm(y).length > 2 && raw.includes(` ${words(y).join(' ')} `))
      && !trackTitles(track).some((t) => norm(t) === norm(y)))) return 0.9;
    const cross = (x, y) => CJK.test(x) !== CJK.test(y);
    if (A.some((x) => B.some((y) => cross(x, y) && (sameReading(x, y, readings) || alike(x, y, readings) >= 0.6)))) return 0.8;
    return 0;
  }

  // One name is only in Latin letters and the other isn't, so they can't be ruled out by spelling.
  function cantCompare(track, names) {
    const A = artistForms([track.artist]), B = artistForms(names);
    return A.length > 0 && B.length > 0 && !A.some((x) => B.some((y) => CJK.test(x) === CJK.test(y)));
  }

  // 'yes' = same song, 'maybe' = same title by an artist we can't compare, 'no' = another song
  function judge(track, cand, readings) {
    const t = titleScore(track, cand.title, readings), a = artistScore(track, cand.artists, readings);
    const variant = VARIANT.test(cand.title || '') !== VARIANT.test(track.rawTitle || '');
    const score = t * 2 + a - (variant ? 1 : 0);
    if (a > 0 && t > 0) return { verdict: 'yes', score, t, a };
    if (a === 0 && t >= 0.95 && cantCompare(track, cand.artists)) return { verdict: 'maybe', score, t, a };
    return { verdict: 'no', score, t, a };
  }

  // Names whose readings could turn a "no" or "maybe" into a "yes".
  function namesToRead(track, cands) {
    const mine = [...trackTitles(track), ...artistForms([track.artist])];
    const theirs = cands.flatMap((c) => [...forms(c.title), ...artistForms(c.artists)]);
    if (!mine.some((m) => CJK.test(m)) && !theirs.some((m) => CJK.test(m))) return [];
    return unique([...mine, ...theirs].filter((f) => CJK.test(f))).slice(0, 120);
  }

  // Judges every candidate; asks for readings only when spelling alone finds nothing.
  // `getReadings(names)` resolves to a list of readings per name.
  async function judgeAll(track, items, toCand, getReadings) {
    const cands = items.map(toCand);
    let out = cands.map((c) => judge(track, c));
    if (cands.length && getReadings && !out.some((j) => j.verdict === 'yes')) {
      const names = namesToRead(track, cands);
      if (names.length) {
        const lists = await getReadings(names).catch(() => null);
        if (lists) {
          const readings = new Map(names.map((n, i) => [n, lists[i] || []]));
          out = cands.map((c) => judge(track, c, readings));
        }
      }
    }
    return out.map((j, i) => ({ ...j, item: items[i] }));
  }

  global.Match = { CJK, VARIANT, norm, cleanTrack, judge, judgeAll, forms };
})(typeof self !== 'undefined' ? self : globalThis);
