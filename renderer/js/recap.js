// Kilas balik: a hub page (grain tabs, hero, Momen timeline, Karakter kamu, Paling sering)
// plus the story slideshow ("Putar ceritanya").
import { state, streak } from './state.js';
import { playList } from './player.js';
import { el, icon, iconBtn, cover, toast, proxied, segmented } from './ui.js';
import { go, head, registerPage } from './views.js';
import { say } from './i18n.js';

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

function stats(from, to) {
  const plays = state.plays.filter(p => p.ts >= from && p.ts < to).sort((a, b) => a.ts - b.ts);
  const songs = new Map(), artists = new Map(), hours = new Array(24).fill(0), days = new Set();
  for (const p of plays) {
    const s = songs.get(p.id) ?? { ...p, count: 0, sec: 0, first: p.ts };
    s.count++; s.sec += p.sec; s.first = Math.min(s.first, p.ts); songs.set(p.id, s);
    artists.set(p.artist, (artists.get(p.artist) ?? 0) + p.sec);
    hours[new Date(p.ts).getHours()] += p.sec;
    days.add(new Date(p.ts).toDateString());
  }
  const topSongs = [...songs.values()].sort((a, b) => b.count - a.count || b.sec - a.sec);
  const topArtists = [...artists.entries()].sort((a, b) => b[1] - a[1]);
  const minutes = Math.round(plays.reduce((s, p) => s + p.sec, 0) / 60);
  const peak = hours.indexOf(Math.max(...hours));
  return { plays, songs, topSongs, topArtists, minutes, peak, distinctDays: days.size, opener: plays[0] ? songs.get(plays[0].id) : null };
}

const timeOfDay = h => (h < 5 ? say('larut malam') : h < 11 ? say('pagi hari') : h < 15 ? say('siang hari') : h < 19 ? say('sore hari') : say('malam hari'));

/** A listening personality from the period's patterns ("Karakter kamu"). */
function characterFor(s) {
  const night = s.peak >= 22 || s.peak < 5;
  const diverse = s.topArtists.length >= 12;
  const loyal = s.plays.length / Math.max(1, s.topSongs.length) >= 3;
  if (night) return { name: say('Si Burung Malam'), desc: say('Musikmu paling nyala saat larut.'), color: '#6d28d9', icon: 'moon' };
  if (diverse) return { name: say('Sang Penjelajah'), desc: say('Selera luas, selalu mencari yang baru.'), color: '#0ea5e9', icon: 'sparkles' };
  if (loyal) return { name: say('Si Setia'), desc: say('Lagu favorit diputar berulang-ulang.'), color: '#e11d48', icon: 'heart' };
  return { name: say('Sang Penikmat'), desc: say('Menikmati tiap lagu apa adanya.'), color: '#f59e0b', icon: 'flame' };
}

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
const ksStat = (v, l) => el('div.kh-stat', {}, el('b', { textContent: String(v) }), el('small', { textContent: l }));

function momentCard(mo) {
  return el('div.km-item', {},
    el('span.km-dot'),
    el('div.km-date', { textContent: fmtDate(mo.date) }),
    el('div.km-card', {},
      cover(mo.t.thumb, 'km-cover', { full: true }),
      el('div.km-meta', {},
        el('span.km-tag', { textContent: mo.tag }),
        el('div.km-title', { textContent: mo.t.title }),
        el('div.km-sub.muted', { textContent: mo.sub }))));
}

function palingSering(s) {
  const listBox = el('div');
  const toggle = segmented([['lagu', say('Lagu')], ['artis', say('Artis##many')]], palingTab, v => { palingTab = v; fill(); }, { cls: 'ks-toggle' });
  function fill() {
    const songs = palingTab === 'lagu';
    const items = songs ? s.topSongs.slice(0, 5) : s.topArtists.slice(0, 5);
    const max = Math.max(1, ...items.map(it => songs ? it.sec : it[1]));
    listBox.replaceChildren(el('ol.ks-list' + (songs ? '' : '.ks-artists'), {}, ...items.map((it, i) => {
      const sec = songs ? it.sec : it[1];
      const name = songs ? it.title : (it[0] || say('Tidak diketahui'));
      const sub = songs ? say`${it.count}× · ${Math.round(sec / 60)} mnt` : say`${Math.round(sec / 60)} mnt`;
      return el('li.ks-row', {},
        el('span.ks-rank', { textContent: String(i + 1) }),
        songs ? cover(it.thumb, 'ks-cover') : el('div.ks-art', { textContent: (name[0] || '?').toUpperCase() }),
        el('div.ks-meta', {}, el('div.ks-title', { textContent: name }), el('div.ks-sub.muted', { textContent: sub }),
          el('div.ks-bar', {}, el('i', { style: `width:${Math.round(sec / max * 100)}%` }))));
    })));
  }
  fill();
  return el('section.kilas-sec', {},
    el('div.ks-head', {}, el('h2', { textContent: say('Paling sering') }),
      el('button.kilas-link', { textContent: say('Putar semua'), on: { click: () => playList(s.topSongs.slice(0, 50), 0, say('Kilas balik')) } })),
    toggle, listBox,
    el('button.pill.ks-play', { on: { click: () => playList(s.topSongs.slice(0, 50), 0, say('Kilas balik')) } },
      icon('play', { size: 16, fill: true }), say('Putar lagu-lagunya')));
}

function kilasPage() {
  const st = streak();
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
    if (!s.plays.length) { content.replaceChildren(el('p.empty', { textContent: grain === 'semua' ? say('Putar lagu untuk memulai.') : say('Belum ada musik di rentang ini.') })); return; }

    const hero = el('div.kilas-hero', {},
      el('div.kh-top', {},
        el('div.kh-id', {}, el('span.kh-kicker', { textContent: say('KILAS BALIK') }), el('span.kh-sub', { textContent: r.label })),
        el('span.kh-streak', {}, icon('flame', { size: 14, fill: true }), String(st.days))),
      el('div.kh-min', { textContent: String(s.minutes) }),
      el('div.kh-min-l', { textContent: say('MENIT DIDENGAR') }),
      el('div.kh-stats', {}, ksStat(s.topSongs.length, say('lagu')), ksStat(s.topArtists.length, say('artis')), ksStat(s.distinctDays, say('hari ada musik'))),
      el('button.pill.kh-play', { on: { click: () => openRecap() } }, icon('play', { size: 16, fill: true }), say('Putar ceritanya')));

    const moments = momentsFor(s);
    const momenSec = moments.length ? el('section.kilas-sec', {}, el('h2', { textContent: say('Momen') }), el('div.kilas-timeline', {}, ...moments.map(momentCard))) : null;

    const c = characterFor(s);
    const karakter = el('section.kilas-sec', {},
      el('div.kilas-char', {},
        el('span.kc-label', { textContent: say('KARAKTER KAMU') }),
        el('div.kc-emblem', { style: `background:radial-gradient(120% 120% at 50% 30%, ${c.color}, ${c.color}aa)` }, icon(c.icon, { size: 44, fill: true })),
        el('div.kc-name', { textContent: c.name }),
        el('div.kc-desc.muted', { textContent: c.desc })));

    content.replaceChildren(...[hero, momenSec, karakter, palingSering(s)].filter(Boolean));
  }
  paint();
  return [head(say('Kilas balik'), shareBtn), tabs, stepperWrap, content];
}

registerPage('kilas', kilasPage);
export const openKilas = () => go('kilas');

// ---- Story slideshow ("Putar ceritanya") -----------------------------------------------------
export function openRecap() {
  const r = rangeFor();
  const s = stats(r.from, r.to);
  if (!s.plays.length) { toast(say('Belum ada cukup lagu untuk kilas balik. Dengarkan beberapa lagu dulu.')); return; }
  const st = streak();
  const top = s.topSongs[0];
  const c = characterFor(s);
  const perDay = Math.max(1, Math.round(s.minutes / Math.max(1, s.distinctDays)));
  const txt = (t, st2) => el('div', { style: st2, textContent: t });

  const slides = [
    { bg: s.opener?.thumb ?? top.thumb, body: () => [txt(say('Kilas balik'), 'opacity:.8;font-weight:700;letter-spacing:.08em'), txt(r.label, 'font-size:26px;font-weight:800;margin-top:-4px'), cover(s.opener?.thumb ?? top.thumb), txt(r.opener, 'opacity:.85'), txt(s.opener?.title ?? top.title, 'font-size:26px;font-weight:800')] },
    { bg: top.thumb, body: () => [txt(say('MENIT DIDENGAR'), 'opacity:.8;font-weight:700;letter-spacing:.08em'), el('div.big', { textContent: String(s.minutes) }), txt(say`${s.plays.length} kali putar · ${s.topSongs.length} lagu`, 'opacity:.8'), txt(say`Kira-kira ${perDay} menit tiap hari`, 'opacity:.7')] },
    { bg: top.thumb, body: () => [txt(say('Lagu andalan'), 'opacity:.8;font-weight:700'), cover(top.thumb, '', { full: true }), txt(top.title, 'font-size:28px;font-weight:800'), txt(top.artist, 'opacity:.8'), el('span.pill', { style: 'background:rgba(255,255,255,.2);color:#fff', textContent: say`Diputar ${top.count} kali` })] },
    { bg: s.topSongs[1]?.thumb ?? top.thumb, body: () => [txt(say('Lima lagu teratas'), 'font-size:24px;font-weight:800'), el('ol', {}, ...s.topSongs.slice(0, 5).map(t => el('li', {}, cover(t.thumb), el('div', {}, el('div', { textContent: t.title }), el('small', { style: 'opacity:.7', textContent: `${t.artist} · ${t.count}×` })))))] },
    { bg: top.thumb, body: () => [txt(say('Artis andalan'), 'font-size:24px;font-weight:800'), el('ol', {}, ...s.topArtists.slice(0, 5).map(([a, sec]) => el('li', {}, el('div', {}, el('div', { textContent: a || say('Tidak diketahui') }), el('small', { style: 'opacity:.7', textContent: say`${Math.round(sec / 60)} menit` })))))] },
    { bg: top.thumb, body: () => [txt(say('Kamu paling sering dengar di'), 'opacity:.8;font-weight:600'), el('div.big', { style: 'font-size:48px', textContent: timeOfDay(s.peak) }), txt(say`sekitar pukul ${String(s.peak).padStart(2, '0')}.00`, 'opacity:.8')] },
    { bg: top.thumb, body: () => [txt(say('KARAKTER KAMU'), 'opacity:.8;font-weight:700;letter-spacing:.08em'), el('div', { style: `width:96px;height:96px;border-radius:50%;display:grid;place-items:center;background:radial-gradient(120% 120% at 50% 30%, ${c.color}, ${c.color}aa)` }, icon(c.icon, { size: 48, fill: true })), txt(c.name, 'font-size:30px;font-weight:800'), txt(c.desc, 'opacity:.85')] },
    { bg: top.thumb, body: () => [el('div', { style: 'width:86px;height:86px;border-radius:26px;display:grid;place-items:center;background:linear-gradient(160deg,#ffb347,#ff5f45)' }, icon('flame', { size: 44, fill: true })), el('div.big', { textContent: String(st.days) }), txt(say('hari beruntun'), 'font-size:22px;font-weight:700'), txt(r.close, 'opacity:.85'),
      el('button.pill', { style: 'background:#fff;color:#000', on: { click: e => { e.stopPropagation(); close(); playList(s.topSongs.slice(0, 50), 0, say('Kilas balik')); } } }, icon('play', { size: 16 }), say('Putar lagu-lagunya'))] },
  ];

  let i = 0, timer = null;
  const bg = el('div.recap-bg');
  const bars = el('div.recap-bars', {}, ...slides.map(() => el('i', {}, el('b'))));
  const body = el('div.recap-body');
  const grainSwitch = segmented(GRAINS, grain, v => { grain = v; offset = 0; close(); openRecap(); }, { cls: 'recap-period' });
  grainSwitch.style.cssText = 'position:relative;z-index:2;margin:10px 60px 0 16px;background:rgba(255,255,255,.15)';
  const card = el('div.recap-card', {}, bg, bars, grainSwitch, body,
    el('div.recap-nav', {}, el('button', { attrs: { 'aria-label': say('Sebelumnya') }, on: { click: () => show(i - 1) } }), el('button', { attrs: { 'aria-label': say('Berikutnya') }, on: { click: () => show(i + 1) } })),
    iconBtn('x', say('Tutup'), () => close(), { cls: 'recap-close' }));
  const wrap = el('div.recap', { on: { mousedown: e => { if (e.target === wrap) close(); } } }, card);
  document.body.append(wrap);
  const key = e => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') show(i + 1); else if (e.key === 'ArrowLeft') show(i - 1); };
  document.addEventListener('keydown', key);
  function close() { clearInterval(timer); wrap.remove(); document.removeEventListener('keydown', key); }
  function show(n) {
    if (n >= slides.length) { close(); return; }
    i = Math.max(0, n);
    bg.style.backgroundImage = `url("${proxied(slides[i].bg)}")`;
    body.replaceChildren(...slides[i].body());
    [...bars.children].forEach((b, k) => { b.firstChild.style.transition = 'none'; b.firstChild.style.width = k < i ? '100%' : '0'; });
    requestAnimationFrame(() => { const b = bars.children[i].firstChild; b.style.transition = 'width 6s linear'; b.style.width = '100%'; });
    clearInterval(timer);
    timer = setInterval(() => show(i + 1), 6000);
  }
  show(0);
}
