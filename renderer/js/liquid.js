// Edge refraction for liquid glass.
// The rim of a glass shape bends what lies behind it towards the middle, a little more for red than for
// blue, so bright things passing under the edge curve and split into colours. It is an SVG displacement
// filter used as a backdrop-filter; its map depends on the shape's size, so there is one filter per size.
const NS = 'http://www.w3.org/2000/svg';
const KEEP = 24; // filters kept; the least recently used one goes first
const made = new Map();
const fitted = new Map(); // element → the filter it keeps on (fitLens); these are never dropped
let host = null;

const node = (tag, attrs, ...kids) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(...kids);
  return n;
};

/** A picture of a round bevel along the edge of a w×h shape with corner radius r. `paint(d, i, bend, nx, ny, t)` fills one pixel: bend is
 *  how steep the glass is there (1 at the rim, 0 inside), nx and ny point outwards, and t runs from the rim (0) to the flat part (1). */
function bevel(w, h, r, bezel, paint) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data;
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const px = x + .5 - w / 2, py = y + .5 - h / 2;
      const qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0), out = Math.hypot(ox, oy);
      const depth = r - out - Math.min(Math.max(qx, qy), 0);
      const t = Math.min(1, Math.max(0, depth / bezel));
      const bend = 1 - Math.sqrt(1 - (1 - t) ** 2); // a round bevel: steep at the rim, flat inside
      const nx = out ? ox / out : qx > qy ? 1 : 0, ny = out ? oy / out : qx > qy ? 0 : 1;
      paint(d, i, bend, nx * Math.sign(px), ny * Math.sign(py), t);
    }
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL();
}

/** Which way, and how strongly, each pixel looks aside (red = x, green = y). */
const edgeMap = (w, h, r, bezel) => bevel(w, h, r, bezel, (d, i, bend, nx, ny) => {
  d[i] = 128 - 127 * bend * nx;
  d[i + 1] = 128 - 127 * bend * ny;
  d[i + 2] = 128;
  d[i + 3] = 255;
});

/** The light on that bevel, from the top left: bright where the glass faces it, a weaker gleam across, and shade where it turns away and
 *  where it meets the flat part. The shade is what makes the glass show on a white picture. `force` 0-1. */
const edgeLight = (w, h, r, bezel, force) => bevel(w, h, r, bezel, (d, i, bend, nx, ny, t) => {
  if (t >= 1) return;
  const faces = -(nx * .55 + ny * .84), foot = Math.exp(-(((t - .8) / .2) ** 2)) * (1 - t) * 5, body = bend ** .75;
  const white = force * body * (.14 + (faces > 0 ? .82 * faces ** 1.3 : .5 * faces ** 2));
  const black = force * (.16 * foot * (.6 + .4 * Math.max(0, faces)) + .24 * Math.sin(Math.PI * t) * Math.max(0, -faces));
  const all = white + black * (1 - white);
  if (!all) return;
  d[i] = d[i + 1] = d[i + 2] = 255 * white / all;
  d[i + 3] = 255 * Math.min(1, all);
});

/** A CSS url(#…) of the lens for this size. bezel: width of the bent rim, bend: how far it looks (px), split: colour spread, blur: frost (px), res: how fine its map is. */
export function lensFor(w, h, r, { bezel, bend, split = .2, blur = 0, res = 1 }) {
  w = Math.round(w); h = Math.round(h); r = Math.min(r, w / 2, h / 2);
  if (w < 2 || h < 2) return 'none';
  const id = `lens-${[w, h, r, bezel, bend, split, blur, res].join('-').replace(/\./g, '_')}`;
  const old = made.get(id);
  if (old) { made.delete(id); made.set(id, old); return `url(#${id})`; }
  if (!host) {
    host = node('svg', { width: 0, height: 0, 'aria-hidden': 'true', style: 'position:absolute' });
    document.body.append(host);
  }
  const only = { R: '1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0', G: '0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0', B: '0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0' };
  const colour = (ch, k) => [
    node('feDisplacementMap', { in: 'src', in2: 'map', scale: 2 * bend * k, xChannelSelector: 'R', yChannelSelector: 'G' }),
    node('feColorMatrix', { values: only[ch], result: ch }),
  ];
  const filter = node('filter', { id, x: 0, y: 0, width: w, height: h, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' },
    node('feImage', { href: edgeMap(Math.round(w * res), Math.round(h * res), r * res, bezel * res), x: 0, y: 0, width: w, height: h, preserveAspectRatio: 'none', result: 'map' }),
    node('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: blur, result: 'src' }),
    ...colour('R', 1 + split), ...colour('G', 1), ...colour('B', 1 - split),
    node('feBlend', { in: 'R', in2: 'G', mode: 'screen', result: 'RG' }),
    node('feBlend', { in: 'RG', in2: 'B', mode: 'screen' }));
  host.append(filter);
  made.set(id, filter);
  if (made.size > KEEP) {
    const used = new Set(fitted.values()), k = [...made.keys()].find(k => k !== id && !used.has(`url(#${k})`));
    if (k) { made.get(k).remove(); made.delete(k); }
  }
  return `url(#${id})`;
}

/** Keep --lens on an element fitted to its size while it is on screen. `opts` may be a function (null: no lens now); `radius` is the corner
 *  (a capsule without one) and `shine` (0-1) also keeps the light on the bevel in --shine. Returns { fit, stop }. */
export function fitLens(el, opts) {
  let timer = 0, lit = '';
  const fit = () => {
    const o = typeof opts === 'function' ? opts() : opts, lens = !o ? 'none' : lensFor(el.offsetWidth, el.offsetHeight, o.radius ?? el.offsetHeight / 2, o);
    fitted.set(el, lens);
    el.style.setProperty('--lens', lens);
    const w = el.offsetWidth, h = el.offsetHeight, k = o?.res ?? 1, shine = o?.shine && w ? [w, h, o.radius, o.bezel, o.shine].join() : '';
    if (shine !== lit) { lit = shine; el.style.setProperty('--shine', shine ? `url(${edgeLight(Math.round(w * k), Math.round(h * k), o.radius * k, o.bezel * k, o.shine)})` : 'none'); }
  };
  const size = new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(fit, 80); });
  size.observe(el);
  fit();
  return { fit, stop() { size.disconnect(); clearTimeout(timer); fitted.delete(el); } };
}
