// YouTube Music ad blocker. Runs in the page's own world, before the page's scripts.
// Before every song YouTube's server sends one answer with the song's streams and its ads:
// the ads are taken out, so the song starts right away. If an ad still gets through, it's
// muted and skipped to its end.
(() => {
  const AD_KEYS = ['adPlacements', 'playerAds', 'adSlots', 'adBreakHeartbeatParams'];
  const on = () => document.documentElement?.dataset.kwAds !== '0';

  function removeAds(answer) {
    let found = false;
    for (const o of [answer, answer?.playerResponse]) {
      if (!o || typeof o !== 'object') continue;
      for (const k of AD_KEYS) if (k in o) { delete o[k]; found = true; }
    }
    return found;
  }

  const realFetch = window.fetch;
  window.fetch = async function (input) {
    const res = await realFetch.apply(this, arguments);
    const url = typeof input === 'string' ? input : input?.url || String(input);
    if (!on() || !/\/youtubei\/v1\/player\b/.test(url)) return res;
    try {
      const answer = await res.clone().json();
      if (!removeAds(answer)) return res;
      return new Response(JSON.stringify(answer), { status: res.status, statusText: res.statusText, headers: res.headers });
    } catch (_) {
      return res; // not what we expected: leave it alone
    }
  };

  let muted = null; // the element we muted
  setInterval(() => {
    const player = document.querySelector('ytmusic-player');
    const video = player?.querySelector('video');
    if (on() && video && player.hasAttribute('is-advertisement-playing')) {
      if (!video.muted) { video.muted = true; muted = video; }
      document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button')?.click();
      if (Number.isFinite(video.duration) && video.duration - video.currentTime > 0.3) video.currentTime = video.duration - 0.1;
    } else if (muted) {
      muted.muted = false;
      muted = null;
    }
  }, 250);
})();
