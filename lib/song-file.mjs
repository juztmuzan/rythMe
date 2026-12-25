// The file of a song: where it is and what it says about itself.
import { existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { say } from './i18n.mjs';

/** Throws in words when the file can't be reached: gone, or on a drive that is not connected now. */
export async function check(file) {
  if (!file) throw new Error(say('File tidak ditemukan.'));
  if (existsSync(file)) return;
  throw new Error(existsSync(path.dirname(file)) ? say('File tidak ditemukan.') : say('Folder lagunya tidak bisa dijangkau. Mungkin drive-nya belum tersambung.'));
}

/** `describe` and `credits` read the tags (lib/local.mjs). */
export async function info(file, { describe, credits }) {
  await check(file);
  const [{ size }, t, made] = await Promise.all([stat(file), describe(file), credits(file)]);
  return { path: file, bytes: size, album: t.album, album_artist: t.albumArtist, genre: t.genre.join('; '), track: t.trackNo, disc: t.discNo, duration: t.duration, audio: t.audio, ...made, date: made.date || String(t.year || '') };
}
