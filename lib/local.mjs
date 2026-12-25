// Music files on this PC: scan folders, read tags and covers, serve by id only.
import { readdir, stat, writeFile, mkdir } from 'node:fs/promises';
import { createReadStream, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { parseFile } from 'music-metadata';
import * as Decode from './decode.mjs';
import { songsIn } from '../renderer/js/folders.js';
import { say } from './i18n.mjs';

export const AUDIO_EXT = new Set(`
  mp3 mp2 mp1 mpga mpa  m4a m4b m4r aac adts  flac fla  ogg oga opus spx  webm weba mka
  wav wave w64 rf64 bwf  aif aiff aifc caf au snd voc  wma asf
  ape wv tta tak shn mpc mpp  dsf dff  ac3 eac3 ec3 dts dtshd thd truehd mlp
  amr awb 3ga ra oma aa3 at3 qoa`.trim().split(/\s+/).map(e => '.' + e));
const MIME = { '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav', '.webm': 'audio/webm' };
const LOSSLESS_EXT = new Set(['.flac', '.wav', '.alac']);

/** Audio-quality facts for the "Kualitas lagu ini" sheet, read from the file's own header. */
function audioQuality(fmt = {}, ext = '') {
  return {
    codec: fmt.codec || fmt.container || ext.replace('.', '').toUpperCase(), // "MPEG 1 Layer 3", "FLAC", "AAC"
    container: fmt.container || '',           // "MPEG", "FLAC", "WAVE"
    sampleRate: fmt.sampleRate || 0,          // Hz
    bitsPerSample: fmt.bitsPerSample || 0,    // bits per sample (lossless only)
    channels: fmt.numberOfChannels || 0,
    bitrate: Math.round(fmt.bitrate || 0),    // bits per second
    lossless: fmt.lossless ?? LOSSLESS_EXT.has(ext),
  };
}

const files = new Map(); // id -> absolute path (only indexed files are ever served)
export const fileOf = id => files.get(id);
export const idFor = p => 'local:' + createHash('sha1').update(path.resolve(p).toLowerCase()).digest('hex').slice(0, 16);

async function* walk(dir, depth = 0) {
  if (depth > 8) return;
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p, depth + 1);
    else if (AUDIO_EXT.has(path.extname(e.name).toLowerCase())) yield p;
  }
}

export async function describe(file, coverDir) {
  const id = idFor(file);
  files.set(id, file);
  let meta = {};
  try { meta = await parseFile(file, { duration: true, skipCovers: false }); } catch { /* unreadable tags */ }
  const c = { ...meta.common };
  if (!meta.format?.duration) { // a format the tag reader doesn't know
    const p = await Decode.probe(file);
    meta.format = { ...meta.format, duration: p.duration, codec: meta.format?.codec || p.codec, sampleRate: p.sampleRate, numberOfChannels: p.channels };
    for (const k of ['title', 'artist', 'album']) c[k] ||= p.tags[k];
    c.albumartist ||= p.tags.album_artist;
    c.genre ??= p.tags.genre;
    c.year ||= parseInt(p.tags.date, 10);
    c.track ??= { no: parseInt(p.tags.track, 10) };
  }
  let thumb = '';
  const pic = c.picture?.[0];
  if (pic && coverDir) {
    await mkdir(coverDir, { recursive: true });
    // Named after the picture: the songs of an album share one file.
    const name = createHash('sha1').update(pic.data).digest('hex').slice(0, 20) + (pic.format?.includes('png') ? '.png' : '.jpg');
    await writeFile(path.join(coverDir, name), pic.data, { flag: 'wx' }).catch(e => { if (e.code !== 'EEXIST') throw e; });
    thumb = `/covers/${name}`;
  }
  // music-metadata 13 names these albumArtist / trackNumber / genres; older versions albumartist / track.no / genre.
  const albumArtist = c.albumArtist ?? c.albumartist ?? '';
  const num = v => Number(v?.no ?? v) || 0;
  const base = path.basename(file).replace(/\.[^.]+$/, '');
  const [guessArtist, guessTitle] = base.includes(' - ') ? base.split(' - ', 2) : ['', base];
  return {
    type: 'track', kind: 'local', id,
    title: c.title || guessTitle.trim(),
    artist: c.artist || albumArtist || guessArtist.trim() || say('Tidak diketahui'),
    album: c.album ?? '',
    // For grouping in the library (by album artist, genre, year) and ordering an album's songs.
    albumArtist,
    genre: [c.genres ?? c.genre ?? []].flat().map(g => String(g).trim()).filter(Boolean).slice(0, 3),
    year: Number(c.year) || 0,
    trackNo: num(c.trackNumber ?? c.track),
    discNo: num(c.discNumber ?? c.disk),
    duration: Math.round(meta.format?.duration ?? 0),
    thumb,
    path: file,
    audio: audioQuality(meta.format, path.extname(file).toLowerCase()),
  };
}

/** Who made a song and who owns it. Only asked for when someone wants to see it, so it is not kept with the song. */
export async function credits(file) {
  const c = (await parseFile(file, { duration: false, skipCovers: true }).catch(() => null))?.common ?? {};
  const all = v => [...new Set([v ?? []].flat().map(x => String(x).trim()).filter(Boolean))].join('; ');
  return { composer: all(c.composers), date: c.date ?? '', isrc: all(c.isrcs), label: all(c.labels), copyright: c.copyright ?? '' };
}

const TAGS = 1; // raise it when describe() reads more, so that every file is read again
/** `known`: songs of the last scan. A file that hasn't changed since is not read again, and the songs of a folder
 *  that isn't there now (an unplugged drive) stay in the list. `downloads` (file id -> download): these files are
 *  songs the library already knows by their YouTube id, so they keep it and no song is there twice. */
export async function scan(folders, coverDir, onProgress, known, downloads = new Map()) {
  const found = new Map(); // chosen folders can lie inside each other
  for (const folder of folders) for await (const file of walk(folder)) if (!found.has(idFor(file))) found.set(idFor(file), file);
  const before = new Map((known ?? []).filter(t => t?.stamp && t.path).map(t => [idFor(t.path), t]));
  const named = ({ albumId, artistId, ...t }, id) => {
    const d = downloads.get(id);
    return d ? { ...t, kind: 'song', id: d.id, albumId: d.albumId || '', artistId: d.artistId || '' } : { ...t, kind: 'local', id };
  };
  const covers = new Set(coverDir ? await readdir(coverDir).catch(() => []) : []);
  const todo = [...found], out = [];
  let next = 0, done = 0;
  const work = async () => {
    while (next < todo.length) {
      const n = next++, [id, file] = todo[n];
      const s = await stat(file).catch(() => null);
      const stamp = s && `${TAGS}:${s.size}:${Math.round(s.mtimeMs)}`, old = before.get(id);
      if (stamp && old?.stamp === stamp && (!old.thumb || covers.has(path.basename(old.thumb)))) {
        files.set(id, file);
        out[n] = named({ ...old, path: file }, id);
      } else {
        const t = await describe(file, coverDir);
        out[n] = named(stamp ? { ...t, stamp } : t, id);
      }
      if (++done % 25 === 0) onProgress?.(done);
    }
  };
  await Promise.all(Array.from({ length: 6 }, work));
  const away = songsIn(known ?? [], folders.filter(f => !existsSync(f))).filter(t => !found.has(idFor(t.path)));
  return [...out, ...away];
}

/** Re-register known tracks after a restart so they can be served again.
 *  Only audio files whose id matches their path are accepted (data may come from a backup file). */
export function remember(tracks) {
  for (const t of tracks ?? []) {
    if (typeof t?.path === 'string' && AUDIO_EXT.has(path.extname(t.path).toLowerCase()) && t.id === idFor(t.path)) files.set(t.id, t.path);
  }
}

/** Downloaded songs register their own id -> file path so /local/<id> can serve them. */
export const register = (id, file) => files.set(id, file);
export const forget = id => files.delete(id);

// ---- Embedded lyrics (ID3 USLT/SYLT, Vorbis LYRICS) ----
const lrcStamp = ms => {
  const t = Math.max(0, Number(ms) || 0) / 1000;
  const m = Math.floor(t / 60);
  return `[${String(m).padStart(2, '0')}:${(t - m * 60).toFixed(2).padStart(5, '0')}]`;
};
/** Turn music-metadata's common.lyrics into raw LRC (if synced) or plain text. */
function extractLyrics(common = {}) {
  const arr = Array.isArray(common.lyrics) ? common.lyrics : (common.lyrics ? [common.lyrics] : []);
  const ts = x => (typeof x?.timeStamp === 'number' ? x.timeStamp : typeof x?.timestamp === 'number' ? x.timestamp : null);
  for (const l of arr) {
    const sync = Array.isArray(l?.syncText) ? l.syncText.filter(x => ts(x) != null) : [];
    if (sync.length) {
      const lines = sync.map(x => `${lrcStamp(ts(x))}${String(x.text ?? '').replace(/\r?\n/g, ' ').trim()}`);
      if (lines.length) return { synced: true, raw: lines.join('\n') };
    }
  }
  for (const l of arr) {
    const text = typeof l === 'string' ? l
      : typeof l?.text === 'string' ? l.text
      : Array.isArray(l?.text) ? l.text.join('\n') : '';
    if (text && text.trim()) return { synced: /\[\d+:\d+/.test(text), raw: text.trim() };
  }
  return null;
}
/** Embedded lyrics for an indexed file, by its id (only indexed files are ever read). */
export async function fileLyrics(id) {
  const file = files.get(id);
  if (!file) return null;
  let meta;
  try { meta = await parseFile(file, { duration: false, skipCovers: true }); } catch { return null; }
  return extractLyrics(meta.common ?? {});
}

/** Serve an indexed file with HTTP range support (needed for seeking).
 *  With decodeDir, serve a decoded copy kept there instead: for files Chromium refused. */
export async function serve(id, req, res, decodeDir) {
  let file = files.get(id);
  if (!file) { res.writeHead(404).end(); return; }
  if (decodeDir) {
    try { file = await Decode.toFlac(file, id.replace(/^local:/, ''), decodeDir); }
    catch (e) { console.error('decode failed:', path.basename(file), String(e.message).slice(0, 200)); res.writeHead(415).end(); return; }
  }
  let size;
  try { size = (await stat(file)).size; } catch { res.writeHead(404).end(); return; }
  const type = MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
  // A file that disappears or can't be read mid-stream must not take the app down.
  const send = opts => {
    const s = createReadStream(file, opts);
    s.on('error', () => res.destroy());
    res.on('close', () => s.destroy());
    s.pipe(res);
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (!range) {
    res.writeHead(200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': size });
    if (req.method === 'HEAD') res.end(); else send({});
    return;
  }
  let start, end;
  if (range[1] === '' && range[2] !== '') { start = Math.max(0, size - Number(range[2])); end = size - 1; } // bytes=-N: the last N bytes
  else { start = Number(range[1] || 0); end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1; }
  if (!size || start >= size || start > end) {
    res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
    return;
  }
  res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 });
  if (req.method === 'HEAD') res.end(); else send({ start, end });
}
