// YouTube Music: audio-only mode and now-playing reporting.
(() => {
  const MLR = window.MLR;
  const root = document.documentElement;
  const switchedByUs = new Set(); // video ids we flipped to "Song"
  const userChoseVideo = new Set(); // video ids where the user flipped back to "Video"

  const player = () => document.querySelector('ytmusic-player');
  const isAd = () => !!player()?.hasAttribute('is-advertisement-playing');
  const videoId = () => new URLSearchParams(location.search).get('v') || '';

  // ---- What's playing, from the player itself (sent by ytmusic-main.js 5 times a second).
  // It always belongs to the current song. The page's own title and artist are cleaner, but
  // around ads they are the ad's, and they lag behind when the song changes.
  let clock = null;
  let clockAt = 0;
  let idSince = 0;
  document.addEventListener('kw-player', (e) => {
    let next;
    try { next = JSON.parse(e.detail); } catch (_) { return; }
    if (next.id !== clock?.id) idSince = performance.now();
    clock = next;
    clockAt = performance.now();
  });

  // Playback position right now, filled in between two updates. Null while it's another song.
  MLR.position = (id) => {
    if (!clock || clock.id !== id) return null;
    const since = clock.playing ? Math.min(1, (performance.now() - clockAt) / 1000) : 0;
    return clock.time + since * clock.rate;
  };

  const norm = (s) => (s || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
  const alike = (a, b) => { const x = norm(a), y = norm(b); return !!x && !!y && (x.includes(y) || y.includes(x)); };

  // {id, title, artist, album, duration, playing, page}; `page` = the page agrees it's this song
  MLR.song = () => {
    if (!clock?.id || !clock.title || !(clock.duration > 0)) return null;
    const md = navigator.mediaSession?.metadata;
    const page = !isAd() && alike(md?.title, clock.title);
    if (!page && performance.now() - idSince < 1500) return null; // the page may just be late
    return {
      id: clock.id,
      title: page ? md.title : clock.title,
      artist: (page && md.artist) || clock.artist,
      album: (page && md.album) || '',
      duration: clock.duration,
      playing: clock.playing,
      page
    };
  };

  // ---- Album cover over the player.
  // Real album art on YouTube Music comes from googleusercontent (square). For music
  // videos the artwork is a frame of the video (i.ytimg.com), so ask the background
  // to look up the real cover instead.
  const looked = new Map(); // "title|artist" -> url | null (null = nothing found)
  let lookingUp = '';

  function albumArt() {
    const song = MLR.song();
    if (!song) return { src: '', key: '' };
    const key = song.title + '|' + song.artist;
    const square = (song.page ? [...navigator.mediaSession.metadata.artwork] : []).map((a) => a.src).find((s) => /googleusercontent\.com/.test(s));
    if (square) return { src: square.replace(/=w\d+-h\d+[^&]*$/, '=w1200-h1200-l90-rj'), key };
    if (looked.has(key)) return { src: looked.get(key) || (song.page && MLR.artwork()) || '', key };
    if (lookingUp !== key) {
      lookingUp = key;
      chrome.runtime.sendMessage({ type: 'coverArt', title: song.title, artist: song.artist })
        .then((res) => { looked.set(key, res?.url || null); })
        .catch(() => looked.set(key, null))
        .finally(() => { if (lookingUp === key) lookingUp = ''; });
    }
    return { src: '', key }; // keep the dark cover box until the lookup answers
  }

  function ensureCover() {
    const p = player();
    if (!p) return;
    let wrap = p.querySelector(':scope > .mlr-cover-wrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.className = 'mlr-cover-wrap';
      for (const cls of ['mlr-cover-bg', 'mlr-cover']) { // no innerHTML: YouTube enforces Trusted Types
        const img = document.createElement('img');
        img.className = cls;
        img.alt = '';
        wrap.appendChild(img);
      }
      p.appendChild(wrap);
    }
    const { src } = albumArt();
    const [bg, fg] = wrap.querySelectorAll('img');
    if (src && fg.src !== src) { fg.src = src; bg.src = src; }
    wrap.classList.toggle('mlr-empty', !src);
  }

  function pressSong() {
    const s = MLR.settings();
    if (!s.preferSong || isAd()) return;
    const toggle = document.querySelector('ytmusic-av-toggle');
    if (!toggle || toggle.hasAttribute('toggle-disabled')) return;
    const id = videoId();
    if (!id || userChoseVideo.has(id)) return;
    if (toggle.getAttribute('is-audio-playback-mode-selected') === 'true') return;
    const btn = toggle.querySelector('.song-button');
    if (!btn) return;
    switchedByUs.add(id);
    btn.click();
  }

  // If the user presses "Video" themselves, respect it for that track.
  document.addEventListener('click', (e) => {
    if (e.isTrusted && e.target.closest?.('ytmusic-av-toggle .video-button')) userChoseVideo.add(videoId());
  }, true);

  function apply(s) {
    const on = !!s.noVideo;
    root.classList.toggle('mlr-novideo', on);
    root.dataset.mlrNovideo = on ? '1' : '0'; // read by ytmusic-main.js (page world)
    if (!on) {
      // Put the current track back to "Video" if we switched it.
      const id = videoId();
      const toggle = document.querySelector('ytmusic-av-toggle');
      if (switchedByUs.has(id) && toggle?.getAttribute('is-audio-playback-mode-selected') === 'true') {
        toggle.querySelector('.video-button')?.click();
      }
      switchedByUs.clear();
    }
  }

  MLR.onSettings(apply);

  setInterval(() => {
    if (!MLR.settings().noVideo) return;
    ensureCover();
    pressSong();
  }, 1000);

  MLR.startNowPlaying('YouTube Music', MLR.song);
})();
