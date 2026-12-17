// Spotify Web Player: audio-only mode (Canvas loops and music videos) and now-playing reporting.
(() => {
  const MLR = window.MLR;
  const root = document.documentElement;
  root.classList.add('mlr-spotify');

  MLR.onSettings((s) => root.classList.toggle('mlr-novideo', !!s.noVideo));

  setInterval(() => {
    if (!MLR.settings().noVideo) return;
    // Spotify's own "switch to audio" button on music videos, when it exists.
    const sw = [...document.querySelectorAll('button[aria-label]')].find((b) => /switch to audio|beralih ke audio/i.test(b.getAttribute('aria-label')));
    if (sw) sw.click();
    // Canvas loops are silent, looping videos: pause them. Never touch the
    // element that plays the music itself.
    document.querySelectorAll('video').forEach((v) => {
      if (v.loop && v.muted && !v.paused) v.pause();
    });
  }, 1000);

  MLR.startNowPlaying('Spotify', () => {
    const md = navigator.mediaSession?.metadata;
    let title = md?.title, artist = md?.artist, album = md?.album;
    if (!title) {
      title = document.querySelector('[data-testid="context-item-info-title"]')?.textContent;
      artist = document.querySelector('[data-testid="context-item-info-artist"]')?.textContent;
    }
    const playing = navigator.mediaSession?.playbackState === 'playing' ||
      !!document.querySelector('[data-testid="control-button-playpause"][aria-label*="ause"]');
    return { title, artist, album, playing };
  });
})();
