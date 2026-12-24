// Covers of the songs on this PC: small copies for lists, and clearing out the ones no song uses any more.
// A cover can be 3000 pixels wide; decoding dozens of those for rows 48 pixels high made lists stutter.
import { access, mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const SMALL = 320; // enough for a card on a sharp screen
const NAME = /^[\w-]+\.(jpg|png)$/;
const making = new Map(); // file -> promise

/** The small copy of a cover, made when first asked for by `make(file)`, which gives JPEG data. The cover itself if that fails. */
export function smallCover(dir, name, make) {
  const from = path.join(dir, name);
  if (!NAME.test(name)) return Promise.resolve(from);
  const smallDir = path.join(dir, 'small'), to = path.join(smallDir, name + '.jpg');
  if (!making.has(to)) {
    making.set(to, access(to).catch(async () => {
      const data = await make(from);
      if (!data?.length) throw new Error('no picture');
      await mkdir(smallDir, { recursive: true });
      await writeFile(to + '.tmp', data);
      await rename(to + '.tmp', to);
    }).then(() => to, () => from).finally(() => making.delete(to)));
  }
  return making.get(to);
}

/** Deletes covers that `library` (the saved library as text) doesn't mention. New ones stay: their songs may not be saved yet. */
export async function tidyCovers(dir, library, age = 3600e3) {
  const used = new Set([...library.matchAll(/\/covers\/([\w-]+\.(?:jpg|png))/g)].map(m => m[1]));
  let gone = 0;
  for (const [folder, cut] of [[dir, 0], [path.join(dir, 'small'), 4]]) {
    for (const e of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
      const name = cut ? e.name.slice(0, -cut) : e.name, file = path.join(folder, e.name);
      if (!e.isFile() || !NAME.test(name) || used.has(name)) continue;
      if (Date.now() - (await stat(file).catch(() => null))?.mtimeMs < age) continue;
      await rm(file, { force: true }).catch(() => {});
      gone++;
    }
  }
  return gone;
}
