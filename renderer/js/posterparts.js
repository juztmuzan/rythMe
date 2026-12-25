// The song poster's ingredients: arrangements, kinds of glass, light, film, ready-made styles,
// and the pictures the graphics card puts together (ground, card faces, texts).
import { bars, capFont, coverFit, ellipsis, fontOf, fromHex, logo, luminance, newCanvas, rgba, roundRect, tone } from './studio.js';
import { corners } from './postergl.js';
import { clamp, fmt, iconPath } from './ui.js';
import { say } from './i18n.js';

export const SHAPES = { story: [1080, 1920], pin: [1080, 1620], feed: [1080, 1350], square: [1080, 1080], photo: [1440, 1080], wide: [1920, 1080] };
export const SHAPE_NAMES = [['story', 'Story · 9:16'], ['pin', 'Pin · 2:3'], ['feed', 'Feed · 4:5'], ['square', say('Kotak') + ' · 1:1'], ['photo', say('Foto') + ' · 4:3'], ['wide', say('Mendatar') + ' · 16:9']];
const EDGE = 60;

// ---- Arrangements ------------------------------------------------------------------------
export const LAYOUT_NAMES = [['lingkar', say('Lingkar')], ['tumpuk', say('Tumpuk')], ['utama', say('Utama')], ['pita', say('Pita')], ['tangga', say('Tangga')], ['rak', say('Rak')], ['kisi', say('Kisi')], ['korsel', say('Korsel')], ['menara', say('Menara')]];
const jitter = (seed, i) => { const v = Math.sin(seed * 127.1 + i * 311.7) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };
const cos = d => Math.cos(d * Math.PI / 180), sin = d => Math.sin(d * Math.PI / 180);
/** Where n cards go in a W x H picture: { x, y, w, roll, yaw, pitch, elev } each. */
export function arrange(name, n, W, H, { seed = 1, person = false, photo = false } = {}) {
  const inW = W - 2 * EDGE, inH = H - 2 * EDGE - 34, wide = W > H, cx = W / 2, cy = EDGE + inH / 2;
  const w = (a, b, max = 960) => clamp(Math.min(a, b / 1.5), 160, max), J = i => jitter(seed, i);
  const at = (x, y, wid, more = {}) => ({ x, y, w: wid, roll: 0, yaw: 0, pitch: 0, elev: 72, ...more });
  const list = Array.from({ length: n }, (_, i) => i);
  const make = {
    kisi() {
      let best = null;
      for (let c = 1; c <= n; c++) { const r = Math.ceil(n / c), size = Math.min((inW - 48 * (c - 1)) / c, (inH - 48 * (r - 1)) / r / 1.5); if (!best || size > best.size + 1) best = { c, r, size }; }
      const size = Math.min(best.size, inW * (n === 1 ? .72 : 1)), { c, r } = best, h = size * 1.5;
      return list.map(i => { const row = Math.floor(i / c), col = i % c, inRow = row === r - 1 ? n - c * (r - 1) : c; return at(cx + (col - (inRow - 1) / 2) * (size + 48), cy + (row - (r - 1) / 2) * (h + 48), size, { elev: (row + col) % 2 ? 72 : 48 }); });
    },
    rak() {
      const maxH = inH * (wide ? .8 : .5), own = (inW - 48 * (n - 1)) / n, side = own >= (wide ? 288 : 380), size = w(side ? own : inW / (n - (n - 1) / 3), maxH), step = side ? size + 48 : size * 2 / 3, h = size * 1.5;
      const y = wide || !photo ? cy : Math.min(H * 2 / 3 + 60, H - EDGE - 34 - h / 2);
      return list.map(i => { const k = i - (n - 1) / 2, m = Math.max(1, (n - 1) / 2); return at(cx + k * step, y, size, { yaw: n > 1 ? -30 * k / m : -12, elev: 48 * (1.5 + (n > 1 ? .5 * Math.abs(k) / m : 0)) }); });
    },
    menara() {
      const size = w(inW * (wide ? .42 : .44), inH / (n - .25 * (n - 1)) * 1.12), h = size * 1.5, step = n > 1 ? Math.min(h * .75, (inH - h) / (n - 1)) : 0, x = wide || !person ? cx : W - EDGE - size * .6;
      return list.map(i => at(x + (i % 2 ? 1 : -1) * size / (person ? 10 : 5), cy + (i - (n - 1) / 2) * step, size, { roll: (i % 2 ? 1 : -1) * 3, yaw: (i % 2 ? -1 : 1) * 8, elev: Math.min(192, (i / 2 + 1) * 48) }));
    },
    utama() {
      const hero = w(inW * (n === 1 ? .8 : .618), inH * .8), small = hero * 2 / 3;
      return list.map(i => {
        if (!i) return at(cx, cy, hero, { elev: 144 });
        const s = i % 2 ? 1 : -1, k = Math.ceil(i / 2), t = s * (hero / 2 + (k - .5) * small / 2) * .86;
        return at(cx + t, cy + (W >= H ? -small * k / 6 : s * (k % 2 ? 1 : -1) * small * .72), small, { roll: s * 6 * k, yaw: -s * 12, elev: 48 / k });
      });
    },
    lingkar() {
      if (n === 1) return [at(cx, cy, w(inW * .68, inH * .74), { roll: -4, yaw: 14, elev: 96 })];
      if (n >= 3 && !person) {
        const base = w(inW * 3 / 8, inH * (wide ? .5 : .4)), m = n - 1, start = m % 2 ? 270 : 270 + 180 / m;
        const rx = Math.min(inW / 2 - base * .46, base * 1.75), ry = inH / 2 - base * .7;
        return list.map(i => {
          if (!i) return at(cx, cy, base * 1.2, { roll: -1.5, elev: 144 });
          const a = start + (i - 1) * 360 / m, k = 1 / Math.max(Math.abs(cos(a)), Math.abs(sin(a))) ** .55, size = base * (sin(a) + 20) / 20 * (m > 5 ? .86 : .96);
          return at(cx + cos(a) * k * rx, cy + sin(a) * k * ry, size, { roll: 8 * cos(a) * sin(a) + J(i) * 3 + cos(a) * 4, yaw: -16 * cos(a), pitch: 6 * sin(a), elev: 60 + 14 * i });
        });
      }
      const size = w(inW * (n < 4 ? .46 : .36), inH * .4), r = [inW / 2 - size * .5, inH / 2 - size * .75];
      return list.map(i => { const a = n === 2 ? 215 + i * 180 : 300 + (i + .5) * 300 / n, k = n === 2 ? .8 : 1; return at(cx + cos(a) * r[0] * k, cy + sin(a) * r[1] * k, size * (n === 2 ? 1.12 : (sin(a) + 6) / 6), { roll: 5 * cos(a) * sin(a) + J(i) * 3 - (n === 2 ? 4 : 0), yaw: -22 * cos(a), elev: 48 * (.75 * sin(a) + 1.5) + i * 6 }); });
    },
    korsel() {
      const size = w(inW * (wide ? .36 : .46), inH * .52), y = wide ? cy : cy + inH * .06;
      return list.map(i => { const a = n > 1 ? -60 + 120 * i / (n - 1) : 0, s = (.25 + .75 * cos(a)); return at(cx + sin(a) * (inW / 2 - size / 4), y - (1 - cos(a)) * size / 4, size * s * 1.25, { yaw: -a / 2.2, elev: 48 * (2.5 * cos(a) + .5) - 6 * Math.abs(i - (n - 1) / 2) }); });
    },
    tumpuk() {
      const size = w((inW - 48) / 2 * (n < 4 ? 1.24 : 1.08), inH / 2);
      return list.map(i => { const back = i, k = n - 1 - i, a = back * 137.5 + seed * 40, r = back ? size * .5 * Math.sqrt(back) : 0; return at(cx + cos(a) * r, cy + sin(a) * r * (wide ? .8 : 1.25), back ? size : size * 1.12, { roll: (back % 2 ? 1 : -1) * Math.min(14, 2.5 * back + 3) + J(i) * 2, yaw: -6 * cos(a) * (back ? 1 : 0), elev: 48 * (.5 + 1.8 * (n > 1 ? k / (n - 1) : 1)) }); });
    },
    tangga() {
      const size = w(inW * (wide ? .3 : .55), wide ? inH * .7 : n > 1 ? Math.max(inH / n * 1.35, inH * .3) : inH * .7), h = size * 1.5;
      return list.map(i => { const t = n > 1 ? i / (n - 1) : .5; return at(EDGE + size / 2 + t * (inW - size), EDGE + h / 2 + t * (inH - h), size, { yaw: 18, roll: -2, elev: 48 * (.5 + t * 1.6) }); });
    },
    pita() {
      const lap = wide ? .75 : .5, size = w(inW / (lap * (n - 1) + 1) * 1.06, inH * .56, inW * .62), y = cy, step = Math.min(size * lap, n > 1 ? (inW - size * 1.05) / (n - 1) : 0);
      return list.map(i => { const k = i - (n - 1) / 2; return at(cx + k * step, y - k * step * Math.tan(8 * Math.PI / 180) * (wide ? 1 : 4), size, { roll: -8, yaw: 10, elev: i % 2 ? 120 : 60 }); });
    },
  };
  return make[name]().map(c => keepIn(c, W, H, 26, 84)); // clear of the name at the bottom
}
/** Move a card just enough that all of it is in the picture. */
export function keepIn(c, W, H, m = 26, low = m) {
  let p = corners(c);
  const span = k => [Math.min(...p.map(v => v[k])), Math.max(...p.map(v => v[k]))];
  let [x0, x1] = span(0), [y0, y1] = span(1);
  const k = Math.min(1, (W - 2 * m) / (x1 - x0), (H - m - low) / (y1 - y0));
  if (k < 1) { c = { ...c, w: c.w * k }; p = corners(c); [x0, x1] = span(0); [y0, y1] = span(1); }
  const push = (a, b, S, end) => (a < m ? m - a : b > S - end ? S - end - b : 0);
  return { ...c, x: c.x + push(x0, x1, W, m), y: c.y + push(y0, y1, H, low) };
}

// ---- Materials ---------------------------------------------------------------------------
const glass = (haze, shade, gloss, edge, tint) => ({ haze, shade, gloss, edge, tint });
export const GLASS = { es: { ...glass(1, .2, .6, 12, .06), milk: .2 }, satin: glass(.55, .42, .75, 18, .42), jendela: glass(.03, .06, .9, 9, 0), kristal: { ...glass(.2, .25, 1.15, 52, .1), milk: .05 }, riben: glass(.5, 1, .5, 14, .3) };
export const GLASS_NAMES = [['es', say('Es')], ['satin', say('Satin')], ['jendela', say('Jendela')], ['kristal', say('Kristal')], ['riben', say('Riben')]];
const light = (x, y, spread, depth, cast, key, rim, pool, lamp) => ({ x, y, spread, depth, cast, key, rim, pool, lamp });
const film = (grade, bloom, glints, flare, grain, vignette) => ({ grade, bloom, glints, flare, grain, vignette });
export const GRADES = {
  alami: [1, 0, 1, 1, [1, 1, 1]], emas: [1.125, 0, 1, 1.125, [1.22, .99, .7]], biru: [1, .03125, 1, .875, [.86, .97, 1.2]],
  cerah: [1.25, 0, 1, 1.25, [1, 1, 1]], pudar: [.875, .0625, .9375, .75, [1.07, 1, .9]], hitamputih: [1.125, 0, 1, 0, [1, 1, 1]],
};
export const GRADE_NAMES = [['alami', say('Alami')], ['emas', say('Jam emas')], ['biru', say('Jam biru')], ['cerah', say('Cerah')], ['pudar', say('Pudar')], ['hitamputih', say('Hitam putih')]];
export const LAMP_NAMES = [['auto', say('Otomatis')], ['lilin', say('Lilin')], ['lampu', say('Lampu')], ['siang', say('Siang')], ['teduh', say('Teduh')], ['mawar', say('Mawar')], ['ungu', say('Ungu')], ['toska', say('Toska')]];
export const lampColor = (name, seed) => ({ lilin: [255, 186, 116], lampu: [255, 214, 168], siang: [255, 251, 244], teduh: [196, 219, 255], mawar: tone(5, 44, 80), ungu: tone(305, 44, 78), toska: tone(185, 40, 84) })[name] ?? tone(seed.h, Math.min(seed.c, 22), 92);
export const CAST_NAMES = [['tinta', say('Tinta')], ['kuning', say('Kuning')], ['senja', say('Senja')], ['sampul', say('Sampul')]];
export const castColor = (name, seed) => ({ kuning: tone(60, 20, 7), senja: tone(245, 24, 10), sampul: tone(seed.h, Math.min(seed.c, 30), 9) })[name] ?? tone(245, 5, 4);
export const GROUND_NAMES = [['auto', say('Otomatis')], ['kabut', say('Kabut')], ['campuran', say('Campuran')], ['polos', say('Polos')], ['dua', say('Dua warna')]];

/** Ready-made styles: [name, arrangement, glass, ground, light, film]. */
export const STYLES = {
  konser: [say('Konser'), 'lingkar', 'jendela', 'auto', light(0, -.25, .2, .8, 'tinta', .75, 1, .25, 'auto'), film('alami', .25, .5, .333, 0, .667)],
  kamar: [say('Kamar'), 'tumpuk', 'es', 'kabut', light(.667, -.333, .6, .5, 'kuning', .2, .333, .5, 'lampu'), film('emas', .167, .167, 0, .2, .4)],
  hujan: [say('Hujan'), 'pita', 'jendela', 'auto', light(-.2, -.6, .8, .4, 'senja', .333, .5, 0, 'teduh'), film('biru', .2, .6, 0, .125, .667)],
  kota: [say('Kota'), 'tangga', 'riben', 'campuran', light(.5, .2, .333, .6, 'sampul', .4, .6, .667, 'mawar'), film('cerah', .5, .333, .6, .167, .75)],
  senja: [say('Senja'), 'rak', 'kristal', 'campuran', light(-.833, -.167, .25, .667, 'kuning', .667, .8, .5, 'lilin'), film('emas', .333, .5, .25, 0, .5)],
  galeri: [say('Galeri'), 'kisi', 'kristal', 'polos', light(0, -.333, .833, .333, 'tinta', .167, .667, 0, 'auto'), film('hitamputih', .125, .25, 0, .25, .25)],
  pagi: [say('Pagi'), 'korsel', 'satin', 'kabut', light(.5, -.7, .75, .35, 'kuning', .35, .5, .35, 'siang'), film('cerah', .3, .3, .2, 0, .15)],
  neon: [say('Neon'), 'menara', 'riben', 'dua', light(-.6, -.3, .3, .7, 'sampul', .5, 1, .8, 'ungu'), film('cerah', .6, .5, .4, .1, .7)],
  salju: [say('Salju'), 'utama', 'es', 'kabut', light(.2, -.8, .9, .3, 'senja', .4, .7, .1, 'teduh'), film('biru', .3, .7, 0, .05, .2)],
  laguna: [say('Laguna'), 'lingkar', 'kristal', 'dua', light(-.4, -.5, .5, .5, 'senja', .45, .8, .6, 'toska'), film('alami', .35, .6, .15, 0, .45)],
  mawar: [say('Mawar'), 'tumpuk', 'satin', 'dua', light(.6, -.4, .6, .45, 'sampul', .4, .7, .55, 'mawar'), film('emas', .4, .4, .2, .1, .35)],
  arsip: [say('Arsip'), 'rak', 'es', 'polos', light(-.3, -.6, .7, .4, 'kuning', .2, .3, .3, 'lampu'), film('pudar', .1, 0, 0, .6, .6)],
};

// ---- Ground ------------------------------------------------------------------------------
/** Where a photo lies: { cx, cy, w, h } of the picture, before turning. */
function photoBox(src, p, W, H) {
  const iw = src.videoWidth || src.width, ih = src.videoHeight || src.height, turned = p.turn % 180 !== 0, [a, b] = turned ? [ih, iw] : [iw, ih];
  const s = (p.fit ? Math.min((W - 120) / a, (H - 160) / b) : Math.max(W / a, H / b)) * p.zoom;
  const over = [Math.max(0, a * s - W) / 2, Math.max(0, b * s - H) / 2];
  return { cx: W / 2 + p.x * (p.fit ? W / 2 : over[0]), cy: H / 2 + p.y * (p.fit ? H / 2 : over[1]), w: iw * s, h: ih * s, s, over };
}
export const photoRoom = (src, p, W, H) => photoBox(src, p, W, H).over;
function drawPhoto(g, img, src, p, W, H) {
  const b = photoBox(src, p, W, H);
  g.save(); g.translate(b.cx, b.cy); g.rotate(p.turn * Math.PI / 180); g.scale(p.mirror ? -1 : 1, 1);
  if (p.fit) { roundRect(g, -b.w / 2, -b.h / 2, b.w, b.h, 40); g.clip(); }
  g.drawImage(img, -b.w / 2, -b.h / 2, b.w, b.h);
  g.restore();
  return b;
}
/** Paint what is behind the cards. photo: { src, x, y, zoom, turn, mirror, fit, dim, blur } or null. */
export function paintGround(cv, { W, H, scale, kind, base, pal, art, photo, spots }) {
  cv.width = Math.round(W * scale); cv.height = Math.round(H * scale);
  const g = cv.getContext('2d'), seed = base ? { h: 0, c: 0, ...hueOf(base) } : pal[0], hue = seed.h;
  g.scale(scale, scale); g.imageSmoothingQuality = 'high';
  const c0 = spots?.length ? [spots.reduce((s, c) => s + c.x, 0) / spots.length, spots.reduce((s, c) => s + c.y, 0) / spots.length] : [W / 2, H / 2];
  const plain = () => {
    if (kind === 'polos') { g.fillStyle = base ?? rgba(tone(hue, Math.min(seed.c, 24), 17)); g.fillRect(0, 0, W, H); return; }
    if (kind === 'dua') { const b = pal[1] ?? { ...seed, h: (hue + 48) % 360 }, gr = g.createLinearGradient(0, 0, W * .3, H); gr.addColorStop(0, rgba(tone(hue, Math.min(seed.c, 56), 44))); gr.addColorStop(1, rgba(tone(b.h, Math.min(b.c, 50), 15))); g.fillStyle = gr; g.fillRect(0, 0, W, H); return; }
    if (kind === 'kabut' && art && !base) {
      const s = newCanvas(64, 64), x = s.getContext('2d'); x.filter = 'blur(5px) saturate(2)'; coverFit(x, art, -10, -10, 84, 84);
      const k = Math.max(W, H); g.filter = 'blur(6px)'; g.drawImage(s, (W - k) / 2 - 20, (H - k) / 2 - 20, k + 40, k + 40); g.filter = 'none';
      g.fillStyle = 'rgba(8,6,12,.46)'; g.fillRect(0, 0, W, H); return;
    }
    if (kind === 'campuran') {
      const s = newCanvas(3, 3), x = s.getContext('2d'); // nine patches of the cover's colours, melted together
      for (let i = 0; i < 9; i++) { const p = base ? { ...seed, h: hue + (i % 3 - 1) * 16 } : pal[i % pal.length]; x.fillStyle = rgba(tone((p.h + 360) % 360, Math.min(p.c * 1.15 + 6, 50), i % 2 ? 34 : 20)); x.fillRect(i % 3, Math.floor(i / 3), 1, 1); }
      const m = newCanvas(96, 96), y = m.getContext('2d'); y.imageSmoothingQuality = 'high'; y.filter = 'blur(9px)'; y.drawImage(s, -24, -24, 144, 144); g.drawImage(m, 0, 0, W, H); return;
    }
    const gr = g.createRadialGradient(...c0, 0, ...c0, Math.hypot(W, H) * .62), c = 10 + Math.min(seed.c, 48) * .5;
    gr.addColorStop(0, rgba(tone(hue, c, 29))); gr.addColorStop(.45, rgba(tone(hue, c * .9, 18))); gr.addColorStop(1, rgba(tone(hue, c * .6, 6)));
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
  };
  if (!photo) { plain(); return; }
  if (photo.fit) { plain(); const b = photoBox(photo.src, photo, W, H); g.save(); g.translate(b.cx, b.cy); g.rotate(photo.turn * Math.PI / 180); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 80 * scale; g.shadowOffsetY = 26 * scale; roundRect(g, -b.w / 2, -b.h / 2, b.w, b.h, 40); g.fillStyle = '#111'; g.fill(); g.restore(); }
  const two = kind === 'dua';
  g.filter = [photo.blur ? `blur(${photo.blur * scale}px)` : '', two ? 'grayscale(1) contrast(1.15)' : ''].join(' ').trim() || 'none';
  if (photo.blur && !photo.fit) { g.save(); g.translate(W / 2, H / 2); g.scale(1 + photo.blur * 3 / W, 1 + photo.blur * 3 / W); g.translate(-W / 2, -H / 2); drawPhoto(g, photo.src, photo.src, photo, W, H); g.restore(); } else drawPhoto(g, photo.src, photo.src, photo, W, H);
  g.filter = 'none';
  if (two && !photo.fit) { g.globalCompositeOperation = 'multiply'; g.fillStyle = rgba(tone(hue, 30, 88)); g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighten'; g.fillStyle = rgba(tone((hue + 200) % 360, 34, 14)); g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; }
  if (photo.dim) { g.fillStyle = `rgba(4,4,8,${1 - 2 ** (-photo.dim * 2)})`; g.fillRect(0, 0, W, H); }
}
function hueOf(hexColor) { // hue and strength of a chosen colour
  const [r, g, b] = fromHex(hexColor).map(v => v / 255), max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  if (d < .02) return { h: 0, c: 0 };
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 25) % 360, c: d / max * 60 };
}
/** The person alone, cut out with a soft edge, lying exactly over the photo. */
export function paintPerson(cv, { W, H, scale, photo, mask }) {
  cv.width = Math.round(W * scale); cv.height = Math.round(H * scale);
  const g = cv.getContext('2d'); g.scale(scale, scale); g.imageSmoothingQuality = 'high';
  if (photo.dim) g.filter = `brightness(${2 ** (-photo.dim * .55)})`; // stays brighter than the room
  drawPhoto(g, photo.src, photo.src, photo, W, H); g.filter = 'none';
  g.globalCompositeOperation = 'destination-in'; g.filter = `blur(${1.6 * scale}px)`; drawPhoto(g, mask, photo.src, photo, W, H); g.filter = 'none'; g.globalCompositeOperation = 'source-over';
}

// ---- Card faces --------------------------------------------------------------------------
export const BADGES = [['logo', 'Logo'], ['bar', say('Bar suara')], ['piringan', say('Piringan')], ['kaset', say('Kaset')], ['gelombang', say('Gelombang')]];
function badge(g, kind, x, cy, s, color) {
  g.strokeStyle = g.fillStyle = color; g.lineWidth = s * .1; g.lineCap = 'round';
  if (kind === 'piringan') { for (const [r, f] of [[.46, 0], [.24, 0], [.09, 1]]) { g.beginPath(); g.arc(x + s / 2, cy, s * r, 0, 7); f ? g.fill() : g.stroke(); } return; }
  if (kind === 'kaset') { roundRect(g, x, cy - s * .32, s * 1.06, s * .64, s * .12); g.stroke(); for (const k of [.32, .74]) { g.beginPath(); g.arc(x + s * k, cy, s * .1, 0, 7); g.stroke(); } return; }
  if (kind === 'gelombang') { g.beginPath(); for (let i = 0; i <= 24; i++) { const t = i / 24, y = cy - Math.sin(t * Math.PI * 4) * s * .3 * Math.sin(t * Math.PI); i ? g.lineTo(x + t * s * 1.1, y) : g.moveTo(x, y); } g.stroke(); return; }
  if (kind === 'logo') return logo(g, x, cy, s * .94, color);
  bars(g, x, cy, s, color);
}
const glyph = (g, name, cx, cy, size, color, solid) => { g.save(); g.translate(cx - size / 2, cy - size / 2); g.scale(size / 24, size / 24); const p = iconPath(name); g.strokeStyle = g.fillStyle = color; g.lineCap = g.lineJoin = 'round'; g.lineWidth = solid ? .6 : 1.8; if (solid) g.fill(p); g.stroke(p); g.restore(); };
/** The player on a card, on a clear ground: 480 x 720 units at `k` pixels each. */
export function paintFace(cv, { song, art, seconds, kind, fresh, pal, k }) {
  cv.width = 480 * k; cv.height = 720 * k;
  const g = cv.getContext('2d'), white = a => `rgba(255,255,255,${a})`, L = 48, R = 432, soft = white(.68);
  g.scale(k, k); g.textBaseline = 'alphabetic';
  g.shadowColor = 'rgba(0,0,0,.28)'; g.shadowBlur = 7 * k; g.shadowOffsetY = k;
  badge(g, kind, L, 33, 21, white(.92));
  g.font = capFont('Plus Jakarta Sans', 650, 10.4); g.fillStyle = white(.8); g.textAlign = 'left';
  g.fillText('rythMe', L + (kind === 'bar' ? 22 : kind === 'logo' ? 26 : 31), 38);
  if (fresh) { const s = say('Baru keluar'), w = g.measureText(s).width + 22; g.shadowColor = 'transparent'; roundRect(g, R - w, 20, w, 26, 13); g.fillStyle = white(.94); g.fill(); g.fillStyle = '#111'; g.fillText(s, R - w + 11, 38); } else glyph(g, 'more', R - 9, 33, 22, white(.9));
  g.save(); g.shadowColor = 'rgba(0,0,0,.42)'; g.shadowBlur = 26 * k; g.shadowOffsetY = 10 * k; roundRect(g, L, 63, 384, 384, 34); g.fillStyle = rgba(pal[0].rgb); g.fill(); g.restore();
  g.save(); g.shadowColor = 'transparent'; roundRect(g, L, 63, 384, 384, 34); g.clip(); g.imageSmoothingQuality = 'high'; if (art) coverFit(g, art, L, 63, 384, 384); else glyph(g, 'disc', 240, 255, 130, white(.5)); g.restore();
  g.save(); g.shadowColor = 'transparent'; const rim = g.createLinearGradient(L, 63, R, 447); rim.addColorStop(0, white(.4)); rim.addColorStop(.4, white(.08)); rim.addColorStop(1, white(.22)); roundRect(g, L + .6, 63.6, 382.8, 382.8, 33.4); g.strokeStyle = rim; g.lineWidth = 1.2; g.stroke(); g.restore();
  g.fillStyle = '#fff'; g.font = capFont('Plus Jakarta Sans', 720, 17.6); g.fillText(ellipsis(g, song.title, 326), L, 493);
  g.fillStyle = soft; g.font = capFont('Plus Jakarta Sans', 520, 14.4); g.fillText(ellipsis(g, song.artist ?? '', 326), L, 522);
  glyph(g, 'heart', R - 14, 499, 29, '#fff');
  const dur = song.duration || 200, p = clamp(seconds / dur, 0, 1);
  roundRect(g, L, 553, 384, 9, 4.5); g.fillStyle = white(.3); g.fill();
  g.save(); g.clip(); g.fillStyle = '#fff'; g.fillRect(L, 553, 384 * p, 9); g.restore();
  g.font = capFont('Plus Jakarta Sans', 600, 10.8); g.fillStyle = soft; g.fillText(fmt(seconds), L, 587); g.textAlign = 'right'; g.fillText('-' + fmt(dur - seconds), R, 587); g.textAlign = 'left';
  glyph(g, 'prev', 146, 634, 43, '#fff', true); glyph(g, 'pause', 240, 634, 52, '#fff', true); glyph(g, 'next', 334, 634, 43, '#fff', true);
  glyph(g, 'lyrics', 76, 687, 21, soft); glyph(g, 'volume', 240, 687, 21, soft); glyph(g, 'queue', 404, 687, 21, soft);
}

// ---- Texts and stickers ------------------------------------------------------------------
/** [value, name, font, weight] */
export const TEXT_STYLES = [['tebal', say('Tebal'), 'Montserrat', 900], ['bersih', say('Bersih'), 'Plus Jakarta Sans', 600], ['judul', say('Judul'), 'Bebas Neue', 400], ['sorot', say('Sorot'), 'Poppins', 700], ['garis', say('Garis tepi'), 'Montserrat', 900], ['serif', say('Serif'), 'Playfair Display', 700], ['cap', say('Cap'), 'Space Grotesk', 700], ['ketik', say('Mesin tik'), 'Red Hat Mono', 500]];
export const STICKERS = [['kilau', say('Kilau')], ['burung', say('Burung')], ['hati', say('Hati')], ['nada', say('Nada')], ['api', say('Api')], ['bulan', say('Bulan')]];
const DRAWN = { hati: ['heart', true], nada: ['music', false], api: ['flame', true], bulan: ['moon', true] }; // stickers that are one of the app's icons: name, filled
const inkFor = c => (luminance(c) > .35 ? '#111' : '#fff');
function sizeOf(g, it) {
  if (it.kind === 'gambar') return it.img ? [it.size * Math.min(1, it.img.width / it.img.height), it.size * Math.min(1, it.img.height / it.img.width)] : [it.size, it.size];
  if (it.kind !== 'teks') return [it.size, it.size * (it.kind === 'burung' ? .5 : 1)];
  g.font = capFont(it.font, it.weight, it.size * .72);
  const rows = it.text.split('\n'), pad = it.style === 'sorot' || it.style === 'cap' ? it.size * .34 : 0;
  return [Math.max(...rows.map(r => g.measureText(r || ' ').width)) + pad * 2, rows.length * it.size * 1.12 + pad];
}
/** Corners of a text or sticker, for picking and for its frame. */
export function itemCorners(it) {
  const [w, h] = sizeOf(probe, it), c = cos(it.roll), s = sin(it.roll);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [it.x + a * w / 2 * c - b * h / 2 * s, it.y + a * w / 2 * s + b * h / 2 * c]);
}
const probe = document.createElement('canvas').getContext('2d');
export function paintOver(cv, { W, H, scale, items, brand }) {
  cv.width = Math.round(W * scale); cv.height = Math.round(H * scale);
  const g = cv.getContext('2d'); g.scale(scale, scale);
  if (brand) { g.save(); g.globalAlpha = .82; g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 14 * scale; g.font = capFont('Plus Jakarta Sans', 650, 17); g.textBaseline = 'alphabetic'; const w = g.measureText('rythMe').width + 34, x = (W - w) / 2, y = H - 42; logo(g, x, y, 25, '#fff'); g.fillStyle = '#fff'; g.fillText('rythMe', x + 34, y + 8.5); g.restore(); }
  for (const it of items) {
    const [w, h] = sizeOf(g, it), color = it.color ?? '#ffffff';
    g.save(); g.translate(it.x, it.y); g.rotate(it.roll * Math.PI / 180);
    if (it.kind === 'gambar') { if (it.img) { g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 34 * scale; g.shadowOffsetY = 12 * scale; g.drawImage(it.img, -w / 2, -h / 2, w, h); } }
    else if (it.kind === 'kilau') { g.fillStyle = color; g.shadowColor = color; g.shadowBlur = it.size * .16 * scale; for (const [x, y, r] of [[-.1, .06, .4], [.3, -.28, .17], [.26, .32, .1]]) { const s = it.size * r, X = x * it.size, Y = y * it.size, n = s * .11; g.beginPath(); g.moveTo(X, Y - s); g.quadraticCurveTo(X + n, Y - n, X + s, Y); g.quadraticCurveTo(X + n, Y + n, X, Y + s); g.quadraticCurveTo(X - n, Y + n, X - s, Y); g.quadraticCurveTo(X - n, Y - n, X, Y - s); g.fill(); } }
    else if (DRAWN[it.kind]) { const [name, solid] = DRAWN[it.kind]; g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = it.size * .1 * scale; g.shadowOffsetY = it.size * .03 * scale; glyph(g, name, 0, 0, it.size, color, solid); }
    else if (it.kind === 'burung') { g.fillStyle = color; for (const [x, y, r, t] of [[-.28, .06, .2, -.12], [.02, -.12, .26, .1], [.33, .02, .16, -.05], [.12, .16, .12, .16]]) { const s = it.size * r; g.save(); g.translate(x * it.size, y * it.size); g.rotate(t); g.beginPath(); g.moveTo(0, s * .12); g.bezierCurveTo(-s * .2, -s * .36, -s * .6, -s * .5, -s, -s * .3); g.bezierCurveTo(-s * .62, -s * .32, -s * .3, -s * .1, -s * .07, s * .24); g.quadraticCurveTo(0, s * .3, s * .07, s * .24); g.bezierCurveTo(s * .3, -s * .1, s * .62, -s * .32, s, -s * .3); g.bezierCurveTo(s * .6, -s * .5, s * .2, -s * .36, 0, s * .12); g.fill(); g.restore(); } }
    else {
      const rows = it.text.split('\n'), step = it.size * 1.12, f = fontOf(it.font), cap = it.size * .72;
      g.font = capFont(f.name, it.weight, cap); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
      const y = i => (i - (rows.length - 1) / 2) * step + cap / 2, rgb = fromHex(color);
      if (it.style === 'sorot') rows.forEach((r, i) => { const rw = g.measureText(r).width + it.size * .68; roundRect(g, -rw / 2, y(i) - cap / 2 - step / 2 - 1, rw, step + 2, it.size * .24); g.fillStyle = color; g.fill(); });
      else if (it.style === 'cap') { g.strokeStyle = color; g.lineWidth = it.size * .07; roundRect(g, -w / 2, -h / 2, w, h, it.size * .16); g.stroke(); }
      else if (it.style !== 'garis') { g.shadowColor = 'rgba(0,0,0,.42)'; g.shadowBlur = it.size * .22 * scale; g.shadowOffsetY = it.size * .04 * scale; }
      rows.forEach((r, i) => { if (it.style === 'garis') { g.strokeStyle = color; g.lineWidth = it.size * .045; g.strokeText(r, 0, y(i)); } else { g.fillStyle = it.style === 'sorot' ? inkFor(rgb) : color; g.fillText(r, 0, y(i)); } });
    }
    g.restore();
  }
}
