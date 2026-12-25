// Draws a lyric card: one picture for a still (now = null), or any moment of the song for a video.
// Everything is in units of 1/1080 of the
// short side, lines step back (dimmer, smaller, blurred) the further they are from the sung one.
import { bars, capFont, coverFit, ellipsis, fontOf, fromHex, grain, logo, luminance, newCanvas, palette, rgba, roundRect, tone } from './studio.js';
import { clamp, fmt, iconPath } from './ui.js';
import { fillRows, verses } from './verse.mjs';

export const SHAPES = { story: [1080, 1920], feed: [1080, 1350], square: [1080, 1080], wide: [1920, 1080] };
const PHI = 1.618034;
const WHITE = [255, 255, 255], INK = [20, 18, 24], PAPER = [250, 249, 251];
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;

/** Real words with the time each one is sung. A word can arrive in syllables ("think", "ing"):
 *  take the words from the line's text and find their times by position. */
export function lineWords(line) {
  const text = (line.text ?? '').trim(), toks = line.words ?? [];
  const at = [];
  for (const tk of toks) for (const ch of tk.text ?? '') if (ch.trim()) at.push(tk.time ?? line.time ?? 0);
  const timed = toks.length > 1 && at.some(v => v !== at[0]);
  const out = [];
  let ci = 0;
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const parts = CJK.test(w) ? [...w] : [w]; // Chinese, Japanese and Korean may break anywhere
    parts.forEach((p, i) => { out.push({ text: p, gap: i === parts.length - 1, time: at[ci] ?? line.time ?? 0 }); ci += [...p].length; });
  }
  out.forEach((w, i) => { w.end = Math.max(w.time + .08, out[i + 1]?.time ?? line.end ?? w.time + .5); });
  return { words: out, timed };
}

/** Words laid out in rows no wider than `max`, as even as possible. */
function layout(g, line, font, size, max) {
  g.font = font;
  const { words, timed } = lineWords(line);
  const space = g.measureText(' ').width;
  const list = words.map(w => ({ ...w, w: g.measureText(w.text).width }));
  const wrap = limit => {
    const rows = [];
    let row = null;
    for (const w of list) {
      const gap = row?.items.length && row.items.at(-1).gap ? space : 0;
      if (!row || (row.items.length && row.w + gap + w.w > limit)) rows.push(row = { items: [], w: 0 });
      else row.w += gap;
      row.items.push({ ...w, x: row.w }); row.w += w.w;
    }
    return rows;
  };
  let rows = wrap(max);
  if (rows.length > 1 && rows.length < 5) {
    let lo = max * .5, hi = max;
    for (let i = 0; i < 8; i++) { const mid = (lo + hi) / 2; if (wrap(mid).length > rows.length) lo = mid; else hi = mid; }
    rows = wrap(hi);
  }
  const step = size * 1.2;
  return { rows, timed, font, size, step, h: rows.length * step, w: Math.max(0, ...rows.map(r => r.w)), line };
}
const rowX = (align, x, max, w) => (align === 'center' ? x + (max - w) / 2 : align === 'right' ? x + max - w : x);

/** How far the singing is in a row, 0 to 1. */
function sung(row, now) {
  let x = 0;
  for (const it of row.items) {
    if (now < it.time) break;
    x = it.x + it.w * clamp((now - it.time) / (it.end - it.time), 0, 1);
  }
  return row.w ? x / row.w : 1;
}
/** Text of a block. part(row, index) gives the sung share of a row; the rest stays at `dim`. */
function paint(g, b, align, x, y, max, ink, alpha, part = null, dim = .4) {
  g.font = b.font; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  b.rows.forEach((row, i) => {
    const x0 = rowX(align, x, max, row.w), base = y + i * b.step + b.step * .5 + b.size * .36;
    const p = part ? part(row, i) : 1;
    if (p <= 0 || p >= 1) g.fillStyle = rgba(ink, alpha * (p <= 0 ? dim : 1));
    else {
      const soft = Math.min(.5, b.size * .5 / row.w), gr = g.createLinearGradient(x0, 0, x0 + row.w, 0);
      gr.addColorStop(clamp(p * (1 + soft) - soft, 0, 1), rgba(ink, alpha)); gr.addColorStop(clamp(p * (1 + soft), 0, 1), rgba(ink, alpha * dim));
      g.fillStyle = gr;
    }
    for (const it of row.items) g.fillText(it.text, x0 + it.x, base);
  });
  for (const s of b.subs ?? []) paint(g, s, align, x, y + s.y, max, ink, alpha * .7);
}
/** Share of the whole block for a still: the first `share` of all its text is lit. */
function shareOf(b, share) {
  const total = b.rows.reduce((s, r) => s + r.w, 0);
  let left = total * share;
  const parts = b.rows.map(r => { const p = clamp(left / (r.w || 1), 0, 1); left -= r.w; return p; });
  return (_, i) => parts[i];
}

const bezier = x => { x = clamp(x, 0, 1); let lo = 0, hi = 1; for (let i = 0; i < 14; i++) { const t = (lo + hi) / 2; if (3 * (1 - t) ** 2 * t * .2 + t ** 3 < x) lo = t; else hi = t; } const t = (lo + hi) / 2; return 3 * (1 - t) * t * t + t ** 3; }; // cubic-bezier(.2, 0, 0, 1)
const spring = s => (s <= 0 ? 0 : 1 - (1 + s * 12.566) * Math.exp(-s * 12.566));
/** Dimness, size and blur of a line `d` places from the sung one. */
function depth(d) {
  const at = i => {
    if (i < 0) return i === -1 ? [.25, .88, 1.93] : [.2, .88, 3.86];
    if (i === 0) return [1, 1, 0];
    const f = (Math.min(i, 5) - 1) / 4;
    return [.5 - .3 * f, .9375, f * 3.86];
  };
  const i = Math.floor(d), f = d - i, a = at(i), b = at(i + 1);
  return a.map((v, k) => v + (b[k] - v) * f);
}

/** A soft, small copy of the cover, kept dark (or light) enough for the text on it. */
function mistOf(art, seed, dark, blur, limit) {
  const N = 96, small = newCanvas(N, N), out = newCanvas(N, N);
  const base = tone(seed.h, Math.min(seed.c, 44), dark ? 15 : 86);
  const s = small.getContext('2d'); s.fillStyle = rgba(base); s.fillRect(0, 0, N, N);
  if (art) coverFit(s, art, 0, 0, N, N);
  const g = out.getContext('2d', { willReadFrequently: true });
  g.filter = `blur(${blur}px) saturate(1.9)`; g.drawImage(small, -N * .12, -N * .12, N * 1.24, N * 1.24); g.filter = 'none';
  const img = g.getImageData(0, 0, N, N), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const y = luminance([d[i], d[i + 1], d[i + 2]]);
    if (dark) {
      const k = y > 0 ? ((limit * (1 - Math.exp(-y / limit))) / y) ** (1 / 2.2) : 1, lift = .85 * Math.exp(-y / .03); // very dark covers keep a trace of their colour
      for (let j = 0; j < 3; j++) d[i + j] = d[i + j] * k * (1 - lift) + Math.max(d[i + j] * k, base[j]) * lift;
    } else { const m = .35 + .5 * Math.exp(-y / .35); for (let j = 0; j < 3; j++) d[i + j] += (base[j] * .6 + 255 * .4 - d[i + j]) * m; }
    d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return out;
}

/** The colour the text gets by itself: whichever of white and near-black reads best on the ground. */
export function autoInk(o, seed) {
  if (o.ground !== 'warna') return WHITE;
  const y = luminance(o.base ? fromHex(o.base) : seed.rgb);
  return (1.05) / (y + .05) >= (y + .05) / .056 * .9 ? WHITE : INK;
}

/** o: { look, shape, ground, base, font, weight, size, align, ink, fill, focus, pill, brand, cardVolume, volume, dim, blur, x, y }
 *  lines: the song's lines ({ text, time, end, words, sub }), picked: indexes of the chosen ones; sub: smaller texts under a line (reading, translation).
 *  photo: the user's own picture for the ground 'foto', with o.dim, o.blur and where it lies (o.x, o.y from -1 to 1). */
export function lyricPainter({ o, t, lines, picked, art, photo, pal, scale = 1, seconds = 20, playing = true }) {
  const [W, H] = SHAPES[o.shape].map(v => Math.round(v * scale));
  const u = Math.min(W, H) / 1080, wide = W > H;
  pal ??= palette(art);
  const seed = pal[0], ink = o.ink ? fromHex(o.ink) : autoInk(o, seed), dark = luminance(ink) > .3;
  const chosen = picked.map(i => lines[i]).filter(Boolean);
  const focus = clamp(o.focus ?? 0, 0, Math.max(0, chosen.length - 1));
  const fontFor = cap => capFont(o.font, o.weight, cap), capOf = size => size * .745; // sizes are given for Plus Jakarta Sans
  const pen = newCanvas(1, 1).getContext('2d');
  /** A line in rows, with the smaller texts that belong to it below. */
  const lay = (l, size, w) => {
    const b = layout(pen, l, fontFor(capOf(size)), size, w), small = Math.max(size * .5, 30 * u);
    b.subs = l.sub?.map(text => { const s = layout(pen, { text }, capFont(o.font, Math.min(o.weight, 550), capOf(small)), small, w); s.y = b.h + size * .06; b.h = s.y + s.h; b.w = Math.max(b.w, s.w); return s; });
    return b;
  };

  // ---- Ground
  const useArt = o.ground === 'sampul' || o.ground === 'kabut' || o.ground === 'bening';
  const mist = useArt && mistOf(art, seed, dark, o.ground === 'bening' ? 4 : 9, o.ground === 'bening' ? .26 : .15);
  const coverBox = o.ground === 'sampul' && art && o.look !== 'pemutar' && o.look !== 'piringan' ? (wide ? [Math.min(H, W / PHI), H] : [W, Math.min(W, H / PHI)]) : null;
  const coverPic = coverBox && (() => {
    const [w, h] = coverBox, c = newCanvas(w, h), g = c.getContext('2d'), len = wide ? w : h, a = 1 - 1 / PHI, b = a / PHI + 1 / PHI;
    const fade = (stops, from = 0) => { const gr = g.createLinearGradient(0, 0, wide ? len : 0, wide ? 0 : len); for (const [p, v] of stops) gr.addColorStop(clamp(p + from, 0, 1), `rgba(0,0,0,${v})`); return gr; };
    const layer = (blur, stops) => {
      const l = newCanvas(w, h), lg = l.getContext('2d');
      lg.filter = blur ? `blur(${blur * u}px)` : 'none'; const m = blur * 2 * u; coverFit(lg, art, -m, -m, w + 2 * m, h + 2 * m); lg.filter = 'none';
      lg.globalCompositeOperation = 'destination-in'; lg.fillStyle = fade(stops); lg.fillRect(0, 0, w, h);
      g.drawImage(l, 0, 0);
    };
    layer(26, [[a * .9, 1], [b, 0]]); // the picture goes soft before it goes away
    layer(0, [[a * .8, 1], [(a + b) / 2, 0]]);
    g.globalCompositeOperation = 'source-atop'; const shade = dark ? 'rgba(0,0,0,' : 'rgba(255,255,255,';
    const gr = g.createLinearGradient(0, 0, wide ? len : 0, wide ? 0 : len); gr.addColorStop(0, shade + '.12)'); gr.addColorStop(a * .6, shade + '.05)'); gr.addColorStop(1, shade + '.55)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    return c;
  })();
  const photoPic = o.ground === 'foto' && photo && (() => { // a little larger than the card: in a video it comes slowly nearer
    const c = newCanvas(W, H), g = c.getContext('2d'), k = Math.max(W / photo.width, H / photo.height), w = photo.width * k, h = photo.height * k, blur = (o.blur ?? 0) * 40 * u, grow = 1 + blur * 4 / Math.min(W, H);
    g.filter = blur ? `blur(${blur}px)` : 'none'; g.translate(W / 2, H / 2); g.scale(grow, grow);
    g.drawImage(photo, -w / 2 + (o.x ?? 0) * (w - W) / 2, -h / 2 + (o.y ?? 0) * (h - H) / 2, w, h);
    g.setTransform(1, 0, 0, 1, 0, 0); g.filter = 'none'; g.fillStyle = dark ? `rgba(6,6,10,${(o.dim ?? .4) * .85})` : `rgba(255,255,255,${(o.dim ?? .4) * .85})`; g.fillRect(0, 0, W, H);
    return c;
  })();
  const still = newCanvas(W, H); // what never moves: colours, vignette, grain
  function ground(g, now) {
    if (mist) {
      const a = now == null || !seconds ? 0 : (now % seconds) / seconds * Math.PI * 2, m = now == null ? 0 : 12 * u;
      const side = Math.max(W, H) * 1.16 + 24 * u;
      g.imageSmoothingQuality = 'high';
      g.drawImage(mist, (W - side) / 2 + Math.cos(a) * m, (H - side) / 2 + Math.sin(a) * m / PHI, side, side);
    }
    if (coverPic) g.drawImage(coverPic, 0, 0);
    if (photoPic) { const k = now == null || !seconds ? 1 : 1 + .06 * clamp((now - (chosen[0]?.time ?? 0)) / seconds, 0, 1); g.drawImage(photoPic, W / 2 * (1 - k), H / 2 * (1 - k), W * k, H * k); }
    g.drawImage(still, 0, 0);
  }
  {
    const g = still.getContext('2d');
    if (o.ground === 'warna') { g.fillStyle = o.base ?? rgba(seed.rgb); g.fillRect(0, 0, W, H); }
    if (o.ground === 'dua') {
      const s2 = pal[1] ?? { ...seed, h: (seed.h + 40) % 360 }, own = o.base && palette((() => { const c = newCanvas(2, 2), x = c.getContext('2d'); x.fillStyle = o.base; x.fillRect(0, 0, 2, 2); return c; })())[0];
      const p = own ?? seed, gr = g.createLinearGradient(0, 0, W * .35, H);
      gr.addColorStop(0, rgba(tone(p.h, Math.min(p.c, 62), dark ? 44 : 84))); gr.addColorStop(1, rgba(tone(s2.h, Math.min(s2.c, 52), dark ? 17 : 90)));
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
    }
    if (o.ground !== 'warna') { // light gathers in the middle, corners fall off
      const v = g.createRadialGradient(W / 2, H * .42, Math.min(W, H) * .3, W / 2, H * .5, Math.hypot(W, H) * .56);
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, dark ? 'rgba(0,0,0,.26)' : 'rgba(0,0,0,.08)'); g.fillStyle = v; g.fillRect(0, 0, W, H);
      grain(g, W, H, .03);
    }
  }

  // ---- Frame
  const tall = H / W >= 1.7, m = 90 * u, edge = tall ? 250 * u : m, pillH = o.pill === false ? -72 * u : 168 * u, glass = o.ground === 'bening', pad = glass ? 48 * u : 0;
  const box = { x: m, y: edge, r: W - m, b: H - edge };
  if (coverPic) { if (wide) box.x = Math.max(m, coverBox[0] * .8); else box.y = Math.max(edge, coverBox[1] * (1 - 1 / PHI)); }
  const area = { x: box.x + pad, y: box.y + pad, w: box.r - box.x - pad * 2, h: box.b - pillH - 72 * u - box.y - pad * 2 };

  /** The song: a black capsule with its record, title and artist. */
  function pill(g, x) {
    if (o.pill === false) return;
    const h = pillH, room = box.r - x;
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    const f1 = capFont('Plus Jakarta Sans', 650, 45 * .745 * u), f2 = capFont('Plus Jakarta Sans', 480, 39 * .745 * u);
    g.font = f1; let tw = g.measureText(t.title).width; g.font = f2; tw = Math.max(tw, g.measureText(t.artist ?? '').width);
    tw = Math.min(tw, room - 336 * u);
    const w = tw + 336 * u, y = box.b - h, cy = y + h / 2;
    if (o.align === 'center') x += (room - w) / 2; else if (o.align === 'right') x = box.r - w;
    g.save();
    g.shadowColor = 'rgba(0,0,0,.32)'; g.shadowBlur = 40 * u; g.shadowOffsetY = 12 * u;
    roundRect(g, x, y, w, h, h / 2); g.fillStyle = '#000'; g.fill(); g.restore();
    const rim = g.createLinearGradient(0, y, 0, y + h); rim.addColorStop(0, 'rgba(255,255,255,.3)'); rim.addColorStop(.5, 'rgba(255,255,255,.1)'); rim.addColorStop(1, 'rgba(255,255,255,.2)');
    roundRect(g, x, y, w, h, h / 2); g.strokeStyle = rim; g.lineWidth = Math.max(1, 1.5 * u); g.stroke();
    const r = 60 * u, cx = x + 24 * u + r;
    g.save(); g.beginPath(); g.arc(cx, cy, r, 0, 7); g.clip(); if (art) coverFit(g, art, cx - r, cy - r, 2 * r, 2 * r); else { g.fillStyle = rgba(seed.rgb); g.fill(); } g.restore();
    const ring = (k, c, lw) => { g.beginPath(); g.arc(cx, cy, r * k, 0, 7); g.strokeStyle = c; g.lineWidth = lw; g.stroke(); };
    ring(1 / 3, 'rgba(0,0,0,.28)', u); ring(2 / 3, 'rgba(255,255,255,.16)', u); ring(.99, 'rgba(255,255,255,.14)', u);
    g.beginPath(); g.arc(cx, cy, r * .1, 0, 7); g.fillStyle = '#000'; g.fill();
    const tx = cx + r + 36 * u;
    g.fillStyle = '#fff'; g.font = f1; g.fillText(ellipsis(g, t.title, tw), tx, cy - 14 * u);
    g.fillStyle = 'rgba(255,255,255,.6)'; g.font = f2; g.fillText(ellipsis(g, t.artist ?? '', tw), tx, cy + 6 * u + 39 * u);
    bars(g, x + w - 60 * u - 44 * u, cy, 52 * u, '#fff');
  }
  /** Clear glass: the ground seen soft through it, a shadow under it, light on its upper and lower rim. */
  function pane(g, x, y, w, h, r) {
    const cut = () => { roundRect(g, x, y, w, h, r); };
    const soft = newCanvas(W / 6, H / 6), s = soft.getContext('2d'); s.filter = `blur(${7 * u}px) saturate(1.35)`; s.drawImage(g.canvas, -4, -4, soft.width + 8, soft.height + 8);
    g.save(); g.shadowColor = 'rgba(0,0,0,.34)'; g.shadowBlur = 70 * u; g.shadowOffsetY = 22 * u; cut(); g.fillStyle = 'rgba(0,0,0,.5)'; g.fill(); g.restore();
    g.save(); cut(); g.clip(); g.imageSmoothingQuality = 'high'; g.drawImage(soft, 0, 0, W, H);
    g.fillStyle = dark ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.3)'; g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(x, y, w, h);
    const sheen = g.createLinearGradient(x, y, x + w * .5, y + h); sheen.addColorStop(0, 'rgba(255,255,255,.16)'); sheen.addColorStop(.3, 'rgba(255,255,255,.03)'); sheen.addColorStop(1, 'rgba(255,255,255,.05)'); g.fillStyle = sheen; g.fillRect(x, y, w, h);
    // the thick edge gathers light
    g.filter = `blur(${9 * u}px)`; g.lineWidth = 16 * u; g.strokeStyle = 'rgba(255,255,255,.2)'; cut(); g.stroke(); g.restore();
    const rim = g.createLinearGradient(x, y, x + w * .25, y + h); rim.addColorStop(0, 'rgba(255,255,255,.75)'); rim.addColorStop(.22, 'rgba(255,255,255,.22)'); rim.addColorStop(.75, 'rgba(255,255,255,.12)'); rim.addColorStop(1, 'rgba(255,255,255,.5)');
    roundRect(g, x + u, y + u, w - 2 * u, h - 2 * u, r - u); g.strokeStyle = rim; g.lineWidth = Math.max(1, 2.2 * u); g.stroke();
  }
  /** The largest size at which the chosen lines fit. */
  function fitLines(max, min, w, h, gap, extra = 0) {
    max *= o.size ?? 1; min *= Math.min(1, o.size ?? 1);
    for (let size = max; ; size *= .94) {
      const blocks = chosen.map(l => lay(l, size, w));
      const total = blocks.reduce((s, b) => s + b.h, 0) + (blocks.length - 1) * size * gap + extra;
      if ((total <= h && blocks.every(b => b.w <= w + 1)) || size <= min) return { size, blocks, total };
    }
  }
  const fixed = paintFixed => { const c = newCanvas(W, H); paintFixed(c.getContext('2d')); return c; };
  const timedSong = chosen.some(l => l.time != null);
  const inAt = (now, at) => (now == null ? 1 : bezier((now - at) / .4));

  // ---- Looks
  const looks = {
    /** Spotlight: the sung line is bright, the others wait behind it. */
    sorot() {
      const square = wide && !coverPic && art ? box.b - box.y : 0;
      const a = square ? { x: box.x + square + m + pad, y: area.y, w: box.r - box.x - square - m - pad * 2, h: area.h } : area;
      const near = lines.slice(Math.max(0, picked[0] - 3), (picked.at(-1) ?? 0) + 7), first = Math.max(0, picked[0] - 3);
      const least = 51 * u * Math.min(1, o.size ?? 1);
      let size = 102 * u * (o.size ?? 1), blocks;
      for (;; size = Math.max(least, size * 8 / 9)) {
        blocks = near.map(l => lay(l, size, a.w));
        const gap = 72 * size / 102, own = blocks.slice(picked[0] - first, picked.at(-1) - first + 1);
        const worst = Math.max(...own.map((b, i) => b.h + (own[i + 1] ? gap + own[i + 1].h : 0)));
        if ((worst <= a.h * .64 && own.every(b => b.w <= a.w + 1)) || size <= least) break;
      }
      const gap = 72 * size / 102, tops = [];
      blocks.reduce((y, b, i) => { tops[i] = y; return y + b.h + gap; }, 0);
      const soft = new Map(), P = 40 * u;
      const copy = (i, level) => { // a line ready-made at one of five blurs
        const key = i * 5 + level;
        if (!soft.has(key)) {
          const c = newCanvas(a.w + 2 * P, blocks[i].h + 2 * P), g = c.getContext('2d');
          if (level) { const c0 = copy(i, 0); g.filter = `blur(${level * 3.86 / 4 / Math.sqrt(3) * 3 * u * size / (102 * u)}px)`; g.drawImage(c0, 0, 0); } else paint(g, blocks[i], o.align, P, P, a.w, ink, 1);
          soft.set(key, c);
        }
        return soft.get(key);
      };
      const back = fixed(g => {
        if (glass) { const x = a.x - pad, y = a.y - pad; ground(g, null); pane(g, x, y, a.w + pad * 2, a.h + pad * 2, 64 * u); }
        if (square) { g.save(); g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 60 * u; g.shadowOffsetY = 20 * u; roundRect(g, box.x, box.y, square, square, 72 * u); g.fillStyle = '#000'; g.fill(); g.restore(); g.save(); roundRect(g, box.x, box.y, square, square, 72 * u); g.clip(); coverFit(g, art, box.x, box.y, square, square); g.restore(); }
        pill(g, square ? a.x - pad : box.x);
      });
      const text = newCanvas(W, H), tg = text.getContext('2d');
      const starts = near.map(l => l.time ?? 0), fi = (picked[focus] ?? 0) - first;
      return (g, now) => {
        let pos = fi, scroll = tops[fi], live = null;
        if (now != null) {
          let i0 = 0; while (i0 < near.length - 1 && starts[i0 + 1] <= now) i0++;
          pos = 0; scroll = tops[0];
          for (let i = 1; i < near.length; i++) { pos += bezier((now - starts[i] + .12) / .4); scroll += (tops[i] - tops[i - 1]) * spring(now - starts[i] + .12); }
          live = i0;
        }
        g.drawImage(back, 0, 0);
        tg.clearRect(0, 0, W, H);
        const ax = o.align === 'center' ? a.x + a.w / 2 : o.align === 'right' ? a.x + a.w : a.x;
        near.forEach((_, i) => {
          const y = a.y + a.h * .36 + tops[i] - scroll, b = blocks[i];
          if (y > a.y + a.h || y + b.h < a.y) return;
          const lit = now == null ? (i === fi ? 1 : 0) : clamp(1 - Math.abs(i - pos), 0, 1);
          const [al, sc, bl] = depth(i - pos).map((v, k) => (k < 2 ? v + (1 - v) * lit * lit : v * (1 - lit)));
          tg.save(); tg.translate(ax, y + b.h / 2); tg.scale(sc, sc); tg.translate(-ax, -b.h / 2);
          const useFill = now == null ? i === fi && o.fill < 1 : i === live && b.timed;
          if (useFill) paint(tg, b, o.align, a.x, 0, a.w, ink, al, now == null ? shareOf(b, o.fill) : row => sung(row, now), .5);
          else if (bl < .05) paint(tg, b, o.align, a.x, 0, a.w, ink, al);
          else {
            const l = Math.min(4, bl / 3.86 * 4), l0 = Math.floor(l), f = l - l0;
            for (const [lv, k] of [[l0, 1 - f], [Math.min(4, l0 + 1), f]]) if (k > .01) { tg.globalAlpha = al * k; tg.drawImage(copy(i, lv), a.x - P, -P); }
          }
          tg.restore();
        });
        // lines leave softly at the top and bottom of their space
        tg.globalCompositeOperation = 'destination-in';
        const e = 60 * u, y0 = a.y - (glass ? 0 : e * .5), y1 = a.y + a.h + (glass ? 0 : e * .5), gr = tg.createLinearGradient(0, y0, 0, y1), k = e / (y1 - y0);
        gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(k, '#000'); gr.addColorStop(1 - k, '#000'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        tg.fillStyle = gr; tg.fillRect(0, 0, W, H); tg.globalCompositeOperation = 'source-over';
        g.drawImage(text, 0, 0);
      };
    },
    /** Quote: the chosen lines as large as they go, with the moment they are sung. */
    kutipan() {
      const head = 45 * u, a = area;
      const { size, blocks, total } = fitLines(Math.max(51 * u, Math.min(a.w / 6.2, 150 * u)), 40 * u, a.w, a.h, .42, head * 2.3);
      const top = coverPic && !wide ? a.y + (a.h - total) * .62 : a.y + (a.h - total) / 2;
      const back = fixed(g => { if (glass) { ground(g, null); pane(g, box.x, Math.max(box.y, top - 72 * u), box.r - box.x, Math.min(total + 144 * u, a.h + pad * 2), 64 * u); } pill(g, box.x); });
      const from = chosen[0]?.time ?? 0;
      return (g, now) => {
        g.drawImage(back, 0, 0);
        const f = capFont('Plus Jakarta Sans', 650, 40 * .745 * u), label = fmt(now == null ? from : Math.max(0, now));
        g.font = f; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
        const bw = 44 * u * .89 + 20 * u, w = bw + g.measureText(label).width, x = rowX(o.align, a.x, a.w, w), k = inAt(now, from - .8);
        g.globalAlpha = .65 * k; bars(g, x, top + head * .5, 40 * u, rgba(ink)); g.fillStyle = rgba(ink); g.fillText(label, x + bw, top + head * .5 + 14.5 * u); g.globalAlpha = 1;
        let y = top + head * 2.3;
        blocks.forEach((b, i) => {
          const e = inAt(now, from - .7 + i * .06), at = b.line.time ?? 0, on = now == null ? 1 : bezier((now - at) / .4);
          if (e > 0) paint(g, b, o.align, a.x, y + (1 - e) * size / 4, a.w, ink, e, now == null ? (o.fill < 1 && i === focus ? shareOf(b, o.fill) : null) : b.timed ? r => sung(r, now) : () => (on >= 1 ? 1 : on <= 0 ? 0 : on), .45);
          y += b.h + size * .42;
        });
      };
    },
    /** Tape: every row on its own strip of paper, a little crooked. */
    selotip() {
      const px = 36 * u, a = { x: box.x + px, y: box.y, w: box.r - box.x - 2 * px, h: box.b - pillH - 72 * u - box.y };
      const { size, blocks, total } = fitLines(Math.max(51 * u, a.w / 7.4), 34 * u, a.w, a.h, .5);
      const paper = glass ? null : dark || !o.ink ? (o.ink ? INK : PAPER) : PAPER, text = glass ? ink : o.ink ? ink : INK;
      const top = coverPic && !wide ? a.y + (a.h - total) * .7 : a.y + (a.h - total) / 2;
      const back = fixed(g => { pill(g, box.x); });
      const frost = glass && fixed(g => { ground(g, null); const s = newCanvas(W / 6, H / 6), x = s.getContext('2d'); x.filter = `blur(${8 * u}px) saturate(1.4)`; x.drawImage(g.canvas, -4, -4, s.width + 8, s.height + 8); g.imageSmoothingQuality = 'high'; g.drawImage(s, 0, 0, W, H); g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(0, 0, W, H); });
      return (g, now) => {
        g.drawImage(back, 0, 0);
        let y = top;
        blocks.forEach((b, i) => {
          const e = inAt(now, (b.line.time ?? 0) - .4), y0 = y;
          y += b.h + size * .5;
          if (e <= 0) return;
          const cx = rowX(o.align, a.x, a.w, b.w) + b.w / 2, cy = y0 + b.h / 2, zoom = 1.1667 - .1667 * e;
          g.save(); g.globalAlpha = e; g.translate(cx, cy); g.rotate((i % 2 ? 1.5 / PHI : -1.5) * e * Math.PI / 180); g.scale(zoom, zoom); g.translate(-cx, -cy);
          const strips = new Path2D();
          b.rows.forEach((r, k) => strips.rect(rowX(o.align, a.x, a.w, r.w) - px, y0 + k * b.step - 5 * u, r.w + 2 * px, b.step + 10 * u));
          for (const s of b.subs ?? []) s.rows.forEach((r, k) => strips.rect(rowX(o.align, a.x, a.w, r.w) - px, y0 + s.y + k * s.step - 5 * u, r.w + 2 * px, s.step + 10 * u));
          g.save(); g.shadowColor = 'rgba(0,0,0,.28)'; g.shadowBlur = 26 * u; g.shadowOffsetY = 9 * u; g.fillStyle = paper ? rgba(paper) : 'rgba(0,0,0,.35)'; g.fill(strips); g.restore();
          if (frost) { g.save(); g.clip(strips); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(frost, 0, 0); g.restore(); g.strokeStyle = 'rgba(255,255,255,.42)'; g.lineWidth = 1.5 * u; g.stroke(strips); }
          else { g.save(); g.clip(strips); const gr = g.createLinearGradient(0, y0, 0, y0 + b.h); gr.addColorStop(0, 'rgba(255,255,255,.1)'); gr.addColorStop(1, 'rgba(0,0,0,.05)'); g.fillStyle = gr; g.fillRect(0, y0 - size, W, b.h + 2 * size); g.restore(); }
          paint(g, b, o.align, a.x, y0, a.w, text, 1);
          g.restore();
        });
      };
    },
    /** Record: the cover turning on a record, the chosen lines beside or below it. */
    piringan() {
      const D = wide ? Math.min(box.b - box.y, W * .4) : Math.min(W * .76, (box.b - box.y) * (tall ? .47 : .42)), R = D / 2;
      const cx = wide ? box.x + R : W / 2, cy = wide ? H / 2 : box.y + R, gap = 64 * u;
      const a = wide ? { x: box.x + D + gap * 1.6 + pad, y: area.y, w: box.r - box.x - D - gap * 1.6 - pad * 2, h: area.h } : { x: area.x, y: box.y + D + gap + pad, w: area.w, h: area.h - D - gap };
      const { size, blocks, total } = fitLines(wide ? 92 * u : 84 * u, 30 * u, a.w, a.h, .4);
      const top = a.y + (a.h - total) / 2, disc = newCanvas(D, D);
      { // the part that turns: grooves and label
        const g = disc.getContext('2d'); g.translate(R, R);
        const ring = (r, c, lw) => { g.beginPath(); g.arc(0, 0, r, 0, 7); g.strokeStyle = c; g.lineWidth = lw; g.stroke(); };
        g.beginPath(); g.arc(0, 0, R, 0, 7); const base = g.createRadialGradient(0, 0, R * .4, 0, 0, R); base.addColorStop(0, '#1b1b1f'); base.addColorStop(1, '#0b0b0d'); g.fillStyle = base; g.fill();
        for (let r = R * .57; r < R * .97; r += Math.max(1.4, R * .0125)) ring(r, `rgba(255,255,255,${.03 + .035 * Math.abs(Math.sin(r * 12.9898 / R * 7))})`, Math.max(.6, u));
        for (const k of [.66, .79, .88]) ring(R * k, 'rgba(0,0,0,.75)', R * .012); // the pauses between songs
        ring(R * .988, 'rgba(255,255,255,.16)', 1.6 * u);
        const r = R * .52;
        g.save(); g.beginPath(); g.arc(0, 0, r, 0, 7); g.clip(); if (art) coverFit(g, art, -r, -r, 2 * r, 2 * r); else { g.fillStyle = rgba(seed.rgb); g.fill(); } g.restore();
        ring(r, 'rgba(0,0,0,.6)', 3 * u); ring(r * .32, 'rgba(255,255,255,.2)', 1.2 * u);
        g.beginPath(); g.arc(0, 0, R * .035, 0, 7); g.fillStyle = '#0c0d10'; g.fill(); ring(R * .037, 'rgba(255,255,255,.45)', 1.6 * u);
      }
      const back = fixed(g => {
        if (glass) { ground(g, null); pane(g, a.x - pad, Math.max(a.y - pad, top - 60 * u), a.w + pad * 2, Math.min(total + 120 * u, a.h + pad * 2), 64 * u); }
        g.save(); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 80 * u; g.shadowOffsetY = 28 * u; g.beginPath(); g.arc(cx, cy, R - 2 * u, 0, 7); g.fillStyle = '#0b0b0d'; g.fill(); g.restore();
        pill(g, wide ? a.x - pad : box.x);
      });
      const front = fixed(g => { // the part that stays: light on the grooves, and the arm
        g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.arc(cx, cy, R * .525, 0, 7, true); g.clip();
        const c = g.createConicGradient(-.9, cx, cy); for (const [p, v] of [[0, 0], [.05, .2], [.1, 0], [.48, 0], [.55, .15], [.62, 0], [1, 0]]) c.addColorStop(p, `rgba(255,255,255,${v})`); g.fillStyle = c; g.fillRect(cx - R, cy - R, D, D); g.restore();
        const px = cx + R * .98, py = cy - R * .8, tx = cx + R * .66, ty = cy + R * .38; // from its pivot to the needle
        g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 16 * u; g.shadowOffsetY = 9 * u; g.shadowOffsetX = 5 * u; g.lineCap = g.lineJoin = 'round';
        const metal = g.createLinearGradient(px - 20 * u, 0, px + 14 * u, 0); metal.addColorStop(0, '#f4f5f7'); metal.addColorStop(1, '#a9adb6');
        g.strokeStyle = metal; g.lineWidth = 11 * u; g.beginPath(); g.moveTo(px, py); g.lineTo(px - R * .03, cy - R * .02); g.quadraticCurveTo(px - R * .05, cy + R * .14, tx, ty); g.stroke();
        g.translate(tx, ty); g.rotate(.95); g.fillStyle = '#eceef1'; roundRect(g, -13 * u, -10 * u, 26 * u, 58 * u, 8 * u); g.fill(); g.restore();
        for (const [r, c] of [[34, '#d9dce1'], [21, '#8d919b'], [8, '#f6f7f9']]) { g.beginPath(); g.arc(px, py, r * u, 0, 7); g.fillStyle = c; g.fill(); }
      });
      const from = chosen[0]?.time ?? 0;
      return (g, now) => {
        g.drawImage(back, 0, 0);
        g.save(); g.translate(cx, cy); if (now != null) g.rotate((now - from) * .8); g.imageSmoothingQuality = 'high'; g.drawImage(disc, -R, -R); g.restore();
        g.drawImage(front, 0, 0);
        let y = top;
        blocks.forEach((b, i) => {
          const at = b.line.time ?? 0, on = now == null ? (i === focus || !timedSong ? 1 : 0) : bezier((now - at + .1) / .4), gone = now == null || !blocks[i + 1] ? 0 : bezier((now - (blocks[i + 1].line.time ?? 1e9) + .1) / .4);
          if (now != null && b.timed && on > 0 && gone <= 0) paint(g, b, o.align, a.x, y, a.w, ink, 1, r => sung(r, now), .42);
          else if (now == null && on && o.fill < 1) paint(g, b, o.align, a.x, y, a.w, ink, 1, shareOf(b, o.fill), .42);
          else paint(g, b, o.align, a.x, y, a.w, ink, .42 + .58 * Math.max(0, on - gone));
          y += b.h + size * .4;
        });
      };
    },
    /** Words: one line at a time in letters as large as they go. In a video every word comes when it is sung. */
    kata() {
      const a = coverPic && !wide ? { ...area, y: area.y + area.h * .12, h: area.h * .88 } : area, told = chosen.map(l => ({ ...l, time: l.time ?? 0, end: l.end ?? (l.time ?? 0) + 4 }));
      const sub = i => chosen[i]?.sub?.length ? lay({ text: '', sub: chosen[i].sub }, 84 * u, a.w) : null;
      const set = whole => verses(told, a.w / a.h, whole).map(v => {
        const s = sub(v.line), room = a.h - (s ? s.h + 30 * u : 0), k = Math.min(1, o.size ?? 1);
        const probe = v.rows.map(r => { pen.font = fontFor(100); const gap = pen.measureText(' ').width; let x = 0; const words = r.words.map(w => { const wide = pen.measureText(w.text).width, at = x; x += wide + (w.space ? gap : 0); return { ...w, x: at, wide }; }); const last = words.at(-1); return { words, wide: last.x + last.wide, scale: r.scale }; });
        const fit = fillRows(probe.map(r => ({ scale: r.scale, wide: r.wide / 100 * r.scale, tall: r.scale })), a.w * k, room * k), used = fit.height + (s ? s.h + 30 * u : 0);
        let y = a.y + (a.h - used) / 2;
        const rows = probe.map((r, i) => { const cap = r.scale * fit.sizes[i], w = r.wide * cap / 100, row = { ...r, cap, y: y + cap, x: rowX(o.align, a.x, a.w, w), k: cap / 100 }; y += cap + fit.gap; return row; });
        return { ...v, rows, sub: s, subY: y - fit.gap + 30 * u };
      });
      const sets = set(false), stills = set(true);
      const back = fixed(g => { if (glass) { ground(g, null); pane(g, box.x, box.y, box.r - box.x, area.h + pad * 2, 64 * u); } pill(g, box.x); });
      const word = (g, r, w, alpha, zoom = 1) => { g.save(); g.globalAlpha *= alpha; g.translate(r.x + (w.x + w.wide / 2) * r.k, r.y - r.cap / 2); g.scale(zoom, zoom); g.fillText(w.text, -w.wide * r.k / 2, r.cap / 2); g.restore(); };
      return (g, now) => {
        g.drawImage(back, 0, 0);
        let v = stills.find(s => s.line === focus) ?? stills[0], leave = 0;
        if (now != null) { const i = sets.findLastIndex(s => s.start - .08 <= now); v = sets[i]; if (sets[i + 1]) leave = clamp((now - sets[i + 1].start + .26) / .18, 0, 1); }
        if (!v) return;
        g.save(); g.fillStyle = rgba(ink); g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.globalAlpha = 1 - leave;
        const count = v.rows.reduce((n, r) => n + r.words.length, 0); let n = 0;
        for (const r of v.rows) {
          g.font = fontFor(r.cap);
          for (const w of r.words) { const e = now == null ? 1 : spring((now - w.time + .08) * 1.3); n++; if (e > 0) word(g, r, w, now == null ? (n / count <= o.fill + .001 ? 1 : .4) : Math.min(1, e * 1.4), .82 + .18 * e); }
        }
        if (v.sub) paint(g, v.sub, o.align, a.x, v.subY, a.w, ink, 1);
        g.restore();
      };
    },
    /** Player: the song as it looks while it plays. */
    pemutar() {
      const lyric = chosen.length > 0, q = 18, ap = 264, vol = o.cardVolume;
      const info = 24.4 + 27.2 + (lyric ? 25.6 : 0), bar = info + 21.8, times = bar + 6.6 + 18, ctl = bar + 6.6 + 35.8, volY = ctl + 34, foot = ctl + (vol ? 66 : 42);
      const pw = 300, ph = q + ap + foot + 20, lw = q * 2 + ap * 2 + 24, lh = Math.max(300, foot + 12 - 14 + 2 * q);
      const aw = W - 2 * m, ah = H - 2 * (tall ? 200 * u : 64 * u);
      const side = Math.min(aw / lw, ah / lh) > Math.min(aw / pw, ah / ph), S = side ? Math.min(aw / lw, ah / lh) : Math.min(aw / pw, ah / ph);
      const cw = (side ? lw : pw) * S, ch = (side ? lh : ph) * S, ox = (W - cw) / 2, oy = (H - ch) / 2;
      const X = side ? ox + (q + ap + 24) * S : ox + q * S, Y = side ? oy + (lh - foot - 28) / 2 * S : oy + (q + ap) * S, L = ap * S, R = X + L;
      const artX = ox + q * S, artY = side ? oy + (lh - ap) / 2 * S : oy + q * S;
      const ic = (g, name, cx, cy, size, color, solid) => { g.save(); g.translate(cx - size / 2, cy - size / 2); g.scale(size / 24, size / 24); const p = iconPath(name); if (solid) { g.fillStyle = color; g.fill(p); g.lineWidth = .5; } else g.lineWidth = 1.9; g.strokeStyle = color; g.lineCap = g.lineJoin = 'round'; g.stroke(p); g.restore(); };
      const back = fixed(g => {
        if (glass) { ground(g, null); pane(g, ox - 10 * S, oy - 10 * S, cw + 20 * S, ch + 20 * S, 30 * S); }
        g.save(); g.shadowColor = 'rgba(0,0,0,.42)'; g.shadowBlur = 26 * S; g.shadowOffsetY = 9 * S; roundRect(g, artX, artY, L, L, 14 * S); g.fillStyle = rgba(seed.rgb); g.fill(); g.restore();
        g.save(); roundRect(g, artX, artY, L, L, 14 * S); g.clip(); if (art) coverFit(g, art, artX, artY, L, L); g.restore();
        roundRect(g, artX, artY, L, L, 14 * S); g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = .7 * S; g.stroke();
        g.textAlign = 'left'; g.textBaseline = 'alphabetic';
        const f1 = capFont(o.font, Math.max(600, o.weight), 10.1 * S), f2 = capFont(o.font, 500, 9.6 * S), room = L - 34 * S;
        g.fillStyle = rgba(ink); g.font = f1; g.fillText(ellipsis(g, t.title, room), X, Y + (24.4 + 10.1) * S);
        g.fillStyle = rgba(ink, .6); g.font = f2; g.fillText(ellipsis(g, t.artist ?? '', room), X, Y + (24.4 + 27.2) * S);
        ic(g, 'heart', R - 9 * S, Y + (24.4 + 13) * S, 19 * S, rgba(ink, .9));
        const cy = Y + ctl * S, mid = X + L / 2;
        ic(g, 'prev', mid - 61.4 * S, cy, 27 * S, rgba(ink), true); ic(g, playing ? 'pause' : 'play', mid, cy, 33 * S, rgba(ink), true); ic(g, 'next', mid + 61.4 * S, cy, 27 * S, rgba(ink), true);
        if (vol) { const y = Y + volY * S, h = 5 * S; roundRect(g, X + 20 * S, y - h / 2, L - 40 * S, h, h / 2); g.fillStyle = rgba(ink, .24); g.fill(); roundRect(g, X + 20 * S, y - h / 2, (L - 40 * S) * clamp(o.volume, .02, 1), h, h / 2); g.fillStyle = rgba(ink, .85); g.fill(); ic(g, 'mute', X + 6 * S, y, 12 * S, rgba(ink, .6)); ic(g, 'volume', R - 6 * S, y, 12 * S, rgba(ink, .6)); }
        const fy = Y + foot * S; ic(g, 'lyrics', X + L * .1, fy, 16 * S, rgba(ink, .6)); bars(g, mid - 7.5 * S, fy, 17 * S, rgba(ink, .85)); ic(g, 'queue', R - L * .1, fy, 16 * S, rgba(ink, .6));
      });
      const at = chosen[focus]?.time ?? (t.duration ? t.duration * .38 : 60), fl = capFont(o.font, Math.max(550, o.weight - 100), 9.6 * S);
      const one = (g, i, alpha, dy, now) => {
        const l = chosen[i] ?? null; if (!l || alpha <= 0) return;
        let b = layout(pen, l, fl, 9.6 / .745 * S, 1e6);
        const k = Math.min(1, L / b.w);
        g.save(); g.translate(X, Y + (24.4 + 27.2 + 25.6 - 9.6) * S + dy); g.scale(k, k);
        paint(g, { ...b, step: b.size * .745 / .72 }, k < 1 ? 'left' : o.align, 0, 0, L / k, ink, alpha, now == null ? (o.fill < 1 ? shareOf(b, o.fill) : null) : b.timed ? r => sung(r, now) : null, .45);
        g.restore();
      };
      return (g, now) => {
        g.drawImage(back, 0, 0);
        const time = now ?? at, dur = t.duration || Math.max(200, time + 30), p = clamp(time / dur, 0, 1), h = 6.6 * S, y = Y + bar * S;
        roundRect(g, X, y, L, h, h / 2); g.fillStyle = rgba(ink, .24); g.fill();
        g.save(); roundRect(g, X, y, L, h, h / 2); g.clip(); g.fillStyle = rgba(ink, .92); g.fillRect(X, y, L * p, h); g.restore();
        g.font = capFont(o.font, 600, 7.6 * S); g.fillStyle = rgba(ink, .6); g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillText(fmt(time), X, Y + times * S);
        g.textAlign = 'right'; g.fillText('-' + fmt(dur - time), R, Y + times * S); g.textAlign = 'left';
        if (!lyric) return;
        if (now == null) { one(g, focus, 1, 0, null); return; }
        let i = -1; while (i < chosen.length - 1 && (chosen[i + 1].time ?? 0) - .15 <= now) i++;
        const e = i < 0 ? 0 : bezier((now - chosen[i].time + .15) / .4);
        one(g, i - 1, 1 - e, -e * 9 * S, now); one(g, i, e, (1 - e) * 9 * S, now);
      };
    },
  };
  const brand = o.brand && fixed(g => {
    const y = H - (tall ? 130 : 46) * u, cap = 23 * u; g.font = capFont('Plus Jakarta Sans', 650, cap); g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    const w = g.measureText('rythMe').width + cap * 2, x = (W - w) / 2; g.globalAlpha = .8; g.fillStyle = rgba(ink); logo(g, x, y, cap * 1.5, rgba(ink)); g.fillText('rythMe', x + cap * 2, y + cap / 2);
  });
  const draw = (chosen.length || o.look === 'pemutar' ? looks[o.look] : () => () => {})();
  return { W, H, ink, draw(g, now = null) { g.save(); g.clearRect(0, 0, W, H); ground(g, now); draw(g, now); if (brand) g.drawImage(brand, 0, 0); g.restore(); } };
}
/** Colours that go with a cover: for flat grounds and for the text. */
export const groundColors = pal => [...pal.slice(0, 4).flatMap(p => [tone(p.h, Math.min(p.c, 60), 34), tone(p.h, Math.min(p.c, 46), 80)]).slice(0, 7), INK, PAPER];
export const inkColors = pal => [WHITE, INK, ...pal.slice(0, 4).map(p => tone(p.h, Math.min(p.c, 40), 88))];
export { fontOf };
