// Streak ("Nyala" / HARI BERUNTUN): Home card + "Api kamu sekarang" sheet + "Tingkat api" gallery.
// Layout, flame ladder, progress ("N hari lagi menuju X"), stats and toggles.
// The flame artwork is drawn here as SVG.
import { state, setSetting, on, streak, recoverStreak, FLAMES, FLAME_AT } from './state.js';
import { el, icon, iconBtn, sheet, toggle, toast } from './ui.js';
import { say } from './i18n.js';
import { fx } from './perf.mjs';

const api = window.api;

// Per-level palette {glow, c1(top/light), c2(bottom/deep), edge} — the colours of "Tingkat api".
const FLAME_COLORS = [
  { glow: '#aab2be', c1: '#cfd6df', c2: '#6b7280', edge: '#9aa2ae' }, // 0 Redup (grey)
  { glow: '#ffbb00', c1: '#ffe463', c2: '#ff9500', edge: '#ffc62e' }, // 1 Lilin (amber)
  { glow: '#ff8f1a', c1: '#ffc457', c2: '#ff6a00', edge: '#ff8a1f' }, // 2 Pelita (orange)
  { glow: '#ff5a28', c1: '#ffb152', c2: '#df2a12', edge: '#ff4e1e' }, // 3 Obor (red-orange)
  { glow: '#ff3d8a', c1: '#ffc058', c2: '#ff4322', edge: '#ff3d8a' }, // 4 Api unggun (orange/pink)
  { glow: '#d23bff', c1: '#ff9ee0', c2: '#b61fd0', edge: '#e03bd6' }, // 5 Suar (magenta/purple)
  { glow: '#2fa8ff', c1: '#a6e8ff', c2: '#1560ff', edge: '#2f9bff' }, // 6 Api las (cyan/blue)
  { glow: '#39e0cf', c1: '#cba6ff', c2: '#6a21d6', edge: '#a855f7' }, // 7 Komet (violet/teal)
  { glow: '#ffd23a', c1: '#fff1aa', c2: '#ff9e00', edge: '#ffc21f' }, // 8 Matahari (gold)
  { glow: '#8e6bff', c1: '#ff9ee0', c2: '#5560ff', edge: '#b66bff' }, // 9 Galaksi (cosmic)
];
// Silhouettes grow in complexity with the streak: teardrop -> two tongues -> three jagged tongues.
const SIL_SIMPLE = 'M50 10 C61 32 80 46 80 76 C80 99 66 115 50 115 C34 115 20 99 20 76 C20 48 40 42 44 20 C46 15 47 12 50 10 Z';
const SIL_TWO = 'M46 10 C52 30 58 38 60 44 C66 36 72 30 78 26 C82 44 84 60 82 78 C79 100 66 115 50 115 C34 115 20 99 20 76 C20 50 38 44 42 24 C44 18 45 14 46 10 Z';
const SIL_THREE = 'M50 8 C54 22 58 34 62 44 C66 36 70 30 74 26 C78 34 82 44 84 54 C88 78 72 116 50 116 C28 116 12 78 16 54 C18 44 22 34 26 26 C30 30 34 36 38 44 C42 34 46 22 50 8 Z';
const F_INNER = 'M50 44 C63 58 69 80 61 98 C56 108 44 108 39 98 C31 80 37 58 50 44 Z';
const F_CORE = 'M50 60 C59 70 64 84 58 96 C54 104 46 104 42 96 C36 84 41 70 50 60 Z';
const silFor = lv => lv <= 1 ? SIL_SIMPLE : lv <= 3 ? SIL_TWO : SIL_THREE;
const SPARKS = [[74, 30], [28, 40], [66, 20], [36, 24], [82, 48], [20, 54]];

let flameN = 0;
/** Standalone SVG markup for a flame — grows bigger and more elaborate with the streak. */
function flameMarkup(lv, size, { anim = false } = {}) {
  const c = FLAME_COLORS[lv] ?? FLAME_COLORS[0];
  const id = 'fl' + (++flameN);
  const cls = anim ? ' live' + (state.settings.streakMotion ? ' anim' : '') : '';
  const scale = (0.78 + lv * 0.026).toFixed(3);        // flame grows with the streak
  const gr = +(52 + lv * 1.4).toFixed(1);              // glow widens higher up
  const nsp = Math.min(6, 1 + Math.round(lv / 1.5));   // more embers higher up
  const r = (1.8 + lv * 0.12).toFixed(1);
  const sparks = SPARKS.slice(0, nsp).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c.c1}"/>`).join('');
  const ring = lv >= 8 ? `<circle cx="50" cy="66" r="47" fill="none" stroke="${c.glow}" stroke-width="2.2" opacity=".45"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 128" width="${size}" height="${Math.round(size * 1.28)}" class="flame-svg${cls}" aria-hidden="true">
      <defs>
        <radialGradient id="${id}g" cx="50%" cy="52%" r="58%">
          <stop offset="0%" stop-color="${c.glow}" stop-opacity=".92"/>
          <stop offset="52%" stop-color="${c.glow}" stop-opacity=".3"/>
          <stop offset="100%" stop-color="${c.glow}" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${c.c1}"/><stop offset="100%" stop-color="${c.c2}"/></linearGradient>
        <linearGradient id="${id}i" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${c.c1}" stop-opacity=".95"/><stop offset="100%" stop-color="#fff" stop-opacity=".96"/></linearGradient>
      </defs>
      <ellipse cx="50" cy="66" rx="${gr}" ry="${gr + 4}" fill="url(#${id}g)"/>${ring}
      <g transform="translate(50 70) scale(${scale}) translate(-50 -70)">
        <path d="${silFor(lv)}" fill="url(#${id}b)" stroke="${c.edge}" stroke-width="2.4"/>
        <path d="${F_INNER}" fill="url(#${id}i)" opacity=".92"/>
        <path d="${F_CORE}" fill="#fff"/>${sparks}
      </g>
    </svg>`;
}

/** A glowing flame element (own artwork), for the DOM. */
function flameSvg(lv, size, opts = {}) {
  const wrap = el('span.flame', {});
  wrap.innerHTML = flameMarkup(lv, size, opts);
  return wrap;
}

/** The same flame as an <img>, so it can be painted onto the share canvas. */
function flameImage(lv, px) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(flameMarkup(lv, px));
  });
}

/** Progress toward the next flame level (by streak days): "N hari lagi menuju X". */
function nextInfo(st) {
  const lv = st.level;
  if (lv >= FLAME_AT.length - 1) return null;
  const cur = FLAME_AT[lv], next = FLAME_AT[lv + 1];
  const pct = Math.max(5, Math.min(100, Math.round((st.days - cur) / (next - cur) * 100)));
  return { name: FLAMES[lv + 1], daysLeft: Math.max(1, next - st.days), pct };
}

const stat = (value, label) =>
  el('div.sh-stat', {}, el('b', { textContent: value }), el('small', { textContent: label }));

/** The streak's place on the Home page, empty when the card is switched off. */
export const streakSlot = () => el('div.streak-slot', {}, state.settings.streakOnHome ? streakCard() : null);

// Both switches show at once, also on the Home page behind the sheet.
on('settings', k => {
  if (k === 'streakOnHome') document.querySelector('.streak-slot')?.replaceWith(streakSlot());
  if (k === 'streakMotion') for (const f of document.querySelectorAll('.flame-svg.live')) f.classList.toggle('anim', state.settings.streakMotion);
});

/** The streak card — taps open the detail sheet. */
function streakCard() {
  const st = streak();
  // Grey until today's minutes are in, with the bar showing how far along you are.
  const line = st.today ? say('Hari ini sudah terisi. Streak aman.')
    : st.recover.recoverable ? say`Dengarkan ${st.goal} menit hari ini untuk memulihkan streak (${st.todayMin}/${st.goal} menit)`
    : say`Dengarkan ${st.goal} menit hari ini agar api tidak padam (${st.todayMin}/${st.goal} menit)`;
  return el('div.streak.surface.streak-card', { attrs: { role: 'button', tabindex: '0' }, on: { click: openStreak, keydown: e => { if (e.key === 'Enter') openStreak(); } } },
    flameSvg(st.today ? st.level : 0, 64, { anim: st.today }),
    el('div.streak-main', {},
      el('span.streak-n', { textContent: String(st.days) }),
      el('span.streak-u', { textContent: say('hari beruntun') }),
      el('span.streak-lv', { textContent: line }),
      st.today ? null : el('div.streak-today', {}, el('i', { style: `width:${Math.min(100, st.todayMin / st.goal * 100)}%` }))),
    icon('chevron-right', { size: 22, cls: 'streak-go' }));
}

/** "Api kamu sekarang" — hero flame, level progress, stats, recovery and toggles. */
export function openStreak() {
  const s = sheet(say('Api kamu sekarang'), el('div'), { cls: 'sheet-streak' });
  const render = () => {
    const st = streak();
    const ni = nextInfo(st);
    const progress = ni
      ? el('div.streak-next', {},
          el('div.sn-label', { textContent: say`${ni.daysLeft} hari lagi menuju ${ni.name}` }),
          el('div.streak-track', {}, el('i', { style: `width:${ni.pct}%` })))
      : el('div.streak-next', {}, el('div.sn-label', { textContent: say('Tingkat api tertinggi tercapai \uD83C\uDF0C') }));

    const recover = st.recover.recoverable
      ? el('div.streak-recover-box', {},
          el('p.muted', { textContent: st.today
            ? say`Kemarin terlewat \u2014 pulihkan streak-mu (sisa ${st.recover.cap - st.recover.monthUsed} bulan ini).`
            : say`Kemarin terlewat. Dengarkan ${st.goal} menit hari ini untuk memulihkan streak (${st.todayMin}/${st.goal} menit).` }),
          el('button.pill.primary.streak-recover', { attrs: st.today ? {} : { disabled: 'true' },
            on: { click: () => { if (recoverStreak()) render(); } } },
            icon('flame', { size: 15 }), say('Pulihkan streak')))
      : null;

    s.body.replaceChildren(
      el('div.streak-hero', {},
        flameSvg(st.level, 88, { anim: true }),
        el('div.sh-text', {},
          el('span.sh-lv', { textContent: st.name }),
          el('span.sh-n', { textContent: String(st.days) }),
          el('span.sh-u', { textContent: say('hari beruntun') })),
        el('div.sh-actions', {},
          iconBtn('share', say('Kirim gambar streak'), openStreakShare),
          iconBtn('info', say('Tingkat api'), openFlameGallery))),
      progress,
      el('div.sh-stats', {},
        stat(String(st.best), say('Terpanjang')),
        stat(String(st.totalDays), say('Hari bermusik')),
        stat(`${st.recover.cap - st.recover.monthUsed}/${st.recover.cap}`, say('Pemulihan'))),
      recover ?? '',
      el('div.streak-toggles', {},
        toggle(say('Tampilkan streak di Beranda'), state.settings.streakOnHome, v => setSetting('streakOnHome', v)),
        toggle(say('Animasi streak'), state.settings.streakMotion, v => setSetting('streakMotion', v),
          fx.motion ? '' : say('Tidak bergerak selama Animasi halus mati di Performa'))));
  };
  render();
}

/** "Tingkat api" — the full flame ladder gallery (opened from the detail sheet's info button). */
export function openFlameGallery() {
  const st = streak();
  const grid = el('div.flame-gallery', {}, ...FLAMES.map((name, lv) => {
    const need = FLAME_AT[lv];
    const open = st.best >= need || st.days >= need;
    const cur = lv === st.level;
    return el('div.flame-cell' + (cur ? '.cur' : '') + (open ? '' : '.locked'), {},
      flameSvg(lv, 64),
      el('span.fc-name', { textContent: name }),
      el('span.fc-need', { textContent: need === 0 ? say('Awal') : say`${need} hari` }),
      cur ? el('span.fc-tag.cur-tag', {}, icon('check', { size: 13 }), el('span', { textContent: say('Api kamu sekarang') }))
        : open ? null
        : el('span.fc-tag', {}, icon('lock', { size: 12 }), el('span', { textContent: say`${Math.max(1, need - st.days)} hari lagi` })));
  }));
  sheet(say('Tingkat api'),
    el('div', {},
      el('p.muted.fc-sub', { textContent: say('Api berganti warna dan bentuk seiring streak bertambah.') }),
      grid),
    { cls: 'sheet-streak' });
}

// ---- "Kirim gambar streak" — a shareable poster ----
const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
const nextStr = st => { const ni = nextInfo(st); return ni ? say`${ni.daysLeft} hari lagi menuju ${ni.name}` : say('Tingkat api tertinggi tercapai'); };

function drawStreakPoster(g, W, H, st, flameImg) {
  const cx = W / 2;
  const col = FLAME_COLORS[st.level] ?? FLAME_COLORS[0];
  const F = "'Plus Jakarta Sans', 'Segoe UI', sans-serif";
  const sp = v => { try { g.letterSpacing = v; } catch { /* older engines */ } };
  // Cosmic background + warm glow behind the flame
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#171222'); bg.addColorStop(.55, '#0e0b15'); bg.addColorStop(1, '#09080e');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const rg = g.createRadialGradient(cx, 500, 0, cx, 500, W * 0.62);
  rg.addColorStop(0, hexA(col.glow, .33)); rg.addColorStop(1, hexA(col.glow, 0));
  g.fillStyle = rg; g.fillRect(0, 0, W, H);
  // Starfield (deterministic)
  let s = 1234567; const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  for (let i = 0; i < 74; i++) { g.globalAlpha = .12 + rnd() * .5; g.fillStyle = '#fff'; g.beginPath(); g.arc(rnd() * W, rnd() * H, rnd() * 2 + .6, 0, 7); g.fill(); }
  g.globalAlpha = 1; g.textAlign = 'center';
  // Title
  g.fillStyle = '#9aa2b2'; g.font = `700 30px ${F}`; g.textBaseline = 'alphabetic'; sp('6px');
  g.fillText(say('HARI BERUNTUN'), cx + 3, 150); sp('0px');
  // Level pill
  g.font = `700 34px ${F}`;
  const pw = g.measureText(st.name).width + 72, ph = 64, pxp = cx - pw / 2, py = 188;
  rr(g, pxp, py, pw, ph, ph / 2); g.fillStyle = hexA(col.c2, .22); g.fill();
  g.lineWidth = 2; g.strokeStyle = hexA(col.edge, .85); g.stroke();
  g.fillStyle = col.c1; g.textBaseline = 'middle'; g.fillText(st.name, cx, py + ph / 2 + 2);
  // Flame
  const fw = 360, fh = Math.round(fw * 1.28);
  if (flameImg) g.drawImage(flameImg, cx - fw / 2, 285, fw, fh);
  // Big day count
  g.textBaseline = 'alphabetic'; g.fillStyle = '#fff'; g.font = `800 210px ${F}`;
  g.fillText(String(st.days), cx, 960);
  g.fillStyle = '#9aa2b2'; g.font = `700 38px ${F}`; g.fillText(say('hari beruntun'), cx, 1016);
  // Stat chips
  const chW = 402, chH = 150, gap = 36, chY = 1076;
  const chip = (x, label, val) => {
    rr(g, x, chY, chW, chH, 28); g.fillStyle = 'rgba(255,255,255,.05)'; g.fill();
    g.lineWidth = 1.5; g.strokeStyle = 'rgba(255,255,255,.1)'; g.stroke();
    g.fillStyle = '#8b93a3'; g.font = `700 22px ${F}`; sp('2px'); g.fillText(label, x + chW / 2, chY + 54); sp('0px');
    g.fillStyle = '#fff'; g.font = `800 58px ${F}`; g.fillText(val, x + chW / 2, chY + 120);
  };
  chip(cx - chW - gap / 2, say('RUNTUTAN TERBAIK'), String(st.best));
  chip(cx + gap / 2, say('HARI BERMUSIK'), String(st.totalDays));
  // Mini flame ladder (current ringed, future greyed)
  const miY = 1332, n = FLAMES.length, step = 86, startX = cx - (n - 1) * step / 2;
  for (let lv = 0; lv < n; lv++) {
    const x = startX + lv * step, locked = lv > st.level, cc = FLAME_COLORS[lv];
    g.save(); g.translate(x, miY); g.scale(.34, .34); g.translate(-50, -64);
    g.fillStyle = locked ? 'rgba(150,160,175,.42)' : cc.c2; g.fill(new Path2D(silFor(lv)));
    g.fillStyle = locked ? 'rgba(210,215,225,.5)' : '#fff'; g.fill(new Path2D(F_CORE));
    g.restore();
    if (lv === st.level) { g.beginPath(); g.arc(x, miY - 5, 36, 0, 7); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); }
  }
  // Next-level line + branding
  g.fillStyle = '#8b93a3'; g.font = `500 28px ${F}`; g.fillText(nextStr(st), cx, 1414);
  g.fillStyle = '#fff'; g.font = `800 36px ${F}`; g.fillText('rythMe', cx, H - 72);
}

/** "Kirim gambar streak" — render the poster and let the user save it. */
export async function openStreakShare() {
  const st = streak();
  const W = 1080, H = 1620;
  const canvas = el('canvas'); canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const flameImg = await flameImage(st.level, 360).catch(() => null);
  drawStreakPoster(g, W, H, st, flameImg);

  async function saveImage() {
    const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
    const path = await api.file.save(say`streak-${st.days}-hari.png`, await blob.arrayBuffer(), [{ name: say('Gambar PNG'), extensions: ['png'] }]);
    if (path) toast(say('Gambar streak disimpan.'), { action: { label: say('Tampilkan'), run: () => api.file.show(path) } });
  }

  sheet(say('Kirim gambar streak'),
    el('div.streak-share', {},
      el('div.ss-preview', {}, canvas),
      el('button.pill.primary.ss-save', { on: { click: saveImage } }, icon('image', { size: 18 }), say('Simpan gambar'))),
    { cls: 'sheet-streak' });
}
