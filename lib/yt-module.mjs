// Keeps youtubei.js, which reads YouTube Music's catalogue, up to date without a new RythMe. It stops working when
// YouTube changes, so once a day npm is asked for a newer one. It has to pass all of this before it is used:
//   - a week old, so a broken or tampered release has had time to be noticed and withdrawn
//   - built from the project's own repository, as npm's provenance record says, with the checksum npm lists
//   - a trial (yt-trial.mjs): it does everything that the version in use can do
// The newest of every major version gets its turn, newest first: a new major may work differently and fail, and must
// not stand in the way of a repair to the one we have.
// It is then kept in <userData>/youtubei and used from the next start. The shipped one stays to fall back on.
import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { gunzipSync } from 'node:zlib';
import { daily } from './daily.mjs';
import { fetch } from './net.mjs';

const NAME = 'youtubei.js', REGISTRY = 'https://registry.npmjs.org/', REPOSITORY = /^(git\+)?https:\/\/github\.com\/LuanRT\/YouTube\.js(\.git)?$/i;
const BUNDLE = 'package/bundle/cf-worker.js'; // the one ready-made file that needs no other package
const WEEK = 7 * 24 * 3600e3, TRIAL = 3 * 60e3;

const parts = v => /^(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number);
const newer = (a, b) => { const x = parts(a), y = parts(b), i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i] > y[i]; };
const fitting = (v, base) => parts(v) && newer(v, base);
const highest = list => list.reduce((best, v) => (!best || newer(v, best) ? v : best), null);

let dir = '';
export function setUserData(userData) { dir = path.join(userData, 'youtubei'); }
// The name also tells which shipped version it was tried beside: a RythMe with another one may use it differently.
const fileOf = (v, shipped) => path.join(dir, `youtubei-${v}-over-${shipped}.mjs`);
const shippedVersion = () => createRequire(import.meta.url)(`${NAME}/package.json`).version;
/** The version of our own copy, when it is newer than the shipped one: a new RythMe may have overtaken it. */
export function ownVersion(shipped = shippedVersion()) {
  let files = [];
  try { files = readdirSync(dir); } catch { /* nothing was ever fetched */ }
  return highest(files.map(f => /^youtubei-(.+)-over-(.+)\.mjs$/.exec(f)).filter(m => m?.[2] === shipped && fitting(m[1], shipped)).map(m => m[1]));
}

/** The module to use. A copy of our own that doesn't open is removed: the shipped one takes over. */
export async function load(shipped = shippedVersion()) {
  const own = ownVersion(shipped);
  if (own) {
    try {
      const module = await import(pathToFileURL(fileOf(own, shipped)).href);
      if (!module.Innertube || !module.Parser) throw new Error('parts are missing');
      return module;
    } catch (e) {
      console.warn(`${NAME} ${own} doesn't open, the shipped one is used:`, e.message);
      await rm(fileOf(own, shipped), { force: true }).catch(() => {});
    }
  }
  return import(NAME);
}

/** The releases in npm's list that may take the place of `current`: the newest of every major version, newest first. */
export function candidates(doc, current, now = Date.now()) {
  const fine = Object.values(doc.versions ?? {}).filter(v => fitting(v.version, current) && !v.deprecated
    && now - Date.parse(doc.time?.[v.version]) >= WEEK
    && REPOSITORY.test(v.repository?.url ?? '') && String(v.dist?.attestations?.provenance?.predicateType).startsWith('https://slsa.dev/provenance/')
    && v.dist.tarball?.startsWith(REGISTRY) && v.dist.integrity?.startsWith('sha512-'));
  const best = new Map();
  for (const v of fine) { const major = parts(v.version)[0], b = best.get(major); if (!b || newer(v.version, b.version)) best.set(major, v); }
  return [...best.values()].sort((a, b) => (newer(a.version, b.version) ? -1 : 1));
}

/** One file out of a package (tar, gzipped), or null. */
export function fileIn(tgz, name) {
  const tar = gunzipSync(tgz, { maxOutputLength: 200e6 }), str = (at, n) => tar.toString('utf8', at, at + n).split('\0')[0];
  for (let at = 0; at + 512 <= tar.length && tar[at];) {
    const size = parseInt(str(at + 124, 12), 8) || 0;
    if (str(at, 100) === name) return tar.subarray(at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return null;
}

/** What RythMe can do with a module, as a list of names. On a thread of its own, which takes its memory along when it ends. */
function trial(module) {
  return new Promise(resolve => {
    const works = [], w = new Worker(new URL('./yt-trial.mjs', import.meta.url), { workerData: module });
    const end = () => { clearTimeout(timer); w.terminate(); resolve(works); };
    const timer = setTimeout(end, TRIAL);
    w.on('message', name => works.push(name));
    w.on('error', e => { console.warn(`${NAME} trial:`, e.message); end(); });
    w.on('exit', end);
  });
}

const get = async url => { const r = await fetch(url); if (!r.ok) throw new Error(`npm ${r.status}`); return r; };

/** Fetches one release and tries it. Null when it is ready for the next start, or else why not. */
async function take({ version, dist }, { before, shipped, run, inUse, refused }) {
  // One that failed is tried again after a week, or as soon as the one in use can't do those things either.
  const last = refused[version], since = Date.now() - last?.at;
  if (since >= 0 && since < WEEK && !(last.lost.length && last.lost.every(name => !before.includes(name)))) return 'failed a few days ago';
  const refuse = (why, lost = []) => { refused[version] = { at: Date.now(), lost }; return why; };

  const tgz = Buffer.from(await (await get(dist.tarball)).arrayBuffer());
  if ('sha512-' + createHash('sha512').update(tgz).digest('base64') !== dist.integrity) return 'has another checksum';
  const code = fileIn(tgz, BUNDLE);
  if (!code) return refuse('has no ready-made file');
  const test = path.join(dir, 'trial.mjs');
  await writeFile(test, code);
  try {
    const after = await run(pathToFileURL(test).href), missing = can => [...new Set(['search', ...can])].filter(name => !after.includes(name));
    let lost = missing(before);
    // Asked once more before it is replaced: had YouTube been out of reach the first time, any new one would do.
    if (!lost.length) lost = missing(await run(inUse));
    const why = `failed at: ${lost.join(', ')}`;
    // When neither can search, YouTube is out of reach, or turns us away for a while: that says nothing about the new one.
    if (lost.length) return before.includes('search') || after.includes('search') ? refuse(why, lost) : why;
    await rename(test, fileOf(version, shipped));
  } finally { await rm(test, { force: true }); }
  return null;
}

/** Looks for a newer version and takes the first that passes. Throws only when npm can't be reached. */
export async function update({ shipped = shippedVersion(), run = trial } = {}) {
  const own = ownVersion(shipped), current = own ?? shipped;
  const found = candidates(await (await get(REGISTRY + NAME)).json(), current);
  if (!found.length) return `${current} is up to date`;
  await mkdir(dir, { recursive: true });
  const list = path.join(dir, 'refused.json'), notes = [];
  const refused = await readFile(list, 'utf8').then(JSON.parse).catch(() => null) ?? {};
  for (const v of Object.keys(refused)) if (!Number.isFinite(refused[v]?.at) || !Array.isArray(refused[v].lost)) delete refused[v];
  // Whatever the one in use can't do right now (YouTube has changed) is not asked of a new one.
  const inUse = own ? pathToFileURL(fileOf(own, shipped)).href : NAME, before = await run(inUse);
  for (const release of found) {
    const why = await take(release, { before, shipped, run, inUse, refused });
    if (!why) {
      const file = path.basename(fileOf(release.version, shipped));
      for (const f of await readdir(dir)) if (f !== file) await rm(path.join(dir, f), { force: true }).catch(() => {});
      return `${release.version} is used from the next start`;
    }
    notes.push(`${release.version} ${why}`);
  }
  await writeFile(list, JSON.stringify(refused));
  return `${current} stays; ${notes.join('; ')}`;
}
export const { ifDue: updateIfDue, keep: keepUpdated } = daily('ytModuleLastCheck', NAME, update);
