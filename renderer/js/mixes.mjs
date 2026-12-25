// The day's mixes, made on this PC from the library and from what was played: favourites, genres, artists, decades, songs
// that are new, forgotten or never played. The same library gives the same mixes all day and others tomorrow.

const DAY = 864e5, SIZE = 40, LEAST = 20, MOST_MIXES = 12;
/** Too small a library would give the same songs under every name. */
export const ENOUGH = 30;

const norm = s => String(s ?? '').normalize('NFKC').trim().toLowerCase();
const artistsIn = s => String(s ?? '').split(/\s*[,;]\s*|\s+(?:feat\.?|ft\.?|featuring)\s+/i).map(a => a.trim()).filter(Boolean);
/** The same song from two places (a file and YouTube) is one. */
const nameOf = t => `${norm(t.title)}|${norm(String(t.artist ?? '').split(/[,;&]/)[0])}`;
export const once = list => { const seen = new Set(); return list.filter(t => { const k = nameOf(t); return !seen.has(k) && seen.add(k); }); };
const leadOf = t => artistsIn(t.artist)[0] || t.artist || '';

// ---- Genres ------------------------------------------------------------------------------------
// Tags name genres in a hundred ways. Each family lists the words that belong to it; in a tag the last word decides ("dance pop" is pop).
const FAMILIES = {
  hiphop: 'hip hop,hiphop,rap,trap,drill,grime,phonk,boom bap', rnb: 'rnb,soul,funk,motown', pop: 'pop,synthpop,electropop,europop,mandopop,cantopop,opm',
  kpop: 'k pop,kpop,korean pop,k rnb', jpop: 'j pop,jpop,j rock,jrock,anime,anisong,city pop,vocaloid,visual kei,japanese music', rock: 'rock,grunge,britpop,rockabilly',
  metal: 'metal,metalcore,deathcore,djent', punk: 'punk,emo,hardcore,screamo', indie: 'indie,indé,alternative,alternatif,alternatives,alt,shoegaze,dream pop,bedroom pop,indie pop,indie rock,alternative rock,alt rock',
  electronic: 'electronic,electronica,edm,house,techno,trance,dubstep,dnb,electro,dance,disco,dj,synthwave,hardstyle,future bass,eurodance,club',
  chill: 'lofi,lo fi,chill,chillout,chillhop,ambient,downtempo,trip hop,new age,lounge', jazz: 'jazz,swing,bossa nova,bebop,big band', blues: 'blues',
  classical: 'classical,klassik,klasik,orchestral,baroque,opera,symphony,chamber music', soundtrack: 'soundtrack,soundtracks,ost,score,games,game,films,film,video game,musical,musicals',
  country: 'country,americana,bluegrass', folk: 'folk,acoustic,akustik,singer songwriter,indie folk', latin: 'latin,latino,reggaeton,salsa,bachata,samba,tango,cumbia,mpb',
  reggae: 'reggae,dancehall,dub,ska', afro: 'afrobeats,afrobeat,afropop,afro,amapiano', gospel: 'gospel,worship,christian,rohani,ccm', dangdut: 'dangdut,koplo,campursari',
};
const WORDS = Object.entries(FAMILIES).flatMap(([family, words]) => words.split(',').map(w => [` ${w} `, family]));
const MEANS_NOTHING = /^(other|others|unknown|misc|music|general|various|none|genre|default|undefined|asia|asian music|world|international|\d+)$/;

/** The families a song's genre tags name, each once, in the order of the tags. */
export function familiesOf(tags) {
  const out = new Set();
  for (const part of [tags ?? []].flat().join(';').replace(/\br\s*(?:&|'?n'?|and)\s*b\b/gi, 'rnb').replace(/\bdrum\s*(?:&|n|and)\s*bass\b/gi, 'dnb').split(/[,;/|\\&]/)) {
    const text = norm(part).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (!text || MEANS_NOTHING.test(text)) continue;
    let best = null, end = -1, long = 0;
    for (const [word, family] of WORDS) {
      const at = ` ${text} `.lastIndexOf(word), stop = at + word.length;
      if (at >= 0 && (stop > end || (stop === end && word.length > long))) { best = family; end = stop; long = word.length; }
    }
    if (best) out.add(best);
  }
  return [...out];
}

// ---- Chance that is the same all day -------------------------------------------------------------
export function hash(text) {
  let h = 0x811c9dc5;
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0;
  return h;
}
/** Numbers from 0 to 1 that follow from `text`. */
export function chance(text) {
  let s = hash(text);
  return () => { s = (s + 0x6d2b79f5) >>> 0; let x = Math.imul(s ^ (s >>> 15), 1 | s); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}
export const dayOf = at => { const d = new Date(at); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
const push = (map, key, t) => { const l = map.get(key); if (l) l.push(t); else map.set(key, [t]); };

/**
 * songs: { id, title, artist, genre, year, added (ms) }, plays: { id, ts }, liked: ids, at: now in ms.
 * Returns mixes { kind, key, label, artists, ids }: `label` is the artist, year or decade the name needs, `key` the genre family.
 */
export function buildMixes({ songs, plays, liked = [], at }) {
  songs = once(songs);
  if (songs.length < ENOUGH) return [];
  const day = dayOf(at), today = new Date(at).setHours(0, 0, 0, 0);
  // Today's plays wait until tomorrow, so the mixes stay as they are while you listen. Someone new has nothing older.
  const before = plays.filter(p => p.ts < today), log = before.length >= 8 ? before : plays;
  const heard = new Map(), past = new Map();
  for (const p of log) {
    const age = (at - p.ts) / DAY, m = age < 90 ? heard : past;
    m.set(p.id, (m.get(p.id) ?? 0) + (age < 14 ? 2 : 1)); // what you play now counts double
  }
  for (const id of liked) heard.set(id, (heard.get(id) ?? 0) + 3);
  const n = t => heard.get(t.id) ?? 0, most = Math.max(1, ...heard.values());

  // ---- What the library holds
  const all = songs.map(t => ({ id: t.id, t, who: norm(leadOf(t)), kin: familiesOf(t.genre) }));
  const byArtist = new Map(), names = new Map(), taste = new Map();
  for (const s of all) {
    push(byArtist, s.who, s);
    if (!names.has(s.who)) names.set(s.who, leadOf(s.t));
    const mine = taste.get(s.who) ?? {};
    for (const f of s.kin) mine[f] = (mine[f] ?? 0) + 1;
    taste.set(s.who, mine);
  }
  const byFamily = new Map(), byDecade = new Map(), byYear = new Map(), now = new Date(at).getFullYear();
  for (const s of all) {
    if (!s.kin.length) s.kin = Object.entries(taste.get(s.who)).sort((a, b) => b[1] - a[1]).slice(0, 1).map(x => x[0]); // a song without a tag is like its artist's others
    for (const f of s.kin) push(byFamily, f, s);
    const y = Number(s.t.year);
    if (y >= 1900 && y <= now) { push(byYear, y, s); push(byDecade, Math.floor(y / 10) * 10, s); }
  }
  const familyWeight = f => sum(byFamily.get(f), s => n(s) / s.kin.length) + byFamily.get(f).length * .01;
  const families = [...byFamily.keys()].filter(f => byFamily.get(f).length >= LEAST).sort((a, b) => familyWeight(b) - familyWeight(a));
  const artistPlays = a => sum(byArtist.get(a), n);
  const artists = [...byArtist.keys()].filter(a => a && artistPlays(a) > 0).sort((a, b) => artistPlays(b) - artistPlays(a) || byArtist.get(b).length - byArtist.get(a).length);

  // ---- One mix
  const used = new Set();
  /** Up to 40 songs of the pool: what you play first, then chance; songs of an earlier mix wait. No artist takes over or plays twice in a row. */
  function fill(kind, key, pool, { label = '', star = '', order = n } = {}) {
    const roll = chance(`${day}|${kind}|${key}`), cap = Math.ceil(Math.min(SIZE, pool.length) * .2);
    const rest = [...new Set(pool)].map(s => [2.5 * Math.log1p(order(s)) / Math.log1p(most) + roll() * 1.6 + (star && s.who === star ? 2 : 0) - (used.has(s.id) ? 1.5 : 0), s]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
    const out = [], count = new Map();
    while (out.length < SIZE) {
      const i = rest.findIndex(s => s.who !== out.at(-1)?.who && (count.get(s.who) ?? 0) < (s.who === star ? cap * 1.5 : cap));
      if (i < 0) break;
      const [s] = rest.splice(i, 1);
      out.push(s); count.set(s.who, (count.get(s.who) ?? 0) + 1);
    }
    if (out.length < LEAST) return null;
    const heads = [...count.keys()].sort((a, b) => (b === star) - (a === star) || count.get(b) * 2 + sum(out.filter(s => s.who === b), n) - count.get(a) * 2 - sum(out.filter(s => s.who === a), n));
    return { kind, key: String(key), label: String(label), artists: heads.slice(0, 3).map(a => names.get(a)), ids: out.map(s => s.id) };
  }

  const finds = new Set(['fresh', 'again', 'discover', 'hidden']); // these cut across the others and may share songs with them
  const made = [];
  /** Keeps up to `count` of the mixes that aren't an earlier one under another name. */
  function take(count, makers) {
    const out = [];
    for (const make of makers) {
      if (out.length === count) break;
      const mix = make();
      if (!mix || made.some(m => finds.has(m.kind) === finds.has(mix.kind) && m.ids.filter(id => mix.ids.includes(id)).length > .6 * Math.min(m.ids.length, mix.ids.length))) continue;
      mix.ids.forEach(id => used.add(id));
      made.push(mix); out.push(mix);
    }
    return out;
  }
  const turned = (list, key) => { const at = Math.floor(chance(`${day}|${key}`)() * list.length); return [...list.slice(at), ...list.slice(0, at)]; };

  // ---- All of them; earlier ones keep the songs two would share
  const played = all.filter(s => n(s) > 0);
  const favourite = take(1, [() => played.length >= 8 && fill('favorites', '', [...played, ...families.slice(0, 3).flatMap(f => byFamily.get(f))])]);
  const genreMix = f => () => fill('genre', f, byFamily.get(f));
  const genres = take(5, families.map(genreMix));
  const newest = all.filter(s => at - (s.t.added || 0) < 30 * DAY), forgotten = all.filter(s => past.has(s.id) && !n(s));
  const found = take(5, [
    () => newest.length >= LEAST && newest.length * 2 <= all.length && fill('fresh', '', newest),
    () => fill('again', '', forgotten, { order: s => past.get(s.id) }),
    () => played.length && fill('discover', '', families.slice(0, 3).flatMap(f => byFamily.get(f)).filter(s => !n(s) && !past.has(s.id))),
    () => fill('hidden', '', artists.slice(0, 10).flatMap(a => byArtist.get(a)).filter(s => !n(s))),
    () => { const y = [now, now - 1].find(v => { const c = byYear.get(v)?.length ?? 0; return c >= LEAST && c * 2 <= all.length; }); return y && fill('year', y, byYear.get(y), { label: y }); },
  ]);
  const decades = take(2, [...byDecade.keys()].filter(d => byDecade.get(d).length >= 25).sort((a, b) => sum(byDecade.get(b), n) - sum(byDecade.get(a), n) || b - a).map(d => () => fill('decade', d, byDecade.get(d), { label: d })));
  const near = a => all.filter(s => s.who === a || s.kin.some(f => taste.get(a)[f]));
  const stars = take(families.length < 2 ? 3 : 2, turned(artists.filter(a => byArtist.get(a).length >= 5).slice(0, 4), 'artist').map(a => () => fill('artist', a, near(a), { label: names.get(a), star: a })));
  const radios = take(2, turned(artists.filter(a => byArtist.get(a).length >= 8 && !stars.some(m => m.key === a)).slice(0, 6), 'radio').map(a => () => station(a)));
  const extra = take(1, turned(families.filter(f => !genres.some(m => m.key === f)), 'genre').map(genreMix));

  /** A station: every other song by the artist, between them songs of artists with the same genres. */
  function station(a) {
    const mine = taste.get(a), length = v => Math.sqrt(sum(Object.values(v), x => x * x));
    const alike = [...byArtist.keys()].filter(b => b && b !== a && byArtist.get(b).length >= 3)
      .map(b => [sum(Object.keys(mine), f => mine[f] * (taste.get(b)[f] ?? 0)) / (length(mine) * length(taste.get(b)) || 1), b])
      .filter(x => x[0] >= .5).sort((x, y) => y[0] - x[0] || artistPlays(y[1]) - artistPlays(x[1])).slice(0, 4).map(x => x[1]);
    if (alike.length < 2) return null;
    const roll = chance(`${day}|radio|${a}`), mixed = who => byArtist.get(who).map(s => [roll() ** (1 / (1 + n(s))), s]).sort((x, y) => y[0] - x[0]).map(x => x[1]);
    const own = mixed(a).slice(0, SIZE / 2), guests = alike.map(mixed), others = [];
    for (let r = 0; others.length < own.length && guests.some(g => g[r]); r++) for (const g of guests) if (g[r] && others.length < own.length) others.push(g[r]);
    const ids = others.flatMap((s, i) => [own[i].id, s.id]);
    return ids.length < LEAST ? null : { kind: 'radio', key: a, label: names.get(a), artists: [a, ...alike].map(x => names.get(x)), ids };
  }

  // ---- The order on the shelf: every kind has a turn before one gets more; favourites first, then the two you play most, then finds and the rest in turn
  const shelf = [favourite, genres.slice(0, 3), found, decades.slice(0, 1), stars.slice(0, 1), radios.slice(0, 1), genres.slice(3), decades.slice(1), stars.slice(1), radios.slice(1), extra].flat().slice(0, MOST_MIXES);
  const weight = m => sum(m.ids, id => heard.get(id) ?? 0), rest = shelf.filter(m => m.kind !== 'favorites' && !finds.has(m.kind)).sort((a, b) => weight(b) - weight(a));
  const surprises = shelf.filter(m => finds.has(m.kind)), later = rest.slice(2);
  const out = [...favourite, ...rest.slice(0, 2)];
  for (let i = 0; i < Math.max(surprises.length, later.length); i++) out.push(...[surprises[i], later[i]].filter(Boolean));
  return out;
}

/** Songs for one tap: what was played most in the last four weeks, and between them songs of yours you haven't played yet. */
export function quickPlay({ songs, plays, at }, count = 12) {
  songs = once(songs);
  const n = new Map(), ever = new Set();
  for (const p of plays) { ever.add(p.id); if (at - p.ts < 28 * DAY) n.set(p.id, (n.get(p.id) ?? 0) + 1); }
  const roll = chance(`${dayOf(at)}|quick`), known = songs.filter(t => n.has(t.id)).sort((a, b) => n.get(b.id) - n.get(a.id)).slice(0, count), who = new Set(known.map(t => norm(leadOf(t))));
  const others = songs.filter(t => !ever.has(t.id)).map(t => [roll() + (who.has(norm(leadOf(t))) ? .5 : 0), t]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  const out = [];
  for (let i = 0; out.length < count && (known.length || others.length); i++) out.push((i % 3 === 2 ? others.shift() ?? known.shift() : known.shift() ?? others.shift()));
  return out;
}

/** Albums of the library worth opening today: ones by artists you play, a different few every day. albums: { key, artist, tracks } */
export function albumsOfDay({ albums, plays, at }, count = 5) {
  const n = new Map();
  for (const p of plays) for (const a of artistsIn(p.artist)) n.set(norm(a), (n.get(norm(a)) ?? 0) + 1);
  const roll = chance(`${dayOf(at)}|album`), taken = new Set();
  return albums.map(a => [roll() ** (1 / (1 + (n.get(norm(artistsIn(a.artist)[0])) ?? 0))), a]).sort((a, b) => b[0] - a[0]).map(x => x[1])
    .filter(a => { const who = norm(a.artist); return !taken.has(who) && taken.add(who); }).slice(0, count);
}
