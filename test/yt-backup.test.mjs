import test from 'node:test';
import assert from 'node:assert/strict';
import * as YT from '../lib/youtube.mjs';
import { createBackup, track } from '../lib/yt-backup.mjs';
import { read } from '../lib/ytdlp.mjs';

const video = (id, title, channel, more) => ({ id: id.padEnd(11, '0'), title, channel, channel_id: 'UC' + channel, duration: 200, thumbnails: [{ url: 'small' }, { url: 'large' }], ...more });

test('a video becomes a song: artist and title apart, without what is said about the video', () => {
  const as = (title, channel) => { const t = track(video('a', title, channel)); return [t.artist, t.title]; };
  assert.deepEqual(as('Queen – Bohemian Rhapsody (Official Video Remastered)', 'Queen Official'), ['Queen', 'Bohemian Rhapsody']);
  assert.deepEqual(as('Taylor Swift - Lover [Lyric Video]', 'TaylorSwiftVEVO'), ['Taylor Swift', 'Lover']);
  assert.deepEqual(as('Death On Two Legs (Dedicated To...)', 'Queen - Topic'), ['Queen', 'Death On Two Legs (Dedicated To...)']);
  assert.deepEqual(as('Dream On - Live', 'Aerosmith'), ['Aerosmith', 'Dream On - Live']); // not a song by "Dream On"
  assert.deepEqual(as('(Official Video)', 'X'), ['X', '(Official Video)']);
  assert.deepEqual(as('Лебединое озеро', 'Классика'), ['Классика', 'Лебединое озеро']);
  assert.equal(track(video('a', '[Private video]', '')), null);
  assert.equal(track({ id: 'PL1', title: 'a list' }), null);
  const t = track({ id: 'a'.repeat(11), title: 'Live now', duration: null });
  assert.deepEqual([t.duration, t.artist, t.thumb, t.type, t.kind], [0, '', '', 'track', 'song']);
});

test('every page asks yt-dlp for the right address', async () => {
  const asked = [], pages = { entries: [video('a', 'One', 'Queen'), video('b', 'Two', 'Queen')], title: 'Album - Best', channel: 'Queen Official',
    thumbnails: [{ url: 'https://i9.ytimg.com/s_p/x/sddefault.jpg?sqp=1' }, { url: 'https://i9.ytimg.com/s_p/x/maxresdefault.jpg' }] };
  const b = createBackup(async target => { asked.push(target); return pages; });
  assert.equal((await b.search('a & b', 'video'))[0].kind, 'video');
  assert.deepEqual((await b.radio('a0000000000')).map(t => t.title), ['Two']); // not the song itself
  const album = await b.album('MPREb_x');
  assert.deepEqual([album.title, album.artist, album.tracks[0].album, album.tracks[0].albumId], ['Best', 'Queen', 'Best', 'MPREb_x']);
  assert.match(album.thumb, /sddefault/); // the other one is a guess, and mostly empty
  await b.album('OLAK5uy_x'); await b.playlist('VLPLx'); await b.search('a & b', 'playlist');
  assert.deepEqual(asked, ['ytsearch20:a & b', 'https://music.youtube.com/watch?v=a0000000000&list=RDAMVMa0000000000', 'https://music.youtube.com/browse/MPREb_x',
    'https://www.youtube.com/playlist?list=OLAK5uy_x', 'https://www.youtube.com/playlist?list=PLx', 'https://www.youtube.com/results?search_query=a%20%26%20b&sp=EgIQAw%3D%3D']);
});

test('an artist is shown with what could be read: songs, albums or both', async () => {
  const only = part => createBackup(async target => { if (!target.includes(part)) throw new Error('no such tab'); return { channel: 'Queen Official', entries: [video('a', 'One', 'Queen')] }; }).artist('UCq');
  assert.deepEqual((await only('UULPq')).sections.map(s => s.title), ['Top songs']);
  assert.deepEqual((await only('/releases')).sections.map(s => [s.title, s.items[0].type]), [['Albums', 'album']]);
  assert.deepEqual((await only('neither')).sections, []);
  const found = await createBackup(async () => ({ entries: [{ id: 'UC1', title: 'Queen Official', thumbnails: [{ url: '//yt3.ggpht.com/x' }] }, { id: 'UC2', title: 'Queen - Topic' }] })).search('queen', 'artist');
  assert.deepEqual(found.map(a => [a.id, a.title, a.thumb]), [['UC1', 'Queen', 'https://yt3.ggpht.com/x']]);
});

test('yt-dlp is asked when the library fails or suddenly finds nothing, and only then', async t => {
  t.mock.method(console, 'warn', () => {});
  let answer; // what YouTube Music's search does
  const songs = list => () => ({ songs: { contents: list } }), fail = message => () => { throw new Error(message); };
  YT.useLibrary(async () => ({ Parser: { setParserErrorHandler() {} }, Innertube: { create: async () => ({ music: { search: async () => answer() } }) } }));
  const asked = [], other = [{ type: 'track', id: 'b', title: 'Song', artist: 'Singer', duration: 100 }];
  let backup = async q => { asked.push(q); return other; };

  answer = fail('changed');
  await assert.rejects(YT.search('no backup', 'song'), /changed/); // how a new youtubei.js is tried: on its own
  YT.useBackup({ search: (...a) => backup(...a) });
  assert.equal(await YT.search('fails', 'song'), other);
  assert.equal((await YT.match('Song', 'Singer', 100)).id, 'b'); // imports, Spotify songs and lyrics come this way
  const concert = { ...other[0], id: 'c', title: 'Song (Live in Madrid)' };
  backup = async () => [concert, other[0]];
  assert.deepEqual([(await YT.match('Song', 'Singer')).id, (await YT.match('Song (Live)', 'Singer')).id], ['b', 'c']);
  backup = async () => [];
  assert.equal(await YT.match('Unknown', 'Nobody', 100), null); // read well, and nothing there: no failure
  backup = async q => { asked.push(q); return other; };
  answer = songs([]);
  assert.equal(await YT.search('empty', 'song'), other);
  answer = fail('fetch failed');
  await assert.rejects(YT.search('offline', 'song'), /fetch failed/);
  backup = async () => { throw new Error('yt-dlp broke too'); };
  answer = fail('changed');
  await assert.rejects(YT.search('both fail', 'song'), /changed/);
  backup = async q => { asked.push(q); return other; };
  answer = songs([{ item_type: 'song', id: 'a', title: 'Song' }]);
  assert.equal((await YT.search('works', 'song'))[0].id, 'a');
  answer = songs([]); // it works, so there really is nothing
  assert.deepEqual(await YT.search('nonsense', 'song'), []);
  assert.deepEqual(asked, ['fails', 'Song Singer', 'empty']);
});

test('yt-dlp runs twice at once at most, and the last question goes first', async () => {
  const order = [], open = [];
  const run = (exe, args) => { order.push(args.at(-1)); return new Promise((resolve, reject) => open.push({ resolve, reject })); };
  const ask = (name, options = { exe: 'yt-dlp', run }) => read(name, 5, options);
  const all = ['a', 'b', 'c', 'd'].map(name => ask(name)), settled = Promise.allSettled(all);
  assert.deepEqual(order, ['a', 'b']);
  open[0].reject(new Error('gone')); // a failure makes room as well
  await new Promise(setImmediate);
  assert.deepEqual(order, ['a', 'b', 'd']);
  open[1].resolve('{"title":"B"}'); open[2].resolve('not json');
  await new Promise(setImmediate);
  open[3].resolve('{}');
  assert.deepEqual((await settled).map(r => r.value?.title ?? r.status), ['rejected', 'B', 'fulfilled', 'rejected']);
  assert.deepEqual(order, ['a', 'b', 'd', 'c']);
});

test('albums are the official ones, and playlists only when there are none', async () => {
  const ids = ['1', '2', '3'].map(n => 'https://music.youtube.com/browse/MPREb_' + n), page = (url, title) => ({ id: 'OLAK' + title, original_url: url, title: `Album - ${title}`, entries: [video('a', 'One', 'Queen - Topic')] });
  const answers = { '#albums': { entries: [...ids, 'https://music.youtube.com/browse/other'].map(url => ({ url })) }, search_query: { entries: [{ id: 'PL1', title: 'Opera (Full Album)', channel: 'Fan' }] } };
  const b = createBackup(async target => (Array.isArray(target) ? target.map((url, i) => page(url, 'A' + i)) : Object.entries(answers).find(([k]) => target.includes(k))[1]));
  assert.deepEqual((await b.search('opera', 'album')).map(a => [a.type, a.id, a.title, a.artist]), [['album', 'MPREb_1', 'A0', 'Queen'], ['album', 'MPREb_2', 'A1', 'Queen'], ['album', 'MPREb_3', 'A0', 'Queen']]);
  answers['#albums'] = {};
  assert.deepEqual((await b.search('opera', 'album')).map(a => [a.type, a.id]), [['playlist', 'PL1']]);
  assert.deepEqual((await b.search('opera', 'podcast')).map(a => a.type), ['podcast']);
});

test('Home puts the playlists of YouTube Music first, and leaves out a row that fails', async () => {
  let n = 0;
  const home = await createBackup(async () => { if (++n === 2) throw new Error('gone'); return { entries: [{ id: 'PL1', title: 'Mine', channel: 'Fan' }, { id: 'RD1', title: 'Hits', channel: 'YouTube Music' }] }; }).home();
  assert.equal(home.length, 3);
  assert.deepEqual(home[0].items.map(p => p.id), ['RD1', 'PL1']);
});

test('the sound of a song is the stream YouTube plays, or not told', async () => {
  let asked = 0, formats = [{ format_id: '140', acodec: 'mp4a.40.2', vcodec: 'none', abr: 129, asr: 44100 }];
  const b = createBackup(async () => { asked++; return { description: 'Provided to YouTube', formats }; });
  assert.equal(await b.quality('a'), null);
  assert.equal(await b.description('a'), 'Provided to YouTube');
  assert.equal(asked, 1); // one page tells both
  formats = [...formats, { format_id: '251-drc', ext: 'webm', acodec: 'opus', vcodec: 'none', abr: 140, asr: 48000 }, { format_id: '250', ext: 'webm', acodec: 'opus', vcodec: 'none', abr: 68, asr: 48000 }, { format_id: '251', ext: 'webm', acodec: 'opus', vcodec: 'none', abr: 132.5, asr: 48000, audio_channels: 2 }];
  assert.deepEqual(await b.quality('b'), { codec: 'audio/webm; codecs="opus"', bitrate: 132500, sampleRate: 48000, channels: 2, loudness: null });
});

test('of several pages those that can be read count', async () => {
  const run = async () => { throw Object.assign(new Error('one is gone'), { stdout: '{"title":"a"}\nnull\n{"title":"c"}\n' }); };
  assert.deepEqual((await read(['x', 'y', 'z'], 1, { exe: 'yt-dlp', run })).map(p => p.title), ['a', 'c']);
  await assert.rejects(read('x', 1, { exe: 'yt-dlp', run }), /one is gone/);
});

test('the search puts the most watched song with those words first, not a trailer or an hour of remixes', async () => {
  const video = (id, title, views, duration = 220) => ({ id: id.padEnd(11, '0'), title, channel: 'c', view_count: views, duration });
  const b = createBackup(async () => ({ entries: [video('a', 'Bad Apple but in a game', 7e6), video('b', 'Bad Apples trailer', 9e8), video('c', 'Bad Apple mix', 5e8, 5000), video('d', '【東方】Bad Apple!! PV', 1.5e8)] }));
  assert.deepEqual((await b.search('bad apple')).map(t => t.id[0]), ['d', 'a', 'b', 'c']);
});
