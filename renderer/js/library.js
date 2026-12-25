// The Pustaka page: search, your favourites and all your songs as two picture cards, the places songs
// come from, your accounts, then what you saved.
import { state, newPlaylist } from './state.js';
import { playList, playable } from './player.js';
import { offline } from './net.js';
import { el, icon, iconBtn, cover, fill, debounce, proxied } from './ui.js';
import { registerPage, head, section, go, rerender, card, trackList, prompt2, playlistMenu } from './views.js';
import { songsOf } from './groups.js';
import { say, locale } from './i18n.js';

const count = n => say`${n.toLocaleString(locale)} lagu`;

/** Covers of up to `most` different albums. */
function albumCovers(tracks, most) {
  const byAlbum = new Map();
  for (const t of tracks) {
    const key = t.album || t.thumb;
    if (t.thumb && !byAlbum.has(key)) byAlbum.set(key, t.thumb);
    if (byAlbum.size === most) break;
  }
  return [...byAlbum.values()];
}

/** Covers of four different albums in one square; a single cover when there aren't four. */
export function mosaic(tracks) {
  const list = albumCovers(tracks, 4);
  return list.length < 4 ? cover(list[0]) : el('div.cover.mosaic', {}, list.map(t => cover(t)));
}

/** Three covers held like cards, or `name` as an icon when there is nothing to show. */
export function fan(tracks, name) {
  const list = albumCovers(tracks, 3);
  return el('span.cover-fan', {}, ...list.length ? list.map(t => cover(t)) : [icon(name, { size: 74, fill: name === 'heart' })]);
}

/** Many covers as a slanted wall. */
function wall(tracks) {
  const list = albumCovers(tracks, 12);
  return list.length < 6 ? fan(tracks, 'music') : el('span.lib-wall', {}, ...Array.from({ length: 12 }, (_, i) => cover(list[i % list.length])));
}

const lines = (title, sub) => el('span.lib-text', {}, el('strong', { textContent: title }), el('small', { textContent: sub }));

/** A picture card for a big list, in the colours of its covers. */
function bigCard(title, songs, art, page) {
  const pic = songs.find(t => t.thumb)?.thumb;
  return el('div.lib-big', { style: pic ? `--pic:url("${proxied(pic)}")` : '' },
    el('button.lib-into', { on: { click: () => go(page) } }, art, lines(title, count(songs.length))),
    songs.length ? el('button.lib-play', { title: say('Putar'), attrs: { 'aria-label': say`Putar ${title}` }, on: { click: () => playList(songs, 0, title) } }, icon('play', { size: 20 })) : null);
}
const place = (ic, title, sub, run) => el('button.lib-place.surface', { on: { click: run } }, el('span.lib-ic', {}, icon(ic, { size: 20 })), lines(title, sub));
const account = (logo, title, page) => el('button.lib-account.surface', { on: { click: () => go(page) } }, el('img', { src: logo, alt: '' }), lines(title, say('Playlist dan lagu')), icon('chevron-right', { size: 18 }));

function playlistCard(p) {
  const songs = playable(p.tracks), item = card({ type: 'local-playlist', id: p.id, title: p.title, thumb: p.thumb, artist: count(songs.length) });
  if (!p.thumb) item.querySelector('.cover').replaceWith(mosaic(p.tracks));
  return el('div.lib-item', {}, item, iconBtn('more', say`Pilihan untuk ${p.title}`, e => playlistMenu(e.currentTarget, p, rerender)));
}

/** Your playlists; without internet those with a song on this PC. */
export const usablePlaylists = () => state.playlists.filter(p => !offline() || playable(p.tracks).length);
const usablePodcasts = () => (offline() ? [] : state.podcasts);

function overview(songs) {
  const saved = [...usablePlaylists().map(playlistCard), ...usablePodcasts().map(card)], liked = songsOf('liked');
  return [
    el('div.lib-bigs', {}, bigCard(say('Favorit kamu'), liked, fan(liked, 'heart'), 'liked'), bigCard(say('Lagu kamu'), songs, wall(songs), 'songs')),
    el('div.lib-places', {},
      place('folder', say('Musik di PC'), count(state.localTracks.length), () => go('local')),
      place('clock', say('Riwayat'), count(songsOf('history').length), () => go('history')),
      offline() ? null : place('podcast', say('Podcast##many'), say`${state.podcasts.length} disimpan`, () => go('podcasts'))),
    ...offline() ? [] : [section(say('Dari akunmu')),
      el('div.lib-accounts', {}, account('spotify-logo.svg', 'Spotify', 'spotify'), account('ytmusic-logo.svg', 'YouTube Music', 'ytmusic'))],
    section(say('Yang kamu simpan')),
    saved.length ? el('div.grid-cards.lib-saved', {}, saved) : el('p.muted', { textContent: offline() ? say('Belum ada lagu di sini yang tersimpan di PC.') : say('Playlist yang kamu buat atau impor muncul di sini.') }),
  ];
}

function found(songs, q) {
  const has = s => (s || '').toLowerCase().includes(q);
  const lists = [...usablePlaylists().filter(p => has(p.title)).map(playlistCard), ...usablePodcasts().filter(p => has(p.title)).map(card)];
  const tracks = songs.filter(t => has(t.title) || has(t.artist));
  if (!lists.length && !tracks.length) return [el('p.empty', { textContent: say('Tidak ada hasil di pustakamu.') })];
  return [
    lists.length ? el('h2.section', { textContent: say('Yang kamu simpan') }) : null,
    lists.length ? el('div.grid-cards.lib-saved', {}, lists) : null,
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
