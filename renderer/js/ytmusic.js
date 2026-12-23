// YouTube Music page: connect a Google account, then browse your own playlists and liked songs, and
// search. Google refuses sign-in inside an app window, so it happens in the real Chrome or Edge.
import { el, icon, toast, fill } from './ui.js';
import { registerPage, head, rerender, card, trackList } from './views.js';
import { say } from './i18n.js';

const api = window.api;

function connectGuide(note) {
  const status = el('p.muted', { textContent: note ?? '', attrs: { role: 'status' } });
  const go = el('button.pill.primary', {}, icon('link', { size: 16 }), say('Hubungkan YouTube Music'));
  go.addEventListener('click', async () => {
    go.disabled = true;
    status.textContent = say('Browser sedang dibuka. Masuk dengan akunmu, lalu tutup jendela browser itu setelah YouTube Music terbuka.');
    try { await api.account.connect(); toast(say('YouTube Music terhubung.')); rerender(); }
    catch (e) { status.textContent = e.message; go.disabled = false; }
  });
  return el('section.pcard.surface.sp-connect', {},
    el('h2', { textContent: say('Hubungkan YouTube Music') }),
    el('p.muted', { textContent: say('Masuk lewat jendela Chrome atau Edge, lalu tutup jendelanya. Playlist dan lagu yang kamu sukai akan muncul di sini.') }),
    el('div.row-center', {}, go),
    status,
    el('small.muted', { textContent: say('Kamu masuk langsung di Google, jadi rythMe tidak melihat kata sandimu. Yang disimpan hanya sesi YouTube-nya, terenkripsi di PC ini.') }));
}

registerPage('ytmusic', async () => {
  if (!(await api.account.status())) return [head('YouTube Music'), connectGuide()];

  const disconnect = el('button.pill', { on: { click: async () => { await api.account.logout(); toast(say('YouTube Music diputus.')); rerender(); } } }, say('Putuskan'));
  const results = el('div');
  const input = el('input', { type: 'search', placeholder: say('Cari di YouTube Music'), attrs: { 'aria-label': say('Cari di YouTube Music') }, autocomplete: 'off' });
  let token = 0;
  input.addEventListener('keydown', async e => {
    if (e.key !== 'Enter') return;
    const q = input.value.trim();
    const my = ++token;
    if (!q) { results.replaceChildren(); return; }
    results.replaceChildren(el('p.empty', { textContent: say('Mencari…') }));
    try {
      const [songs, albums, lists] = await Promise.all([api.yt.search(q, 'song'), api.yt.search(q, 'album'), api.yt.search(q, 'playlist')]);
      if (my !== token) return;
      fill(results,
        songs.length ? el('h2.section', { textContent: say('Lagu') }) : null,
        songs.length ? trackList(songs, { source: `YouTube Music: ${q}` }) : null,
        albums.length ? el('h2.section', { textContent: say('Album##many') }) : null,
        albums.length ? el('div.grid-cards', {}, ...albums.map(card)) : null,
        lists.length ? el('h2.section', { textContent: say('Playlist##many') }) : null,
        lists.length ? el('div.grid-cards', {}, ...lists.map(card)) : null,
        !songs.length && !albums.length && !lists.length ? el('p.empty', { textContent: say`Tidak ada hasil untuk "${q}".` }) : null);
    } catch (err) { if (my === token) results.replaceChildren(el('p.empty', { textContent: err.message })); }
  });

  let lib;
  try { lib = await api.account.library(); }
  catch (e) {
    return [head('YouTube Music', disconnect),
      el('div.searchbox', {}, icon('search'), input), results,
      el('p.muted', { textContent: say`Pustaka tidak terbaca: ${e.message}` })];
  }
  if (lib.expired) return [head('YouTube Music', disconnect), connectGuide(say('Sesi YouTube Music sudah berakhir. Hubungkan lagi.'))];
  // The liked songs live in the special "LM" playlist; open it to play them all.
  const liked = { type: 'playlist', id: 'LM', title: say('Disukai di YouTube Music'), artist: say`${lib.liked.length} lagu`, thumb: lib.liked[0]?.thumb || 'ytmusic-tile.svg' };
  return [
    head('YouTube Music', disconnect),
    el('div.searchbox', {}, icon('search'), input),
    results,
    el('h2.section', { textContent: say('Pustakamu') }),
    el('div.grid-cards', {}, card(liked), ...lib.playlists.map(card)),
  ];
});
