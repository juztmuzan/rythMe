import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { check, info } from '../lib/song-file.mjs';

async function setup(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'rythme-song-')), file = path.join(dir, 'Artist - Title.mp3');
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(file, new Uint8Array(500));
  return { dir, file };
}

test('the details of a file come from its tags and its size; one that is gone says so', async t => {
  const { dir, file } = await setup(t);
  const f = await info(file, { describe: async () => ({ album: 'Album', year: 2020, genre: ['Pop', 'Rock'], thumb: '/covers/x.jpg' }), credits: async () => ({ composer: 'Ann', date: '' }) });
  assert.deepEqual([f.path, f.bytes, f.album, f.date, f.genre, f.composer, 'thumb' in f], [file, 500, 'Album', '2020', 'Pop; Rock', 'Ann', false]);
  await assert.rejects(check(path.join(dir, 'gone.mp3')));
  await assert.rejects(check(undefined));
});
