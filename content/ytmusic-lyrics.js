// YouTube Music Lyrics tab: add romaji under each Japanese / Korean / Chinese line,
// or replace the lines with romaji. YouTube's own lyrics box is hidden and an
// identical-looking box with the extra lines is put right after it.
(() => {
  const MLR = window.MLR;
  const CJK = /[぀-ヿ㐀-䶿一-鿿가-힣]/;
  const cache = new Map(); // lyrics text -> romanized lines
  let pending = '';

  const shelfOf = () => document.querySelector('ytmusic-description-shelf-renderer[page-type="MUSIC_PAGE_TYPE_TRACK_LYRICS"]');

  function clear(shelf) {
    if (!shelf) return;
    shelf.querySelectorAll('.mlr-lyrics').forEach((e) => e.remove());
    shelf.querySelectorAll('.mlr-hidden').forEach((e) => e.classList.remove('mlr-hidden'));
  }

  // The shelf holds two copies of the lyrics (one inside a hidden "expand" button);
  // use the one whose container is actually shown.
  function visibleDesc(shelf) {
    const all = [...shelf.querySelectorAll('yt-formatted-string.description:not(.mlr-lyrics)')];
    return all.find((d) => d.classList.contains('mlr-hidden')) ||
      all.find((d) => d.parentElement?.getClientRects().length && d.getClientRects().length) ||
      all.find((d) => d.classList.contains('non-expandable'));
  }

  function build(desc, lines, mode) {
    const box = document.createElement('div');
    box.className = desc.className.replace('mlr-hidden', '') + ' mlr-lyrics'; // same classes → same font and color as YouTube's
    box.classList.toggle('mlr-replace', mode === 'replace');
    for (const l of lines) {
      const row = document.createElement('div');
      row.className = 'mlr-row';
      if (!l.orig.trim()) { row.classList.add('mlr-gap'); box.appendChild(row); continue; }
      if (mode === 'replace' && l.roman) {
        row.textContent = l.roman;
      } else {
        const o = document.createElement('div');
        o.textContent = l.orig;
        row.appendChild(o);
        if (l.roman) {
          const r = document.createElement('div');
          r.className = 'mlr-roman';
          r.textContent = l.roman;
          row.appendChild(r);
        }
      }
      box.appendChild(row);
    }
    return box;
  }

  function scan() {
    const s = MLR.settings();
    const mode = s.ytLyrics || 'under';
    const shelf = shelfOf();
    if (!shelf) return;
    if (MLR.syncActive) return; // the synced view (ytmusic-synced.js) is showing instead
    if (s.romanize === false || mode === 'off') return clear(shelf);
    const desc = visibleDesc(shelf);
    const text = desc?.textContent || '';
    if (!desc || !CJK.test(text)) return clear(shelf);

    const key = mode + '\u0000' + text;
    const box = shelf.querySelector('.mlr-lyrics');
    if (box && box.dataset.key === key && box.previousElementSibling === desc && desc.classList.contains('mlr-hidden')) return;

    const lines = cache.get(text);
    if (!lines) {
      if (pending === text) return;
      pending = text;
      chrome.runtime.sendMessage({ type: 'romanize', text }).then((res) => {
        pending = '';
        if (res?.lines) { cache.set(text, res.lines); if (cache.size > 30) cache.delete(cache.keys().next().value); scan(); }
        else console.warn('[Romaji Lyrics] romanize failed:', res?.error);
      }).catch(() => { pending = ''; });
      return;
    }
    clear(shelf);
    const nb = build(desc, lines, mode);
    nb.dataset.key = key;
    desc.after(nb);
    desc.classList.add('mlr-hidden');
  }

  MLR.onSettings(() => scan());
  setInterval(scan, 800);
})();
