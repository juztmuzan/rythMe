// Which songs belong to which music folder of this PC.
const tidy = p => (p ?? '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
const root = folder => tidy(folder) + '\\';
/** The songs that lie in at least one of the folders. */
export function songsIn(tracks, folders) {
  const roots = folders.map(root);
  return tracks.filter(t => { const p = tidy(t.path); return roots.some(r => p.startsWith(r)); });
}
/** How many songs lie in each folder. */
export function countIn(tracks, folders) {
  const paths = tracks.map(t => tidy(t.path));
  return folders.map(root).map(r => paths.filter(p => p.startsWith(r)).length);
}
