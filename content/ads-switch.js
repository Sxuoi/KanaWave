// Tells ytmusic-ads.js, in the page's own world, whether it's switched on. Runs first.
(() => {
  const set = (v) => { document.documentElement.dataset.kwAds = v === false ? '0' : '1'; }; // on by default
  chrome.storage.sync.get('blockAdsYt').then((s) => set(s.blockAdsYt));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && 'blockAdsYt' in changes) set(changes.blockAdsYt.newValue);
  });
})();
