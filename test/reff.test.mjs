import test from 'node:test';
import assert from 'node:assert/strict';
import { reffSpans } from '../renderer/js/reff.mjs';

const song = (...texts) => texts.map((text, i) => ({ time: i * 4, text }));

test('the chorus is the block that comes back, from its first line to the end of its last', () => {
  const lines = song('One', 'Two', 'Stay with me', 'Hold the night', 'Never let go', 'Three', 'Four', 'Stay with me!', 'Hold the night', 'Never let go');
  assert.deepEqual(reffSpans(lines), [{ start: 8, end: 20 }, { start: 28, end: 42 }]);
});

test('a chorus sung three times beats a longer block sung twice when it covers more lines', () => {
  const c = ['A a', 'B b', 'C c', 'D d', 'E e'];
  assert.deepEqual(reffSpans(song(...c, 'x', ...c, 'F f', 'y', ...c, 'F f')).map(s => s.start), [0, 24, 52]);
});

test('single repeated lines, one line repeated, and backing vocals make no chorus', () => {
  assert.deepEqual(reffSpans(song('Hey now', 'One', 'Hey now', 'Two', 'Hey now')), []);
  assert.deepEqual(reffSpans(song('La la', 'La la', 'La la', 'La la', 'La la', 'La la')), []);
  assert.deepEqual(reffSpans(song('A', 'B', '(ooh)', 'C', 'x', 'A', 'B', 'C')).map(s => s.start), [0, 20]);
  assert.deepEqual(reffSpans([]), []);
});
