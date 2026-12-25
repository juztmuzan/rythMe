// Offline downloads in the page: the "Unduh" card on Home, the Downloads page and the folder setting. The queue
// itself runs in the main process (lib/downloads.mjs); the buttons in menus and on albums are in download-ui.js.
import { state, emit, on, save } from './state.js';
import { el, icon, iconBtn, blank, cover, toast } from './ui.js';
import { registerPage, head, section, go, trackList, rerender, route } from './views.js';
import { confirmRemove, howFar } from './download-ui.js';
import { rescanLocal, hasFolder } from './groups.js';
import { replaceFolder, respell } from './folders.js';
import { joinTwins } from './twins.js';
import { group, rowEl } from './rows.js';
import { say } from './i18n.js';

const api = window.api;
const wide = i => `${i.total ? Math.min(100, i.bytes / i.total * 100) : 0}%`;
const about = i => [i.artist, i.status === 'failed' ? i.err : howFar(i)].filter(Boolean).join(' · ');

function progressRow(i) {
  const failed = i.status === 'failed';
  return el('div.dl-row.surface', { dataset: { dl: i.id } },
    cover(i.thumb),
    el('div.lib-text', {},
      el('strong', { textContent: i.title }),
      el('small', { textContent: about(i) }),
      el('span.dl-bar' + (failed ? '.failed' : ''), {}, el('i', { style: `width:${wide(i)}` }))),
    failed ? iconBtn('refresh', say('Coba lagi'), () => api.downloads.add({ ...i, kind: 'song' }), { cls: 'round' }) : null,
    iconBtn('x', say('Batalkan unduhan'), () => api.downloads.cancel([i.id]), { cls: 'round' }));
}

registerPage('downloads', () => {
  const { items, done, dir } = state.downloadsLive;
  const songs = done.map(d => ({ type: 'track', kind: 'song', id: d.id, title: d.title, artist: d.artist, artistId: d.artistId, album: d.album, albumId: d.albumId, thumb: d.thumb, duration: d.duration }));
  return [
    head(say('Unduhan'),
      songs.length ? iconBtn('trash', say('Hapus semua unduhan'), () => confirmRemove(say('Hapus semua unduhan?'), say('Semua lagu offline akan dihapus dari PC ini. Kamu bisa mengunduhnya lagi nanti.'), songs.map(t => t.id)), { cls: 'round' }) : null,
      say('Untuk didengar tanpa internet')),
    ...group(null, rowEl('folder', say('Tersimpan di'), dir, folderButtons())),
    items.length ? [section(say('Sedang diunduh'), say`${items.length} lagu`), el('div.dl-list', {}, ...items.map(progressRow))] : null,
    songs.length ? [section(say('Tersimpan untuk offline'), say`${songs.length} lagu`), trackList(songs, { source: say('Unduhan') })] : null,
    !items.length && !songs.length ? blank('download', say('Belum ada unduhan. Buka menu "⋯" di lagu mana pun, lalu pilih Unduh.')) : null,
  ].flat();
});

// ---- The folder ----------------------------------------------------------------------
async function changeDir(ask) {
  try {
    const r = await ask();
    if (!r) return; // closed without picking
    toast(r.left ? say`Folder diganti. ${r.left} unduhan tidak bisa dipindah dan tetap di folder lama.` : r.moved ? say`Folder diganti. ${r.moved} unduhan ikut dipindah.` : say('Folder unduhan diganti.'));
    rerender();
  } catch (e) { toast(e.message); }
}
const folderButtons = () => el('div.conn-ctl', {},
  el('button.pill', { textContent: say('Buka'), on: { click: () => api.downloads.openDir().catch(e => toast(e.message)) } }),
  el('button.pill', { textContent: say('Ganti…'), on: { click: () => changeDir(api.downloads.pickDir) } }));
/** Pengaturan > Data > Unduhan. */
export const downloadSettings = () => group(say('Unduhan'),
  rowEl('folder', say('Folder unduhan'), state.downloadsLive.dir, folderButtons()),
  state.downloadsLive.ownDir ? rowEl('repeat', say('Folder awal'), say('Simpan unduhan di Musik\\RythMe lagi. Lagu unduhan ikut dipindah.'), el('button.pill', { textContent: say('Kembalikan'), on: { click: () => changeDir(api.downloads.resetDir) } })) : null);

/** The "Unduh" card for Home. */
export function offlineCard() {
  const count = state.downloads.size;
  return el('button.surface.offline-card', { attrs: { 'aria-label': say('Buka Unduhan') }, on: { click: () => go('downloads') } },
    el('div.offline-badge', {}, icon('download', { size: 30 })),
    el('div.lib-text', {}, el('strong', { textContent: say('Unduh') }), el('small', { textContent: count ? say`${count} lagu siap didengar tanpa internet` : say('Untuk didengar tanpa internet') })),
    icon('chevron-right', { size: 22, cls: 'offline-arrow' }));
}

// ---- Staying current -------------------------------------------------------------------
function apply(snap) {
  if (snap.tick) { // several times a second while a song comes in
    const i = state.downloadsLive.items.find(x => x.id === snap.tick.id);
    if (i) { Object.assign(i, snap.tick); emit('downloading', i); }
    return;
  }
  const prev = state.downloadsLive;
  state.downloadsLive = snap;
  state.downloads = new Map(snap.done.map(d => [d.id, d]));
  if (joinTwins(state, snap.done).map(key => save(key)).length) emit('playlists');
  emit('downloads');
  keepInLibrary(snap, prev);
}
const former = new Set(); // earlier download folders, until their songs have moved
/** The download folder is a music folder too, and a new one takes the place of the old one. `prev` is missing for the
 *  first snapshot after opening. */
function keepInLibrary(snap, prev) {
  const moved = !!prev?.dir && prev.dir !== snap.dir;
  if (moved) former.add(prev.dir);
  former.delete(snap.dir);
  const spelled = respell(state.localFolders, snap.dir);
  if (spelled.some((f, i) => f !== state.localFolders[i])) { state.localFolders = spelled; save('localFolders'); }
  const listed = () => hasFolder(snap.dir);
  const added = snap.dir && snap.dir !== prev?.dir && !listed();
  if (added) { state.localFolders = [...state.localFolders, snap.dir]; save('localFolders'); }
  const paths = s => s.done.map(d => d.path).join('\n');
  if (added || moved || (prev && listed() && paths(prev) !== paths(snap))) rescanLocal(undefined, { quiet: true }).then(leaveFormer);
}
/** A folder that downloads have left goes out of the list, unless it holds other songs or its drive is not there now. */
function leaveFormer() {
  const { dir, unplugged = [] } = state.downloadsLive, before = state.localFolders;
  for (const old of former) {
    if (unplugged.includes(old)) continue;
    state.localFolders = replaceFolder(state.localFolders, state.localTracks, old, dir);
    if (!state.localFolders.includes(old)) former.delete(old);
  }
  if (state.localFolders.join('|') !== before.join('|')) { save('localFolders'); rerender(); }
}
/** Boot: load the current snapshot, keep it current with live events. */
export async function startDownloads() {
  apply(await api.downloads.list().catch(() => ({ items: [], done: [], dir: '' })));
  api.downloads.onSnapshot(apply);
}
on('downloading', i => {
  const row = document.querySelector(`[data-dl="${i.id}"]`);
  if (!row) return;
  row.querySelector('small').textContent = about(i);
  row.querySelector('.dl-bar i').style.width = wide(i);
});
on('downloads', () => {
  // A song says PC as long as its file is here.
  for (const r of document.querySelectorAll('.trow')) r.classList.toggle('offline', r.dataset.id.startsWith('local:') || state.downloads.has(r.dataset.id));
  document.querySelector('.offline-card')?.replaceWith(offlineCard());
  if (route()?.name === 'downloads') rerender();
});
