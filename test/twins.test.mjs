import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { joinTwins } from '../renderer/js/twins.js';
import { idFor, scan } from '../lib/local.mjs';

const d = { id: 'aaaaaaaaaaa', fileId: 'local:1', title: 'Hello', artist: 'Adele', artistId: '', album: '25', albumId: '', duration: 10, thumb: 'x' };
const online = { type: 'track', kind: 'song', id: d.id, title: 'Hello', albumId: 'MPRE1' }, file = { type: 'track', kind: 'local', id: d.fileId, title: 'Hello', path: 'C:\\a.opus', genre: ['Pop'] }, other = { kind: 'local', id: 'local:2' };
const ids = list => list.map(t => t.id);
const library = more => ({ liked: [], history: [], plays: [], playlists: [], localTracks: [], session: null, positions: {}, ...more });

test('a downloaded song and its file become one song everywhere', () => {
  const lib = library({
    liked: [file, other, online], history: [other, file], plays: [{ id: d.fileId, ts: 1, sec: 20 }, { id: d.id, ts: 2, sec: 30 }],
    playlists: [{ tracks: [online, file] }, { tracks: [other] }], localTracks: [file, other], session: { queue: [other, file, online], index: 1 },
    lyricOffset: { [d.fileId]: 0.5 }, lyricChoice: { [d.fileId]: 'old', [d.id]: 'kept' },
  });
  const changed = joinTwins(lib, [d]);
  assert.deepEqual(ids(lib.liked), [d.id, other.id]);
  assert.equal(lib.liked[0].albumId, 'MPRE1', "YouTube's own entry is the one kept");
  assert.deepEqual([ids(lib.history), lib.history[1].kind, 'path' in lib.history[1]], [[other.id, d.id], 'song', false]);
  assert.deepEqual(lib.plays, [{ id: d.id, ts: 1, sec: 20 }, { id: d.id, ts: 2, sec: 30 }]);
  assert.deepEqual(lib.playlists.map(p => ids(p.tracks)), [[d.id], [other.id]]);
  assert.deepEqual([ids(lib.localTracks), lib.localTracks[0].genre, lib.localTracks[0].path], [[d.id, other.id], ['Pop'], file.path]);
  assert.deepEqual([ids(lib.session.queue), lib.session.index], [[other.id, d.id, d.id], 1]);
  assert.deepEqual([lib.lyricOffset, lib.lyricChoice], [{ [d.id]: 0.5 }, { [d.id]: 'kept' }]);
  assert.deepEqual(changed.sort(), ['history', 'liked', 'localTracks', 'lyricChoice', 'lyricOffset', 'playlists', 'plays', 'session']);
  assert.deepEqual(joinTwins(lib, [d]), [], 'nothing left to do the second time');
});

test('songs that were not downloaded are left alone, even when a queue has one twice', () => {
  const lib = library({ liked: [other, online], session: { queue: [other, other], index: 0 } }), before = structuredClone(lib);
  assert.deepEqual(joinTwins(lib, [d]), []);
  assert.deepEqual(lib, before);
});

test('a scan lists a downloaded file under its YouTube id, and as a file of its own once it is no download', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rythme-')), at = path.join(root, 'a.mp3');
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(at, ''); await writeFile(path.join(root, 'b.mp3'), '');
  const downloads = new Map([[idFor(at), { ...d, albumId: 'MPRE1' }]]), look = list => list.map(x => [x.title, x.kind, x.id === idFor(x.path), x.albumId]).sort();
  const first = await scan([root], null, null, [], downloads);
  assert.deepEqual(look(first), [['a', 'song', false, 'MPRE1'], ['b', 'local', true, undefined]]);
  const marked = first.map(x => ({ ...x, album: 'kept' }));
  assert.deepEqual((await scan([root], null, null, marked, downloads)).map(x => [x.id, x.album]), first.map(x => [x.id, 'kept']), 'not read again');
  assert.deepEqual(look(await scan([root], null, null, marked)), [['a', 'local', true, undefined], ['b', 'local', true, undefined]]);
});
