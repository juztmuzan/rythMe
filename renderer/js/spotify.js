// Spotify page: connect an account (sign-in happens in the user's own browser), then browse its
// playlists, saved albums, liked songs and search. Songs play from YouTube Music.
import { el, icon, toast, fill } from './ui.js';
import { registerPage, head, rerender, card, trackList } from './views.js';
import { say } from './i18n.js';

const api = window.api;

function connectGuide(errorText) {
  const status = el('p.muted', { textContent: errorText ?? '' });
  const go = el('button.pill.primary', {}, icon('link', { size: 16 }), say('Hubungkan Spotify'));
  go.addEventListener('click', async () => {
    go.disabled = true;
    status.textContent = say('Browser sedang dibuka. Masuk dengan akunmu, lalu tutup jendela browser itu setelah Spotify terbuka.');
    try { await api.spotify.connect(); toast(say('Spotify terhubung.')); rerender(); }
    catch (e) { status.textContent = e.message; go.disabled = false; }
  });
  return el('section.pcard.surface.sp-connect', {},
    el('h2', { textContent: say('Hubungkan akun Spotify') }),
    el('p.muted', { textContent: say('Playlist, album tersimpan, dan lagu yang kamu sukai di Spotify akan muncul di sini. Lagunya diputar lewat YouTube Music, jadi akun Spotify gratis pun bisa.') }),
    el('div.row-center', {}, go),
    status,
    el('small.muted', { textContent: say('Kamu masuk langsung di Spotify, jadi rythMe tidak melihat kata sandimu. Yang disimpan hanya sesi Spotify-nya, untuk membaca pustaka dan playlist.') }));
}

registerPage('spotify', async () => {
  const st = await api.spotify.status();
  if (!st.connected) return [head('Spotify'), connectGuide(st.error)];

  const disconnect = el('button.pill', { on: { click: async () => { await api.spotify.disconnect(); toast(say('Spotify diputus.')); rerender(); } } }, say('Putuskan'));
  const results = el('div');
  const input = el('input', { type: 'search', placeholder: say('Cari di Spotify'), attrs: { 'aria-label': say('Cari di Spotify') }, autocomplete: 'off' });
  let token = 0;
  input.addEventListener('keydown', async e => {
    if (e.key !== 'Enter') return;
    const q = input.value.trim();
    const my = ++token;
    if (!q) { results.replaceChildren(); return; }
    results.replaceChildren(el('p.empty', { textContent: say('Mencari…') }));
    try {
      const r = await api.spotify.search(q);
      if (my !== token) return;
      fill(results,
        r.tracks.length ? el('h2.section', { textContent: say('Lagu') }) : null,
        r.tracks.length ? trackList(r.tracks, { source: `Spotify: ${q}` }) : null,
        r.albums.length ? el('h2.section', { textContent: say('Album##many') }) : null,
        r.albums.length ? el('div.grid-cards', {}, ...r.albums.map(card)) : null,
        r.playlists.length ? el('h2.section', { textContent: say('Playlist##many') }) : null,
        r.playlists.length ? el('div.grid-cards', {}, ...r.playlists.map(card)) : null,
        !r.tracks.length && !r.albums.length && !r.playlists.length ? el('p.empty', { textContent: say`Tidak ada hasil untuk "${q}".` }) : null);
    } catch (err) { if (my === token) results.replaceChildren(el('p.empty', { textContent: err.message })); }
  });

  const lib = await api.spotify.library();
  const liked = { type: 'spotify-liked', id: 'liked', title: say('Disukai di Spotify'), artist: lib.likedCount === null ? '' : say`${lib.likedCount} lagu`, thumb: 'spotify-tile.svg' };
  return [
    head('Spotify', disconnect),
    el('div.sp-me', {},
      st.image ? el('img', { src: st.image, alt: '' }) : el('span.sp-me-icon', {}, icon('user', { size: 18 })),
      el('span', {}, say('Terhubung sebagai '), el('strong', { textContent: st.name || say('akun Spotify') }))),
    st.error ? el('p.muted', { textContent: st.error }) : null,
    el('div.searchbox', {}, icon('search'), input),
    results,
    el('h2.section', { textContent: say('Pustaka Spotify') }),
    el('div.grid-cards', {}, card(liked), ...lib.playlists.map(card)),
    lib.albums.length ? el('h2.section', { textContent: say('Album tersimpan') }) : null,
    lib.albums.length ? el('div.grid-cards', {}, ...lib.albums.map(card)) : null,
    ...lib.errors.filter(m => m !== st.error).map(m => el('p.muted', { textContent: say`Sebagian pustaka tidak terbaca: ${m}` })),
  ];
});

