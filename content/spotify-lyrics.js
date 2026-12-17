// Spotify lyrics view: add romaji under each Japanese / Korean / Chinese line
// (or show romaji only). Spotify recreates its line elements often, so the romaji
// is kept in a map and put back into whatever line elements are on screen.
(() => {
  const MLR = window.MLR;
  const LINE_SEL = '[data-testid="lyrics-line"], [data-testid="fullscreen-lyric"]';
  const CJK = /[぀-ヿ㐀-䶿一-鿿가-힣]/;
  const roman = new Map(); // original line -> romaji ('' when the line needs none)
  let pending = '';

  // Line text without our own romaji element.
  function lineText(el) {
    let t = '';
    for (const n of el.childNodes) {
      if (n.nodeType === 1 && n.classList.contains('kw-roman')) continue;
      t += n.textContent;
    }
    return t.trim();
  }

  function lineElements() {
    return [...document.querySelectorAll(LINE_SEL)].filter((el) => !el.parentElement?.closest(LINE_SEL));
  }

  function clearAll() {
    document.querySelectorAll('.kw-roman').forEach((e) => e.remove());
    document.querySelectorAll('.kw-replace').forEach((e) => e.classList.remove('kw-replace'));
  }

  function scan() {
    const s = MLR.settings();
    const mode = s.ytLyrics || 'under';
    if (s.romanize === false || mode === 'off') return clearAll();
    const lines = lineElements();
    if (!lines.length) return;
    const texts = lines.map(lineText);
    if (!texts.some((t) => CJK.test(t))) return;

    // Romanize the whole song at once (language is decided per song, e.g. kanji in a Japanese song).
    if (texts.some((t) => t && !roman.has(t))) {
      const text = texts.join('\n');
      if (pending === text) return;
      pending = text;
      chrome.runtime.sendMessage({ type: 'romanize', text }).then((res) => {
        pending = '';
        if (!res?.lines) return console.warn('[KanaWave] romanize failed:', res?.error);
        res.lines.forEach((l) => roman.set(l.orig.trim(), l.roman || ''));
        if (roman.size > 3000) roman.clear(); // keep memory small over long sessions
        scan();
      }).catch(() => { pending = ''; });
    }

    lines.forEach((el, i) => {
      const r = roman.get(texts[i]);
      let box = el.querySelector(':scope > .kw-roman');
      if (!r) {
        box?.remove();
        el.classList.remove('kw-replace');
        return;
      }
      if (!box) {
        el.dataset.kwFs = getComputedStyle(el).fontSize; // remember size for "romaji only"
        box = document.createElement('div');
        box.className = 'kw-roman';
        el.appendChild(box);
      }
      if (box.textContent !== r) box.textContent = r;
      const replace = mode === 'replace';
      el.classList.toggle('kw-replace', replace);
      box.style.fontSize = replace ? el.dataset.kwFs : '';
    });
  }

  MLR.onSettings(() => scan());
  setInterval(scan, 600);
  // Re-apply quickly when Spotify swaps line elements (at most once per frame).
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; scan(); });
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
