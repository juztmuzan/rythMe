import test from 'node:test';
import assert from 'node:assert/strict';
import { rowAt, timed, verses, fillRows, typed, lamp, rowSizes } from '../renderer/js/verse.mjs';

const line = (text, time, end) => { const w = text.split(' '), step = (end - time) / w.length; return { text, time, end, words: w.map((t, i) => ({ text: t, time: time + i * step })) }; };
const song = ['How can you stand and watch', 'And I\'ve been waiting for the sunset', 'But you\'re never sorry', 'Oh', '', 'I could have told you every single thing that you wanted to hear, but you walked away', 'How can you stand and watch', 'Stay with me tonight'].map((t, i) => (t ? line(t, i * 5, i * 5 + 4) : { text: '', time: i * 5, end: i * 5, words: [] }));

test('dynamic: every word stays, in order, on at most five rows', () => {
  for (const aspect of [0.7, 1.3, 2.4]) {
    const all = verses(song, aspect);
    assert.equal(all.flatMap(v => v.rows.flatMap(r => r.words.map(w => w.text))).join(' '), song.filter(l => l.text).map(l => l.text).join(' '));
    for (const v of all) {
      assert.ok(v.rows.length >= 1 && v.rows.length <= 5);
      assert.ok(v.rows.every(r => r.words.length));
      assert.equal(Math.max(...v.rows.map(r => r.scale)), 1, 'one row is the largest');
    }
  }
});

test('dynamic: the right edge steps in and out, so no arrangement is a box', () => {
  for (const aspect of [0.7, 1.3, 2.4]) for (const v of verses(song, aspect)) {
    for (let i = 1; i < v.rows.length; i++) assert.notEqual(v.rows[i].scale, v.rows[i - 1].scale);
    const wide = v.rows.map(r => r.words.map(w => w.text).join(' ').length * r.scale);
    if (wide.length > 1) assert.ok(Math.min(...wide) < Math.max(...wide) * .86, v.rows.map(r => r.words.map(w => w.text).join(' ')).join(' / '));
  }
});

test('dynamic: rows fit the area, grow together and stay one block', () => {
  const row = (letters, scale) => ({ wide: letters * .62 * scale, tall: .76 * scale });
  for (const rows of [[row(3, .6), row(3, 1), row(5, .6)], [row(11, .5), row(4, 1), row(9, .5)], [row(6, 1), row(11, .7)], [row(2, 1)], [row(15, 1), row(13, .7)]]) for (const [W, H] of [[700, 505], [380, 280], [900, 230]]) {
    const { size, gap, height } = fillRows(rows, W, H);
    for (const r of rows) assert.ok(size * r.wide <= W + 1e-6, 'inside the width');
    assert.ok(height <= H + 1e-6, 'inside the height');
    assert.ok(gap <= size * .3 + 1e-6, 'no row drifts away');
  }
  assert.ok(Math.abs(fillRows([row(3, .6), row(3, 1), row(5, .6)], 760, 505).height - 505) < 1e-6, 'from the top to the bottom');
});

test('dynamic: neighbours never share an arrangement, and the same song always looks the same', () => {
  const all = verses(song, 1.3);
  for (let i = 1; i < all.length; i++) if (all[i].rows.length > 1) assert.notEqual(all[i].look, all[i - 1].look);
  assert.deepEqual(verses(song, 1.3), all);
});

test('dynamic: a long line is cut into parts that follow the singing', () => {
  const parts = verses(song, 1.3).filter(v => v.line === 5);
  assert.ok(parts.length >= 2);
  for (let i = 1; i < parts.length; i++) assert.ok(parts[i].start > parts[i - 1].start);
  assert.equal(parts[0].start, 25);
});

test('dynamic: text without spaces is cut into words with times inside the line', () => {
  const [v] = verses([{ text: '君の名前を呼んでいる', time: 2, end: 6, words: [{ text: '君の名前を呼んでいる', time: 2 }] }], 1.3);
  const words = v.rows.flatMap(r => r.words);
  assert.ok(words.length > 1);
  assert.equal(words.map(w => w.text).join(''), '君の名前を呼んでいる');
  assert.ok(words.every((w, i) => w.time >= 2 && w.time < 6 && (!i || w.time > words[i - 1].time)));
});

test('typewriter: no letter before its word is sung, all of them at the end, never backwards', () => {
  const words = timed(line('And I\'ve been waiting', 10, 14)), full = 'And I\'ve been waiting';
  assert.equal(typed(words, 9.99, 1), 0);
  for (const pace of [1, .7, .35]) {
    let last = 0;
    for (let t = 10; t <= 14; t += .02) {
      const n = typed(words, t, pace), shown = full.slice(0, n);
      assert.ok(n >= last); last = n;
      const begun = words.filter(w => w.time <= t + 1e-9).length;
      assert.ok(shown.split(' ').filter(Boolean).length <= begun, `${shown} at ${t}`);
    }
    assert.equal(typed(words, 14, pace), full.length);
  }
});

test('typewriter: a faster pace is never behind a slower one', () => {
  const words = timed(line('waiting for the sunset', 0, 3));
  for (let t = 0; t < 3; t += .05) assert.ok(typed(words, t, .35) >= typed(words, t, 1));
});

test('break: one more dot with every third of the wait, all three just before the words', () => {
  assert.deepEqual([10, 12.9, 13.1, 15.9, 16.1, 18.9].map(t => lamp(t, 10, 19)), [0, 0, 1, 1, 2, 2]);
  assert.deepEqual([lamp(5, 10, 19), lamp(25, 10, 19)], [0, 2]);
});

test('typewriter on one row: no line is wider than the room, and most share one size', () => {
  const widths = [200, 400, 500, 600, 700, 800, 900, 950, 1000, 2400], sizes = rowSizes(widths, 900, 50);
  widths.forEach((w, i) => assert.ok(w * sizes[i] / 50 <= 900 + 1e-6));
  assert.ok(sizes.filter(s => s === sizes[0]).length >= 8);
  assert.deepEqual(rowSizes([100, 200], 900, 50), [50, 50]);
  // A larger size reaches every line that still has room, and none grows past it.
  const larger = rowSizes(widths.map(w => w * 1.5), 900, 75, 1.5);
  assert.ok(larger[0] > sizes[0] * 1.49);
  widths.forEach((w, i) => assert.ok(w * larger[i] / 50 <= 900 + 1e-6));
});

test('the row over the video: one line at a time, gone in a break and for pause marks', () => {
  const lines = [{ time: 5, end: 7, text: 'one' }, { time: 8, end: 10, text: 'two' }, { time: 20, end: 21, text: '♪' }, { time: 25, end: 27, text: 'three' }];
  const at = t => rowAt(lines, t);
  assert.deepEqual([0, 5, 7.9, 8, 11, 12, 20.5, 25, 28, 40].map(at), [-1, 0, 0, 1, 1, -1, -1, 3, 3, -1]);
});

test('dynamic: a very long line kept whole keeps every word and is set quickly', () => {
  const long = line(Array.from({ length: 45 }, (_, i) => `word${i}`).join(' '), 0, 20), from = performance.now(), [v] = verses([long], 1, true);
  assert.equal(v.rows.flatMap(r => r.words.map(w => w.text)).join(' '), long.text);
  assert.ok(performance.now() - from < 1000);
});
