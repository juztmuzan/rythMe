// Wraps the yt-dlp program: given a YouTube video id and a folder, downloads the best audio stream
// into that folder and reports progress. yt-dlp handles the player clients, deciphers and cookie
// dance that keeps changing on YouTube's side, so popular songs that youtubei.js refuses still come
// through here.
//
// It only keeps working while it is recent, so the app keeps a copy of its own in <userData>/ytdlp, where
// it may write, and lets yt-dlp's own updater (-U: checks the release's SHA-256, puts the old one back when
// something goes wrong) renew it once a day. The shipped copy stays as it is, to fall back on.
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { say } from './i18n.mjs';

const EXE = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
const HOUR = 3600e3, DAY = 24 * HOUR;

let own = ''; // the copy that is kept up to date
export function setUserData(dir) { own = path.join(dir, 'ytdlp', EXE); }

const firstIn = dirs => dirs.filter(Boolean).map(d => path.join(d, EXE)).find(p => existsSync(p));
/** The copy in the installer, or the one in build/ytdlp while running from source. */
const shipped = () => firstIn([process.resourcesPath, path.join(import.meta.dirname, '..', 'build', 'ytdlp')]);
/** Looked up for every download: a renewed copy counts at once, and a missing one is no problem. */
export const ytdlpPath = () => (own && existsSync(own) ? own : shipped() ?? firstIn((process.env.PATH ?? '').split(path.delimiter)));

const exec = (exe, args, timeout) => new Promise((resolve, reject) => {
  execFile(exe, ['--ignore-config', ...args], { windowsHide: true, timeout }, (err, stdout, stderr) => (err ? reject(new Error(String(stderr).trim() || err.message)) : resolve(String(stdout).trim())));
});

/** Renews the app's own copy and returns its version. A copy that doesn't run is removed: the shipped one takes over. */
export async function update({ from = shipped(), run = exec } = {}) {
  if (!existsSync(own)) {
    if (!from) throw new Error('no yt-dlp to start from');
    await mkdir(path.dirname(own), { recursive: true });
    await copyFile(from, own + '.tmp');
    await rename(own + '.tmp', own);
  }
  const failed = await run(own, ['-U'], 10 * 60e3).then(() => null, e => e);
  const version = await run(own, ['--version'], 60e3).catch(() => '');
  if (!version) await rm(own, { force: true });
  if (failed || !version) throw failed ?? new Error('the new yt-dlp does not run');
  return version;
}

let busy = false;
/** Once a day. One that failed (no internet) isn't written down, so the next hour tries again. */
export async function updateIfDue(store, options) {
  const since = Date.now() - (store.get('ytdlpLastCheck') ?? 0);
  if (busy || (since >= 0 && since < DAY)) return;
  busy = true;
  try {
    const version = await update(options);
    await store.set('ytdlpLastCheck', Date.now());
    console.log('yt-dlp', version);
  } catch (e) {
    console.warn('yt-dlp not updated:', e.message);
  } finally { busy = false; }
}
/** The app can stay in the tray for days, so it keeps looking; the first time only once the window is settled. */
export function keepUpdated(store) {
  setTimeout(updateIfDue, 20e3, store);
  setInterval(updateIfDue, HOUR, store);
}

/** Any audio or video file yt-dlp may have written for this id, cleaned up before and after. */
async function clean(workDir, id) {
  for (const f of await readdir(workDir).catch(() => [])) {
    if (f === id || f.startsWith(id + '.')) await rm(path.join(workDir, f), { force: true }).catch(() => {});
  }
}

/** Read a stream line by line, calling `handle` for each full line. */
function lines(stream, handle) {
  let buf = '';
  stream.setEncoding('utf8');
  stream.on('data', data => {
    buf += data;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      handle(buf.slice(0, i).replace(/\r$/, ''));
      buf = buf.slice(i + 1);
    }
  });
  stream.on('end', () => { if (buf) handle(buf.replace(/\r$/, '')); });
}

/**
 * yt-dlp needs JavaScript to get at every kind of link. Without it there is one kind left, and YouTube refuses about
 * half of those for a whole song (403), however often the same link is tried. This program can be that runtime: Electron
 * runs as plain Node when told to.
 */
const JS = { args: ['--js-runtimes', `node:${process.execPath}`], env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } };

/**
 * Download the best audio for `id` into `workDir`. The file lands as `<id>.<ext>` (yt-dlp picks the
 * extension). Progress reaches the caller through `onProgress(bytes)` and the total through
 * `onInfo({ total, ext })` once it is known; `info` in the result is what YouTube tells about the song. A triggered `signal` kills yt-dlp and cleans up.
 */
export async function download(id, workDir, { signal, onInfo, onProgress } = {}) {
  const binary = ytdlpPath();
  if (!binary) throw new Error(say('yt-dlp tidak ditemukan'));
  if (signal?.aborted) throw new DOMException('aborted', 'AbortError');

  await clean(workDir, id);

  const args = [
    '--no-playlist',
    '--no-warnings',
    '--force-overwrites',
    '--no-mtime',
    '--newline',
    '--quiet',
    '--progress',
    '--progress-template', 'dl:%(progress.downloaded_bytes)s/%(progress.total_bytes)s/%(progress.total_bytes_estimate)s',
    '--print', 'after_move:FILE:%(filepath)s',
    '--print', 'after_move:INFO:%(.{title,track,artists,album,channel,genres,release_date,release_year,upload_date,duration,description})j',
    ...JS.args,
    '-f', 'bestaudio/best',
    '--retries', '5',
    '--fragment-retries', '5',
    '-N', '4',
    '--geo-bypass',
    '-o', path.join(workDir, `${id}.%(ext)s`),
    '--', id,
  ];

  const child = spawn(binary, args, { windowsHide: true, env: JS.env, stdio: ['ignore', 'pipe', 'pipe'] });
  let killed = false;
  const stop = () => {
    if (killed || child.exitCode != null) return;
    killed = true;
    try { child.kill('SIGKILL'); } catch { /* already gone */ }
  };
  const onAbort = () => stop();
  signal?.addEventListener('abort', onAbort, { once: true });

  let filepath = '', info = {};
  let bytes = 0, total = 0, infoSent = false;
  let stderrTail = '';

  lines(child.stdout, line => {
    let m;
    if ((m = line.match(/^dl:(\d+|NA)\/(\d+|NA)\/(\d+|NA)/))) {
      const got = m[1] === 'NA' ? 0 : Number(m[1]);
      const sure = m[2] === 'NA' ? 0 : Number(m[2]);
      const guess = m[3] === 'NA' ? 0 : Number(m[3]);
      if (got > bytes) bytes = got;
      const newTotal = sure || guess;
      if (newTotal > total) total = newTotal;
      if (!infoSent && total) { infoSent = true; onInfo?.({ total, ext: '' }); }
      onProgress?.(bytes, total);
    } else if ((m = line.match(/^FILE:(.+)$/))) {
      filepath = m[1];
    } else if (line.startsWith('INFO:')) {
      try { info = JSON.parse(line.slice(5)); } catch { /* the song counts, not what is told about it */ }
    }
  });
  lines(child.stderr, line => {
    const t = line.trim();
    if (!t || /^WARNING/i.test(t)) return;
    stderrTail = (stderrTail + t + '\n').slice(-800);
  });

  try {
    const code = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
    });
    if (killed || signal?.aborted) throw new DOMException('aborted', 'AbortError');
    if (code !== 0) throw new Error(stderrTail.trim() || `yt-dlp exited with code ${code}`);
    if (!filepath || !existsSync(filepath)) throw new Error('yt-dlp did not produce a file');
    const size = (await stat(filepath)).size;
    const ext = path.extname(filepath).slice(1).toLowerCase() || 'm4a';
    return { path: filepath, bytes: size, ext, info };
  } catch (e) {
    await clean(workDir, id);
    throw e;
  } finally {
    signal?.removeEventListener?.('abort', onAbort);
  }
}
