import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ffmpegPath, probe, toFlac } from '../lib/decode.mjs';

const skip = ffmpegPath() ? false : 'ffmpeg is not installed';
const dir = mkdtempSync(path.join(os.tmpdir(), 'rythme-decode-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));
const tone = (name, ...args) => {
  const p = path.join(dir, name);
  execFileSync(ffmpegPath(), ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', '-metadata', 'title=Nada; uji', ...args, p]);
  return p;
};

test('a surround Dolby file becomes a stereo FLAC of the same length, made once', { skip }, async () => {
  const src = tone('a.eac3', '-ac', '6', '-c:a', 'eac3');
  const cache = path.join(dir, 'cache');
  const [a, b] = await Promise.all([toFlac(src, 'x', cache), toFlac(src, 'x', cache)]);
  assert.equal(a, b);
  assert.deepEqual(readdirSync(cache), [path.basename(a)]);
  const p = await probe(a);
  assert.equal(p.codec, 'flac');
  assert.equal(p.channels, 2);
  assert.ok(Math.abs(p.duration - 3) < 0.1);
});

test('length, codec and title are read from a format the tag reader does not know', { skip }, async () => {
  const p = await probe(tone('b.caf', '-c:a', 'alac'));
  assert.equal(p.codec, 'alac');
  assert.equal(p.sampleRate, 44100);
  assert.equal(p.tags.title, 'Nada; uji');
  assert.ok(Math.abs(p.duration - 3) < 0.1);
});

test('a file without readable sound is refused and leaves nothing behind', { skip }, async () => {
  const bad = path.join(dir, 'bad.m4a');
  writeFileSync(bad, Buffer.alloc(50000, 7));
  const cache = path.join(dir, 'cache-bad');
  await assert.rejects(toFlac(bad, 'y', cache));
  assert.deepEqual(readdirSync(cache), []);
});
