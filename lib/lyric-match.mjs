// Is this lyric really for this song? Titles from files and videos carry extras ("(Official Video)",
// "feat. …", "x by y (cover)"), and a wrong lyric is worse than none.

const NOISE = /\s*[([【](?=[^)\]】]*\b(?:official|lyrics?|lirik|music video|audio|video|mv|visuali[sz]er|from|feat|ft|with|prod|hd|4k|remaster(?:ed)?)\b)[^)\]】]*[)\]】]/gi;
const BRACKETS = /\s*[([【][^)\]】]*[)\]】]/g;
const FEAT = /\s+(?:feat|ft)\.?\s.*$/i;
const TAIL = /\s+-\s+(?:[^-]*\b(?:remaster(?:ed)?|slowed|sped up|remix|live|acoustic|version|edit|soundtrack)\b.*)$/i;
const wide = s => String(s ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();
export const norm = s => wide(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/[^\p{L}\p{N}]/gu, '');
const people = s => wide(s).replace(/ - Topic$/i, '').split(/\s*(?:,|\/|&|、|;|\+(?=\s)|\bfeat\b\.?|\bft\b\.?|\s[x×]\s)\s*/i).filter(Boolean);
const latin = s => /\p{Script=Latin}/u.test(s);

/** Everything the sources need to ask for a song: tidy title and artist, and other ways to read the title. */
export function describe({ id = '', title, artist, album = '', duration = 0 }) {
  const full = wide(title), clean = full.replace(NOISE, '').replace(FEAT, '').trim() || full;
  const base = clean.replace(BRACKETS, '').replace(TAIL, '').trim() || clean;
  const artists = people(artist);
  const readings = [{ title: base, artists }];
  const [left, right] = base.split(/\s+[-–—]\s+/); // "Artist - Title" (or the other way round) from videos
  if (right) readings.push({ title: right, artists: people(left) }, { title: left, artists: people(right) });
  const cover = /^(.+?) by (.+)$/i.exec(base); // "sparks by coldplay" sung by somebody else
  if (cover) readings.push({ title: cover[1], artists: people(cover[2]) });
  return { id: String(id), title: clean, base, artist: artists[0] ?? '', artists, album: wide(album), duration: Number(duration) || 0, readings };
}

const near = (a, b) => a === b || (Math.min(a.length, b.length) >= 3 && (a.includes(b) || b.includes(a)));
/** null when a hit is for another song, else how far its length is from ours (seconds; 5 when unknown). */
export function fits(song, hit) {
  const diff = song.duration && hit.duration ? Math.abs(hit.duration - song.duration) : 5;
  const names = wide(hit.title), t = norm(names.replace(NOISE, '').replace(FEAT, '').replace(BRACKETS, '').replace(TAIL, '')) || norm(names);
  const who = people(hit.artist).map(norm).filter(Boolean);
  if (/\b(?:instrumental|karaoke)\b/i.test(names) && !/\b(?:instrumental|karaoke)\b/i.test(song.title)) return null;
  for (const r of song.readings) {
    const mine = norm(r.title), exact = mine === t || norm(song.title) === norm(names);
    if (!mine || !(exact || (Math.min(mine.length, t.length) >= 4 && (t.includes(mine) || mine.includes(t)) && Math.min(mine.length, t.length) / Math.max(mine.length, t.length) > 0.6))) continue;
    if (r.artists.some(a => who.some(w => near(norm(a), w)))) return diff;
    // "あるふぁきゅん。" and "Alfakyun" cannot be compared; the same title and length can.
    const other = r.artists.length && who.length && r.artists.some(latin) !== people(hit.artist).some(latin);
    if (exact && (other || !r.artists.length || !who.length) && song.duration && hit.duration && diff <= 3) return diff;
  }
  return null;
}
