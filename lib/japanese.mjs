// Turns Japanese, cut into words by Kuromoji, into Hepburn the way lyrics are usually written:
// endings stay on their word (aitakute, waratte iru), particles stand alone (wa, e, o).

const TWO = Object.fromEntries(`キャ kya キュ kyu キョ kyo シャ sha シュ shu ショ sho シェ she チャ cha チュ chu チョ cho チェ che ニャ nya ニュ nyu ニョ nyo ヒャ hya ヒュ hyu ヒョ hyo
ミャ mya ミュ myu ミョ myo リャ rya リュ ryu リョ ryo ギャ gya ギュ gyu ギョ gyo ジャ ja ジュ ju ジョ jo ジェ je ヂャ ja ヂュ ju ヂョ jo ビャ bya ビュ byu ビョ byo ピャ pya ピュ pyu ピョ pyo
ファ fa フィ fi フェ fe フォ fo フュ fyu ヴァ va ヴィ vi ヴェ ve ヴォ vo ヴュ vyu ウィ wi ウェ we ウォ wo ティ ti トゥ tu テュ tyu ディ di ドゥ du デュ dyu
ツァ tsa ツィ tsi ツェ tse ツォ tso スィ si ズィ zi イェ ye クァ kwa クィ kwi クェ kwe クォ kwo グァ gwa`.split(/\s+/).reduce((a, x, i, all) => (i % 2 ? a : [...a, [x, all[i + 1]]]), []));
const ONE = {};
[['アイウエオ', 'a i u e o'], ['カキクケコ', 'ka ki ku ke ko'], ['サシスセソ', 'sa shi su se so'], ['タチツテト', 'ta chi tsu te to'], ['ナニヌネノ', 'na ni nu ne no'],
  ['ハヒフヘホ', 'ha hi fu he ho'], ['マミムメモ', 'ma mi mu me mo'], ['ヤユヨワヰヱヲヴ', 'ya yu yo wa i e o vu'], ['ラリルレロ', 'ra ri ru re ro'], ['ガギグゲゴ', 'ga gi gu ge go'],
  ['ザジズゼゾ', 'za ji zu ze zo'], ['ダヂヅデド', 'da ji zu de do'], ['バビブベボ', 'ba bi bu be bo'], ['パピプペポ', 'pa pi pu pe po'], ['ァィゥェォャュョヮヵヶ', 'a i u e o ya yu yo wa ka ke'],
].forEach(([kana, latin]) => latin.split(' ').forEach((l, i) => { ONE[kana[i]] = l; }));
const LONG = { a: 'ā', i: 'ī', u: 'ū', e: 'ē', o: 'ō' };

export const toKatakana = s => s.replace(/[ぁ-ゖゝゞ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));

/** Hepburn of a word in kana. A small tsu doubles what follows; a word that ends in one just stops short. */
export function kanaToLatin(word) {
  const k = toKatakana(word);
  let out = '', twice = false;
  for (let i = 0; i < k.length; i++) {
    const c = k[i], two = TWO[k.slice(i, i + 2)];
    if (c === 'ッ') { twice = true; continue; }
    if (c === 'ー') { out = out.replace(/[aiueo]$/, v => LONG[v]); continue; }
    if (c === 'ン') { out += /[アイウエオヤユヨ]/.test(k[i + 1] ?? '') ? "n'" : 'n'; twice = false; continue; }
    const s = two ?? ONE[c];
    if (!s) { out += c; continue; }
    if (two) i++;
    out += (twice && /^[^aiueon]/.test(s) ? (s.startsWith('ch') ? 't' : s[0]) : '') + s;
    twice = false;
  }
  return out;
}

// Said differently in songs than the dictionary's first choice, or only together. Longest first.
const TOGETHER = Object.entries({
  千本桜: 'センボンザクラ', 二十歳: 'ハタチ', 一人: 'ヒトリ', 二人: 'フタリ', 独り: 'ヒトリ', 一日中: 'イチニチジュー', 世界中: 'セカイジュー', 一晩中: 'ヒトバンジュー', 一人一人: 'ヒトリヒトリ',
  一歩: 'イッポ', 一歩一歩: 'イッポイッポ', 一回: 'イッカイ', 一本: 'イッポン', 三本: 'サンボン', 一杯: 'イッパイ', 一匹: 'イッピキ', 一分: 'イップン', 一秒: 'イチビョー', 一枚: 'イチマイ', 一片: 'ヒトヒラ',
  一夜: 'イチヤ', 一粒: 'ヒトツブ', 一欠片: 'ヒトカケラ', 一筋: 'ヒトスジ', 一言: 'ヒトコト', 一息: 'ヒトイキ', 十分: 'ジューブン', 千年: 'センネン', 何人: 'ナンニン', 何処か: 'ドコカ', 何故か: 'ナゼカ', もう直: 'モー ジキ', 何百: 'ナンビャク', 何千: 'ナンゼン', 三百: 'サンビャク', 六百: 'ロッピャク', 八百: 'ハッピャク', 三千: 'サンゼン', 八千: 'ハッセン', ひとりぼっち: 'ヒトリボッチ', 一人ぼっち: 'ヒトリボッチ', 独りぼっち: 'ヒトリボッチ', てたん: 'テタン', でたん: 'デタン',
}).sort((a, b) => b[0].length - a[0].length);
const STEM = { 違: 'チガ' }; // 違く, which no dictionary has
const ALONE = { ...STEM, もう一度: 'モー イチド', 何もかも: 'ナニモ カモ', っていう: 'ッテ イウ', という: 'ト イウ', 傍: 'ソバ', 身体: 'カラダ', 掌: 'テノヒラ', 何処: 'ドコ', 何時か: 'イツカ', 何故: 'ナゼ', 貴女: 'アナタ', 貴方: 'アナタ', 貴男: 'アナタ', 此処: 'ココ', 其処: 'ソコ', 嗚呼: 'アー', 噫: 'アー', 瞬き: 'マバタキ', 刹那: 'セツナ', 私: 'ワタシ', 頬: 'ホホ', 灯: 'ヒ', 欠片: 'カケラ', 明日: 'アシタ', 昨日: 'キノー', 水面: 'ミナモ', 春風: 'ハルカゼ', 出口: 'デグチ', 後: 'アト', 易々: 'ヤスヤス',
  勝っ: 'カッ', 被っ: 'カブッ', 弾け: 'ハジケ', 叩け: 'タタケ', 本当に: 'ホントー ニ', 時には: 'トキ ニ ワ' };
// Characters the dictionary lacks, by the ordinary ones that sound the same; and 2人, which is futari.
const ORDINARY = [[/(?<!\d)1人/g, '一人'], [/(?<!\d)2人/g, '二人'], [/(?<!黄)昏(?=[いくきか])/g, '暗'], [/嗤/g, '笑'], [/憑(?=[いかきくけっ])/g, '付'], [/泪/g, '涙'], [/哭(?=[いかきくけ])/g, '泣'], [/肚/g, '腹'], [/仄暗/g, 'ほの暗'], [/彷徨(?=[わいうえっ])/g, 'さまよ']];

const verbal = t => ['動詞', '形容詞'].includes(t.pos) || (t.pos === '助動詞' && !copula(t));
const copula = t => t.pos === '助動詞' && (/^特殊・(ダ|デス)$/.test(t.conjugated_type) || t.basic_form === 'らしい');
const SHORT = ['てる', 'でる', 'てく', 'でく', 'とく', 'どく', 'ちゃう', 'じゃう', 'ちまう', 'じまう', 'なさる', 'たげる', 'てける']; // te iru, te shimau … run together

/** 君 is "kun" after a name and "kimi" everywhere else. */
const called = (p, t) => t.surface_form === '君' && t.pos_detail_1 === '接尾' && p?.pos_detail_1 === '固有名詞';

/** Whether `t` is written on to the word before it. */
function joins(p, t) {
  const kind = t.pos_detail_1, s = t.surface_form, not = /^な(い|く|かっ|きゃ|けれ|くっ|かろ)$/.test(p.surface_form);
  if (p.pos === '接頭詞' || STEM[p.surface_form]) return true;
  if ((/[っッ]$/.test(p.surface_form) && /^[とてたァ-ヺ]/.test(s)) || /^[ぁぃぅぇぉゃゅょァィゥェォャュョー]/.test(s) || /^[てで]たん$/.test(s)) return true; // gyutto, guddobai
  if ((p.pos === '動詞' || p.surface_form === 'ん') && /ん$/.test(p.surface_form) && /^な(い|く|かっ|きゃ)/.test(s)) return true; // wakannai
  if (/^ら(しい|しく|し|しかっ)$/.test(p.surface_form) && /^(ない|なく|なかっ|さ|て|た)$/.test(s)) return true;
  if (s === 'か' && /^(誰|だれ|何|なに|どこ|何処|いつ)$/.test(p.surface_form)) return true;
  if (t.pos === '助動詞') return copula(t) ? /^(ん|[てで]たん)$/.test(p.surface_form) : verbal(p) || (s === 'う' && copula(p)) || (/^特殊・(タ|マス)$/.test(t.conjugated_type) || s === 'う' || s === 'ん');
  if (t.pos === '動詞') return kind === '接尾' || (kind === '非自立' && SHORT.includes(t.basic_form));
  if (t.pos === '形容詞') return kind === '接尾' || (kind === '非自立' && /^(やす|にく|づら|がた)/.test(s));
  if (t.pos === '助詞') return (kind === '接続助詞' && verbal(p) && /^(て|で|ても|でも|ちゃ|じゃ|ば|つつ|ながら)$/.test(s)) || (/^(たり|だり)$/.test(s) && verbal(p)) || (s === 'で' && not);
  if (t.surface_form === '君') return called(p, t);
  if (t.pos === '名詞') return kind === '接尾' || (kind === '数' && p.pos_detail_1 === '数') || (s === 'ん' && kind === '非自立');
  return false;
}

/** How a word sounds, in kana; null for one the dictionary doesn't know. */
function sound(t, next, before) {
  const s = t.surface_form;
  if (ALONE[s]) return ALONE[s];
  if (t.pos === '助動詞' && /^よ?う$/.test(s)) return s === 'う' ? 'ー' : 'ヨー'; // odorō, tabeyō
  if (s === '側' && /^[にで]$/.test(next?.surface_form ?? '')) return 'ソバ';
  if (s === '他' && /^[のにで]$/.test(next?.surface_form ?? '')) return 'ホカ';
  if (s === '君') return called(before, t) ? 'クン' : 'キミ';
  if (/^[ァ-ヺー]+$/.test(s)) return s; // written as it sounds
  const p = t.pronunciation && t.pronunciation !== '*'
    ? t.pronunciation.replace(/([イキシチニヒミリギジビピ])ー/g, '$1イ').replace(/(?<=.)ワ$/, m => (/は$/.test(s) && !/^(では|こん(にち|ばん)は)$/.test(s) ? ' ワ' : m)) : null;
  if (p) return /[いう言云]/.test(s) ? p.replace(/ユ[ウー]$/, m => (/イウ$/.test(t.reading) ? 'イウ' : m)) : p;
  return /^[ぁ-ゖァ-ヺー]+$/.test(s) ? s : null;
}

/** One stretch of Japanese in Latin letters. `cut(text)` gives Kuromoji's words. */
export function readJapanese(text, cut) {
  const words = [];
  const list = cut(ORDINARY.reduce((s, [from, to]) => s.replace(from, to), text));
  for (let i = 0; i < list.length;) {
    // Words that are only said right together.
    const rest = list.slice(i, i + 4).map(t => t.surface_form);
    let n = 0, kana = null;
    for (const [w, k] of TOGETHER) for (let len = 1, s = ''; len <= rest.length && !n; len++) { s += rest[len - 1]; if (s === w) { n = len; kana = k; } }
    const t = n ? { ...list[i + n - 1], surface_form: rest.slice(0, n).join(''), pos: '名詞', pos_detail_1: list[i + n - 1].pos_detail_1 === '数' ? '数' : '一般' } : list[i];
    kana ??= sound(t, list[i + 1], list[i - 1]);
    // A character the dictionary lacks: read its parts one by one.
    if (kana === null) kana = [...t.surface_form].map(c => { const one = cut(c)[0]; return (one && sound(one)) ?? c; }).join('');
    const before = i ? words.at(-1) : null;
    if (before && joins(before.last, t)) { before.kana += kana; before.last = t; } else words.push({ kana, last: t });
    i += n || 1;
  }
  return words.map(w => kanaToLatin(w.kana)).filter(Boolean).join(' ').replace(/(\d)(?=[^\d\s])/g, '$1 ');
}

/** 宇宙(そら): the singer says what stands in the brackets. Gives the text with that kana in place of the characters. */
export const sungReading = text => text.replace(/([\p{Script=Han}々]+)[(（]([ぁ-ゖー]+)[)）]/gu, (all, han, kana) => (kana.length <= han.length * 4 ? ` ${kana} ` : all));
