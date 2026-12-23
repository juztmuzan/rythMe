// Lyrics: the best version out of several sources (lyric-sources.mjs), word-level timing,
// and translation (MyMemory, free and keyless).
import anyAscii from 'any-ascii';
import { ROUNDS, byKey, byWords } from './lyric-sources.mjs';
import { describe, fits } from './lyric-match.mjs';

/**
 * Parse LRC text into lines with optional per-word timing.
 * Supports enhanced LRC (<mm:ss.xx> before words). Lines without word
 * timing get words spread over the line by character length.
 */
export function parseLrc(raw) {
  const lines = [];
  for (const row of raw.split(/\r?\n/)) {
    const stamps = [...row.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!stamps.length) continue;
    let body = row.replace(/\[[^\]]*\]/g, '');
    const voice = /^\s*v(\d+)\s*:\s*/.exec(body); // which singer, where the source tells
    if (voice) body = body.slice(voice[0].length);
    // Enhanced LRC word timing: a <mm:ss.xx> stamp sits before each word, and some
    // sources stamp every syllable (<t>CAS<t>KET) — merge fragments back into whole
    // words at whitespace, giving each word its first fragment's time. Any text before
    // the first stamp (e.g. a leading "v1:" section tag) is outside the stamps, so it
    // stays out of the words and out of the text built from them.
    const words = [];
    const re = /<(\d+):(\d+(?:\.\d+)?)>([^<]*)/g;
    let m, cur = null;
    while ((m = re.exec(body))) {
      if (!m[3]) continue;
      const t = Number(m[1]) * 60 + Number(m[2]);
      for (const p of m[3].split(/(\s+)/)) {
        if (!p) continue;
        if (/\s/.test(p)) { if (cur) { words.push(cur); cur = null; } }
        else if (cur) cur.text += p;
        else cur = { time: t, text: p };
      }
    }
    if (cur) words.push(cur);
    const text = words.length ? words.map(w => w.text).join(' ')
      : body.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    for (const s of stamps) lines.push({ time: Number(s[1]) * 60 + Number(s[2]), text, words: words.length ? words : null, ...(voice && { voice: Number(voice[1]) }) });
  }
  lines.sort((a, b) => a.time - b.time);
  // Fill in word timing where the source only had line timing.
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const end = Math.min(lines[i + 1]?.time ?? l.time + 6, l.time + Math.max(2, l.text.length * 0.12));
    l.end = end;
    if (l.words || !l.text) { l.words ??= []; continue; }
    const parts = l.text.split(' ');
    const total = parts.reduce((n, w) => n + w.length + 1, 0);
    let t = l.time;
    l.words = parts.map(w => {
      const word = { time: t, text: w };
      t += ((w.length + 1) / total) * (end - l.time);
      return word;
    });
    l.estimated = true;
  }
  return lines;
}

const ORDER = ROUNDS.flatMap(Object.keys);
const lastStamp = raw => [...raw.matchAll(/^\[(\d+):(\d+(?:\.\d+)?)\]/gm)].reduce((n, m) => Math.max(n, m[1] * 60 + Number(m[2])), 0);

/** 0: in time with the song. 1: nearly. 2: words only. 3: timed for another version, or maybe another song. */
function tier(c) {
  if (c.loose) return 3;
  return !c.synced ? 2 : c.durationDiff <= 4 ? 0 : c.durationDiff <= 10 ? 1 : 3;
}
export const byFit = (a, b) => tier(a) - tier(b) || !!b.own - !!a.own || !!b.word - !!a.word
  || Math.round(a.durationDiff) - Math.round(b.durationDiff) || ORDER.indexOf(a.source) - ORDER.indexOf(b.source);

const kept = new Map(); // what each source answered this session, so nothing is asked twice
/** One source's versions for a song. [] when it has none or can't be reached. */
async function ask(name, source, song) {
  const id = JSON.stringify([name, song.id, song.title, song.artist, song.duration]);
  if (!kept.has(id)) {
    if (kept.size > 600) kept.clear();
    const p = source(song);
    p.catch(() => kept.delete(id)); // a failure isn't an answer: ask again next time
    kept.set(id, p);
  }
  let hits;
  try { hits = await kept.get(id); } catch (e) { console.error('lyrics:', name, String(e.cause?.code ?? e.message).slice(0, 120)); return []; }
  return hits.filter(h => h?.raw?.trim()).map(h => {
    const fit = fits(song, h), late = h.synced && song.duration && lastStamp(h.raw) > song.duration + 5;
    return {
      key: h.key, source: h.source, synced: h.synced, word: h.word, raw: h.raw, loose: fit === null,
      label: h.note ?? `${h.title} — ${h.artist}${h.album ? ` (${h.album})` : ''}`,
      durationDiff: !h.synced && !h.duration ? 99 : late ? 60 : h.duration && song.duration ? Math.abs(h.duration - song.duration) : h.synced && song.duration ? 4 : 5,
    };
  });
}
const unique = list => { const seen = new Set(); return list.sort(byFit).filter(c => !seen.has(c.key) && seen.add(c.key)); };
const roundFor = (round, muted) => Object.entries(round).filter(([name]) => !muted.includes(name.replace(' (luas)', '')));

/** All versions we can find, best match first. `own` are versions we already have (from the file). */
export async function candidates(track, muted = [], own = []) {
  const song = describe(track);
  // One slow source shouldn't hold up the list; its answer is kept for next time.
  const late = new Promise(r => setTimeout(r, 9000, []));
  const found = await Promise.all(ROUNDS.flatMap(r => roundFor(r, muted)).map(([name, source]) => Promise.race([ask(name, source, song), late])));
  const from = {}; // five of each source is plenty to choose from
  return unique([...own, ...found.flat()]).filter(c => (from[c.source] = (from[c.source] ?? 0) + 1) <= 5);
}

/** The best version, asking no more sources than needed. */
export async function best(track, muted = [], own = []) {
  const song = describe(track);
  let list = unique([...own]);
  for (const [i, round] of ROUNDS.entries()) {
    if (list[0] && tier(list[0]) === 0) break;
    const asks = roundFor(round, muted).map(([name, source]) => ask(name, source, song).then(l => { list = unique([...list, ...l]); return l; }));
    // The first round is waited for in full (word timing may come second); later ones only until something fits.
    await (i ? Promise.race([Promise.all(asks), ...asks.map(p => p.then(l => (l.some(c => tier(c) === 0) ? l : new Promise(() => {}))))]) : Promise.all(asks));
  }
  const top = list[0];
  // Timing made for another version would run away from the song: show only its words. It can still be picked by hand.
  return top?.synced && tier(top) === 3 ? { ...top, synced: false, raw: parseLrc(top.raw).map(l => l.text).join('\n') } : top;
}

export function toLyrics(c) {
  if (!c) return { key: '', source: '', synced: [], plain: '' };
  return c.synced
    ? { key: c.key, source: c.source, label: c.label, synced: parseLrc(c.raw), plain: '' }
    : { key: c.key, source: c.source, label: c.label, synced: [], plain: c.raw };
}

/** One version by its key, so a version picked earlier or found by hand loads directly. */
export async function getById(key) {
  const h = await byKey(key).catch(() => null);
  return h ? toLyrics({ label: h.title ? `${h.title} — ${h.artist}` : h.source, ...h }) : null;
}

/** Free-text lyric search ("Cari dengan kata lain"). */
export async function search(query) {
  const seen = new Set();
  return (await byWords(query)).filter(h => !seen.has(h.key) && seen.add(h.key))
    .map(h => ({ key: h.key, source: h.source, label: `${h.title} — ${h.artist}${h.album ? ` (${h.album})` : ''}`, synced: h.synced, word: h.word, durationDiff: 99, raw: h.raw }))
    .sort((a, b) => b.synced - a.synced);
}

// Japanese romaji via Kuromoji IPADIC + Hepburn (kuromoji getReading()
// → katakana → Hepburn table, particles は→wa へ→e を→o, spaced output).
let kuro, kuroReady;
async function romajiJa(lines) {
  if (!kuro) {
    const Kuroshiro = (await import('kuroshiro')).default;
    const KuromojiAnalyzer = (await import('kuroshiro-analyzer-kuromoji')).default;
    kuro = new Kuroshiro();
    kuroReady = kuro.init(new KuromojiAnalyzer());
  }
  await kuroReady;
  return Promise.all(lines.map(l => (l ? kuro.convert(l, { to: 'romaji', mode: 'spaced', romajiSystem: 'hepburn' }) : Promise.resolve(''))));
}

// any-ascii mashes CJK/Hangul syllables into CamelCase with no spaces; split and tidy them.
const aa = s => anyAscii(String(s ?? '')).replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, '$1 $2').replace(/\s{2,}/g, ' ').trim().toLowerCase();

// Mandarin pinyin (spaced, with tone marks).
let pinyinFn;
async function pinyinZh(lines) {
  pinyinFn ??= (await import('pinyin-pro')).pinyin;
  return lines.map(l => (l ? pinyinFn(l, { toneType: 'symbol', nonZh: 'consecutive' }) : ''));
}

/** Romanize lines to the Latin alphabet ("Huruf Latin"), offline.
 *  Japanese (kana) → Kuromoji+Hepburn; Chinese (Han) → pinyin; other scripts → any-ascii. */
export async function romanize(lines) {
  const arr = lines.map(l => String(l ?? ''));
  const hasKana = arr.some(l => /[\u3040-\u30ff]/.test(l));
  const hasHan = arr.some(l => /[\u3400-\u9fff\uf900-\ufaff]/.test(l));
  if (hasKana) {
    try {
      const ja = await romajiJa(arr);
      return ja.map((r, i) => {
        const clean = (r || '').replace(/\s{2,}/g, ' ').trim();
        if (!clean) return aa(arr[i]);
        // Anything still non-Latin (e.g. a stray Korean line) gets transliterated too.
        return /[^\u0000-\u024F\s]/.test(clean) ? aa(arr[i]) : clean;
      });
    } catch { /* fall back below */ }
  } else if (hasHan) {
    try {
      const zh = await pinyinZh(arr);
      return zh.map((r, i) => (r && r.trim()) ? r.replace(/\s{2,}/g, ' ').trim() : aa(arr[i]));
    } catch { /* fall back below */ }
  }
  return arr.map(l => aa(l));
}

/** Translate lines (keeps line breaks). Chunks requests to MyMemory's 500 char limit. */
export async function translate(lines, target = 'id') {
  const out = [];
  let chunk = [];
  const flush = async () => {
    if (!chunk.length) return;
    const q = chunk.join('\n');
    const r = await fetch('https://api.mymemory.translated.net/get?' + new URLSearchParams({ q, langpair: `Autodetect|${target}` }));
    const j = await r.json();
    const parts = String(j.responseData?.translatedText ?? '').split('\n');
    // If the service merged lines, fall back to one request per line.
    if (parts.length !== chunk.length) {
      for (const line of chunk) {
        const r1 = await fetch('https://api.mymemory.translated.net/get?' + new URLSearchParams({ q: line, langpair: `Autodetect|${target}` }));
        out.push(String((await r1.json()).responseData?.translatedText ?? ''));
      }
    } else out.push(...parts);
    chunk = [];
  };
  for (const line of lines) {
    const text = line.trim() || '♪';
    if ((chunk.join('\n') + '\n' + text).length > 450) await flush();
    chunk.push(text);
  }
  await flush();
  return out.map(s => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
}
