import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { songsIn, countIn } from '../renderer/js/folders.js';
import { scan } from '../lib/local.mjs';

const paths = (files, folders) => songsIn(files.map(path => ({ path })), folders).map(t => t.path);

test('removing a folder keeps songs that another folder still covers', () => {
  const files = ['D:\\Music\\a.mp3', 'D:\\Music\\Rock\\b.mp3', 'D:\\Music 2\\c.mp3'];
  assert.deepEqual(paths(files, ['D:\\Music']), files.slice(0, 2)); // "Music 2" only starts the same
  assert.deepEqual(paths(files, ['d:/music/rock/']), [files[1]]);
  assert.deepEqual(paths(files, ['D:\\']), files);
  assert.deepEqual(paths(files, []), []);
  assert.deepEqual(countIn(files.map(path => ({ path })), ['D:\\Music', 'D:\\Music\\Rock', 'E:\\']), [2, 1, 0]);
  assert.deepEqual(songsIn([{ title: 'no path' }], ['D:\\']), []);
});

test('a song in two chosen folders is listed once', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rythme-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'in'));
  await writeFile(path.join(root, 'a.mp3'), '');
  await writeFile(path.join(root, 'in', 'b.mp3'), '');
  assert.deepEqual((await scan([root, path.join(root, 'in')])).map(x => x.title).sort(), ['a', 'b']);
});
