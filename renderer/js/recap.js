// Kilas balik: a hub page (grain tabs, hero, Momen, Karakter kamu, Paling sering) plus the story ("Putar ceritanya").
import { state, streak } from './state.js';
import { playList } from './player.js';
import { el, icon, iconBtn, cover, toast, proxied, segmented } from './ui.js';
import { go, head, registerPage, rerender } from './views.js';
import { countUp, moves } from './motion.js';
import { flame } from './flame.js';
import { readCharacter } from './character.mjs';
import { say, point, colon, locale } from './i18n.js';

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'].map(m => say(m));
const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'].map(m => say(m));
const GRAINS = [['bulan', say('Bulan')], ['kuartal', say('Kuartal')], ['tahun', say('Tahun')], ['semua', say('Semua')]];

// Hub state (which grain + how many steps back), shared by the page and the story.
let grain = 'tahun', offset = 0, palingTab = 'lagu';

const fmtDate = ts => { const d = new Date(ts); return `${d.getDate()} ${MON3[d.getMonth()]}`; };

/** The time window + labels for the current grain/offset. */
function rangeFor() {
  const now = new Date();
  if (grain === 'semua') return { from: 0, to: Date.now(), label: say('Sejak awal'), opener: say('Semuanya berawal dari lagu ini'), close: say('Cerita kamu masih berlanjut'), canNext: false };
  if (grain === 'tahun') { const y = now.getFullYear() - offset; return { from: +new Date(y, 0, 1), to: +new Date(y + 1, 0, 1), label: String(y), opener: say('Tahun ini dibuka dengan lagu ini'), close: say('Sampai jumpa tahun depan'), canNext: offset > 0 }; }
  if (grain === 'kuartal') {
    const base = new Date(now.getFullYear(), (Math.floor(now.getMonth() / 3) - offset) * 3, 1);
    const y = base.getFullYear(), m = base.getMonth();
    return { from: +base, to: +new Date(y, m + 3, 1), label: `${MON3[m]}–${MON3[m + 2]} ${y}`, opener: say('Kuartal ini dibuka dengan lagu ini'), close: say('Sampai jumpa kuartal depan'), canNext: offset > 0 };
  }
  const base = new Date(now.getFullYear(), now.getMonth() - offset, 1);
  const y = base.getFullYear(), m = base.getMonth();
  return { from: +base, to: +new Date(y, m + 1, 1), label: `${MONTHS[m]} ${y}`, opener: say('Bulan ini dibuka dengan lagu ini'), close: say('Sampai jumpa bulan depan'), canNext: offset > 0 };
}

export function stats(from, to) {
  const plays = state.plays.filter(p => p.ts >= from && p.ts < to).sort((a, b) => a.ts - b.ts);
  const songs = new Map(), artists = new Map(), hours = new Array(24).fill(0), days = new Set();
  for (const p of plays) {
    const s = songs.get(p.id) ?? { ...p, count: 0, sec: 0, first: p.ts };
    s.count++; s.sec += p.sec; songs.set(p.id, s);
    const a = artists.get(p.artist) ?? { name: p.artist, sec: 0, thumb: '' };
    a.sec += p.sec; a.thumb ||= p.thumb; artists.set(p.artist, a);
    const middle = new Date(p.ts - p.sec * 500);
    hours[middle.getHours()] += p.sec;
    days.add(middle.toDateString());
  }
  const topSongs = [...songs.values()].sort((a, b) => b.count - a.count || b.sec - a.sec);
  const topArtists = [...artists.values()].sort((a, b) => b.sec - a.sec);
  const minutes = Math.round(plays.reduce((s, p) => s + p.sec, 0) / 60);
  return { plays, topSongs, topArtists, minutes, hours, peak: hours.indexOf(Math.max(...hours)), distinctDays: days.size, opener: plays[0] ? songs.get(plays[0].id) : null };
}
const covers = (s, n) => [...new Set(s.topSongs.map(t => t.thumb).filter(Boolean))].slice(0, n);
export const minutesOf = sec => say`${Math.round(sec / 60)} menit`;

const timeOfDay = h => (h < 5 ? say('larut malam') : h < 11 ? say('pagi hari') : h < 15 ? say('siang hari') : h < 19 ? say('sore hari') : say('malam hari'));

// ---- Karakter kamu ------------------------------------------------------------------------------
// character.mjs measures the habits; here they get a name, a look and the sentence that says what was measured.
const percent = t => Math.round(t.value * 100);
const long = sec => (sec < 3600 ? minutesOf(sec) : say`${(sec / 3600).toFixed(1).replace('.0', '').replace('.', point)} jam`);
const CHARACTERS = {
  night: { name: say('Si Burung Malam'), desc: say('Musikmu paling nyala saat larut.'), color: '#7c5cff', icon: 'moon', label: say('Dengar larut malam'), why: t => say`${percent(t)}% waktumu antara pukul 22 dan 5` },
  morning: { name: say('Si Burung Pagi'), desc: say('Harimu dibuka dengan lagu.'), color: '#ff9f43', icon: 'sun', label: say('Dengar pagi hari'), why: t => say`${percent(t)}% waktumu antara pukul 5 dan 10` },
  explorer: { name: say('Sang Penjelajah'), desc: say('Selera luas, tidak berhenti di satu artis.'), color: '#0ea5e9', icon: 'sparkles', label: say('Banyak artis'), why: t => say`Dari 20 putaran, sekitar ${Math.round(t.value)} artis berbeda` },
  fan: { name: say('Si Penggemar Berat'), desc: say('Sekali suka satu artis, kamu total.'), color: '#ec4899', icon: 'heart', label: say('Satu artis andalan'), why: t => say`${percent(t)}% waktumu untuk ${t.artist}` },
  loyal: { name: say('Si Setia'), desc: say('Lagu favorit diputar berulang-ulang.'), color: '#e11d48', icon: 'repeat', label: say('Mengulang lagu'), why: t => say`Dari 20 putaran, sekitar ${Math.round(t.value)} mengulang lagu yang sama` },
  finder: { name: say('Sang Penemu'), desc: say('Selalu ada lagu baru di telingamu.'), color: '#10b981', icon: 'search', label: say('Mencari lagu baru'), why: t => say`${percent(t)}% putaran adalah lagu yang baru kamu kenal` },
  marathon: { name: say('Si Betah'), desc: say('Sekali mulai, susah berhenti.'), color: '#f97316', icon: 'headphones', label: say('Dengar lama'), why: t => say`Sekali dengar biasanya sampai ${long(t.value)}` },
  steady: { name: say('Si Rutin'), desc: say('Hampir tidak ada hari tanpa musik.'), color: '#14b8a6', icon: 'flame', label: say('Tiap hari'), why: t => say`${t.active} dari ${t.days} hari ada musik` },
  weekend: { name: say('Si Akhir Pekan'), desc: say('Sabtu dan Minggu, giliran musikmu.'), color: '#eab308', icon: 'disc', label: say('Akhir pekan'), why: t => say`${percent(t)}% waktumu di hari Sabtu dan Minggu` },
  collector: { name: say('Sang Kolektor'), desc: say('Yang kamu suka, kamu simpan.'), color: '#6366f1', icon: 'library', label: say('Menyimpan lagu'), why: t => say`${percent(t)}% waktumu untuk lagu yang kamu simpan` },
  picky: { name: say('Si Pemilih'), desc: say('Kalau belum pas, langsung ganti.'), color: '#a855f7', icon: 'next', label: say('Cepat ganti lagu'), why: t => say`${percent(t)}% lagu kamu ganti sebelum selesai` },
  balanced: { name: say('Sang Penikmat'), desc: say('Dengarmu seimbang, tidak ada yang terlalu menonjol.'), color: '#f59e0b', icon: 'music' },
  unknown: { name: say('Masih kubaca'), desc: say('Belum cukup lagu untuk mengenal kebiasaanmu.'), color: '#64748b', icon: 'headphones' },
};
const SOLID = new Set(['moon', 'sparkles', 'heart', 'flame', 'next']);

export function characterFor(r) {
  const own = [...state.liked, ...state.localTracks, ...state.playlists.flatMap(p => p.tracks)];
  const read = readCharacter({ all: state.plays, from: r.from, to: r.to, saved: new Set(own.map(t => t.id)), lengths: new Map([...state.history, ...own].map(t => [t.id, t.duration])) });
  return { ...CHARACTERS[read.key], missing: read.missing, traits: read.traits.filter(t => t.score > 0).slice(0, 3).map(t => ({ ...t, ...CHARACTERS[t.key] })) };
}

/** The listener's own mark: a ring of 24 rays, one per hour, as long as that hour was full of music. */
function dial(s, size, inside, { peak = false } = {}) {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), most = Math.max(1, ...s.hours);
  svg.setAttribute('viewBox', '-100 -100 200 200'); svg.setAttribute('aria-hidden', 'true');
  s.hours.forEach((sec, h) => {
    const ray = document.createElementNS(ns, 'line'), long = 6 + 26 * Math.sqrt(sec / most);
    for (const [k, v] of Object.entries({ x1: 0, x2: 0, y1: -64, y2: -64 - long, transform: `rotate(${h * 15 + 7.5})`, class: !sec ? 'none' : peak && h === s.peak ? 'peak' : '' })) ray.setAttribute(k, v);
    ray.style.setProperty('--h', h);
    svg.append(ray);
  });
  return el('div.dial', { style: `--size:${size}px`, title: say('Tiap garis satu jam: makin panjang, makin banyak musik.') }, svg, el('div.dial-in', {}, inside));
}
export const emblem = (s, c, size) => dial(s, size, icon(c.icon, { size: Math.round(size * .27), fill: SOLID.has(c.icon) }));
const reasons = c => (c.missing
  ? el('p.why-none', { textContent: c.missing.plays ? say`Putar sekitar ${c.missing.plays} lagu lagi di rentang ini.` : say`Dengarkan sekitar ${c.missing.minutes} menit lagi di rentang ini.` })
  : c.traits.length ? el('ul.why', {}, ...c.traits.map((t, i) => el('li', { style: `--c:${t.color};--w:${Math.max(6, t.score * 100)}%;--i:${i}` }, el('strong', { textContent: t.label }), el('span', { textContent: t.why(t) }), el('i')))) : null);

function momentsFor(s) {
  const m = [];
  if (s.opener) m.push({ tag: say('PEMBUKA'), t: s.opener, sub: say('Dibuka dengan lagu ini'), date: s.opener.first });
  const disc = s.topSongs.filter(x => x.id !== s.opener?.id && x.count >= 3).sort((a, b) => b.count - a.count)[0];
  if (disc) m.push({ tag: say('TEMUAN'), t: disc, sub: say`Kamu temukan ${fmtDate(disc.first)}, lalu memutarnya ${disc.count} kali`, date: disc.first });
  const top = s.topSongs[0];
  if (top && top.count >= 5 && top.id !== disc?.id) m.push({ tag: say('ANDALAN'), t: top, sub: say`Lagu paling sering, ${top.count} kali putar`, date: top.first });
  return m;
}

// ---- Hub page --------------------------------------------------------------------------------
export const picture = url => (url ? `url("${proxied(url)}")` : 'none');
const heroStat = (n, label) => el('div', {}, el('b', { textContent: n.toLocaleString(locale) }), el('small', { textContent: label }));

function hero(r, s) {
  const minutes = el('b.kh-min', { textContent: s.minutes.toLocaleString(locale) });
  countUp(minutes, s.minutes);
  return el('section.kilas-hero', { style: `--pic:${picture(s.topSongs[0].thumb)}` },
    el('div.kh-main', {},
      grain === 'semua' ? el('span.kh-sub', { textContent: r.label }) : null, // the other periods stand right above
      el('div.kh-big', {}, minutes, el('span', { textContent: say('menit didengar') })),
      el('div.kh-stats', {}, heroStat(s.topSongs.length, say('lagu')), heroStat(s.topArtists.length, say('artis')), heroStat(s.distinctDays, say('hari ada musik')), heroStat(streak().days, say('hari beruntun'))),
      el('button.kh-play', { on: { click: () => openRecap() } }, icon('play', { size: 17, fill: true }), say('Putar ceritanya'))),
    el('div.kh-fan', { attrs: { 'aria-hidden': 'true' } }, ...covers(s, 3).map(u => cover(u, '', { full: true }))));
}

const momentCard = mo => el('li', {},
  el('span.km-date', { textContent: fmtDate(mo.date) }),
  el('div.surface.km-card', {}, cover(mo.t.thumb),
    el('div.km-meta', {}, el('span.km-tag', { textContent: mo.tag }), el('strong', { textContent: mo.t.title, title: mo.t.title }), el('small.muted', { textContent: mo.sub }))));

function karakter(r, s) {
  const c = characterFor(r);
  return el('section', {},
    el('div.sec-head', {}, el('h2', { textContent: say('Karakter kamu') }), el('span.eyebrow', { textContent: say`Dibaca dari ${s.plays.length} putaran` })),
    el('div.surface.kilas-char', { style: `--c:${c.color}` },
      el('div.kc-who', {}, emblem(s, c, 176), el('strong', { textContent: c.name }), el('p.muted', { textContent: c.desc })), reasons(c)));
}

function palingSering(s) {
  const listBox = el('div');
  const toggle = segmented([['lagu', say('Lagu')], ['artis', say('Artis##many')]], palingTab, v => { palingTab = v; fill(); }, { cls: 'ks-toggle' });
  function fill() {
    const songs = palingTab === 'lagu', items = (songs ? s.topSongs : s.topArtists).slice(0, 5), by = it => (songs ? it.count : it.sec), max = Math.max(1, ...items.map(by));
    listBox.replaceChildren(el('ol.st-list' + (songs ? '' : '.round'), {}, ...items.map((it, i) => el('li', {}, el('div.st-row', { style: `--w:${by(it) / max * 100}%` },
      el('span.st-rank', { textContent: String(i + 1) }), cover(it.thumb),
      el('span.st-who', {}, el('strong', { textContent: (songs ? it.title : it.name) || say('Tidak diketahui') }), songs ? el('small', { textContent: `${it.artist} · ${it.count}×` }) : null),
      el('span.st-time', { textContent: say`${Math.round(it.sec / 60)} mnt` }))))));
  }
  fill();
  return el('section', {},
    el('div.sec-head', {}, el('h2', { textContent: say('Paling sering') }),
      el('button.round-play', { attrs: { 'aria-label': say('Putar lagu-lagunya'), title: say('Putar lagu-lagunya') }, on: { click: () => playList(s.topSongs.slice(0, 50), 0, say('Kilas balik')) } }, icon('play', { size: 18, fill: true }))),
    toggle, el('div.surface.st-card', {}, listBox));
}

function kilasPage() {
  const shareBtn = iconBtn('share', say('Bagikan kilas balik'), () => toast(say('Bagikan kilas balik segera hadir.')));
  const stepperWrap = el('div'), content = el('div');
  const tabs = segmented(GRAINS, grain, v => { grain = v; offset = 0; paint(); }, { cls: 'kilas-grain' });

  function paint() {
    const r = rangeFor();
    stepperWrap.replaceChildren(...(grain === 'semua' ? [] : [el('div.kilas-step', {},
      iconBtn('back', say('Sebelumnya'), () => { offset++; paint(); }),
      el('span.kilas-step-label', { textContent: r.label }),
      iconBtn('chevron-right', say('Berikutnya'), () => { if (r.canNext) { offset--; paint(); } }, { cls: r.canNext ? '' : 'disabled' }))]));
    const s = stats(r.from, r.to);
    if (!s.plays.length) { content.replaceChildren(el('div.surface.st-main.none', {}, icon('disc', { size: 34 }), el('p', { textContent: grain === 'semua' ? say('Putar lagu untuk memulai.') : say('Belum ada musik di rentang ini.') }))); return; }
    const moments = momentsFor(s).sort((a, b) => a.date - b.date);
    content.replaceChildren(...[hero(r, s), karakter(r, s),
      moments.length ? el('section', {}, el('div.sec-head', {}, el('h2', { textContent: say('Momen') })), el('ol.kilas-timeline', {}, ...moments.map(momentCard))) : null,
      palingSering(s)].filter(Boolean));
  }
  paint();
  return [head(say('Kilas balik'), shareBtn), tabs, stepperWrap, content];
}

registerPage('kilas', kilasPage);
export const openKilas = (which = grain) => { if (which !== grain) { grain = which; offset = 0; } go('kilas'); };

// ---- The story ("Putar ceritanya") -----------------------------------------------------------
// One card, eight slides, each laid out on its own. The bar on top is the clock: it runs, stops and ends the slide.
const SKY = h => (h < 5 || h >= 19 ? 'night' : h < 11 ? 'morning' : h < 15 ? 'noon' : 'evening');
const line = (cls, text) => el('div.' + cls, { textContent: text });

function slidesFor(r, s, close) {
  const st = streak(), top = s.topSongs[0], opener = s.opener ?? top, c = characterFor(r), star = s.topArtists[0];
  const perDay = Math.max(1, Math.round(s.minutes / Math.max(1, s.distinctDays)));
  const wall = covers(s, 20), tiles = wall.length ? Array.from({ length: 20 }, (_, i) => wall[i % wall.length]) : [];
  return [
    { kind: 'open', pic: opener.thumb, body: () => [line('rs-kicker', say('Kilas balik')), line('rs-year' + (r.label.length > 5 ? '.long' : ''), r.label),
      el('div.rs-fan', {}, ...covers(s, 4).filter(u => u !== opener.thumb).slice(0, 2).map(u => cover(u, '', { full: true })), cover(opener.thumb, '', { full: true })),
      line('rs-note', r.opener), line('rs-title', opener.title)] },
    { kind: 'minutes', pic: top.thumb, back: () => el('div.rs-wall', {}, ...tiles.map(u => cover(u))), body: () => {
      const n = line('rs-huge', '');
      countUp(n, s.minutes);
      return [n, line('rs-title', say('menit didengar')), line('rs-note', say`${s.plays.length} kali putar · ${s.topSongs.length} lagu`), line('rs-note', say`Kira-kira ${perDay} menit tiap hari`)];
    } },
    { kind: 'song', pic: top.thumb, body: () => [line('rs-kicker', say('Lagu andalan')), el('div.rs-record', {}, el('div.rs-disc', {}, cover(top.thumb)), cover(top.thumb, '', { full: true })),
      line('rs-title', top.title), line('rs-note', top.artist), line('rs-tag', say`Diputar ${top.count} kali`)] },
    { kind: 'list', pic: s.topSongs[1]?.thumb ?? top.thumb, body: () => [line('rs-title', say('Lima lagu teratas')),
      el('ol.rs-list', {}, ...s.topSongs.slice(0, 5).map((t, i) => el('li', { style: `--i:${i + 1};--w:${t.count / top.count * 100}%` }, el('b', { textContent: String(i + 1) }), cover(t.thumb), el('span', {}, el('strong', { textContent: t.title }), el('small', { textContent: `${t.artist} · ${t.count}×` })))))] },
    { kind: 'artists', pic: star.thumb || top.thumb, body: () => [line('rs-kicker', say('Artis andalan')), cover(star.thumb, 'rs-star', { full: true }), line('rs-title', star.name || say('Tidak diketahui')), line('rs-note', minutesOf(star.sec)),
      el('ol.rs-rest', {}, ...s.topArtists.slice(1, 5).map((a, i) => el('li', { style: `--i:${i + 4}` }, cover(a.thumb), el('strong', { textContent: a.name || say('Tidak diketahui') }), el('small', { textContent: minutesOf(a.sec) }))))] },
    { kind: 'time.sky.' + SKY(s.peak), body: () => [line('rs-note', say('Kamu paling sering dengar di')), line('rs-big', timeOfDay(s.peak)),
      dial(s, 250, [icon(SKY(s.peak) === 'night' ? 'moon' : 'sun', { size: 40, fill: true }), line('rs-hour', `${String(s.peak).padStart(2, '0')}${colon}00`)], { peak: true }), line('rs-note', say('Tiap garis satu jam: makin panjang, makin banyak musik.'))] },
    { kind: 'char', color: c.color, ms: 9000, body: () => [line('rs-kicker', say('Karakter kamu')), emblem(s, c, 208), line('rs-title', c.name), line('rs-note', c.desc), reasons(c)] },
    { kind: 'end', color: '#ff6a2b', stay: true, body: () => [flame(st.level, 128, { live: true, ignite: true }), line('rs-huge', st.days.toLocaleString(locale)), line('rs-title', say('hari beruntun')), line('rs-note', r.close),
      el('button.rs-play', { on: { click: () => { close(); playList(s.topSongs.slice(0, 50), 0, say('Kilas balik')); } } }, icon('play', { size: 17, fill: true }), say('Putar lagu-lagunya'))] },
  ];
}

let shutStory = null;
export function openRecap() {
  shutStory?.();
  const began = `${grain} ${offset}`, before = document.activeElement;
  let slides = [], i = 0, clock = null, paused = false, held = 0;
  const stage = el('div.recap-stage'), bars = el('div.recap-bars', { attrs: { 'aria-hidden': 'true' } });
  const pauseBtn = iconBtn('pause', say('Jeda'), () => pause(!paused));
  const turn = (label, step) => el('button', { tabIndex: -1, attrs: { 'aria-label': label }, on: {
    pointerdown: () => { held = performance.now(); if (!paused) clock?.pause(); },
    pointerleave: () => { if (held) { held = 0; if (!paused) clock?.play(); } },
    click: () => { const short = !held || performance.now() - held < 350; held = 0; if (short) show(i + step); else if (!paused) clock?.play(); }, // held down: it only waited
  } });
  const period = segmented(GRAINS, grain, v => { const was = [grain, offset]; grain = v; offset = 0; if (!load()) { [grain, offset] = was; openRecap(); } }, { cls: 'recap-period' });
  const card = el('div.recap-card', { tabIndex: -1, attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': say('Kilas balik') } }, stage,
    el('div.recap-nav', {}, turn(say('Sebelumnya'), -1), turn(say('Berikutnya'), 1)), bars,
    el('div.recap-top', {}, period, pauseBtn, iconBtn('x', say('Tutup'), () => close())));
  // A click must not take the focus, or the space bar would press that button again instead of pausing.
  const wrap = el('div.recap', { on: { mousedown: e => { e.preventDefault(); if (e.target === wrap) close(); } } }, card);

  function close() {
    clock?.cancel(); clock = null; shutStory = null;
    wrap.remove(); document.removeEventListener('keydown', key, true);
    if (began !== `${grain} ${offset}`) rerender(); // the page behind goes to the period picked here
    else if (before?.isConnected) before.focus({ preventScroll: true });
  }
  function pause(on) {
    paused = on;
    if (on) clock?.pause(); else if (clock?.playState === 'paused') clock.play();
    const label = on ? say('Lanjutkan') : say('Jeda');
    pauseBtn.replaceChildren(icon(on ? 'play' : 'pause', { fill: true }));
    pauseBtn.title = label; pauseBtn.setAttribute('aria-label', label);
    wrap.classList.toggle('paused', on);
  }
  function key(e) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key], onButton = e.target instanceof Element && e.target.closest('.recap button');
    if (e.key === 'Tab') {
      const all = [...card.querySelectorAll('button:not([tabindex="-1"])')], at = all.indexOf(document.activeElement);
      e.preventDefault(); all.at(e.shiftKey ? (at < 1 ? -1 : at - 1) : (at + 1) % all.length)?.focus();
    } else if (e.ctrlKey || e.altKey || e.metaKey) return;
    else if (e.key === 'Escape') close();
    else if (step) show(i + step);
    else if (e.code === 'Space' && !onButton) { e.preventDefault(); pause(!paused); }
    else return;
    e.stopPropagation();
  }
  function show(n) {
    if (n >= slides.length) { close(); return; }
    i = Math.max(0, n);
    const { kind, pic, color, back, body, ms = 6500, stay } = slides[i], old = [...stage.children];
    const slide = el('div.rs.' + kind, { style: `${color ? `--c:${color};` : ''}--pic:${picture(pic)}` }, back?.(), el('div.rs-body', {}, ...body().filter(Boolean)));
    [...slide.lastChild.children].forEach((k, at) => k.style.setProperty('--i', at));
    slide.append(line('rs-shade', ''));
    stage.append(slide);
    const gone = () => old.forEach(o => o.remove());
    if (moves() && old.length) slide.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' }).finished.then(gone, gone); else gone();
    clock?.cancel();
    [...bars.children].forEach((b, at) => { b.firstChild.style.transform = `scaleX(${at < i ? 1 : 0})`; });
    clock = bars.children[i].firstChild.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: ms, fill: 'forwards' });
    clock.onfinish = () => { if (!stay) show(i + 1); };
    if (paused) clock.pause();
  }
  /** Fills the card with the period now picked; false when nothing was played in it. */
  function load() {
    const r = rangeFor(), s = stats(r.from, r.to);
    if (!s.plays.length) { toast(say('Belum ada cukup lagu untuk kilas balik. Dengarkan beberapa lagu dulu.')); return false; }
    slides = slidesFor(r, s, close);
    bars.replaceChildren(...slides.map(() => el('i', {}, el('b'))));
    show(0);
    return true;
  }
  if (!load()) return;
  shutStory = close;
  document.body.append(wrap);
  document.addEventListener('keydown', key, true);
  card.focus({ preventScroll: true });
}
