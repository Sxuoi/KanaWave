// Shared by the YouTube Music and Spotify content scripts.
(() => {
  const MLR = (window.MLR = window.MLR || {});
  let settings = {};
  const settingsListeners = [];

  MLR.settings = () => settings;

  MLR.onSettings = (cb) => {
    settingsListeners.push(cb);
    cb(settings);
  };

  chrome.storage.sync.get(null).then((s) => {
    settings = s;
    settingsListeners.forEach((cb) => cb(settings));
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    for (const [k, { newValue }] of Object.entries(changes)) settings[k] = newValue;
    settingsListeners.forEach((cb) => cb(settings));
  });

  // Largest artwork URL from Media Session metadata.
  MLR.artwork = () => {
    const art = navigator.mediaSession?.metadata?.artwork || [];
    let best = null, bestSize = -1;
    for (const a of art) {
      const n = parseInt(String(a.sizes || '0').split('x')[0], 10) || 0;
      if (n > bestSize) { best = a.src; bestSize = n; }
    }
    return best;
  };

  // Now-playing reporting. `getTrack` returns {title, artist, album, playing} or null.
  MLR.startNowPlaying = (site, getTrack) => {
    let lastKey = '';
    const current = () => {
      const t = getTrack();
      if (!t || !t.title) return null;
      return { site, title: t.title.trim(), artist: (t.artist || '').trim(), album: (t.album || '').trim(), duration: t.duration || 0, playing: !!t.playing, artwork: t.page === false ? null : MLR.artwork() };
    };
    const tick = () => {
      const t = current();
      if (!t) return;
      const key = t.title + '|' + t.artist;
      if (key === lastKey) return;
      lastKey = key;
      chrome.runtime.sendMessage({ type: 'nowPlaying', track: t }).catch(() => {});
    };
    setInterval(tick, 1500);
    tick();
    chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
      if (msg?.type === 'getNowPlaying') reply(current());
    });
  };
})();
