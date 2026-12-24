import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createDownloads, fileName } from '../lib/downloads.mjs';

const wait = async (ok, ms = 3000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (ok()) return; await new Promise(r => setTimeout(r, 5)); } throw new Error('waited too long'); };
const song = (id, title = 'Title', artist = 'Artist') => ({ id: id.padEnd(11, '_'), kind: 'song', title, artist, duration: 10 });

/** A service on a fresh folder with a made-up yt-dlp: `slow` ids never end, `bad` ones break off. */
async function setup(t, saved = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'rythme-dl-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const data = saved, files = new Map();
  const yt = { download: async (id, workDir, { signal, onInfo, onProgress } = {}) => {
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
    if (id.startsWith('bad')) throw new Error('fetch failed: ECONN');
    if (id.startsWith('slow')) {
      await new Promise((_, reject) => signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true }));
    }
    const out = path.join(workDir, `${id}.m4a`);
    await mkdir(workDir, { recursive: true });
    await writeFile(out, new Uint8Array(1000));
    onInfo?.({ total: 1000, ext: 'm4a' });
    onProgress?.(1000, 1000);
    return { path: out, bytes: 1000, ext: 'm4a' };
  } };
  const dl = createDownloads({ work: path.join(root, 'work'), home: path.join(root, 'home'), yt,
    store: { get: k => data[k], set: async (k, v) => { data[k] = v; } }, register: (id, f) => files.set(id, f), forget: id => files.delete(id) });
  return { root, dl, data, files };
}
const quiet = t => t.mock.method(console, 'error', () => {});

test('downloads get a readable name that Windows accepts, and never overwrite each other', async t => {
  assert.equal(fileName(song('a', 'What? / "Why"', 'AC/DC')), 'AC_DC - What_ _ _Why_');
  assert.equal(fileName({ title: 'con', artist: '', id: 'x' }), '_con');
  assert.equal(fileName({ title: '...', artist: '', id: 'x' }), 'x');
  const { dl, root, files } = await setup(t);
  await dl.init();
  dl.addMany([song('a'), song('b'), song('c')]);
  await wait(() => dl.snapshot().done.length === 3);
  assert.deepEqual((await readdir(path.join(root, 'home'))).sort(), ['Artist - Title (2).m4a', 'Artist - Title (3).m4a', 'Artist - Title.m4a']);
  assert.equal(new Set(files.values()).size, 3);
  assert.deepEqual(await readdir(path.join(root, 'work')), []);
});

test('a broken download says so and leaves no file; stopping leaves nothing at all', async t => {
  quiet(t);
  const { dl, root } = await setup(t);
  await dl.init();
  dl.addMany([song('bad'), song('slow')]);
  await wait(() => dl.snapshot().items.some(i => i.status === 'failed'));
  assert.equal(dl.snapshot().items.find(i => i.status === 'failed').err, 'Koneksi terputus');
  dl.cancel([song('bad').id, song('slow').id]);
  await wait(() => !dl.snapshot().items.length);
  await wait(() => !existsSync(path.join(root, 'work', song('slow').id + '.part')));
  assert.equal(existsSync(path.join(root, 'home')), false);
});

test('another folder takes the downloads along, and removing deletes only the song', async t => {
  const { dl, root, data, files } = await setup(t);
  await dl.init();
  dl.addMany([song('a', 'One'), song('b', 'Two')]);
  await wait(() => dl.snapshot().done.length === 2);
  const next = path.join(root, 'next');
  await mkdir(next); await writeFile(path.join(next, 'mine.part'), 'x'); await writeFile(path.join(next, 'Artist - One.m4a'), 'mine');
  assert.deepEqual(await dl.setDir(next), { moved: 2, left: 0 });
  assert.equal(data.downloadDir, next);
  assert.deepEqual((await readdir(next)).sort(), ['Artist - One (2).m4a', 'Artist - One.m4a', 'Artist - Two.m4a', 'mine.part']);
  assert.equal(files.get(song('a').id), path.join(next, 'Artist - One (2).m4a'));
  await dl.remove([song('a').id]);
  assert.deepEqual((await readdir(next)).sort(), ['Artist - One.m4a', 'Artist - Two.m4a', 'mine.part']);
  assert.equal(await readFile(path.join(next, 'Artist - One.m4a'), 'utf8'), 'mine');
  assert.deepEqual(data.downloads.map(d => d.title), ['Two']);
});

test('at the start: hidden first downloads move out, an unplugged drive is remembered, a deleted file is not', async t => {
  const data = {};
  const { dl, root, files } = await setup(t, data);
  const at = (...p) => path.join(root, ...p), entry = (id, p, title) => ({ ...song(id, title), path: p, bytes: 1, ext: 'm4a' });
  await mkdir(at('work')); await mkdir(at('there'));
  await writeFile(at('work', 'old.m4a'), 'x'); await writeFile(at('work', 'half.part'), 'x'); await writeFile(at('there', 'secret.txt'), 'x');
  data.downloads = [entry('old', at('work', 'old.m4a'), 'Old'), entry('usb', at('unplugged', 'a.m4a'), 'Usb'), entry('gone', at('there', 'gone.m4a'), 'Gone'), entry('txt', at('there', 'secret.txt'), 'Txt')];
  await dl.init();
  assert.deepEqual(dl.snapshot().done.map(d => d.title), ['Old']);
  assert.equal(files.get(song('old').id), at('home', 'Artist - Old.m4a'));
  assert.deepEqual(await readdir(at('work')), []);
  assert.deepEqual(data.downloads.map(d => d.title), ['Old', 'Usb']);
  assert.equal(existsSync(at('there', 'secret.txt')), true);
});
