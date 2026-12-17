// Runs in the page's own JavaScript world so it can reach YouTube's player API.
// While audio-only mode is on, video that can't be switched to "Song" is dropped
// to the lowest quality, so it uses far less data while you only hear it.
(() => {
  const root = document.documentElement;
  let wasOn = false;

  setInterval(() => {
    const on = root.dataset.mlrNovideo === '1';
    const p = document.getElementById('movie_player');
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
})();
