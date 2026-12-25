// "Karakter kamu": what the listening log of a period really says about how somebody listens. Pure, so it can be tested.
// Every habit is a measured number, held against what is ordinary (0) and what is striking (1). The strongest one names the
// character; the numbers go along, so the page can say why. The log has plays of 15 seconds and more: { id, artist, ts (end), sec }.
export const LEAST = { plays: 20, sec: 45 * 60 };
const DAY = 864e5, PAUSE = 20 * 60e3;

/** How many different things a random `n` out of these counts would hold. Unlike a plain count it does not grow with time. */
export function differentIn(counts, n) {
  const all = counts.reduce((a, b) => a + b, 0);
  if (all < n) return counts.length;
  let sum = 0;
  for (const c of counts) {
    let none = 1; // chance that not one of the n is this
    for (let i = 0; i < n && none > 0; i++) none *= Math.max(0, all - c - i) / (all - i);
    sum += 1 - none;
  }
  return sum;
}

/** Stretches of listening without a long pause, in seconds. */
export function sittings(plays) {
  const out = [];
  let end = -Infinity;
  for (const p of plays) {
    if (p.ts - p.sec * 1000 - end > PAUSE) out.push(0);
    out[out.length - 1] += p.sec;
    end = p.ts;
  }
  return out;
}

/** "A, B feat. C" is a song of A. Where nobody is ever just "A", the name had the comma in it and stays whole. */
function leads(plays) {
  const first = s => s.split(/\s*[,;]\s*|\s+(?:feat\.?|ft\.?|featuring)\s+/i)[0].trim();
  const whole = count(plays, p => p.artist), n = count(plays, p => first(p.artist));
  return p => { const a = first(p.artist); return whole.has(a) || n.get(a) > whole.get(p.artist) ? a : p.artist; };
}

const count = (list, key, by = () => 1) => { const m = new Map(); for (const x of list) m.set(key(x), (m.get(key(x)) ?? 0) + by(x)); return m; };

/** all: the whole log; from, to: the period; saved: ids of liked, collected and downloaded songs; lengths: id → seconds. */
export function readCharacter({ all, from, to, now = Date.now(), saved = new Set(), lengths = new Map() }) {
  const plays = all.filter(p => p.ts >= from && p.ts < to && p.sec > 0).sort((a, b) => a.ts - b.ts);
  const sec = plays.reduce((s, p) => s + p.sec, 0);
  if (plays.length < LEAST.plays || sec < LEAST.sec) return { key: 'unknown', missing: { plays: Math.max(0, LEAST.plays - plays.length), minutes: Math.max(0, Math.ceil((LEAST.sec - sec) / 60)) }, traits: [] };

  const shareOf = test => plays.reduce((s, p) => s + (test(p) ? p.sec : 0), 0) / sec;
  const hour = p => new Date(p.ts - p.sec * 500).getHours(); // the middle of the song
  const traits = [];
  const add = (key, value, ordinary, striking, facts = {}) => traits.push({ key, value, reach: (value - ordinary) / (striking - ordinary), ...facts });

  add('night', shareOf(p => hour(p) >= 22 || hour(p) < 5), .25, .6);
  add('morning', shareOf(p => hour(p) >= 5 && hour(p) < 10), .22, .5);

  const known = plays.filter(p => p.artist), lead = leads(known), artists = count(known, lead), songs = count(plays, p => p.id);
  if (known.length >= LEAST.plays) {
    add('explorer', differentIn([...artists.values()], 20), 9, 16);
    const [artist, time] = [...count(known, lead, p => p.sec)].sort((a, b) => b[1] - a[1])[0];
    add('fan', time / sec, .15, .45, { artist });
  }
  add('loyal', 20 - differentIn([...songs.values()], 20), 3, 10);

  // What was new to them: only when the log also knows the time before.
  const before = new Set(all.filter(p => p.ts < from).map(p => p.id));
  if (all.filter(p => p.ts < from).length >= 30) add('finder', plays.filter(p => !before.has(p.id)).length / plays.length, .35, .75);

  // Half of all listening happens in sittings at least this long.
  const sat = sittings(plays).sort((a, b) => b - a);
  let sum = 0;
  const typical = sat.find(s => (sum += s) >= sec / 2);
  add('marathon', typical, 60 * 60, 180 * 60);

  // Days: from the first song of the period to its end, or to today.
  const midnight = ts => new Date(ts).setHours(0, 0, 0, 0), days = Math.round((midnight(Math.min(now, to - 1)) - midnight(plays[0].ts)) / DAY) + 1;
  if (days >= 14) {
    const active = new Set(plays.map(p => midnight(p.ts))).size;
    add('steady', active / days, .55, .95, { active, days });
    add('weekend', shareOf(p => [0, 6].includes(new Date(p.ts).getDay())), .32, .65);
  }

  add('collector', shareOf(p => saved.has(p.id)), .5, .95);
  const timed = plays.filter(p => lengths.get(p.id) > 30);
  if (timed.length >= LEAST.plays && timed.length >= plays.length * .6) add('picky', timed.filter(p => p.sec < lengths.get(p.id) * .6).length / timed.length, .22, .55);

  traits.sort((a, b) => b.reach - a.reach);
  for (const t of traits) t.score = Math.min(1, Math.max(0, t.reach));
  return { key: traits[0].score >= .25 ? traits[0].key : 'balanced', traits };
}
