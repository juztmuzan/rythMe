// The Pustaka page: search, favourites, a "Lagu kamu" card with the places
// songs come from, then what you saved. On a wide page the first two sit side by side.
import { state, newPlaylist } from './state.js';
import { playList, playable } from './player.js';
import { offline } from './net.js';
import { el, icon, iconBtn, cover, fill, debounce } from './ui.js';
import { registerPage, head, section, go, rerender, openItem, trackList, prompt2, playlistMenu } from './views.js';
import { songsOf } from './groups.js';
import { say, locale } from './i18n.js';

const count = n => say`${n.toLocaleString(locale)} lagu`;

/** Covers of four different albums in one square; a single cover when there aren't four. */
export function mosaic(tracks) {
  const byAlbum = new Map();
  for (const t of tracks) {
    const key = t.album || t.thumb;
    if (t.thumb && !byAlbum.has(key)) byAlbum.set(key, t.thumb);
    if (byAlbum.size === 4) break;
  }
  const list = [...byAlbum.values()];
  return list.length < 4 ? cover(list[0]) : el('div.cover.mosaic', {}, list.map(t => cover(t)));
}

const lines = (title, sub) => el('span.lib-text', {}, el('strong', { textContent: title }), el('small', { textContent: sub }));
const place = (ic, title, sub, run) => el('button.lib-place', { on: { click: run } }, icon(ic, { size: 22 }), lines(title, sub), icon('chevron-right', { size: 18 }));
const account = (tile, title, page) => el('button.lib-account.surface', { on: { click: () => go(page) } }, cover(tile), lines(title, say('Playlist dan lagu')), icon('chevron-right', { size: 18 }));
const savedRow = (item, thumb, sub, more) => el('div.lib-saved', {},
  el('button.lib-open', { on: { click: () => openItem(item) } }, cover(thumb), lines(item.title, sub)), more);

const playlistRow = p => savedRow({ type: 'local-playlist', id: p.id, title: p.title }, p.thumb || p.tracks[0]?.thumb, `Playlist · ${count(playable(p.tracks).length)}`,
  iconBtn('more', say`Pilihan untuk ${p.title}`, e => playlistMenu(e.currentTarget, p, rerender)));
const podcastRow = p => savedRow(p, p.thumb, say('Podcast##many'));

/** Your playlists; without internet those with a song on this PC. */
export const usablePlaylists = () => state.playlists.filter(p => !offline() || playable(p.tracks).length);
const usablePodcasts = () => (offline() ? [] : state.podcasts);

function overview(songs) {
  const saved = [...usablePlaylists().map(playlistRow), ...usablePodcasts().map(podcastRow)], liked = songsOf('liked');
  return [
    el('div.lib-top', {},
      el('button.card.lib-fav', { on: { click: () => go('liked') } },
        el('div.lib-fav-art', {}, mosaic(liked), el('span.lib-heart', {}, icon('heart', { size: 16, fill: true }))),
        el('div.t', { textContent: say('Favorit kamu') }), el('div.s', { textContent: count(liked.length) })),
      el('section.lib-songs.surface', {},
        el('div.lib-all', {},
          el('button.lib-open', { on: { click: () => go('songs') } }, mosaic(songs), lines(say('Lagu kamu'), count(songs.length))),
          songs.length ? el('button.lib-play', { title: say('Putar'), attrs: { 'aria-label': say('Putar semua lagu kamu') }, on: { click: () => playList(songs, 0, say('Lagu kamu')) } }, icon('play', { size: 20 })) : null),
        place('folder', say('Musik di PC'), count(state.localTracks.length), () => go('local')),
        place('clock', say('Riwayat'), count(songsOf('history').length), () => go('history')),
        offline() ? null : place('podcast', say('Podcast##many'), say`${state.podcasts.length} disimpan`, () => go('podcasts')))),
    ...offline() ? [] : [section(say('Dari akunmu')),
    el('div.lib-accounts', {}, account('spotify-tile.svg', 'Spotify', 'spotify'), account('ytmusic-tile.svg', 'YouTube Music', 'ytmusic'))],
    section(say('Yang kamu simpan')),
    saved.length ? el('div.lib-list', {}, saved) : el('p.muted', { textContent: offline() ? say('Belum ada lagu di sini yang tersimpan di PC.') : say('Playlist yang kamu buat atau impor muncul di sini.') }),
  ];
}

function found(songs, q) {
  const has = s => (s || '').toLowerCase().includes(q);
  const lists = [...usablePlaylists().filter(p => has(p.title)).map(playlistRow), ...usablePodcasts().filter(p => has(p.title)).map(podcastRow)];
  const tracks = songs.filter(t => has(t.title) || has(t.artist));
  if (!lists.length && !tracks.length) return [el('p.empty', { textContent: say('Tidak ada hasil di pustakamu.') })];
  return [
    lists.length ? el('h2.section', { textContent: say('Yang kamu simpan') }) : null,
    lists.length ? el('div.lib-list', {}, lists) : null,
    tracks.length ? el('h2.section', { textContent: say('Lagu') }) : null,
    tracks.length ? trackList(tracks.slice(0, 100), { source: say('Pustaka') }) : null,
    tracks.length > 100 ? el('p.muted', { textContent: say`100 dari ${count(tracks.length)}. Ketik lebih lengkap untuk mempersempit.` }) : null,
  ];
}

registerPage('library', () => {
  const songs = songsOf('all');
  const body = el('div');
  const input = el('input', { type: 'search', placeholder: say('Judul, artis, atau playlist'), autocomplete: 'off', attrs: { 'aria-label': say('Cari di pustaka') } });
  const draw = () => { const q = input.value.trim().toLowerCase(); fill(body, q ? found(songs, q) : overview(songs)); };
  input.addEventListener('input', debounce(draw, 120));
  draw();
  return [
    head(say('Pustaka'), el('div.row-center', {},
      el('button.pill', { on: { click: () => import('./imports.js').then(m => m.importSheet()) } }, icon('upload', { size: 16 }), say('Impor')),
      el('button.pill.primary', { on: { click: async () => { const n = await prompt2(say('Nama playlist baru')); if (n) { newPlaylist(n); rerender(); } } } }, icon('plus', { size: 16 }), say('Playlist baru')))),
    el('div.lib', {}, el('div.searchbox', {}, icon('search'), input), body),
  ];
});
