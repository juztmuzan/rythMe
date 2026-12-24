// What a downloaded song is: album, number, date, genre, label, ISRC and cover from Deezer's catalogue, or, for a
// song that is only on YouTube, what YouTube tells about it. Written into the file, so every player shows it.
import { execFile } from 'node:child_process';
import { readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ffmpegPath } from './decode.mjs';

const DEEZER = 'https://api.deezer.com';
const within = signal => AbortSignal.any([AbortSignal.timeout(10e3), ...(signal ? [signal] : [])]);

async function ask(route, signal) {
  for (let again = true; ; again = false) {
    try {
      const res = await fetch(DEEZER + route, { signal: within(signal) });
      const json = await res.json();
      if (!res.ok || json.error) throw new Error(`Deezer ${json.error?.message ?? res.status}`);
      return json;
    } catch (e) {
      if (!again || signal?.aborted) throw e;
      await new Promise(r => setTimeout(r, 1500)); // too many questions at once, most likely
    }
  }
}

// ---- Finding the song ------------------------------------------------------------------
const plain = s => String(s ?? '').normalize('NFKD').toLowerCase().replace(/&/g, 'and').replace(/[^\p{L}\p{N}]/gu, '');
const NOISE = /[([【](?:[^)\]】]*\b(?:official|lyrics?|visuali[sz]er|music video|video|audio|mv|m\/v|hd|hq|4k|explicit|remaster(?:ed)?|album version|original mix)\b[^)\]】]*|(?:feat|ft|with)\b[^)\]】]*)[)\]】]/gi;
/** A title without what differs from shop to shop. "(Live)", "(Remix)" or "(Sped up)" stay: those are other recordings. */
const bare = t => plain(String(t ?? '').replace(NOISE, ' ').replace(/\s(?:feat|ft)\.?\s.*$/i, '').replace(/\s-\s(?:\d{4}\s)?remaster(?:ed)?(?:\s\d{4})?$/i, ''));
const oneOf = (names, name) => names.some(n => plain(n) && plain(n) === plain(name));

const eastern = t => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(t);
/** The names a song may go by: a video is often called "Artist - Title", by whoever uploaded it, and YouTube Music
 *  writes some titles twice, "無路矢 - Noroshi". The likeliest one comes last. */
function readings({ kind, title, artist }) {
  const names = [artist, ...String(artist ?? '').split(/,\s|\s&\s|;\s*/)].map(n => n.replace(/\s-\sTopic$|VEVO$/i, '')).filter(Boolean);
  const all = [{ title, names }];
  const [, before, after] = /^(.+?)\s[-–—]\s(.+)$/.exec(title) ?? [];
  if (after && eastern(before) !== eastern(after)) all.push({ title: before, names }, { title: after, names });
  if (kind !== 'song' && after) all.push({ title: after, names: [...names, before, ...before.split(/,\s|\s&\s/)] });
  return all;
}

/** Whether a song of the catalogue is this very recording. Nothing is better than the data of another song. */
export function sameSong(song, found) {
  if (!song.duration || Math.abs(found.duration - song.duration) > 3) return false;
  return readings(song).some(r => bare(r.title) && bare(r.title) === bare(found.title)
    && (oneOf(r.names, found.artist.name) || (song.album && bare(song.album) === bare(found.album.title))));
}

async function fromDeezer(song, signal) {
  if (song.kind === 'episode') return null;
  for (const { title, names } of readings(song).reverse()) {
    const words = `${title.replace(NOISE, ' ')} ${names.at(-1) ?? ''}`.replace(/\s+/g, ' ').trim();
    const hits = (await ask(`/search?limit=15&q=${encodeURIComponent(words)}`, signal)).data.filter(f => sameSong(song, f));
    const hit = hits.find(f => song.album && bare(f.album.title) === bare(song.album)) ?? hits[0];
    if (!hit) continue;
    const [t, a] = await Promise.all([ask(`/track/${hit.id}`, signal), ask(`/album/${hit.album.id}`, signal)]);
    return {
      title: t.title, artist: (t.contributors ?? [t.artist]).map(c => c.name).join(', '), album: a.title, album_artist: a.artist?.name,
      track: t.track_position, tracks: a.nb_tracks, disc: t.disk_number, date: t.release_date ?? a.release_date,
      genre: (a.genres?.data ?? []).map(g => g.name).join('; '), label: a.label, isrc: t.isrc, barcode: a.upc, cover: a.cover_xl,
    };
  }
  return null;
}

/** `info` is yt-dlp's: songs of a label have an album and a release date, other uploads a channel and an upload date. */
function fromYouTube(song, info = {}) {
  const day = String(info.release_date ?? info.release_year ?? info.upload_date ?? '');
  return {
    title: song.title || info.track || info.title, artist: song.artist || (info.artists ?? []).join(', ') || String(info.channel ?? '').replace(/\s-\sTopic$/, ''),
    album: song.album || info.album, date: day.replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3'), genre: (info.genres ?? []).join('; '),
  };
}

export async function findTags(song, info, signal) {
  song = { ...song, duration: song.duration || info?.duration };
  const found = await fromDeezer(song, signal).catch(e => { signal?.throwIfAborted(); console.warn('song data', song.id, e.message); });
  const { cover, ...tags } = found ?? fromYouTube(song, info);
  return { cover, tags: { ...tags, comment: `https://www.youtube.com/watch?v=${song.id}` } };
}

// ---- The cover -------------------------------------------------------------------------
const isPicture = b => (b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b[0] === 0x89 && b[1] === 0x50 ? 'image/png' : '');
async function picture(url, signal) {
  const res = await fetch(url, { signal: within(signal) }).catch(() => null);
  const data = res?.ok ? Buffer.from(await res.arrayBuffer().catch(() => [])) : null;
  return data && isPicture(data) ? data : null;
}
/** Deezer's cover, else the square one of YouTube Music, else the video's picture. */
async function findCover(song, url, signal) {
  const square = /\.(googleusercontent|ggpht)\.com\//.test(song.thumb ?? '') ? song.thumb.replace(/=[^/=]*$/, '=w1000-h1000-l90-rj') : '';
  const of = name => `https://i.ytimg.com/vi/${song.id}/${name}.jpg`;
  for (const u of [url, square, of('maxresdefault'), of('hq720')]) { const p = u && await picture(u, signal); if (p) return { data: p }; }
  // These are always 4:3, with black bars above and below the picture.
  for (const u of [of('sddefault'), of('hqdefault')]) { const p = await picture(u, signal); if (p) return { data: p, bars: true }; }
  return null;
}

// ---- Into the file -----------------------------------------------------------------------
const ffmpeg = (args, signal) => new Promise((resolve, reject) => {
  execFile(ffmpegPath(), ['-nostdin', '-v', 'error', '-y', '-protocol_whitelist', 'file', ...args], { windowsHide: true, signal, timeout: 60e3 }, (err, _, stderr) => (err ? reject(new Error(String(stderr).trim().slice(-300) || err.message)) : resolve()));
});
/** A cover as Ogg files hold it: a FLAC picture block (3 = front cover), in base64. */
function pictureBlock(data) {
  const mime = Buffer.from(isPicture(data)), n = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32BE(x, i * 4)); return b; };
  return Buffer.concat([n(3, mime.length), mime, n(0, 0, 0, 24, 0, data.length), data]).toString('base64');
}
const line = ([k, v]) => `${k}=${String(v).replace(/[=;#\\\n]/g, '\\$&')}\n`;

/**
 * Puts the song's data and cover into a file that has just come in, and returns the file it is then: Opus sound moves
 * from WebM, which has no place for a cover, to Ogg. The sound itself is copied as it is. Whatever goes wrong
 * here, the song itself is kept.
 */
export async function tagFile(file, song, info, signal) {
  if (!ffmpegPath()) return file;
  const ogg = /\.(webm|opus|ogg)$/i.test(file), stem = file.replace(/\.[^.]+$/, '');
  const [tagsAt, coverAt, trimAt, outAt] = ['tags', 'cover', 'trim', 'new'].map(n => `${stem}.${n}.part`); // leftovers of .part are cleared at the next start
  try {
    const { cover: url, tags: { track, tracks, disc, label, ...tags } } = await findTags(song, info, signal);
    let cover = await findCover(song, url, signal);
    if (cover) await writeFile(coverAt, cover.data);
    if (cover?.bars) {
      await ffmpeg(['-i', coverAt, '-vf', 'crop=iw:iw*9/16', '-q:v', '2', '-f', 'mjpeg', trimAt], signal);
      await rename(trimAt, coverAt);
      cover = { data: await readFile(coverAt) };
    }
    if (track) tags.track = tracks ? `${track}/${tracks}` : track;
    if (disc) tags.disc = disc;
    if (label) tags[ogg ? 'organization' : 'publisher'] = label;
    if (ogg && cover) tags.metadata_block_picture = pictureBlock(cover.data);
    await writeFile(tagsAt, ';FFMETADATA1\n' + Object.entries(tags).filter(([, v]) => v).map(line).join(''));
    const picked = !ogg && cover ? ['-i', coverAt] : [], meta = picked.length ? 2 : 1;
    await ffmpeg(['-i', file, ...picked, '-f', 'ffmetadata', '-i', tagsAt, '-map', '0:a:0', ...(picked.length ? ['-map', '1:v:0', '-disposition:v:0', 'attached_pic'] : []),
      '-c', 'copy', '-map_metadata', String(meta), ...(ogg ? ['-map_metadata:s:a:0', `${meta}:g`, '-f', 'opus'] : ['-movflags', '+faststart', '-f', 'ipod']), outAt], signal);
    if ((await stat(outAt)).size < (await stat(file)).size * .9) throw new Error('the tagged copy is not whole');
    const to = `${stem}.${ogg ? 'opus' : 'm4a'}`;
    await rename(outAt, to);
    if (to !== file) await rm(file, { force: true });
    return to;
  } catch (e) {
    signal?.throwIfAborted();
    console.warn('song data not written', song.id, e.message);
    return file;
  } finally {
    for (const f of [tagsAt, coverAt, trimAt, outAt]) await rm(f, { force: true }).catch(() => {});
  }
}
