import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMixes, familiesOf, quickPlay, albumsOfDay, once } from '../renderer/js/mixes.mjs';

const DAY = 864e5, at = new Date(2026, 5, 15, 15).getTime();
const GENRES = ['Pop', 'J-Pop', 'Indie Rock', 'R&B; Soul'];
const songs = Array.from({ length: 240 }, (_, i) => ({ id: 's' + i, title: 'Song ' + i, artist: 'Artist ' + (i % 16), genre: [GENRES[i % 4]], year: 1995 + (i % 30), added: at - (i < 40 ? 5 : 200) * DAY }));
const plays = Array.from({ length: 200 }, (_, i) => ({ id: 's' + ((i * 7) % 60), artist: 'Artist ' + (((i * 7) % 60) % 16), ts: at - (1 + (i % 60)) * DAY }));
const old = songs.slice(100, 140).map(s => ({ id: s.id, artist: s.artist, ts: at - 150 * DAY }));
const make = (more = {}) => buildMixes({ songs, plays: [...plays, ...old], liked: ['s1'], at, ...more });

test('tags name a genre in many ways', () => {
  assert.deepEqual(familiesOf(['Asian Music; J-Pop']), ['jpop']);
  assert.deepEqual(familiesOf('R&B/Soul'), ['rnb']);
  assert.deepEqual(familiesOf('Dance Pop'), ['pop']);
  assert.deepEqual(familiesOf('K-Pop, Alternative & Indie'), ['kpop', 'indie']);
  assert.deepEqual(familiesOf(['Music', 'Other', '17']), []);
  assert.deepEqual(familiesOf(undefined), []);
});

test('a small library gets no mixes', () => assert.deepEqual(make({ songs: songs.slice(0, 29) }), []));

test('mixes hold 20 to 40 songs, none twice, and no artist twice in a row or too often', () => {
  const mixes = make(), who = new Map(songs.map(s => [s.id, s.artist]));
  assert.equal(mixes[0].kind, 'favorites');
  assert.ok(mixes.length >= 8 && mixes.length <= 12, String(mixes.length));
  assert.equal(new Set(mixes.map(m => m.kind + m.key)).size, mixes.length);
  for (const kind of ['genre', 'fresh', 'again', 'discover', 'decade', 'artist']) assert.ok(mixes.some(m => m.kind === kind), kind);
  for (const m of mixes) {
    assert.ok(m.ids.length >= 20 && m.ids.length <= 40, m.kind);
    assert.equal(new Set(m.ids).size, m.ids.length, m.kind);
    const names = m.ids.map(id => who.get(id));
    assert.ok(names.every((n, i) => n !== names[i - 1]), m.kind);
    if (!['radio', 'artist'].includes(m.kind)) assert.ok(names.every(n => names.filter(x => x === n).length <= 8), m.kind);
  }
});

test('mixes are what they say', () => {
  const mixes = make(), by = new Map(songs.map(s => [s.id, s])), heard = new Set([...plays, ...old].map(p => p.id));
  const of = kind => mixes.find(m => m.kind === kind).ids.map(id => by.get(id));
  assert.ok(of('fresh').every(s => at - s.added < 30 * DAY));
  assert.ok(of('discover').every(s => !heard.has(s.id)));
  assert.ok(of('again').every(s => old.some(p => p.id === s.id)));
  const decade = mixes.find(m => m.kind === 'decade');
  assert.ok(decade.ids.every(id => Math.floor(by.get(id).year / 10) * 10 === Number(decade.key)));
});

test('the same all day, also while you listen, and new tomorrow', () => {
  const same = make({ at: at + 3 * 36e5, plays: [...plays, ...old, { id: 's200', ts: at + 36e5 }] });
  assert.deepEqual(same.map(m => m.ids), make().map(m => m.ids));
  assert.notDeepEqual(make({ at: at + DAY }).map(m => m.ids), make().map(m => m.ids));
});

test('without anything played there are still mixes', () => {
  const mixes = make({ plays: [], liked: [] });
  assert.ok(mixes.some(m => m.kind === 'genre'));
  assert.ok(!mixes.some(m => ['favorites', 'discover', 'artist', 'radio'].includes(m.kind)));
});

test('quick play starts with what is played most and brings something unplayed', () => {
  const list = quickPlay({ songs, plays, at });
  assert.equal(list.length, 12);
  assert.equal(new Set(list.map(t => t.id)).size, 12);
  assert.ok(list.some(t => !plays.some(p => p.id === t.id)));
  assert.equal(quickPlay({ songs: songs.slice(0, 5), plays: [], at }).length, 5);
  assert.deepEqual(quickPlay({ songs: [], plays, at }), []);
});

test('one song from two places counts once', () => assert.equal(once([{ title: 'A', artist: 'X, Y' }, { title: 'a', artist: 'X & Y' }, { title: 'A', artist: 'Z' }]).length, 2));

test('albums of the day come from different artists', () => {
  const albums = Array.from({ length: 12 }, (_, i) => ({ key: 'a' + i, artist: 'Artist ' + (i % 4) }));
  const list = albumsOfDay({ albums, plays, at });
  assert.equal(list.length, 4);
  assert.equal(new Set(list.map(a => a.artist)).size, 4);
});
