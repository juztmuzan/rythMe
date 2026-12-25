import test from 'node:test';
import assert from 'node:assert/strict';
import { readCharacter, differentIn, sittings } from '../renderer/js/character.mjs';

const day = (d, h, m = 0) => +new Date(2026, 5, d, h, m); // 1 June 2026 is a Monday
/** n songs one after another from `at`, 4 minutes each. */
const run = (at, n, song = i => i, artist = i => 'a' + (i % 6)) => Array.from({ length: n }, (_, i) => ({ id: 's' + song(i), artist: artist(i), sec: 240, ts: at + (i + 1) * 240e3 }));
const read = (all, more = {}) => readCharacter({ all, from: day(1, 0), to: day(31, 0), now: day(4, 0), ...more });
const trait = (r, key) => r.traits.find(t => t.key === key);

test('too little listening is not guessed at', () => {
  const r = read(run(day(1, 23), 8));
  assert.equal(r.key, 'unknown');
  assert.equal(r.missing.plays, 12);
  assert.equal(read([]).key, 'unknown');
});
test('late listening makes a night owl, the same songs in the morning do not', () => {
  const plays = h => [1, 2, 3].flatMap(d => run(day(d, h), 9, i => d * 9 + i));
  assert.equal(read(plays(23)).key, 'night');
  assert.equal(read(plays(6)).key, 'morning');
  assert.equal(trait(read(plays(23)), 'night').value, 1);
});
test('one evening hour that happens to be the fullest is not enough for a night owl', () => {
  const r = read([...run(day(1, 22), 6), ...[1, 2, 3].flatMap(d => [10, 13, 16, 19].flatMap(h => run(day(d, h), 4, i => d * h + i)))]);
  assert.ok(trait(r, 'night').score === 0);
});
test('many artists make an explorer, and the number does not grow with time alone', () => {
  const wide = n => run(day(1, 12), n, i => i, i => 'x' + i % 40);
  assert.equal(read(wide(24)).traits[0].key, 'explorer');
  const few = n => trait(read([1, 2, 3].flatMap(d => run(day(d, 12), n, i => i))), 'explorer').value;
  assert.ok(Math.abs(few(10) - few(60)) < 1);
});
test('one artist makes a fan and names them; one song over and over makes the loyal one', () => {
  const fan = trait(read(run(day(1, 12), 24, i => i, i => (i % 4 ? 'Mira' : 'b' + i))), 'fan');
  assert.equal(fan.artist, 'Mira');
  assert.equal(fan.score, 1);
  assert.equal(read([1, 2, 3].flatMap(d => run(day(d, 12), 9, i => i % 3))).key, 'loyal');
});
test('songs with guests belong to the first name, a name with a comma stays whole', () => {
  const guests = trait(read(run(day(1, 12), 24, i => i, i => (i % 3 ? 'b' + i : i % 2 ? 'Mira' : 'Mira, Guest ' + i))), 'fan');
  assert.equal(guests.artist, 'Mira');
  assert.equal(trait(read(run(day(1, 12), 24, i => i, i => (i % 3 ? 'Tyler, The Creator' : 'b' + i))), 'fan').artist, 'Tyler, The Creator');
});
test('new songs only count when the time before is known', () => {
  const june = run(day(1, 12), 24, i => 100 + i);
  assert.equal(trait(read(june), 'finder'), undefined);
  assert.equal(trait(read([...run(+new Date(2026, 4, 10, 12), 40), ...june]), 'finder').value, 1);
});
test('a long pause ends a sitting', () => {
  assert.deepEqual(sittings([...run(day(1, 8), 3), ...run(day(1, 9), 2)]), [720, 480]);
  assert.ok(trait(read(run(day(1, 12), 60)), 'marathon').score === 1);
});
test('days and weekends need two weeks', () => {
  const daily = Array.from({ length: 20 }, (_, i) => run(day(i + 1, 12), 3, k => i * 3 + k)).flat();
  assert.equal(trait(read(daily, { now: day(6, 0) }), 'steady'), undefined);
  assert.deepEqual([trait(read(daily, { now: day(20, 23) }), 'steady').active, trait(read(daily, { now: day(20, 23) }), 'steady').days], [20, 20]);
  assert.equal(trait(read([6, 7, 13, 14, 20].flatMap(d => run(day(d, 12), 6, i => d * 6 + i)), { now: day(20, 23) }), 'weekend').value, 1);
});
test('saved songs and songs left early are read from the library', () => {
  const plays = run(day(1, 12), 24), ids = plays.map(p => p.id);
  assert.equal(trait(read(plays, { saved: new Set(ids) }), 'collector').score, 1);
  assert.equal(trait(read(plays, { lengths: new Map(ids.map(i => [i, 600])) }), 'picky').value, 1);
  assert.equal(trait(read(plays, { lengths: new Map(ids.slice(0, 5).map(i => [i, 600])) }), 'picky'), undefined);
});
test('nothing that stands out is called balanced', () => {
  const plays = [1, 2, 3].flatMap(d => [11, 14, 17, 20].flatMap(h => run(day(d, h), 4, i => d * h + i, i => 'a' + (h + i) % 9)));
  assert.equal(read(plays).key, 'balanced');
});
test('differentIn', () => { assert.equal(differentIn([5, 5], 20), 2); assert.ok(Math.abs(differentIn([1, 1, 1, 1], 2) - 2) < 1e-9); });
