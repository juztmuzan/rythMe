// Wraps the yt-dlp program: given a YouTube video id and a folder, downloads the best audio stream
// into that folder and reports progress. yt-dlp handles the player clients, deciphers and cookie
// dance that keeps changing on YouTube's side, so popular songs that youtubei.js refuses still come
// through here.
//
// Auto-update: once a day the app checks GitHub for a newer yt-dlp.exe and keeps it in
// <userData>/ytdlp/. That copy wins over the one shipped in the installer, so the app keeps working
// even when the bundled version rots.
import { execFile, spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { say } from './i18n.mjs';

const ASSET_NAME = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
const RELEASE_URL = 'https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest';
const DAY = 24 * 60 * 60 * 1000;

let userDataDir = null;
let cached;

/** Called once at startup so auto-updates land in a place the app may write to. */
export function setUserData(dir) { userDataDir = dir; }

/** The copy to run, in order: a self-updated one in <userData>/ytdlp (promoting any `.new` left
 *  behind by the last session first), the one shipped with the app, a dev copy in build/ytdlp/,
 *  else one on PATH. Memoised for the session so a mid-run update swap never splits a download. */
export function ytdlpPath() {
  if (cached !== undefined) return cached;
  if (userDataDir) {
    const live = path.join(userDataDir, 'ytdlp', ASSET_NAME);
    const staged = live + '.new';
    if (existsSync(staged)) {
      try {
        mkdirSync(path.dirname(live), { recursive: true });
        if (existsSync(live)) rmSync(live, { force: true });
        renameSync(staged, live);
      } catch { try { rmSync(staged, { force: true }); } catch { /* leave it for next time */ } }
    }
    if (existsSync(live)) return (cached = live);
  }
  const dirs = [
    process.resourcesPath,
    path.join(import.meta.dirname, '..', 'build', 'ytdlp'),
    ...(process.env.PATH ?? '').split(path.delimiter),
  ].filter(Boolean);
  return (cached = dirs.map(d => path.join(d, ASSET_NAME)).find(p => existsSync(p)) ?? null);
}

/** Print of `yt-dlp --version`: a date string like "2026.12.12", or '' when the binary is broken. */
function versionOf(exe) {
  return new Promise(resolve => {
    execFile(exe, ['--version'], { windowsHide: true, timeout: 8000 }, (err, stdout) => {
      resolve(err ? '' : String(stdout).trim());
    });
  });
}

/** Is `a` a later yt-dlp version than `b`? yt-dlp uses date-like `YYYY.MM.DD[.N]`; a numeric
 *  component-wise compare handles both the usual `2026.12.12` and the rarer four-part tags. */
export function newer(a, b) {
  if (!a) return false;
  if (!b) return true;
  const pa = a.split('.').map(n => Number(n) || 0);
  const pb = b.split('.').map(n => Number(n) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0, y = pb[i] ?? 0;
    if (x !== y) return x > y;
  }
  return false;
}

let checking;
/** Once a day, ask GitHub for the latest release and stage it as `yt-dlp.exe.new`. Any failure is
 *  logged and swallowed; the current binary stays in place. */
export async function checkForUpdate(store, { signal, force = false } = {}) {
  if (!userDataDir) return { status: 'no-userdata' };
  if (checking) return checking;
  checking = (async () => {
    try {
      const now = Date.now();
      const last = Number(store.get('ytdlpLastCheck')) || 0;
      if (!force && now - last < DAY) return { status: 'skipped' };
      const res = await fetch(RELEASE_URL, { signal, headers: { 'User-Agent': 'rythMe', Accept: 'application/vnd.github+json' } });
      if (!res.ok) throw new Error(`GitHub ${res.status}`);
      const release = await res.json();
      await store.set('ytdlpLastCheck', now);
      const tag = String(release.tag_name ?? '').replace(/^v/, '').trim();
      if (!tag) throw new Error('release has no tag');
      const current = await versionOf(ytdlpPath() ?? '');
      if (!newer(tag, current)) return { status: 'current', version: current };
      const asset = (release.assets ?? []).find(a => a?.name === ASSET_NAME);
      if (!asset?.browser_download_url) throw new Error(`no ${ASSET_NAME} in release`);
      const dir = path.join(userDataDir, 'ytdlp');
      await mkdir(dir, { recursive: true });
      const staged = path.join(dir, ASSET_NAME + '.new');
      await rm(staged, { force: true }).catch(() => {});
      const dl = await fetch(asset.browser_download_url, { signal, headers: { 'User-Agent': 'rythMe' } });
      if (!dl.ok || !dl.body) throw new Error(`download ${dl.status}`);
      await pipeline(Readable.fromWeb(dl.body), createWriteStream(staged));
      const checked = await versionOf(staged);
      if (!checked) { await rm(staged, { force: true }).catch(() => {}); throw new Error('staged yt-dlp does not run'); }
      console.log(`yt-dlp update staged: ${checked} (was ${current || 'unknown'}), live on next launch`);
      return { status: 'staged', from: current, to: checked };
    } catch (e) {
      console.warn('yt-dlp update check failed:', e?.message ?? e);
      return { status: 'failed', error: String(e?.message ?? e) };
    } finally {
      checking = null;
    }
  })();
  return checking;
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
 * Download the best audio for `id` into `workDir`. The file lands as `<id>.<ext>` (yt-dlp picks the
 * extension). Progress reaches the caller through `onProgress(bytes)` and the total through
 * `onInfo({ total, ext })` once it is known. A triggered `signal` kills yt-dlp and cleans up.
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
    '-f', 'bestaudio/best',
    '--retries', '5',
    '--fragment-retries', '5',
    '-N', '4',
    '--no-check-certificate',
    '--geo-bypass',
    '-o', path.join(workDir, `${id}.%(ext)s`),
    '--', id,
  ];

  const child = spawn(binary, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let killed = false;
  const stop = () => {
    if (killed || child.exitCode != null) return;
    killed = true;
    try { child.kill('SIGKILL'); } catch { /* already gone */ }
  };
  const onAbort = () => stop();
  signal?.addEventListener('abort', onAbort, { once: true });

  let filepath = '';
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
    return { path: filepath, bytes: size, ext };
  } catch (e) {
    await clean(workDir, id);
    throw e;
  } finally {
    signal?.removeEventListener?.('abort', onAbort);
  }
}
