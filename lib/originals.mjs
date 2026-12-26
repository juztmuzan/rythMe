// YouTube Music's list of songs puts karaoke, sped-up copies and covers nobody plays right behind the song itself.
// This parts the two: the songs first, the other versions after them. Nothing is thrown away.

/** How often a song that a search found was played, where that is known; kept apart, as it is no part of the song. */
export const heard = new WeakMap();

/** "1.2B plays" as a number; null when nothing is said about it. */
export function plays(words) {
  const m = /([\d.,]+)\s*([KMB]?)\s+(?:plays?|views?)\b/i.exec(words ?? '');
  return m ? Number(m[1].replace(/,/g, '')) * ({ K: 1e3, M: 1e6, B: 1e9 }[m[2].toUpperCase()] ?? 1) : null;
}

// Without accents (Beyoncé is typed beyonce); the marks of other scripts are part of their letters.
const words = s => ` ${String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFKC').toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()} `;
const base = title => words(String(title).replace(/\(.*?\)|\[.*?\]|【.*?】|\b(?:feat|ft)\..*/gi, '')).trim() || words(title).trim();
const people = artist => String(artist ?? '').split(/,|&|\b(?:feat|ft)\.|\bfeaturing\b/i).map(a => words(a).trim()).filter(Boolean);
const holds = (a, b) => ` ${a} `.includes(` ${b} `);
/** Is `known` the song that `r` is a version of? Its title is the same or stands inside the longer one, as in "DJ Komang". The other way
 *  round it is another song: "Rindu" is no version of "Rindu Setengah Mati", except where a part of the title says so ("Queen - Innuendo"). */
const same = (known, r) => holds(r.base, known.base) || known.parts.includes(r.base);
export const LONGEST = 900; // seconds: above that it is a mix, not a song

// Always a copy of another recording, and mostly one: the second kind may be as well known as the song.
const COPY = /\b(karaoke|tribute|made (?:popular|famous) by|originally performed|in the style of|backing (?:version|track)|slowed|sped up|speed up|nightcore|8d audio)\b/gi;
const VERSION = /\b(cover|remix|rmx|instrumental|lofi|lo fi|piano|music box|hardstyle|hardtekk|phonk|funk|koplo|dj)\b/gi;
const RARE = 1 / 100, RARE_VERSION = 1 / 10; // of the plays of the song with the same title

/** Does the title or the artist hold every word that was typed? */
export const fits = (query, track) => { const has = words(`${track.title} ${track.artist}`); return words(query).trim().split(' ').every(w => has.includes(` ${w} `)); };

/** `rows`: [{ track, plays }] as YouTube orders them; `top`: its best answer among songs and videos, or null.
 *  Returns { songs, versions }, each in YouTube's order. */
export function originals(query, rows, top = null) {
  const asked = words(query), read = r => ({ ...r, base: base(r.track.title), parts: r.track.title.split(/\s[-–—|]\s/).map(base), by: people(r.track.artist), fits: fits(query, r.track) }), all = rows.map(read);
  const says = (list, s) => [...words(s).matchAll(list)].some(([w]) => !asked.includes(` ${w} `));
  const isVersion = r => {
    if (r.by.some(a => asked.includes(` ${a} `))) return false; // looked for by name
    // What lacks a word that was typed is not the song that was meant: "Perfect" for "perfect day".
    const rival = all.filter(o => o !== r && same(o, r) && (o.fits || !r.fits) && !says(COPY, o.track.title)).reduce((b, o) => ((o.plays ?? 0) > (b?.plays ?? 0) ? o : b), null);
    if (rival?.by.some(a => r.by.includes(a))) return false; // the artist's own
    if (says(COPY, `${r.track.title} ${r.track.artist}`) || rival && says(COPY, r.track.album)) return true;
    return !!rival && r.plays != null && r.plays < rival.plays * (says(VERSION, `${r.track.title} ${r.track.artist}`) ? RARE_VERSION : RARE);
  };
  let songs = all.filter(r => !isVersion(r)), versions = all.filter(r => !songs.includes(r));
  if (!songs.length) { songs = versions; versions = []; }
  // YouTube's best answer comes first. Some songs were only ever put up as a video, which a search for songs leaves out:
  // it is taken in when it is far better known than every song that fits the words.
  if (top) {
    const at = all.find(r => r.track.id === top.track.id);
    if (at) { songs = [at, ...songs.filter(r => r !== at)]; versions = versions.filter(r => r !== at); }
    else {
      const t = read(top), alike = all.filter(r => r.fits || same(r, t) || same(t, r));
      const song = !(top.track.duration > LONGEST) && !says(COPY, top.track.title) && !says(VERSION, top.track.title) && (t.fits || alike.length);
      if (song && top.plays > 10 * Math.max(0, ...alike.map(r => r.plays ?? 0))) songs = [top, ...songs];
    }
  }
  return { songs: songs.map(r => r.track), versions: versions.map(r => r.track) };
}
