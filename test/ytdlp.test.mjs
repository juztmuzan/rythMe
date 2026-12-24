import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setUserData, updateIfDue, ytdlpPath } from '../lib/ytdlp.mjs';

/** An app folder with a shipped yt-dlp that is a text file: its text is its version, 'broken' doesn't run. */
async function setup(t, renew) {
  const root = await mkdtemp(path.join(tmpdir(), 'rythme-yt-')), from = path.join(root, 'shipped');
  t.after(() => rm(root, { recursive: true, force: true }));
  t.mock.method(console, 'log', () => {}); t.mock.method(console, 'warn', () => {});
  await writeFile(from, 'old');
  setUserData(root);
  const data = {}, calls = [], store = { get: k => data[k], set: async (k, v) => { data[k] = v; } };
  const run = async (exe, [arg]) => {
    if (arg === '-U') { calls.push(arg); return renew(exe); }
    const version = await readFile(exe, 'utf8');
    if (version === 'broken') throw new Error('does not run');
    return version;
  };
  return { data, calls, from, own: path.join(root, 'ytdlp', process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp'), go: () => updateIfDue(store, { from, run }) };
}

test('yt-dlp is renewed in a copy of its own, used at once, and looked at once a day', async t => {
  const { data, calls, from, own, go } = await setup(t, exe => writeFile(exe, 'new'));
  assert.notEqual(ytdlpPath(), own);
  await Promise.all([go(), go()]);
  assert.equal(ytdlpPath(), own);
  assert.equal(await readFile(own, 'utf8'), 'new');
  assert.equal(await readFile(from, 'utf8'), 'old');
  await go();
  assert.equal(calls.length, 1);
  data.ytdlpLastCheck -= 25 * 3600e3;
  await go();
  data.ytdlpLastCheck = Date.now() + 1e9; // the clock was ahead once
  await go();
  assert.equal(calls.length, 3);
});

test('without internet yt-dlp stays as it is and the next try is not put off', async t => {
  const { data, calls, own, go } = await setup(t, async () => { throw new Error('offline'); });
  await go(); await go();
  assert.equal(calls.length, 2);
  assert.equal(data.ytdlpLastCheck, undefined);
  assert.equal(ytdlpPath(), own);
});

test('a new yt-dlp that does not run makes way for the shipped one', async t => {
  const { data, own, go } = await setup(t, exe => writeFile(exe, 'broken'));
  await go();
  assert.equal(existsSync(own), false);
  assert.notEqual(ytdlpPath(), own);
  assert.equal(data.ytdlpLastCheck, undefined);
});
