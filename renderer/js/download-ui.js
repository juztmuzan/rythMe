// The download buttons: the row in a song's menu and the round button of an album or playlist. Both stay in
// place and show every step: Unduh, how far it is, Coba lagi, Hapus unduhan. The Downloads page is downloads.js.
import { state, on } from './state.js';
import { el, icon, sheet, toast } from './ui.js';
import { moves, GLIDE } from './motion.js';
import { say, point } from './i18n.js';

const api = window.api;
const num = n => (n / 1048576).toFixed(1).replace('.', point);
export const mb = n => `${num(n)} MB`;
const live = id => state.downloadsLive?.items.find(i => i.id === id);
/** 'none' | 'working' | 'failed' | 'done' */
export const downloadState = id => (state.downloads?.has(id) ? 'done' : !live(id) ? 'none' : live(id).status === 'failed' ? 'failed' : 'working');
export const canDownload = t => t.kind !== 'local' && /^[\w-]{11}$/.test(t.id ?? '');
const part = i => (i.total ? Math.min(1, i.bytes / i.total) : 0);
export const howFar = i => (i.status === 'queued' ? say('Menunggu giliran') : i.total ? `${num(i.bytes)} / ${mb(i.total)}` : say('Menyiapkan'));
/** The end of a folder's path, enough to know it by. */
const shortDir = p => p.split(/[\\/]/).filter(Boolean).slice(-2).join('\\');

/** A circle that fills up around a stop mark. */
function ring() {
  const box = el('span.dl-ring');
  box.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><circle class="on" cx="12" cy="12" r="9.5" pathLength="100"/><rect x="8.8" y="8.8" width="6.4" height="6.4" rx="1.6"/></svg>';
  box.set = f => { box.querySelector('.on').style.strokeDasharray = `${f * 100} 100`; };
  box.set(0);
  return box;
}
/** The sign of a state. Coming from 'working', the check mark is drawn. */
function sign(st, before, size) {
  if (st === 'working') return ring();
  const svg = icon({ none: 'download', failed: 'refresh', done: 'check' }[st], { size });
  if (st === 'done' && before === 'working' && moves()) {
    for (const p of svg.querySelectorAll('path')) { p.setAttribute('pathLength', '1'); p.animate([{ strokeDasharray: '0 1' }, { strokeDasharray: '1 1' }], { duration: 420, easing: GLIDE }); }
  }
  return svg;
}
/** Keeps `node` current while it is on the page. */
function follow(node, draw) {
  let seen = false;
  const step = () => {
    seen ||= node.isConnected;
    if (seen && !node.isConnected) off.forEach(f => f()); else draw();
  };
  const off = [on('downloads', step), on('downloading', step)];
  draw();
  return node;
}

/** The download row of a song's menu. The menu stays open, so the whole way can be followed in it. */
export function downloadItem(t) {
  const label = el('span'), desc = el('small'), slot = el('span.dl-slot'), bar = el('i');
  let st;
  const run = () => ({ none: api.downloads.add, failed: api.downloads.add, working: () => api.downloads.cancel([t.id]), done: () => api.downloads.remove([t.id]).then(() => toast(say('Unduhan dihapus. Lagunya tetap ada di Disukai dan playlist.'))) })[st](t);
  const btn = el('button.menu-item.dl-item', { attrs: { role: 'menuitem' }, on: { click: () => Promise.resolve(run()).catch(e => toast(e.message)) } },
    el('span.dl-words', {}, label, desc), slot, el('span.dl-line', { attrs: { 'aria-hidden': 'true' } }, bar));
  return follow(btn, () => {
    const now = downloadState(t.id), i = live(t.id);
    if (now !== st) {
      slot.replaceChildren(sign(now, st, 18));
      btn.dataset.state = now;
      st = now;
    }
    const f = now === 'done' ? 1 : i ? part(i) : 0;
    bar.style.width = `${f * 100}%`;
    slot.firstChild.set?.(f);
    label.textContent = { none: say('Unduh'), working: i?.total ? say`Mengunduh ${Math.floor(f * 100)}%` : say('Mengunduh'), failed: say('Coba lagi'), done: say('Hapus unduhan') }[now];
    desc.textContent = { none: say('Untuk didengar tanpa internet'), working: i && say`${howFar(i)} · klik untuk berhenti`, failed: i?.err, done: say`Tersimpan di ${shortDir(state.downloadsLive.dir)}` }[now];
  });
}

/** The download button of an album or playlist. `tracks` is asked for each time, as a playlist can change. */
export function downloadAll(tracks, title) {
  const btn = el('button.ibtn.dl-all');
  let st;
  const look = () => {
    const ids = [...new Set(tracks().filter(canDownload).map(t => t.id))], items = new Map(state.downloadsLive?.items.map(i => [i.id, i]));
    const have = ids.filter(id => state.downloads?.has(id)), coming = ids.filter(id => items.has(id) && items.get(id).status !== 'failed');
    return { ids, have, coming, st: coming.length ? 'working' : ids.length && have.length === ids.length ? 'done' : 'none',
      f: ids.length ? (have.length + coming.reduce((n, id) => n + part(items.get(id)), 0)) / ids.length : 0 };
  };
  btn.addEventListener('click', () => {
    const { ids, coming } = look();
    if (!ids.length) toast(say('Tidak ada lagu yang bisa diunduh di sini.'));
    else if (st === 'working') api.downloads.cancel(coming);
    else if (st === 'done') confirmRemove(say('Hapus unduhan?'), say`Hapus unduhan "${title}" dari PC ini?`, ids);
    else api.downloads.addMany(tracks().filter(canDownload));
  });
  return follow(btn, () => {
    const now = look();
    if (now.st !== st) { btn.replaceChildren(sign(now.st, st, 20)); btn.dataset.state = st = now.st; }
    btn.firstChild.set?.(now.f);
    btn.title = { none: say('Unduh semua'), working: say`Mengunduh ${now.have.length}/${now.ids.length} · klik untuk berhenti`, done: say('Hapus unduhan') }[st];
    btn.setAttribute('aria-label', btn.title);
  });
}

export function confirmRemove(title, text, ids) {
  const s = sheet(title, el('div.stack', {},
    el('p', { textContent: text }),
    el('div.row-center', {},
      el('button.pill', { textContent: say('Batal'), on: { click: () => s.close() } }),
      el('button.pill.primary', { textContent: say('Hapus'), on: { click: () => { s.close(); api.downloads.remove(ids); } } }))));
}
