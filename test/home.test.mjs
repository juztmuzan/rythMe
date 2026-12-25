import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { homeFor, forgetAccounts } from '../lib/home.mjs';

const setup = (t, ...names) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'rythme-home-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const n of names) { mkdirSync(path.join(dir, n)); writeFileSync(path.join(dir, n, 'library.json'), n); }
  return { dir, find: move => homeFor(dir, 'RythMe', ['Lumewave', 'Senandung'], move), read: n => readFileSync(path.join(dir, n, 'library.json'), 'utf8') };
};

test('the library moves to the new name once, from the latest earlier name', t => {
  const { dir, find, read } = setup(t, 'Senandung', 'Lumewave');
  assert.equal(find(true), path.join(dir, 'RythMe'));
  assert.equal(read('RythMe'), 'Lumewave');
  assert.equal(find(true), path.join(dir, 'RythMe'));
  assert.equal(read('Senandung'), 'Senandung');
});

test('without moving, the earlier folder is used where it is', t => {
  const { dir, find } = setup(t, 'Lumewave');
  assert.equal(find(false), path.join(dir, 'Lumewave'));
  assert.ok(!existsSync(path.join(dir, 'RythMe')));
});

test('a library under the new name is never replaced, and a new user gets the new name', t => {
  const both = setup(t, 'RythMe', 'Lumewave');
  assert.equal(both.find(true), path.join(both.dir, 'RythMe'));
  assert.equal(both.read('RythMe'), 'RythMe');
  assert.equal(both.read('Lumewave'), 'Lumewave');
  const none = setup(t);
  assert.equal(none.find(true), path.join(none.dir, 'RythMe'));
});

test('the empty folder Electron makes under the new name does not hide the library', t => {
  const { dir, find, read } = setup(t, 'Lumewave');
  mkdirSync(path.join(dir, 'RythMe'));
  assert.equal(find(true), path.join(dir, 'RythMe'));
  assert.equal(read('RythMe'), 'Lumewave');
});

test('a new folder that already holds other files is left alone, and the library stays in use', t => {
  const { dir, find } = setup(t, 'Lumewave');
  mkdirSync(path.join(dir, 'RythMe'));
  writeFileSync(path.join(dir, 'RythMe', 'Local State'), '{}');
  assert.equal(find(true), path.join(dir, 'Lumewave'));
  assert.ok(existsSync(path.join(dir, 'RythMe', 'Local State')));
});

test('old sign-ins are removed, and only those', async t => {
  const { dir } = setup(t, 'RythMe'), home = path.join(dir, 'RythMe'), has = f => existsSync(path.join(home, f));
  for (const d of ['Partitions/ytmusic', 'Partitions/other', 'covers']) mkdirSync(path.join(home, d), { recursive: true });
  writeFileSync(path.join(home, 'secrets.bin'), 'x');
  await forgetAccounts(home);
  await forgetAccounts(home); // nothing left to remove
  assert.deepEqual(['secrets.bin', 'Partitions/ytmusic', 'Partitions/other', 'covers', 'library.json'].map(has), [false, false, true, true, true]);
});
