// Gaya suara: the values of each, and what the sound settings add up to. Pure: used by the pages and the tests.
import { compose, BANDS, LIMIT } from './tone.js';

const feel = (x, bass) => compose({ x, y: 0, bass });
/** `turn`: speed and pitch together, like a record. `room` 0..1 with `early`, the share of its first echoes. */
export const EFFECTS = {
  normal: {},
  bass: { curve: [4.5, 5, 2, -1.5, -1, 0, 0.5, 1, 0, 0] },
  clear: { curve: [-1, -1, -1, -2, -1, 0.5, 2, 3, 1.5, 1.5] },
  hush: { curve: feel(0, 1 / 2), hush: true },
  concert: { curve: feel(-1 / 6, 1 / 6), room: 0.75, early: 1 / 3 },
  '8d': { room: 0.45, early: 0.2, orbit: true },
  lofi: { curve: feel(0, 1 / 3), room: 0.1, early: 0.25, lofi: true, turn: 0.93 },
  slowed: { curve: feel(-1 / 3, 0), room: 0.85, early: 0.125, turn: 0.86 },
  spedup: { turn: 1.16 },
  nightcore: { turn: 1.35 },
};
const effect = s => EFFECTS[s.style] ?? EFFECTS.normal;

export const TURN = [0.74, 1.35];
const hundredth = v => Math.round(v * 100) / 100;
/** Laju and the style together: moves speed and pitch as one. */
export const turnOf = s => hundredth(Math.min(TURN[1], Math.max(TURN[0], (s.turn ?? 1) * (effect(s).turn ?? 1))));
export const rateOf = s => hundredth((s.tempo ?? 1) * turnOf(s));
/** The ten bands of Bentuk suara and the style together. */
export const bandsOf = s => BANDS.map((_, i) => Math.max(-LIMIT, Math.min(LIMIT, (s.tone[i] ?? 0) + (effect(s).curve?.[i] ?? 0))));

/** Treble: a shelf above the ten bands, up to 6 dB either way. */
export const SHELF = 6;
export const shelvesOf = s => [{ type: 'highshelf', f: 4000, gain: (s.treble ?? 0) * SHELF, q: 0.7 }];

/** Everything the engine needs. `plain` leaves out what can be heard as an effect ("Dengar asli"), not the speed or key. */
export function engineSound(s, fix, { plain = false, tapeWorks = true } = {}) {
  const e = plain ? {} : effect(s), turn = turnOf(s), own = s.pitch || 0, room = plain ? 0 : s.reverb || 0;
  return {
    tone: plain ? BANDS.map(() => 0) : bandsOf(s), fix: plain ? null : { filters: [...shelvesOf(s), ...(fix?.filters ?? [])] }, plain,
    // A source played like a record moves its pitch by its full speed; only what Kecepatan adds to that is undone here.
    pitch: own + (turn === 1 ? 0 : 12 * Math.log2(tapeWorks ? turn / rateOf(s) : turn)), own,
    room: Math.max(room, e.room ?? 0), early: e.room && e.room >= room ? e.early : -1,
    lofi: !!e.lofi, orbit: !!e.orbit, hush: !!e.hush,
  };
}
