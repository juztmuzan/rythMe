// A downloaded song lies in a music folder, so a scan once listed its file as a second song ("local:…") next to the one
// from YouTube. It could be liked, played and put in playlists apart from the first. This makes the two one again.

/** `lib`: the library (state.js), `done`: the downloads with their `fileId`. Returns the names of the parts that changed. */
export function joinTwins(lib, done) {
  const twins = new Map(done.map(d => [d.fileId, d])), changed = new Set();
  const isTwin = t => twins.has(t?.id);
  const song = d => ({ type: 'track', kind: 'song', id: d.id, title: d.title, artist: d.artist, artistId: d.artistId, album: d.album, albumId: d.albumId, duration: d.duration, thumb: d.thumb });
  /** One entry for both, where the first of them was. YouTube's own is kept: it knows its album and artist pages. */
  const once = list => {
    const joined = new Set(list.filter(isTwin).map(t => twins.get(t.id).id)), online = new Map(list.map(t => [t?.id, t])), seen = new Set();
    return list.flatMap(t => {
      const id = twins.get(t?.id)?.id ?? t?.id;
      if (!joined.has(id)) return [t];
      if (seen.has(id)) return [];
      seen.add(id);
      return [online.get(id) ?? song(twins.get(t.id))];
    });
  };
  const change = (key, list, to) => { if (!list?.some(isTwin)) return list; changed.add(key); return to(list); };
  for (const key of ['liked', 'history']) lib[key] = change(key, lib[key], once);
  for (const p of lib.playlists) p.tracks = change('playlists', p.tracks, once);
  lib.plays = change('plays', lib.plays, list => list.map(p => (isTwin(p) ? { ...p, id: twins.get(p.id).id } : p)));
  // The file's own tags stay with it.
  lib.localTracks = change('localTracks', lib.localTracks, list => list.map(t => { const d = twins.get(t.id); return d ? { ...t, kind: 'song', id: d.id, artistId: d.artistId, albumId: d.albumId } : t; }));
  if (lib.session) lib.session.queue = change('session', lib.session.queue, list => list.map(t => (isTwin(t) ? song(twins.get(t.id)) : t))); // as long as before: its place counts
  for (const key of ['positions', 'lyricChoice', 'lyricOffset', 'lyricCustom', 'chords', 'chordOffset']) {
    for (const [fileId, d] of twins) if (lib[key] && fileId in lib[key]) { lib[key][d.id] ??= lib[key][fileId]; delete lib[key][fileId]; changed.add(key); }
  }
  return [...changed];
}
