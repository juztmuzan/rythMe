import { test } from 'node:test';
import assert from 'node:assert/strict';
import { span, lastDays } from '../renderer/js/spans.mjs';

const at = (...a) => +new Date(...a), friday = new Date(2026, 11, 25, 12);

test('a running week is compared with the same part of the week before', () => {
  const w = span('pekan', 0, friday);
  assert.deepEqual([w.from, w.to, w.days, w.running], [at(2026, 11, 21), at(2026, 11, 28), 7, true]);
  assert.deepEqual([w.prevFrom, w.prevTo], [at(2026, 11, 14), at(2026, 11, 18, 12)]);
});

test('a finished stretch is compared with all of the one before', () => {
  const m = span('bulan', 1, friday);
  assert.deepEqual([m.from, m.to, m.days, m.running], [at(2026, 10, 1), at(2026, 11, 1), 30, false]);
  assert.deepEqual([m.prevFrom, m.prevTo], [at(2026, 9, 1), at(2026, 10, 1)]);
});

test('Sunday belongs to the week that began on Monday, and leap years have 366 days', () => {
  assert.equal(span('pekan', 0, new Date(2026, 11, 27, 23)).from, at(2026, 11, 21));
  assert.equal(span('tahun', 0, new Date(2028, 5, 1)).days, 366);
});

test('a short month before a long one is never counted past its end', () => {
  const m = span('bulan', 0, new Date(2027, 2, 31, 20));
  assert.equal(m.prevTo, at(2027, 2, 1));
});

test('the last 28 days are 28 calendar days', () => {
  assert.equal(lastDays(28, friday), at(2026, 10, 28));
});
