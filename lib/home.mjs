// Finds the library folder of an app that has changed its name.
import { rm } from 'node:fs/promises';
import { existsSync, renameSync, rmdirSync } from 'node:fs';
import path from 'node:path';

const used = dir => ['library.json', 'library.bak.json'].some(f => existsSync(path.join(dir, f)));

/** The folder to use inside `appData`. If only a folder with an earlier name holds a library, `move` renames it once;
 *  without `move`, or while an old copy of the app holds it, it is used as it is. */
export function homeFor(appData, name, earlier, move) {
  const home = path.join(appData, name);
  const old = used(home) ? null : earlier.map(n => path.join(appData, n)).find(used);
  if (!old) return home;
  if (!move) return old;
  try {
    // Electron has made an empty folder with the new name before our first line runs. rmdir only takes empty ones.
    if (existsSync(home)) rmdirSync(home);
    renameSync(old, home);
    return home;
  } catch { return old; }
}

/** Versions up to 1.3.1 could connect a YouTube Music and a Spotify account: nothing of those sign-ins stays behind. */
export async function forgetAccounts(home) {
  for (const f of ['secrets.bin', 'secrets.bin.tmp', 'ytmusic-browser', 'spotify-browser', 'Partitions/ytmusic', 'Partitions/spotify']) {
    await rm(path.join(home, f), { recursive: true, force: true, maxRetries: 3 });
  }
}
