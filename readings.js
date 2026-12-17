// Corrections on top of the Japanese dictionary, which is made for newspapers, not songs:
// 一人 is hitori (not ichinin), 側に is soba ni, 正義 is seigi (not the name Masayoshi), and kanji
// the dictionary doesn't know still get a reading. Used by romanize.js.
(function (global) {
  'use strict';

  const HAN = /\p{sc=Han}/u;

  // ---------- Spellings the dictionary can't read, swapped for ones it can. Only the romaji uses this.
  const RESPELL = [
    [/愛お(?=し)/g, 'いとお'],
    [/彷徨(?=[わいうえおっ])/g, 'さまよ'],
    [/騒め(?=[かきくけこい])/g, 'ざわめ'],
    [/響め(?=[かきくけこい])/g, 'どよめ'],
    [/揺蕩(?=[わいうえおっ])/g, 'たゆた'],
    [/流離(?=[わいうえおっ])/g, 'さすら'],
    [/[失無]く(?=せ)/g, 'なく'],
    [/失く(?=[さしすそな])/g, '無く'],
    [/碧(?=[いくさき])/g, '青'],
    [/(?<!黄)[昏冥](?=[いくさき])/g, '暗'],
    [/塞(?=[いがぎぐげご])/g, 'ふさ'], [/負ぶ/g, 'おぶ'], [/敢え無/g, 'あえな'],
    [/格好[良い]い/g, 'かっこいい'],
    [/格好[良よ](?=[くかさ])/g, 'かっこよ'],
    [/貴女/g, '貴方'],
    [/其処/g, 'そこ'], [/其れ/g, 'それ'], [/此れ/g, 'これ'], [/此の/g, 'この'], [/或る/g, 'ある'],
    [/儘/g, 'まま'], [/[露顕]わ(?=に|な|$|\s)/g, 'あらわ'],
    [/[躰軀體]/g, '体'], [/[泪涕]/g, '涙'], [/倖せ/g, '幸せ'],
    [/溢(?=[さしすそ])/g, '零'], [/[お御]伽[噺話]/g, 'お伽話']
  ];

  // Old forms of kanji → the modern ones the dictionary knows.
  const MODERN = Object.fromEntries('燈灯 戀恋 聲声 國国 學学 櫻桜 會会 氣気 變変 眞真 廣広 邊辺 圓円 觀観 繪絵 惡悪 亂乱 傳伝 獨独 歸帰 來来 靈霊 戰戦 鐵鉄 飮飲 瀨瀬 淚涙 靜静 顏顔 黑黒 綠緑 淺浅 緣縁 齒歯 兒児 寫写 實実 寶宝 經経 續続 聽聴 藝芸 驛駅 彈弾 搖揺 燒焼 與与 萬万 數数 當当 發発 髮髪 樂楽 應応 盡尽 曉暁 滿満 戲戯 壞壊 殘残 澤沢 祕秘 薰薫 螢蛍 轉転 醉酔 雜雑 龜亀'.split(' ').map((x) => [x[0], x[1]]));

  // ---------- Words the dictionary splits up and then misreads.
  const JOIN = {
    大海原: 'オオウナバラ', 雨音: 'アマオト', 黄昏時: 'タソガレドキ', 異世界: 'イセカイ', 十六夜: 'イザヨイ',
    千夜一夜: 'センヤイチヤ', 何でも: 'ナンデモ', 何て: 'ナンテ', 何か: 'ナニカ', 誰か: 'ダレカ', 何処か: 'ドコカ', 何時か: 'イツカ', 紅蓮華: 'グレンゲ', 陽だまり: 'ヒダマリ',
    一目惚れ: 'ヒトメボレ', 六等星: 'ロクトウセイ', 日本中: 'ニホンジュウ', 小部屋: 'コベヤ', 廻廻奇譚: 'カイカイキタン', 踏み場: 'フミバ', 千本桜: 'センボンザクラ', じゃない: 'ジャナイ'
  };
  const JOIN_MAX = Math.max(...Object.keys(JOIN).map((w) => w.length));

  // ---------- Words with a reading that's wrong, or not the one used in songs.
  const WORD = {
    他: 'ホカ', 数多: 'アマタ', 刃: 'ヤイバ', 水面: 'ミナモ', 大勢: 'オオゼイ', 大海: 'タイカイ', 明後日: 'アサッテ',
    道標: 'ミチシルベ', 傍: 'ソバ', 秋桜: 'コスモス', 一途: 'イチズ', 一目: 'ヒトメ', 蒼: 'アオ', 碧: 'アオ', 現: 'ウツツ',
    日本: 'ニホン', 居る: 'イル', 居れ: 'イレ', 放す: 'ハナス', 過ぎる: 'スギル', 汚す: 'ヨゴス', この間: 'コノアイダ', 国中: 'クニジュウ',
    宝物: 'タカラモノ', 荒野: 'コウヤ', 是: 'コレ', 好き好き: 'スキスキ'
  };

  // Words whose reading depends on the words around them. `t` is the token, `p` the one before, `n` the one after.
  const isParticle = (x) => x?.pos === '助詞';
  const CONTEXT = {
    側: (t) => t.pos_detail_1 !== '接尾' && 'ソバ',
    間: (t, p, n, pp) => t.reading === 'マ' && (p?.surface_form === 'その' || (p?.surface_form === 'の' && !/^(束|つか)$/.test(pp?.surface_form || ''))) && 'アイダ',
    後: (t, p) => !(t.pos_detail_1 === '接尾' && p?.pos === '名詞') && 'アト',
    刻: (t, p, n) => t.reading === 'コク' && n?.surface_form !== '一刻' && p?.pos_detail_1 !== '数' && 'トキ',
    金: (t, p, n) => ((t.pos_detail_1 === '固有名詞') || (t.pos_detail_1 === '一般' && /^[がをはもに]$/.test(n?.surface_form || ''))) && (n?.surface_form === 'の' ? 'キン' : 'カネ'),
    紅: (t, p, n) => (n?.surface_form === 'を' ? 'ベニ' : 'クレナイ'),
    術: (t, p, n) => p?.pos !== '名詞' && isParticle(n) && 'スベ',
    理: (t, p, n) => p?.pos !== '名詞' && (!n || isParticle(n)) && 'コトワリ',
    身体: (t, p, n) => !(n?.pos === '名詞' && n.surface_form !== '中' && HAN.test(n.surface_form)) && 'カラダ',
    今: (t) => t.pos === '接頭詞' && 'イマ',
    何: (t, p, n) => t.reading === 'ナニ' && /^[だでなの]/.test(n?.surface_form || '') && 'ナン',
    風: (t, p) => /^([こそあど]んな|いう|言う)$/.test(p?.surface_form || '') && 'フウ',
    生: (t, p, n) => p?.pos !== '名詞' && /^[がをとも]$/.test(n?.surface_form || '') && 'セイ',
    降り: (t, p, n) => /^(止|続|積|注|出|頻|しき)/.test(n?.surface_form || '') && 'フリ',
    誰: (t, p, n, pp, nn) => n?.surface_form === 'が' && nn?.surface_form === '為' && 'タ'
  };
  // Verbs, in any form: [first kanji, wrong start, right start].
  const VERB = [['歪', 'イガ', 'ユガ'], ['被', 'コウム', 'カブ'], ['瞬', 'マバタ', 'マタタ'], ['煽', 'アフ', 'アオ']];

  // Before 中, "all through": ichinichijuu, machijuu. Otherwise the dictionary's chuu.
  const THROUGHOUT = /(日|晩|夜|年|街|町|体|身体|家|国|島|村|学校|部屋|城|星|宇宙|銀河|東京|世界)$/;

  // ---------- The dictionary sometimes prefers a person's or place's name over the common word.
  function commonReading(tokenizer, surface) {
    try {
      const dic = tokenizer.token_info_dictionary;
      const hit = tokenizer.viterbi_builder.trie.commonPrefixSearch(surface).find((x) => x.k === surface);
      const entries = (hit && dic.target_map[hit.v] || [])
        .map((id) => ({ f: dic.getFeatures(id).split(','), cost: dic.dictionary.getShort(id + 4) }))
        .filter((e) => e.f[1] === '名詞' && !['固有名詞', '接尾'].includes(e.f[2]) && e.f[8] && e.f[8] !== '*')
        .sort((a, b) => a.cost - b.cost);
      return entries[0]?.f[8] || null;
    } catch (_) {
      return null; // the library changed inside: keep the dictionary's choice
    }
  }

  // ---------- Numbers
  const DIGIT = { 〇: 0, 零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  const UNIT = { 十: 10, 百: 100, 千: 1000 };
  const BIG = { 万: 1e4, 億: 1e8, 兆: 1e12 };
  const D = ['', 'イチ', 'ニ', 'サン', 'ヨン', 'ゴ', 'ロク', 'ナナ', 'ハチ', 'キュウ'];
  const SMALL = {
    千: ['', 'セン', 'ニセン', 'サンゼン', 'ヨンセン', 'ゴセン', 'ロクセン', 'ナナセン', 'ハッセン', 'キュウセン'],
    百: ['', 'ヒャク', 'ニヒャク', 'サンビャク', 'ヨンヒャク', 'ゴヒャク', 'ロッピャク', 'ナナヒャク', 'ハッピャク', 'キュウヒャク']
  };

  // "二十四", "24", "100万" → number, or null when it isn't one well-formed number (一二三).
  function parseNumber(s) {
    if (/^\d+$/.test(s)) return s.length <= 15 ? Number(s) : null;
    if (/^[〇零一二三四五六七八九]+$/.test(s) && s.length > 1) return /〇/.test(s) ? Number([...s].map((c) => DIGIT[c]).join('')) : null;
    let total = 0, group = 0, digit = null, lastUnit = Infinity, lastBig = Infinity;
    for (const part of s.match(/\d+|[^\d]/g) || []) {
      if (/^\d+$/.test(part)) { if (digit !== null) return null; digit = Number(part); }
      else if (part in DIGIT) { if (digit !== null) return null; digit = DIGIT[part]; }
      else if (part in UNIT) {
        if (UNIT[part] >= lastUnit) return null;
        lastUnit = UNIT[part]; group += (digit ?? 1) * UNIT[part]; digit = null;
      } else if (part in BIG) {
        if (BIG[part] >= lastBig) return null;
        lastBig = BIG[part]; total += ((group + (digit ?? 0)) || 1) * BIG[part]; group = 0; digit = null; lastUnit = Infinity;
      } else return null;
    }
    return total + group + (digit ?? 0);
  }

  function under10000(n) {
    const tens = Math.floor(n / 10) % 10;
    return SMALL.千[Math.floor(n / 1000)] + SMALL.百[Math.floor(n / 100) % 10] + (tens ? (tens > 1 ? D[tens] : '') + 'ジュウ' : '') + D[n % 10];
  }
  function numberKana(n) {
    if (n === 0) return 'ゼロ';
    let out = '';
    for (const [unit, kana] of [[1e12, 'チョウ'], [1e8, 'オク'], [1e4, 'マン']]) {
      const g = Math.floor(n / unit) % 1e4;
      if (!g) continue;
      out += kana === 'チョウ' ? joinCounter(under10000(g), kana) : under10000(g) + kana;
    }
    return out + under10000(n % 1e4);
  }

  // Number + counter, with the sound changes: いち+ほ → いっぽ, さん+ほん → さんぼん.
  const TO_B = { ハ: 'バ', ヒ: 'ビ', フ: 'ブ', ヘ: 'ベ', ホ: 'ボ' };
  const TO_P = { ハ: 'パ', ヒ: 'ピ', フ: 'プ', ヘ: 'ペ', ホ: 'ポ' };
  function joinCounter(num, counter, surface = '') {
    const c = counter[0];
    const k = /[カキクケコ]/.test(c), st = /[サシスセソタチツテト]/.test(c), h = /[ハヒフヘホ]/.test(c), p = /[パピプペポ]/.test(c);
    if (!(k || st || h || p)) return num + counter;
    const short = num.replace(/イチ$/, 'イッ').replace(/ハチ$/, 'ハッ').replace(/ジュウ$/, 'ジュッ');
    const shorter = k || h ? short.replace(/ロク$/, 'ロッ').replace(/([ヒビピ]ャ)ク$/, '$1ッ') : short;
    if (shorter !== num) return shorter + (h ? TO_P[c] + counter.slice(1) : counter);
    if (h && /ン$/.test(num)) {
      if (/^[本匹杯遍]/.test(surface)) return num + (/ヨン$/.test(num) ? c : TO_B[c]) + counter.slice(1);
      if (/^[分歩発泊拍]/.test(surface)) return num + TO_P[c] + counter.slice(1);
    }
    return num + counter;
  }

  const DAYS = { 2: 'フツカ', 3: 'ミッカ', 4: 'ヨッカ', 5: 'イツカ', 6: 'ムイカ', 7: 'ナノカ', 8: 'ヨウカ', 9: 'ココノカ', 10: 'トオカ', 14: 'ジュウヨッカ', 20: 'ハツカ', 24: 'ニジュウヨッカ' };
  const THINGS = ['', 'ヒトツ', 'フタツ', 'ミッツ', 'ヨッツ', 'イツツ', 'ムッツ', 'ナナツ', 'ヤッツ', 'ココノツ'];
  const SPECIAL = {
    人: { 1: 'ヒトリ', 2: 'フタリ' }, 人組: { 1: 'ヒトリグミ', 2: 'フタリグミ' }, 日: DAYS,
    日間: Object.fromEntries(Object.entries(DAYS).map(([n, r]) => [n, r + 'カン'])),
    歳: { 20: 'ハタチ' }, 才: { 20: 'ハタチ' }, つ: THINGS, 重: { 1: 'ヒトエ', 8: 'ヤエ' }, 粒: { 1: 'ヒトツブ', 2: 'フタツブ', 3: 'ミツブ' }
  };
  // Counted the native way: hitoban, hitoshizuku, futakoto.
  const NATIVE = { 晩: 'バン', 雫: 'シズク', 滴: 'シズク', 言: 'コト', 口: 'クチ', 束: 'タバ', 組: 'クミ', 箱: 'ハコ', 筋: 'スジ', 夏: 'ナツ', 息: 'イキ', 皿: 'サラ', 欠片: 'カケラ', かけら: 'カケラ', 部屋: 'ヘヤ', 文字: null };

  function counted(text, n, t) {
    const c = t.surface_form;
    if (SPECIAL[c]?.[n]) return SPECIAL[c][n];
    if (NATIVE[c] && (n === 1 || n === 2)) return (n === 1 ? 'ヒト' : 'フタ') + NATIVE[c];
    if (text === '十' && c === '分') return 'ジュウブン'; // "enough"
    let num = numberKana(n);
    if (/^一千/.test(text)) num = num.replace(/^セン/, 'イッセン');
    if (/^(人|年|時|円)/.test(c)) num = num.replace(/ヨン$/, 'ヨ');
    if (/^時/.test(c)) num = num.replace(/ナナ$/, 'シチ').replace(/キュウ$/, 'ク');
    if (c === '月') num = num.replace(/ヨン$/, 'シ').replace(/ナナ$/, 'シチ').replace(/キュウ$/, 'ク');
    return joinCounter(num, t.reading && t.reading !== '*' ? t.reading : c, c);
  }

  const isCounter = (t) => !!t && (t.pos_detail_2 === '助数詞' || t.surface_form in NATIVE || t.surface_form === 'つ');

  // The number that starts at token i: {reading, used} or null.
  function readNumber(tokens, i) {
    let j = i;
    while (tokens[j]?.pos_detail_1 === '数') j++;
    if (j === i) return null;
    const text = tokens.slice(i, j).map((t) => t.surface_form).join('');
    const counter = isCounter(tokens[j]) ? tokens[j] : null;

    const some = text.match(/^([何幾数])([十百千万億兆]*)$/);
    if (some) { // nanzenkai, ikuoku, suujuunen
      const lead = { 何: 'ナン', 幾: 'イク', 数: 'スウ' }[some[1]];
      const plain = { 十: 'ジュウ', 百: 'ヒャク', 千: 'セン', 万: 'マン', 億: 'オク', 兆: 'チョウ' };
      const voiced = { 百: 'ビャク', 千: 'ゼン' };
      const num = lead + [...some[2]].map((c, k) => (k === 0 && some[1] === '何' && voiced[c]) || plain[c]).join('');
      if (counter && counter.surface_form !== 'つ') return { reading: joinCounter(num, counter.reading || counter.surface_form, counter.surface_form), used: j - i + 1 };
      return some[2] ? { reading: num, used: j - i } : null;
    }

    const n = parseNumber(text);
    if (n === null) return null;
    if (counter && !(counter.surface_form === 'つ' && (n < 1 || n > 9))) return { reading: counted(text, n, counter), used: j - i + 1 };
    if (/^\d+$/.test(text) || j - i === 1) return null; // plain digits stay digits
    return { reading: numberKana(n), used: j - i };
  }

  // ---------- Kanji the dictionary doesn't know
  let kanjiMap = null;
  function kanjiEntry(ch) {
    if (!kanjiMap) {
      kanjiMap = new Map();
      for (const e of (global.KANJI_READINGS || '').split(' ')) {
        const c = String.fromCodePoint(e.codePointAt(0) || 32);
        kanjiMap.set(c, e.slice(c.length).split(','));
      }
    }
    return kanjiMap.get(ch);
  }
  const toKata = (s) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));

  // Reading of a word the dictionary doesn't have, kanji by kanji. `before`/`after`: the text around it.
  function spell(tokenizer, word, before, after) {
    const chars = [...word];
    return chars.map((ch, i) => {
      if (!HAN.test(ch)) return ch;
      const prev = i ? chars[i - 1] : [...before].pop() || '';
      const rest = chars.slice(i + 1).join('') + after;
      const next = [...rest][0] || '';
      if (ch === '々') return '々';
      const [stem, kun, on] = kanjiEntry(ch) || [];
      if (/[ぁ-ん]/.test(next) && (stem || kun)) {
        const tail = toKata(rest.match(/^[ぁ-ん]+/)[0]);
        for (let k = Math.min(tail.length, (kun || '').length - 1); k > 0; k--) if (kun.endsWith(tail.slice(0, k))) return kun.slice(0, -k);
        if (stem && !/^[がのをにはもとへで]/.test(next)) return stem;
        return kun || stem;
      }
      const inCompound = HAN.test(prev) || HAN.test(next);
      const own = inCompound ? on || kun : kun || on;
      if (own) return own;
      const t = tokenizer.tokenize(ch)[0];
      return t?.reading && t.reading !== '*' ? t.reading : ch;
    }).join('');
  }

  // 々 repeats the kanji before it, often with a softer sound: kamigami, hoshiboshi.
  const SOFT = { カ: 'ガ', キ: 'ギ', ク: 'グ', ケ: 'ゲ', コ: 'ゴ', サ: 'ザ', シ: 'ジ', ス: 'ズ', セ: 'ゼ', ソ: 'ゾ', タ: 'ダ', チ: 'ヂ', ツ: 'ヅ', テ: 'デ', ト: 'ド', ...TO_B };
  const repeat = (r) => (/[ガ-ヂヅデドバビブベボ]/.test(r.slice(1)) && /[ガギグゲゴザジズゼゾダヂヅデドバビブベボ]/.test(r.slice(1)) ? r : (SOFT[r[0]] || r[0]) + r.slice(1));

  // ---------- Readings written in the lyrics: 真実(うそ) is sung "uso".
  const SHOUT = /^(あ+|ああ.*|お+|おお.*|ねえ|ねぇ|うん|さあ|はい|ほら|もう|そう|いえ.*|らら.*|ラ.*|ワ.*|ウォ.*|ヘイ|オ+|イェ.*|フー*|ハ+)$/;
  // Each one becomes a placeholder character, so the dictionary sees one noun. Returns {text, written}.
  function useWrittenReadings(tokenizer, line) {
    const written = [];
    const text = line.replace(/(\p{sc=Han}+)[(（]([ぁ-ゖァ-ヺー]+)[)）]/gu, (all, kanji, kana, at) => {
      if (SHOUT.test(kana) || kana.length > [...kanji].length * 3 + 1) return all;
      const parts = tokenizer.tokenize(kanji);
      const len = (t) => (t.reading && t.reading !== '*' ? t.reading : t.surface_form).length;
      const whole = parts.length < 2 || kana.length >= parts.reduce((a, t) => a + len(t), 0) * 0.6;
      const keep = whole ? '' : kanji.slice(0, -parts[parts.length - 1].surface_form.length); // it only covers the last word
      const next = line[at + all.length] || '';
      if (/[ぁ-ん]/.test(next) && !/[がのをにはもとへでや]/.test(next)) return keep + kana; // 軽(おも)い: one word with what follows
      written.push(toKata(kana));
      return keep + String.fromCharCode(0xe000 + written.length - 1);
    });
    return { text, written };
  }

  // Lines written the old way, with katakana for everything (夜ニ紛レ): use hiragana like the dictionary expects.
  function oldStyle(text) {
    if (/[ぁ-ん]/.test(text) || (text.match(/\p{sc=Han}[ァ-ヶ]+/gu) || []).length < 2) return text;
    return text.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  }

  // は and へ as particles inside a longer word: こんにちは is konnichiwa.
  function spoken(t) {
    const r = t.reading, p = t.pronunciation;
    if (!r || !p || r.length !== p.length || !/[ハヘ]/.test(r)) return r;
    return [...r].map((c, i) => ((c === 'ハ' && p[i] === 'ワ') || (c === 'ヘ' && p[i] === 'エ') ? p[i] : c)).join('');
  }

  // ---------- Put together: tokens with the right readings.
  function read(tokenizer, text, written = []) {
    text = oldStyle(text).replace(/\p{sc=Han}/gu, (c) => MODERN[c] || c);
    for (const [re, to] of RESPELL) text = text.replace(re, to);
    // A placeholder can end up in one token with the space next to it: take them apart.
    const src = tokenizer.tokenize(text).flatMap((t) => (/[\ue000-\uf8ff]/.test(t.surface_form) && t.surface_form.length > 1
      ? (t.surface_form.match(/[\ue000-\uf8ff]|[^\ue000-\uf8ff]+/g)).map((surface_form) => ({ ...t, surface_form, reading: undefined }))
      : [t]));
    const out = [];
    let pos = 0; // where the current token starts in the text
    const has = (t) => t.reading && t.reading !== '*';
    for (let i = 0; i < src.length; i++) {
      const t = src[i], p = src[i - 1], n = src[i + 1];
      const start = pos;
      const take = (reading, used, extra = {}) => {
        const surface = src.slice(i, i + used).map((x) => x.surface_form).join('');
        out.push({ ...t, surface_form: surface, reading, pos: '名詞', pos_detail_1: '一般', ...extra });
        pos += surface.length;
        i += used - 1;
      };

      const mark = t.surface_form.charCodeAt(0) - 0xe000;
      if (written[mark] && t.surface_form.length === 1) { take(written[mark], 1); continue; }

      let joined = '', word = null, used = 0;
      for (let k = i; k < src.length && joined.length < JOIN_MAX; k++) {
        joined += src[k].surface_form;
        if (JOIN[joined]) { word = JOIN[joined]; used = k - i + 1; }
      }
      if (word) { take(word, used); continue; }

      const num = readNumber(src, i);
      if (num) { take(num.reading, num.used); continue; }

      pos += t.surface_form.length;
      const s = t.surface_form;
      let reading = spoken(t);
      const last = out[out.length - 1];
      if (s === '々' && last) {
        const one = [...last.surface_form].length === 1 && last.reading ? last.reading : spell(tokenizer, [...last.surface_form].pop(), '', '');
        out.push({ ...t, pos: '名詞', pos_detail_1: '接尾', reading: repeat(one) });
        continue;
      }
      if (t.pos_detail_1 === '固有名詞' && !/^(さん|ちゃん|くん|君|様)$/.test(n?.surface_form || '')) reading = commonReading(tokenizer, s) || reading;
      const ctx = Object.hasOwn(CONTEXT, s) && CONTEXT[s]({ ...t, reading }, p, n, src[i - 2], src[i + 2]);
      if (ctx) reading = ctx;
      else if (Object.hasOwn(WORD, s)) reading = WORD[s];
      else if (s === '中' && t.pos_detail_1 === '接尾' && THROUGHOUT.test(last?.surface_form || '')) reading = 'ジュウ';
      for (const [k, bad, good] of VERB) if (t.pos === '動詞' && s.startsWith(k) && reading?.startsWith(bad)) reading = good + reading.slice(bad.length);
      const fixed = { ...t, reading };
      if (!has(fixed) && HAN.test(s)) { fixed.reading = spell(tokenizer, s, text.slice(0, start), text.slice(pos)); fixed.guessed = true; }
      out.push(fixed);
    }
    return out;
  }

  global.JaReadings = { read, useWrittenReadings, parseNumber, numberKana };
})(typeof window !== 'undefined' ? window : globalThis);
