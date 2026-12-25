// The streak's flame, drawn on a canvas. A flame is a few tongues that sway on their own, painted in layers from the
// outer colour to a hot core, with licks that tear off the tip and embers that rise. Every level has its own colours,
// number of tongues and something of its own: a candle, a lamp, a torch, logs, sparks, a comet, rays, a galaxy.
import { state, on } from './state.js';
import { el } from './ui.js';
import { moves } from './motion.js';
import { onBeat, wake } from './beat.js';

/** Per level: glow, and the layers from the edge to the core. The colours of "Tingkat api". */
export const FLAME_COLORS = [
  { glow: '#8b95a5', layers: ['#565f6c', '#8a94a3', '#c9d0da'] },              // 0 Redup
  { glow: '#ffb020', layers: ['#ff8a00', '#ffc233', '#fff4cc'] },              // 1 Lilin
  { glow: '#ff8a1a', layers: ['#fb5f00', '#ffa11c', '#ffe08a', '#fffaea'] },   // 2 Pelita
  { glow: '#ff5320', layers: ['#dc220e', '#ff6418', '#ffb83a', '#fff5d6'] },   // 3 Obor
  { glow: '#ff3d6e', layers: ['#f3265f', '#ff5c2b', '#ffb23c', '#fff6da'] },   // 4 Api unggun
  { glow: '#e02fd0', layers: ['#a516d4', '#f0329a', '#ff93a8', '#fff2f3'] },   // 5 Suar
  { glow: '#2b96ff', layers: ['#1346f5', '#1f9dff', '#86e6ff', '#f5feff'] },   // 6 Api las
  { glow: '#7a5cff', layers: ['#5320cf', '#8f55ff', '#4fdcd6', '#effffc'] },   // 7 Komet
  { glow: '#ffb91f', layers: ['#ff7200', '#ffad00', '#ffe15f', '#fffdf0'] },   // 8 Matahari
  { glow: '#8a5bff', layers: ['#3a38f5', '#9a45ff', '#ff78cf', '#fff3fb'] },   // 9 Galaksi
];
// Tips from left to right: [place across the body -1..1, height 0..1].
const TIPS = {
  1: [[0, 1]],
  2: [[-.16, 1], [.62, .66]],
  3: [[-.68, .68], [0, 1], [.68, .76]],
  4: [[-.76, .6], [-.28, 1], [.3, .84], [.78, .62]],
  5: [[-.82, .54], [-.44, .8], [.02, 1], [.46, .83], [.82, .58]],
};
// Per level: tongues, half the width and the height (in the 100 x 128 drawing), speed, embers.
const LOOK = [
  [1, 18, 48, .55, 0], [1, 17, 66, .8, 1], [2, 23, 66, .9, 2], [3, 26, 74, 1.05, 4], [4, 31, 78, 1, 6],
  [5, 33, 90, 1.15, 7], [3, 24, 92, 1.7, 9], [3, 29, 90, 1.15, 5], [3, 31, 88, .9, 6], [5, 34, 92, .95, 7],
];
const BASE = [104, 96, 98, 96, 106, 114, 102, 112, 112, 114]; // where the flame stands, leaving room for what carries it
const PAD = 22, W = 100 + PAD * 2, H = 128 + PAD * 2, STILL = 2.35; // the glow needs room; the moment a still picture shows

const TAU = Math.PI * 2;
const rnd = n => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
const alpha = (hex, a) => hex + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0');

/** The outline of the flame at one moment. `at` places a point of the unit body (x -1..1, y 0..1 upwards) on the canvas. */
function outline(g, tips, at) {
  const curve = (...p) => g.bezierCurveTo(...p.flatMap(([x, y]) => at(x, y)));
  const last = tips.length - 1, [rx, rh] = tips[last], [lx, lh] = tips[0];
  g.beginPath();
  g.moveTo(...at(0, 0));
  curve([.56, 0], [1, .1], [1, .3]);
  curve([1, .3 + rh * .24], [rx + .2 * (1 - rx) + .1, rh * .74], [rx, rh]);
  for (let i = last; i > 0; i--) {
    const [ax, ah] = tips[i], [bx, bh] = tips[i - 1], gap = ax - bx, vx = (ax * ah + bx * bh) / (ah + bh), vy = Math.min(ah, bh) * .64;
    curve([ax - gap * .2, ah * .8], [vx + gap * .13, vy], [vx, vy]);
    curve([vx - gap * .13, vy], [bx + gap * .2, bh * .8], [bx, bh]);
  }
  curve([lx - .2 * (1 + lx) - .1, lh * .74], [-1, .3 + lh * .24], [-1, .3]);
  curve([-1, .1], [-.56, 0], [0, 0]);
  g.closePath();
}

const line = (g, colour, width, ...p) => { g.strokeStyle = colour; g.lineWidth = width; g.lineCap = 'round'; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[2], p[3]); g.stroke(); };
const dot = (g, x, y, r, colour) => { g.fillStyle = colour; g.beginPath(); g.arc(x, y, Math.max(0, r), 0, TAU); g.fill(); };

/** What carries the flame, or turns around it. `front` is painted over the flame, the rest behind it. */
function extras(g, lv, t, c, front) {
  const y = BASE[lv];
  if (lv === 1 && !front) { // a candle
    const wax = g.createLinearGradient(38, 0, 62, 0);
    wax.addColorStop(0, '#fff3d6'); wax.addColorStop(.45, '#ffe2a8'); wax.addColorStop(1, '#d99a4a');
    g.fillStyle = wax; g.beginPath(); g.roundRect(38, y + 6, 24, 20, [5, 5, 3, 3]); g.fill();
    line(g, '#5b3a20', 2.2, 50, y + 7, 50, y - 5);
  } else if (lv === 2 && !front) { // an oil lamp
    g.fillStyle = '#b06a2c'; g.beginPath(); g.moveTo(26, y + 3); g.quadraticCurveTo(50, y + 9, 74, y + 3); g.quadraticCurveTo(70, y + 21, 50, y + 21); g.quadraticCurveTo(30, y + 21, 26, y + 3); g.fill();
    g.fillStyle = '#7c431a'; g.beginPath(); g.roundRect(40, y + 20, 20, 5, 2.5); g.fill();
    line(g, '#ffce8a', 1.6, 32, y + 7.5, 38, y + 14);
  } else if (lv === 3 && !front) { // a torch
    g.fillStyle = '#6b3b1e'; g.beginPath(); g.moveTo(43, y + 8); g.lineTo(57, y + 8); g.lineTo(53.5, y + 32); g.lineTo(46.5, y + 32); g.fill();
    g.fillStyle = '#a8662f'; g.beginPath(); g.roundRect(35, y - 1, 30, 10, 4); g.fill();
  } else if (lv === 4 && front) { // logs
    line(g, '#5a2f1c', 9, 27, y + 12, 73, y + 1); line(g, '#7d4526', 9, 27, y + 1, 73, y + 12);
    dot(g, 73, y + 12, 2.6, '#d08a50'); dot(g, 73, y + 1, 2.6, '#b8743f');
  } else if (lv === 6 && !front) { // a burner
    g.fillStyle = '#5d6b80'; g.beginPath(); g.moveTo(40, y + 1); g.lineTo(60, y + 1); g.lineTo(56, y + 22); g.lineTo(44, y + 22); g.fill();
    g.fillStyle = '#a9b8cc'; g.beginPath(); g.roundRect(37, y - 1, 26, 5, 2.5); g.fill();
  } else if (lv === 7) { // a comet on its way round
    const a = t * 1.5, tail = 22;
    for (let i = tail; i >= 0; i--) {
      const p = a - i * .055, s = Math.sin(p);
      if ((s > 0) !== front) continue;
      const k = 1 - i / tail;
      dot(g, 50 + Math.cos(p) * 49, 74 + s * 15 - Math.cos(p) * 13, .5 + 3 * k * k, i ? alpha('#7ff3ea', k * .8) : '#fff');
    }
  } else if (lv === 8 && !front) { // rays
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * TAU + t * .12, r = 47 + (i % 2 ? 0 : 5) + 2 * Math.sin(t * 1.7 + i * 2.1);
      line(g, alpha(i % 2 ? c.layers[2] : c.layers[1], .85), 3.4, 50 + Math.cos(a) * 41, 70 + Math.sin(a) * 41, 50 + Math.cos(a) * r, 70 + Math.sin(a) * r);
    }
  } else if (lv === 9) { // a ring of stars
    g.save(); g.translate(50, 76); g.rotate(-.24);
    g.strokeStyle = alpha('#c9a6ff', .5); g.lineWidth = 1.3; g.beginPath(); g.ellipse(0, 0, 52, 15, 0, front ? 0 : Math.PI, front ? Math.PI : TAU); g.stroke();
    ['#7fe9ff', '#ffd76a', '#ff8fd6', '#a7b6ff', '#9dffcf'].forEach((colour, i) => {
      const a = t * .55 + i * TAU / 5, s = Math.sin(a);
      if ((s > 0) === front) { dot(g, Math.cos(a) * 52, s * 15, 4.4 + s, alpha(colour, .3)); dot(g, Math.cos(a) * 52, s * 15, 2.3 + s * .5, colour); }
    });
    g.restore();
    if (!front) for (let i = 0; i < 9; i++) dot(g, 4 + rnd(i) * 92, 6 + rnd(i + 40) * 58, .7 + rnd(i + 9) * .8, alpha('#ffffff', .25 + .6 * Math.abs(Math.sin(t * .9 + i * 1.9))));
  }
}

/** Paints one moment of a flame in the 100 x 128 drawing. grow: how much of it has caught; flare: 1 right after a gust, then 0. */
export function paintFlame(g, lv, t, { grow = 1, flare = 0 } = {}) {
  const c = FLAME_COLORS[lv], [count, wide, tall, speed, embers] = LOOK[lv], base = BASE[lv], s = t * speed;
  const width = wide * (.55 + .45 * grow) * (1 + flare * .06), height = tall * grow * (1 + flare * .16), mid = base - tall * .42;
  g.save();
  // The light around it breathes.
  const r = Math.min(70, (tall * .5 + wide * .62) * (1 + .03 * Math.sin(s * 2.3) + flare * .1)), halo = g.createRadialGradient(50, mid, 0, 50, mid, r);
  const power = (lv ? .62 : .3) * grow * (1 + flare * .4) + .05 * Math.sin(s * 3.1);
  halo.addColorStop(0, alpha(c.glow, power)); halo.addColorStop(.45, alpha(c.glow, power * .42)); halo.addColorStop(.75, alpha(c.glow, power * .12)); halo.addColorStop(1, alpha(c.glow, 0));
  g.fillStyle = halo; g.fillRect(50 - r, mid - r, r * 2, r * 2);
  extras(g, lv, t, c, false);

  // A wave runs up the flame, stronger towards the tips. The inner layers follow a little later.
  const n = c.layers.length, sway = (y, late) => y ** 1.5 * (.15 * Math.sin(s * 3.2 - y * 3.4 - late) + .07 * Math.sin(s * 5.3 - y * 5 - late * 1.6 + 1.3));
  const lively = (i, late) => 1 + .07 * Math.sin(s * (4.1 + i * .83) + i * 2.4 - late) + .05 * Math.sin(s * (7.3 - i * .6) + i * 4.1 - late);
  for (let j = 0; j < n; j++) {
    const k = [1, .76, .52, .3][j + (n === 3 && j === 2 ? 1 : 0)], late = j * .55, low = base - height * .035 * j;
    const tips = TIPS[j < 2 ? count : 1].map(([x, h], i) => [x + .06 * Math.sin(s * (2.6 + i * .7) + i * 1.9 - late), h * lively(i, late)]);
    outline(g, tips, (x, y) => [50 + (x * (1 - .1 * j / n) + sway(y, late) * (1 + j * .25)) * width * k, low - y * height * k]);
    const heat = g.createLinearGradient(0, low - height * k, 0, low);
    heat.addColorStop(0, c.layers[j]); heat.addColorStop(.42, c.layers[j]); heat.addColorStop(1, c.layers[Math.min(n - 1, j + 1)]);
    g.fillStyle = heat; g.fill();
  }

  // Licks tear off the highest tip and burn out on their way up.
  if (lv > 2 && grow > .9) for (let i = 0; i < 2; i++) {
    const u = (s * .62 + i * .5) % 1, size = 7.5 * (1 - u) * Math.min(1, u * 5), high = [...TIPS[count]].sort((a, b) => b[1] - a[1])[0][0];
    const x = 50 + (high + sway(1.05, 0) + .1 * Math.sin(s * 3 + i * 4)) * width, y = base - height * (1.0 + u * .24);
    if (size < .8) continue;
    g.fillStyle = alpha(c.layers[u < .5 ? 1 : 0], 1 - u * u);
    g.beginPath(); g.moveTo(x, y - size * 1.5); g.quadraticCurveTo(x + size * .75, y, x, y + size * .5); g.quadraticCurveTo(x - size * .75, y, x, y - size * 1.5); g.fill();
  }
  // Embers. A burner throws them to the sides; elsewhere they drift up.
  for (let i = 0; i < embers * (grow > .6); i++) {
    const life = s / (1.5 + rnd(i) * 1.3) + rnd(i + 20), u = life % 1, seed = Math.floor(life) * 7 + i, side = rnd(seed) * 2 - 1, fade = Math.sin(Math.PI * Math.min(1, u * 1.1));
    const x = lv === 6 ? 50 + side * (14 + 52 * u) : 50 + side * wide * (.75 + u * .55) + 3 * Math.sin(s * 3 + i * 2);
    const y = lv === 6 ? base - 14 - 46 * rnd(seed + 3) * u + 44 * u * u : base - tall * (.28 + u * (.75 + .3 * rnd(seed + 5)));
    dot(g, x, y, (1.1 + rnd(seed + 9) * 1.1) * (1 - u * .5), alpha(c.layers[Math.min(2, n - 2)], fade));
  }
  // A gust throws a handful at once.
  if (flare > 0) for (let i = 0; i < 14; i++) {
    const u = 1 - flare, a = -Math.PI / 2 + (rnd(i + 60) - .5) * 2.7, far = (30 + rnd(i + 80) * 34) * (1 - (1 - u) ** 3);
    dot(g, 50 + Math.cos(a) * far, mid + Math.sin(a) * far, 2.2 * flare, alpha(c.layers[i % 2 + 1], flare));
  }
  extras(g, lv, t, c, true);
  g.restore();
}

/** A flame on another picture: its 100 x 128 drawing with the top left corner at (x, y). */
export function flameOn(g, lv, x, y, width) {
  g.save(); g.translate(x, y); g.scale(width / 100, width / 100); paintFlame(g, lv, STILL); g.restore();
}

// ---- On the page ------------------------------------------------------------------------------
const CATCH = 720, GUST = 1100;
const shown = new Set(); // on screen and meant to move
const lively = () => state.settings.streakMotion && moves();
const covered = f => { const top = [...document.querySelectorAll('.overlay')].at(-1); return document.body.classList.contains('away') || (top && !top.contains(f.canvas)); };
const settle = u => 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2; // overshoots a little

function draw(f, now) {
  const { canvas, lv, size } = f, scale = size / 100 * devicePixelRatio, w = Math.round(W * scale), h = Math.round(H * scale), g = canvas.getContext('2d');
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
  g.setTransform(scale, 0, 0, scale, PAD * scale, PAD * scale);
  if (now == null) { paintFlame(g, lv, STILL); return; }
  f.born ??= now;
  paintFlame(g, lv, STILL + (now - f.born) / 1000, { grow: f.ignite ? settle(Math.min(1, (now - f.born) / CATCH)) : 1, flare: f.gust ? Math.max(0, 1 - (now - f.gust) / GUST) : 0 });
}
onBeat(now => {
  if (!shown.size || !lively()) return;
  let drew = false;
  for (const f of shown) if (!covered(f)) { draw(f, now); drew = true; }
  return drew;
});
const eyes = new IntersectionObserver(seen => {
  for (const { target, isIntersecting } of seen) if (isIntersecting && target.flame.live) shown.add(target.flame); else shown.delete(target.flame);
  wake();
});
// Both switches show at once.
const still = () => { if (lively()) wake(); else for (const f of shown) draw(f); };
on('settings', k => { if (k === 'streakMotion') still(); });
on('perf', still);

/** A flame for the page. live: it burns; ignite: it catches fire first. Has burn(on) and flare(). */
export function flame(lv, size, { live = false, ignite = false } = {}) {
  const canvas = el('canvas', { style: `width:${size * W / 100}px;height:${size * H / 100}px;margin:${-size * PAD / 100}px` });
  const f = canvas.flame = { canvas, lv, size, live, ignite: ignite && lively() };
  const node = el('span.flame', { attrs: { 'aria-hidden': 'true' } }, canvas);
  if (!f.ignite) draw(f);
  eyes.observe(canvas);
  node.burn = on => { f.live = on; if (on) { f.born = null; shown.add(f); wake(); } else { shown.delete(f); draw(f); } };
  node.flare = () => { if (lively()) { f.gust = performance.now(); wake(); } };
  return node;
}
