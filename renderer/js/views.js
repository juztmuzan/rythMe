// Page navigation, the pieces pages share, and the collection (album / playlist / podcast) and artist pages.
import { state, save, emit, on, whileShown, isLiked, toggleLike, newPlaylist, addToPlaylist, slim } from './state.js';
import { player, playList, playNext, addToQueue, startRadio, toggle, shuffled, unmatched, onDisk, playable } from './player.js';
import { offline, checkNet } from './net.js';
import { listed, newRow, pick, setUp } from './select.js';
import { el, $, icon, iconBtn, blank, fmt, menu, sheet, toast, cover, playIcon, setPlayIcon, large } from './ui.js';
import { jumpToReff, hasReff } from './lyrics.js';
import { leavePage, enterPage, moves } from './motion.js';
import { downloadItem, downloadAll, canDownload } from './download-ui.js'; // not ./downloads.js: that one imports this file
import { say } from './i18n.js';

const api = window.api;
const view = () => $('#view');
const stack = [];
let currentRoute = null;
const pages = {};
const TABS = ['home', 'search', 'library', 'you']; // the sidebar's pages: siblings, with nothing to go back to

export function go(name, params = {}, { replace = false } = {}) {
  const v = view(), tab = TABS.includes(name);
  // The tab you are already on: glide back to its top.
  if (tab && currentRoute?.name === name && v.scrollTop > 0) { v.scrollTo({ top: 0, behavior: moves() ? 'smooth' : 'instant' }); return; }
  if (currentRoute) currentRoute.scroll = v.scrollTop;
  if (tab) stack.length = 0;
  else if (currentRoute && !replace) stack.push(currentRoute);
  if (stack.length > 40) stack.shift();
  currentRoute = { name, params };
  emit('go');
  render(tab ? 'tab' : 'push');
}
export function back() { if (stack.length) { currentRoute = stack.pop(); render('pop'); } }
export const route = () => currentRoute;
export function rerender() { if (currentRoute) render(null); }

// Pages leave out optional parts as null/false; append() would print those as text ("nullnull").
const present = nodes => [nodes].flat().filter(k => k != null && k !== false);

/** Grey shapes in the layout of the page being fetched. */
const skeleton = () => el('div.skeleton', { attrs: { role: 'status', 'aria-label': say('Memuat') } }, el('i.sk-hero'), ...Array.from({ length: 7 }, () => el('div.sk-row', {}, el('i'), el('span', {}, el('i'), el('i')))));

/** dir: how the page moves in ('tab' | 'push' | 'pop'), or null to redraw in place. */
function render(dir) {
  const v = view();
  const top = dir ? (dir === 'pop' ? currentRoute.scroll ?? 0 : 0) : v.scrollTop;
  const { name, params } = currentRoute;
  emit('route', name);
  const out = offline() && NEEDS_NET(currentRoute) ? [head(params.label ?? params.title ?? params.item?.title ?? { spotify: 'Spotify', ytmusic: 'YouTube Music', podcasts: say('Podcast##many') }[name] ?? ''), waitForNet()] : pages[name]?.(params);
  const show = (nodes, how) => {
    if (how) leavePage(v, how);
    v.replaceChildren(...present(nodes));
    if (offline() && SHOWS_LESS.includes(name)) v.querySelector('.page-head, .hero')?.after(offlineNote());
    v.scrollTop = top;
    if (how) enterPage(v, how);
    updateMini();
  };
  if (!(out instanceof Promise)) { show(out ?? [backHead(), skeleton()], dir); return; }
  // A page that is ready almost at once goes straight in; only a slower one shows grey shapes first.
  const my = currentRoute;
  let how = dir;
  const wait = dir && setTimeout(() => { if (currentRoute === my) { show([backHead(), skeleton()], dir); how = 'tab'; } }, 120);
  out.catch(e => { checkNet(); return [head(params.title ?? params.item?.title ?? ''), el('p.empty', { textContent: say('Gagal memuat: ') + e.message })]; })
    .then(n => { clearTimeout(wait); if (currentRoute === my) show(n, how); });
}

// ---- Without internet ------------------------------------------------------------------
// Pages with songs show the ones on this PC (playable in player.js); pages that come from the internet wait for it.
const SHOWS_LESS = ['home', 'search', 'library', 'songs', 'liked', 'history', 'group', 'collection', 'mix', 'picks'];
const NEEDS_NET = r => ['artist', 'recommended', 'mood', 'podcasts', 'spotify', 'ytmusic'].includes(r.name) || (r.name === 'collection' && r.params.item.type !== 'local-playlist');
const offlineNote = () => el('div.net-note.surface', { attrs: { role: 'status' } }, icon('offline', { size: 20 }), el('span', {}, el('strong', { textContent: say('Tidak ada internet') }), el('small', { textContent: say('Yang ditampilkan hanya lagu yang ada di PC ini.') })));
const waitForNet = () => el('div.net-wait', { attrs: { role: 'status' } }, icon('offline', { size: 40 }), el('strong', { textContent: say('Halaman ini perlu internet') }), el('p.muted', { textContent: say('Halaman terbuka sendiri begitu internet kembali.') }),
  el('button.pill.primary', { textContent: say('Lihat lagu di PC'), on: { click: () => go('songs') } }));
on('net', () => { if (currentRoute && (SHOWS_LESS.includes(currentRoute.name) || NEEDS_NET(currentRoute))) rerender(); });

// ---- Small title bar --------------------------------------------------------------------
// Once a page's big title has scrolled away, a small one stays on top with the back button.
const miniTitle = el('strong');
const mini = el('div#miniHead', { inert: true }, iconBtn('back', say('Kembali'), () => back(), { cls: 'round' }), miniTitle);
document.body.append(mini);
view().addEventListener('scroll', updateMini, { passive: true });
function updateMini() {
  const v = view(), h1 = v.querySelector('h1');
  // A page that got shorter while scrolled no longer scrolls, and its faded title would stay faded.
  const title = v.querySelector('.page-title');
  if (title && !v.scrollTop && v.scrollHeight <= v.clientHeight) { title.style.animation = 'none'; title.offsetWidth; title.style.animation = ''; }
  const show = !!h1 && v.scrollTop > 0 && h1.getBoundingClientRect().bottom < v.getBoundingClientRect().top + 30;
  if (show && miniTitle.textContent !== h1.textContent) miniTitle.textContent = h1.textContent;
  mini.classList.toggle('show', show);
  mini.classList.toggle('deep', stack.length > 0);
  mini.inert = !show;
}

const backBtn = () => (stack.length ? iconBtn('back', say('Kembali'), back, { cls: 'round' }) : null);
function head(title, extra, eyebrow) {
  return el('div.page-head', {}, backBtn(), el('div.page-title', {}, eyebrow ? el('div.eyebrow', { textContent: eyebrow }) : null, el('h1', { textContent: title })), extra ?? null);
}
/** A section heading: a small grey line above a bold title, with an optional button at the right. */
export function section(title, eyebrow, extra) {
  return el('div.sec-head', {}, el('div', {}, eyebrow ? el('div.eyebrow', { textContent: eyebrow }) : null, el('h2', { textContent: title })), extra ?? null);
}

/** The way to the whole list, at the end of a section's title. In words: an arrow there would look like the next page. */
export const seeAll = (label, run) => el('button.see-all', { textContent: say('Lihat semua'), attrs: { 'aria-label': label }, on: { click: run } });

// ---- Shared bits --------------------------------------------------------------------
export function openItem(item) {
  if (item.type === 'track') { playList([item], 0); return; }
  if (item.type === 'search-hit') {
    api.yt.match(item.title, item.artist, 0).then(t => (t ? playList([t], 0) : toast(say('Lagu itu tidak ditemukan di YouTube Music.'))));
    return;
  }
  go(item.type === 'artist' ? 'artist' : 'collection', { item });
}

export function trackMenu(anchor, t, ctx = {}) {
  const pl = ctx.playlistId ? state.playlists.find(p => p.id === ctx.playlistId) : null;
  const now = player.current()?.id === t.id, song = run => () => import('./song.js').then(run), inList = anchor.closest('.tracks .trow');
  menu(anchor, [
    now && hasReff() ? { icon: 'wave', label: say('Ke Reff'), run: () => jumpToReff() } : null,
    [
      { icon: 'next', label: say('Putar berikutnya'), run: () => playNext(t) },
      { icon: 'queue', label: say('Tambah ke antrean'), run: () => addToQueue(t) },
      { icon: 'plus', label: say('Tambah ke playlist…'), run: () => addToPlaylistSheet([t]) },
    ],
    { icon: 'heart', label: isLiked(t.id) ? say('Hapus dari Disukai') : say('Suka'), run: () => toggleLike(t) },
    inList ? { icon: 'picks', label: say('Pilih beberapa lagu'), run: () => pick(inList) } : null,
    canDownload(t) ? downloadItem(t) : null,
    '-',
    { icon: 'info', label: say('Lihat info'), run: song(m => m.openInfo(t)) },
    t.thumb ? { icon: 'image', label: say('Lihat sampul'), run: song(m => m.openCover(t)) } : null,
    { icon: 'gauge', label: say('Lihat kualitas audio'), run: () => import('./quality.js').then(m => m.openQuality(t)) },
    { icon: 'volume', label: say('Keluaran'), run: () => import('./quality.js').then(m => m.openOutput()) },
    now ? { icon: 'palette', label: say('Buat poster'), run: () => import('./poster.js').then(m => m.openPoster()) } : null,
    t.kind !== 'local' && !unmatched(t) && !offline() ? { icon: 'radio', label: say('Mulai radio'), run: () => startRadio(t) } : null,
    '-',
    t.album || t.albumId ? { icon: 'disc', label: say('Ke album'), run: song(m => m.openPageOf(t, 'album')) } : null,
    t.artist && t.artist !== say('Tidak diketahui') ? { icon: 'artist', label: say('Ke artis'), run: song(m => m.openPageOf(t, 'artist')) } : null,
    '-',
    t.kind !== 'local' ? { icon: 'link', label: say('Salin tautan'), run: () => {
      navigator.clipboard.writeText(t.kind === 'spotify' ? `https://open.spotify.com/track/${t.id.slice(3)}` : `https://music.youtube.com/watch?v=${t.id}`);
      toast(say('Tautan disalin.'));
    } } : null,
    pl ? { icon: 'minus-circle', label: say('Hapus dari playlist ini'), run: () => { pl.tracks = pl.tracks.filter(x => x.id !== t.id); save('playlists'); emit('playlists'); rerender(); } } : null,
  ], songHead(t));
}

/** The song at the top of its menu. */
const songHead = t => el('div.menu-head', {}, cover(t.thumb), el('div.menu-song', {}, el('strong', { textContent: t.title }),
  ...[t.artist, t.album].filter(Boolean).map(text => el('span', { textContent: text }))));

/** `after`: once they are in a playlist. */
export function addToPlaylistSheet(tracks, after) {
  const list = el('div.list');
  const s = sheet(say('Tambah ke playlist'), el('div.stack', {},
    el('button.pill.primary', { on: { click: () => { const name = prompt2(say('Nama playlist baru')); name.then(n => { if (!n) return; const p = newPlaylist(n, tracks); toast(say`Dibuat: ${p.title}`); s.close(); after?.(); }); } } }, icon('plus', { size: 16 }), say('Playlist baru')),
    list));
  list.append(...state.playlists.map(p => el('button.choice', {
    on: { click: () => { const n = addToPlaylist(p.id, tracks); toast(n ? say`${n} lagu ditambahkan ke ${p.title}.` : say('Sudah ada di playlist itu.')); s.close(); after?.(); } },
  }, cover(p.thumb || p.tracks[0]?.thumb, ''), el('div.choice-main', {}, el('strong', { textContent: p.title }), el('small', { textContent: say`${p.tracks.length} lagu` })))));
  if (!state.playlists.length) list.append(el('p.muted', { textContent: say('Belum ada playlist.') }));
}

/** Small text prompt in a sheet. Resolves to the text, or null. */
export function prompt2(title, value = '') {
  return new Promise(resolve => {
    let done = false;
    const input = el('input.input', { value, attrs: { 'aria-label': title }, on: { keydown: e => { if (e.key === 'Enter') finish(input.value.trim()); } } });
    const finish = v => { if (done) return; done = true; resolve(v || null); s.close(); };
    const s = sheet(title, el('div.stack', {}, input, el('div.row-center', {}, el('button.pill.primary', { textContent: say('Simpan'), on: { click: () => finish(input.value.trim()) } }))),
      { onClose: () => { if (!done) { done = true; resolve(null); } } });
    setTimeout(() => input.focus(), 50);
  });
}

export function trackRow(t, i, list, ctx = {}) {
  const liked = isLiked(t.id);
  const main = el('div.main', { on: { click: () => playList(list, i, ctx.source ?? '') } },
    el('div.tt', {}, t.title, t.kind === 'video' ? el('span.badge', { textContent: 'VIDEO' }) : null, el('span.badge.on-pc', { textContent: 'PC' }), t.kind === 'episode' ? el('span.badge', { textContent: 'EPISODE' }) : null),
    el('div.ta', { textContent: [t.artist, t.album].filter(Boolean).join(' · ') }));
  const row = el('div.trow', { dataset: { id: t.id }, on: { dblclick: () => playList(list, i, ctx.source ?? ''), contextmenu: e => { e.preventDefault(); trackMenu(e.currentTarget, t, ctx); } } },
    el('span.no', {}, el('span', { textContent: String(i + 1) }), el('i.eqb', {}, el('b'), el('b'), el('b'))),
    cover(t.thumb),
    main,
    el('span.td', { textContent: t.duration ? fmt(t.duration) : '' }),
    iconBtn('heart', liked ? say('Hapus dari Disukai') : say('Suka'), () => toggleLike(t), { cls: 'row-like' + (liked ? ' liked' : ''), fill: liked }),
    iconBtn('more', say('Pilihan lain'), e => trackMenu(e.currentTarget, t, ctx)));
  if (player.current()?.id === t.id) row.classList.add('playing');
  row.classList.toggle('offline', onDisk(t)); // shows PC
  newRow(row);
  return row;
}
on('track', t => document.querySelectorAll('.trow').forEach(r => r.classList.toggle('playing', r.dataset.id === t.id)));
// A song can be liked from anywhere (its row, the player, ambient mode, a menu, the keyboard): every row of it follows.
on('liked', (id, liked) => {
  for (const r of document.querySelectorAll('.trow')) {
    if (r.dataset.id !== id) continue;
    const b = r.querySelector('.row-like'), label = liked ? say('Hapus dari Disukai') : say('Suka');
    b.classList.toggle('liked', liked);
    b.title = label; b.setAttribute('aria-label', label);
    b.querySelector('path').setAttribute('fill', liked ? 'currentColor' : 'none');
  }
});

export function trackList(list, ctx = {}) {
  const rows = (from, to) => list.slice(from, to).map((t, i) => trackRow(t, from + i, list, ctx));
  if (list.length <= PART * 3) return listed(el('div.tracks', {}, ...rows(0)), list);
  // A long list is made of parts; one far from the screen is empty and only keeps its height (glass.css).
  // Over a thousand rows at once made the page take a second to open and the whole window stutter.
  return listed(el('div.tracks', {}, ...Array.from({ length: Math.ceil(list.length / PART) }, (_, k) => {
    const from = k * PART, to = Math.min(list.length, from + PART), part = el('div.part');
    part.style.setProperty('--rows', to - from);
    if (!k) part.append(...rows(from, to));
    partRows.set(part, () => rows(from, to));
    nearScreen.observe(part);
    return part;
  })), list);
}
const PART = 40;
const partRows = new WeakMap(); // part -> makes its rows
const nearScreen = new IntersectionObserver(seen => {
  for (const { target: part, isIntersecting } of seen) {
    if (!part.isConnected) nearScreen.unobserve(part);
    else if (isIntersecting) { if (!part.firstChild) part.append(...partRows.get(part)()); }
    else if (!part.contains(document.activeElement)) part.replaceChildren();
  }
}, { root: view(), rootMargin: '1200px 0px' });

export function card(item) {
  const kind = { album: 'Album', playlist: 'Playlist', 'spotify-album': 'Album', 'spotify-playlist': 'Playlist', 'ext-album': 'Album', 'ext-playlist': 'Playlist' }[item.type] ?? '';
  const sub = item.type === 'artist' ? say('Artis') : item.type === 'podcast' ? 'Podcast' : [kind, item.artist].filter(Boolean).join(' · ');
  // Hovering a list offers to play it straight away; keyboard users open it and press Putar there.
  const fab = LISTS[item.type] ? el('span.card-play', { title: say`Putar ${item.title}`, on: { click: e => { e.stopPropagation(); playItem(item); } } }, icon('play', { size: 18 })) : null;
  return el('button.card' + (item.type === 'artist' ? '.round' : ''), { on: { click: () => openItem(item) } },
    el('div.card-art', {}, cover(item.thumb), fab), el('div.t', { textContent: item.title }), el('div.s', { textContent: sub || item.subtitle || '' }));
}
// Where each kind of list gets its songs. Lists from Spotify and extensions play from YouTube Music.
const LISTS = {
  album: id => api.yt.album(id),
  playlist: id => api.yt.playlist(id),
  podcast: id => api.yt.playlist(id),
  'local-playlist': async id => ({ tracks: playable(state.playlists.find(p => p.id === id)?.tracks ?? []) }),
  'spotify-playlist': id => api.spotify.playlist(id),
  'spotify-album': id => api.spotify.album(id),
  'spotify-liked': () => api.spotify.liked().then(tracks => ({ title: say('Disukai di Spotify'), tracks })),
};
export async function playItem(item) {
  try {
    const { tracks } = await LISTS[item.type](item.id);
    if (tracks.length) playList(tracks.map(t => ({ ...t, artist: t.artist || item.title })), 0, item.title);
    else toast(say('Belum ada lagu di sini.'));
  } catch (e) { toast(say('Gagal memutar: ') + e.message); }
}
const row = items => el('div.row-scroll', {}, ...items.map(card));

// ---- Library ---------------------------------------------------------------------------
pages.podcasts = () => [head(say('Podcast##many')), state.podcasts.length ? el('div.grid-cards', {}, ...state.podcasts.map(card)) : blank('podcast', say('Cari podcast di halaman Cari, lalu simpan di sini.'))];

/** A Putar button that turns into Jeda while its own list is playing. */
function playToggle(list, source) {
  const ic = playIcon(false, 16), label = el('span', { textContent: say('Putar') });
  const mine = () => !!player.current() && player.source === source && list.some(t => t.id === player.current().id);
  const btn = el('button.pill.primary', { on: { click: () => (mine() ? toggle() : playList(list, 0, source)) } }, ic, label);
  const draw = () => {
    const p = mine() && player.playing;
    setPlayIcon(ic, p);
    label.textContent = p ? say('Jeda') : say('Putar');
  };
  whileShown(btn, ['playing', 'track'], draw);
  draw();
  return btn;
}
function playButtons(list, source, extra = []) {
  return el('div.play-pair', {}, playToggle(list, source),
    el('button.pill', { on: { click: () => playList(shuffled(list), 0, source) } }, icon('shuffle', { size: 16 }), say('Acak')),
    ...extra);
}

/** The top of an album, playlist or artist: its picture edge to edge, melting into the page. */
function hero({ kind, title, sub, thumb, actions }) {
  return el('section.hero', {}, el('div.hero-art', {}, cover(large(thumb), '', { full: true })), backBtn(),
    el('div.hero-text', {}, el('div.eyebrow', { textContent: kind }), el('h1', { textContent: title }), sub ? el('p.hero-sub', { textContent: sub }) : null, actions));
}

// ---- Collections ---------------------------------------------------------------------
/** Keeps a podcast in the Library, or takes it out again. While it is kept, pointing at the button says what a click does. */
function keepPodcast(podcast) {
  const at = () => state.podcasts.findIndex(p => p.id === podcast.id);
  const now = el('span.keep-now'), then = el('span.keep-then', {}, icon('trash', { size: 17 }), say('Hapus'));
  const put = (i, p) => { if (at() < 0) state.podcasts.splice(i, 0, p); save('podcasts'); draw(); };
  const btn = el('button.pill.keep', { on: { click: () => {
    const i = at();
    if (i < 0) { put(0, podcast); return; }
    const [gone] = state.podcasts.splice(i, 1);
    save('podcasts'); draw();
    toast(say`Dihapus dari podcast tersimpan: ${podcast.title}`, { ms: 6000, action: { label: say('Urungkan'), run: () => put(i, gone) } });
  } } }, now, then);
  function draw() {
    const kept = at() >= 0;
    btn.classList.toggle('kept', kept);
    now.replaceChildren(...(kept ? [icon('check', { size: 17 }), say('Tersimpan')] : [icon('plus', { size: 17 }), say('Simpan podcast')]));
    btn.setAttribute('aria-label', kept ? say('Hapus dari podcast tersimpan') : say('Simpan podcast'));
  }
  draw();
  return btn;
}

pages.collection = async ({ item }) => {
  if (item.type === 'local-playlist') return localPlaylistPage(item.id);
  const data = await (LISTS[item.type] ?? LISTS.playlist)(item.id);
  const title = data.title || item.title;
  const thumb = data.thumb || item.thumb;
  const tracks = data.tracks.map(t => ({ ...t, artist: t.artist || item.title }));
  const extra = [
    iconBtn('plus', say('Simpan sebagai playlist'), () => { newPlaylist(title, tracks, thumb); toast(say`Disimpan ke Pustaka: ${title}`); }),
    downloadAll(() => tracks, title),
    item.type === 'podcast' ? keepPodcast({ type: 'podcast', id: item.id, title, thumb }) : null,
  ];
  const album = ['album', 'spotify-album', 'ext-album'].includes(item.type);
  const list = trackList(tracks, { source: title });
  if (album) list.classList.add('numbered'); // every song has the album's cover, so the rows leave it out
  return [
    hero({
      kind: { album: 'Album', playlist: 'Playlist', podcast: 'Podcast', 'spotify-album': say('Album Spotify'), 'spotify-playlist': say('Playlist Spotify'), 'spotify-liked': 'Spotify', 'ext-album': 'Album', 'ext-playlist': 'Playlist' }[item.type] ?? '',
      title, thumb, actions: playButtons(tracks, title, extra),
      sub: [data.artist || item.artist, data.subtitle?.replace(/^(Album|Playlist) • /, ''), item.type === 'podcast' ? say`${tracks.length} episode` : say`${tracks.length} lagu`].filter(Boolean).join(' · '),
    }),
    list,
  ];
};

/** The ⋯ menu of one of your playlists; afterDelete leaves or redraws the page it was opened on. */
export function playlistMenu(anchor, p, afterDelete) {
  menu(anchor, [
    { icon: 'edit', label: say('Ganti nama'), run: async () => { const n = await prompt2(say('Nama playlist'), p.title); if (n) { p.title = n; save('playlists'); emit('playlists'); rerender(); } } },
    { icon: 'queue', label: say('Tambah semua ke antrean'), run: () => addToQueue(p.tracks) },
    { icon: 'trash', label: say('Hapus playlist'), run: () => { state.playlists = state.playlists.filter(x => x.id !== p.id); save('playlists'); emit('playlists'); afterDelete(); toast(say`Playlist "${p.title}" dihapus.`); } },
  ]);
}
function localPlaylistPage(id) {
  const p = state.playlists.find(x => x.id === id);
  if (!p) return [head('Playlist'), el('p.empty', { textContent: say('Playlist ini sudah dihapus.') })];
  const songs = playable(p.tracks);
  const more = iconBtn('more', say('Pilihan playlist'), e => playlistMenu(e.currentTarget, p, back));
  return [
    hero({
      kind: 'Playlist', title: p.title, thumb: p.thumb || p.tracks[0]?.thumb, actions: playButtons(songs, p.title, [p.tracks.some(canDownload) ? downloadAll(() => p.tracks, p.title) : null, more]),
      sub: say`${songs.length} lagu · ${fmt(songs.reduce((s, t) => s + (t.duration || 0), 0))}`,
    }),
    songs.length ? trackList(songs, { source: p.title, playlistId: p.id }) : blank('music', p.tracks.length ? say('Belum ada lagu di sini yang tersimpan di PC.') : say('Playlist ini masih kosong. Tambahkan lagu lewat menu ⋯ di lagu mana pun.')),
  ];
}
on('playlists', () => {
  const side = $('#sidePlaylists');
  if (side) side.replaceChildren(...state.playlists.map(p => el('button.side-item', { on: { click: () => go('collection', { item: { type: 'local-playlist', id: p.id, title: p.title } }) } }, cover(p.thumb || p.tracks[0]?.thumb), el('span', { textContent: p.title }))));
});

// ---- Artist --------------------------------------------------------------------------
/** The headings YouTube Music gives, in the language of the app; one it does not know stays as it came. */
const ARTIST_PARTS = {
  'Top songs': say('Lagu teratas'), Songs: say('Lagu'), Albums: say('Album##many'), 'Singles & EPs': say('Singel & EP'), Videos: say('Video##many'), 'Live performances': say('Penampilan langsung'),
  'Featured on': say('Muncul di'), 'Fans might also like': say('Penggemar juga suka'), Podcasts: say('Podcast##many'), 'Latest episodes': say('Episode terbaru'),
};
pages.artist = async ({ item }) => {
  const a = await api.yt.artist(item.id);
  const top = a.sections.find(s => s.items[0]?.type === 'track');
  return [
    hero({
      kind: say('Artis'), title: a.title || item.title, thumb: a.thumb || item.thumb, sub: a.description.split('\n')[0],
      actions: top ? el('div.play-pair', {}, playToggle(top.items, a.title),
        el('button.pill', { on: { click: () => startRadio(top.items[0]) } }, icon('radio', { size: 16 }), say('Radio artis'))) : null,
    }),
    ...a.sections.flatMap(s => [section(ARTIST_PARTS[s.title] ?? s.title), s.items[0].type === 'track' ? trackList(s.items, { source: a.title }) : row(s.items)]),
  ];
};

setUp(route, addToPlaylistSheet);
export function registerPage(name, fn) { pages[name] = fn; }
const backHead = () => (stack.length ? el('div.page-head', {}, backBtn()) : null);
export { head, backHead, playButtons, row, hero };
