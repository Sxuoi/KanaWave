// Hidden page that keeps the Japanese dictionary loaded. Romanizes lyrics, and reads names
// so songs can be matched across scripts.
const JOBS = {
  romanize: async (msg) => ({ lines: await Romanizer.romanizeLyrics(msg.text, { dicPath: 'lib/dict/' }) }),
  readings: async (msg) => ({ lists: await Romanizer.readNames(msg.names, { dicPath: 'lib/dict/' }) })
};

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.target !== 'offscreen' || !JOBS[msg.type]) return;
  JOBS[msg.type](msg).then(reply).catch((e) => reply({ error: String(e?.message || e) }));
  return true;
});
