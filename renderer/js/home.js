// The Beranda page, from top to bottom: streak, the day's picks (picks.js), "Lagu jam segini", "Selera kamu", what you left
// unfinished, your own lists, songs for one tap and new ones (picks.js), then YouTube's recommendations. The personal sections are worked out
// here from this PC's play history.
import { state } from './state.js';
import { playList, shuffled, playable } from './player.js';
import { offline, checkNet } from './net.js';
import { el, icon, cover, fmt, fill, fold, menu, toast } from './ui.js';
import { registerPage, head, section, seeAll, go, row, trackList, trackMenu } from './views.js';
import { songsOf } from './groups.js';
import { mosaic, usablePlaylists } from './library.js';
import { topPicks, songShelves } from './picks.js';
import { streakSlot } from './streak.js';
import { offlineCard } from './downloads.js';
import { slideLens } from './glasstabs.js';
import { GLIDE, moves } from './motion.js';
import { say, locale } from './i18n.js';

const api = window.api;
const songCount = n => say`${n.toLocaleString(locale)} lagu`;

export const MOODS = [[say('Mengisi energi'), say('lagu semangat energik'), '#d9480f', 'flame'], [say('Senang'), say('lagu senang ceria'), '#b7791f', 'sun'], [say('Bersantai'), say('lagu santai akustik'), '#2b8a3e', 'leaf'], [say('Sedih'), say('lagu sedih galau'), '#1971c2', 'rain'],
  [say('Fokus'), say('musik fokus belajar'), '#0b7285', 'target'], [say('Romantis'), say('lagu romantis'), '#c2255c', 'heart'], [say('Perjalanan'), say('lagu perjalanan road trip'), '#5f3dc4', 'car'], [say('Tidur'), say('musik tidur tenang'), '#364fc7', 'moon']];

/** Every song the app can still play, by id; plays only keep a title and artist. */
function songIndex() {
  const m = new Map(playable(state.history).map(t => [t.id, t]));
  for (const t of songsOf('all')) m.set(t.id, t);
  return m;
}

/** Songs played within an hour of the current time of day, most played first. */
function songsAround(hour, index) {
  const n = new Map();
  for (const p of state.plays) {
    const gap = Math.abs(new Date(p.ts).getHours() - hour);
    if (Math.min(gap, 24 - gap) <= 1 && index.has(p.id)) n.set(p.id, (n.get(p.id) ?? 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([id]) => index.get(id));
}

/** The same shuffle all day, a new one tomorrow. */
const dayRank = id => { let h = new Date().toDateString().length; for (const c of new Date().toDateString() + id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

/** Akrab: songs you play often. Baru: songs of yours you haven't played, artists you know first. Campur: both in turn. */
function stations(index) {
  const n = new Map(), artists = new Set();
  for (const p of state.plays) { n.set(p.id, (n.get(p.id) ?? 0) + 1); artists.add(p.artist); }
  const known = [...n].filter(([id]) => index.has(id)).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([id]) => index.get(id));
  const fresh = songsOf('all').filter(t => !n.has(t.id)).map(t => [artists.has(t.artist) ? 0 : 1, dayRank(t.id), t])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 25).map(x => x[2]);
  const blend = [];
  for (let i = 0; i < Math.max(known.length, fresh.length); i++) blend.push(...[known[i], fresh[i]].filter(Boolean));
  return [[say('Akrab'), say('Lagu yang sering kamu putar'), known], [say('Campur'), say('Akrab dan baru, bergantian'), blend.slice(0, 30)], [say('Baru'), say('Lagu yang belum kamu putar'), fresh]];
}

const playBtn = (label, run) => el('button.round-play', { title: label, attrs: { 'aria-label': label }, on: { click: run } }, icon('play', { size: 20 }));

function songRow(t, list, source) {
  return el('button.srow', { on: { click: () => playList(list, list.indexOf(t), source), contextmenu: e => { e.preventDefault(); trackMenu(e.currentTarget, t); } } },
    cover(t.thumb), el('span.lib-text', {}, el('strong', { textContent: t.title }), el('small', { textContent: t.artist })),
    el('span.td', { textContent: t.duration ? fmt(t.duration) : '' }));
}

function nowSection(index) {
  const hour = new Date().getHours(), songs = songsAround(hour, index);
  if (songs.length < 2) return null;
  const names = [...new Set(songs.map(t => t.artist).filter(Boolean))];
  const title = names.length > 2 ? say`${names[0]}, ${names[1]}, dan lainnya` : names.join(say(' dan ')) || songs[0].title;
  const covers = [...new Set(songs.map(t => t.thumb).filter(Boolean))].slice(0, 3);
  return [
    section(say('Lagu jam segini'), say`Sekitar pukul ${String(hour).padStart(2, '0')}.00`),
    el('div.surface.now-card', {}, el('div.fan', {}, ...covers.map(c => cover(c))),
      el('span.lib-text', {}, el('strong', { textContent: title }), el('small', { textContent: songCount(songs.length) })),
      playBtn(say('Putar lagu jam segini'), () => playList(songs, 0, say('Lagu jam segini')))),
  ];
}

let picked = 1; // Campur
function tasteSection(index) {
  const all = stations(index);
  if (!all.some(s => s[2].length)) return null;
  if (!all[picked][2].length) picked = all.findIndex(s => s[2].length);
  const box = el('div.surface.taste-list');
  const draw = () => {
    const [name, line, songs] = all[picked], rows = part => part.map(t => songRow(t, songs, say`Selera kamu · ${name}`));
    const rest = el('div', { hidden: true }), all30 = say`Lihat semua ${songs.length} lagu`, label = el('span', { textContent: all30 });
    const more = el('button.more-row', { attrs: { 'aria-expanded': 'false' }, on: { click: () => {
      const open = rest.hidden || rest.inert;
      if (!rest.firstChild) rest.append(...rows(songs.slice(5, 30)));
      label.textContent = open ? say('Tampilkan lebih sedikit') : all30;
      more.setAttribute('aria-expanded', String(open));
      fold(rest, open);
    } } }, label, icon('chevron-down', { size: 18, cls: 'chev' }));
    fill(box,
      el('div.taste-head', {}, mosaic(songs), el('span.lib-text', {}, el('strong', { textContent: line }), el('small', { textContent: songCount(songs.length) })),
        playBtn(say`Putar ${name}`, () => playList(songs, 0, say`Selera kamu · ${name}`))),
      ...rows(songs.slice(0, 5)), songs.length > 5 ? rest : null, songs.length > 5 ? more : null);
  };
  const tiles = all.map(([name, , songs], i) => el('button.taste' + (i === picked ? '.on' : ''), {
    disabled: !songs.length, attrs: { 'aria-pressed': String(i === picked) },
    on: { click: () => {
      if (picked === i) { playList(songs, 0, say`Selera kamu · ${name}`); return; } // the raised tile carries a play mark
      picked = i; open = false;
      tiles.forEach((b, j) => { b.classList.toggle('on', j === i); b.setAttribute('aria-pressed', String(j === i)); });
      draw();
      if (moves()) box.animate([{ opacity: .2, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 340, easing: GLIDE });
    } },
  }, icon('play', { size: 18 }), el('strong', { textContent: name }), el('small', { textContent: songs.length ? songCount(songs.length) : say('Belum ada') })));
  draw();
  return [section(say('Selera kamu'), say('Dari lagu yang kamu putar')), el('div.taste-tiles', {}, ...tiles), box];
}

function resumeSection(index) {
  const list = Object.entries(state.positions).map(([id, at]) => ({ t: index.get(id), at }))
    .filter(x => x.t?.duration && x.at > 30 && x.at < x.t.duration - 30).slice(-3).reverse();
  if (!list.length) return null;
  return [section(say('Belum selesai'), say('Lanjut dari tempat terakhir')), ...list.map(({ t, at }) => el('div.surface.now-card', {}, cover(t.thumb),
    el('span.lib-text', {}, el('strong', { textContent: t.title }), el('small', { textContent: say`Lanjut dari ${fmt(at)}` }), el('span.streak-today', {}, el('i', { style: `width:${at / t.duration * 100}%` }))),
    playBtn(say`Lanjutkan ${t.title}`, () => playList([t], 0, say('Belum selesai')))))];
}

// ---- YouTube recommendations ------------------------------------------------------------------
let feed = null;
const moodCache = new Map();
export async function moodRows(label, q) {
  if (!moodCache.has(label)) {
    const [lists, songs] = await Promise.all([api.yt.search(q, 'playlist'), api.yt.search(q, 'song')]);
    moodCache.set(label, { lists: lists.slice(0, 12), songs });
  }
  return moodCache.get(label);
}

function feedSection() {
  const body = el('div.feed');
  const tabs = el('div.text-tabs', { attrs: { role: 'tablist', 'aria-label': say('Suasana') } });
  let current = 'Semua', lens = null;
  const show = async () => {
    const mine = current;
    const cached = mine === 'Semua' ? feed : moodCache.get(mine);
    if (!cached) fill(body, el('div.sk-cards', { attrs: { role: 'status', 'aria-label': say('Memuat') } }, ...Array.from({ length: 5 }, () => el('i'))));
    try {
      const nodes = mine === 'Semua'
        ? (feed ??= await api.yt.home()).flatMap(s => [el('h3.feed-title', { textContent: s.title }), row(s.items)])
        : await moodRows(mine, MOODS.find(m => m[0] === mine)[1]).then(m => [row(m.lists), el('h3.feed-title', { textContent: say('Lagu') }), trackList(m.songs.slice(0, 10), { source: mine })]);
      if (mine !== current) return;
      fill(body, ...nodes);
      if (moves()) body.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: GLIDE });
    } catch { checkNet(); if (mine === current) fill(body, el('p.muted', { textContent: say('Rekomendasi tidak bisa dimuat. Periksa koneksi internet.') })); }
  };
  const btns = ['Semua', ...MOODS.map(m => m[0])].map(name => el('button' + (name === current ? '.on' : ''), {
    textContent: say(name), attrs: { role: 'tab', 'aria-selected': String(name === current) },
    on: { click: e => {
      if (name === current) return;
      current = name;
      btns.forEach(b => { const on = b === e.currentTarget; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
      lens?.to(e.currentTarget, true);
      show();
    } },
  }));
  tabs.append(...btns);
  lens = slideLens(tabs, 'x');
  show();
  return [section(say('Rekomendasi YouTube'), say('Dari YouTube Music')), tabs, body];
}

// ---- Pages --------------------------------------------------------------------------------------
function shuffleMenu(anchor) {
  const run = (list, source) => (list.length ? playList(shuffled(list), 0, source) : toast(say('Belum ada lagu untuk diacak di sini.')));
  menu(anchor, [
    { icon: 'library', label: say('Semua lagu kamu'), run: () => run(songsOf('all'), say('Lagu kamu')) },
    { icon: 'heart', label: say('Lagu yang kamu sukai'), run: () => run(songsOf('liked'), say('Favorit kamu')) },
  ]);
}

registerPage('home', () => {
  const index = songIndex(), recent = playable(state.history).slice(0, 12), lists = usablePlaylists();
  const today = new Date().toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  return [
    head(say('Beranda'), el('button.pill', { on: { click: e => shuffleMenu(e.currentTarget) } }, icon('shuffle', { size: 16 }), say('Acak')), today),
    streakSlot(),
    topPicks(),
    nowSection(index), tasteSection(index), resumeSection(index),
    offlineCard(),
    lists.length ? [section(say('Milik kamu'), say('Playlist buatanmu'), seeAll(say('Buka Pustaka'), () => go('library'))),
      row(lists.map(p => ({ type: 'local-playlist', id: p.id, title: p.title, thumb: p.thumb || p.tracks[0]?.thumb, artist: say`${playable(p.tracks).length} lagu` })))] : null,
    recent.length ? [section(say('Terakhir diputar'), say('Riwayat'), seeAll(say('Buka riwayat'), () => go('history'))), row(recent)] : null,
    songShelves(),
    offline() ? null : feedSection(),
  ].flat(2);
});

/** A coloured tile per mood. */
export const moodTiles = () => el('div.tiles.moods', {}, ...MOODS.map(([label, q, color, ic]) => el('button.tile', { style: `--c:${color}`, on: { click: () => go('mood', { label, q }) } }, el('strong', { textContent: label }), icon(ic, { size: 58 }))));
registerPage('mood', async ({ label, q }) => {
  const m = await moodRows(label, q);
  return [head(label), section(say('Playlist##many')), row(m.lists), section(say('Lagu')), trackList(m.songs, { source: label })];
});
