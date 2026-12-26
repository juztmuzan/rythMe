import test from 'node:test';
import assert from 'node:assert/strict';
import { originals, plays } from '../lib/originals.mjs';

const row = (title, artist, count, album = title) => ({ track: { id: `${title}|${artist}`, title, artist, album }, plays: plays(count) });
const names = list => list.map(t => t.artist);

test('plays: read from what YouTube writes', () => {
  assert.deepEqual(['1.2B plays', '349M plays', '97 plays', '1 play', '0 plays', 'Video • x • 1.6K views', '', null].map(plays), [1.2e9, 349e6, 97, 1, 0, 1600, null, null]);
});

test('covers hardly anyone plays, karaoke and sped-up copies stand behind the song', () => {
  const { songs, versions } = originals('drivers license', [
    row('drivers license', 'Olivia Rodrigo', '1.2B plays'), row('Drivers License', 'Emo Night Karaoke', '1.4K plays'), row('Drivers License', 'Shania Yan', '126K plays'),
    row('drivers license (made popular by Olivia Rodrigo) [backing version]', 'Party Tyme', ''), row('Drivers License (slowed to perfection)', 'TommyMuzzic', '1.1K plays'), row('stupid song', 'Olivia Rodrigo', '109M plays')]);
  assert.deepEqual(names(songs), ['Olivia Rodrigo', 'Olivia Rodrigo']);
  assert.equal(versions.length, 4);
});

test('another song with the same title stays when people do play it', () => {
  const { songs, versions } = originals('about you', [row('About You', 'The 1975', '450M plays'), row('About You', 'Nomyn', '76K plays'), row('About You', 'Rokudenashi', '6.6M plays')]);
  assert.deepEqual(names(songs), ['The 1975', 'Rokudenashi']);
  assert.deepEqual(names(versions), ['Nomyn']);
});

test('whoever asks for a version or a singer gets it', () => {
  const rows = [row('Sial', 'Mahalini', '349M plays'), row('Sial (Karaoke)', 'Studio A', '2K plays'), row('Sial', 'Hana Monina', '47K plays')];
  assert.equal(originals('sial hana monina', rows).songs[1].artist, 'Hana Monina');
  assert.deepEqual(names(originals('sial karaoke', [rows[1], row('Sial Karaoke', 'Studio B', '3K plays')]).songs), ['Studio A', 'Studio B']);
});

test('the artist\'s own live and slowed takes are no copies', () => {
  assert.equal(originals('sisa rasa', [row('Sisa Rasa', 'Mahalini', '300M plays'), row('Sisa Rasa (Live)', 'Mahalini', '99K plays'), row('Sisa Rasa (Slowed)', 'Mahalini', '9K plays')]).versions.length, 0);
});

test('the best answer comes first, also when it is only a video', () => {
  const rows = [row('Bad Apples', 'Dirty Shirt', '123K plays'), row('Bad Apple!!', 'Team Shanghai Alice', '399K plays')], video = row('【東方】Bad Apple!! PV', 'kasidid2', '149M views');
  assert.equal(originals('bad apple', rows, video).songs[0].artist, 'kasidid2');
  assert.equal(originals('bad apple', rows, rows[1]).songs[0].artist, 'Team Shanghai Alice');
  // A video of a song that is in the list itself changes nothing.
  assert.equal(originals('sial', [row('Sial', 'Mahalini', '349M plays')], row('Sial', 'Mahalini', '40M views')).songs.length, 1);
});

test('nothing gets lost, and without numbers only the words count', () => {
  const { songs, versions } = originals('komang', [row('Komang', 'Raim Laode', ''), row('Komang', 'Someone', ''), row('Komang (Karaoke)', 'Studio', '')]);
  assert.equal(songs.length, 2); assert.equal(versions.length, 1);
  assert.equal(originals('x', [row('Y (Karaoke)', 'Studio', '1 play')]).songs.length, 1, 'copies alone are still an answer');
});

test('a namesake that is not the song that was typed takes nothing away', () => {
  const first = (query, rows, top) => originals(query, rows, top).songs[0].artist;
  assert.ok(names(originals('perfect day', [row('Perfect', 'Ed Sheeran', '3B plays'), row('Perfect Day', 'Small Band', '5M plays')]).songs).includes('Small Band'));
  assert.equal(first('rindu', [row('Rindu', 'Singer', '1M plays'), row('Rindu Setengah Mati', 'Band', '500M plays')]), 'Singer');
  assert.equal(first('beyonce halo', [row('Halo', 'Beyonc\u00e9', '1M plays'), row('Halo', 'Other', '2B plays')]), 'Beyonc\u00e9');
  assert.equal(originals('mangu', [row('MANGU', 'Fourtwnty Featuring Charita Utami', '439M plays'), row('Mangu (Live)', 'Fourtwnty', '99K plays')]).versions.length, 0);
});

test('no hour of remixes, no cover and nothing unrelated is lifted to the top', () => {
  const rows = [row('Galau', 'A', '1M plays')], long = row('Lagu Galau', 'Mix', '50M views');
  long.track.duration = 5400;
  for (const top of [long, row('Lagu Galau Remix', 'DJ B', '50M views'), row('Something else', 'C', '500M views')]) assert.equal(originals('lagu galau', rows, top).songs[0].artist, 'A', top.track.title);
});

test('a slowed and a sped-up copy by one uploader do not vouch for each other', () => {
  const { versions } = originals('bloodpop', [row('#BrooklynBloodPop!', 'SyKo', '90M plays'), row('Bloodpop Funk (Slowed)', 'TYXZI', '770 plays'), row('Bloodpop Funk (Sped Up)', 'TYXZI', '300 plays')]);
  assert.equal(versions.length, 2);
});
