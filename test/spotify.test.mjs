import test from 'node:test';
import assert from 'node:assert/strict';
import { createSpotify } from '../lib/spotify.mjs';

const id = n => String(n).padStart(22, '0');
const people = name => ({ items: [{ profile: { name } }] });
const cover = { sources: [{ url: 'small', width: 64 }, { url: 'good', width: 300 }] };
const song = n => ({ name: `Song ${n}`, uri: `spotify:track:${id(n)}`, artists: people('Ann'), albumOfTrack: { name: 'LP', coverArt: cover }, duration: { totalMilliseconds: 61400 } });

/** Spotify with made-up answers: `answer(name, variables, key)` gives data, or [status, text]. */
function spotify(t, answer, scripts = {}) {
  const asked = [];
  t.mock.method(globalThis, 'fetch', async (url, o) => {
    if (!o?.body) return new Response(scripts[url] ?? '', { status: url in scripts ? 200 : 404 });
    const { operationName: name, variables, extensions } = JSON.parse(o.body);
    asked.push(name);
    const a = answer(name, variables, extensions.persistedQuery.sha256Hash);
    return Array.isArray(a) ? new Response(a[1], { status: a[0], headers: { 'retry-after': '0.01' } }) : new Response(JSON.stringify({ data: a }));
  });
  return { asked, sp: createSpotify({ connected: async () => true, headers: async () => ({ Authorization: 'Bearer x', 'User-Agent': 'x' }), invalidate() {} }) };
}

test('the library sorts playlists and albums, and skips folders, artists and repeats', async t => {
  const playlist = { name: 'Mix', uri: `spotify:playlist:${id(1)}`, images: { items: [{ sources: [{ url: 'p', width: null }] }] }, ownerV2: { data: { name: 'Me' } } };
  const items = [playlist, playlist, { name: 'LP', uri: `spotify:album:${id(2)}`, coverArt: cover, artists: people('Ann') }, { name: 'Folder', uri: 'spotify:user:me:folder:1' }, { profile: { name: 'Ann' }, uri: `spotify:artist:${id(3)}` }, null];
  const { sp } = spotify(t, (name, v) => name === 'libraryV3'
    ? { me: { libraryV3: { totalCount: items.length, items: items.slice(v.offset, v.offset + 4).map(data => ({ item: { data } })) } } }
    : { me: { library: { tracks: { totalCount: 7, items: [] } } } });
  assert.deepEqual(await sp.library(), {
    playlists: [{ type: 'spotify-playlist', id: id(1), title: 'Mix', thumb: 'p', artist: 'Me' }],
    albums: [{ type: 'spotify-album', id: id(2), title: 'LP', thumb: 'good', artist: 'Ann' }], likedCount: 7, errors: [],
  });
});

test('liked songs come from every page; songs without a track address drop out', async t => {
  const all = [...Array(120)].map((_, i) => ({ track: { _uri: `spotify:track:${id(i)}`, data: { ...song(i), uri: undefined } } }));
  all[3] = { track: { _uri: 'spotify:local:a:b:c:1', data: { name: 'Mine' } } };
  all[4] = { track: { _uri: `spotify:track:${id(4)}` } };
  const { sp, asked } = spotify(t, (_n, v) => ({ me: { library: { tracks: { totalCount: 120, items: all.slice(v.offset, v.offset + v.limit) } } } }));
  const liked = await sp.liked();
  assert.equal(liked.length, 118);
  assert.equal(asked.length, 3);
  assert.deepEqual(liked[0], { kind: 'spotify', id: 'sp:' + id(0), title: 'Song 0', artist: 'Ann', album: 'LP', duration: 61, thumb: 'good' });
});

test('a retired key is replaced from the player\'s own script, once', async t => {
  const fresh = 'a'.repeat(64), base = 'https://open.spotifycdn.com/cdn/build/web-player/';
  const { sp, asked } = spotify(t, (_n, _v, key) => key === fresh ? { searchV2: { tracksV2: { items: [{ item: { data: song(1) } }] } } } : [412, '"Invalid query hash"'], {
    'https://open.spotify.com/': `<script src="${base}web-player.1234abcd.js"></script>`,
    [base + 'web-player.1234abcd.js']: 'x={7:"xpui-routes-search",8:"other"},y={7:"0011aabb",8:"99887766"}',
    [base + 'xpui-routes-search.0011aabb.js']: `new q("searchDesktop","query","${fresh}",null)`,
  });
  assert.equal((await sp.search('x')).tracks.length, 1);
  assert.equal((await sp.search('y')).tracks.length, 1);
  assert.equal(asked.length, 3);
});

test('a limit is waited out; one that stays is reported once', async t => {
  let left = 1;
  const { sp } = spotify(t, () => left-- > 0 ? [429, 'slow down'] : { searchV2: {} });
  assert.deepEqual(await sp.search('x'), { tracks: [], albums: [], playlists: [] });
  left = Infinity;
  assert.equal((await sp.library()).errors.length, 1);
});
