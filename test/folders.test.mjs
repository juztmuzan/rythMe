import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { songsIn, countIn, replaceFolder, respell } from '../renderer/js/folders.js';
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

test('a new download folder takes the place of the old one', () => {
  const at = (...files) => files.map(path => ({ path })), old = 'C:\\Music\\RythMe', next = 'E:\\Lagu';
  assert.deepEqual(replaceFolder(['D:\\Rock', old], at('E:\\Lagu\\a.mp3'), old, next), ['D:\\Rock', next]);
  assert.deepEqual(replaceFolder([old, 'D:\\Rock', next], at('E:\\Lagu\\a.mp3'), old, next), ['D:\\Rock', next]); // already listed
  assert.deepEqual(replaceFolder([old, next], at(`${old}\\mine.mp3`), old, next), [old, next]); // other songs stay in sight
  assert.deepEqual(replaceFolder(['C:\\Music', old], at('C:\\Music\\b.mp3'), old, 'C:\\Music\\New'), ['C:\\Music']); // inside a listed one
  assert.deepEqual(replaceFolder([old], at(`${old}\\In\\a.mp3`), old, `${old}\\In`), [`${old}\\In`]); // a folder inside the old one
  assert.deepEqual(replaceFolder(['c:/music/rythme/'], [], old, next), [next]);
});

test('a folder takes the spelling of the download folder, the others stay as they are', () => {
  assert.deepEqual(respell(['D:\\Rock', 'C:\\Music\\rythMe'], 'C:\\Music\\RythMe'), ['D:\\Rock', 'C:\\Music\\RythMe']);
  assert.deepEqual(respell(['C:\\Music', 'C:\\Music\\rythMe\\In'], 'C:\\Music\\RythMe'), ['C:\\Music', 'C:\\Music\\rythMe\\In']);
});

test('a song in two chosen folders is listed once', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rythme-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'in'));
  await writeFile(path.join(root, 'a.mp3'), '');
  await writeFile(path.join(root, 'in', 'b.mp3'), '');
  assert.deepEqual((await scan([root, path.join(root, 'in')])).map(x => x.title).sort(), ['a', 'b']);
});

test('songs on a drive that is unplugged stay in the list', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rythme-')), gone = path.join(root, 'usb');
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'a.mp3'), '');
  await mkdir(gone);
  await writeFile(path.join(gone, 'b.mp3'), '');
  const known = await scan([root, gone]);
  await rm(gone, { recursive: true });
  assert.deepEqual((await scan([gone], null, null, known)).map(x => x.title), ['b']);
  assert.deepEqual((await scan([root], null, null, known)).map(x => x.title), ['a'], 'a file deleted from a folder that is there goes');
});

test('a second scan reads only new and changed files', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rythme-')), file = n => path.join(root, n);
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const n of ['a.mp3', 'b.mp3', 'c.mp3']) await writeFile(file(n), '');
  const first = await scan([root]);
  // A mark on the known songs shows which ones were taken over.
  const known = first.map(x => ({ ...x, album: 'kept' }));
  await writeFile(file('b.mp3'), 'changed');
  await writeFile(file('d.mp3'), '');
  await rm(file('c.mp3'));
  const again = Object.fromEntries((await scan([root], null, null, known)).map(x => [x.title, x.album]));
  assert.deepEqual(again, { a: 'kept', b: '', d: '' });
  // Songs from an older version have no stamp, and a lost cover has to be made again.
  assert.equal((await scan([file('.')], null, null, [{ ...known[0], stamp: undefined }])).find(x => x.title === 'a').album, '');
  assert.equal((await scan([root], null, null, [{ ...known[0], thumb: '/covers/x.jpg' }])).find(x => x.title === 'a').album, '');
});
