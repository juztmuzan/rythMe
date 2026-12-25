// One row of lyrics over the video while it fills the screen: words only, one line of the song at a time.
import { state, setSetting } from './state.js';
import { el, $, menu } from './ui.js';
import { moves, GLIDE } from './motion.js';
import { lyr, heardTime, sungEnd, sweep, wearLyricFont } from './lyrics.js';
import { timed, rowAt } from './verse.mjs';
import { say } from './i18n.js';

const LEAD = 0.08; // a line is there just before it is heard
let of = null, lines = [], row = null, words = [], shown = '';

export const videoLineOn = () => state.settings.videoLyric !== 'off' && document.body.classList.contains('video-full');

const plain = s => String(s).toLowerCase().replace(/\s+/g, ' ').trim();
/** The line as it can be read: in Latin letters when those are chosen, for there is no second row to put them in. */
const latinOf = i => { const r = state.settings.lyricRomaji && lyr.romanized?.[i]; return r && plain(r) !== plain(lines[i].text) ? r : ''; };

function leave(step) {
  const old = row;
  row = null; words = [];
  if (!old) return;
  if (step && moves()) old.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-10px)' }], { duration: 120, easing: 'ease-in', fill: 'forwards' }).finished.then(() => old.remove(), () => old.remove());
  else old.remove();
}

/** Always one row: a line too long for the screen gets smaller letters, never a second row. */
function fit() {
  if (!row) return;
  row.style.fontSize = '';
  const wide = row.offsetWidth, room = innerWidth * .86;
  if (wide > room) row.style.fontSize = `${(parseFloat(getComputedStyle(row).fontSize) * room / wide).toFixed(2)}px`;
}
addEventListener('resize', fit);
document.fonts.addEventListener('loadingdone', fit);

function show(i) {
  leave(true);
  if (i < 0) return;
  const latin = latinOf(i), sung = timed(lines[i]), all = sung.map((w, k) => w.text + (w.space && k < sung.length - 1 ? ' ' : ''));
  // Latin letters have no times of their own: they fill up with the share of the line that is sung.
  const total = all.join('').length;
  let before = 0;
  const parts = sung.map((w, k) => { const p = { ...w, from: before / total, part: all[k].length / total }; before += all[k].length; return p; });
  const spans = (latin ? [latin] : all).map(text => el('span', { textContent: text }));
  words = latin ? [{ s: spans[0], parts }] : spans.map((s, k) => ({ s, parts: [{ ...sung[k], from: 0, part: 1 }] }));
  row = el('p', { dataset: { text: latin || all.join('') } }, ...spans);
  row.classList.toggle('by-word', state.settings.videoLyric === 'word');
  wearLyricFont(row);
  $('#videoLine').append(row);
  fit();
  if (moves()) row.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: 80, easing: GLIDE, fill: 'backwards' });
}

/** Called with every look at the lyrics (nowplaying.js). */
export function syncVideoLine() {
  if (!videoLineOn()) { if (shown) { shown = ''; leave(false); } return; }
  const synced = lyr.data.synced, s = state.settings;
  if (of !== synced) { of = synced; lines = synced.map((l, i) => ({ ...l, end: Math.max(l.time + .3, l.end ?? sungEnd(synced, i)) })); shown = ''; }
  const t = heardTime(), i = rowAt(lines, t + LEAD), now = i < 0 ? 'none' : [i, s.videoLyric, latinOf(i), s.lyricFont, s.lyricWeight].join('|');
  if (now !== shown) { shown = now; show(i); }
  if (row && s.videoLyric === 'word') for (const { s: span, parts } of words) sweep(span, parts.reduce((sum, w) => sum + w.part * Math.min(1, Math.max(0, (t - w.time) / Math.max(.12, w.end - w.time))), 0));
}

/** What the lyrics button offers while the video fills the screen. */
export function videoLineMenu(button, openPanel) {
  const pick = [['word', say('Per kata')], ['line', say('Per baris')], ['off', say('Mati')]];
  menu(button, [
    ...pick.map(([k, label]) => ({ label, icon: state.settings.videoLyric === k ? 'check' : '', run: () => setSetting('videoLyric', k) })), '-',
    { label: say('Buka panel lirik'), icon: 'lyrics', run: openPanel },
  ], el('div.menu-cap', {}, el('strong', { textContent: say('Lirik di layar penuh') }), el('small', { textContent: lyr.data.synced.length ? say('Satu baris di bawah video') : say('Lagu ini belum punya lirik yang tersinkron') })));
}
