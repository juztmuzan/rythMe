// Import playlists: Spotify / Apple Music links, CSV or M3U files. (A Spotify account has its own page.)
import { newPlaylist } from './state.js';
import { el, icon, sheet, toast } from './ui.js';
import { go } from './views.js';
import { say } from './i18n.js';

const api = window.api;

export function importSheet() {
  const input = el('input.input', { placeholder: say('https://open.spotify.com/playlist/… atau https://music.apple.com/…') });
  const status = el('p.muted');
  const bar = el('div.progress', { hidden: true }, el('i'));
  const off = api.importer.onProgress(({ done, total }) => {
    bar.hidden = false;
    bar.firstChild.style.width = `${(done / total) * 100}%`;
    status.textContent = say`Mencocokkan lagu di YouTube Music… ${done}/${total}`;
  });
  const finish = res => {
    bar.hidden = true;
    if (!res) { status.textContent = ''; return; }
    const p = newPlaylist(res.title, res.tracks, res.thumb);
    status.textContent = say`"${p.title}" dibuat dengan ${res.tracks.length} lagu.` + (res.missing?.length ? say` ${res.missing.length} lagu tidak ditemukan.` : '');
    toast(say`Playlist "${p.title}" siap di Pustaka.`, { action: { label: say('Buka'), run: () => { s.close(); go('collection', { item: { type: 'local-playlist', id: p.id } }); } } });
  };
  const run = async fn => {
    status.textContent = say('Membaca…');
    try { finish(await fn()); } catch (e) { bar.hidden = true; status.textContent = e.message; }
  };
  const s = sheet(say('Impor playlist'), el('div.stack', {},
    el('div.field', {}, el('span', { textContent: say('Tempel tautan playlist atau album') }), input,
      el('small.muted', { textContent: say('Spotify (playlist publik, album, lagu) atau Apple Music. Lagunya diputar lewat YouTube Music.') })),
    el('div.row-center', {}, el('button.pill.primary', { textContent: say('Impor tautan'), on: { click: () => run(() => api.importer.link(input.value)) } })),
    el('hr', { style: 'border:0;height:1px;background:var(--rim-soft);width:100%' }),
    el('div.row-center', {},
      el('button.pill', { on: { click: () => run(() => api.importer.file()) } }, icon('upload', { size: 16 }), say('Berkas CSV atau M3U')),
      el('button.pill', { on: { click: () => { s.close(); go('spotify'); } } }, icon('link', { size: 16 }), say('Akun Spotify'))),
    bar, status), { onClose: off });
  setTimeout(() => input.focus(), 50);
}
