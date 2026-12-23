// The maths behind "Bentuk suara": starting sounds, the feel pad (Rasa), headphone corrections and headroom.
// Pure functions; engine.js builds the same filters out of audio nodes.
import { say } from './i18n.js';
export const BANDS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
export const LIMIT = 12; // dB, up or down, per band

// Starting sounds: the gain of each band.
export const STARTS = [
  ['speaker', say('Speaker laptop'), say('Tanpa getar, vokal lebih maju'), [-6, -6, -4.5, -2, 0, 1.5, 3, 2, 0, 0]],
  ['buds', say('Earphone bawaan'), say('Bass yang bocor kembali'), [5, 4.5, 3.5, 1.5, 0, 0, 0, -1.5, -0.5, 0]],
  ['street', say('Di jalan'), say('Kata tetap jelas di tengah bising'), [1.5, 1.5, 1, 0, 0, 1.5, 3, 3, 1.5, 0]],
  ['talk', say('Obrolan'), say('Podcast dan suara orang'), [-6, -3, 0, 1, 2.5, 3.5, 4, 3, 1, 0]],
  ['long', say('Dengar lama'), say('Telinga tidak cepat lelah'), [0, 1, 1, 0, 0, 0, -1.5, -3, -1.5, 0]],
  ['old', say('Rekaman lama'), say('Lagu lawas lebih terang'), [0, 1.5, 1, 0, 0, 0, 0, 1, 2.5, 4]],
];

// ---- Filter response ---------------------------------------------------------------------
/** dB change at `f` made by one filter { type: 'peaking' | 'lowshelf' | 'highshelf', f, gain, q }, as Web Audio computes it. */
export function filterDb({ type, f: f0, gain, q = 1 }, f, rate = 48000) {
  const A = 10 ** (gain / 40), w0 = 2 * Math.PI * f0 / rate, cos = Math.cos(w0), sin = Math.sin(w0);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'peaking') {
    const al = sin / (2 * q);
    [b0, b1, b2, a0, a1, a2] = [1 + al * A, -2 * cos, 1 - al * A, 1 + al / A, -2 * cos, 1 - al / A];
  } else {
    const k = 2 * Math.sqrt(A) * (sin / Math.SQRT2), s = type === 'lowshelf' ? 1 : -1; // shelves have a fixed slope of 1
    b0 = A * (A + 1 - s * (A - 1) * cos + k); b1 = s * 2 * A * (A - 1 - s * (A + 1) * cos); b2 = A * (A + 1 - s * (A - 1) * cos - k);
    a0 = A + 1 + s * (A - 1) * cos + k; a1 = -s * 2 * (A - 1 + s * (A + 1) * cos); a2 = A + 1 + s * (A - 1) * cos - k;
  }
  const w = 2 * Math.PI * f / rate, c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
  const pow = (x, y, z) => (x + y * c1 + z * c2) ** 2 + (y * s1 + z * s2) ** 2;
  return 10 * Math.log10(pow(b0, b1, b2) / pow(a0, a1, a2));
}
/** The ten bands as filters, exactly as engine.js sets them up. */
export const bandFilters = gains => gains.map((gain, i) => ({ type: i === 0 ? 'lowshelf' : i === 9 ? 'highshelf' : 'peaking', f: BANDS[i], gain, q: 1.1 })).filter(b => b.gain);
export const responseDb = (filters, f) => filters.reduce((s, b) => s + filterDb(b, f), 0);

const GRID = Array.from({ length: 160 }, (_, i) => 20 * 1000 ** (i / 159)); // 20 Hz to 20 kHz
/** How far the sound has to come down so that no boosted frequency clips. */
export function headroomDb(gains, fix = null) {
  const filters = [...bandFilters(gains ?? []), ...(fix?.filters ?? [])];
  if (!filters.length) return 0;
  return Math.max(0, Math.round((Math.max(...GRID.map(f => responseDb(filters, f)))) * 10) / 10);
}

// ---- Feel (Rasa) ----------------------------------------------------------------------------
// Three shapes span the pad and the bass slider: tilt (warm/bright), presence (open/near) and a low shelf.
const span = v => { const l = v.map(Math.log10), lo = Math.min(...l), hi = Math.max(...l); return l.map(x => (x - (lo + hi) / 2) / ((hi - lo) / 2)); };
const TILT = span(BANDS);
const NEAR = [0, 0, 0, 0.0617, 0.1671, 0.2373, 0.2648, 0.2142, 0.0549, 0].map(v => v / 0.2648);
const LOW = BANDS.map(f => filterDb({ type: 'lowshelf', f: 250, gain: 6 }, f) / 6);
const SHAPES = [TILT, NEAR, LOW], REACH = 6; // dB at full travel
const half = v => Math.round(v * 2) / 2;
const limit = (v, m) => Math.max(-m, Math.min(m, v));

/** Bands for a point on the pad (x: warm to bright, y: open to near) and a bass amount, each -1..1, plus hand-made detail. */
export const compose = ({ x, y, bass, rest = [] }) =>
  BANDS.map((_, i) => half(limit((TILT[i] * limit(x, 1) + NEAR[i] * limit(y, 1) + LOW[i] * limit(bass, 1)) * REACH + (rest[i] ?? 0), LIMIT)) + 0);

/** The closest point on the pad for some bands, and the detail (`rest`) the pad can't express. */
export function decompose(gains) {
  const m = SHAPES.map(a => SHAPES.map(b => a.reduce((s, v, i) => s + v * b[i] * REACH * REACH, 0)));
  const v = SHAPES.map(a => a.reduce((s, t, i) => s + t * REACH * (gains[i] ?? 0), 0));
  const det = a => a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
  const all = det(m);
  const [x, y, bass] = [0, 1, 2].map(k => det(m.map((r, i) => r.map((c, j) => (j === k ? v[i] : c)))) / all);
  const rest = BANDS.map((_, i) => (gains[i] ?? 0) - (TILT[i] * x + NEAR[i] * y + LOW[i] * bass) * REACH);
  return { x, y, bass, rest, off: Math.sqrt(rest.reduce((s, r) => s + r * r, 0) / rest.length) };
}
/** "Hangat · Dekat": the name of a point on the pad. */
export function feelName({ x, y, off }) {
  const words = [[x, x < 0 ? say('Hangat') : say('Terang##nada')], [y, y > 0 ? say('Dekat') : say('Lapang')]]
    .filter(([v]) => Math.abs(v) >= 1 / 24).sort((a, b) => Math.abs(b[0]) - Math.abs(a[0])).map(w => w[1]);
  return (words.join(' · ') || say('Netral')) + (off > 0.75 ? say(', detail diubah') : '');
}

/** The old equalizer (ten bands plus bass, vocal and treble sliders) as plain bands. */
export const fromOldEq = eq => BANDS.map((f, i) => (eq.on ? limit(half((eq.bands?.[i] ?? 0) + responseDb([
  { type: 'lowshelf', f: 110, gain: eq.bass || 0 }, { type: 'peaking', f: 2200, gain: eq.vocal || 0, q: 0.9 }, { type: 'highshelf', f: 7000, gain: eq.treble || 0 },
], f)), LIMIT) : 0));

// ---- Headphone corrections ---------------------------------------------------------------------
const TYPES = { PK: 'peaking', PEQ: 'peaking', LS: 'lowshelf', LSC: 'lowshelf', LSQ: 'lowshelf', HS: 'highshelf', HSC: 'highshelf', HSQ: 'highshelf' };
/** Reads a "ParametricEQ.txt" (AutoEq, Equalizer APO). Returns { filters } or null when there is nothing usable in it. */
export function parseEq(text) {
  const filters = [];
  for (const m of String(text ?? '').slice(0, 262144).matchAll(/^\s*Filter\s*\d*\s*:\s*ON\s+(\w+)\s+Fc\s+([\d.]+)\s*Hz\s+Gain\s+(-?[\d.]+)\s*dB(?:\s+Q\s+([\d.]+))?/gim)) {
    const type = TYPES[m[1].toUpperCase()], f = Number(m[2]), gain = Number(m[3]), q = Number(m[4] ?? 0.71);
    if (type && f >= 10 && f <= 22000 && Math.abs(gain) <= 30 && q > 0.05 && q < 50) filters.push({ type, f, gain, q });
    if (filters.length === 20) break;
  }
  return filters.length ? { filters } : null;
}
/** Models in AutoEq's results list: "- [Name](./source/form/Name) by Source on Rig". */
export function parseIndex(md) {
  const out = [];
  for (const m of String(md ?? '').matchAll(/^\s*-\s+\[(.+?)\]\((.+)\)(?:\s+by\s+(.+?))?(?:\s+on\s+.+)?\s*$/gm)) {
    let dir; try { dir = decodeURIComponent(m[2]).replace(/^\.\//, ''); } catch { continue; }
    if (dir.split('/').length >= 2 && !dir.includes('..')) out.push({ name: m[1], dir, by: m[3] ?? '' });
  }
  return out;
}
