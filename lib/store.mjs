// Library storage: one JSON file in the user's app-data folder, written atomically.
// Secrets (account cookies) are kept apart and encrypted with Windows DPAPI.
import { readFile, writeFile, rename, mkdir, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { say } from './i18n.mjs';

// What each saved value must be. A backup file or a page bug can't store anything else.
// Every key in PERSIST (renderer/js/state.js) needs an entry here, or saving it is refused.
const SHAPES = {
  liked: 'array', history: 'array', plays: 'array', playlists: 'array', podcasts: 'array', localFolders: 'array',
  localTracks: 'array', searches: 'array', streakSaves: 'array', downloads: 'array', downloadDir: 'string',
  settings: 'object', chords: 'object', chordOffset: 'object', lyricChoice: 'object', lyricOffset: 'object', lyricCustom: 'object', positions: 'object', profile: 'object',
  alarm: 'object?', volume: 'number',
  wakes: 'array', routines: 'array', sounds: 'array', session: 'object?', playAt: 'number', picks: 'object?',
  ytdlpLastCheck: 'number',
};
export const KEYS = new Set(Object.keys(SHAPES));
const fits = (key, v) => {
  const want = SHAPES[key];
  if (want === 'array') return Array.isArray(v);
  if (want === 'string') return typeof v === 'string';
  if (want === 'number') return typeof v === 'number' && Number.isFinite(v);
  if (want === 'object?' && v === null) return true;
  return v !== null && typeof v === 'object' && !Array.isArray(v);
};

export function createStore(dir, safeStorage) {
  const file = path.join(dir, 'library.json');
  const backupFile = path.join(dir, 'library.bak.json'); // the library as it was at the last good start
  const secretFile = path.join(dir, 'secrets.bin');
  let data = {};
  let secrets = {};
  let chain = Promise.resolve();
  let secretChain = Promise.resolve(); // two sign-ins can save at once

  const writeAtomic = async (target, content) => {
    await mkdir(dir, { recursive: true });
    await writeFile(target + '.tmp', content);
    await rename(target + '.tmp', target);
  };
  let waiting = null; // a write that has not begun yet takes every change until then along: a new song changes several keys at once
  const save = () => {
    if (waiting) return waiting;
    const done = waiting = chain.then(() => { waiting = null; return writeAtomic(file, JSON.stringify(data)); });
    chain = done.catch(e => console.error('save failed', e)); // one failed write must not block the next
    return done;
  };
  const readLibrary = async from => {
    const v = JSON.parse(await readFile(from, 'utf8'));
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not a library file');
    return v;
  };
  /** Returns null normally. If the library can't be read, sets that file aside (never overwrites it)
   *  and returns { kept, restored }: where it went, and whether the backup could be used instead. */
  const loadLibrary = async () => {
    try {
      data = await readLibrary(file);
    } catch (e) {
      data = {};
      if (e.code === 'ENOENT') return null; // first run
      const kept = path.join(dir, `library.rusak-${Date.now()}.json`);
      await rename(file, kept);
      let restored = true;
      try { data = await readLibrary(backupFile); } catch { restored = false; }
      await save();
      return { kept, restored };
    }
    await copyFile(file, backupFile).catch(e => console.error('backup failed', e));
    return null;
  };

  return {
    async load() {
      const problem = await loadLibrary();
      try {
        const buf = await readFile(secretFile);
        secrets = JSON.parse(safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString());
      } catch { secrets = {}; }
      return problem;
    },
    get: key => (KEYS.has(key) ? data[key] : undefined),
    set(key, value) {
      if (!KEYS.has(key)) throw new Error(`unknown key ${key}`);
      if (!fits(key, value)) throw new Error(`bad value for ${key}`);
      data[key] = value;
      return save();
    },
    all: () => data,
    async replaceAll(next) {
      const entries = Object.entries(next && typeof next === 'object' ? next : {}).filter(([k]) => KEYS.has(k));
      const bad = entries.filter(([k, v]) => !fits(k, v)).map(([k]) => k);
      if (bad.length) throw new Error(say`File cadangan rusak (${bad.join(', ')})`);
      data = Object.fromEntries(entries);
      await save();
    },
    secret: key => secrets[key],
    async setSecret(key, value) {
      if (value == null || value === '') delete secrets[key]; else secrets[key] = value;
      const json = JSON.stringify(secrets);
      const done = secretChain.then(() => writeAtomic(secretFile, safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(json) : Buffer.from(json)));
      secretChain = done.catch(() => {}); // the caller hears of it; the next write goes on
      return done;
    },
    flush: () => chain,
  };
}
