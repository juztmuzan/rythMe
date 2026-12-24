import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { smallCover, tidyCovers } from '../lib/covers.mjs';

const folder = async t => { const d = await mkdtemp(path.join(os.tmpdir(), 'rythme-')); t.after(() => rm(d, { recursive: true, force: true })); return d; };

test('a small cover is made once, and the cover itself stands in when that fails', async t => {
  const dir = await folder(t);
  await writeFile(path.join(dir, 'a.jpg'), 'large');
  let made = 0;
  const make = async () => { made++; return Buffer.from('small'); };
  const [one, two] = await Promise.all([smallCover(dir, 'a.jpg', make), smallCover(dir, 'a.jpg', make)]);
  assert.equal(one, two);
  assert.equal(await readFile(await smallCover(dir, 'a.jpg', make), 'utf8'), 'small');
  assert.equal(made, 1);
  assert.equal(await smallCover(dir, 'b.png', async () => { throw new Error('broken'); }), path.join(dir, 'b.png'));
  assert.equal(await smallCover(dir, '../secret.jpg', make), path.join(dir, '../secret.jpg'), 'odd names make nothing');
  assert.equal(made, 1);
});

test('only covers no saved song uses are cleared out', async t => {
  const dir = await folder(t);
  await mkdir(path.join(dir, 'small'));
  for (const f of ['used.jpg', 'old.jpg', 'liked.png', 'note.txt', 'small/used.jpg.jpg', 'small/old.jpg.jpg']) await writeFile(path.join(dir, f), 'x');
  const library = JSON.stringify({ localTracks: [{ thumb: '/covers/used.jpg' }], liked: [{ thumb: '/covers/liked.png' }] });
  assert.equal(await tidyCovers(dir, library), 0, 'all are new');
  assert.equal(await tidyCovers(dir, library, -1000), 2);
  assert.deepEqual((await readdir(dir)).sort(), ['liked.png', 'note.txt', 'small', 'used.jpg']);
  assert.deepEqual(await readdir(path.join(dir, 'small')), ['used.jpg.jpg']);
});
