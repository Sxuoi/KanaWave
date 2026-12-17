// Spotify ad blocker, off by default: Spotify's rules forbid it, and accounts can be suspended for it.
// While it's off, the page's player isn't touched.
// Runs in the page's own world. Spotify's player isn't in the page itself, so it's caught when
// it starts playing. While Spotify shows an ad, the sound is muted and the ad is rushed to its end.
(() => {
  const on = () => document.documentElement?.dataset.kwAds === '1';
  const media = new Set();
  let watching = false;
  function watchPlayers() {
    watching = true;
    const realPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      media.add(this);
      return realPlay.apply(this, arguments);
    };
  }

  const AD_WORD = /^(advertisement|sponsored|iklan|spotify ad)$/i;
  function isAd() {
    const bar = document.querySelector('[data-testid="now-playing-bar"]') || document.querySelector('[data-testid="now-playing-widget"]');
    if (!bar) return false;
    if (bar.querySelector('[data-testid="context-item-info-ad-subtitle"], [data-testid="context-item-info-ad-title"]')) return true;
    const widget = bar.matches('[data-testid="now-playing-widget"]') ? bar : bar.querySelector('[data-testid="now-playing-widget"]');
    if (/advertisement|iklan/i.test(widget?.getAttribute('aria-label') || '')) {
      // A song can have such a name too: an ad doesn't link to a track.
      if (!widget.querySelector('a[href^="/track/"], a[href^="/album/"], a[href^="/episode/"], a[href^="/artist/"]')) return true;
    }
    const sub = bar.querySelector('[data-testid="context-item-info-subtitles"]')?.textContent.trim() || '';
    return AD_WORD.test(sub) || !!widget?.querySelector('a[href^="/ad/"], a[href^="/ads/"]');
  }

  const touched = new Map(); // element -> its speed before the ad
  setInterval(() => {
    if (on() && !watching) watchPlayers();
    if (on() && isAd()) {
      for (const m of media) {
        if (m.paused || (m.loop && m.muted && !touched.has(m))) continue; // not playing, or a silent Canvas loop
        if (!touched.has(m)) {
          if (m.muted) continue; // the user muted it
          touched.set(m, m.playbackRate);
        }
        m.muted = true;
        try {
          m.playbackRate = 16;
          if (Number.isFinite(m.duration) && m.duration - m.currentTime > 1) m.currentTime = m.duration - 0.5;
        } catch (_) { /* not allowed for this stream: it just stays muted */ }
      }
    } else if (touched.size) {
      for (const [m, rate] of touched) { m.muted = false; m.playbackRate = rate; }
      touched.clear();
    }
    for (const m of media) if (m.paused && m.ended && !m.isConnected && !touched.has(m) && media.size > 8) media.delete(m);
  }, 200);
})();
