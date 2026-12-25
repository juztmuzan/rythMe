// The picture of a mix, made of the covers of its own songs. Every kind has a scene: favourites fill the three capsules of
// the logo, a genre is an equaliser, a radio a record that sends out waves, a year its number. Painted once; nothing moves.
import { loadImage } from './ui.js';
import { chance } from './mixes.mjs';

const TAU = Math.PI * 2, light = a => `rgba(255, 255, 255, ${a})`;
const small = url => (url.startsWith('/covers/') ? url + '?small' : url.replace(/=w\d+-h\d+/, '=w226-h226'));

/** The strongest colour of a picture as a hue, and how strong it is (0 to 1). */
function hueOf(img) {
  const c = new OffscreenCanvas(16, 16), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, 16, 16);
  const d = g.getImageData(0, 0, 16, 16).data;
  let x = 0, y = 0, all = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, gr = d[i + 1] / 255, b = d[i + 2] / 255, a = r - (gr + b) / 2, o = (gr - b) * .866, w = Math.hypot(a, o);
    x += a * w; y += o * w; all += w; // every point pulls towards its hue, a stronger colour more
  }
  return [(Math.atan2(y, x) * 360 / TAU + 360) % 360, Math.min(1, all / 256 * 3)];
}

/** m: { kind, key, thumbs, digits }. Fills the canvas: a card (upright) or the top of the mix's page (wide). */
export async function paintMix(canvas, m) {
  const imgs = (await Promise.all(m.thumbs.map(u => loadImage(small(u)).catch(() => null)))).filter(Boolean);
  const g = canvas.getContext('2d'), { width: W, height: H } = canvas, wide = W > H, roll = chance('art' + m.kind + m.key);
  const R = wide ? H * .92 : W, cx = wide ? W * .7 : W / 2, cy = wide ? H * .44 : W * .5; // the scene: a square of side R around cx, cy
  const calm = h => { h = (h + 360) % 360; return h > 48 && h < 135 ? (h < 88 ? 40 : 145) : h; }; // yellow-green behind white words is no pleasure
  const [h1, strong] = imgs[0] ? hueOf(imgs[0]) : [0, 0], hue = calm(strong > .12 ? h1 : roll() * 360), turn = calm(hue + (roll() < .5 ? 42 : -42));
  const tone = (h, s, l, a = 1) => `hsl(${h} ${s}% ${l}% / ${a})`;

  // ---- The ground: the colour of the first cover, with another beside it
  const base = g.createLinearGradient(0, 0, W * .5, H);
  base.addColorStop(0, tone(hue, 56, 42)); base.addColorStop(.55, tone(turn, 52, 27)); base.addColorStop(1, tone(turn, 55, 11));
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(cx, cy, 0, cx, cy, R * .75);
  glow.addColorStop(0, tone(hue, 80, 66, .5)); glow.addColorStop(1, tone(hue, 90, 60, 0));
  g.fillStyle = glow; g.fillRect(0, 0, W, H);

  // ---- Tools: every length is a part of R, from the middle of the scene
  const at = i => imgs[i % imgs.length];
  const box = (x, y, w, h, r) => { const p = new Path2D(); p.roundRect(cx + (x - w / 2) * R, cy + (y - h / 2) * R, w * R, h * R, r * R); return p; };
  /** A cover cut to a shape. The picture fills w by h; from and part choose a strip of it. */
  const put = (img, path, x, y, w, h, { edge = .5, shade = 0, lift = true } = {}) => {
    g.save();
    if (lift) { g.shadowColor = 'rgba(0, 0, 0, .38)'; g.shadowBlur = R * .06; g.shadowOffsetY = R * .025; }
    g.fillStyle = tone(hue, 50, 30); g.fill(path);
    g.shadowColor = 'transparent'; g.clip(path);
    if (img) { const s = Math.max(w * R / img.naturalWidth, h * R / img.naturalHeight), iw = img.naturalWidth * s, ih = img.naturalHeight * s; g.drawImage(img, cx + x * R - iw / 2, cy + y * R - ih / 2, iw, ih); }
    if (shade) { g.fillStyle = `rgba(8, 8, 12, ${shade})`; g.fill(path); }
    g.restore();
    if (edge) { const e = g.createLinearGradient(0, cy - R * .4, 0, cy + R * .4); e.addColorStop(0, light(edge + .3)); e.addColorStop(1, light(edge * .3)); g.strokeStyle = e; g.lineWidth = R * .007; g.stroke(path); }
  };
  const capsule = (img, x, y, w, h, o) => put(img, box(x, y, w, h, w / 2), x, y, w, h, o);
  const disc = (img, x, y, d, o) => put(img, box(x, y, d, d, d / 2), x, y, d, d, o);
  const ring = (x, y, r, a, width = .006) => { g.beginPath(); g.arc(cx + x * R, cy + y * R, r * R, 0, TAU); g.strokeStyle = light(a); g.lineWidth = width * R; g.stroke(); };
  const tilted = (angle, x, y, draw) => { g.save(); g.translate(cx + x * R, cy + y * R); g.rotate(angle); g.translate(-cx, -cy); draw(); g.restore(); };
  /** A record: black, grooves, a still shine, and a cover as its label. */
  const record = (img, x, y, d) => {
    put(null, box(x, y, d, d, d / 2), x, y, d, d, { edge: 0 });
    const px = cx + x * R, py = cy + y * R, disk = box(x, y, d, d, d / 2);
    g.fillStyle = '#0c0d10'; g.fill(disk);
    for (let r = d * .27; r < d * .49; r += .011) ring(x, y, r, .07, .003);
    const shine = g.createConicGradient(.5, px, py);
    for (const [p, a] of [[0, 0], [.08, .26], [.16, 0], [.5, 0], [.58, .2], [.66, 0], [1, 0]]) shine.addColorStop(p, light(a));
    g.fillStyle = shine; g.fill(disk);
    disc(img, x, y, d * .46, { edge: .25, lift: false });
    g.fillStyle = '#0c0d10'; g.beginPath(); g.arc(px, py, d * .022 * R, 0, TAU); g.fill();
  };

  // ---- The scenes
  const scenes = {
    /** The logo, large, with your most played covers in its capsules. */
    favorites() {
      for (const x of [-.235, .235]) capsule(at(x < 0 ? 1 : 2), x, 0, .27, .58, { shade: .12 });
      capsule(at(0), 0, -.105, .27, .37);
    },
    /** An equaliser of covers. */
    genre() {
      const up = [.3, .5, .64, .42, .26].map(h => h + (roll() - .5) * .14);
      up.forEach((h, i) => capsule(at(i), (i - 2) * .178, 0, .148, h));
    },
    /** A record that sends its waves to the artists around it. */
    radio() {
      [.33, .41, .49, .57].forEach((r, i) => ring(0, 0, r, .42 - i * .1, .008));
      record(at(0), 0, 0, .54);
      const start = roll() * TAU;
      [1, 2, 3].forEach(i => { if (imgs[i]) { const a = start + i * TAU / 3, r = .41; disc(imgs[i], Math.cos(a) * r * .95, Math.sin(a) * r * .95, .15); } });
    },
    /** One artist, and the echo. */
    artist() {
      const side = roll() < .5 ? 1 : -1;
      for (let i = 4; i; i--) { g.globalAlpha = .85 - i * .17; capsule(at(i), side * (i * .105 - .12), 0, .36, .62 - i * .075, { shade: .1 + i * .06 }); }
      g.globalAlpha = 1;
      capsule(at(0), side * -.12, 0, .36, .62);
    },
    /** The number itself, cut out of the covers. */
    year() {
      const c = new OffscreenCanvas(W, H), t = c.getContext('2d'), size = R * .78, cell = R * .25;
      for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) if (imgs.length) t.drawImage(at(x + y * 3), cx + (x - 2) * cell, cy + (y - 1.5) * cell, cell + 1, cell + 1);
      t.globalCompositeOperation = 'destination-in'; t.fillStyle = '#000';
      t.font = `800 ${size}px "Plus Jakarta Sans"`; t.textAlign = 'center'; t.textBaseline = 'middle'; t.letterSpacing = `${-size * .05}px`;
      t.fillText(m.digits, cx - size * .02, cy + size * .05);
      g.save(); g.shadowColor = 'rgba(0, 0, 0, .45)'; g.shadowBlur = R * .07; g.shadowOffsetY = R * .03; g.drawImage(c, 0, 0); g.restore();
      Object.assign(g, { font: t.font, textAlign: 'center', textBaseline: 'middle', letterSpacing: t.letterSpacing, lineWidth: R * .007, strokeStyle: light(.7) });
      g.strokeText(m.digits, cx - size * .02, cy + size * .05);
    },
    /** New ones, fanned out like cards. */
    fresh() {
      for (const [i, a, x, y] of [[2, .3, .17, .03], [1, -.24, -.17, .02], [0, .03, 0, -.02]]) tilted(a, x, y, () => put(at(i), box(0, 0, .46, .46, .06), 0, 0, .46, .46));
    },
    /** Covers on their orbits. */
    discover() {
      [.2, .31, .42].forEach((r, i) => ring(0, 0, r, .5 - i * .12, .005));
      const start = roll() * TAU;
      [[.31, 0, .19], [.31, .47, .15], [.42, .22, .13], [.42, .74, .15], [.2, .8, .1]].forEach(([r, a, d], i) => disc(at(i + 1), Math.cos(start + a * TAU) * r, Math.sin(start + a * TAU) * r, d));
      disc(at(0), 0, 0, .27);
    },
    /** One cover behind blinds: you see it, but not all of it. */
    hidden() {
      for (let i = 0; i < 6; i++) { const x = (i - 2.5) * .125, y = (i % 2 ? .045 : -.045); put(at(0), box(x, y, .105, .62, .0525), 0, 0, .75, .75, { shade: i % 2 ? .62 : 0, edge: i % 2 ? .15 : .5 }); }
    },
    /** A record coming out of its sleeve again. */
    again() {
      tilted(-.1, -.02, 0, () => { record(at(1), .17, 0, .52); put(at(0), box(-.11, 0, .54, .54, .035), -.11, 0, .54, .54); });
    },
  };
  (scenes[m.kind] ?? scenes.year)();

  // ---- The ground for the words
  const foot = g.createLinearGradient(0, H * .5, 0, H);
  foot.addColorStop(0, 'rgba(6, 6, 10, 0)'); foot.addColorStop(.55, 'rgba(6, 6, 10, .5)'); foot.addColorStop(1, 'rgba(6, 6, 10, .74)');
  g.fillStyle = foot; if (!wide) g.fillRect(0, 0, W, H);
}
