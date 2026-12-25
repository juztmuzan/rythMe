// Which songs belong to which music folder of this PC.
const tidy = p => (p ?? '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
const root = folder => tidy(folder) + '\\';
/** The songs that lie in at least one of the folders. */
export function songsIn(tracks, folders) {
  const roots = folders.map(root);
  return tracks.filter(t => { const p = tidy(t.path); return roots.some(r => p.startsWith(r)); });
}
/** The folders once downloads have moved from `old` to `next`: `next` takes its place. `old` stays only while other songs lie in it. */
export function replaceFolder(folders, tracks, old, next) {
  const others = songsIn(tracks, [old]).filter(t => !songsIn([t], [next]).length);
  const kept = others.length ? folders : folders.filter(f => root(f) !== root(old));
  if (songsIn([{ path: root(next) + 'x' }], kept).length) return kept;
  return folders.flatMap(f => root(f) !== root(old) ? [f] : others.length ? [next, f] : [next]);
}
/** The folders, with this one spelled the way `dir` is: Windows takes "rythMe" and "RythMe" for the same folder, === doesn't. */
export const respell = (folders, dir) => folders.map(f => (root(f) === root(dir) ? dir : f));
/** How many songs lie in each folder. */
export function countIn(tracks, folders) {
  const paths = tracks.map(t => tidy(t.path));
  return folders.map(root).map(r => paths.filter(p => p.startsWith(r)).length);
}
