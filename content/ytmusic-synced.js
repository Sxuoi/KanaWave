// YouTube Music Lyrics tab: moving lyrics in time with the song (like Spotify).
// Timings come from LRCLIB (via background.js). The current line lights up and
// stays in the middle of the tab; click a line to jump there. Romaji is shown
// under each line following the same setting as the plain view.
// If no timed lyrics match the song's length, YouTube's own lyrics stay (with romaji).
//
// When the timing is off, "Fix timing" + a click on the line being sung lines it up.
// Fixes are saved per song (video id) and used every time it plays.
(() => {
  const MLR = window.MLR;
  const CJK = /[぀-ヿ㐀-䶿一-鿿가-힣]/;
  const LEAD = 0.2;      // light a line up slightly early: it takes a moment to fade in
  const REACTION = 0.3;  // people click a line a moment after they hear it start
  const STEP = 0.5;      // seconds per press of Later / Sooner

  let song = null;       // {id, title, artist, duration} the lyrics are for
  let searched = false;  // the search for this song is done
  let versions = [];     // timed lyrics found for it, best first
  let cur = 0;           // which version is shown
  let bestId = null;     // the version picked without the user's help
  let saved = {};        // this song's saved fix: {v: version id, o: {version id: offset}}
  let romanMap = new Map();
  let offset = 0;        // seconds added to the playback time
  let wrong = false;     // these lyrics aren't this song's: show YouTube's own instead
  let wrongSince = 0;
  let fixing = false;    // waiting for a click on the line being sung
  let note = '';
  let noteUntil = 0;
  let lastIdx = -2;
  let userScrollAt = 0;

  const ytPlayer = () => document.querySelector('ytmusic-player');
  const isAd = () => !!ytPlayer()?.hasAttribute('is-advertisement-playing');
  const tabRenderer = () => document.querySelector('ytmusic-tab-renderer[page-type="MUSIC_PAGE_TYPE_TRACK_LYRICS"]');
  const container = () => {
    const tr = tabRenderer();
    return tr ? tr.querySelector('ytmusic-section-list-renderer #contents') || tr : null;
  };
  const version = () => versions[cur] || null;
  const norm = (s) => (s || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');

  function el(tag, cls, text) {
    const e = document.createElement(tag); // no innerHTML: YouTube enforces Trusted Types
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // ---- Saved fixes
  const saveKey = (id) => 'timing:' + id;
  async function loadSaved(id) {
    try {
      return (await chrome.storage.local.get(saveKey(id)))[saveKey(id)] || {};
    } catch (_) { return {}; }
  }
  function save() {
    const v = version();
    if (!song || !v) return;
    const o = { ...saved.o };
    if (offset) o[v.id] = offset; else delete o[v.id];
    saved = { v: v.id, o };
    // Nothing left to remember: the best version, without a fix.
    const job = !Object.keys(o).length && v.id === bestId
      ? chrome.storage.local.remove(saveKey(song.id))
      : chrome.storage.local.set({ [saveKey(song.id)]: saved });
    job.catch(() => {});
  }

  function setOffset(sec) {
    offset = Math.round(sec * 10) / 10 || 0;
    lastIdx = -2;
    save();
    say(offset ? 'Saved for this song' : 'Back to the original timing');
  }

  // ---- Loading
  async function load(s) {
    song = s;
    searched = false;
    versions = [];
    cur = 0;
    offset = 0;
    fixing = false;
    wrong = false;
    wrongSince = 0;
    noteUntil = 0;
    romanMap = new Map();
    removeView();
    const mine = await loadSaved(s.id);
    if (song !== s) return;
    saved = mine;
    let res = null;
    for (const wait of [0, 3000, 10000, 30000]) { // LRCLIB can be busy for a moment
      if (wait) await new Promise((r) => setTimeout(r, wait));
      if (song !== s) return;
      try {
        res = await chrome.runtime.sendMessage({ type: 'timedLyrics', title: s.title, artist: s.artist, duration: s.duration, pinnedId: mine.v });
      } catch (_) { return; /* the extension was reloaded: this page needs a reload too */ }
      if (song !== s) return;
      if (res && !res.error) break;
    }
    searched = true;
    versions = res?.versions || [];
    bestId = res?.bestId ?? null;
    show(0);
  }

  function show(i) {
    cur = i;
    const v = version();
    offset = (v && saved.o?.[v.id]) || 0;
    fixing = false;
    romanMap = new Map();
    lastIdx = -2;
    if (v?.lines.some((l) => CJK.test(l.text))) romanize(song, v);
    render();
  }

  function romanize(s, v) {
    chrome.runtime.sendMessage({ type: 'romanize', text: v.lines.map((l) => l.text).join('\n') }).then((res) => {
      if (song !== s || version() !== v || !res?.lines) return;
      res.lines.forEach((l) => romanMap.set(l.orig.trim(), l.roman || ''));
      render();
    }).catch(() => {});
  }

  // ---- Is it the right song? YouTube Music often has its own plain lyrics in this tab
  // (hidden behind ours). If the two share almost no lines, ours belong to another song.
  function sameText(v) {
    const own = [...document.querySelectorAll('ytmusic-description-shelf-renderer[page-type="MUSIC_PAGE_TYPE_TRACK_LYRICS"] yt-formatted-string.description')]
      .map((d) => d.textContent).sort((a, b) => b.length - a.length)[0] || '';
    const ours = v.lines.map((l) => l.text);
    if (CJK.test(own) !== CJK.test(ours.join(''))) return null; // romaji against kanji: can't tell
    const share = (lines, text) => {
      const all = norm(text);
      const long = lines.map(norm).filter((l) => l.length >= 5);
      return long.length < 5 ? null : long.filter((l) => all.includes(l)).length / long.length;
    };
    const a = share(ours, own), b = share(own.split('\n'), ours.join('\n'));
    return a === null || b === null ? null : Math.max(a, b) >= 0.15;
  }

  function checkSong() {
    const v = version();
    if (!v || saved.v) return; // the user chose or fixed this one
    if (sameText(v) !== false) {
      wrong = false;
      wrongSince = 0;
      return;
    }
    // YouTube's text can still be the previous song's for a moment: wait before acting.
    wrongSince = wrongSince || Date.now();
    if (Date.now() - wrongSince < 3000) return;
    const other = versions.findIndex((x) => sameText(x));
    if (other >= 0) show(other); else wrong = true;
  }

  function removeView() {
    document.querySelectorAll('.kw-sync').forEach((e) => e.remove());
    document.querySelectorAll('.kw-hide').forEach((e) => e.classList.remove('kw-hide'));
    MLR.syncActive = false;
  }

  // ---- Timing bar
  function button(text, title, onClick, cls) {
    const b = el('button', cls || '', text);
    b.type = 'button';
    b.title = title;
    b.addEventListener('click', onClick);
    return b;
  }

  function say(text) {
    note = text;
    noteUntil = Date.now() + 2500;
    updateBar();
  }

  function updateBar() {
    const box = document.querySelector('.kw-sync');
    if (!box || !version()) return;
    box.classList.toggle('kw-fixing', fixing);
    box.querySelector('.kw-fix').textContent = fixing ? 'Cancel' : 'Fix timing';
    box.querySelector('.kw-reset').hidden = !offset || fixing;
    let text = '';
    if (fixing) text = 'Click the line you hear right now';
    else if (Date.now() < noteUntil) text = note;
    else if (offset) text = `Your timing: ${Math.abs(offset).toFixed(1)}s ${offset > 0 ? 'sooner' : 'later'}`;
    else if (version().approx) text = 'From a different cut of the song: timing may be off';
    const n = box.querySelector('.kw-sync-note');
    if (n.textContent !== text) n.textContent = text;
  }

  function buildBar() {
    const bar = el('div', 'kw-sync-bar');
    bar.append(
      button('', 'Line the lyrics up with the song in one click', () => { fixing = !fixing; updateBar(); }, 'kw-fix kw-main'),
      button('Later', 'The lyrics are ahead of the singing: show them 0.5s later', () => setOffset(offset - STEP)),
      button('Sooner', 'The lyrics are behind the singing: show them 0.5s sooner', () => setOffset(offset + STEP)),
      button('Reset', 'Remove your timing fix for this song', () => setOffset(0), 'kw-reset')
    );
    if (versions.length > 1) {
      bar.append(button(`Version ${cur + 1}/${versions.length}`, 'Try another upload of the timed lyrics. Useful when the timing drifts during the song.', () => {
        show((cur + 1) % versions.length);
        save();
        say(`Using version ${cur + 1}, saved for this song`);
      }));
    }
    bar.append(el('div', 'kw-sync-note'));
    return bar;
  }

  function onLine(l) {
    if (fixing) {
      const pos = MLR.position(song.id);
      fixing = false;
      if (pos != null) setOffset(l.t - (pos - REACTION));
    } else {
      document.dispatchEvent(new CustomEvent('kw-seek', { detail: String(Math.max(0, l.t - offset)) }));
    }
    userScrollAt = 0;
  }

  function build(mode) {
    const box = el('div', 'kw-sync');
    box.appendChild(buildBar());
    version().lines.forEach((l) => {
      const row = el('div', 'kw-line');
      const r = romanMap.get(l.text.trim());
      if (mode === 'replace' && r) {
        row.appendChild(el('div', 'kw-o', r));
      } else {
        row.appendChild(el('div', 'kw-o', l.text || '♪'));
        if (r && mode !== 'off') row.appendChild(el('div', 'kw-r', r));
      }
      row.addEventListener('click', () => onLine(l));
      box.appendChild(row);
    });
    return box;
  }

  function render() {
    const s = MLR.settings();
    if (s.syncedLyrics === false || !version() || wrong) {
      if (MLR.syncActive || document.querySelector('.kw-sync')) removeView();
      return;
    }
    const c = container();
    if (!c) return;
    const mode = s.romanize === false ? 'off' : (s.ytLyrics || 'under');
    const sig = [song.id, version().id, versions.length, mode, romanMap.size].join('|');
    // Hide YouTube's own (unsynced) lyrics while the synced view is shown.
    for (const ch of c.children) if (!ch.classList.contains('kw-sync')) ch.classList.add('kw-hide');
    if (c.querySelector(':scope > .kw-sync')?.dataset.sig !== sig) {
      document.querySelectorAll('.kw-sync').forEach((e) => e.remove());
      const box = build(mode);
      box.dataset.sig = sig;
      c.prepend(box);
      MLR.syncActive = true;
      lastIdx = -2;
    }
    updateBar();
  }

  function tick() {
    const box = document.querySelector('.kw-sync');
    const v = version();
    if (!box || !v || isAd()) return;
    const pos = MLR.position(song.id);
    if (pos == null) return; // the next song has started: wait for its lyrics
    const t = pos + offset + LEAD;
    let idx = -1;
    for (let i = 0; i < v.lines.length; i++) {
      if (v.lines[i].t <= t) idx = i; else break;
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

  MLR.onSettings(() => render());

  setInterval(() => {
    const s = MLR.song();
    // The Song and Video versions of a track have their own id and timing.
    if (s && (s.id !== song?.id || Math.abs(s.duration - song.duration) > 2)) {
      load(s);
    } else if (s && searched && !versions.length && (s.title !== song.title || s.artist !== song.artist)) {
      load(s); // nothing found, but the page has a better name for it now
    } else {
      checkSong();
      render();
    }
  }, 500);
  setInterval(tick, 80);
})();
