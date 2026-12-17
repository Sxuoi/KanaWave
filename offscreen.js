// Hidden page that keeps the Japanese dictionary loaded and romanizes lyrics for content scripts.
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.target !== 'offscreen' || msg.type !== 'romanize') return;
  Romanizer.romanizeLyrics(msg.text, { dicPath: 'lib/dict/' })
    .then((lines) => reply({ lines }))
    .catch((e) => reply({ error: String(e?.message || e) }));
  return true;
});
