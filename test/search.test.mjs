import test from 'node:test';
import assert from 'node:assert/strict';
import * as YT from '../lib/youtube.mjs';

// The shapes YouTube Music answered with on 2026-12-26.
const says = (text, runs = []) => ({ runs, toString: () => text });
const song = (id, title, about, count) => ({ item_type: 'song', id, title, artists: [], duration: { seconds: 220 }, flex_columns: [title, about, count].map(t => ({ title: says(t) })) });
const top = { type: 'MusicCardShelf', subtitle: says('Video • kasidid2 • 149M views • 3:40', [{ endpoint: { payload: { browseId: 'UCx' } } }]),
  title: Object.assign(says('【東方】Bad Apple!! PV'), { endpoint: { payload: { videoId: 'FtutLA63Cp8', watchEndpointMusicSupportedConfigs: { watchEndpointMusicConfig: { musicVideoType: 'MUSIC_VIDEO_TYPE_UGC' } } } } }) };

test('a typed search: the best answer first, copies apart, every artist named', async () => {
  let broken = false;
  YT.useLibrary(async () => ({ Parser: { setParserErrorHandler() {} }, Innertube: { create: async () => ({ music: { search: async (q, o) => {
    if (o) return { songs: { contents: [song('a', 'Bad Apple!!', 'Team Shanghai Alice • Album • 3:16', '399K plays'), song('b', 'Bad Apple!!', 'LOUIS • Bad Apple!! • 3:14', '351 plays')] } };
    if (broken) throw new Error('refused');
    return { contents: [{ type: 'ItemSection' }, top] };
  } } }) } }));
  const { songs, versions } = await YT.searchSongs('bad apple');
  assert.deepEqual(songs.map(t => t.artist), ['kasidid2', 'Team Shanghai Alice']);
  assert.deepEqual([songs[0].id, songs[0].kind, songs[0].duration, songs[0].artistId], ['FtutLA63Cp8', 'video', 220, 'UCx']);
  assert.deepEqual(versions.map(t => t.artist), ['LOUIS']);
  broken = true;
  assert.equal((await YT.searchSongs('bad apple')).songs[0].artist, 'Team Shanghai Alice', 'the songs do not depend on it');
});
