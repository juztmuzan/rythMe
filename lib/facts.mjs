// What the player needs to know about how a song sounds: { lufs, peak?, head?, tail? }.
// Worked out once per song and kept in the user's app-data folder.
import { readFile, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import * as Decode from './decode.mjs';

const KEEP = 5000; // songs

export function createFacts(dir, { fileOf, online }) {
  const file = path.join(dir, 'sound-facts.json');
  const running = new Map(); // key -> promise
  let line = Promise.resolve(); // files are measured one at a time
  let timer;
  const loaded = readFile(file, 'utf8').then(t => new Map(Object.entries(JSON.parse(t))), () => new Map()).catch(() => new Map());

  const work = (id, song) => (song ? (line = line.catch(() => {}).then(() => Decode.measure(song))) : online(id));
  return {
    /** Facts for a song id, or null when they can't be told. Never rejects. */
    async get(id) {
      const known = await loaded, song = id.startsWith('local:') ? fileOf(id) : null;
      if (!song && !/^[\w-]{11}$/.test(id)) return null;
      let key = id;
      if (song) { // an edited file is measured again
        try { const s = await stat(song); key = `${id}:${s.size}:${Math.round(s.mtimeMs)}`; } catch { return null; }
      }
      if (known.has(key)) return known.get(key);
      if (!running.has(key)) {
        running.set(key, work(id, song).then(got => {
          known.set(key, got);
          while (known.size > KEEP) known.delete(known.keys().next().value);
          clearTimeout(timer);
          timer = setTimeout(() => writeFile(file, JSON.stringify(Object.fromEntries(known))).catch(e => console.error('sound facts', e.message)), 3000);
          return got;
        }).catch(e => { console.error('sound facts', String(e.message).slice(0, 160)); return null; }).finally(() => running.delete(key)));
      }
      return running.get(key);
    },
  };
}
