// Offline downloads: takes the audio of a YouTube song and keeps it as a normal file ("Artist - Title.m4a")
// in the folder the user chose. Up to three at a time. A finished file is registered in lib/local.mjs, so
// the /local/<id> route serves it, and the renderer hears of every change (active, queued, done).
// The audio stream comes through yt-dlp (lib/ytdlp.mjs), which keeps up with YouTube's player changes
// so popular songs that youtubei.js refuses still download.
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, rm, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { say } from './i18n.mjs';
import { idFor } from './local.mjs';

const MAX_PARALLEL = 3;
const EXT = /\.(webm|m4a|opus|ogg|mp3|flac|mp4)$/i;

/** A name Windows accepts, made of the artist and the title. */
export function fileName({ artist, title, id }) {
  const name = [artist, title].filter(Boolean).join(' - ').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 120).replace(/[. ]+$/, '').trim();
  return !name ? id : /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name) ? '_' + name : name;
}

/** Why a download failed, in words. */
function reason(e) {
  const text = `${e?.code ?? ''} ${e?.cause?.code ?? ''} ${e?.message ?? e}`;
  if (/ENOSPC/.test(text)) return say('Penyimpanan penuh');
  if (/ENOENT|EPERM|EACCES|EROFS|ENOTDIR|EBUSY|EINVAL/.test(text)) return say('Folder unduhan tidak bisa dipakai');
  if (/yt-dlp tidak ditemukan|yt-dlp not found/i.test(text)) return say('yt-dlp tidak ditemukan');
  if (/fetch failed|network|ENOTFOUND|EAI_AGAIN|ECONN|ETIMEDOUT|terminated|incomplete|Unable to download|Read timed out/i.test(text)) return say('Koneksi terputus');
  if (/unavailable|unplayable|private video|members[- ]only|No matching formats|Streaming data|removed/i.test(text)) return say('Audio lagu ini tidak bisa diambil');
  if (/age[- ]restricted|Sign in to confirm|login required|not a bot|consent|cookies/i.test(text)) return say('YouTube minta masuk akun untuk lagu ini');
  if (/HTTP Error 403|non 2xx|decipher|forbidden/i.test(text)) return say('YouTube menolak unduhan lagu ini');
  return say('Gagal mengunduh');
}

async function move(from, to) {
  try { await rename(from, to); } catch (e) {
    if (e.code !== 'EXDEV') throw e; // another drive: copy, then let go of the first one
    try { await copyFile(from, to); } catch (err) { await rm(to, { force: true }).catch(() => {}); throw err; }
    await rm(from, { force: true }).catch(() => {});
  }
}

/** `work` holds unfinished files, `home` is the folder used until the user picks one. `tag` writes the song's data into
 *  a new file and returns where it is then. */
export function createDownloads({ work, home, yt, tag = async file => file, store, onChange, register, forget }) {
  let dir = store.get('downloadDir') || home;
  let done = [];             // files that are there
  let away = [];             // files in a folder that can't be reached now (a drive that is unplugged)
  const items = new Map();   // on their way: id -> { ...meta, status, bytes, total, ext, err }
  const queue = [];          // ids waiting, in order
  const aborts = new Map();  // id -> AbortController
  const taken = new Set();   // paths a finished download is moving to
  let active = 0;

  const keep = () => store.set('downloads', [...done, ...away]);
  const inside = (d, folder) => path.dirname(d.path).toLowerCase() === path.resolve(folder).toLowerCase();

  async function init() {
    await mkdir(work, { recursive: true });
    for (const f of await readdir(work)) {
      // Closed halfway last time: yt-dlp writes `<id>.<ext>.part` while running. Anything that still
      // matches a stored download is left for the usual gather() below.
      if (/\.part$/.test(f)) await rm(path.join(work, f), { force: true });
    }
    const saved = (store.get('downloads') ?? []).filter(d => /^[\w-]{11}$/.test(d?.id) && typeof d.path === 'string' && EXT.test(d.path));
    for (const d of saved) {
      const there = await stat(d.path).then(s => s.isFile() && s.size > 0, () => false);
      if (there) { done.push(d); register(d.id, d.path); }
      else if (!existsSync(path.dirname(d.path))) away.push(d);
    }
    await gather(d => inside(d, work)); // where the first downloads were kept, out of sight
    if (done.length + away.length !== (store.get('downloads') ?? []).length) await keep();
  }

  /** A path in the folder that no file has yet. */
  function freePath(d) {
    const name = fileName(d);
    for (let n = 1; ; n++) {
      const p = path.join(dir, `${name}${n > 1 ? ` (${n})` : ''}.${d.ext}`);
      if (!existsSync(p) && !taken.has(p.toLowerCase())) { taken.add(p.toLowerCase()); return p; }
    }
  }
  async function putIn(from, d) {
    await mkdir(dir, { recursive: true });
    const to = freePath(d);
    try { await move(from, to); } finally { taken.delete(to.toLowerCase()); }
    return to;
  }
  /** Brings finished files to the folder. One that can't be moved stays where it is and keeps playing. */
  async function gather(which) {
    let left = 0, moved = 0;
    for (const d of done.filter(which)) {
      try { d.path = await putIn(d.path, d); register(d.id, d.path); moved++; } catch (e) { left++; console.error('download not moved', e.message); }
    }
    if (moved) await keep();
    return { moved, left };
  }
  /** Another folder for downloads; the ones already made come along. '' goes back to the first folder. */
  async function setDir(to) {
    const next = path.resolve(to || home), probe = path.join(next, `.rythme-${process.pid}`);
    try { await mkdir(next, { recursive: true }); await writeFile(probe, ''); await rm(probe, { force: true }); } catch { throw new Error(say('Folder itu tidak bisa ditulisi. Pilih folder lain.')); }
    dir = next;
    await store.set('downloadDir', to ? next : '');
    const result = await gather(d => !inside(d, next));
    announce();
    return result;
  }

  // `fileId`: what the song would be called if it were only a file on this PC.
  const slim = d => ({ id: d.id, fileId: idFor(d.path), title: d.title, artist: d.artist, artistId: d.artistId || '', album: d.album || '', albumId: d.albumId || '', thumb: d.thumb || '', duration: d.duration || 0, path: d.path, bytes: d.bytes });
  function snapshot() {
    return {
      items: [...items.values()].map(i => ({ id: i.id, title: i.title, artist: i.artist, thumb: i.thumb, status: i.status, bytes: i.bytes, total: i.total, err: i.err })),
      done: done.map(slim),
      dir, ownDir: !!store.get('downloadDir'),
      unplugged: [...new Set(away.map(d => path.dirname(d.path)))], // folders whose drive is not there now
    };
  }
  const announce = () => onChange?.(snapshot());
  const isSong = t => /^[\w-]{11}$/.test(t?.id ?? '') && ['song', 'video', 'episode'].includes(t.kind);
  const isDone = id => done.some(d => d.id === id);

  function pump() {
    while (active < MAX_PARALLEL && queue.length) {
      const it = items.get(queue.shift());
      if (!it) continue;
      active++;
      run(it).catch(e => console.error('download error', it.id, e)).finally(() => { active--; pump(); });
    }
  }

  async function run(it) {
    const ab = new AbortController();
    aborts.set(it.id, ab);
    Object.assign(it, { status: 'downloading', bytes: 0, total: 0, err: '' });
    announce();
    let tmp = '';
    try {
      await mkdir(work, { recursive: true });
      let lastTick = 0; // the page hears of progress five times a second at most, and only of this song
      const result = await yt.download(it.id, work, {
        signal: ab.signal,
        onInfo: ({ total, ext }) => { if (total) it.total = total; if (ext) it.ext = ext; },
        onProgress: bytes => {
          it.bytes = bytes;
          const now = Date.now();
          if (now - lastTick > 200) { lastTick = now; onChange?.({ tick: { id: it.id, bytes: it.bytes, total: it.total } }); }
        },
      });
      tmp = result.path;
      tmp = await tag(tmp, it, result.info, ab.signal);
      it.bytes = (await stat(tmp)).size;
      it.ext = path.extname(tmp).slice(1).toLowerCase();
      ab.signal.throwIfAborted();
      const file = await putIn(tmp, it);
      // New one on top, an older copy of it is replaced.
      done = [{ id: it.id, title: it.title, artist: it.artist, artistId: it.artistId, album: it.album, albumId: it.albumId, thumb: it.thumb, duration: it.duration, path: file, bytes: it.bytes, ext: it.ext }, ...done.filter(d => d.id !== it.id)];
      away = away.filter(d => d.id !== it.id);
      register(it.id, file);
      items.delete(it.id);
      await keep();
    } catch (e) {
      if (tmp) await rm(tmp, { force: true }).catch(() => {});
      if (ab.signal.aborted) items.delete(it.id);
      else if (items.has(it.id)) { console.error('download failed', it.id, e?.message); it.status = 'failed'; it.err = reason(e); }
    } finally {
      aborts.delete(it.id);
      announce();
    }
  }

  function add(track) {
    if (!isSong(track) || isDone(track.id)) return;
    if (items.has(track.id)) { retry(track.id); return; }
    items.set(track.id, {
      id: track.id, kind: track.kind, title: String(track.title ?? ''), artist: String(track.artist ?? ''), album: String(track.album ?? ''),
      artistId: String(track.artistId ?? ''), albumId: String(track.albumId ?? ''),
      thumb: String(track.thumb ?? ''), duration: Number(track.duration) || 0,
      status: 'queued', bytes: 0, total: 0, ext: '', err: '',
    });
    queue.push(track.id);
  }
  function addMany(tracks) { for (const t of tracks) add(t); announce(); pump(); }
  /** Stops songs that are waiting or coming in, and dismisses failed ones. */
  function cancel(ids) {
    for (const id of ids) {
      const q = queue.indexOf(id);
      if (q >= 0) queue.splice(q, 1);
      if (aborts.has(id)) aborts.get(id).abort(); else items.delete(id);
    }
    announce();
  }
  /** A failed one goes back in the queue. */
  function retry(id) {
    const it = items.get(id);
    if (it?.status !== 'failed') return;
    it.status = 'queued';
    queue.push(id);
  }
  async function remove(ids) {
    const gone = done.filter(d => ids.includes(d.id));
    done = done.filter(d => !gone.includes(d));
    for (const d of gone) { forget(d.id); await rm(d.path, { force: true }).catch(e => console.error('download not deleted', e.message)); }
    await keep();
    announce();
  }

  return { init, addMany, cancel, remove, setDir, snapshot, dir: () => dir };
}
