// Picking several songs on a page, to queue, save or download them together. It starts from a song's menu or with
// Ctrl+click; Shift+click takes everything in between. Leaving the page or Escape ends it.
import { on } from './state.js';
import { addToQueue } from './player.js';
import { el, $, icon, iconBtn, toast } from './ui.js';
import { canDownload, downloadState } from './download-ui.js';
import { offline } from './net.js';
import { moves, GLIDE } from './motion.js';
import { say } from './i18n.js';

const api = window.api, view = $('#view');
const lists = new WeakMap(); // .tracks -> its songs; rows far from the screen don't exist
const picked = new Set();
let page = null, last = null, saveTo = null;

const shown = () => [...view.querySelectorAll('.tracks')].flatMap(n => lists.get(n) ?? []);
const unique = list => [...new Map(list.map(t => [t.id, t])).values()];
/** The picked songs, in the order of the page. */
const chosen = () => unique(shown().filter(t => picked.has(t.id)));

const count = el('strong', { attrs: { role: 'status' } });
const act = (ic, label, run) => el('button.pill', { on: { click: () => run(chosen()) } }, icon(ic, { size: 16 }), el('span', { textContent: label }));
const all = el('button.pill', { on: { click: () => { const ids = shown().map(t => t.id), full = ids.every(id => picked.has(id)); ids.forEach(id => (full ? picked.delete(id) : picked.add(id))); draw(); } } });
const queue = act('queue', say('Antrean'), list => { stop(); addToQueue(list); });
const playlist = act('plus', 'Playlist', list => saveTo(list, stop));
const download = act('download', say('Unduh'), list => {
  const now = list.filter(t => canDownload(t) && ['none', 'failed'].includes(downloadState(t.id)));
  stop();
  if (!now.length) { toast(say('Lagu yang dipilih sudah ada di PC.')); return; }
  api.downloads.addMany(now).then(() => toast(say`${now.length} lagu masuk daftar unduhan.`), e => toast(e.message));
});
const bar = el('div#pickBar.glass', { inert: true, attrs: { role: 'toolbar', 'aria-label': say('Lagu yang dipilih') } },
  iconBtn('x', say('Selesai memilih'), () => stop()), count, all, queue, playlist, download);
document.body.append(bar);

const dress = row => {
  const on = !!page && picked.has(row.dataset.id);
  row.classList.toggle('picked', on);
  if (page) { row.tabIndex = 0; row.setAttribute('role', 'checkbox'); row.setAttribute('aria-checked', String(on)); }
  else { row.removeAttribute('tabindex'); row.removeAttribute('role'); row.removeAttribute('aria-checked'); }
};
function draw() {
  const songs = page ? chosen() : [], ids = new Set(songs.map(t => t.id));
  for (const id of picked) if (!ids.has(id)) picked.delete(id); // taken off the page meanwhile
  view.classList.toggle('picking', !!page);
  bar.classList.toggle('show', !!page);
  bar.inert = !page;
  view.querySelectorAll('.trow').forEach(dress);
  if (!page) return;
  count.textContent = say`${songs.length} dipilih`;
  all.textContent = songs.length === unique(shown()).length ? say('Batalkan semua') : say('Pilih semua');
  for (const b of [queue, playlist]) b.disabled = !songs.length;
  download.disabled = !songs.some(canDownload) || offline();
}
function stop() { if (!page) return; page = last = null; picked.clear(); draw(); }

/** Picks a song or puts it back; `through`: with every song between it and the last one, in the same list. */
export function pick(row, through = false) {
  const id = row.dataset.id, box = row.closest('.tracks');
  if (!page) { page = here(); if (moves()) bar.animate([{ transform: 'translateY(24px)' }, { transform: 'none' }], { duration: 320, easing: GLIDE }); }
  const ids = (lists.get(box) ?? []).map(t => t.id), from = through && last?.box === box ? ids.indexOf(last.id) : -1, to = ids.indexOf(id);
  if (from >= 0) ids.slice(Math.min(from, to), Math.max(from, to) + 1).forEach(x => picked.add(x));
  else if (picked.has(id)) picked.delete(id); else picked.add(id);
  last = { box, id };
  draw();
}

/** For views.js, which draws the rows: a list and its songs, a new row, the page it is on, and the sheet that asks for a playlist. */
export const listed = (box, songs) => { lists.set(box, songs); return box; };
export const newRow = row => { if (page) dress(row); };
let here = () => null;
export const setUp = (route, toPlaylist) => { here = route; saveTo = toPlaylist; };

const rowOf = e => e.target.closest('.trow');
view.addEventListener('click', e => {
  const row = rowOf(e);
  if (!row || !(page || e.ctrlKey || e.shiftKey) || (!page && e.target.closest('button'))) return;
  e.preventDefault(); e.stopPropagation();
  pick(row, e.shiftKey);
}, true);
for (const type of ['dblclick', 'contextmenu']) view.addEventListener(type, e => { if (rowOf(e) && (page || e.ctrlKey || e.shiftKey)) { e.preventDefault(); e.stopPropagation(); } }, true);
view.addEventListener('mousedown', e => { if (e.shiftKey && rowOf(e)) e.preventDefault(); }, true); // no text gets selected
document.addEventListener('keydown', e => {
  if (!page || document.querySelector('.overlay, body > .menu:not([inert])')) return;
  if (e.key === 'Escape') { e.stopPropagation(); stop(); }
  else if ((e.code === 'Space' || e.key === 'Enter') && e.target.matches?.('.trow')) { e.preventDefault(); e.stopPropagation(); pick(e.target, e.shiftKey); }
}, true);
on('route', () => { if (page && page !== here()) stop(); else if (page) requestAnimationFrame(draw); });
on('net', () => { if (page) draw(); });
