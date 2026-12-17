// Romanization for Japanese (kuromoji + wanakana), Korean (Revised Romanization,
// built in) and Chinese (pinyin-pro). readings.js corrects what the Japanese dictionary gets wrong.
(function (global) {
  'use strict';

  const RE_HANGUL = /[가-힣]/;
  const RE_KANA = /[぀-ゟ゠-ヿㇰ-ㇿｦ-ﾟ]/;
  const RE_HAN = /\p{sc=Han}/u; // also 々 and the rare kanji outside the basic range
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
  const PUNCT = { '、': ',', '。': '.', '！': '!', '？': '?', '「': '"', '」': '"', '『': '"', '』': '"', '（': '(', '）': ')', '～': '~', '・': ' ', '…': '...', '　': ' ', '，': ',', '．': '.', '：': ':', '”': '"', '“': '"', '’': "'", '‘': "'" };
  const OPEN = /^[「『（(\[“‘]$/;
  const CLOSE = /^([」』）)\],.!?~:;”’、。！？～…，．：]|\.\.\.)+$/;
  const MACRON = { 'ā': 'aa', 'ī': 'ii', 'ū': 'uu', 'ē': 'ee', 'ō': 'ou' };
  const toKata = (t) => t.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));

  // Sounds of foreign words that wanakana spells out letter by letter (ファ → fua).
  const FOREIGN = {
    'ファ': 'fa', 'フィ': 'fi', 'フェ': 'fe', 'フォ': 'fo', 'フュ': 'fyu', 'ティ': 'ti', 'ディ': 'di', 'トゥ': 'tu', 'ドゥ': 'du', 'テュ': 'tyu', 'デュ': 'dyu',
    'ウィ': 'wi', 'ウェ': 'we', 'ウォ': 'wo', 'ヴァ': 'va', 'ヴィ': 'vi', 'ヴェ': 've', 'ヴォ': 'vo', 'ヴ': 'vu', 'ツァ': 'tsa', 'ツェ': 'tse', 'ツォ': 'tso',
    'チェ': 'che', 'シェ': 'she', 'ジェ': 'je', 'イェ': 'ye', 'クァ': 'kwa', 'クィ': 'kwi', 'クェ': 'kwe', 'クォ': 'kwo', 'グァ': 'gwa'
  };
  const RE_FOREIGN = new RegExp('(ッ*)(' + Object.keys(FOREIGN).sort((x, y) => y.length - x.length).join('|') + ')(ー*)', 'g');
  function toRomaji(kana) {
    const k = toKata(kana).replace(RE_FOREIGN, (_, small, sound, long) => {
      const r = FOREIGN[sound];
      return (r.startsWith('ch') ? 't' : r[0]).repeat(small.length) + r + r.slice(-1).repeat(long.length);
    });
    return global.wanakana.toRomaji(k).replace(/[āīūēō]/g, (c) => MACRON[c]);
  }

  // Latin text inside a Japanese line stays exactly as it is. A number before a counter (2人) doesn't count.
  const RE_LATIN = /[!-~À-ɏ]*[A-Za-zÀ-ɏ][!-~À-ɏ]*(?:\s+[!-~À-ɏ]*[A-Za-zÀ-ɏ][!-~À-ɏ]*)*/g;

  function japanese(tokenizer, line, { asName = false } = {}) {
    const fix = asName ? null : global.JaReadings; // the corrections are for lyrics, where 正義 isn't Masayoshi
    let text = line.normalize('NFC').replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
    let written = [];
    if (fix) ({ text, written } = fix.useWrittenReadings(tokenizer, text));

    const words = []; // {text, kind: 'word' | 'latin' | 'open' | 'close' | 'mark'}
    let prev = null;  // the word that the next token may belong to
    const addJapanese = (part) => {
      for (const t of fix ? fix.read(tokenizer, part, written) : tokenizer.tokenize(part)) {
        const surf = t.surface_form;
        if (/^\s+$/.test(surf)) { prev = null; continue; }
        if (/^[ーｰ〜～]+$/.test(surf) && prev) { prev.text += 'ー'; continue; } // a drawn-out sound: こーゆー
        if ((t.pos === '記号' && !RE_HAN.test(surf)) || PUNCT[surf] || /^[!-/:-@[-`{-~]+$/.test(surf)) {
          words.push({ text: [...surf].map((c) => PUNCT[c] || c).join(''), kind: OPEN.test(surf) ? 'open' : CLOSE.test(surf) ? 'close' : 'mark' });
          prev = null;
          continue;
        }
        let reading = t.reading && t.reading !== '*' ? t.reading : surf;
        if (t.pos === '助詞' && PARTICLE[surf]) reading = PARTICLE[surf];
        const verbal = t.pos === '動詞' || t.pos === '形容詞' || t.pos === '助動詞';
        const attach = prev && (
          (t.pos === '助動詞' && (prev.verbal || prev.surf === 'ん' || /^(じゃ|では)$/.test(prev.surf))) ||
          (t.pos === '名詞' && surf === 'ん') ||
          /^[ぁぃぅぇぉゃゅょゎァィゥェォャュョヮ]/.test(surf) || // a sound cut in two
          t.pos_detail_1 === '接尾' ||
          (t.pos === '動詞' && t.pos_detail_1 === '非自立') ||
          (t.pos === '助詞' && t.pos_detail_1 === '接続助詞' && /^(て|で|ば|ちゃ|じゃ|ちゃう)$/.test(surf)) ||
          /[ッっ]$/.test(prev.text)
        );
        if (attach) prev.text += reading;
        else words.push(prev = { text: reading, kind: 'word' });
        prev.verbal = verbal;
        prev.surf = surf;
      }
    };

    let at = 0;
    for (const m of text.matchAll(RE_LATIN)) {
      let latin = m[0];
      const after = text[m.index + latin.length] || '';
      if (RE_HAN.test(after) || /[つヶヵ]/.test(after)) latin = latin.replace(/\d+$/, '');
      addJapanese(text.slice(at, m.index));
      words.push({ text: latin.trim(), kind: 'latin' });
      prev = null;
      at = m.index + latin.length;
    }
    addJapanese(text.slice(at));

    let out = '';
    let glue = true; // no space before the next word
    for (const w of words) {
      const r = w.kind === 'word' ? toRomaji(w.text) : w.text;
      out += (glue || w.kind === 'close' ? '' : ' ') + r;
      glue = w.kind === 'open';
    }
    return out.replace(/\s+/g, ' ').trim();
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

  // Kanji that still have no Japanese reading (Chinese-only characters) get pinyin.
  const noKanjiLeft = (roman) => roman.replace(/\p{sc=Han}+/gu, (han) => ' ' + chinese(han) + ' ').replace(/\s+/g, ' ').trim();

  // Returns [{orig, roman}] where roman is null when the line needs nothing.
  async function romanizeLyrics(text, opts = {}) {
    const { lang } = analyze(text);
    const lines = text.split('\n');
    // Lines with kana are Japanese in any song. Lines with only kanji go with the rest of the song.
    const isJa = (l) => RE_KANA.test(l) || (lang === 'ja' && RE_HAN.test(l));
    const tokenizer = lines.some(isJa) ? await loadJapanese(opts.dicPath || 'lib/dict/') : null;
    return lines.map((orig) => {
      if (!orig.trim() || RE_HEADER.test(orig)) return { orig, roman: null, header: RE_HEADER.test(orig) };
      let roman = null;
      if (tokenizer && isJa(orig)) {
        roman = japanese(tokenizer, RE_HANGUL.test(orig) ? korean(orig) : orig);
        // A Chinese line inside a Japanese song: read all of it as Chinese.
        if (RE_HAN.test(roman)) roman = RE_KANA.test(orig) ? noKanjiLeft(roman) : chinese(orig);
      } else if (RE_HANGUL.test(orig)) {
        roman = korean(orig);
        if (RE_HAN.test(roman)) roman = noKanjiLeft(roman);
      } else if (RE_HAN.test(orig)) roman = chinese(orig);
      return { orig, roman };
    });
  }

  // Possible Latin readings of each name. Kanji alone can be Japanese or Chinese, so both.
  async function readNames(names, opts = {}) {
    const needsJa = names.some((n) => !RE_HANGUL.test(n) && (RE_KANA.test(n) || RE_HAN.test(n)));
    const tokenizer = needsJa ? await loadJapanese(opts.dicPath || 'lib/dict/') : null;
    return names.map((n) => {
      if (RE_HANGUL.test(n)) return [korean(n)];
      const out = tokenizer ? [...new Set([japanese(tokenizer, n, { asName: true }), japanese(tokenizer, n)])] : [];
      if (RE_HAN.test(n) && !RE_KANA.test(n) && global.pinyinPro) out.push(global.pinyinPro.pinyin(n, { toneType: 'none', nonZh: 'consecutive' }));
      return out;
    });
  }

  global.Romanizer = { analyze, romanizeLyrics, readNames, korean, chinese, japanese, loadJapanese };
})(typeof window !== 'undefined' ? window : globalThis);
