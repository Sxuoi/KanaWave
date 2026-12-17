// Picks the best timed lyrics out of LRCLIB search results. Needs match.js. No Chrome APIs
// here, so it also runs in Node. LRCLIB is filled by its users: one song often has many uploads,
// and some are seconds off or carry the wrong length. So: drop the impossible ones,
// keep the ones by the same artist and as long as what's playing, then go with the timing most uploads agree on.
(function (global) {
  'use strict';

  const { judgeAll, VARIANT, CJK } = global.Match; // match.js
  const SAME_LENGTH = 2; // seconds: same recording
  const NEAR_LENGTH = 8; // seconds: maybe another cut, timings may be shifted

  // "[01:02.34] text" → [{t: 62.34, text}]; a line may carry several time tags.
  function parseLrc(lrc) {
    const out = [];
    for (const raw of lrc.split('\n')) {
      const tags = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
      if (!tags.length) continue;
      const text = raw.replace(/\[[^\]]*\]/g, '').replace(/<\d+:\d+(?:\.\d+)?>/g, '').trim();
      for (const m of tags) out.push({ t: Number(m[1]) * 60 + Number(m[2]), text });
    }
    return out.sort((a, b) => a.t - b.t);
  }

  const median = (a) => {
    const s = [...a].sort((x, y) => x - y);
    return s.length ? s[Math.floor(s.length / 2)] : 0;
  };

  // How far apart two timings are: the typical distance from a line in `a` to the closest in `b`.
  function timingGap(a, b) {
    let j = 0;
    return median(a.map((t) => {
      while (j + 1 < b.length && Math.abs(b[j + 1] - t) <= Math.abs(b[j] - t)) j++;
      return Math.abs(b[j] - t);
    }));
  }

  // 2 = Japanese/Korean, 1 = Chinese characters only, 0 = Latin and others
  const scriptRank = (s) => (/[぀-ヿ가-힣]/.test(s) ? 2 : /[㐀-䶿一-鿿]/.test(s) ? 1 : 0);

  const preferIfAny = (list, test) => {
    const kept = list.filter(test);
    return kept.length ? kept : list;
  };

  // Best first: original script (romaji is added by us), then the timing the others agree on.
  function rankTier(tier, names) {
    // A few non-Latin uploads of a Latin-script song are usually translations.
    const cjk = tier.filter((e) => e.script > 0).length;
    const wantsCjk = scriptRank(names) > 0 || cjk >= tier.length * 0.25;
    const rank = new Map(tier.map((e) => {
      const gaps = tier.filter((o) => o !== e).map((o) => Math.min(2, timingGap(e.times, o.times)));
      const disagree = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0;
      return [e, disagree + e.off * 0.05];
    }));
    return [...tier].sort((a, b) => (wantsCjk ? b.script - a.script : a.script - b.script) || rank.get(a) - rank.get(b));
  }

  // Returns the usable versions, best first: [{id, name, duration, lines, approx}].
  // Versions with practically the same timing are listed once.
  // `track` comes from Match.cleanTrack.
  async function rankTimed(results, track, duration = 0, getReadings) {
    const { rawTitle, artist } = track;
    const judged = await judgeAll(track, (results || []).filter((r) => r.syncedLyrics && !r.instrumental),
      (r) => ({ title: r.trackName, artists: [r.artistName] }), getReadings);
    let list = judged
      .map(({ item: r, verdict, t, a }) => {
        const lines = parseLrc(r.syncedLyrics);
        const times = lines.filter((l) => l.text).map((l) => l.t);
        return { r, lines, times, script: scriptRank(r.syncedLyrics), off: duration ? Math.abs((r.duration || 0) - duration) : 0, verdict, t, a };
      })
      // Same title by an artist in another script (宇多田ヒカル / Utada), or the artist's song
      // under a translated title (廻廻奇譚 / Kaikai Kitan): only if it's exactly as long.
      .filter((e) => {
        if (e.verdict === 'yes') return true;
        if (!duration || e.off > 1) return false;
        if (e.verdict === 'maybe') return e.script > 0;
        return e.a >= 0.8 && e.t === 0 && CJK.test(e.r.trackName) !== CJK.test(track.title);
      })
      .filter((e) => e.times.length > 1)
      // Lines after the end of the song: the upload's length or timings are wrong.
      .filter((e) => {
        const last = e.times[e.times.length - 1];
        return last <= (e.r.duration || 0) + 1 && (!duration || last <= duration + 1);
      });

    list = preferIfAny(list, (e) => e.verdict === 'yes');
    list = preferIfAny(list, (e) => e.t >= 0.95); // "Idol" before "Idol (Anime Edit)"
    if (!VARIANT.test(rawTitle)) list = preferIfAny(list, (e) => !VARIANT.test(e.r.trackName || ''));

    // The same recording first; other cuts come after it, for the user to try.
    const same = list.filter((e) => e.off <= SAME_LENGTH);
    const near = list.filter((e) => e.off > SAME_LENGTH && e.off <= NEAR_LENGTH);
    const ranked = [...rankTier(same, rawTitle + artist), ...rankTier(near, rawTitle + artist)];

    const out = [];
    for (const e of ranked) {
      if (out.some((o) => o.script === e.script && timingGap(e.times, o.times) < 0.25)) continue;
      out.push(e);
      if (out.length === 5) break;
    }
    return out.map(toVersion(duration));
  }

  const toVersion = (duration) => (e) => ({
    id: e.r.id,
    name: `${e.r.artistName} - ${e.r.trackName}`,
    duration: e.r.duration,
    lines: e.lines,
    approx: !!duration && Math.abs((e.r.duration || 0) - duration) > SAME_LENGTH
  });

  // A single LRCLIB record (a version the user chose earlier).
  const oneVersion = (r, duration) => (r?.syncedLyrics ? toVersion(duration)({ r, lines: parseLrc(r.syncedLyrics) }) : null);

  global.Timed = { parseLrc, rankTimed, oneVersion, timingGap };
})(typeof self !== 'undefined' ? self : globalThis);
