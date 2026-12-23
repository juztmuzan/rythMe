// The film: a song about the app, played by the app. Three rings of light, the capsules of the logo, lead from scene to
// scene: they are the play button, then the logo, then the three glass panels of rythMe, and at the end the logo again.
//
//  0–6   Press play and the dark lights up      the ring, the press, the M
//  6–10  (the drop)                             the M opens into the app
// 10–16  Every word lands right on time         the lyrics up close, then their four looks
// 16–22  The room turns the colour of the song  ambient mode, a new cover with every bell
// 22–28  Bend it, slow it, make it mine         the sound page; the music really does what the picture shows
// 28–34  Then send a little light along         lyric cards and posters
// 34–45  (the hook, the last chord)             everything else, back into the M
const fs = require('fs'), path = require('path');
const { M } = require('./engine.js');

const UI = path.join(__dirname, '../../dist/promo/ui'), COVERS = path.join(UI, 'covers');
const json = f => JSON.parse(fs.readFileSync(path.join(UI, f), 'utf8')), ui = f => path.join(UI, f);
const score = JSON.parse(fs.readFileSync(path.join(__dirname, '../score.json'), 'utf8')).words.map(w => ({ ...w, t: w.beat / 2, d: w.beats / 2 }));
const L = json('layers.json'), AMB = json('ambient.json'), SONGS = json('songs.json'), cover = f => path.join(COVERS, f), coverOf = n => cover(SONGS.find(s => s[0].startsWith(n))[1]);

// ---- Time ------------------------------------------------------------------------------------------------------
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, k) => a + (b - a) * k, mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const smooth = k => k * k * k * (k * (k * 6 - 15) + 10), out = k => 1 - (1 - k) ** 4, expo = k => (k >= 1 ? 1 : 1 - 2 ** (-10 * k)), into = k => k * k * k;
const inout = k => (k < .5 ? 16 * k ** 5 : 1 - (-2 * k + 2) ** 5 / 2);
/** Arrives with a small overshoot, like something that has weight. */
const spring = (k, bounce = .5) => (k <= 0 ? 0 : k >= 1 ? 1 : 1 - Math.exp(-6.5 * k) * Math.cos(k * 9 * bounce) * (1 - k ** 6));
const KICKS = [2, 3, 4, 4.5, 5, 5.25, 5.5, ...Array.from({ length: 32 }, (_, i) => 6 + i / 2), 22, 22.5, 23, 24, 25.5, 26, 27, ...Array.from({ length: 20 }, (_, i) => 28 + i / 2), 38];
const beat = (t, fall = 7) => { let k = -9; for (const b of KICKS) if (b <= t) k = b; return Math.exp(-(t - k) * fall); };
const after = (t, a, fall = 5) => (t < a ? 0 : Math.exp(-(t - a) * fall));
/** Smooth path through keys [time, numbers]; it keeps its speed through every key. */
function along(keys, t) {
  if (t <= keys[0][0]) return keys[0][1]; const n = keys.length; if (t >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 0; while (t >= keys[i + 1][0]) i++;
  const [t1, a] = keys[i], [t2, b] = keys[i + 1], h = t2 - t1, s = (t - t1) / h, p = keys[i - 1], q = keys[i + 2];
  return a.map((v, j) => { const m1 = p ? (b[j] - p[1][j]) / (t2 - p[0]) * h : 0, m2 = q ? (q[1][j] - v) / (q[0] - t1) * h : 0;
    return (2 * s ** 3 - 3 * s * s + 1) * v + (s ** 3 - 2 * s * s + s) * m1 + (3 * s * s - 2 * s ** 3) * b[j] + (s ** 3 - s * s) * m2; });
}
const rand = i => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// ---- The three rings --------------------------------------------------------------------------------------------
const c4 = (r, g, b, a = 1) => [r / 255, g / 255, b / 255, a];
const STOPS = [
  { stops: [c4(255, 240, 216), c4(255, 157, 107), c4(255, 79, 139), c4(255, 79, 139, .55)], at: [0, .22, .62, 1] },
  { stops: [c4(255, 255, 255), c4(211, 184, 255), c4(122, 91, 255), c4(106, 77, 255, .5)], at: [0, .24, .7, 1] },
  { stops: [c4(232, 251, 255), c4(125, 227, 255), c4(63, 123, 255), c4(63, 123, 255, .55)], at: [0, .22, .62, 1] },
];
const ORANGE = [1, .56, .36], PINK = [1, .31, .545], VIOLET = [.48, .36, 1], LILAC = [.83, .72, 1], CYAN = [.49, .89, 1], BLUE = [.25, .48, 1], PEACH = [1, .88, .745];
const RAYS = [mix(ORANGE, PINK, .45), mix(VIOLET, LILAC, .35), mix(BLUE, CYAN, .4)];
const HOME = [[-1.617, 0, 0, 2.367, 4.4], [0, .717, .02, 2.367, 2.967], [1.617, 0, 0, 2.367, 4.4]], EDGE = .217, DARK = [.034, .032, .047, 1];
const px = (x, y) => [(x - 800) / 100, (450 - y) / 100], rect = (r, z = 0) => [...px(r.x + r.width / 2, r.y + r.height / 2), z, r.width / 100, r.height / 100];

/** The logo, `s` times its size; `lit` is the strength of each ring. */
function logo(f, { s = 1, at = [0, 0, 0], lit = [1, 1, 1], arc = [1, 1, 1], head = [0, 0, 0], headW = .001, spread = 1, alpha = 1, glow = .42, fill = 1, width = 1 }) {
  for (const i of [0, 2, 1]) {
    const [x, y, z, w, h] = HOME[i]; if (lit[i] <= .001 && !fill) continue;
    f.ring(M.at(at[0] + x * s * spread, at[1] + y * s, at[2] + z, 0, 0, 0, s), w, h, { ...STOPS[i], width: EDGE * width, glow, gain: Math.min(1, lit[i] * 1.2), base: lit[i], arc: arc[i], head: head[i], headW, alpha, fill: i === 1 ? [...DARK.slice(0, 3).map(v => v * fill * Math.min(1, lit[i])), fill] : [0, 0, 0, 0] });
  }
}

// ---- Things that appear in several scenes -------------------------------------------------------------------------
const DUST = Array.from({ length: 520 }, (_, i) => [rand(i) * 34 - 17, rand(i + .3) * 20 - 10, rand(i + .7) * 40 - 26, rand(i + .9)]);
const buffer = new Float32Array(DUST.length * 4);
function dust(f, t, color, power, { pull = 0, rush = 0, size = 1 } = {}) {
  DUST.forEach(([x, y, z, r], i) => { const k = 1 - pull; let zz = z + rush; zz = ((zz + 26) % 40 + 40) % 40 - 26;
    buffer.set([(x + Math.sin(t * .3 + i) * .5) * k, (y + Math.cos(t * .23 + i * 2) * .5) * k, zz * (1 - pull * .6), r], i * 4); });
  f.dust(buffer, [...color, power], size);
}
/** Draws on the picture itself: 1 is half its height, 0,0 the middle. */
function flat(f, draw) { const c = f.common, l = f.lens, a = f.H / f.W, [ox, oy] = f.jitter; f.common = { ...c, uVP: new Float32Array([a, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, ox * 2 / f.W, oy * 2 / f.H, 0, 1]), uLens: [0, 1, 1] }; draw(); f.common = c; f.lens = l; }
function type(f, str, x, y, size, { align = 0, alpha = 1, gain = 1, weight = 700, fill, z = 0, ry = 0, rx = 0, rz = 0, color = [1, 1, 1, 1], track, add } = {}) {
  const tx = f.text(str, { weight, track }), h = size * tx.h / tx.em, w = h * tx.w / tx.h, pad = size * .12;
  f.quad(M.at(x + (align === 0 ? 0 : align < 0 ? w / 2 - pad : pad - w / 2), y, z, rx, ry, rz), w, h, { tex: tx, alpha, gain, fill, color, add }); return w - pad * 2;
}
const widthOf = (f, str, size, o = {}) => { const t = f.text(str, { weight: 700, ...o }); return size * t.w / t.em - size * .24; };
/** What the scene shows, named quietly in the corner. */
function caption(f, t, from, to, str, right = false) {
  const a = smooth(seg(t, from, from + .45)) * (1 - smooth(seg(t, to - .35, to))); if (a <= .001) return; const s = (1 - out(seg(t, from, from + .7))) * .05, wide = widthOf(f, str, .05, { weight: 600, track: -.01 }), X = right ? f.W / f.H - .16 - wide - .066 : -f.W / f.H + .13;
  flat(f, () => { f.quad(M.at(X + (wide + .066) / 2 + .012, -.84, 0), wide + .15, .104, { color: [.02, .018, .03, .78], radius: .052, alpha: a });
    for (const [i, x] of [[0, 0], [2, .026], [1, .013]]) f.ring(M.at(X + x, -.84 + (i === 1 ? .006 : 0), 0), .019, i === 1 ? .024 : .036, { ...STOPS[i], width: .0032, glow: .008, fill: [0, 0, 0, i === 1 ? .8 * a : 0], alpha: a, arc: seg(t, from, from + .6) * 1.05 });
    type(f, str, X + .066 + s, -.84, .05, { align: -1, alpha: a * .92, weight: 600, track: -.01 }); });
}
function wave(f, t, { y = 0, z = 0, from = -14, to = 14, n = 260, amp = 1, bend = () => 0, color, phase = 0, freq = 1, wide = .05, gain = 1, ripple = .6 }) {
  const pts = []; for (let i = 0; i < n; i++) { const x = lerp(from, to, i / (n - 1)), e = Math.exp(-((x / to) ** 2) * 2.2), u = x * freq;
    pts.push([x, y + bend(x) + amp * e * (Math.sin(u * 1.3 + t * 3.1 + phase) * .5 + Math.sin(u * 2.9 - t * 4.7 + phase * 2) * .28 * ripple + Math.sin(u * 6.1 + t * 7.3) * .12 * ripple), z, e * .9 + .1]); }
  f.line(pts, color, { wide, gain, core: .2 });
}
let orbPicture;
function orb(f, m, r, gain = 1, alpha = 1) {
  if (!orbPicture) { const c = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }), x = c.getContext('2d'), g = x.createRadialGradient(200, 170, 20, 256, 256, 256); g.addColorStop(0, '#fff6ea'); g.addColorStop(.45, '#ffc79e'); g.addColorStop(.85, '#ff9a6b'); g.addColorStop(1, '#ff7d86'); x.fillStyle = g; x.fillRect(0, 0, 512, 512); orbPicture = f.upload(c); }
  f.quad(m, r * 2, r * 2, { tex: orbPicture, radius: r, gain, alpha, rim: [1, .9, .8, .5 * gain], edge: r * .05 });
}

// ---- 0–6: the press ----------------------------------------------------------------------------------------------
let playPicture;
function press(f, t) {
  const push = smooth(seg(t, 1.86, 1.99)) - spring(seg(t, 2, 2.7)), burst = after(t, 2, 3), breath = smooth(seg(t, 5.5, 5.97)), hold = seg(t, 4, 6);
  const [ex, ey, ez] = along([[0, [-1.5, 1.35, 2.7]], [1.1, [-.55, .95, 4.6]], [2, [0, .717, 6.6]], [3.1, [-2.6, .5, 11.8]], [4.4, [3.4, -1.1, 12.2]], [5.6, [.6, -.2, 11.0]], [5.9, [0, -.1, 10.4]], [6, [0, 0, 10.2]]], t), [tx, ty] = along([[0, [-.75, 1.7]], [1.1, [-.2, .95]], [2, [0, .717]], [3.3, [0, -.3]], [6, [0, -.1]]], t);
  f.camera({ eye: [ex, ey, ez], to: [tx, ty, 0], fov: 35, blur: lerp(.07, .02, seg(t, .4, 2.4)), roll: lerp(-.16, 0, smooth(seg(t, 0, 2))) });
  f.backdrop({ uA: ORANGE.map(v => v * .5), uB: BLUE.map(v => v * .55), uC: VIOLET.map(v => v * .5), uBase: [.012, .012, .02], uT: t, uPower: lerp(.0, .16, smooth(seg(t, 2, 4))) + hold * .22 * (1 - breath) + burst * .2, uBeat: beat(t) });
  dust(f, t, mix(LILAC, PEACH, .4), .10 + .5 * seg(t, 2, 4) * (1 - breath), { pull: into(seg(t, 4.4, 6)) * .85 });
  // The wave of the press, running out.
  for (const [d, k] of [[0, 1], [.11, .5]]) { const q = seg(t, 2 + d, 3.5 + d), R = 2.4 + out(q) * 17; if (q > 0 && q < 1) f.ring(M.at(0, .717, -.4), R, R * 1.12, { ...STOPS[1], width: .02 + .1 * (1 - q), glow: .3, gain: (1 - q) ** 2 * 1.3 * k }); }
  const L1 = [spring(seg(t, 2.5, 3.5)), 0, spring(seg(t, 3, 4))], shake = hold ** 2 * .02 * Math.sin(t * 90) * (1 - breath), flicker = 1 + .16 * Math.sin(t * 37) * hold;
  const spin = t < 2 ? .5 + .11 * t : t * .5 + into(seg(t, 4, 6)) * 2.5, s = 1 - .10 * breath + push * -.05 + shake, dim = 1 - .93 * breath;
  for (const i of [0, 2]) { const k = L1[i], [x, y, , w, h] = HOME[i]; if (k <= 0) continue; const flare = after(t, i ? 3 : 2.5, 3.2);
    f.ring(M.at(x * k * s, lerp(.717, y, k) * s, -.02, 0, 0, 0, s), w, lerp(2.967, h, k), { ...STOPS[i], width: EDGE, glow: .42 + .2 * flare, base: (.9 + flare * 1.3 + hold * .25 * flicker) * dim, head: i ? 1 - spin : spin, headW: .07, arc: seg(t, i ? 3 : 2.5, (i ? 3 : 2.5) + .5) * 1.1 }); }
  const wake = smooth(seg(t, .02, .5)), on = seg(t, 2, 2.35);
  f.ring(M.at(0, .717 * s, .02, 0, 0, 0, s), HOME[1][3], HOME[1][4], { ...STOPS[1], width: EDGE, glow: .42 + .3 * burst, fill: DARK, base: (lerp(.05, .1, wake) + on * .85 + burst * 1.6 + hold * .25 * flicker) * dim, head: t < 2 ? .02 + .075 * t : spin + .3, headW: lerp(.085, .06, on), arc: t < 2 ? lerp(.08, 1.1, smooth(seg(t, 0, 1.9))) : 1.1 });
  if (!playPicture) { const c = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }), x = c.getContext('2d'); x.fillStyle = x.strokeStyle = '#fff'; x.lineJoin = 'round'; x.lineWidth = 60; x.beginPath(); x.moveTo(170, 120); x.lineTo(170, 392); x.lineTo(402, 256); x.closePath(); x.fill(); x.stroke(); playPicture = f.upload(c); }
  const seen = smooth(seg(t, .5, 1.2)) * (1 - smooth(seg(t, 2.15, 2.75)));
  f.quad(M.at(.03, .717, .06, 0, 0, 0, 1 - .16 * smooth(seg(t, 1.86, 1.99)) + burst * .12 * (t > 2)), .95, .95, { tex: playPicture, alpha: seen * (.42 + .58 * smooth(seg(t, 1.5, 2))), gain: 1 + burst * 3 });
  words(f, t, 1, -.70);
  return { fade: smooth(seg(t, 0, .35)), flash: after(t, 2, 14) * .05, bloom: .16 + .1 * burst, streak: .05 + .25 * burst + .05 * hold };
}
/** A sung line in the picture: every word comes with its note and stays, a little quieter. */
function words(f, t, line, y, size = .115) {
  flat(f, () => { const list = score.filter(w => w.line === line), gap = size * .27, sizes = list.map(w => widthOf(f, w.text, size)), all = sizes.reduce((a, b) => a + b, 0) + gap * (list.length - 1), end = list.at(-1); let x = -all / 2;
    const gone = 1 - smooth(seg(t, end.t + end.d - .1, end.t + end.d + .2));
    list.forEach((w, i) => { const k = seg(t, w.t - .05, w.t + .5), now = after(t, w.t, 2.4); const wait = smooth(seg(t, list[0].t - .3, list[0].t + .4)) * .13; type(f, w.text, x + sizes[i] / 2, y, size, { alpha: Math.max(wait, out(k) * lerp(.62, 1, clamp(now * 2 + (t < w.t + w.d ? 1 : 0)))) * gone, gain: 1 + (t >= w.t) * now * .8 }); x += sizes[i] + gap; }); });
}

// ---- 6–16: the app, the words, their looks -------------------------------------------------------------------------
const PANELS = [['side', 1.5, .24, 0], ['bar', 3.0, .38, 1], ['np', 2.1, .24, 2]];
const ROWS = [[0, 106], [106, 238], [238, 414], [414, 612], [612, 880]];
const FLY = SONGS.map(([, src], i) => { const slot = L.covers[i]; return { src: slot?.src ?? src, slot, a: i * 2.4, at: 5.98 + i * .09 }; });
const DECK = [16.5, 21.6, 26.7, 31.8], LOOKS = [['lines', 'Lines', ORANGE, 0], ['chat', 'Chat', [.24, .8, .74], 2], ['story', 'Dynamic', PINK, 1], ['type', 'Typewriter', [.98, .76, .3], 0]];
function app(f, t) {
  const open = 1 - inout(seg(t, 6.75, 8.9)), pt = (x, y) => px(x, y);
  // The camera: thrown back by the drop, round the open app, into the lyrics, along the line, then from card to card.
  const word = [[10.0, 1262, 352], [10.5, 1318, 352], [11.25, 1392, 352], [12, 1462, 352], [12.5, 1512, 354], [12.85, 1300, 386], [13.5, 1262, 388], [14, 1262, 388]];
  const [wx, wy] = along(word.map(([a, x, y]) => [a, pt(x, y)]), t), near = [wx - 1.75 + .5 * Math.sin(t * .7), wy - .85, 3.0], z0 = PANELS[2][1] * open;
  const far = along([[6, [0, 0, 10.2, 0, -.1, 0]], [6.22, [-.9, .5, 17.5, 0, 0, 0]], [7.1, [-9.2, 3.3, 15.2, .2, .1, .8]], [8.3, [-3.8, 1.6, 15.0, .2, 0, .4]], [9.2, [2.6, .5, 13.2, 1.6, .1, .2]], [10.1, [6, .6, 6, 4.8, .6, 0]]], t);
  const k = smooth(seg(t, 9.15, 10.15)); let eye = mix(far.slice(0, 3), near, k), to = mix(far.slice(3), [wx + .30, wy - .05, 0], k), fov = 35;
  const back = smooth(seg(t, 13.1, 13.9)); eye = mix(eye, [wx + .4, wy - .5, 5.4], back);
  let x = DECK[0]; [14.5, 15, 15.5].forEach((b, i) => { x = lerp(x, DECK[i + 1], expo(seg(t, b - .06, b + .34))); });
  const whip = inout(seg(t, 13.72, 14.16)), wide = inout(seg(t, 15.62, 16.12)), drift = (t - 14) % .5;
  eye = mix(eye, [x - .9 + drift * .7, .35, 12.4], whip); to = mix(to, [x + .05, -.36, 0], whip); eye = mix(eye, [24.2, 1.2, 25], wide); to = mix(to, [24.2, .1, 0], wide);
  const jolt = after(t, 6, 5) * .16 + after(t, 11.25, 9) * .03; eye[0] += Math.sin(t * 61) * jolt; eye[1] += Math.sin(t * 73) * jolt;
  f.camera({ eye, to, fov, blur: lerp(lerp(.05, .10, k), .05, whip) * (1 - wide * .5), focus: Math.hypot(...eye.map((v, i) => v - [to[0], to[1], lerp(z0 * .3, 0, k)][i])), roll: lerp(.035 * Math.sin((t - 6) * 1.1), -.05 * k * (1 - back), k) });
  const warm = [[1, .42, .28], [.42, .2, .75], [.7, .16, .34]];
  f.backdrop({ uA: warm[0], uB: warm[1], uC: warm[2], uT: t, uPower: lerp(.27, .34, k) + after(t, 6, 3) * .5, uBeat: beat(t), uShift: [eye[0] * .02, 0] });
  dust(f, t, PEACH, .34, { rush: (t - 6) * 1.3 + out(seg(t, 6, 7.2)) * 12 });
  const seen = 1 - whip;
  if (t < 14.3) {
    // The page rises row by row; the covers fly in from everywhere and take their places.
    ROWS.forEach(([a, b], i) => { const q = seg(t, 6.34 + i * .1, 7.24 + i * .1), r = { x: L.view.x, y: L.view.y + a, width: L.view.width, height: b - a }, [X, Y, , w, h] = rect(r); f.quad(M.at(X, Y - (1 - out(q)) * 1.4, -(1 - out(q)) * 2.5 - open * .9, 0, 0, 0), w, h, { tex: f.image(ui('view.png')), uv: [0, a / L.view.height, 1, b / L.view.height], alpha: smooth(q) * seen }); });
    for (const [i, c] of FLY.entries()) { const q = seg(t, c.at, c.at + 1.35), e = inout(q); if (q <= 0) continue;
      if (c.slot) { const [X, Y, , w] = rect(c.slot), R = 10 * (1 - e), z = lerp(9, .04 - open * .9, e); if (t < 9.6) f.quad(M.at(X * e + Math.cos(c.a + e * 2) * R, Y * e + Math.sin(c.a + e * 2) * R * .55, z + Math.sin(e * 3.14) * 2, (1 - e) * 2.2 * Math.sin(c.a), (1 - e) * 3 * Math.cos(c.a), (1 - e) * 1.2), lerp(2.6, w, e), lerp(2.6, w, e), { tex: f.image(cover(c.src)), radius: lerp(.2, .08, e), rim: [1, 1, 1, .35 * (1 - e)], alpha: seen }); }
      else { const v = seg(t, c.at - .2, c.at + 1.9); f.quad(M.at(Math.cos(c.a) * (4 + v * 6), Math.sin(c.a) * (2.4 + v * 3), -14 + v * 34, Math.sin(c.a) * v * 2, Math.cos(c.a) * v * 2.5, v), 2.6, 2.6, { tex: f.image(cover(c.src)), radius: .2, rim: [1, 1, 1, .35], alpha: smooth(seg(v, 0, .15)) * (1 - smooth(seg(v, .85, 1))) }); } }
    f.grab();
    for (const [name, z, radius, i] of PANELS) {
      const q = seg(t, 6 + i * .03, 6.85 + i * .05), e = spring(q, .42), [X, Y, , W, H] = rect(L[name]), [x0, y0, , w0, h0] = HOME[i], g = smooth(seg(t, 6.16 + i * .05, 6.7 + i * .05)), Z = z * open * e + Math.sin(clamp(q) * 3.14) * 1.6, m = M.at(lerp(x0, X, e), lerp(y0, Y, e), Z), w = lerp(w0, W, e), h = lerp(h0, H, e), R = lerp(w0 / 2, radius, clamp(e));
      f.quad(m, w, h, { radius: R, glass: g * seen, alpha: 1 });
      f.quad(m, w, h, { tex: f.image(ui(name + '.png')), radius: R, alpha: g * seen, sheen: lerp(-.6, 1.9, seg(t, 6.6 + i * .12, 7.7 + i * .12)) });
      f.ring(m, w, h, { ...STOPS[i], radius: R, width: lerp(EDGE, .022, out(q)), glow: lerp(.5, .10, out(q)), gain: lerp(1.5, .62, out(q)) * seen, head: t * .28 + i * .33, headW: .10, base: .75 + .35 * beat(t), fill: i === 1 ? [...DARK.slice(0, 3).map(v => v * (1 - g)), 1 - g] : [0, 0, 0, 0] });
    }
    const [X, Y, , w, h] = rect(L.lyrics), a = smooth(seg(t, 6.4, 7.0)) * seen, tx = f.seq(UI, 'lines', t), Z = PANELS[2][1] * open;
    f.quad(M.at(X, Y, Z + .06), w, h, { tex: tx, lum: 1, alpha: a, gain: 1 + .35 * k });
  }
  if (t > 13.6) for (const [i, [name, label, c, r]] of LOOKS.entries()) {
    const T = 14 + i / 2, q = spring(seg(t, T - .22, T + .5), .4), hit = after(t, T, 5), m = M.at(DECK[i], -.05 + (1 - q) * -1.2, -(1 - q) * 3, 0, (i - 1.5) * -.05 + .10 * Math.sin(t * .8 + i) + (1 - q) * .7, 0), clip = { lines: 10.95 + (t - 14), chat: 11.35 + (t - 14.5), story: 11.6 + (t - 15), type: 10.6 + (t - 15.5) * 1.5 }[name];
    f.quad(m, 4.7, 6.0, { color: [...mix(c, [.05, .04, .08], .72), .96], radius: .42, alpha: q, sheen: lerp(-.6, 1.8, seg(t, T, T + .7)) });
    f.ring(m, 4.7, 6.0, { ...STOPS[r], stops: STOPS[r].stops.map(s => [...mix(s.slice(0, 3), c, .55), s[3]]), radius: .42, width: .035, glow: .16 + .3 * hit, base: .6 + hit * 1.4, head: t * .5, headW: .1, alpha: q });
    f.quad(M.mul(m, M.at(0, .15, .3)), 3.9, 5.54, { tex: f.seq(UI, name, clip, 'card'), lum: 1, alpha: q, gain: 1.15 });
    type(f, label, DECK[i], -3.62 - (1 - q) * .4, .36, { alpha: smooth(seg(t, T, T + .3)), z: .4, weight: 700 });
  }
  caption(f, t, 12.5, 13.8, 'Lyrics, word by word'); caption(f, t, 14.1, 15.9, 'Four ways to read them', true);
  return { flash: after(t, 6, 9) * .2, bloom: .17 + after(t, 6, 3) * .3, streak: .05 + after(t, 6, 4) * .5, split: .0015 + after(t, 6, 5) * .05 + .03 * whip * (1 - whip) * 4 };
}

// ---- 16–22: ambient mode ---------------------------------------------------------------------------------------------
const ROOMS = [['Lantern', 16, ORANGE], ['Tidepool', 17, [.24, .8, .74]], ['Marigold', 18, [.98, .76, .3]], ['Northbound', 19, [.3, .5, .95]], ['Afterglow', 20, PINK]];
const COVER = rect(AMB.cover), SUN = [COVER[0], COVER[1] + COVER[3] * (.5 - 300 / 640), COVER[3] * 170 / 640];
function room(f, t) {
  const go = inout(seg(t, 21.15, 22.0)), a = (t - 16) * .22;
  const eye = mix([Math.sin(a) * 3.4 - 1.6, .35 + .3 * Math.sin(t * .6), 15.9 - (t - 16) * .18], [SUN[0], SUN[1], SUN[2] * 1.02 / Math.tan(17.5 * Math.PI / 180) + .5], go), to = mix([.25, .1, 0], [SUN[0], SUN[1], .5], go);
  f.camera({ eye, to, fov: 35, blur: .05 * (1 - go), roll: .02 * Math.sin(t * .8) * (1 - go) });
  ROOMS.forEach(([name, T, c], i) => {
    if (t < T - .02 && i || (ROOMS[i + 1] && t > ROOMS[i + 1][1] + .75)) return;
    const low = name.toLowerCase(), q = seg(t, T, T + .7), R = into(q) * 18 + out(q) * 17, mid = [COVER[0], COVER[1], .5];
    if (i && q < 1) { const p = f.project(mid), e = f.project([mid[0] + R / 2, mid[1], mid[2]]); f.wipe = [p[0], p[1], Math.abs(e[0] - p[0]), .012]; }
    const zb = -9, H = 9 * (eye[2] - zb) / 14 * 1.34; f.quad(M.at(0, 0, zb), H * 16 / 9, H, { tex: f.seq(UI, 'back-' + low, t), gain: 1 + .14 * beat(t) });
    dust(f, t, mix(c, [1, 1, 1], .5), .4, { rush: t * .8 });
    const s = i ? spring(seg(t, T, T + 1), .45) : 1, turn = (1 - s) * -1.25 + .13 * Math.sin(t * .9), W = COVER[3], up = .06 * beat(t);
    for (let d = 5; d >= 0; d--) f.quad(M.at(COVER[0] - Math.sin(turn) * d * .035, COVER[1], .5 + up - Math.cos(turn) * d * .035, .02 * Math.sin(t), turn), W, W, { tex: f.image(coverOf(name)), radius: .12, gain: d ? .42 : 1, rim: d ? [0, 0, 0, 0] : [1, 1, 1, .4], sheen: d ? -2 : lerp(-.7, 2, seg(t, T + .1, T + .95)) });
    const p = rect(AMB.player, .25), r = rect(AMB.right, .7), A = 1 - seg(t, 21.3, 21.6);
    f.quad(M.at(p[0], p[1], p[2]), p[3], p[4], { tex: f.image(ui(`player-${low}.png`)), alpha: A });
    f.quad(M.at(r[0], r[1], r[2]), r[3], r[4], { tex: f.seq(UI, 'words-' + low, t), lum: 1, alpha: A, gain: 1.12 });
    if (i && q < 1) { f.wipe = [0, 0, -1, 0]; f.ring(M.at(...mid), R, R, { stops: [[1, 1, 1, 1], [...mix(c, [1, 1, 1], .5), 1], [...c, 1], [...c, .8]], width: .10 * (1 - q) + .02, glow: .4 * (1 - q) + .05, gain: 1.5 * (1 - q), head: t * 1.3, headW: .12 }); }
    f.wipe = [0, 0, -1, 0];
  });
  const s = smooth(seg(t, 21.55, 21.95)); if (s > 0) orb(f, M.at(SUN[0], SUN[1], .56), SUN[2], 1, s);
  caption(f, t, 16.7, 21.2, 'Ambient mode, in the colours of the cover', true);
  return { bloom: .15, flash: ROOMS.slice(1).reduce((n, r) => n + after(t, r[1], 9) * .06, 0), streak: .05 };
}

// ---- 22–28: the sound --------------------------------------------------------------------------------------------------
const TILES = ['bass', 'clear', 'hushed', 'concert', 'orbit', 'lo-fi', 'slowed', 'speed', 'nightcore'];
/** The music slows down like a tape from 23.25 to 24; so does the picture. */
const tape = t => { const u = seg(t, 23.25, 24) * .75; return Math.min(t, 23.25) + u - .72 * .75 * (u / .75) ** 2.2 / 2.2 + Math.max(0, t - 24); };
function sound(f, t) {
  const T = tape(t), arrive = inout(seg(t, 22, 22.45)), swing = inout(seg(t, 22.86, 23.3)), ring = inout(seg(t, 23.78, 24.35)), up = seg(t, 26, 28), breath = smooth(seg(t, 27.6, 27.97));
  const eye0 = mix([0, 0, 2.6], [-2.2, 3.0, 9.6], arrive), eye1 = [1.1 - (t - 23) * .9, .9, 7.4 - (t - 23) * .8], eye2 = [Math.sin(t * .5) * 1.2, 1.9 - up * 1.1, 9.9 - into(up) * 2.4];
  const eye = mix(mix(eye0, eye1, swing), eye2, ring), to = mix(mix(mix([0, 0, 0], [.2, .1, 0], arrive), [0, .25, 0], swing), [0, 0, 0], ring), hum = into(up) * .05 * (1 - breath);
  f.camera({ eye: [eye[0] + Math.sin(t * 83) * hum, eye[1] + Math.sin(t * 97) * hum, eye[2]], to, blur: .06 * arrive, focus: Math.hypot(...eye.map((v, i) => v - to[i])) - ring * 4.6, roll: ring * .07 * Math.sin(t * 1.57) });
  const cold = ring;
  f.backdrop({ uA: mix(ORANGE, VIOLET, cold).map(v => v * .9), uB: mix(PINK, BLUE, cold).map(v => v * .8), uC: mix(VIOLET, PINK, cold).map(v => v * .8), uT: T, uPower: (.3 + .25 * into(up)) * (1 - .85 * breath), uBeat: beat(t) });
  dust(f, T, mix(PEACH, CYAN, cold), .4, { rush: T * 1.4, pull: into(up) * .8 });
  const cut = Math.sin(Math.PI * clamp(t - 22, 0, 1)) ** 2, ox = lerp(0, lerp(-3.1, 3.1, cut), arrive), oy = .55 * Math.sin(cut * 2.6) - .1;
  // Three lines that show the sound: they lean where the point is, stretch when it slows, and close into circles.
  const flatten = 1 - ring, stretch = lerp(1.25, .42, seg(t, 23.2, 24));
  if (flatten > .001) RAYS.forEach((c, i) => wave(f, T, { y: 1.0 + (i - 1) * .75, z: -3.4 - i * .5, color: c, phase: i * 2.1, freq: stretch, amp: (.55 + .5 * beat(t)) * (1 + swing * .5), bend: x => 1.7 * Math.exp(-((x - ox * 1.7) ** 2) * .16) * (1 - swing) * arrive, gain: arrive * flatten * 1.1 }));
  const padA = (1 - swing) * arrive, m = M.at(0, -.55, 0, -.62, 0, 0);
  if (padA > .001) {
    f.grab();
    f.quad(m, 8.9, 3.0, { radius: .3, glass: .55 * padA, color: [.05, .025, .045, .62], rim: [1, .8, .7, .5], alpha: padA }); f.quad(M.mul(m, M.at(0, 0, .02)), 8.5, 2.6, { tex: f.image(ui('pad.png')), alpha: padA * .9, gain: 1.25 });
    const trail = []; for (let i = 0; i < 46; i++) { const u = t - i * .009, c = Math.sin(Math.PI * clamp(u - 22, 0, 1)) ** 2, X = lerp(0, lerp(-3.1, 3.1, c), inout(seg(u, 22, 22.45))), Y = .55 * Math.sin(c * 2.6) - .1; const v = M.mul(m, M.at(X, Y, .22)); trail.push([v[12], v[13], v[14], (1 - i / 46) ** 2]); }
    f.line(trail, ORANGE, { wide: .10, gain: padA * 1.2 });
  }
  if (swing < .999) {                                                                                    // the sun of the last cover, there from the very first frame
    const big = lerp(2.6 * Math.tan(17.5 * Math.PI / 180) / 1.02, .27, expo(seg(t, 22, 22.5))), o = M.mul(m, M.at(ox, oy, .25)); orb(f, M.at(lerp(0, o[12], arrive), lerp(0, o[13], arrive), lerp(0, o[14], arrive)), big, 1 + .5 * arrive, 1 - swing);
  }
  if (swing > .001 && ring < .999) {                                                                     // "slow it"
    const q = spring(seg(t, 22.9, 23.5), .4), hit = after(t, 23.02, 4), m = M.at(0, .3, lerp(-3, 1, q) + .0, -.06, .26 - (T - 23) * .3, .02, 1 - .05 * after(t, 23.0, 12));
    f.grab(); f.quad(m, 5.62, 1.52, { radius: .3, glass: .95, alpha: q * (1 - ring) }); f.quad(m, 5.62, 1.52, { tex: f.image(ui(t > 23.02 ? 'tile-slowed-on.png' : 'tile-slowed.png')), radius: .3, alpha: q * (1 - ring), rim: [1, .75, .6, .7 + hit * 2], gain: 1 + hit * .5, sheen: lerp(-.6, 1.8, seg(T, 23.02, 23.7)) });
  }
  if (ring > .001) {                                                                                     // "make it mine"
    const ticks = [24, 24.5, 25.5, 26, 26.5].reduce((n, b) => n + spring(seg(t, b - .1, b + .4), .3), 0), spin = (ticks - 2) * Math.PI * 2 / 9 + into(up) * 9, R = 4.9 * (1 - .78 * into(up)), list = TILES.map((n, i) => { const a = spin + (i - 4) * Math.PI * 2 / 9; return [Math.cos(a), a, n]; }).sort((a, b) => a[0] - b[0]);
    const circles = front => RAYS.forEach((c, i) => { const pts = [], r = (2.2 + i * .42) * (1 - .9 * into(up)) * ring; for (let j = 0; j <= 200; j++) { const a = j / 200 * Math.PI * 2, z = Math.cos(a) * r; pts.push([Math.sin(a) * r, .16 * (i - 1) + (.42 + .4 * beat(t)) * (Math.sin(a * 5 + t * 4 + i) * .6 + Math.sin(a * 11 - t * 6) * .3), z, (z > 0) === front ? 1 : 0]); } f.line(pts, c, { wide: .05, core: .2, gain: ring * (1 - breath) * 1.1 }); });
    // Three wide orbits, each with its light on the way round.
    const orbits = () => RAYS.forEach((c, i) => { const pts = [], r = (6.6 + i * .7) * (1 - .86 * into(up)) * ring, lean = .42 - i * .42; for (let j = 0; j <= 220; j++) { const a = j / 220 * Math.PI * 2, x = Math.sin(a) * r, z = Math.cos(a) * r, d = ((a / 6.2832 - t * (.32 + i * .07) - i / 3) % 1 + 1) % 1; pts.push([x * Math.cos(lean), x * Math.sin(lean) + z * .16, z * .8, .32 + 2 * d ** 6]); } f.line(pts, c, { wide: .045, core: .2, gain: ring * (1 - breath) }); });
    const tile = ([c, a, n]) => { const on = n === 'orbit' && t > 24.5, k = .5 + .5 * c, w = 3.3, h = n in { concert: 1, orbit: 1, 'lo-fi': 1 } ? .729 : .894, m = M.at(Math.sin(a) * R, .12 * Math.sin(a * 2 + t), Math.cos(a) * R, 0, a, 0, 1 + (on ? .14 * spring(seg(t, 24.7, 25.2)) : 0));
      const A = ring * (1 - smooth(seg(t, 27.1, 27.8))) * lerp(.25, 1, k); f.quad(m, w, h, { radius: .16, color: [.09, .075, .13, .82], alpha: A }); f.quad(m, w, h, { tex: f.image(ui(on ? 'tile-orbit-on.png' : `tile-${n}.png`)), radius: .16, alpha: A, gain: 1.1 + (on ? after(t, 24.75, 3) : 0), rim: on ? [1, .7, .55, 1.2] : [.8, .8, 1, .35] }); };
    orbits(); list.filter(x => x[0] <= 0).forEach(tile); circles(false); orb(f, M.at(0, 0, 0), (.62 + .12 * beat(t)) * ring * (1 - .6 * breath), 1.25 + into(up) * 1.5); circles(true); list.filter(x => x[0] > 0).forEach(tile);
  }
  caption(f, t, 22.4, 25.9, 'Ten sound styles, or shape your own', true);
  return { bloom: .17 + into(up) * .15, streak: .06 + into(up) * .2, split: .0015 + into(up) * .04, fade: 1 - .9 * smooth(seg(t, 27.72, 27.98)) };
}

// ---- 28–34: to share ----------------------------------------------------------------------------------------------------
const SHARE = [['card-0'], ['poster-1'], ['card-2'], ['poster-3'], ['card-1'], ['poster-0'], ['card-3'], ['poster-4'], ['card-4'], ['poster-2']];
const FAN = [['poster-3', -5.5, -.35, -1.6, .42], ['card-1', -2.95, -.05, -.5, .22], ['card-0', 0, .1, .7, 0], ['poster-0', 2.95, -.05, -.5, -.22], ['card-2', 5.5, -.35, -1.6, -.42]];
function share(f, t) {
  const settle = inout(seg(t, 31.2, 32.3)), leave = into(seg(t, 33.45, 34.02));
  const eye = [1.2 * Math.sin((t - 28) * .7) * (1 - leave), .2 + .2 * Math.sin(t), 13.4 - settle * 1.2 - (t - 32) * .35 * settle - leave * 11.2];
  const kick = after(t, 28, 5) * .2; eye[0] += Math.sin(t * 67) * kick; eye[1] += Math.sin(t * 79) * kick;
  f.camera({ eye, to: [eye[0] * .3, 0, 0], blur: .06, focus: lerp(13, 12.4 - settle, settle), roll: .10 * Math.sin((t - 28) * .9) * (1 - settle) });
  f.backdrop({ uA: [1, .5, .26], uB: [.95, .22, .46], uC: [.45, .2, .85], uT: t * 1.4, uPower: .60 + after(t, 28, 3.5) * .35, uBeat: beat(t), uBase: [.05, .025, .07] });
  dust(f, t, PEACH, .7, { rush: (t - 28) * (9 - settle * 6) });
  // The light they travel along.
  RAYS.forEach((c, i) => { const pts = []; for (let j = 0; j < 150; j++) { const z = 12 - j * .42, a = z * .16 + i * 2.09 - t * .9, r = 3.2 + 1.3 * Math.sin(z * .2 + i); pts.push([Math.cos(a) * r, Math.sin(a) * r * .62, z, smooth(seg(j, 0, 14)) * (1 - j / 150)]); } f.line(pts, c, { wide: .06, core: .2, gain: 1.1 * (1 - settle * .65) }); });
  const cards = near => SHARE.forEach(([n], i) => { const T = 28.02 + i * .27, v = (t - T) / 2.3; if (v <= 0 || v >= 1) return; const a = i * 2.4 + .4, e = v ** 1.4, r = 3.5 + e * 3.4, z = -20 + e * 34; if ((z > -1.5) !== near) return;
    f.quad(M.at(Math.cos(a) * r * 1.4, Math.sin(a) * r * .66, z, .25 * Math.sin(a + t), -.45 * Math.cos(a) + .3 * Math.sin(t * 1.4 + i), .16 * Math.sin(a * 2 + t)), 2.7, 4.8, { tex: f.image(ui(n + '.jpg')), radius: .2, rim: [1, .92, .85, .7], alpha: smooth(seg(v, 0, .16)), sheen: lerp(-1, 2.2, seg(v, .2, .9)) }); });
  cards(false);
  const say = [['Then', 28, 28.27], ['send', 28.25, 29.02], ['a little', 29, 29.98], ['light', 30, 30.74]];
  say.forEach(([s, a, b]) => { const k = seg(t, a - .03, a + .35), g = seg(t, b - .08, b + .16); if (k > 0 && g < 1) type(f, s, 0, 0, lerp(3.0, 2.6, out(k)) + (t - a) * .25 + into(g) * 5, { z: -1.5, alpha: out(k) * (1 - g), gain: 1 + after(t, a, 3) * (s === 'light' ? 1.7 : .8), weight: 800, track: -.035 }); });
  cards(true);
  const al = 30.75; if (t > al - .03) { const k = seg(t, al, al + .5), w = 'along', open = lerp(.2, 1.0, out(seg(t, al, 32.8))); [...w].forEach((c, i) => type(f, c, (i - 2) * 3.3 * (.55 + open * .55), lerp(0, .15, settle), 3.6, { z: -5 - settle * 1.5, alpha: out(k) * lerp(1, .55, settle), gain: 1 + after(t, al, 2.5), weight: 800 })); }
  [0, 4, 1, 3, 2].forEach(i => { const [n, x, y, z, ry] = FAN[i], k = spring(seg(t, 31.1 + Math.abs(i - 2) * .16, 32.35 + Math.abs(i - 2) * .16), .32); if (k <= 0) return; const up = .05 * Math.sin(t * 1.3 + i), big = i === 2 ? 1 : .94;
    const m = M.at(x * lerp(.1, 1, k), y - (1 - k) * 8 + up, z, (1 - k) * .8, ry + .05 * Math.sin(t + i), -x * .012, big); f.quad(M.mul(m, M.at(.12, -.2, -.25)), 3.25, 5.6, { color: [.05, .01, .05, .42], radius: .4 }); f.quad(m, 3.06, 5.44, { tex: f.image(ui(n + '.jpg')), radius: .22, rim: [1, .93, .88, .7], sheen: lerp(-.8, 2, seg(t, 32.2 + i * .12, 33.3 + i * .12)) }); });
  caption(f, t, 31.9, 33.8, 'Lyric cards and song posters, as pictures or video');
  return { flash: after(t, 28, 9) * .16, bloom: .16 + after(t, 28, 3) * .25 + after(t, 30, 3) * .12, streak: .05 + after(t, 28, 4) * .5 + after(t, 30, 3) * .3, split: .0015 + after(t, 28, 5) * .05 + leave * .05 };
}

// ---- 34–45: everything, and home -------------------------------------------------------------------------------------------
const PAGES = ['page-library', 'page-stats', 'amb-tidepool', 'page-poster', 'page-streak', 'full', 'page-you', 'amb-marigold', 'amb-northbound', 'page-share', 'page-liked', 'amb-afterglow'];
const SLOT = PAGES.map((_, i) => { const c = i % 4, r = i >> 2, x = (c - 1.5) * 8.5; return [x, (1 - r) * 4.85, Math.abs(c - 1.5) ** 2 * .75, -(c - 1.5) * .13]; });
function wall(f, t) {
  const stops = [1, 4, 6, 3], v = i => { const [x, y, z, ry] = SLOT[stops[i]]; return [x + (i % 2 ? -1.6 : 1.6), y + .5, z + 10.4, x + (i % 2 ? .3 : -.3), y - .05, z]; };
  let c = v(0); for (let i = 1; i < 4; i++) c = mix(c, v(i), inout(seg(t, 34 + i * .5 - .18 + (i > 1 ? (i - 1) * 0 : 0), 34 + i * .5 + .24)));
  c = mix(c, [-2.2, .7, 33, 0, 0, 0], inout(seg(t, 35.75, 36.7))); c[0] += (t - 36) * 2.0 * seg(t, 36, 36.8) * (1 - smooth(seg(t, 37, 37.9)));
  const fold = inout(seg(t, 36.95, 37.95)); c = mix(c, [0, -.35, 13.2, 0, -.55, 0], fold);
  f.camera({ eye: c.slice(0, 3), to: c.slice(3), blur: .06 * (1 - fold), roll: .03 * Math.sin(t * 2) * (1 - fold) });
  f.backdrop({ uA: ORANGE, uB: BLUE, uC: VIOLET, uT: t, uPower: .34 * (1 - fold * .5), uBeat: beat(t) }); dust(f, t, LILAC, .4, { rush: t * 2, pull: fold * .6 });
  const order = PAGES.map((p, i) => i).sort((a, b) => SLOT[a][2] - SLOT[b][2]);
  for (const i of order) { const [x, y, z, ry] = SLOT[i], col = i % 4, ringOf = col === 0 ? 0 : col === 3 ? 2 : 1, h = HOME[ringOf], q = inout(seg(t, 36.92 + (i % 5) * .05, 37.62 + (i % 5) * .05)), wave = after(t - (Math.abs(col - 1.5) + (i >> 2)) * .06, 36.5, 3) + after(t - (Math.abs(col - 1.5) + (i >> 2)) * .06, 36, 4), hit = stops.reduce((n, s, k) => n + (s === i ? after(t, 34 + k * .5, 3) : 0), 0);
    const W = lerp(8, h[3] * .8, q), H = lerp(4.5, h[4] * .85, q), m = M.at(lerp(x, h[0], q), lerp(y, h[1], q), lerp(z, .0, q) + Math.sin(q * 3.14) * 3, 0, ry * (1 - q) + Math.sin(q * 3.14) * 1.1 * (ringOf - 1 || .6), 0), A = 1 - smooth(seg(q, .6, .98));
    f.quad(m, W, H, { tex: f.image(ui(PAGES[i] + '.jpg')), radius: lerp(.22, h[3] / 2, q), alpha: A, gain: .86 + wave * .5 + hit * .35 + .06 * beat(t), rim: [.9, .88, 1, .5 + wave + hit], sheen: hit > .01 ? lerp(1.8, -.6, hit ** .6) : -2 }); }
  const lit = smooth(seg(t, 37.25, 37.95)); if (lit > 0) logo(f, { lit: [lit, lit, lit].map(v => v * 1.2), fill: lit, head: [t, -t, t * 1.1], headW: .08, spread: lerp(2.2, 1, inout(seg(t, 37.1, 37.95))), s: lerp(1.5, 1, lit) });
  caption(f, t, 34.05, 36.9, 'Your library, YouTube Music, statistics, a streak and more');
  return { bloom: .16, split: .0015 + .02 * fold };
}
function home(f, t) {
  const rise = smooth(seg(t, 38.55, 39.7)), end = seg(t, 42.4, 44.4), z = lerp(13.2, 14.6, out(seg(t, 38, 40))) - (t - 40) * .10 * seg(t, 40, 41);
  f.camera({ eye: [0, -.35, z], to: [0, -.55, 0], blur: .02 });
  const lit = [0, 1, 2].map(i => (1 + after(t, 38, 2.4) * .9 + after(t, 38.5 + [0, .5, 1][i], 2.6) * 1.5 + .06 * Math.sin(t * 1.7 + i * 2)) * (1 - smooth(seg(end, [.0, .55, .18][i], [.5, 1, .68][i]))));
  f.backdrop({ uA: ORANGE, uB: BLUE, uC: VIOLET, uBase: [.014, .013, .022], uT: t, uPower: (.17 + after(t, 38, 1.6) * .5) * (1 - end), uBeat: 0 }); dust(f, t, LILAC, .38 * (1 - end), { rush: t * .5 + out(seg(t, 38, 40)) * 10 });
  for (const [d, k] of [[0, 1], [.14, .5], [.3, .25]]) { const q = seg(t, 38 + d, 40 + d), R = 5 + out(q) * 26; if (q > 0 && q < 1) f.ring(M.at(0, .2, -1), R, R * .95, { ...STOPS[[1, 0, 2][Math.round(d * 7) % 3]], width: .03 + .14 * (1 - q), glow: .4, gain: (1 - q) ** 2 * 1.4 * k }); }
  const Y = lerp(0, 1.15, rise), s = lerp(1, .74, rise) * (1 + .05 * after(t, 38, 6)); logo(f, { at: [0, Y, 0], s, lit, head: [t * .3, .5 - t * .24, .2 + t * .27], headW: .05 });
  const name = 'rythMe', size = 1.42, W = [...name].map(c => widthOf(f, c, size, { weight: 700 })), gap = size * .012; let x = -(W.reduce((a, b) => a + b, 0) + gap * 5) / 2;
  [...name].forEach((c, i) => { const T = 38.95 + i * .075, k = seg(t, T, T + .7); if (k > 0) type(f, c, x + W[i] / 2, -1.92 - (1 - out(k)) * .55, size, { alpha: smooth(k) * (1 - smooth(seg(end, .2, .7))), gain: 1 + after(t, T + .1, 3) * 1.3, z: (1 - out(k)) * 1.6 }); x += W[i] + gap; });
  const say = (str, y, sz, T, a, weight) => { const k = seg(t, T, T + .8); type(f, str, 0, y - (1 - out(k)) * .16, sz, { alpha: smooth(k) * a * (1 - smooth(seg(end, .1, .55))), weight, track: -.01 }); };
  say('Every song has a light in it.', -3.0, .40, 40.0, .92, 500); say('Music player for Windows', -3.62, .27, 40.7, .55, 500);
  return { flash: after(t, 38, 9) * .14, bloom: .18 + after(t, 38, 3) * .14, streak: .06 + after(t, 38, 3) * .5, fade: 1 - smooth(seg(t, 44.1, 44.9)), split: .0015 + after(t, 38, 4) * .04 };
}

function scene(f, t) {
  if (t < 6) return press(f, t); if (t < 16) return app(f, t);
  if (t < 22) return room(f, t); if (t < 28) return sound(f, t); if (t < 34) return share(f, t); if (t < 38) return wall(f, t); return home(f, t);
}
module.exports = { scene };
