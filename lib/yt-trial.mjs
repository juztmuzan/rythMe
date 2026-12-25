// Tries a version of youtubei.js for yt-module.mjs: does what the app does with it, and
// posts the name of everything that worked.
import { parentPort, workerData } from 'node:worker_threads';
import * as YT from './youtube.mjs';

YT.useLibrary(() => import(workerData));
// Unhurried: YouTube turns a connection away for a while when it asks a lot at once, and the user's own app is on it too.
const pause = () => new Promise(done => setTimeout(done, 1500));
async function works(name, ask, good) {
  await pause();
  try {
    const answer = await ask();
    if (!good(answer)) return null;
    parentPort.postMessage(name);
    return answer;
  } catch { return null; }
}
const some = list => list?.length > 0;

const songs = await works('search', () => YT.search('Bohemian Rhapsody'), l => some(l) && l[0].id && l[0].title && l[0].artist && l[0].duration > 0);
const song = songs?.find(t => t.albumId && t.artistId) ?? songs?.[0];
if (song) {
  await works('albums', () => YT.album(song.albumId), a => a.title && some(a.tracks));
  await works('artists', () => YT.artist(song.artistId), a => a.title && some(a.sections));
  await works('radio', () => YT.radio(song.id), some);
  await works('other uploads', () => YT.alternatives({ ...song, id: '' }), some);
  await works('quality', () => YT.quality(song.id), q => q?.bitrate > 0);
  await works('song details', () => YT.description(song.id), some);
  await works('lyrics', () => YT.lyricsYT(song.id), l => some(l?.plain));
}
await works('videos', () => YT.search('Bohemian Rhapsody', 'video'), some);
const lists = await works('playlists', () => YT.search('rock classics', 'playlist'), some);
if (lists) {
  const songsOf = async l => (await YT.playlist(l.id.replace(/^VL/, ''), 150)).tracks;
  await works('playlist songs', () => songsOf(lists[0]), some);
  // They come in parts of a hundred: one of these is longer.
  await works('long playlists', async () => { for (const l of lists.slice(1, 6)) { if ((await songsOf(l)).length > 101) return true; await pause(); } return false; }, Boolean);
}
await works('podcasts', () => YT.search('science podcast', 'podcast'), some);
await works('suggestions', () => YT.suggestions('bohem'), some);
await works('home', () => YT.home(), some);
process.exit(); // open connections would keep the thread alive
