import test from 'node:test';
import assert from 'node:assert/strict';
import { createImageCache } from '../lib/image-cache.mjs';
import { romanize } from '../lib/lyrics.mjs';
import { romajiLoaded } from '../lib/romaji.mjs';
import { Parser } from 'youtubei.js';
import { stampIn, warmUp } from '../lib/youtube.mjs';

test('covers in memory are limited by their size, and the ones in use stay', () => {
  const c = createImageCache(100), pic = n => ({ type: 'image/jpeg', body: Buffer.alloc(n) });
  c.set('a', pic(40)); c.set('b', pic(40));
  c.get('a');
  c.set('c', pic(40));
  assert.deepEqual([!!c.get('a'), !!c.get('b'), !!c.get('c'), c.size()], [true, false, true, 80]);
  c.set('a', pic(10));
  assert.equal(c.size(), 50, 'a new copy takes the place of the old one');
  c.set('huge', pic(500));
  assert.equal(c.size(), 0, 'one that is too large is not kept');
});

test('Japanese lyrics become romaji, and the dictionary leaves memory afterwards', async () => {
  const [a, b] = await Promise.all([romanize(['君の名は', '', '夜に駆ける']), romanize(['ありがとう', '안녕'])]);
  assert.deepEqual(a, ['kimi no na wa', '', 'yoru ni kakeru']);
  assert.equal(b[0], 'arigatō');
  assert.match(b[1], /^[a-z ]+$/);
  assert.equal(romajiLoaded(), true);
  await new Promise(r => setTimeout(r, 5500));
  assert.equal(romajiLoaded(), false);
  assert.deepEqual(await romanize(['ありがとう']), ['arigatō'], 'and it comes back when needed');
});

test("the number YouTube asks for is found in its player's script", () => {
  assert.equal(stampIn('vis:Math.trunc(c.VIS),signatureTimestamp:20802,autonavState:1'), 20802);
  assert.equal(stampIn('nothing here'), null);
});

test('something new in an answer from YouTube is skipped with one line of our own', async t => {
  await warmUp();
  const warn = t.mock.method(console, 'warn', () => {});
  assert.doesNotThrow(() => Parser.parseItem({ brandNewThingRenderer: { title: { simpleText: 'x' } } }));
  assert.deepEqual(warn.mock.calls.map(c => c.arguments.slice(0, 3)), [['YouTube answer:', 'class_not_found', 'BrandNewThing']]);
});
