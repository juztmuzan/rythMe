import test from 'node:test';
import assert from 'node:assert/strict';
import { PitchShifter } from '../renderer/js/pitch.mjs';
import { Effects } from '../renderer/js/fx.mjs';
import { EFFECTS, engineSound, rateOf, turnOf } from '../renderer/js/styles.mjs';

const RATE = 48000;
const base = { tone: Array(10).fill(0), treble: 0, turn: 1, tempo: 1, pitch: 0, reverb: 0, style: 'normal' };
const tone = (hz, n, a = 0.4) => Float32Array.from({ length: n }, (_, i) => a * Math.sin(2 * Math.PI * hz * i / RATE));
const blocks = (l, r, work) => { const L = new Float32Array(l.length), R = new Float32Array(l.length); for (let i = 0; i + 128 <= l.length; i += 128) work([l.subarray(i, i + 128), r.subarray(i, i + 128)], [L.subarray(i, i + 128), R.subarray(i, i + 128)]); return [L, R]; };
/** Share of the energy of x that lies at hz, 0 to 1. */
const purity = (x, hz) => {
  let c = 0, s = 0, e = 0, w2 = 0;
  x.forEach((v, i) => { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / x.length), a = 2 * Math.PI * hz * i / RATE; c += v * w * Math.cos(a); s += v * w * Math.sin(a); e += v * v * w; w2 += w; });
  return 2 * (c * c + s * s) / (e * w2);
};
const rms = x => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

for (const [name, semis] of [['an octave down', -12], ['two semitones up', 2], ['an octave up', 12]]) test(`pitch: a note moves ${name} and stays clean`, () => {
  const p = new PitchShifter(RATE), ratio = 2 ** (semis / 12), x = tone(440, RATE * 1.5);
  const [L, R] = blocks(x, x, (i, o) => p.process(i, o, ratio, 1));
  const y = L.slice(RATE / 2, RATE * 1.4);
  assert.ok(purity(y, 440 * ratio) > 0.9999, `purity ${purity(y, 440 * ratio)}`);
  assert.ok(Math.abs(20 * Math.log10(rms(y) / rms(x))) < 0.5, `level ${rms(y) / rms(x)}`);
  assert.ok(L.slice(RATE / 2).every((v, i) => Math.abs(v - R[RATE / 2 + i]) < 2e-4)); // the same on both sides once the note stands
});

test('effects: nothing chosen leaves the sound as it is, 5 ms later', () => {
  const fx = new Effects(RATE), x = tone(300, 9600, 0.99);
  const [L] = blocks(x, x, (i, o) => { o[0].set(i[0]); o[1].set(i[1]); fx.process(o, i); });
  assert.ok(L.slice(240, 9000).every((v, i) => v === x[i]));
});

test('effects: every style stays below -1 dB, close to the loudness of the song, and leaves nothing behind', () => {
  let seed = 7;
  const noise = () => ((seed = seed * 16807 % 2147483647) / 2147483647) * 2 - 1;
  const n = RATE * 6, l = new Float32Array(n), r = new Float32Array(n);
  for (let i = 0, a = 0, b = 0; i < n; i++) { const beat = Math.exp(-(i % 24000) / 5000); a += (noise() - a) * 0.2; b += (noise() - b) * 0.2; l[i] = 0.9 * beat * Math.sin(i * 0.0105) * 0.5 + a * 0.6; r[i] = 0.9 * beat * Math.sin(i * 0.0105) * 0.5 + b * 0.6; }
  for (const style of Object.keys(EFFECTS)) {
    const fx = new Effects(RATE), s = engineSound({ ...base, style }, null);
    fx.set({ ...s, match: true, limit: true });
    const [L, R] = blocks(l, r, (i, o) => { o[0].set(i[0]); o[1].set(i[1]); fx.process(o, i); });
    for (const x of [L, R]) for (const v of x) if (!(Math.abs(v) <= 10 ** -0.05 + 1e-6)) assert.fail(`${style}: ${v}`);
    const late = x => rms(x.slice(RATE * 4, RATE * 5.9)), d = 20 * Math.log10(Math.hypot(late(L), late(R)) / Math.hypot(late(l), late(r)));
    assert.ok(Math.abs(d) < 3.5, `${style}: ${d.toFixed(1)} dB`);
    fx.set({});
    const hush = new Float32Array(RATE * 2);
    const [Q] = blocks(hush, hush, (i, o) => { o[0].set(i[0]); o[1].set(i[1]); fx.process(o, i); });
    assert.equal(rms(Q.slice(RATE)), 0, `${style} keeps sounding after it was switched off`);
  }
});

test('styles: speed and key come from the source, the engine only adds what it cannot do', () => {
  assert.equal(turnOf({ ...base, style: 'nightcore', turn: 1.2 }), 1.35); // never past the end of Laju
  assert.equal(rateOf({ ...base, style: 'slowed', tempo: 1.25 }), 1.08);
  assert.equal(engineSound({ ...base, style: 'spedup' }, null).pitch, 0);
  assert.ok(Math.abs(engineSound({ ...base, style: 'spedup', tempo: 2 }, null).pitch + 12) < 0.01);
  assert.ok(Math.abs(engineSound({ ...base, style: 'spedup' }, null, { tapeWorks: false }).pitch - 2.57) < 0.01);
  assert.deepEqual(engineSound({ ...base, treble: 0.5 }, { filters: [{ type: 'peaking', f: 90, gain: 2, q: 1 }] }).fix.filters.map(f => [f.f, f.gain]), [[4000, 3], [90, 2]]);
  const plain = engineSound({ ...base, style: 'lofi', reverb: 1, tone: Array(10).fill(6), pitch: 3 }, { filters: [] }, { plain: true });
  assert.deepEqual([plain.lofi, plain.room, plain.fix, Math.max(...plain.tone), plain.own], [false, 0, null, 0, 3]);
});
