// Romanization for Japanese (kuromoji + wanakana), Korean (Revised Romanization,
// built in) and Chinese (pinyin-pro). Works in the side panel and in Node for tests.
(function (global) {
  'use strict';

  const RE_HANGUL = /[가-힣]/;
  const RE_KANA = /[぀-ゟ゠-ヿㇰ-ㇿｦ-ﾟ]/;
  const RE_HAN = /[㐀-䶿一-鿿豈-﫿]/;
  const RE_HEADER = /^\s*\[.*\]\s*$/; // Genius section headers like [Chorus]

  // ---------- Korean ----------
  const INI = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
  const MED = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
  // Sound of each final (batchim) at the end of a word or before a consonant.
  const FIN = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];
  // Before a vowel (initial ㅇ): [what stays as final, index of the consonant that moves over or -1].
  const LIAISON = {
    1: ['', 0], 2: ['', 1], 3: ['k', 9], 4: ['', 2], 5: ['n', 12], 6: ['', 2], 7: ['', 3], 8: ['', 5],
    9: ['l', 0], 10: ['l', 6], 11: ['l', 7], 12: ['l', 9], 13: ['l', 16], 14: ['l', 17], 15: ['', 5],
    16: ['', 6], 17: ['', 7], 18: ['p', 9], 19: ['', 9], 20: ['', 10], 22: ['', 12], 23: ['', 14],
    24: ['', 15], 25: ['', 16], 26: ['', 17], 27: ['', -1]
  };
  const STOP_TO_NASAL = { k: 'ng', t: 'n', p: 'm' };

  function koreanWord(word) {
    const syl = [...word].map((ch) => {
      const c = ch.charCodeAt(0) - 0xac00;
      return { i: Math.floor(c / 588), m: Math.floor((c % 588) / 28), f: c % 28 };
    });
    let out = '';
    let override = null; // replaces the next syllable's initial
    for (let k = 0; k < syl.length; k++) {
      const s = syl[k];
      const next = syl[k + 1];
      let ini = override !== null ? override : INI[s.i];
      override = null;
      let fin;
      if (!next) {
        fin = FIN[s.f];
      } else if (next.i === 11 && s.f && s.f !== 21) {
        const [stay, moved] = LIAISON[s.f];
        fin = stay;
        override = moved >= 0 ? INI[moved] : '';
      } else {
        fin = FIN[s.f];
        const nIni = INI[next.i];
        if ((s.f === 27 || s.f === 6 || s.f === 15) && (next.i === 0 || next.i === 3 || next.i === 12)) {
          override = { 0: 'k', 3: 't', 12: 'ch' }[next.i];
          fin = { 27: '', 6: 'n', 15: 'l' }[s.f];
        } else if (STOP_TO_NASAL[fin] && (nIni === 'n' || nIni === 'm')) {
          fin = STOP_TO_NASAL[fin];
        } else if (STOP_TO_NASAL[fin] && nIni === 'r') {
          fin = STOP_TO_NASAL[fin];
          override = 'n';
        } else if ((fin === 'm' || fin === 'ng') && nIni === 'r') {
          override = 'n';
        } else if (fin === 'n' && nIni === 'r') {
          fin = 'l';
          override = 'l';
        } else if (fin === 'l' && (nIni === 'r' || nIni === 'n')) {
          override = 'l';
        }
      }
      out += ini + MED[s.m] + fin;
    }
    return out;
  }

  function korean(line) {
    return line.replace(/[가-힣]+/g, koreanWord);
  }

  // ---------- Chinese ----------
  function chinese(line) {
    const pp = global.pinyinPro;
    if (!pp) return line;
    return pp.pinyin(line, { toneType: 'symbol', nonZh: 'consecutive' }).replace(/\s+/g, ' ').trim();
  }

  // ---------- Japanese ----------
  let tokenizerPromise = null;
  function loadJapanese(dicPath) {
    if (!tokenizerPromise) {
      tokenizerPromise = new Promise((resolve, reject) => {
        global.kuromoji.builder({ dicPath }).build((err, t) => (err ? reject(err) : resolve(t)));
      });
      tokenizerPromise.catch(() => { tokenizerPromise = null; });
    }
    return tokenizerPromise;
  }

  const PARTICLE = { 'は': 'ワ', 'へ': 'エ', 'を': 'オ' };
  const PUNCT = { '、': ',', '。': '.', '！': '!', '？': '?', '「': '"', '」': '"', '『': '"', '』': '"', '（': '(', '）': ')', '～': '~', '・': ' ', '…': '...', '　': ' ' };
  const MACRON = { 'ā': 'aa', 'ī': 'ii', 'ū': 'uu', 'ē': 'ee', 'ō': 'ou' };

  function japanese(tokenizer, line) {
    const wk = global.wanakana;
    const words = []; // each: {kana, latin}
    let prev = null;
    for (const t of tokenizer.tokenize(line)) {
      const surf = t.surface_form;
      if (/^\s+$/.test(surf)) { prev = null; continue; }
      if (t.pos === '記号' || PUNCT[surf]) {
        words.push({ text: [...surf].map((c) => PUNCT[c] || c).join(''), punct: true });
        prev = null;
        continue;
      }
      let reading = t.reading && t.reading !== '*' ? t.reading : surf;
      if (t.pos === '助詞' && PARTICLE[surf]) reading = PARTICLE[surf];
      const attach = prev && !prev.punct && (
        t.pos === '助動詞' ||
        t.pos_detail_1 === '接尾' ||
        (t.pos === '動詞' && t.pos_detail_1 === '非自立') ||
        (t.pos === '助詞' && t.pos_detail_1 === '接続助詞' && /^(て|で|ちゃ|じゃ|ちゃう)$/.test(surf)) ||
        /[ッっ]$/.test(prev.text)
      );
      if (attach) {
        prev.text += reading;
      } else {
        prev = { text: reading };
        words.push(prev);
      }
    }
    let out = '';
    for (const w of words) {
      const r = w.punct ? w.text : wk.toRomaji(w.text);
      if (w.punct && /^[,.!?)~"]/.test(r) && !/^"/.test(r)) out = out.trimEnd() + r + ' ';
      else out += r + ' ';
    }
    return out.replace(/[āīūēō]/g, (c) => MACRON[c]).replace(/\s+/g, ' ').trim();
  }

  // ---------- Detection ----------
  function analyze(text) {
    let kana = 0, hangul = 0, han = 0;
    for (const ch of text) {
      if (RE_KANA.test(ch)) kana++;
      else if (RE_HANGUL.test(ch)) hangul++;
      else if (RE_HAN.test(ch)) han++;
    }
    const lang = hangul > kana + han ? 'ko' : kana > 0 && kana >= han * 0.1 ? 'ja' : han > 0 ? 'zh' : hangul > 0 ? 'ko' : 'latin';
    return { lang, kana, hangul, han };
  }

  // Returns [{orig, roman}] where roman is null when the line needs nothing.
  async function romanizeLyrics(text, opts = {}) {
    const { lang } = analyze(text);
    const lines = text.split('\n');
    const needsJa = lang === 'ja' && lines.some((l) => RE_KANA.test(l) || RE_HAN.test(l));
    const tokenizer = needsJa ? await loadJapanese(opts.dicPath || 'lib/dict/') : null;
    return lines.map((orig) => {
      if (!orig.trim() || RE_HEADER.test(orig)) return { orig, roman: null, header: RE_HEADER.test(orig) };
      let roman = null;
      if (RE_HANGUL.test(orig)) roman = korean(orig);
      else if ((RE_KANA.test(orig) || RE_HAN.test(orig)) && tokenizer) {
        roman = japanese(tokenizer, orig);
        // A Chinese line inside a Japanese song: the dictionary can't read it, so use pinyin.
        if (RE_HAN.test(roman) && !RE_KANA.test(orig)) roman = chinese(orig);
      }
      else if (RE_HAN.test(orig)) roman = chinese(orig);
      return { orig, roman };
    });
  }

  // Possible Latin readings of each name. Kanji alone can be Japanese or Chinese, so both.
  async function readNames(names, opts = {}) {
    const needsJa = names.some((n) => !RE_HANGUL.test(n) && (RE_KANA.test(n) || RE_HAN.test(n)));
    const tokenizer = needsJa ? await loadJapanese(opts.dicPath || 'lib/dict/') : null;
    return names.map((n) => {
      if (RE_HANGUL.test(n)) return [korean(n)];
      const out = tokenizer ? [japanese(tokenizer, n)] : [];
      if (RE_HAN.test(n) && !RE_KANA.test(n) && global.pinyinPro) out.push(global.pinyinPro.pinyin(n, { toneType: 'none', nonZh: 'consecutive' }));
      return out;
    });
  }

  global.Romanizer = { analyze, romanizeLyrics, readNames, korean, chinese, japanese, loadJapanese };
})(typeof window !== 'undefined' ? window : globalThis);
