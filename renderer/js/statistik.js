// Statistik: a dedicated listening-stats page.
// Grain tabs (Hari/Pekan/Bulan/Tahun) + period stepper, a main chart card (bars + average line + trend
// + "paling ramai" + 3 stats), "Paling sering" for the period, and a fixed 28-day "Pola dengar" section.
// Album is omitted on purpose: the play log stores no album, so there is nothing honest to rank.
// Controls (tabs, toggle) are kept alive and only the data below them is refilled, so the liquid-glass
// lens slides instead of being rebuilt on every tap.
import { state, streak } from './state.js';
import { playList, playTrack } from './player.js';
import { el, icon, iconBtn, cover, segmented } from './ui.js';
import { go, head, registerPage } from './views.js';
import { say, point, colon } from './i18n.js';

const DAY = 864e5;
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'].map(m => say(m));
const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'].map(m => say(m));
const WDAY = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'].map(d => say(d));
const GRAINS = [['hari', say('Hari')], ['pekan', say('Pekan')], ['bulan', say('Bulan')], ['tahun', say('Tahun')]];
const SORTS = [['hari', say('Hari didengar')], ['putar', say('Sering diputar')], ['waktu', say('Waktu##lama')]];
const SONG_SORT = { hari: (a, b) => b.days.size - a.days.size || b.count - a.count, putar: (a, b) => b.count - a.count, waktu: (a, b) => b.sec - a.sec };

let grain = 'pekan', offset = 0, palingTab = 'lagu', palingSort = 'hari';
const expanded = new Set();

const hours = sec => { const m = Math.round(sec / 60); if (m < 60) return say`${m} mnt`; const h = sec / 3600; return say`${h < 10 ? h.toFixed(1).replace('.', point) : Math.round(h)} j`; };
const dayKey = ts => { const d = new Date(ts); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const dateShort = ts => { const d = new Date(ts); return `${d.getDate()} ${MON3[d.getMonth()]}`; };
const resolveTrack = o => state.localTracks.find(l => l.id === o.id) ?? { id: o.id, title: o.title, artist: o.artist, thumb: o.thumb };
const firstHeardMap = () => { const m = new Map(); for (const p of state.plays) if (!m.has(p.id)) m.set(p.id, p.ts); return m; };

/** Window + chart binning for the current grain/offset. */
function period() {
  const now = new Date();
  if (grain === 'hari') {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset), from = +d;
    return { from, to: from + DAY, prevFrom: from - DAY, spanDays: 1, unitSpan: say('per jam'), grainWord: say('hari##satuan'),
      label: `${d.getDate()} ${MON3[d.getMonth()]}`, binCount: 24, binOf: ts => new Date(ts).getHours(),
      binLabels: ['00', '', '', '', '', '', '06', '', '', '', '', '', '12', '', '', '', '', '', '18', '', '', '', '', '23'],
      binFull: h => `${String(h).padStart(2, '0')}${colon}00`, canNext: offset > 0 };
  }
  if (grain === 'pekan') {
    const base = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset * 7);
    const mon = new Date(base.getFullYear(), base.getMonth(), base.getDate() - ((base.getDay() + 6) % 7));
    const from = +mon, end = new Date(from + 6 * DAY);
    return { from, to: from + 7 * DAY, prevFrom: from - 7 * DAY, spanDays: 7, unitSpan: say('sehari'), grainWord: say('pekan##satuan'),
      label: `${mon.getDate()} ${MON3[mon.getMonth()]}–${end.getDate()} ${MON3[end.getMonth()]}`, binCount: 7,
      binOf: ts => Math.floor((ts - from) / DAY), binLabels: [...say('SSRKJSM')], binFull: i => WDAY[i], canNext: offset > 0 };
  }
  if (grain === 'bulan') {
    const m = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const to = +new Date(m.getFullYear(), m.getMonth() + 1, 1), days = Math.round((to - +m) / DAY);
    return { from: +m, to, prevFrom: +new Date(m.getFullYear(), m.getMonth() - 1, 1), spanDays: days, unitSpan: say('sehari'), grainWord: say('bulan##satuan'),
      label: `${MONTHS[m.getMonth()]} ${m.getFullYear()}`, binCount: days, binOf: ts => Math.floor((ts - +m) / DAY),
      binLabels: Array.from({ length: days }, (_, i) => (i === 0 || (i + 1) % 7 === 0) ? String(i + 1) : ''),
      binFull: i => `${i + 1} ${MON3[m.getMonth()]}`, canNext: offset > 0 };
  }
  const y = now.getFullYear() - offset, from = +new Date(y, 0, 1);
  return { from, to: +new Date(y + 1, 0, 1), prevFrom: +new Date(y - 1, 0, 1), spanDays: 365, unitSpan: say('per bulan'), grainWord: say('tahun##satuan'),
    label: String(y), binCount: 12, binOf: ts => new Date(ts).getMonth(),
    binLabels: ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'], binFull: i => `${MONTHS[i]} ${y}`, canNext: offset > 0 };
}

function compute(from, to, p) {
  const plays = state.plays.filter(x => x.ts >= from && x.ts < to);
  const bins = new Array(p ? p.binCount : 0).fill(0);
  const songs = new Map(), artists = new Map(), days = new Set();
  let total = 0;
  for (const x of plays) {
    total += x.sec; days.add(dayKey(x.ts));
    if (p) bins[Math.max(0, Math.min(p.binCount - 1, p.binOf(x.ts)))] += x.sec;
    const s = songs.get(x.id) ?? { id: x.id, title: x.title, artist: x.artist, thumb: x.thumb, count: 0, sec: 0, days: new Set() };
    s.count++; s.sec += x.sec; s.days.add(dayKey(x.ts)); s.thumb ||= x.thumb; songs.set(x.id, s);
    const a = artists.get(x.artist) ?? { name: x.artist, sec: 0, count: 0, days: new Set(), thumb: '' };
    a.sec += x.sec; a.count++; a.days.add(dayKey(x.ts)); if (x.thumb) a.thumb ||= x.thumb; artists.set(x.artist, a);
  }
  return { plays, bins, total, songs, artists, activeDays: days.size };
}

function niceMax(sec) {
  if (sec <= 0) return 3600;
  const steps = [900, 1800, 3600, 7200, 10800, 18000, 36000, 72000, 144000, 288000, 864000];
  return steps.find(x => x >= sec) ?? Math.ceil(sec / 3600) * 3600;
}

function chart(p, c) {
  const max = Math.max(...c.bins, 1), yMax = niceMax(max), busiest = c.bins.indexOf(max);
  const activeUnits = c.bins.filter(v => v > 0).length || 1, avg = c.total / activeUnits;
  return el('div.st-chart', {},
    el('div.st-plotbox', {},
      el('span.st-y', { style: 'top:0', textContent: hours(yMax) }),
      el('span.st-y', { style: 'top:50%', textContent: hours(yMax / 2) }),
      el('div.st-avg', { style: `bottom:${Math.min(97, avg / yMax * 100)}%` }),
      el('div.st-plot', {}, ...c.bins.map((v, i) => el('div.st-barwrap', { attrs: { title: `${p.binFull(i)} · ${hours(v)}` } },
        el('div.st-bar' + (i === busiest && v > 0 ? '.hot' : ''), { style: `height:${v ? Math.max(2, v / yMax * 100) : 0}%` }))))),
    el('div.st-xaxis', {}, ...p.binLabels.map(l => el('span', { textContent: l }))),
    el('div.st-avg-legend', {}, el('i'), say`Rata-rata ${hours(avg)} ${p.unitSpan}`));
}

// ---- Ranked lists (reuse Kilas balik .ks-* styling) -----------------------------------
function moreBtn(key, total, limit, refresh) {
  if (total <= limit) return null;
  const open = expanded.has(key);
  return el('button.kilas-link.ks-more', { on: { click: () => { open ? expanded.delete(key) : expanded.add(key); refresh(); } } },
    open ? say('Tutup daftar') : say`Lihat ${total - limit} lagi`, icon(open ? 'chevron-up' : 'chevron-down', { size: 16 }));
}
function songRows(items, key, sub, limit, refresh) {
  const show = expanded.has(key) ? items : items.slice(0, limit), max = Math.max(1, ...items.map(it => it.sec));
  return [el('ol.ks-list', {}, ...show.map((it, i) => el('li.ks-row', { on: { click: () => playTrack(resolveTrack(it), say('Statistik')) } },
    el('span.ks-rank', { textContent: String(i + 1) }), cover(it.thumb, 'ks-cover'),
    el('div.ks-meta', {}, el('div.ks-title', { textContent: it.title }), el('div.ks-sub.muted', { textContent: sub(it) }),
      el('div.ks-bar', {}, el('i', { style: `width:${Math.round(it.sec / max * 100)}%` })))))),
    moreBtn(key, items.length, limit, refresh)];
}
function artistRows(items, key, sub, limit, refresh) {
  const show = expanded.has(key) ? items : items.slice(0, limit), max = Math.max(1, ...items.map(it => it.sec));
  return [el('ol.ks-list.ks-artists', {}, ...show.map((it, i) => el('li.ks-row', {},
    el('span.ks-rank', { textContent: String(i + 1) }),
    it.thumb ? cover(it.thumb, 'ks-cover') : el('div.ks-art', { textContent: (it.name[0] || '?').toUpperCase() }),
    el('div.ks-meta', {}, el('div.ks-title', { textContent: it.name || say('Tidak diketahui') }), el('div.ks-sub.muted', { textContent: sub(it) }),
      el('div.ks-bar', {}, el('i', { style: `width:${Math.round(it.sec / max * 100)}%` })))))),
    moreBtn(key, items.length, limit, refresh)];
}

// ---- Sections -------------------------------------------------------------------------
function mainCard(p, c, first) {
  if (!c.plays.length) return el('div.pcard.surface.st-main', {}, el('p.empty', { style: 'margin:8px 0', textContent: say('Belum ada musik di rentang ini.') }));
  const prev = compute(p.prevFrom, p.from, null), diff = c.total - prev.total, bi = c.bins.indexOf(Math.max(...c.bins));
  const newSongs = [...c.songs.keys()].filter(id => (first.get(id) ?? 0) >= p.from).length;
  return el('div.pcard.surface.st-main', {},
    el('div.st-big', {}, el('b', { textContent: String(Math.round(c.total / 60)) }), el('span', { textContent: say('menit didengar') })),
    (prev.total > 0 || diff !== 0) ? el('div.st-trend', {}, icon(diff >= 0 ? 'trend-up' : 'trend-down', { size: 18 }),
      el('div', {}, el('strong', { textContent: diff >= 0 ? say`${hours(diff)} lebih lama dari biasanya` : say`${hours(-diff)} lebih singkat dari biasanya` }),
        el('span.muted', { textContent: say`dibanding rata-rata 1 ${p.grainWord} sebelumnya` }))) : null,
    el('div.st-busy', { textContent: say`Paling ramai ${p.binFull(bi)} · ${hours(c.bins[bi])}` }),
    chart(p, c),
    el('div.st-stats', {},
      el('div.kh-stat', {}, el('b', { textContent: String(c.songs.size) }), el('small', { textContent: say('lagu') })),
      el('div.kh-stat', {}, el('b', { textContent: String(c.artists.size) }), el('small', { textContent: say('artis') })),
      el('div.kh-stat', {}, el('b', { textContent: String(newSongs) }), el('small', { textContent: say('lagu baru') }))));
}

/** Paling sering: toggle + sort dropdown persist; only the list below refills in place. */
function palingSection(c, p) {
  const listBox = el('div'), sortLabel = el('span');
  const menu = el('div.menu.glass.st-sortmenu', { hidden: true });
  const closeMenu = () => { menu.hidden = true; document.removeEventListener('click', closeMenu); };
  menu.append(...SORTS.map(([v, l]) => el('button.menu-item', { textContent: l, on: { click: () => { palingSort = v; closeMenu(); fill(); } } })));
  const sortBtn = el('button.st-sort', { on: { click: e => { e.stopPropagation(); const open = menu.hidden; menu.hidden = !open; if (open) setTimeout(() => document.addEventListener('click', closeMenu)); } } }, sortLabel, icon('chevron-down', { size: 15 }));
  const toggle = segmented([['lagu', say('Lagu')], ['artis', say('Artis##many')]], palingTab, v => { palingTab = v; fill(); }, { cls: 'ks-toggle' });
  function fill() {
    const songs = palingTab === 'lagu';
    sortBtn.hidden = !songs;
    sortLabel.textContent = SORTS.find(s => s[0] === palingSort)[1];
    [...menu.children].forEach((b, i) => b.classList.toggle('on', SORTS[i][0] === palingSort));
    const items = songs ? [...c.songs.values()].sort(SONG_SORT[palingSort]) : [...c.artists.values()].filter(a => a.name).sort((a, b) => b.days.size - a.days.size || b.sec - a.sec);
    listBox.replaceChildren(...(songs
      ? songRows(items, 'paling', it => say`${it.days.size} dari ${p.spanDays} hari · ${it.count} kali`, 8, fill)
      : artistRows(items, 'paling', it => say`${it.days.size} dari ${p.spanDays} hari`, 8, fill)));
  }
  fill();
  return el('section.kilas-sec', {},
    el('div.ks-head', {}, el('h2', { textContent: say('Paling sering') }), el('div.st-sortwrap', {}, sortBtn, menu)),
    toggle, listBox,
    el('button.pill.ks-play', { on: { click: () => playList([...c.songs.values()].sort((a, b) => b.count - a.count).slice(0, 50).map(resolveTrack), 0, say('Statistik')) } }, icon('play', { size: 16, fill: true }), say('Putar semua')));
}

function polaSection(first, refresh) {
  const from28 = Date.now() - 28 * DAY, w = compute(from28, Date.now() + DAY, null);
  if (!w.plays.length) return null;
  const since = say`Sejak ${dateShort(from28)}`;
  const topSongs = [...w.songs.values()].sort((a, b) => b.count - a.count || b.sec - a.sec);
  const topArtists = [...w.artists.values()].filter(a => a.name).sort((a, b) => b.days.size - a.days.size || b.sec - a.sec);
  const found = [...w.songs.values()].filter(s => (first.get(s.id) ?? 0) >= from28).sort((a, b) => (first.get(b.id) ?? 0) - (first.get(a.id) ?? 0));
  const card = (title, playAll, body) => el('div.pcard.surface.st-pola', {},
    el('div.ks-head', {}, el('div', {}, el('h2', { textContent: title }), el('span.st-since.muted', { textContent: since })),
      playAll ? el('button.kilas-link', { on: { click: playAll } }, say('Putar semua')) : null), ...body);
  return el('section.kilas-sec', {},
    el('h2.st-pola-title', { textContent: say('Pola dengar') }), el('p.st-pola-range.muted', { textContent: say('28 hari terakhir') }),
    card(say('Paling sering diputar'), () => playList(topSongs.slice(0, 50).map(resolveTrack), 0, say('Pola dengar')), songRows(topSongs, 'pd-song', it => say`${it.days.size} dari 28 hari · ${it.count} kali`, 5, refresh)),
    card(say('Artis paling sering diputar'), null, artistRows(topArtists, 'pd-art', it => say`${it.days.size} dari 28 hari`, 5, refresh)),
    found.length ? card(say('Lagu baru ditemukan'), () => playList(found.slice(0, 50).map(resolveTrack), 0, say('Pola dengar')), songRows(found, 'pd-new', it => say`Pertama ${dateShort(first.get(it.id))} · ${it.count} kali`, 5, refresh)) : null);
}

// ---- Page -----------------------------------------------------------------------------
function statistikPage() {
  const first = firstHeardMap(), st = streak();
  const stepLabel = el('span.kilas-step-label'), stepSub = el('span.st-step-sub.muted'), content = el('div');
  const nextBtn = iconBtn('chevron-right', say('Berikutnya'), () => { if (nextBtn._can) { offset--; paint(); } }, {});
  const tabs = segmented(GRAINS, grain, v => { grain = v; offset = 0; expanded.clear(); paint(); }, { cls: 'kilas-grain' });
  const stepper = el('div.kilas-step', {}, iconBtn('back', say('Sebelumnya'), () => { offset++; paint(); }), el('div.st-step-mid', {}, stepLabel, stepSub), nextBtn);
  function paint() {
    const p = period(), c = compute(p.from, p.to, p);
    nextBtn._can = p.canNext; nextBtn.classList.toggle('disabled', !p.canNext);
    stepLabel.textContent = p.label;
    stepSub.textContent = say`${c.activeDays} dari ${p.spanDays} hari ada musik`;
    content.replaceChildren(...[mainCard(p, c, first), c.plays.length ? palingSection(c, p) : null, polaSection(first, paint)].filter(Boolean));
  }
  paint();
  return [head(say('Statistik'), el('span.st-streak', {}, icon('flame', { size: 14, fill: true }), String(st.days))), tabs, stepper, content];
}

registerPage('statistik', statistikPage);
export const openStatistik = () => go('statistik');
