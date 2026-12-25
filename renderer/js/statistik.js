// Statistik: a dedicated listening-stats page.
// Grain tabs (Hari/Pekan/Bulan/Tahun) + period stepper, a card with the minutes, a chart and 3 counts, "Paling sering" for
// the period, and "Pola dengar", always the last 28 days.
// Album is omitted on purpose: the play log stores no album, so there is nothing honest to rank.
// Controls (tabs, toggle) are kept alive and only the data below them is refilled, so the liquid-glass
// lens slides instead of being rebuilt on every tap.
import { state, streak } from './state.js';
import { playList, playTrack } from './player.js';
import { el, icon, iconBtn, cover, segmented, menu, fold } from './ui.js';
import { go, head, registerPage } from './views.js';
import { span, lastDays } from './spans.mjs';
import { say, point, colon, locale } from './i18n.js';

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'].map(m => say(m));
const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'].map(m => say(m));
const WDAY = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'].map(d => say(d));
const GRAINS = [['hari', say('Hari')], ['pekan', say('Pekan')], ['bulan', say('Bulan')], ['tahun', say('Tahun')]];
const SORTS = [['hari', say('Hari didengar')], ['putar', say('Sering diputar')], ['waktu', say('Waktu##lama')]];
const SONG_SORT = { hari: (a, b) => b.days.size - a.days.size || b.count - a.count, putar: (a, b) => b.count - a.count || b.sec - a.sec, waktu: (a, b) => b.sec - a.sec };

let grain = 'pekan', offset = 0, palingTab = 'lagu', palingSort = 'hari';

const hours = sec => { const m = Math.round(sec / 60); if (sec > 0 && m < 1) return say`< ${1} mnt`; if (m < 60) return say`${m} mnt`; const h = sec / 3600; return say`${h < 10 ? h.toFixed(1).replace('.0', '').replace('.', point) : Math.round(h)} j`; };
const dayKey = ts => { const d = new Date(ts); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const dateShort = ts => { const d = new Date(ts); return `${d.getDate()} ${MON3[d.getMonth()]}`; };
const resolveTrack = o => state.localTracks.find(l => l.id === o.id) ?? { id: o.id, title: o.title, artist: o.artist, thumb: o.thumb };
const firstHeardMap = () => { const m = new Map(); for (const p of state.plays) if (!m.has(p.id)) m.set(p.id, p.ts); return m; };

/** Window + chart binning for the current grain/offset. */
function period() {
  const s = span(grain, offset), d = new Date(s.from), two = n => String(n).padStart(2, '0');
  const dayOf = ts => Math.round((new Date(ts).setHours(0, 0, 0, 0) - s.from) / 864e5);
  return { ...s, ...{
    hari: () => ({ label: dateShort(s.from), unitSpan: say('per jam'), grainWord: say('hari##satuan'), binCount: 24, binOf: ts => new Date(ts).getHours(),
      binLabel: h => (h % 6 === 0 || h === 23 ? two(h) : ''), binFull: h => `${two(h)}${colon}00` }),
    pekan: () => ({ label: `${dateShort(s.from)}–${dateShort(s.to - 1)}`, unitSpan: say('sehari'), grainWord: say('pekan##satuan'), binCount: 7, binOf: dayOf,
      binLabel: i => WDAY[i].slice(0, 3), binFull: i => WDAY[i] }),
    bulan: () => ({ label: `${MONTHS[d.getMonth()]} ${d.getFullYear()}`, unitSpan: say('sehari'), grainWord: say('bulan##satuan'), binCount: s.days, binOf: dayOf,
      binLabel: i => (i === 0 || (i + 1) % 7 === 0 ? String(i + 1) : ''), binFull: i => `${i + 1} ${MON3[d.getMonth()]}` }),
    tahun: () => ({ label: String(d.getFullYear()), unitSpan: say('per bulan'), grainWord: say('tahun##satuan'), binCount: 12, binOf: ts => new Date(ts).getMonth(),
      binLabel: i => [MON3[i][0], el('small', { textContent: MON3[i].slice(1) })], binFull: i => `${MONTHS[i]} ${d.getFullYear()}` }),
  }[grain]() };
}

function compute(from, to, p) {
  const plays = state.plays.filter(x => x.ts >= from && x.ts < to);
  const bins = new Array(p ? p.binCount : 0).fill(0);
  const songs = new Map(), artists = new Map(), days = new Set();
  let total = 0;
  for (const x of plays) {
    const key = dayKey(x.ts);
    total += x.sec; days.add(key);
    if (p) bins[Math.max(0, Math.min(p.binCount - 1, p.binOf(x.ts)))] += x.sec;
    const s = songs.get(x.id) ?? { id: x.id, title: x.title, artist: x.artist, thumb: x.thumb, count: 0, sec: 0, days: new Set() };
    s.count++; s.sec += x.sec; s.days.add(key); s.thumb ||= x.thumb; songs.set(x.id, s);
    const a = artists.get(x.artist) ?? { title: x.artist, sec: 0, count: 0, days: new Set(), thumb: '' };
    a.sec += x.sec; a.count++; a.days.add(key); a.thumb ||= x.thumb; artists.set(x.artist, a);
  }
  return { plays, bins, total, songs, artists: [...artists.values()].filter(a => a.title).sort((a, b) => b.days.size - a.days.size || b.sec - a.sec), activeDays: days.size };
}

function niceMax(sec) {
  const steps = [600, 1200, 1800, 3600, 7200, 10800, 14400, 21600, 36000, 72000, 144000, 288000, 864000];
  return steps.find(x => x >= sec) ?? Math.ceil(sec / 360000) * 360000;
}

/** Bars, with a line above them that reads out one: the busiest, or the one under the pointer or picked with the arrow keys. */
function chart(p, c) {
  const max = Math.max(...c.bins), yMax = niceMax(max), busiest = c.bins.indexOf(max), now = p.running ? p.binOf(Date.now()) : p.binCount;
  const avg = c.total / c.bins.filter(v => v > 0).length;
  const name = el('span'), value = el('strong');
  const bars = c.bins.map((v, i) => el('div.st-slot' + (i > now ? '.ahead' : ''), { on: { pointerenter: () => pick(i) } },
    el('i', { style: `height:${v / yMax * 100}%;--i:${i / p.binCount}` })));
  let at = busiest;
  function pick(i) {
    bars[at].classList.remove('on');
    bars[at = i].classList.add('on');
    name.textContent = i === busiest ? say`Paling ramai ${p.binFull(i)}` : p.binFull(i);
    value.textContent = hours(c.bins[i]);
  }
  pick(busiest);
  const step = { ArrowLeft: -1, ArrowRight: 1 };
  return el('div.st-chart', {
    tabIndex: 0, attrs: { role: 'group', 'aria-label': say('Grafik waktu mendengar') },
    on: { pointerleave: () => pick(busiest), blur: () => pick(busiest), keydown: e => { if (step[e.key]) { e.preventDefault(); pick(Math.max(0, Math.min(p.binCount - 1, at + step[e.key]))); } } },
  },
    el('div.st-read', { attrs: { 'aria-live': 'polite' } }, name, value),
    el('div.st-plot', {}, el('div.st-bars', {}, ...bars, el('div.st-avg', { style: `bottom:${avg / yMax * 100}%` })),
      ...[1, .5, 0].map(k => el('span.st-y', { style: `top:${(1 - k) * 100}%`, textContent: k ? hours(yMax * k) : '0' }))),
    el('div.st-x', {}, ...c.bins.map((_, i) => el(i === now ? 'b' : 'span', {}, p.binLabel(i)))),
    el('div.st-legend.muted', {}, el('i'), say`Rata-rata ${hours(avg)} ${p.unitSpan}`));
}

// ---- Ranked lists: the tint behind a row and the time at its end say the same ---------
const daysOf = (it, of) => say`${it.days.size} dari ${of} hari`, times = it => say`${it.count} kali`;

function ranked(items, { sub, limit, round = false, from = '', by = it => it.sec }) {
  const box = el('div'), max = Math.max(1, ...items.map(by));
  let open = false;
  const row = (it, i) => {
    const inside = [el('span.st-rank', { textContent: String(i + 1) }), cover(it.thumb), el('span.st-who', {}, el('strong', { textContent: it.title }), el('small', { textContent: sub(it) })), el('span.st-time', { textContent: hours(it.sec) })];
    const how = { style: `--w:${by(it) / max * 100}%` };
    return el('li', {}, from ? el('button.st-row', { ...how, on: { click: () => playTrack(resolveTrack(it), from) } }, inside) : el('div.st-row', how, inside));
  };
  const list = (part, start) => el('ol.st-list' + (round ? '.round' : ''), { start: start + 1 }, ...part.map((it, i) => row(it, start + i)));
  box.append(list(items.slice(0, limit), 0));
  const more = items.length - limit;
  if (more > 0) {
    const rest = el('div.st-rest', { hidden: true }), label = el('span', { textContent: say`Lihat ${more} lagi` });
    const btn = el('button.kilas-link.ks-more', { attrs: { 'aria-expanded': 'false' }, on: { click: () => {
      open = !open;
      if (!rest.firstChild) rest.append(list(items.slice(limit), limit));
      label.textContent = open ? say('Tutup daftar') : say`Lihat ${more} lagi`;
      btn.setAttribute('aria-expanded', String(open));
      fold(rest, open);
    } } }, label, icon('chevron-down', { size: 16, cls: 'chev' }));
    box.append(rest, btn);
  }
  return box;
}
const playAll = (songs, from) => el('button.round-play', { attrs: { 'aria-label': say('Putar semua'), title: say('Putar semua') },
  on: { click: () => playList(songs.slice(0, 50).map(resolveTrack), 0, from) } }, icon('play', { size: 18, fill: true }));

// ---- Sections -------------------------------------------------------------------------
function trend(p, c) {
  const before = compute(p.prevFrom, p.prevTo, null).total, diff = c.total - before, up = diff >= 0;
  if (!before) return null;
  return el('div.st-trend', {}, el('span.st-dir', {}, icon(up ? 'trend-up' : 'trend-down', { size: 18 })),
    el('div', {}, el('strong', { textContent: up ? say`${hours(diff)} lebih lama` : say`${hours(-diff)} lebih singkat` }),
      el('small.muted', { textContent: p.running ? say`dari ${p.grainWord} sebelumnya di titik yang sama` : say`dari ${p.grainWord} sebelumnya` })));
}
function mainCard(p, c, first) {
  if (!c.plays.length) return el('div.surface.st-main.none', {}, icon('disc', { size: 34 }), el('p', { textContent: say('Belum ada musik di rentang ini.') }));
  const count = (n, label) => el('div', {}, el('b', { textContent: n.toLocaleString(locale) }), el('small.muted', { textContent: label }));
  return el('div.surface.st-main', {},
    el('div.st-top', {}, el('div.st-big', {}, el('b', { textContent: Math.round(c.total / 60).toLocaleString(locale) }), el('span.muted', { textContent: say('menit didengar') })), trend(p, c)),
    chart(p, c),
    el('div.st-counts', {}, count(c.songs.size, say('lagu')), count(c.artists.length, say('artis')), count([...c.songs.keys()].filter(id => first.get(id) >= p.from).length, say('lagu baru'))));
}

/** What each order counts; the bars show the same thing the list is sorted by. */
const SONG_BY = { hari: it => it.days.size, putar: it => it.count, waktu: it => it.sec };

/** Paling sering: toggle + sort persist; only the list below refills in place. */
function palingSection(c, p) {
  const listBox = el('div'), sortLabel = el('span'), oneDay = p.days === 1, sorts = oneDay ? SORTS.slice(1) : SORTS;
  const sort = () => (oneDay && palingSort === 'hari' ? 'putar' : palingSort);
  const sortBtn = el('button.st-sort', { attrs: { 'aria-haspopup': 'menu' }, on: { click: () => menu(sortBtn, sorts.map(([v, label]) => ({ label, icon: v === sort() ? 'check' : '', run: () => { palingSort = v; fill(); } }))) } }, sortLabel, icon('chevron-down', { size: 15, cls: 'chev' }));
  const toggle = segmented([['lagu', say('Lagu')], ['artis', say('Artis##many')]], palingTab, v => { palingTab = v; fill(); }, { cls: 'ks-toggle' });
  function fill() {
    const songs = palingTab === 'lagu';
    sortBtn.hidden = !songs;
    sortLabel.textContent = SORTS.find(s => s[0] === sort())[1];
    const sub = it => (oneDay ? times(it) : `${daysOf(it, p.days)} · ${times(it)}`);
    listBox.replaceChildren(songs ? ranked([...c.songs.values()].sort(SONG_SORT[sort()]), { sub, limit: 8, from: say('Statistik'), by: SONG_BY[sort()] }) : ranked(c.artists, { sub, limit: 8, round: true }));
  }
  fill();
  return el('section', {},
    el('div.sec-head', {}, el('h2', { textContent: say('Paling sering') }), el('div.st-acts', {}, sortBtn, playAll([...c.songs.values()].sort(SONG_SORT.putar), say('Statistik')))),
    toggle, el('div.surface.st-card', {}, listBox));
}

function polaSection(first) {
  const from = lastDays(28), w = compute(from, Infinity, null);
  if (!w.plays.length) return null;
  const top = [...w.songs.values()].sort(SONG_SORT.putar), since = it => first.get(it.id) ?? 0;
  const found = top.filter(s => since(s) >= from).sort((a, b) => since(b) - since(a));
  const card = (title, songs, list) => el('div.surface.st-card', {}, el('div.st-card-head', {}, el('h3', { textContent: title }), songs ? playAll(songs, say('Pola dengar')) : null), list);
  return el('section', {},
    el('div.sec-head', {}, el('div', {}, el('div.eyebrow', { textContent: `${say('28 hari terakhir')} · ${say`Sejak ${dateShort(from)}`}` }), el('h2', { textContent: say('Pola dengar') }))),
    el('div.st-cards', {},
      card(say('Paling sering diputar'), top, ranked(top, { sub: it => `${daysOf(it, 28)} · ${times(it)}`, limit: 5, from: say('Pola dengar') })),
      card(say('Artis paling sering diputar'), null, ranked(w.artists, { sub: it => daysOf(it, 28), limit: 5, round: true })),
      found.length ? card(say('Lagu baru ditemukan'), found, ranked(found, { sub: it => `${say`Pertama ${dateShort(since(it))}`} · ${times(it)}`, limit: 5, from: say('Pola dengar') })) : null));
}

// ---- Page -----------------------------------------------------------------------------
function statistikPage() {
  const first = firstHeardMap(), days = streak().days;
  const stepLabel = el('span.kilas-step-label'), stepSub = el('span.st-step-sub.muted'), content = el('div');
  const nextBtn = iconBtn('chevron-right', say('Berikutnya'), () => { offset--; paint(); });
  const tabs = segmented(GRAINS, grain, v => { grain = v; offset = 0; paint(); }, { cls: 'kilas-grain' });
  const stepper = el('div.kilas-step', {}, iconBtn('back', say('Sebelumnya'), () => { offset++; paint(); }), el('div.st-step-mid', {}, stepLabel, stepSub), nextBtn);
  function paint() {
    const p = period(), c = compute(p.from, p.to, p);
    nextBtn.disabled = offset === 0;
    stepLabel.textContent = p.label;
    stepSub.textContent = grain === 'hari' ? (offset ? WDAY[(new Date(p.from).getDay() + 6) % 7] : say('Hari ini')) : say`${c.activeDays} dari ${p.days} hari ada musik`;
    content.replaceChildren(...[mainCard(p, c, first), c.plays.length ? palingSection(c, p) : null].filter(Boolean));
  }
  paint();
  return [head(say('Statistik'), el('span.st-streak', { title: say`Streak ${days} hari` }, icon('flame', { size: 14, fill: true }), String(days))), tabs, stepper, content, polaSection(first)].filter(Boolean);
}

registerPage('statistik', statistikPage);
export const openStatistik = () => go('statistik');
