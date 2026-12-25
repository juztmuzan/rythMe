// Other scripts in Latin letters, by rule: Korean as it is pronounced, Thai (RTGS, without tones), the scripts of India,
// Arabic and a few letters of Cyrillic and Greek that any-ascii writes differently from how they sound.
import anyAscii from 'any-ascii';

// ---- Korean (Revised Romanization, as sung) ----
const KO_FIRST = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
const KO_VOWEL = 'a ae ya yae eo e yeo ye o wa wae oe yo u wo we wi yu eu ui i'.split(' ');
const L = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', T = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';
const SPLIT = { ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ' };
const STOP = {}; // how a syllable can end
for (const [end, all] of Object.entries({ k: 'ㄱㄲㅋㄳㄺ', n: 'ㄴㄵㄶ', t: 'ㄷㅅㅆㅈㅊㅌㅎ', l: 'ㄹㄼㄽㄾㅀ', m: 'ㅁㄻ', p: 'ㅂㅍㅄㄿ', ng: 'ㅇ' })) for (const c of all) STOP[c] = end;
const NASAL = { k: 'ng', t: 'n', p: 'm' };

export function readKorean(word) {
  const said = word.replace(/꽃잎/g, '꼰닙').replace(/깻잎/g, '깬닙').replace(/나뭇잎/g, '나문닙');
  const all = [...said].map(c => { const n = c.charCodeAt(0) - 0xac00; return { l: L[Math.floor(n / 588)], v: Math.floor(n % 588 / 28), t: T[n % 28].trim() }; });
  let out = '';
  all.forEach((a, i) => {
    const b = all[i + 1];
    let end = '';
    if (a.t && b) {
      let [stay, move] = SPLIT[a.t] ?? ['', a.t];
      if (b.l === 'ㅇ' && a.t !== 'ㅇ') { // the end moves on to a vowel; ㅎ falls silent
        if (move === 'ㅎ') { move = stay; stay = ''; }
        if (move) b.l = b.v === 20 && (move === 'ㄷ' || move === 'ㅌ') ? { ㄷ: 'ㅈ', ㅌ: 'ㅊ' }[move] : (move === 'ㅅ' && stay ? 'ㅆ' : move);
        if (stay && move === 'ㅅ') b.l = 'ㅅ';
        a.t = stay;
      } else if (move === 'ㅎ' && 'ㄱㄷㅈ'.includes(b.l)) { b.l = { ㄱ: 'ㅋ', ㄷ: 'ㅌ', ㅈ: 'ㅊ' }[b.l]; a.t = stay; }
      else if (move === 'ㅎ' && b.l === 'ㅅ') { b.l = 'ㅆ'; a.t = stay; }
      else if (b.l === 'ㅎ' && move === 'ㅈ') { b.l = 'ㅊ'; a.t = stay; }
      else if (b.l === 'ㅎ' && 'ㄷㅌ'.includes(move) && b.v === 20) { b.l = 'ㅊ'; a.t = stay; }
      if (a.t) {
        end = STOP[a.t];
        if ('ㄴㅁ'.includes(b.l)) end = NASAL[end] ?? end;
        else if (b.l === 'ㄹ' && NASAL[end]) { end = NASAL[end]; b.l = 'ㄴ'; }
        else if (b.l === 'ㄹ' && (end === 'm' || end === 'ng')) b.l = 'ㄴ';
        if ((end === 'n' && b.l === 'ㄹ') || (end === 'l' && 'ㄴㄹ'.includes(b.l))) { end = 'l'; b.l = 'll'; }
      }
    } else if (a.t) end = STOP[a.t];
    out += (a.l === 'll' ? 'l' : KO_FIRST[L.indexOf(a.l)]) + KO_VOWEL[a.v] + end;
  });
  return out;
}

// ---- Thai ----
const TH_FIRST = {}, TH_LAST = {};
for (const [s, all] of Object.entries({ k: 'ก', kh: 'ขฃคฅฆ', ng: 'ง', ch: 'จฉชฌ', s: 'ซศษส', y: 'ญย', d: 'ฎด', t: 'ฏต', th: 'ฐฑฒถทธ', n: 'ณน', b: 'บ', p: 'ป', ph: 'ผพภ', f: 'ฝฟ', m: 'ม', r: 'ร', l: 'ลฬ', w: 'ว', h: 'หฮ', '': 'อ' })) for (const c of all) TH_FIRST[c] = s;
for (const [s, all] of Object.entries({ k: 'กขคฆ', ng: 'ง', t: 'จชซฎฏฐฑฒดตถทธศษส', n: 'ญณนรลฬ', p: 'บปพฟภ', m: 'ม', i: 'ย', o: 'ว' })) for (const c of all) TH_LAST[c] = s;
const I = '(?<i>[กขคพปผ][รล]|[กขค]ว|ตร|[บดฟ][รล]|ทร|สร|ศร|จร|ห[งญนมยรลว]|อย(?=[ูา])|[ก-ฮ])', AFTER = '(?![ะัาำิีึืุู็ฺ])', F = `(?:(?<f>[กขคฆงจชซฎฏฐฑฒดตถทธศษสญณนรลฬบปพฟภมยว])${AFTER})?`;
const SYLLABLES = [[`เ${I}ียะ?${F}`, 'ia'], [`เ${I}ือะ?${F}`, 'uea'], [`${I}ัวะ?`, 'ua'], [`เ${I}าะ`, 'o'], [`เ${I}า`, 'ao'], [`เ${I}ิ${F}`, 'oe'], [`เ${I}อะ?${F}`, 'oe'], [`เ${I}ย${AFTER}`, 'oei'],
  [`เ${I}็?${F}`, 'e'], [`เ${I}ะ`, 'e'], [`แ${I}็?${F}`, 'ae'], [`แ${I}ะ`, 'ae'], [`โ${I}${F}`, 'o'], [`โ${I}ะ`, 'o'], [`[ไใ]${I}ย?${AFTER}`, 'ai'], [`${I}ำ`, 'am'],
  [`${I}ั${F}`, 'a'], [`${I}ะ`, 'a'], [`${I}า${F}`, 'a'], [`${I}[ิี]${F}`, 'i'], [`${I}ือ?${F}`, 'ue'], [`${I}ึ${F}`, 'ue'], [`${I}[ุู]${F}`, 'u'], [`${I}รร(?=[ก-ฮ]${AFTER})${F}`, 'a'], [`${I}รร`, 'an'],
  [`${I}ว(?=[ก-ฮ]${AFTER})${F}`, 'ua', .1], [`${I}็?อ${AFTER}${F}`, 'o'], [`${I}(?=[ก-ฮ]${AFTER})${F}`, 'o', .5], [`${I}${AFTER}`, 'a', 1.2], ['ฤ', 'rue'],
].map(([p, v, cost = 0]) => [new RegExp(p, 'y'), v, cost]);
const TH_KNOWN = { ก็: 'ko', จริง: 'ching', จริงๆ: 'ching ching', เหตุ: 'het', ชาติ: 'chat', สามารถ: 'samat', พิเศษ: 'phiset', ผล: 'phon', เท่าไร: 'thaorai', เพชร: 'phet', บาตร: 'bat', มิตร: 'mit', สมุทร: 'samut', เกียรติ: 'kiat', ธรรมดา: 'thammada' };
const thFirst = i => (/^(ทร|สร|ศร)$/.test(i) ? 's' : i === 'จร' ? 'ch' : i.length > 1 && i[0] === 'ห' ? TH_FIRST[i[1]] : i.length > 1 && i[0] === 'อ' ? 'y' : [...i].map(c => TH_FIRST[c]).join(''));

function thaiWord(word) {
  if (TH_KNOWN[word]) return TH_KNOWN[word];
  const w = word.replace(/[ก-ฮ][ิุ]?์/g, '').replace(/[่้๊๋]/g, '');
  // The way through the word with the fewest and most ordinary syllables.
  const best = [[0, '']];
  for (let at = 0; at < w.length; at++) {
    if (!best[at]) continue;
    for (const [re, vowel, extra] of SYLLABLES) {
      re.lastIndex = at;
      const m = re.exec(w);
      if (!m) continue;
      const { i = '', f } = m.groups ?? {}, end = f ? TH_LAST[f] : '', to = at + m[0].length;
      const cost = best[at][0] + 1 + extra + (i === 'หว' && vowel === 'o' ? 1 : 0) + (i === 'อ' && at ? .8 : 0);
      const text = best[at][1] + thFirst(i) + vowel + (end === 'i' && /i$/.test(vowel) ? '' : end);
      if (!best[to] || cost < best[to][0]) best[to] = [cost, text];
      if (f && (!best[to - 1] || cost + .3 < best[to - 1][0]) && !['ua', 'o', 'a'].includes(vowel)) best[to - 1] = [cost + .3, best[at][1] + thFirst(i) + vowel];
    }
  }
  return best[w.length]?.[1] ?? anyAscii(word);
}
let thaiCut;
export function readThai(text) {
  thaiCut ??= new Intl.Segmenter('th', { granularity: 'word' });
  const words = [];
  for (const { segment } of thaiCut.segment(text.replace(/ํา/g, 'ำ'))) { if (segment === 'ๆ') { if (words.length) words.push(words.at(-1)); } else words.push(/[ๆ]$/.test(segment) ? `${thaiWord(segment.slice(0, -1))} ${thaiWord(segment.slice(0, -1))}` : thaiWord(segment)); }
  return words.join(' ');
}

// ---- India: Devanagari, Bengali, Gurmukhi, Gujarati, Oriya, Tamil, Telugu, Kannada, Malayalam ----
// Their blocks share one layout. A consonant carries an "a" of its own unless a sign says otherwise; the languages of the north drop it at the end.
const DOTTED = { d: 'r', dh: 'rh', j: 'z', ph: 'f', k: 'q' };
export function readIndic(word) {
  const block = word.codePointAt(0) >> 7, north = block < 0x17, own = block === 0x13 ? 'o' : 'a'; // 0x12 Devanagari … 0x1A Malayalam
  const parts = []; // [consonants, vowel, whether the vowel is the unwritten one]
  for (const c of word) {
    const at = c.codePointAt(0) & 0x7f;
    if (at === 0x3c && parts.length) { parts.at(-1)[0] = DOTTED[parts.at(-1)[0]] ?? parts.at(-1)[0]; continue; } // a dot under the letter
    if ((at >= 0x15 && at <= 0x39) || (at >= 0x58 && at <= 0x5f)) parts.push([c === 'த' ? 'th' : anyAscii(c).toLowerCase(), own, true]);
    else if (at >= 0x3e && at <= 0x4c && parts.length) parts.splice(-1, 1, [parts.at(-1)[0], anyAscii(c).toLowerCase(), false]);
    else if (at === 0x4d && parts.length) parts.splice(-1, 1, [parts.at(-1)[0], '', false]);
    else parts.push(['', anyAscii(c).toLowerCase(), false]);
  }
  if (north) for (let i = parts.length - 1; i > 0; i--) {
    const [, , bare] = parts[i], next = parts[i + 1], before = parts[i - 1];
    if (bare && (!next || (next[0] && next[1] && before[1]))) parts[i] = [parts[i][0], '', false];
  }
  return parts.map(([c, v]) => c + v).join('');
}

// ---- Arabic, Cyrillic, Greek and the rest ----
const ARABIC = { ا: 'a', أ: 'a', إ: 'i', آ: 'aa', ٱ: 'a', ى: 'a', ة: 'a', ء: "'", ؤ: "u'", ئ: "i'", ع: "'", و: 'u', ي: 'i', 'ی': 'i', 'َ': 'a', 'ُ': 'u', 'ِ': 'i', 'ْ': '', 'ً': 'an', 'ٌ': 'un', 'ٍ': 'in' };
export function readArabic(word) {
  const w = word.replace(/^ال/, 'اَل').replace(/(.)ّ/g, '$1$1');
  return [...w].map((c, i) => ((c === 'و' || c === 'ي' || c === 'ی') && (i === 0 || /[اأآىوي]/.test(w[i + 1] ?? '')) ? (c === 'و' ? 'w' : 'y') : ARABIC[c] ?? anyAscii(c))).join('').replace(/^aa(?=l)/, 'a');
}
const UKRAINIAN = { и: 'y', г: 'h', ґ: 'g', й: 'i', И: 'Y', Г: 'H', Ґ: 'G' };
/** `ukrainian`: the lyrics have a letter only Ukrainian has, so its и and г are meant. */
export function readOther(word, ukrainian) {
  if (/\p{Script=Cyrillic}/u.test(word)) return anyAscii((ukrainian ? word.replace(/[игґй]/gi, c => UKRAINIAN[c] ?? c) : word).replace(/[ьъЬЪ]/g, '').replace(/ый(?!\p{L})/gu, 'y')).trim();
  if (/\p{Script=Greek}/u.test(word)) return anyAscii(word.normalize('NFC').replace(/ο[υύ]/g, 'u').replace(/Ο[υύΥ]/g, 'U').replace(/μπ/g, 'b').replace(/ντ/g, 'd').replace(/([αεΑΕ])([υύ])(?=[θκξπστφχψ])/g, '$1f').replace(/([αεΑΕ])([υύ])/g, '$1v').replace(/[εο]ι|[εο]ί/g, 'i').replace(/α[ιί]/g, 'e'));
  return anyAscii(word).replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, '$1 $2');
}
