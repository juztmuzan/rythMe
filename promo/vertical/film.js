/* The vertical rythMe film: 1080×1920, 19.8 s, one beat = 0.6 s (100 BPM).
   One ball carries the whole film. It is the play button, the ball that hops along the lyrics, the sun on a cover, the
   finger on a sound style, and in the end the middle ring of the logo.

   beat   what happens                                                          song
   0      "press ▶ play"                                                        silence
   1      the button is pressed; it turns into the ball                         starts, quiet
   3–7    the ball lands on each word of a line, and the word lights up         quiet
   8      the ball holds its breath                                             fill
   9      "rythMe" slams in on pink; the ball hops over the letters             drums and bass come in
   13     the ball rises as a sun over a field of light                         new bar
   15–18  a cover closes around it; a new song and a new colour on every beat
   19     violet: the ball falls into "bend it", which bends like a rope
   21     sound styles slam in; the ball presses Orbit and starts to orbit      new bar
   25     cream: "send it"                                                      new bar
   26–28  lyric cards and song posters land on the half beats
   29     the ball becomes the logo; name and tagline                           new bar
   33     end                                                                   faded out
   Everything is a pure function of time: seek(t) draws any moment on its own. */
const W = 1080, H = 1920, BEAT = .6, END = 33 * BEAT, TAU = Math.PI * 2;
window.VIDEO = { w: W, h: H, duration: END };
const INK = '#0A0910', CREAM = '#FFF3E0', PINK = '#FF4F8B', ORANGE = '#FF9D6B', VIOLET = '#6A4DFF', LILAC = '#D3B8FF', BLUE = '#3F7BFF', CYAN = '#7DE3FF';

// ---- Time and motion ----------------------------------------------------------------------------------------------
function spring(t, w = 14, z = .82) {
  if (t <= 0) return 0;
  if (z >= 1) return 1 - Math.exp(-w * t) * (1 + w * t);
  const wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + (z * w / wd) * Math.sin(wd * t));
}
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, k) => a + (b - a) * k;
const seg = (t, a, b) => clamp((t - a) / (b - a));
const ease = x => (x = clamp(x), x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const out = x => 1 - (1 - clamp(x)) ** 3, into = x => clamp(x) ** 3;
/** Seeded random numbers (mulberry32). */
const noise = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let v = Math.imul(seed ^ (seed >>> 15), 1 | seed); v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v; return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
/** Springs from beat `b`; w and z are given per second, as in the skill. */
const hit = (B, b, w = 14, z = .62) => spring((B - b) * BEAT, w, z);
/** 1 right after beat `b`, gone soon after. */
const flash = (B, b, speed = 7) => B < b ? 0 : Math.exp(-(B - b) * speed);
/** The push of the drums: only after they come in. */
const kick = B => B < 9 || B > 31 ? 0 : Math.exp(-(B % 1) * 5) * (B % 4 < 2 && B % 4 >= 1 ? 1 : .8);

// ---- Canvas --------------------------------------------------------------------------------------------------------
const stage = document.getElementById('stage'), c = stage.getContext('2d', { alpha: false, willReadFrequently: location.search.includes('render') });
const sheet = (w, h, paint) => { const k = document.createElement('canvas'); k.width = w; k.height = h; paint(k.getContext('2d'), w, h); return k; };
const font = (size, weight = 800, face = 'Jakarta') => `${weight} ${size}px ${face}`;
function write(str, x, y, size, { colour = '#fff', weight = 800, face = 'Jakarta', align = 'center', alpha = 1, track = -.045, stroke = 0 } = {}) {
  if (alpha <= 0) return; c.save(); c.globalAlpha *= alpha; c.font = font(size, weight, face); c.letterSpacing = `${size * track}px`; c.textAlign = align; c.textBaseline = 'alphabetic';
  if (stroke) { c.strokeStyle = colour; c.lineWidth = stroke; c.lineJoin = 'round'; c.strokeText(str, x, y); } else { c.fillStyle = colour; c.fillText(str, x, y); } c.restore();
}
const widths = new Map();
/** Where every letter of a word sits when the word is centred on 0. */
function letters(str, size, weight = 800, track = -.045) {
  const key = str + size + weight; if (widths.has(key)) return widths.get(key);
  c.save(); c.font = font(size, weight); c.letterSpacing = `${size * track}px`; c.textAlign = 'left';
  const at = [...str].map((_, i) => c.measureText(str.slice(0, i)).width), all = c.measureText(str).width - size * track; c.restore();
  const list = [...str].map((ch, i) => ({ ch, x: at[i] - all / 2, w: (at[i + 1] ?? all) - at[i] })); list.width = all; widths.set(key, list); return list;
}
/** Letters that each get their own place, scale, lean and size of ink. */
function setLetters(str, x, y, size, colour, how, weight = 800) {
  for (const [i, l] of letters(str, size, weight).entries()) { const h = how(i, l) ?? {}; if ((h.alpha ?? 1) <= 0) continue; c.save(); c.globalAlpha *= h.alpha ?? 1;
    c.translate(x + l.x + l.w / 2 + (h.x ?? 0), y + (h.y ?? 0)); if (h.turn) { c.translate(0, -size * .28); c.rotate(h.turn); c.translate(0, size * .28); } if (h.skew) c.transform(1, 0, h.skew, 1, 0, 0); c.scale(h.sx ?? h.s ?? 1, h.sy ?? h.s ?? 1);
    c.font = font(size, weight); c.textAlign = 'left'; c.fillStyle = colour; c.fillText(l.ch, -l.w / 2, 0); c.restore(); }
}
const disc = (x, y, r, colour) => { if (r <= 0) return; c.fillStyle = colour; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
const ringAt = (x, y, r, width, colour, alpha = 1) => { if (alpha <= 0 || r <= 0) return; c.save(); c.globalAlpha *= alpha; c.strokeStyle = colour; c.lineWidth = width; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke(); c.restore(); };
const fill = colour => { c.fillStyle = colour; c.fillRect(0, 0, W, H); };
/** What `paint` draws is only seen inside a circle that grows from (x, y) to the whole frame. */
const opening = (B, b, long = .42) => B < b ? 0 : lerp(.07, 1, out(seg(B, b, b + long)));   // never an empty first frame
function flood(x, y, k, paint) { if (k <= 0) return; if (k >= 1) return paint(); c.save(); c.beginPath(); c.arc(x, y, k * Math.hypot(Math.max(x, W - x), Math.max(y, H - y)), 0, TAU); c.clip(); paint(); c.restore(); }
const box = (x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };

// ---- Paint made once ----------------------------------------------------------------------------------------------
const glow = colour => sheet(256, 256, (g) => { const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); for (let i = 0; i <= 10; i++) r.addColorStop(i / 10, colour + Math.round(255 * (1 - i / 10) ** 2.2).toString(16).padStart(2, '0')); g.fillStyle = r; g.fillRect(0, 0, 256, 256); });
const GLOW = Object.fromEntries(Object.entries({ CREAM, PINK, ORANGE, VIOLET, BLUE, CYAN }).map(([k, v]) => [k, glow(v)]));
const light = (g, x, y, r, alpha) => { c.save(); c.globalAlpha *= clamp(alpha); c.globalCompositeOperation = 'lighter'; c.drawImage(g, x - r, y - r, r * 2, r * 2); c.restore(); };
const VIGNETTE = sheet(270, 480, (g, w, h) => { const r = g.createRadialGradient(w / 2, h * .47, h * .22, w / 2, h * .47, h * .66); r.addColorStop(0, '#0000'); r.addColorStop(1, '#0009'); g.fillStyle = r; g.fillRect(0, 0, w, h); });
const GRAIN = [1, 2, 3, 4].map(s => sheet(360, 360, (g, w, h) => { const r = noise(s * 977), d = g.createImageData(w, h); for (let i = 0; i < d.data.length; i += 4) { const v = r() < .5 ? 0 : 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = r() * 13; } g.putImageData(d, 0, 0); }));

// ---- The ball -----------------------------------------------------------------------------------------------------
/** Contacts: [beat, x, y, how high it flies on the way there]. Between two contacts it follows a throw. */
function thrown(B, stops) {
  if (B <= stops[0][0]) return { x: stops[0][1], y: stops[0][2], v: 0, squash: 0 };
  let i = stops.length - 1; while (B < stops[i][0]) i--;
  const a = stops[i], b = stops[i + 1], squash = i ? Math.exp(-(B - a[0]) * 11) * Math.cos((B - a[0]) * 16) : 0;
  if (!b) return { x: a[1], y: a[2], v: 0, squash };
  const k = (B - a[0]) / (b[0] - a[0]), top = b[3] ?? 200, up = 4 * k * (1 - k) * top;
  return { x: lerp(a[1], b[1], k), y: lerp(a[2], b[2], k) - up, v: ((b[2] - a[2]) - 4 * top * (1 - 2 * k)) / (b[0] - a[0]) / BEAT, squash };
}
function ball(p, r, colour, shine = 0, g = GLOW.CREAM) {
  if (shine) light(g, p.x, p.y, r * 5, shine);
  const stretch = clamp(Math.abs(p.v ?? 0) / 9000, 0, .16), q = (p.squash ?? 0) * .26;
  c.save(); c.translate(p.x, p.y + r * q); c.scale(1 + q - stretch * .6, 1 - q + stretch); disc(0, 0, r, colour); c.restore();
}

// ---- 1. Press play (beat 0–3) -------------------------------------------------------------------------------------
const R = 34;                                              // the ball, when it is a ball
function press(B) {
  fill(INK); const k = hit(B, 1, 16, .5), gone = into(seg(B, 2.05, 2.75)), hold = seg(B, .3, 1) * (1 - k);
  for (const [i, g] of [[0, GLOW.ORANGE], [1, GLOW.VIOLET], [2, GLOW.BLUE]]) light(g, W / 2 + (i - 1) * 330, 930 + (i === 1 ? -160 : 120), 760, (.16 + .3 * flash(B, 1, 1.1)) * (1 - gone));
  for (const [i, col] of [ORANGE, LILAC, BLUE].entries()) { const q = seg(B, 1 + i * .16, 2.7 + i * .16); ringAt(W / 2, 930, 150 + out(q) * 760, 26 * (1 - q) + 1, col, B > 1 + i * .16 ? (1 - q) ** 1.4 : 0); }
  const jolt = flash(B, 1, 5) * 34;
  setLetters('press', W / 2, 640 - jolt - gone * 1100, 290, '#fff', (i) => ({ y: -40 * (1 - hit(B, -1.4 + i * .1, 12, .7)), sy: 1 + gone * .5 }));
  setLetters('play', W / 2, 1370 + jolt + gone * 1100, 290, '#fff', (i) => ({ sy: 1 + gone * .5 }));
  const r = lerp(lerp(158, 134, ease(hold)), 158, k), end = ease(seg(B, 1.9, 2.5));
  const p = B < 2.2 ? { x: W / 2, y: 930, v: 0, squash: 0 } : thrown(B, [[2.2, W / 2, 930], [3, ...WORDS[0].top, 150]]);
  if (B < 3) ball(p, lerp(r, R, end), CREAM, .34 * (1 - hold * .5));
  const tri = 1 - out(seg(B, 1.05, 1.6)); if (tri > 0) { c.save(); c.translate(W / 2 + 10 * tri, 930); c.scale(tri * r / 158, tri * r / 158); c.fillStyle = INK; c.strokeStyle = INK; c.lineWidth = 18; c.lineJoin = 'round'; c.beginPath(); c.moveTo(-40, -58); c.lineTo(58, 0); c.lineTo(-40, 58); c.closePath(); c.fill(); c.stroke(); c.restore(); }
}

// ---- 2. Every word (beat 3–9): the app's lyric view, drawn at the size of the frame ------------------------------
const LS = 148, LEFT = 84, ROW = LS * 1.2, TOP = 850;
const LINE = [['Every', 0, 3, 4], ['word', 0, 4, 5], ['lands', 1, 5, 5.9], ['right', 1, 6, 6.5], ['on', 2, 6.5, 7], ['time', 2, 7, 8.2]];
let WORDS;
function measure() { c.font = font(LS); c.letterSpacing = `${-.035 * LS}px`; const pen = [LEFT, LEFT, LEFT];
  WORDS = LINE.map(([str, row, from, to]) => { const w = c.measureText(str).width, x = pen[row]; pen[row] += w + LS * .24; const y = TOP + row * ROW; return { str, x, w, y, from, to, top: [x + w * .5, y - LS * .92 - R] }; }); }
const PAST = ['Press play and', 'the dark lights up'], NEXT = ['The room turns', 'the colour of', 'the song'];
function lyrics(B) {
  const from = clamp(hit(B, 2.45, 9, 1)), breath = ease(seg(B, 7.9, 8.85)); if (from <= 0) return;
  light(GLOW.ORANGE, 160, 560, 900, .15 * from * (1 - breath)); light(GLOW.VIOLET, 960, 1300, 1000, .22 * from * (1 - breath));
  c.save(); const s = lerp(1, 1.05, seg(B, 3, 8)) * (1 - breath * .22); c.translate(W / 2, 960); c.scale(s, s); c.translate(-W / 2, -960 + (1 - from) * 700); c.globalAlpha = from * (1 - breath);
  const o = { align: 'left', track: -.035 }, dim = LS * .62;
  PAST.forEach((l, i) => write(l, LEFT, TOP - LS * 1.72 - (1 - i) * dim * 1.2, dim, { ...o, alpha: .3 }));
  NEXT.forEach((l, i) => write(l, LEFT, TOP + ROW * 2 + LS * 1.02 + i * dim * 1.2, dim, { ...o, alpha: .26 - i * .07 }));
  for (const w of WORDS) { const k = seg(B, w.from, w.from + (w.to - w.from) * .85), lift = B < w.from ? 0 : Math.exp(-(B - w.from) * 5) * Math.cos((B - w.from) * 9) * 16;
    write(w.str, w.x, w.y + lift, LS, { ...o, alpha: .3 }); if (k <= 0) continue;
    c.save(); const edge = w.x + (w.w + 70) * k, g = c.createLinearGradient(edge - 70, 0, edge, 0); g.addColorStop(0, '#fff'); g.addColorStop(1, '#fff0');
    write(w.str, w.x, w.y + lift, LS, { ...o, colour: k >= 1 ? '#fff' : g }); c.restore(); }
  c.restore();
}
function hopper(B) {
  const stops = WORDS.map((w, i) => [w.from, ...w.top, i ? 130 : 150]), last = stops[5];
  if (B < 8) { const p = thrown(B, [...stops, [8, W / 2, 880, 330]]); ball(p, R, CREAM, .3 + .4 * WORDS.reduce((a, w) => a + flash(B, w.from, 6), 0)); return; }
  const q = seg(B, 8, 9), shake = into(q) * 9; ball({ x: W / 2 + Math.sin(B * 97) * shake, y: 880 + Math.cos(B * 83) * shake, squash: Math.exp(-(B - 8) * 9) * .6 }, lerp(R, 14, ease(q)) + into(q) * 34, CREAM, .3 + q * .7);
  for (let i = 0; i < 3; i++) { const k = seg(B, 8 + i * .2, 8.6 + i * .13); ringAt(W / 2, 880, lerp(620 - i * 60, 20, ease(k)), 3 + 5 * k, [ORANGE, LILAC, BLUE][i], k > 0 && k < 1 ? k * .9 : 0); }
}

// ---- 3. rythMe (beat 9–13) ----------------------------------------------------------------------------------------
const NAME = 'rythMe', NS = 286, NY = 1000, HOPS = [10, 10.5, 11, 11.5, 12, 12.5], CAP = { r: .56, y: .56, t: .7, h: .75, M: .72, e: .56 };
function name(B) {
  const k = opening(B, 9);
  flood(W / 2, 880, k, () => { fill(PINK);
    for (let i = 0; i < 5; i++) { const b = 9 + i, q = seg(B, b, b + 1.7); ringAt(W / 2, 900, 80 + out(q) * 1150, 130 * (1 - q), '#FF7AA8', B > b ? .75 * (1 - q) : 0); }
    const at = letters(NAME, NS), push = lerp(1.05, 1, clamp(hit(B, 9, 8, 1))) + (B - 9) * .008;
    c.save(); c.translate(W / 2, NY); c.scale(push, push); c.translate(-W / 2, -NY);
    setLetters(NAME, W / 2, NY, NS, INK, (i) => { const s = hit(B, 9 + i * .12, 17, .5), hop = HOPS[i], q = B < hop ? 0 : Math.exp(-(B - hop) * 6) * Math.cos((B - hop) * 13); return { y: (1 - s) * (i % 2 ? 900 : -900), sy: 1 - q * .24, sx: 1 + q * .1, alpha: B > 9 + i * .12 ? 1 : 0 }; });
    const cap = out(seg(B, 10, 10.6)); write('A music player', W / 2, NY + 210 + (1 - cap) * 60, 74, { colour: INK, weight: 700, alpha: cap }); const cap2 = out(seg(B, 10.5, 11.1)); write('for Windows', W / 2, NY + 300 + (1 - cap2) * 60, 74, { colour: INK, weight: 700, alpha: cap2 });
    c.restore();
    const spots = at.map((l, i) => [HOPS[i], W / 2 + l.x + l.w / 2, NY - NS * CAP[l.ch] - R * 1.25, i ? 170 : 330]);
    const p = thrown(B, [[9, W / 2, 880], ...spots, [13, ...SUN, 200]]); if (B < 13) ball(p, lerp(R * 1.25, SUNR * .5, into(seg(B, 12.6, 13))), CREAM);
  });
  const white = B < 9 ? 0 : (1 - seg(B, 9, 9.5)) ** 2; if (white > 0) { ringAt(W / 2, 880, out(seg(B, 9, 9.5)) * 1250, 60 * white, CREAM, white); }
}

// ---- 4. Every song has a colour (beat 13–19) ----------------------------------------------------------------------
const COVER = 780, CX = (W - COVER) / 2, CY = 462, SUN = [CX + COVER * .5, CY + COVER * .406], SUNR = COVER * .2185;
const SONGS = ['lantern', 'tidepool', 'northbound', 'afterglow'], FIELD = [];
for (let j = 0; j < 72; j++) for (let i = -40; i <= 40; i++) FIELD.push([i + (j % 2) * .5, j]);
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), mixed = (a, b, k) => { const q = hex(b); return '#' + hex(a).map((v, i) => Math.round(clamp(lerp(v, q[i], k), 0, 255)).toString(16).padStart(2, '0')).join(''); };
function field(B) {                                       // a sea of dots in perspective; the drums send rings through it
  const tint = hit(B, 14, 8, 1), rise = clamp(hit(B, 13, 7, 1)), low = mixed('#A83A78', '#12808C', tint), high = mixed('#FFD9B0', '#C8FFF4', tint);
  for (const [i, j] of FIELD) { const z = 2.5 + (71 - j) * .34, x = i * .36, near = 1 / z, sx = W / 2 + x * near * 1250; if (sx < -30 || sx > W + 30) continue;
    const r = Math.hypot(x, z - 13); let h = Math.sin(r * 1.3 - B * 2.4) * .2 + Math.sin(x * .9 + z * .7 + B) * .12;
    for (let b = 13; b <= Math.min(16, Math.floor(B)); b++) { const d = r - (B - b) * 11; h += Math.exp(-d * d * .3) * Math.exp(-(B - b) * .55) * 1.25; }
    const sy = 1020 + (1.62 - h * .62 * rise) * near * 1250, path = Math.exp(-((sx - W / 2) ** 2) / 26000) * .55, k = clamp(h * .62 + .16 + path);
    c.globalAlpha = clamp((26.6 - z) / 7) * (.34 + .66 * k) * rise; c.fillStyle = mixed(low, high, k); c.beginPath(); c.arc(sx, sy, near * (9 + 24 * k), 0, TAU); c.fill(); }
  c.globalAlpha = 1;
}
function colour(B) {
  const k = opening(B, 13, .4); flood(...SUN, k, () => {
    const tint = hit(B, 14, 8, 1), sky = c.createLinearGradient(0, 0, 0, 1022); sky.addColorStop(0, INK); sky.addColorStop(1, mixed('#6B2147', '#0B5560', tint)); fill(INK); c.fillStyle = sky; c.fillRect(0, 0, W, 1022);
    const n = Math.floor(B) - 15;
    if (B < 15.5) { const g = c.createLinearGradient(0, 1020, 0, 1600); g.addColorStop(0, '#0A0910'); g.addColorStop(1, '#050409'); light(GLOW.ORANGE, SUN[0], SUN[1], 720, .55 * (1 - tint * .5)); light(GLOW.CYAN, SUN[0], SUN[1], 720, .4 * tint); disc(...SUN, SUNR * lerp(.5, 1, hit(B, 13, 12, .55)) * (1 + .03 * kick(B)), CREAM); c.fillStyle = g; c.fillRect(0, 1020, W, H); c.save(); c.globalAlpha = .5; c.translate(W / 2, 1020); c.scale(1, .16); light(GLOW.CREAM, 0, 0, 620, .75); c.restore(); field(B); }
    for (let i = 0; i <= Math.min(3, n); i++) { const b = 15 + i, song = SONGS[i], q = out(seg(B, b, b + .42)); if (i < n - 1) continue;
      flood(...SUN, i ? q : out(seg(B, 15, 15.45)), () => { const a = IMG['back-' + song], u = seg(B, b, b + 1.4), s = 1.06 + u * .05; for (const [j, im] of a.entries()) { c.globalAlpha = j ? u : 1; const h = H * s, w = h * im.width / im.height; c.drawImage(im, (W - w) / 2 - 160 * (u - .5), (H - h) / 2, w, h); } c.globalAlpha = 1; }); }
    if (n >= 0) { const m = Math.min(n, 3), b = 15 + m, first = hit(B, 15, 15, .6), punch = 1 + .045 * flash(B, b, 5), lean = (m % 2 ? 1 : -1) * .035 * flash(B, b, 4) * (m ? 1 : 0);
      c.save(); c.translate(W / 2, CY + COVER / 2); c.rotate(lean); c.scale(punch, punch); c.translate(-W / 2, -CY - COVER / 2);
      c.save(); c.shadowColor = '#0008'; c.shadowBlur = 90; c.shadowOffsetY = 40; c.fillStyle = '#0004'; const e = lerp(SUNR, 0, first), X = lerp(SUN[0] - SUNR, CX, first), Y = lerp(SUN[1] - SUNR, CY, first), S = lerp(SUNR * 2, COVER, first), rad = lerp(SUNR, 62, clamp(first)); box(X, Y, S, S, rad); c.fill(); c.restore();
      c.save(); box(X, Y, S, S, rad); c.clip(); for (let i = Math.max(0, m - 1); i <= m; i++) { const q = i && i === m ? out(seg(B, 15 + i, 15.4 + i)) : 1; c.save(); if (q < 1) { c.beginPath(); c.arc(...SUN, SUNR * .6 + q * COVER, 0, TAU); c.clip(); } S > COVER ? c.drawImage(IMG['cover-' + SONGS[i]], X, Y, S, S) : c.drawImage(IMG['cover-' + SONGS[i]], CX, CY, COVER, COVER); c.restore(); } c.restore();
      const bar = out(seg(B, 15.1, 15.6)), im = IMG['player-' + SONGS[m]], hh = COVER * im.height / im.width; c.globalAlpha = bar; c.drawImage(im, CX, CY + COVER + 26 + (1 - bar) * 120, COVER, hh); c.globalAlpha = 1; c.restore(); }
    const up = ease(seg(B, 14.7, 15.2)), sz = lerp(172, 88, up); 
    for (const [i, l] of ['every song', 'has a colour'].entries()) setLetters(l, W / 2, lerp(350, 306, up) + i * sz * 1.02, sz, '#fff', (j) => { const s = hit(B, 13.1 + i * .9 + j * .035, 16, .6); return { y: (1 - s) * 130, alpha: clamp(s * 1.6) }; });
  });
}

// ---- 5. Bend it (beat 19–25) --------------------------------------------------------------------------------------
const BY = 1010, BS = 300, TILES = ['nightcore', 'bass', 'orbit', 'lo-fi'], TW = 912, GAP = 20;
const rope = (x, B) => { if (B < 20) return 0; const d = (B - 20) * BEAT, a = 250 * Math.exp(-d * 5.2) * Math.cos(d * 15), u = x / 430; return a * Math.max(0, 1 - Math.abs(u) ** 1.7) + 34 * Math.exp(-d * 3) * Math.sin(u * 7 + d * 30); };
function bend(B) {
  flood(...SUN, opening(B, 19), () => { fill(VIOLET);
    for (let i = 0; i < 9; i++) { c.strokeStyle = '#7F66FF'; c.lineWidth = 10; c.beginPath(); for (let x = -40; x <= W + 40; x += 24) { const y = 300 + i * 175 + rope((x - W / 2) * .72, B - Math.abs(i - 4) * .05) * (.75 - Math.abs(i - 4) * .1); x < 0 ? c.moveTo(x, y) : c.lineTo(x, y); } c.stroke(); }
    const leave = into(seg(B, 20.7, 21.05));
    setLetters('bend it', W / 2, BY, BS, CREAM, (i, l) => { const s = hit(B, 19.05 + i * .05, 16, .6), x = l.x + l.w / 2, y = rope(x, B); return { y: y + (1 - s) * 420 + leave * 1500, turn: Math.atan((rope(x + 20, B) - rope(x - 20, B)) / 40) * .62, alpha: clamp(s * 2) }; });
    if (B < 21) ball(thrown(B, [[19, ...SUN], [20, W / 2, BY - BS * .56 - 46, 240], [21, W / 2, -160, 260]]), 52, CREAM, .25); });
}
function tiles(B) {
  const k = out(seg(B, 20.86, 21.2)); if (k <= 0) return; c.save(); c.translate(0, -H * (1 - k)); fill('#130E2B'); light(GLOW.VIOLET, W / 2, 1050, 1100, .5 + .16 * kick(B)); c.restore(); if (B < 21) return;
  for (const [i, l] of ['shape', 'the sound'].entries()) setLetters(l, W / 2, 366 + i * 156, 166, '#fff', (j) => { const s = hit(B, 21 + i * .25 + j * .03, 16, .6); return { y: (1 - s) * 120, alpha: clamp(s * 1.6) }; });
  let y = 640; const place = TILES.map((id) => { const im = IMG['tile-' + id], h = TW * im.height / im.width, p = { id, y, h, mid: y + h / 2 }; y += h + GAP; return p; }), orb = place[2], on = B >= 22;
  const a = -Math.PI / 2 + Math.max(0, B - 22) * TAU / 1.5, grow = out(seg(B, 22, 22.4)), leave = into(seg(B, 24.55, 25));
  const p = B < 22 ? thrown(B, [[21, W / 2, -160], [22, W / 2, orb.y - 30, 60]]) : { x: W / 2 + Math.cos(a) * 520 * grow * (1 - leave), y: lerp(orb.mid + Math.sin(a) * 150 * Math.max(grow, .9) - (1 - grow) * 40, 1000, leave), squash: Math.exp(-(B - 22) * 10) }, depth = on ? Math.sin(a) : 1;
  const orbR = 44 * (on ? 1 + .34 * depth : 1), draw = () => { if (on) light(GLOW.ORANGE, p.x, p.y, 330, .5); ball(p, lerp(orbR, 60, leave), CREAM, .3); };
  if (on && depth < 0 && !leave) draw();
  if (on) { c.save(); c.strokeStyle = ORANGE; c.lineWidth = 5; c.globalAlpha = .8 * grow * (1 - leave); c.beginPath(); c.ellipse(W / 2, orb.mid, 520 * grow, 150, 0, Math.PI, TAU); c.stroke(); c.restore(); }
  for (const [i, q] of place.entries()) { const s = hit(B, 21 + i * .25, 15, .62), me = i === 2, tap = me ? -.07 * Math.exp(-Math.max(0, B - 22) * 7) * Math.cos(Math.max(0, B - 22) * 14) * (on ? 1 : 0) : 0, push = on && !me ? Math.sign(i - 2) * 26 * out(seg(B, 22, 22.4)) + Math.cos(a - .6) * 7 : 0;
    c.save(); c.translate(W / 2 + (1 - s) * (i % 2 ? 1300 : -1300), q.mid + push); c.scale(1 + tap + (me && on ? .05 * grow : 0), 1 + tap + (me && on ? .05 * grow : 0)); c.globalAlpha = on && !me ? lerp(1, .42, grow) : 1; if (me) { c.fillStyle = on ? '#3A2A3F' : '#1D1737'; box(-TW / 2, -q.h / 2, TW, q.h, 58); c.fill(); }
    const im = IMG['tile-' + q.id + (me && on ? '-on' : '')]; box(-TW / 2 + 1, -q.h / 2 + 1, TW - 2, q.h - 2, 57); c.clip(); c.drawImage(im, -TW / 2, -q.h / 2, TW, q.h); c.restore(); }
  if (on) { c.save(); c.strokeStyle = ORANGE; c.lineWidth = 5; c.globalAlpha = .9 * grow * (1 - leave); c.beginPath(); c.ellipse(W / 2, orb.mid, 520 * grow, 150, 0, 0, Math.PI); c.stroke(); c.restore(); }
  if (!on || depth >= 0 || leave) draw();
}

// ---- 6. Send it (beat 25–29) --------------------------------------------------------------------------------------
const CARDS = [['card-1', 26.5, -.07, -36, 20], ['poster-1', 27, .06, 40, -14], ['card-2', 27.5, -.045, -24, 24], ['poster-3', 28, .04, 14, 0]], CW = 700, CH = CW * 16 / 9;
/** A picture turned about its upright axis, in perspective, drawn in upright strips. */
function turned(im, w, h, angle) { const n = Math.abs(angle) < .004 ? 1 : 70, far = 2100, cos = Math.cos(angle), sin = Math.sin(angle), at = u => { const X = (u - .5) * w, f = far / (far + X * sin); return [X * cos * f, h * f]; };
  for (let i = 0; i < n; i++) { const [x0, h0] = at(i / n), [x1, h1] = at((i + 1) / n), hh = (h0 + h1) / 2; if (x1 <= x0) continue; c.drawImage(im, im.width * i / n, 0, im.width / n, im.height, x0, -hh / 2, x1 - x0 + (i < n - 1 ? .8 : 0), hh); } }
function send(B) {
  flood(W / 2, 1000, opening(B, 25), () => { fill(CREAM);
    for (let i = 0; i < 4; i++) { const b = 25 + i, q = seg(B, b, b + 1.6); ringAt(W / 2, 1000, 60 + out(q) * 1200, 110 * (1 - q), '#FFDDB8', B > b ? 1 - q : 0); }
    const close = into(seg(B, 28.5, 29)), whack = flash(B, 25.75, 6);
    setLetters('send it', W / 2, 1070, 284, INK, (i) => { const s = hit(B, 25.03 + (6 - i) * .03, 17, .58), g = into(seg(B, 26.05 + (6 - i) * .03, 26.45 + (6 - i) * .03)); return { x: (1 - s) * -900 + g * 1500, y: -g * 700, skew: -.35 * (1 - clamp(s)) - g * .7, sy: 1 - whack * .1, alpha: s > 0 ? 1 : 0 }; });
    if (B < 26.45) ball(thrown(B, [[25, W / 2, 1000], [25.75, 250, 1070 - 284 * .62 - 52, 420], [26.45, 1300, -200, 330]]), 52, PINK);
    for (const [i, [id, b, turn, x, y]] of CARDS.entries()) { if (B < b - .3) continue; const s = hit(B, b - .3, 13, .66), later = CARDS.slice(i + 1).reduce((a, k) => a + clamp(hit(B, k[1] - .3, 12, 1)), 0), pop = 1 + .03 * flash(B, b, 6);
      const scale = lerp(1.5, 1, s) * (1 - later * .035) * pop * (1 - close), dy = lerp((i % 2 ? -1 : 1) * 1500, 0, s); if (scale <= 0) continue;
      c.save(); c.translate(W / 2 + x * (1 - close) + turn * later * 260, lerp(960 + y - later * 6, MY, close) + dy); c.rotate(turn * (1 + later * .55) + close * (i % 2 ? 2.4 : -2.4)); c.scale(scale, scale);
      c.save(); c.shadowColor = '#3a120055'; c.shadowBlur = 70; c.shadowOffsetY = 34; c.fillStyle = '#5a2a4a'; if (Math.abs(1 - s) < .25) { box(-CW / 2 + 40, -CH / 2 + 40, CW - 80, CH - 80, 40); c.fill(); } c.restore();
      turned(IMG[id], CW, CH, (1 - s) * (i % 2 ? 1.5 : -1.5) + Math.sin(B * 1.4 + i) * .05); c.restore(); }
  });
  const shut = into(seg(B, 28.55, 29)); if (shut > 0) { const r = lerp(1250, 0, shut); c.save(); c.fillStyle = INK; c.beginPath(); c.rect(0, 0, W, H); c.arc(W / 2, MY, r, 0, TAU, true); c.fill('evenodd'); c.restore(); ringAt(W / 2, MY, r, 14, PINK); }
}

// ---- 7. The logo (beat 29–33) -------------------------------------------------------------------------------------
const U = 1.62, MY = 760, CAPS = [[-97, 0, 142, 264, [[0, '#FFF0D8'], [.22, '#FF9D6B'], [.62, '#FF4F8B'], [1, '#FF4F8B8C']], GLOW.PINK, 29.12], [97, 0, 142, 264, [[0, '#E8FBFF'], [.22, '#7DE3FF'], [.62, '#3F7BFF'], [1, '#3F7BFF8C']], GLOW.BLUE, 29.24], [0, -43, 142, 178, [[0, '#FFFFFF'], [.24, '#D3B8FF'], [.7, '#7A5BFF'], [1, '#6A4DFF80']], GLOW.VIOLET, 29]];
function capsule(x, y, w, h, stops, g, shine) {
  const e = 13 * U; light(g, x, y - h * .1, Math.max(w, h) * 1.05, .42 * shine); c.save(); box(x - w / 2, y - h / 2, w, h, w / 2); c.fillStyle = '#0D0B14'; c.fill();
  const l = c.createLinearGradient(0, y - h / 2, 0, y + h / 2); for (const [at, col] of stops) l.addColorStop(at, col); c.strokeStyle = l; c.lineWidth = e; box(x - w / 2 + e / 2, y - h / 2 + e / 2, w - e, h - e, (w - e) / 2); c.stroke(); c.restore();
}
function logo(B) {
  fill(INK); const push = 1 + (B - 29) * .007, on = flash(B, 29, 2.2);
  for (const [i, g] of [[-1, GLOW.ORANGE], [0, GLOW.VIOLET], [1, GLOW.BLUE]]) light(g, W / 2 + i * 300, MY + Math.abs(i) * 120, 820, .13 + .3 * on);
  for (const [i, col] of [ORANGE, LILAC, BLUE].entries()) { const q = seg(B, 29 + i * .16, 30.9 + i * .16); ringAt(W / 2, MY, 120 + out(q) * 1050, 30 * (1 - q) + 1, col, B > 29 + i * .16 ? (1 - q) ** 1.5 * .9 : 0); }
  c.save(); c.translate(W / 2, 960); c.scale(push, push); c.translate(-W / 2, -960);
  for (const [i, [x, y, w, h, stops, g, b]] of CAPS.entries()) { const s = hit(B, b, 11, .58), side = i < 2, wide = side ? s : lerp(.45, 1, hit(B, 29, 14, .5)); if (side && B < b) continue;
    capsule(W / 2 + x * U * (side ? s : 1), MY + lerp(-43 * U, y * U, side ? s : 1), w * U * (side ? 1 : wide), lerp(side ? 178 : 64, h, side ? s : wide) * U, stops, g, 1 + 1.2 * flash(B, b, 3)); }
  const full = 1 - out(seg(B, 29, 29.45)); if (full > 0) ball({ x: W / 2, y: MY - 43 * U }, 62 * full * U, CREAM, .7 * full);
  setLetters(NAME, W / 2, 1200, 200, '#fff', (i) => { const s = hit(B, 29.5 + i * .07, 15, .62); return { y: (1 - s) * 110, alpha: clamp(s * 1.8) }; });
  for (const [i, l] of ['Lyrics that follow', 'the song'].entries()) { const k = out(seg(B, 30 + i * .25, 30.6 + i * .25)); write(l, W / 2, 1330 + i * 78 + (1 - k) * 40, 66, { colour: '#D9D3E6', weight: 600, alpha: k, track: -.025 }); }
  const full2 = 'music player for Windows', n = Math.floor(seg(B, 30.75, 31.75) * full2.length + .001); if (n) write(full2.slice(0, n), 258, 1530, 36, { colour: '#9C94AE', weight: 500, face: 'Mono', align: 'left', track: .06 });
  c.restore();
}

// ---- The frame around it all: the film as a song in a player ------------------------------------------------------
const PARTS = [[0, 'play'], [2.6, 'lyrics'], [9, 'rythMe'], [13, 'ambient'], [19, 'sound shape'], [25, 'share'], [29, 'rythMe']];
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function frame(B, t) {
  const dark = B >= 9.15 && B < 13.1 || B >= 25.15 && B < 28.85, col = dark ? INK : '#fff', a = .62; c.save(); c.globalAlpha = a; c.strokeStyle = col; c.lineWidth = 3;
  const l = 60, r = W - 60, T = 150, D = 1770, k = 34; for (const [x, y, sx, sy] of [[l, T, 1, 1], [r, T, -1, 1], [l, D, 1, -1], [r, D, -1, -1]]) { c.beginPath(); c.moveTo(x + sx * k, y); c.lineTo(x, y); c.lineTo(x, y + sy * k); c.stroke(); } c.restore();
  const n = PARTS.findLastIndex(p => B >= p[0]), o = { colour: col, face: 'Mono', weight: 500, alpha: a + .1, track: .02 };
  write(PARTS[n][1], l + 34, T + 48, 30, { ...o, align: 'left' }); write(`${n + 1}/${PARTS.length}`, r - 34, T + 48, 30, { ...o, align: 'right' });
  const y = D - 40, x0 = l + 122, x1 = r - 130, x = lerp(x0, x1, t / END); write(clock(t), l + 34, y + 10, 30, { ...o, align: 'left' }); write('-' + clock(END - t + .99), r - 34, y + 10, 30, { ...o, align: 'right' });
  c.save(); c.globalAlpha = .3; c.fillStyle = col; box(x0, y - 3, x1 - x0, 6, 3); c.fill(); c.globalAlpha = .9; box(x0, y - 3, x - x0, 6, 3); c.fill(); disc(x, y, 10, col); c.restore();
}

// ---- Any moment ---------------------------------------------------------------------------------------------------
window.seek = t => {
  t = clamp(t, 0, END - 1e-4); const B = t / BEAT; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  const punch = 1 + .011 * kick(B); c.save(); c.translate(W / 2, 960); c.scale(punch, punch); c.translate(-W / 2, -960);
  if (B < 9) { press(B); lyrics(B); if (B >= 3) hopper(B); }
  if (B >= 9 && B < 13.5) { if (B < 9.5) fill(INK); name(B); }
  if (B >= 13 && B < 19.5) colour(B);
  if (B >= 19 && B < 21.3) bend(B);
  if (B >= 20.86 && B < 25.5) tiles(B);
  if (B >= 25 && B < 29) send(B);
  if (B >= 29) logo(B);
  c.restore();
  c.globalAlpha = B >= 9 && B < 13 || B >= 25 && B < 29 ? .32 : .8; c.drawImage(VIGNETTE, 0, 0, W, H); c.globalAlpha = 1;
  frame(B, t);
  const g = GRAIN[Math.floor(t * 24) % 4]; for (let y = 0; y < H; y += 360) for (let x = 0; x < W; x += 360) c.drawImage(g, x, y);
};

/** One frame of the film: the average of `n` moments while the shutter is open for half a frame. */
let sum;
window.blend = (t, n, fps) => {
  if (n < 2) return seek(t); sum ??= new Uint16Array(W * H * 4); sum.fill(n >> 1); let d;
  for (let s = 0; s < n; s++) { seek(t + s / n * .5 / fps); d = c.getImageData(0, 0, W, H); const p = d.data; for (let i = 0; i < p.length; i++) sum[i] += p[i]; }
  const p = d.data; for (let i = 0; i < p.length; i++) p[i] = sum[i] / n; c.putImageData(d, 0, 0);
};

// ---- Loading, and a preview in the browser -------------------------------------------------------------------------
const IMG = {};
const picture = src => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = src; });
const ready = (async () => {
  await Promise.all([...document.fonts].map(f => f.load()));
  await Promise.all(Object.entries(ASSETS).map(async ([k, v]) => { IMG[k] = Array.isArray(v) ? await Promise.all(v.map(picture)) : await picture(v); }));
  for (const [id] of CARDS) IMG[id] = sheet(IMG[id].width, IMG[id].height, (g, w, h) => { g.beginPath(); g.roundRect(1, 1, w - 2, h - 2, 52); g.clip(); g.drawImage(IMG[id], 0, 0); });
  measure(); window.FILM_READY = true; seek(0);
})();
if (!location.search.includes('render')) ready.then(() => {
  document.body.classList.add('preview'); const bar = document.getElementById('bar'); let at = 0, from = performance.now(), going = true;
  bar.max = END; bar.oninput = () => { going = false; at = +bar.value; seek(at); }; stage.onclick = () => { going = !going; from = performance.now() - at * 1000; };
  (function loop() { if (going) { at = ((performance.now() - from) / 1000) % END; bar.value = at; seek(at); } requestAnimationFrame(loop); })();
});
