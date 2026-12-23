import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { homeFor } from '../lib/home.mjs';

const setup = (t, ...names) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'rythme-home-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const n of names) { mkdirSync(path.join(dir, n)); writeFileSync(path.join(dir, n, 'library.json'), n); }
  return { dir, find: move => homeFor(dir, 'rythMe', ['Lumewave', 'Senandung'], move), read: n => readFileSync(path.join(dir, n, 'library.json'), 'utf8') };
};

test('the library moves to the new name once, from the latest earlier name', t => {
  const { dir, find, read } = setup(t, 'Senandung', 'Lumewave');
  assert.equal(find(true), path.join(dir, 'rythMe'));
  assert.equal(read('rythMe'), 'Lumewave');
  assert.equal(find(true), path.join(dir, 'rythMe'));
  assert.equal(read('Senandung'), 'Senandung');
});

test('without moving, the earlier folder is used where it is', t => {
  const { dir, find } = setup(t, 'Lumewave');
  assert.equal(find(false), path.join(dir, 'Lumewave'));
  assert.ok(!existsSync(path.join(dir, 'rythMe')));
});

test('a library under the new name is never replaced, and a new user gets the new name', t => {
  const both = setup(t, 'rythMe', 'Lumewave');
  assert.equal(both.find(true), path.join(both.dir, 'rythMe'));
  assert.equal(both.read('rythMe'), 'rythMe');
  assert.equal(both.read('Lumewave'), 'Lumewave');
  const none = setup(t);
  assert.equal(none.find(true), path.join(none.dir, 'rythMe'));
});

test('the empty folder Electron makes under the new name does not hide the library', t => {
  const { dir, find, read } = setup(t, 'Lumewave');
  mkdirSync(path.join(dir, 'rythMe'));
  assert.equal(find(true), path.join(dir, 'rythMe'));
  assert.equal(read('rythMe'), 'Lumewave');
});

test('a new folder that already holds other files is left alone, and the library stays in use', t => {
  const { dir, find } = setup(t, 'Lumewave');
  mkdirSync(path.join(dir, 'rythMe'));
  writeFileSync(path.join(dir, 'rythMe', 'Local State'), '{}');
  assert.equal(find(true), path.join(dir, 'Lumewave'));
  assert.ok(existsSync(path.join(dir, 'rythMe', 'Local State')));
});
