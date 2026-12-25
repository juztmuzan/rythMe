import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseFile } from 'music-metadata';
import { ffmpegPath } from '../lib/decode.mjs';
import { creditsIn, findTags, sameSong, tagFile } from '../lib/song-tags.mjs';

const skip = ffmpegPath() ? false : 'ffmpeg is not installed';
const hit = (title, artist, duration = 200, album = 'Album') => ({ id: 1, title, duration, artist: { name: artist }, album: { id: 2, title: album } });
const song = (title, artist, more) => ({ id: 'abcdefghijk', kind: 'song', title, artist, duration: 200, album: '', thumb: '', ...more });

test('only the same recording counts as the same song', () => {
  const yes = (s, h) => assert.equal(sameSong(s, h), true, `${s.title} = ${h.title}`), no = (s, h) => assert.equal(sameSong(s, h), false, `${s.title} != ${h.title}`);
  yes(song('Hello', 'Adele'), hit('Hello', 'Adele', 202));
  yes(song('Hello (feat. X)', 'Adele, X'), hit('Hello', 'Adele'));
  yes(song('Hello', 'Adele'), hit('Hello (Remastered 2011)', 'Adele'));
  yes(song('Adele - Hello (Official Music Video)', 'SomeChannel', { kind: 'video' }), hit('Hello', 'Adele'));
  yes(song('無路矢 - Noroshi', 'MyGO!!!!!'), hit('Noroshi', 'MyGO!!!!!'));
  yes(song('Hello', 'アデル', { album: 'Album' }), hit('Hello', 'Adele'));
  no(song('Hello', 'Adele'), hit('Hello', 'Adele', 215));
  no(song('Hello', 'Adele'), hit('Hello', 'Someone Else'));
  no(song('Hello', 'Adele'), hit('Hello (Live)', 'Adele'));
  no(song('Hello - Live', 'Adele'), hit('Hello', 'Adele'));
  no(song('Hello (Sped Up)', 'Adele'), hit('Hello', 'Adele'));
  no(song('Hello', 'Adele'), hit('Hello (Karaoke Version)', 'Adele'));
  no(song('Hello', 'Adele', { duration: 0 }), hit('Hello', 'Adele'));
});

/** Deezer and the picture servers, made up. `songs` is what a search finds; 'down' answers nothing. */
function web(t, songs) {
  const jpg = execFileSync(ffmpegPath(), ['-v', 'error', '-f', 'lavfi', '-i', 'color=red:size=48x36', '-frames:v', '1', '-f', 'mjpeg', '-']), asked = [];
  t.mock.method(console, 'warn', () => {});
  t.mock.method(globalThis, 'fetch', async url => {
    asked.push(url);
    if (songs === 'down') throw new Error('offline');
    const { hostname, pathname } = new URL(url), json = v => new Response(JSON.stringify(v));
    if (pathname === '/search') return json({ data: songs });
    if (pathname === '/track/1') return json({ title: 'Hello', contributors: [{ name: 'Adele' }, { name: 'X' }], track_position: 3, disk_number: 1, release_date: '2015-10-23', isrc: 'GBBKS1500214' });
    if (pathname === '/album/2') return json({ title: '25', artist: { name: 'Adele' }, nb_tracks: 11, genres: { data: [{ name: 'Pop' }] }, label: 'XL; = #1', upc: '123', cover_xl: 'https://cdn-images.dzcdn.net/c.jpg' });
    return hostname.endsWith('dzcdn.net') || pathname.endsWith('/hqdefault.jpg') ? new Response(jpg) : new Response('', { status: 404 });
  });
  return asked;
}
async function sound(t, name, ...args) {
  const dir = await mkdtemp(path.join(tmpdir(), 'rythme-tags-')), file = path.join(dir, name);
  t.after(() => rm(dir, { recursive: true, force: true }));
  execFileSync(ffmpegPath(), ['-v', 'error', '-f', 'lavfi', '-i', 'sine=duration=2', ...args, file]);
  return { dir, file };
}

for (const [name, ext, ...args] of [['a.webm', '.opus', '-c:a', 'libopus'], ['a.m4a', '.m4a', '-c:a', 'aac']]) {
  test(`a known song gets its album, number, date, genre and cover: ${name}`, { skip }, async t => {
    web(t, [hit('Hello (Live)', 'Adele'), hit('Hello', 'Adele')]);
    const { dir, file } = await sound(t, name, ...args), to = await tagFile(file, song('Hello', 'Adele'), {});
    assert.deepEqual(await readdir(dir), ['a' + ext]);
    const { common: c, format } = await parseFile(to, { duration: true });
    assert.deepEqual([c.title, c.artist, c.album, c.albumArtist, c.trackNumber, c.trackTotal, c.date, c.genres?.[0]], ['Hello', 'Adele, X', '25', 'Adele', 3, 11, '2015-10-23', 'Pop']);
    if (ext === '.opus') assert.deepEqual([c.isrcs?.[0], c.labels?.[0]], ['GBBKS1500214', 'XL; = #1']);
    assert.equal(c.picture[0].format, 'image/jpeg');
    assert.ok(Math.abs(format.duration - 2) < .1);
  });
}

test('a song that is only on YouTube carries what YouTube knows, with its thumbnail', { skip }, async t => {
  web(t, []);
  const { file } = await sound(t, 'a.webm', '-c:a', 'libopus');
  const { common: c } = await parseFile(await tagFile(file, song('Me at the zoo', '', { kind: 'video' }), { channel: 'jawed', upload_date: '20050424' }));
  assert.deepEqual([c.title, c.artist, c.date, c.album], ['Me at the zoo', 'jawed', '2005-04-24', undefined]);
  assert.equal(c.picture[0].format, 'image/jpeg');
});

test('who made a song is read from what the label told YouTube, and only from that', { skip }, async t => {
  const description = 'Provided to YouTube by X\n\nHello · Adele\n\n25\n\n℗ 2015 XL Recordings\n\nReleased on: 2015-10-23\n\nAssociated Performer, Producer: Ann\nVocal Producer: Bob\nComposer Lyricist: Cy\nArranger, Composer: Di\nLyricist: Cy\n\nAuto-generated by YouTube.';
  assert.deepEqual(creditsIn(description), { copyright: '℗ 2015 XL Recordings', producer: 'Ann', composer: 'Cy; Di', lyricist: 'Cy' });
  assert.deepEqual(creditsIn('℗ 2015 Me\nComposer: me'), {});
  assert.deepEqual(creditsIn(undefined), {});
  web(t, [hit('Hello', 'Adele')]);
  const { file } = await sound(t, 'a.webm', '-c:a', 'libopus');
  const { common: c } = await parseFile(await tagFile(file, song('Hello', 'Adele'), { description }));
  assert.deepEqual([c.album, c.copyright, c.composers, c.lyricists, c.producers], ['25', '℗ 2015 XL Recordings', ['Cy; Di'], ['Cy'], ['Ann']]);
});

test('nothing answers: the song is kept, with the names the app had', { skip }, async t => {
  web(t, 'down');
  const { file } = await sound(t, 'a.webm', '-c:a', 'libopus'), to = await tagFile(file, song('Hello', 'Adele'), {});
  assert.equal(existsSync(to), true);
  assert.equal((await parseFile(to)).common.title, 'Hello');
});

test('a file that cannot be tagged stays as it is, and an episode is not looked up as a song', { skip }, async t => {
  const asked = web(t, [hit('Hello', 'Adele')]), { dir } = await sound(t, 'b.webm', '-c:a', 'libopus'), file = path.join(dir, 'a.webm');
  await writeFile(file, 'not a sound');
  assert.equal(await tagFile(file, song('Hello', 'Adele'), {}), file);
  assert.deepEqual(await readdir(dir), ['a.webm', 'b.webm']);
  asked.length = 0;
  assert.equal((await findTags(song('Hello', 'Adele', { kind: 'episode' }), {})).tags.album, undefined);
  assert.equal(asked.length, 0);
});
