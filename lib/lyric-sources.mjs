// The places lyrics come from. Each source takes a described song (lyric-match.mjs) and returns
// [{ key, source, title, artist, album, duration, synced, word, raw }]; raw is LRC when synced (with
// <mm:ss.xx> before each word when word is true), else plain text. None needs an
// account or a key; they only get the song's title, artist and length.
import { fits } from './lyric-match.mjs';
import { lyricsYT, match } from './youtube.mjs';
import { say } from './i18n.mjs';

const UA = 'rythMe/2.0 (desktop music player)';
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** At most `burst` requests at once, then one every `every` ms. Gives up when the queue gets long. */
function pace(burst, every) {
  let left = burst, at = Date.now();
  return async () => {
    const now = Date.now();
    left = Math.min(burst, left + (now - at) / every); at = now;
    const wait = left >= 1 ? 0 : (1 - left) * every;
    if (wait > 8000) throw new Error(say('terlalu banyak permintaan'));
    left--;
    if (wait) await sleep(wait);
  };
}
const PACE = { 'lrclib.net': pace(4, 400), 'api.zarz.moe': pace(6, 2400), 'itunes.apple.com': pace(10, 3000) };

/** GET that waits and retries when a service is busy. null when it has nothing; throws when it failed. */
async function get(url, params = {}, type = 'json') {
  const u = new URL(url);
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v);
  for (let tries = 0; ; tries++) {
    await PACE[u.host]?.();
    const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(9000) });
    if (r.ok) return r[type]();
    // BetterLyrics answers 401 for songs it has not stored yet: those are for key holders only.
    if (r.status === 404 || (r.status === 401 && u.host === 'api.betterlyrics.org')) return null;
    if (![429, 503].includes(r.status) || tries > 1) throw new Error(`${u.host}: HTTP ${r.status}`);
    await sleep(Math.min(4000, (Number(r.headers.get('retry-after')) || 1) * 1000 + 200));
  }
}

// ---- Formats ---------------------------------------------------------------------------------
const stamp = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(3).padStart(6, '0')}`;
const seconds = t => (t ? String(t).replace(/s$/, '').split(':').reduce((n, p) => n * 60 + Number(p), 0) : NaN);
const plainText = s => s.replace(/&#x([\da-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;|&gt;/g, '').replace(/&amp;/g, '&');
const attr = (tag, name) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1];

/** Apple-style TTML -> { raw, synced, word, duration }. Backing vocals are left out unless they are the whole line. */
export function fromTtml(ttml) {
  const body = ttml.slice(Math.max(0, ttml.search(/<body\b/)));
  const lines = [], voices = new Set();
  for (const [, tag, inner] of body.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/g)) {
    const at = seconds(attr(tag, 'begin')), voice = attr(tag, 'ttm:agent') ?? '';
    const out = { main: '', back: '' }, open = [];
    let word = false;
    for (const [, close, name, rest, text] of inner.matchAll(/<(\/?)([\w:]+)([^>]*)>|([^<]+)/g)) {
      if (name) {
        if (close) open.pop();
        else if (/^br\b/.test(name)) out.main += ' ';
        else if (!rest.endsWith('/')) {
          const role = attr(rest, 'ttm:role') ?? '', up = open.at(-1);
          open.push({ back: up?.back || role === 'x-bg', skip: up?.skip || /x-(?:translation|roman)/.test(role), begin: seconds(attr(rest, 'begin')) });
        }
        continue;
      }
      const s = open.at(-1), to = s?.back ? 'back' : 'main';
      if (s?.skip) continue;
      const t = plainText(text).replace(/\s+/g, ' ');
      if (s && t.trim() && Number.isFinite(s.begin)) { out[to] += `<${stamp(s.begin)}>`; s.begin = NaN; word = true; }
      out[to] += t;
    }
    const text = (out.main.trim() || out.back.trim()).replace(/ +/g, ' ');
    if (!text) continue;
    if (voice) voices.add(voice);
    lines.push({ at, text, word, voice });
  }
  const synced = lines.length > 0 && lines.every(l => Number.isFinite(l.at)), order = [...voices];
  return {
    synced, word: synced && lines.some(l => (l.text.match(/</g) ?? []).length > 1), duration: seconds(attr(/<body\b([^>]*)>/.exec(body)?.[1] ?? '', 'dur')) || 0,
    raw: lines.map(l => (synced ? `[${stamp(l.at)}]${order.length > 1 ? `v${order.indexOf(l.voice) + 1}:` : ''}${l.text}` : l.text.replace(/<[^>]*>/g, ''))).join('\n'),
  };
}

/** "Frank Nobel/Lavinia Hope/Riley Smith" or "Written by: …" before the first sung line. */
const credits = t => /^[^/]+(?:\/[^/]+){2,}$/.test(t) || /^(?:lyrics|composed|written|produced|arranged)(?: by)?\s*[:：]|^(?:作?词|作?曲|编曲|制作人)\s*[:：]/i.test(t);

/** KuGou opens with the title and the credits as if they were sung. */
export function tidyKugou(lrc) {
  const rows = lrc.replace(/^\uFEFF/, '').split(/\r?\n/).filter(r => /^\[\d+:\d/.test(r)), text = r => r.replace(/^(?:\[[^\]]*\])+/, '').trim();
  if (rows.some(r => /纯音乐|没有填词|暂无歌词/.test(r))) return '';
  let i = 0;
  while (i < rows.length && i < 12 && (!text(rows[i]) || (i === 0 && / - /.test(text(rows[i]))) || /^[^:：]{1,40}[:：]\s*\S/.test(text(rows[i])))) i++;
  return rows.slice(i).filter(text).join('\n');
}

// ---- Sources ---------------------------------------------------------------------------------
const timed = raw => /^\[\d+:\d/m.test(raw);
function lrclibHit(h) {
  const raw = h.syncedLyrics || h.plainLyrics;
  return raw && { key: `lrclib:${h.id}`, source: 'LRCLIB', title: h.trackName, artist: h.artistName, album: h.albumName, duration: h.duration, synced: !!h.syncedLyrics, word: /<\d+:\d/.test(raw), raw };
}
async function lrclib(s) {
  const [exact, found] = await Promise.all([
    get('https://lrclib.net/api/get', { track_name: s.title, artist_name: s.artist, album_name: s.album, duration: Math.round(s.duration) }),
    get('https://lrclib.net/api/search', { track_name: s.title, artist_name: s.artist }),
  ]);
  return [exact, ...(found ?? [])].filter(Boolean).map(lrclibHit);
}
/** Other readings of the title, then the title alone; every hit still has to fit the song. */
async function lrclibWide(s) {
  const asks = [...s.readings.slice(1).map(r => `${r.title} ${r.artists[0] ?? ''}`), `${s.base} ${s.artist}`, s.base];
  for (const q of new Set(asks)) {
    const hits = ((await get('https://lrclib.net/api/search', { q })) ?? []).map(lrclibHit).filter(h => h && fits(s, h) !== null);
    if (hits.length) return hits;
  }
  return [];
}
async function better(s) {
  const d = await get('https://api.betterlyrics.org/getLyrics', { s: s.title, a: s.artist, d: Math.round(s.duration), al: s.album });
  // The answer doesn't say which song it is; the service matched title, artist and length itself.
  return d?.ttml ? [{ key: 'better', source: 'BetterLyrics', title: s.title, artist: s.artist, ...fromTtml(d.ttml) }] : [];
}
async function plus(s) {
  let d = null, failed;
  for (const host of ['lyricsplus.binimum.org', 'lyricsplus.prjktla.my.id']) {
    try { d = await get(`https://${host}/v2/lyrics/get`, { title: s.title, artist: s.artist, duration: Math.round(s.duration), album: s.album }); failed = null; break; } catch (e) { failed = e; }
  }
  if (failed) throw failed;
  if (!d?.lyrics?.length) return [];
  while (credits(d.lyrics[0]?.text?.trim() ?? '')) d.lyrics.shift();
  const voices = [...new Set(d.lyrics.map(l => l.element?.singer).filter(Boolean))];
  const synced = d.lyrics.some(l => l.time > 0), word = synced && d.lyrics.some(l => l.syllabus?.length > 1);
  const raw = d.lyrics.map(l => {
    const own = (l.syllabus ?? []).filter(w => !w.isBackground);
    const text = word && own.length ? own.map(w => `<${stamp(w.time / 1000)}>${w.text}`).join('').trim() : l.text;
    return synced ? `[${stamp(l.time / 1000)}]${voices.length > 1 ? `v${voices.indexOf(l.element?.singer) + 1}:` : ''}${text}` : l.text;
  }).join('\n');
  const m = d.metadata ?? {};
  return [{ key: 'plus', source: 'LyricsPlus', title: m.title || s.title, artist: m.artist || s.artist, album: m.album, duration: seconds(m.totalDuration) || 0, synced, word, raw }];
}
const red = async id => { const t = await get(`https://lrc.red/s/${id}.ttml`, {}, 'text'); return t && fromTtml(t); };
/** lrc.red files, found through BiniLyrics' or lrc.red's own search: open the closest hits only. */
async function openRed(s, source, hits) {
  const good = hits.map(h => ({ ...h, diff: fits(s, h) })).filter(h => h.diff !== null).sort((a, b) => a.diff - b.diff).slice(0, 2);
  return (await Promise.all(good.map(async ({ id, diff, ...h }) => { const l = await red(id); return l && { key: `red:${id}`, source, ...l, ...h }; }))).filter(Boolean);
}
async function bini(s) {
  const d = await get('https://lyrics-api.binimum.org/', { track: s.title, artist: s.artist, album: s.album, duration: Math.round(s.duration) });
  return openRed(s, 'BiniLyrics', (d?.results ?? []).filter(h => h.timing_type !== 'none' && /^[\w-]+$/.test(h.isrc ?? '')).map(h => ({ id: h.isrc, title: h.track_name, artist: h.artist_name, album: h.album_name, duration: h.duration })));
}
const redHits = async q => ((await get('https://lrc.red/search.json', { q }))?.hits ?? []).filter(h => /^[\w-]+$/.test(h.isrc ?? '')).map(h => ({ id: h.isrc, title: h.title, artist: h.artist, album: h.album, duration: h.duration }));
const lrcRed = async s => openRed(s, 'lrc.red', await redHits(`${s.base} ${s.artist}`));

const kugouHits = async (keyword, ms) => ((await get('https://lyrics.kugou.com/search', { ver: 1, man: 'yes', client: 'pc', keyword, duration: ms }))?.candidates ?? [])
  .map(h => ({ id: h.id, accesskey: h.accesskey, title: h.song, artist: h.singer, duration: h.duration / 1000 }));
async function kugouText(id, accesskey) {
  const d = await get('https://lyrics.kugou.com/download', { ver: 1, client: 'pc', id, accesskey, fmt: 'lrc', charset: 'utf8' });
  return d?.content ? tidyKugou(Buffer.from(d.content, 'base64').toString('utf8')) : '';
}
async function kugou(s) {
  const hits = (await kugouHits(`${s.artist} - ${s.base}`, Math.round(s.duration * 1000))).map(h => ({ ...h, diff: fits(s, h) })).filter(h => h.diff !== null).sort((a, b) => a.diff - b.diff);
  const h = hits[0], raw = h && await kugouText(h.id, h.accesskey);
  return raw ? [{ key: `kugou:${h.id}:${h.accesskey}`, source: 'KuGou', title: h.title, artist: h.artist, duration: h.duration, synced: true, word: false, raw }] : [];
}
async function unison(s) {
  const d = (await get('https://unison.boidu.dev/lyrics', { song: s.title, artist: s.artist, album: s.album, duration: Math.round(s.duration) }))?.data;
  if (!d?.lyrics) return [];
  const l = d.format === 'ttml' ? fromTtml(d.lyrics) : { raw: d.lyrics, synced: timed(d.lyrics), word: /<\d+:\d/.test(d.lyrics) };
  return [{ key: 'unison', source: 'Unison', title: d.song, artist: d.artist, album: d.album, ...l }];
}

// Zarz-LRC and Paxsenix go by Apple Music's song number, which Apple's open search gives.
const appleSeen = new Map();
async function apple(s) {
  const id = `${s.base}|${s.artist}|${s.duration}`;
  if (!appleSeen.has(id)) {
    const look = async country => ((await get('https://itunes.apple.com/search', { term: `${s.artist} ${s.base}`, country, media: 'music', entity: 'song', limit: 10 }))?.results ?? [])
      .map(r => ({ id: r.trackId, title: r.trackName, artist: r.artistName, album: r.collectionName, duration: r.trackTimeMillis / 1000 }))
      .map(h => ({ ...h, diff: fits(s, h) })).filter(h => h.diff !== null).sort((a, b) => a.diff - b.diff)[0] ?? null;
    // Japanese songs carry their own title only in the Japanese store.
    const p = look('ID').then(h => h ?? look(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(s.base) ? 'JP' : 'US'));
    p.catch(() => appleSeen.delete(id));
    if (appleSeen.size > 200) appleSeen.clear();
    appleSeen.set(id, p);
  }
  return appleSeen.get(id);
}
const appleKinds = {
  zarz: ['Zarz-LRC', id => get('https://api.zarz.moe/apple-music/lyrics', { id, v: 2 })],
  pax: ['Paxsenix', id => get('https://lyrics.paxsenix.org/apple-music/lyrics', { id })],
};
async function appleText(kind, id) {
  const d = await appleKinds[kind][1](id);
  if (d?.ttmlContent) return fromTtml(d.ttmlContent);
  const raw = d?.lrc || d?.plain;
  return raw && { raw, synced: timed(raw), word: false };
}
const fromApple = kind => async s => {
  const h = await apple(s), l = h && await appleText(kind, h.id);
  return l?.raw ? [{ key: `${kind}:${h.id}`, source: appleKinds[kind][0], ...l, title: h.title, artist: h.artist, album: h.album, duration: h.duration }] : [];
};

async function youtube(s) {
  // A file on this PC has no YouTube number: find the same song there first.
  const own = !s.id.startsWith('local:') && s.id, id = own || (await match(s.base, s.artist, s.duration))?.id;
  const l = id && await lyricsYT(id);
  return l?.plain ? [{ key: 'ytmusic', source: 'YouTube Music', title: s.title, artist: s.artist, note: l.source, synced: false, word: false, raw: l.plain }] : [];
}

/** Asked in rounds: the next round only when the one before has no lyric that fits. */
export const ROUNDS = [
  { BetterLyrics: better, LRCLIB: lrclib },
  { 'Zarz-LRC': fromApple('zarz'), LyricsPlus: plus, BiniLyrics: bini, 'lrc.red': lrcRed, KuGou: kugou, Unison: unison },
  { Paxsenix: fromApple('pax'), 'YouTube Music': youtube, 'LRCLIB (luas)': lrclibWide },
];

/** One version by its key, when the key alone is enough to find it again. */
export async function byKey(key) {
  const [kind, id, extra] = String(key).split(':');
  if (!id || !/^[\w-]+$/.test(id)) return null;
  if (kind === 'lrclib') { const h = await get(`https://lrclib.net/api/get/${id}`); return h && lrclibHit(h); }
  if (kind === 'red') { const l = await red(id); return l && { key, source: 'lrc.red', ...l }; }
  if (kind === 'kugou' && /^\w+$/.test(extra ?? '')) { const raw = await kugouText(id, extra); return raw ? { key, source: 'KuGou', synced: true, raw } : null; }
  if (appleKinds[kind]) { const l = await appleText(kind, id); return l?.raw ? { key, source: appleKinds[kind][0], ...l } : null; }
  return null;
}

/** "Cari dengan kata lain": LRCLIB, lrc.red and KuGou take free text. Text that isn't here yet is fetched by key. */
export async function byWords(q) {
  const lists = await Promise.allSettled([
    get('https://lrclib.net/api/search', { q }).then(l => (l ?? []).map(lrclibHit).filter(Boolean)),
    redHits(q).then(l => l.slice(0, 8).map(h => ({ key: `red:${h.id}`, source: 'lrc.red', ...h, synced: true, word: true, raw: '' }))),
    kugouHits(q).then(l => l.slice(0, 6).map(h => ({ key: `kugou:${h.id}:${h.accesskey}`, source: 'KuGou', ...h, synced: true, word: false, raw: '' }))),
  ]);
  return lists.flatMap(l => (l.status === 'fulfilled' ? l.value : []));
}
