// Rules behind "Pemutaran" that need no screen: queue order, loudness, night hours, clock times.
import { say, colon } from './i18n.js';

// ---- Queue -------------------------------------------------------------------------------------
const artistOf = t => String(t?.artist ?? '').split(/,|&| feat/i)[0].trim().toLowerCase();
const DAYS3 = 3 * 864e5;

/** "Acak pintar": a random order that keeps one artist's songs apart, saves songs heard in the last
 *  three days for later, and prefers neighbours of the same genre.
 *  `last`: song id -> time it was last played. `genre`: song id -> genre name. */
export function smartOrder(list, { before = null, last = new Map(), genre = new Map(), now = Date.now(), random = Math.random } = {}) {
  const left = list.map(t => ({ t, artist: artistOf(t), fresh: Math.max(0, Math.min(1, 1 - (now - (last.get(t.id) ?? 0)) / DAYS3)), genre: genre.get(t.id) }));
  const out = [];
  let prev = before && { artist: artistOf(before), genre: genre.get(before.id) }, prev2 = null;
  while (left.length) {
    const early = 1 - out.length / list.length;
    let best = 0, low = Infinity;
    for (let n = Math.min(40, left.length); n > 0; n--) {
      const i = left.length <= 40 ? n - 1 : Math.floor(random() * left.length), c = left[i];
      const cost = (c.artist && c.artist === prev?.artist ? 1.2 : c.artist && c.artist === prev2?.artist ? 0.5 : 0)
        + c.fresh * early + (c.genre && prev?.genre && c.genre !== prev.genre ? 0.2 : 0) + random() * 0.6;
      if (cost < low) { low = cost; best = i; }
    }
    prev2 = prev; prev = left[best];
    out.push(prev.t);
    left[best] = left.at(-1); left.pop();
  }
  return out;
}

/** "Pindahkan": take songs that are being added out of the part of the queue where they already wait. */
export function withoutWaiting(queue, index, adding) {
  const ids = new Set(adding.map(t => t.id));
  let at = index;
  const rest = queue.filter((t, i) => { const drop = i !== index && ids.has(t.id); if (drop && i < index) at--; return !drop; });
  return { queue: rest, index: at };
}

// ---- Loudness ------------------------------------------------------------------------------------
export const MAX_BOOST = 3; // dB
/** Gain in dB that brings a song of `lufs` to `target`, at most 3 dB up. */
export const levelGain = (lufs, target) => (target == null || lufs == null || !Number.isFinite(lufs) ? 0 : Math.max(target, Math.min(MAX_BOOST, target - lufs)));

// ---- Clock ------------------------------------------------------------------------------------------
export const isoDay = d => d.getDay() || 7; // 1 = Monday ... 7 = Sunday
export const minutesOf = d => d.getHours() * 60 + d.getMinutes();
export const clock = min => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}${colon}${String(min % 60).padStart(2, '0')}`;

/** Is `now` inside a night of the schedule { nights: { 1..7: minutes }, morning: minutes }?
 *  A start before the morning hour (01.00) belongs to the night that began the evening before. */
export function inNight({ nights, morning }, now) {
  const m = minutesOf(now), day = isoDay(now);
  const tonight = nights[day], before = nights[day === 1 ? 7 : day - 1];
  if (tonight != null && tonight > morning && m >= tonight) return true;
  if (before == null) return false;
  return m < morning && (before > morning || (before < morning && m >= before) || before === 1440);
}

/** Next time { hour, minute, days } comes round after `from`. No days: the first time it comes round. */
export function nextAt({ hour, minute, days = [] }, from) {
  for (let i = 0; i <= 7; i++) {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i, hour, minute);
    if (d > from && (!days.length || days.includes(isoDay(d)))) return d;
  }
  return null;
}
/** Seconds the music takes to fade when a sleep timer of `min` minutes ends: a tenth of it, 1 to 5 minutes. */
export const fadeFor = min => Math.max(60, Math.min(300, min * 6));

const NAMES = ['', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'].map(d => say(d));
export const DAY_LETTERS = [[1, 'Sen'], [2, 'Sel'], [3, 'Rab'], [4, 'Kam'], [5, 'Jum'], [6, 'Sab'], [7, 'Min']].map(([n, d]) => [n, say(d)]);
export function daysText(days) {
  const d = [...days].sort();
  if (!d.length) return say('Sekali');
  if (d.length === 7) return say('Tiap hari');
  if (d.join() === '1,2,3,4,5') return say('Hari kerja');
  if (d.join() === '6,7') return say('Akhir pekan');
  return d.length === 1 ? say`Tiap ${NAMES[d[0]]}` : d.map(n => NAMES[n].slice(0, 3)).join(', ');
}
/** "hari ini pukul 07.00", "besok pukul 07.00", "Senin pukul 07.00". */
export function whenText(date, now = new Date()) {
  const days = Math.round((new Date(date).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 864e5);
  return say`${days === 0 ? say('hari ini') : days === 1 ? say('besok') : NAMES[isoDay(date)]} pukul ${clock(minutesOf(date))}`;
}
