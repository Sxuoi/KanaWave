// Tells the ad scripts in the page's own world whether they're switched on. Runs first.
(() => {
  const spotify = location.hostname === 'open.spotify.com';
  const key = spotify ? 'blockAdsSpotify' : 'blockAdsYt';
  // YouTube Music: on unless it's turned off. Spotify: off unless it's turned on.
  const set = (v) => { document.documentElement.dataset.kwAds = (spotify ? v === true : v !== false) ? '1' : '0'; };
  chrome.storage.sync.get(key).then((s) => set(s[key]));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && key in changes) set(changes[key].newValue);
  });
})();
