import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, readdir, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createStore } from '../lib/store.mjs';

const plain = { isEncryptionAvailable: () => false };
const open = async dir => { const s = createStore(dir, plain); return { s, problem: await s.load() }; };
const temp = async t => { const d = await mkdtemp(path.join(tmpdir(), 'rythme-')); t.after(() => rm(d, { recursive: true, force: true })); return d; };

test('everything the app saves is still there after a restart', async t => {
  const dir = await temp(t);
  let { s } = await open(dir);
  globalThis.window = { api: { store: { get: async k => s.get(k), set: async (k, v) => s.set(k, v) } } };
  const { state, save, loadState, on } = await import('../renderer/js/state.js');
  const failed = [];
  on('saveFailed', k => failed.push(k));

  // All persisted keys, read from the page's own list, so a new one can't be forgotten in the store.
  const src = await readFile(new URL('../renderer/js/state.js', import.meta.url), 'utf8');
  const keys = [...src.match(/const PERSIST = \[([\s\S]*?)\]/)[1].matchAll(/'(\w+)'/g)].map(m => m[1]);
  assert.ok(keys.includes('lyricCustom') && keys.includes('streakSaves'));

  state.lyricCustom = { abc: '[00:01.00]halo' };
  state.streakSaves = ['Mon Dec 21 2026'];
  for (const k of ['settings', ...keys]) save(k, 0);
  await new Promise(r => setTimeout(r, 100));
  await s.flush();
  assert.deepEqual(failed, []);

  ({ s } = await open(dir));
  state.lyricCustom = {}; state.streakSaves = [];
  await loadState();
  assert.deepEqual(state.lyricCustom, { abc: '[00:01.00]halo' });
  assert.deepEqual(state.streakSaves, ['Mon Dec 21 2026']);
});

test('changes that come close together are written once, and none is lost', async t => {
  const dir = await temp(t), { s } = await open(dir), file = path.join(dir, 'library.json');
  const first = s.set('volume', 0.1), all = [s.set('volume', 0.2), s.set('liked', [{ id: 'a' }]), s.set('volume', 0.3)];
  await Promise.all([first, ...all]);
  assert.equal(new Set(all).size, 1);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { volume: 0.3, liked: [{ id: 'a' }] });
  const during = s.set('volume', 0.4);
  await new Promise(r => setTimeout(r, 0)); // that write is on its way now
  s.set('volume', 0.5);
  await during; await s.flush();
  assert.equal(JSON.parse(await readFile(file, 'utf8')).volume, 0.5);
});

test('first run starts empty without a warning', async t => {
  const { s, problem } = await open(await temp(t));
  assert.equal(problem, null);
  assert.deepEqual(s.all(), {});
});

for (const [name, bad] of [['cut off', '{"liked":[{"id":"x"}'], ['empty', ''], ['not an object', 'null']]) {
  test(`a library that is ${name} is set aside and the backup is used`, async t => {
    const dir = await temp(t);
    const lib = path.join(dir, 'library.json');
    await (await open(dir)).s.set('liked', [{ id: 'a' }]);
    await open(dir); // a good start makes the backup
    await writeFile(lib, bad);
    const { s, problem } = await open(dir);
    assert.equal(problem.restored, true);
    assert.equal(await readFile(problem.kept, 'utf8'), bad);
    assert.deepEqual(s.get('liked'), [{ id: 'a' }]);
    assert.deepEqual(JSON.parse(await readFile(lib, 'utf8')).liked, [{ id: 'a' }]); // on disk, before any change
  });
}

test('without a backup the broken file is still kept', async t => {
  const dir = await temp(t);
  await writeFile(path.join(dir, 'library.json'), 'BROKEN');
  const { s, problem } = await open(dir);
  assert.equal(problem.restored, false);
  await s.set('volume', 0.5);
  assert.equal(await readFile(problem.kept, 'utf8'), 'BROKEN');
  assert.equal((await readdir(dir)).filter(f => f.includes('rusak')).length, 1);
});

test('a failed write is reported and does not block the next one', async t => {
  const dir = await temp(t);
  const { s } = await open(dir);
  await mkdir(path.join(dir, 'library.json.tmp')); // makes the write fail
  await assert.rejects(s.set('volume', 0.1));
  await rm(path.join(dir, 'library.json.tmp'), { recursive: true });
  await s.set('volume', 0.2);
  assert.equal(JSON.parse(await readFile(path.join(dir, 'library.json'), 'utf8')).volume, 0.2);
});

test('secrets saved at the same moment are all kept', async t => {
  const dir = await temp(t);
  const { s } = await open(dir);
  await Promise.all([s.setSecret('ytCookie', 'a'), s.setSecret('spotifyCookies', [{ name: 'sp_dc' }]), s.setSecret('ytCookie', 'b')]);
  const again = (await open(dir)).s;
  assert.equal(again.secret('ytCookie'), 'b');
  assert.deepEqual(again.secret('spotifyCookies'), [{ name: 'sp_dc' }]);
});
