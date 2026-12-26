import test from 'node:test';
import assert from 'node:assert/strict';
import { describe, fits } from '../lib/lyric-match.mjs';
import { fromTtml, tidyKugou } from '../lib/lyric-sources.mjs';
import { byFit, parseLrc, translate } from '../lib/lyrics.mjs';

const song = (title, artist, duration = 200) => describe({ id: 'local:1', title, artist, duration });
const hit = (title, artist, duration = 200) => ({ title, artist, duration });

test('a lyric is taken only when it is for the same song', () => {
  assert.equal(fits(song('bad guy (Official Video)', 'Billie Eilish - Topic', 194), hit('bad guy', 'Billie Eilish', 195)), 1);
  assert.equal(fits(song('Kiss Me More (feat. SZA)', 'Doja Cat, SZA'), hit('Kiss Me More', 'Doja Cat & SZA')), 0);
  assert.equal(fits(song('Bonfire', 'KSHMR'), hit('Bonfire', 'Childish Gambino')), null);
  assert.equal(fits(song('Bonfire', 'KSHMR'), hit('Bonfire (Instrumental)', 'KSHMR')), null);
  assert.equal(fits(song('Low', 'SZA'), hit('Slow Down', 'SZA')), null);
});

test('covers, video titles and names in another script still find their song', () => {
  assert.equal(fits(song('video games by lana del rey', 'Lauryn Kovacs', 217), hit('Video Games', 'Lana Del Rey', 280)), 63);
  assert.equal(fits(song('Armada - Mantra', 'Some Channel', 262), hit('Mantra', 'Armada', 262)), 0);
  assert.equal(fits(song('Secret', 'あるふぁきゅん。', 217), hit('Secret', 'Alfakyun.', 217)), 0);
  assert.equal(fits(song('Secret', 'あるふぁきゅん。', 217), hit('Secret', 'Alfakyun.', 250)), null, 'then the length has to match');
});

test('TTML keeps word times, singers and joined syllables, and leaves backing vocals out', () => {
  const r = fromTtml(`<tt><head><text for="L1">skip me</text></head><body dur="1:02.5"><div>
    <p begin="1.5" end="3" ttm:agent="v1"><span begin="1.5" end="2">Hel</span><span begin="2" end="2.2">lo</span> <span begin="2.4" end="3">you &amp; me</span><span ttm:role="x-bg"><span begin="2.9" end="3">(ooh)</span></span></p>
    <p begin="1:01.25" end="1:02" ttm:agent="v2">Bye</p></div></body></tt>`);
  assert.deepEqual([r.synced, r.word, r.duration], [true, true, 62.5]);
  const lines = parseLrc(r.raw);
  assert.deepEqual(lines.map(l => [l.time, l.text, l.voice]), [[1.5, 'Hello you & me', 1], [61.25, 'Bye', 2]]);
  assert.deepEqual(lines[0].words.slice(0, 2), [{ time: 1.5, text: 'Hello' }, { time: 2.4, text: 'you' }]);
});

test('TTML without times is plain words', () => {
  const r = fromTtml('<tt><body><p>One</p><p>Two</p></body></tt>');
  assert.deepEqual([r.synced, r.raw], [false, 'One\nTwo']);
});

test('KuGou credits are not shown as lyrics', () => {
  assert.equal(tidyKugou('[ti:x]\n[00:00.00]KSHMR - Bonfire\n[00:00.50]Lyrics by：A\n[00:01.00]One more night\n[00:04.00]Note: stay'), '[00:01.00]One more night\n[00:04.00]Note: stay');
  assert.equal(tidyKugou('[00:00.00]纯音乐，请欣赏'), '');
});

test('in time beats words only, which beats timing for another version', () => {
  const c = (key, o) => ({ key, source: 'LRCLIB', synced: true, durationDiff: 0, ...o });
  const list = [c('far', { durationDiff: 40 }), c('plain', { synced: false }), c('line', { durationDiff: 1 }), c('word', { word: true, durationDiff: 2 }), c('mine', { own: true })];
  assert.deepEqual(list.sort(byFit).map(x => x.key), ['mine', 'word', 'line', 'plain', 'far']);
});

test('a refusal of the translation service never becomes a lyric', async t => {
  const answer = (text, responseStatus = 200, more = {}) => new Response(JSON.stringify({ responseData: { translatedText: text }, responseStatus, ...more }));
  let reply; const asked = t.mock.method(globalThis, 'fetch', async url => reply(new URL(url).searchParams.get('q')));
  t.mock.timers.enable({ apis: ['Date'], now: 1e12 });

  reply = q => answer(q.toUpperCase());
  assert.deepEqual(await translate(['one', 'two']), ['ONE', 'TWO']);
  reply = q => answer(q.replace('\n', ' ')); // merged: asked again line by line
  assert.deepEqual(await translate(['one', 'two']), ['one', 'two']);
  reply = () => answer('PLEASE SELECT TWO DISTINCT LANGUAGES', '403');
  assert.deepEqual(await translate(['satu', 'dua']), ['', '']);
  reply = () => answer('INVALID LANGUAGE PAIR SPECIFIED', '403');
  await assert.rejects(translate(['one']), /tidak tersedia/);
  reply = () => { throw new TypeError('fetch failed'); };
  await assert.rejects(translate(['one']), /tidak tersedia/);

  // The day's amount runs out while lines are asked for one by one.
  reply = q => q.includes('\n') ? answer('merged') : q === 'one' ? answer('satu') : answer('MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY.', 429, { quotaFinished: null });
  await assert.rejects(translate(['one', 'two', 'three']), /besok/);
  const before = asked.mock.callCount();
  await assert.rejects(translate(['one']), /besok/);
  assert.equal(asked.mock.callCount(), before); // left alone for now
  t.mock.timers.tick(3600_001);
  reply = q => answer(q.toUpperCase());
  assert.deepEqual(await translate(['one']), ['ONE']);
});
