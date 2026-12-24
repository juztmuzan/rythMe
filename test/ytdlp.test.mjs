import test from 'node:test';
import assert from 'node:assert/strict';
import { newer } from '../lib/ytdlp.mjs';

test('a yt-dlp update is recognised as newer when its date is later, numerically', () => {
  // The usual YYYY.MM.DD stable tags.
  assert.equal(newer('2026.12.13', '2026.12.12'), true);
  assert.equal(newer('2026.12.12', '2026.12.13'), false);
  assert.equal(newer('2026.12.12', '2026.12.12'), false);
  // A later month/year wins even when the day is smaller.
  assert.equal(newer('2027.01.01', '2026.12.31'), true);
  // Component-wise numeric, so '9' beats '10' is NOT what we want: "2026.9.9" < "2026.10.1".
  assert.equal(newer('2026.10.01', '2026.9.9'), true);
  // A rare four-part tag (nightly-style): later patch counts.
  assert.equal(newer('2026.12.12.1', '2026.12.12'), true);
  assert.equal(newer('2026.12.12', '2026.12.12.1'), false);
  // Empty sides never win: a missing current means anything is an update, a missing tag never is.
  assert.equal(newer('2026.12.12', ''), true);
  assert.equal(newer('', '2026.12.12'), false);
  assert.equal(newer('', ''), false);
});
