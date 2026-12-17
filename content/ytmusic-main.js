// Runs in the page's own JavaScript world so it can reach YouTube's player API.
(() => {
  const root = document.documentElement;
  const player = () => document.getElementById('movie_player');

  // ---- While audio-only mode is on, video that can't be switched to "Song" is dropped
  // to the lowest quality, so it uses far less data while you only hear it.
  let wasOn = false;
  setInterval(() => {
    const on = root.dataset.mlrNovideo === '1';
    const p = player();
    if (!p || typeof p.setPlaybackQualityRange !== 'function') return;
    try {
      if (on) {
        if (p.getPlaybackQuality?.() !== 'tiny') p.setPlaybackQualityRange('tiny', 'tiny');
      } else if (wasOn) {
        p.setPlaybackQualityRange('auto', 'auto');
      }
    } catch (_) { /* player not ready */ }
    wasOn = on;
  }, 1000); // check often so a new song drops to 144p within a second

  // ---- Clock for the moving lyrics (read by ytmusic-synced.js). The player's own time
  // always belongs to the current song; the <video> element's may not when songs are
  // joined without a gap.
  setInterval(() => {
    const p = player();
    if (typeof p?.getCurrentTime !== 'function') return;
    try {
      const d = p.getVideoData?.() || {};
      document.dispatchEvent(new CustomEvent('kw-player', {
        detail: JSON.stringify({
          id: d.video_id || '',
          title: d.title || '',
          artist: d.author || '',
          time: p.getCurrentTime() || 0,
          duration: p.getDuration?.() || 0,
          rate: p.getPlaybackRate?.() || 1,
          playing: p.getPlayerState?.() === 1
        })
      }));
    } catch (_) { /* player not ready */ }
  }, 200);

  document.addEventListener('kw-seek', (e) => {
    const t = Number(e.detail);
    if (Number.isFinite(t)) player()?.seekTo?.(Math.max(0, t), true);
  });
})();
