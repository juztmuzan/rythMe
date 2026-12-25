// Streak ("Nyala" / HARI BERUNTUN): Home card + "Api kamu sekarang" sheet + "Tingkat api" gallery.
// Layout, flame ladder, progress ("N hari lagi menuju X"), stats and toggles.
// The flame itself is drawn in flame.js.
import { state, setSetting, on, streak, recoverStreak, FLAMES, FLAME_AT } from './state.js';
import { el, icon, iconBtn, sheet, toggle, toast } from './ui.js';
import { flame, flameOn, FLAME_COLORS } from './flame.js';
import { moves, GLIDE } from './motion.js';
import { brandMark } from './studio.js';
import { say } from './i18n.js';
import { fx } from './perf.mjs';

const api = window.api;

/** Progress toward the next flame level (by streak days): "N hari lagi menuju X". */
function nextInfo(st) {
  const lv = st.level;
  if (lv >= FLAME_AT.length - 1) return null;
  const cur = FLAME_AT[lv], next = FLAME_AT[lv + 1];
  const pct = Math.max(5, Math.min(100, Math.round((st.days - cur) / (next - cur) * 100)));
  return { level: lv + 1, name: FLAMES[lv + 1], daysLeft: Math.max(1, next - st.days), pct };
}

const stat = (value, label) =>
  el('div.sh-stat', {}, el('b', { textContent: value }), el('small', { textContent: label }));

/** The streak's place on the Home page, empty when the card is switched off. */
export const streakSlot = () => el('div.streak-slot', {}, state.settings.streakOnHome ? streakCard() : null);

// Shows at once, also on the Home page behind the sheet.
on('settings', k => { if (k === 'streakOnHome') document.querySelector('.streak-slot')?.replaceWith(streakSlot()); });

/** Counts up to the number while the flame catches. */
function countUp(node, to) {
  node.textContent = String(to);
  if (to < 2 || !moves()) return;
  const began = performance.now(), ms = Math.min(900, 380 + to * 12);
  const step = now => {
    const u = Math.min(1, Math.max(0, now - began) / ms);
    node.textContent = String(Math.round(to * (1 - (1 - u) ** 3)));
    if (u < 1 && node.isConnected) requestAnimationFrame(step); else node.textContent = String(to);
  };
  requestAnimationFrame(step);
}

/** The streak card — taps open the detail sheet. */
function streakCard() {
  const st = streak();
  // Grey until today's minutes are in, with the bar showing how far along you are.
  const line = st.today ? say('Hari ini sudah terisi. Streak aman.')
    : st.recover.recoverable ? say`Dengarkan ${st.goal} menit hari ini untuk memulihkan streak (${st.todayMin}/${st.goal} menit)`
    : say`Dengarkan ${st.goal} menit hari ini agar api tidak padam (${st.todayMin}/${st.goal} menit)`;
  return el('div.streak.surface.streak-card', { style: `--flame:${FLAME_COLORS[st.today ? st.level : 0].glow}`, attrs: { role: 'button', tabindex: '0' }, on: { click: openStreak, keydown: e => { if (e.key === 'Enter') openStreak(); } } },
    flame(st.today ? st.level : 0, 64, { live: st.today }),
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
  const render = (first = false) => {
    const st = streak(), colours = FLAME_COLORS[st.level];
    const fire = flame(st.level, 104, { live: true, ignite: first }), days = el('span.sh-n', { textContent: String(st.days) });
    fire.addEventListener('click', fire.flare);
    const ni = nextInfo(st);
    const progress = ni
      ? el('div.streak-next', {},
          el('div.sn-label', {}, el('span', { textContent: say`${ni.daysLeft} hari lagi menuju ${ni.name}` }), flame(ni.level, 26)),
          el('div.streak-track', {}, el('i', { style: `width:${ni.pct}%;background:linear-gradient(90deg, ${colours.layers[0]}, ${colours.layers[2]})` })))
      : el('div.streak-next', {}, el('div.sn-label', { textContent: say('Tingkat api tertinggi tercapai \uD83C\uDF0C') }));

    const recover = st.recover.recoverable
      ? el('div.streak-recover-box', {},
          el('p.muted', { textContent: st.today
            ? say`Kemarin terlewat \u2014 pulihkan streak-mu (sisa ${st.recover.cap - st.recover.monthUsed} bulan ini).`
            : say`Kemarin terlewat. Dengarkan ${st.goal} menit hari ini untuk memulihkan streak (${st.todayMin}/${st.goal} menit).` }),
          el('button.pill.primary.streak-recover', { attrs: st.today ? {} : { disabled: 'true' },
            on: { click: () => { if (recoverStreak()) render().flare(); } } },
            icon('flame', { size: 15 }), say('Pulihkan streak')))
      : null;

    s.body.replaceChildren(
      el('div.streak-hero', { style: `--flame:${colours.glow}` },
        fire,
        el('div.sh-text', {},
          el('span.sh-lv', { textContent: st.name }),
          days,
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
    if (first) {
      countUp(days, st.days);
      if (moves()) s.body.querySelector('.streak-track i')?.animate([{ transform: 'translateX(-100%)' }, { transform: 'none' }], { duration: 1000, delay: 160, easing: GLIDE, fill: 'backwards' });
    }
    return fire;
  };
  render(true);
}

/** "Tingkat api" — the full flame ladder gallery (opened from the detail sheet's info button). */
export function openFlameGallery() {
  const st = streak();
  const grid = el('div.flame-gallery', {}, ...FLAMES.map((name, lv) => {
    const need = FLAME_AT[lv];
    const open = st.best >= need || st.days >= need;
    const cur = lv === st.level;
    const fire = flame(lv, 72, { live: cur });
    return el('div.flame-cell' + (cur ? '.cur' : '') + (open ? '' : '.locked'), {
      style: `--flame:${FLAME_COLORS[lv].glow}`,
      on: cur ? {} : { pointerenter: () => fire.burn(true), pointerleave: () => fire.burn(false) }, // the others burn under the pointer
    },
      fire,
      el('span.fc-name', { textContent: name }),
      el('span.fc-need', { textContent: need === 0 ? say('Awal') : say`${need} hari` }),
      cur ? el('span.fc-tag.cur-tag', {}, icon('check', { size: 13 }), el('span', { textContent: say('Api kamu sekarang') }))
        : open ? null
        : el('span.fc-tag', {}, icon('lock', { size: 12 }), el('span', { textContent: say`${Math.max(1, need - st.days)} hari lagi` })));
  }));
  if (moves()) [...grid.children].forEach((cell, i) => cell.animate([{ opacity: 0, transform: 'translateY(14px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: 60 + i * 32, easing: GLIDE, fill: 'backwards' }));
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

function drawStreakPoster(g, W, H, st) {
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
  rr(g, pxp, py, pw, ph, ph / 2); g.fillStyle = hexA(col.layers[0], .22); g.fill();
  g.lineWidth = 2; g.strokeStyle = hexA(col.layers[1], .85); g.stroke();
  g.fillStyle = col.layers[2]; g.textBaseline = 'middle'; g.fillText(st.name, cx, py + ph / 2 + 2);
  // Flame
  flameOn(g, st.level, cx - 190, 272, 380);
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
    const x = startX + lv * step;
    g.save();
    if (lv > st.level) { g.globalAlpha = .5; g.filter = 'grayscale(1)'; }
    flameOn(g, lv, x - 22, miY - 34, 44);
    g.restore();
    if (lv === st.level) { g.beginPath(); g.arc(x, miY - 4, 39, 0, 7); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); }
  }
  // Next-level line + branding
  g.fillStyle = '#8b93a3'; g.font = `500 28px ${F}`; g.fillText(nextStr(st), cx, 1414);
  brandMark(g, 2 * cx, H - 84, 52, '#fff');
}

/** "Kirim gambar streak" — render the poster and let the user save it. */
export async function openStreakShare() {
  const st = streak();
  const W = 1080, H = 1620;
  const canvas = el('canvas'); canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  drawStreakPoster(g, W, H, st);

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
