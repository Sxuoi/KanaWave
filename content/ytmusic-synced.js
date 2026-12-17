// YouTube Music Lyrics tab: moving lyrics in time with the song (like Spotify).
// Timings come from LRCLIB (via background.js). The current line lights up and
// stays in the middle of the tab; click a line to jump there. Romaji is shown
// under each line following the same setting as the plain view.
// If no timed lyrics match the song's length, YouTube's own lyrics stay (with romaji).
(() => {
  const MLR = window.MLR;
  const CJK = /[぀-ヿ㐀-䶿一-鿿가-힣]/;

  let curKey = '';
  let data;              // undefined = still looking, null = none found, else {lines, name}
  let romanMap = new Map();
  let offset = 0;        // seconds added to the playback time (user's ± buttons)
  let lastIdx = -2;
  let userScrollAt = 0;

  const player = () => document.querySelector('ytmusic-player');
  const video = () => document.querySelector('ytmusic-player video') || document.querySelector('video');
  const isAd = () => !!player()?.hasAttribute('is-advertisement-playing');
  const tabRenderer = () => document.querySelector('ytmusic-tab-renderer[page-type="MUSIC_PAGE_TYPE_TRACK_LYRICS"]');
  const container = () => {
    const tr = tabRenderer();
    return tr ? tr.querySelector('ytmusic-section-list-renderer #contents') || tr : null;
  };

  function el(tag, cls, text) {
    const e = document.createElement(tag); // no innerHTML: YouTube enforces Trusted Types
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function currentTrack() {
    if (isAd()) return null;
    const md = navigator.mediaSession?.metadata;
    const v = video();
    if (!md?.title || !v || !isFinite(v.duration) || v.duration <= 0) return null;
    return { title: md.title, artist: md.artist, duration: v.duration, key: md.title + '|' + md.artist };
  }

  function request(t) {
    chrome.runtime.sendMessage({ type: 'syncedLyrics', title: t.title, artist: t.artist, duration: Math.round(t.duration) })
      .then((res) => {
        if (curKey !== t.key) return;
        data = res?.result?.lines?.length ? res.result : null;
        romanMap = new Map();
        if (data && data.lines.some((l) => CJK.test(l.text))) romanize(t.key);
        render(true);
      })
      .catch(() => { if (curKey === t.key) data = null; });
  }

  function romanize(key) {
    const text = data.lines.map((l) => l.text).join('\n');
    chrome.runtime.sendMessage({ type: 'romanize', text }).then((res) => {
      if (curKey !== key || !res?.lines) return;
      res.lines.forEach((l) => romanMap.set(l.orig.trim(), l.roman || ''));
      render(true);
    }).catch(() => {});
  }

  function removeView() {
    document.querySelectorAll('.kw-sync').forEach((e) => e.remove());
    document.querySelectorAll('.kw-hide').forEach((e) => e.classList.remove('kw-hide'));
    MLR.syncActive = false;
  }

  function build(mode) {
    const box = el('div', 'kw-sync');
    const bar = el('div', 'kw-sync-bar');
    const off = el('span', 'kw-sync-off', '');
    const showOff = () => { off.textContent = offset ? (offset > 0 ? '+' : '') + offset.toFixed(1) + 's' : ''; };
    const minus = el('button', '', '−0.5s');
    const plus = el('button', '', '+0.5s');
    minus.title = 'Lyrics are early: show them later';
    plus.title = 'Lyrics are late: show them sooner';
    minus.addEventListener('click', () => { offset -= 0.5; showOff(); lastIdx = -2; });
    plus.addEventListener('click', () => { offset += 0.5; showOff(); lastIdx = -2; });
    bar.append(el('span', 'kw-sync-label', 'Synced · LRCLIB'), minus, plus, off);
    showOff();
    box.appendChild(bar);

    data.lines.forEach((l) => {
      const row = el('div', 'kw-line');
      const text = l.text || '♪';
      const r = romanMap.get(l.text.trim());
      if (mode === 'replace' && r) {
        row.appendChild(el('div', 'kw-o', r));
      } else {
        row.appendChild(el('div', 'kw-o', text));
        if (r && mode !== 'off') row.appendChild(el('div', 'kw-r', r));
      }
      row.addEventListener('click', () => {
        const v = video();
        if (v) v.currentTime = Math.max(0, l.t - offset + 0.05);
        userScrollAt = 0;
      });
      box.appendChild(row);
    });
    return box;
  }

  function render(force) {
    const s = MLR.settings();
    if (s.syncedLyrics === false || !data) {
      if (document.querySelector('.kw-sync') || MLR.syncActive) removeView();
      return;
    }
    const c = container();
    if (!c) return;
    const mode = s.romanize === false ? 'off' : (s.ytLyrics || 'under');
    const sig = curKey + '|' + mode + '|' + romanMap.size;
    // Hide YouTube's own (unsynced) lyrics while the synced view is shown.
    for (const ch of c.children) if (!ch.classList.contains('kw-sync')) ch.classList.add('kw-hide');
    const box = c.querySelector(':scope > .kw-sync');
    if (box && box.dataset.sig === sig && !force) return;
    if (box && box.dataset.sig === sig) return;
    document.querySelectorAll('.kw-sync').forEach((e) => e.remove());
    const nb = build(mode);
    nb.dataset.sig = sig;
    c.prepend(nb);
    MLR.syncActive = true;
    lastIdx = -2;
  }

  function tick() {
    const box = document.querySelector('.kw-sync');
    if (!box || !data || isAd()) return;
    const v = video();
    if (!v) return;
    const t = v.currentTime + offset;
    let idx = -1;
    for (let i = 0; i < data.lines.length; i++) {
      if (data.lines[i].t <= t) idx = i; else break;
    }
    if (idx === lastIdx) return;
    lastIdx = idx;
    const rows = box.querySelectorAll('.kw-line');
    rows.forEach((r, i) => {
      r.classList.toggle('kw-active', i === idx);
      r.classList.toggle('kw-past', i < idx);
    });
    // Keep the current line a bit above the middle, unless the user is scrolling.
    const sc = tabRenderer();
    const row = rows[Math.max(idx, 0)];
    if (sc && row && Date.now() - userScrollAt > 4000) {
      const delta = row.getBoundingClientRect().top - sc.getBoundingClientRect().top - sc.clientHeight * 0.38;
      sc.scrollBy({ top: delta, behavior: 'smooth' });
    }
  }

  // Pause auto-scroll for a few seconds while the user scrolls the lyrics.
  for (const ev of ['wheel', 'touchmove']) {
    document.addEventListener(ev, (e) => {
      if (e.target instanceof Element && e.target.closest('ytmusic-tab-renderer')) userScrollAt = Date.now();
    }, { passive: true, capture: true });
  }

  MLR.onSettings(() => render(true));

  setInterval(() => {
    const t = currentTrack();
    if (t && t.key !== curKey) {
      curKey = t.key;
      data = undefined;
      offset = 0;
      romanMap = new Map();
      removeView();
      request(t);
    }
    render(false);
  }, 700);
  setInterval(tick, 100);
})();
