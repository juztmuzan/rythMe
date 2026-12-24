import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ffmpegPath } from '../lib/decode.mjs';
import { inspect, stopInspect, flacInfo } from '../lib/inspect.mjs';
import { createCheck, judge, mdct, mp3Lines } from '../renderer/js/sound-check.mjs';

const skip = ffmpegPath() ? false : 'ffmpeg is not installed';
const dir = mkdtempSync(path.join(os.tmpdir(), 'rythme-inspect-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));
const at = name => path.join(dir, name);
const ff = (...args) => execFileSync(ffmpegPath(), ['-v', 'error', '-y', ...args]);
/** Eight seconds of notes over pink noise, different left and right: enough like music for an encoder. */
function song(name = 'song.flac') {
  ff('-f', 'lavfi', '-i', 'anoisesrc=c=pink:a=.25:r=44100:d=8:seed=1', '-f', 'lavfi', '-i', 'anoisesrc=c=pink:a=.25:r=44100:d=8:seed=2',
    '-f', 'lavfi', '-i', 'aevalsrc=.2*sin(2*PI*220*t)+.1*sin(2*PI*1760*t)*(1+sin(2*PI*2*t)):s=44100:d=8',
    '-filter_complex', '[0][2]amix=normalize=0[l];[1][2]amix=normalize=0[r];[l][r]join=inputs=2:channel_layout=stereo', '-sample_fmt', 's16', at(name));
  return at(name);
}
const src = skip ? '' : song();

test('noise of one step comes out as lines of one step', () => {
  let seed = 1; const noise = Float64Array.from({ length: 8192 }, () => { let s = 0; for (let i = 0; i < 12; i++) s += (seed = seed * 16807 % 2147483647) / 2147483647; return s - 6; });
  const power = v => v.reduce((a, b) => a + b * b, 0) / v.length;
  const flat = new Float64Array(2048).fill(Math.SQRT1_2), out = new Float64Array(1024), mp3 = mp3Lines(), lines = new Float64Array(576);
  mdct(1024)(noise, 0, flat, out);
  mp3.lines(mp3.bands(noise, 0, 40), 0, lines);
  assert.ok(Math.abs(power(out) - 1) < .2, `mdct ${power(out)}`);
  assert.ok(Math.abs(power(lines) - 1) < .25, `mp3 ${power(lines)}`);
});

test('a lossless song is whole, uses all its bits and shows no traces', { skip }, async () => {
  const seen = [], r = await inspect(src, done => seen.push(done));
  assert.equal(r.verdict, 'clean', r.signs.join());
  assert.equal(r.whole, 'same');
  assert.equal(r.carried, 16);
  assert.equal(r.frames, 8 * 44100);
  assert.ok(seen.length && seen.at(-1) <= 1);
  assert.equal((await flacInfo(src)).total, r.frames);
});

test('a song that was MP3 or AAC once is recognised in its lossless copy', { skip }, async () => {
  for (const [codec, ext, want] of [['libmp3lame', 'mp3', /MP3/], ['aac', 'm4a', /AAC/]]) {
    ff('-i', src, '-c:a', codec, '-b:a', '160k', at(`x.${ext}`));
    ff('-i', at(`x.${ext}`), '-c:a', 'flac', '-sample_fmt', 's16', at(`${ext}.flac`));
    const r = await inspect(at(`${ext}.flac`));
    assert.equal(r.verdict, 'lossy', JSON.stringify(r.trace));
    assert.match(r.trace.codec, want);
  }
  assert.equal((await inspect(at('x.mp3'))).verdict, 'plain');
});

test('sixteen bits saved as twenty-four are told apart', { skip }, async () => {
  ff('-i', src, '-c:a', 'flac', '-sample_fmt', 's32', '-bits_per_raw_sample', '24', at('24.flac'));
  const r = await inspect(at('24.flac'));
  assert.equal(r.verdict, 'raised');
  assert.deepEqual([r.bits, r.carried], [24, 16]);
});

test('a file cut in half is damaged', { skip }, async () => {
  const b = readFileSync(src);
  writeFileSync(at('half.flac'), b.subarray(0, b.length / 2));
  const r = await inspect(at('half.flac'));
  assert.equal(r.verdict, 'damaged');
  assert.ok(r.signs.includes('short'));
});

test('what is playing can be looked at again and again while it goes on', () => {
  const check = createCheck({ rate: 48000, channels: 2, total: 48000 * 12 }), block = new Int32Array(48000 * 2);
  let last;
  for (let s = 0; s < 12; s++) {
    // Noise up to 24 kHz through a short average is loud below and quiet above; both sides alike.
    for (let i = 0; i < 48000; i++) block[i * 2] = block[i * 2 + 1] = (Math.random() - .5) * 2 ** 30;
    check.feed(block);
    last = check.finish({ trace: false });
    assert.equal(last.seconds, s + 1);
  }
  assert.ok(last.mono);
  assert.ok(Math.abs(last.sides[0].rms - 20 * Math.log10(.25 / Math.sqrt(3))) < .3, `rms ${last.sides[0].rms}`);
  assert.ok(last.reach > 22000);
});

test('a cut in the spectrum alone only raises a doubt', () => {
  const f = { lossless: true, sides: [{ peak: -1 }], seconds: 100, rate: 44100, bits: 16, carried: 16, cutoff: { hz: 16000 } };
  assert.deepEqual(judge(f), { verdict: 'doubt', signs: ['cut'] });
  assert.deepEqual(judge({ ...f, rate: 96000, bits: 24, carried: 24, cutoff: { hz: 21900 } }), { verdict: 'doubt', signs: ['rate'] });
  assert.equal(judge({ ...f, cutoff: { hz: 20500 } }).verdict, 'clean');
});

test('a check that was stopped tells nothing, and the next one starts afresh', { skip }, async () => {
  ff('-i', src, '-metadata', 'title=again', '-c:a', 'copy', at('again.flac'));
  let begun;
  const running = new Promise(r => { begun = r; }), first = inspect(at('again.flac'), begun);
  first.catch(() => {});
  await running;
  stopInspect();
  await assert.rejects(first, /stopped/);
  assert.equal((await inspect(at('again.flac'))).verdict, 'clean');
});
