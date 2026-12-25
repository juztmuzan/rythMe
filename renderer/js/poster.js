// Song poster ("Poster lagu"): glass player cards floating on a cover's colours or around you
// in your own photo or video. This file is the editor; posterparts.js holds the ingredients,
// postergl.js draws. Saves an image, a video with the song, or a short moving photo.
import { state } from './state.js';
import { player, playList, seek, play } from './player.js';
import { el, icon, iconBtn, segmented, slider, toggle, toast, sheet, clamp, cover, loadImage } from './ui.js';
import { PosterGL, corners } from './postergl.js';
import { SHAPES, SHAPE_NAMES, LAYOUT_NAMES, GLASS, GLASS_NAMES, GRADES, GRADE_NAMES, LAMP_NAMES, CAST_NAMES, GROUND_NAMES, STYLES, BADGES, TEXT_STYLES, STICKERS,
  arrange, keepIn, castColor, lampColor, paintGround, paintPerson, paintFace, paintOver, photoRoom, itemCorners } from './posterparts.js';
import { studio, history, group, tiles, swatches, shapePic, loadFont, loadArt, palette, newCanvas, savePng, copyPng, recordVideo, tone, hex } from './studio.js';
import { say, locale } from './i18n.js';

const MAX_CARDS = 8;
const any = list => list[Math.floor(Math.random() * list.length)];

// ---- Cutting a person out ----------------------------------------------------------------
let segmenterPromise = null;
async function segmenter(mode) {
  segmenterPromise ??= (async () => {
    const { FilesetResolver, ImageSegmenter } = await import('../vendor/mediapipe/vision_bundle.mjs');
    const files = await FilesetResolver.forVisionTasks('/vendor/mediapipe');
    return ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetPath: '/vendor/mediapipe/selfie_segmenter.tflite', delegate: 'GPU' },
      runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false,
    });
  })().catch(e => { segmenterPromise = null; throw e; });
  const seg = await segmenterPromise;
  if (seg.__mode !== mode) { await seg.setOptions({ runningMode: mode }); seg.__mode = mode; }
  return seg;
}
/** The person as a see-through mask; null when there is nobody. */
function maskFrom(result, canvas) {
  const m = result.confidenceMasks?.[0];
  if (!m) return null;
  const data = m.getAsFloat32Array();
  canvas.width = m.width; canvas.height = m.height;
  const g = canvas.getContext('2d'), img = g.createImageData(m.width, m.height);
  let sum = 0;
  for (let i = 0; i < data.length; i++) { const t = clamp((data[i] - .3) / .45, 0, 1), a = t * t * (3 - 2 * t); sum += a; img.data[i * 4 + 3] = a * 255; }
  g.putImageData(img, 0, 0);
  result.close?.();
  return sum / data.length > .015 ? canvas : null;
}
/** The brightest small spots of a photo, for glints: [x, y] from 0 to 1. */
function brightSpots(img) {
  const N = 36, c = newCanvas(N, N), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, N, N);
  const d = g.getImageData(0, 0, N, N).data, l = (x, y) => { const i = (y * N + x) * 4; return (d[i] + d[i + 1] + d[i + 2]) / 765; }, out = [];
  for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) { const v = l(x, y), around = (l(x - 2, y) + l(x + 2, y) + l(x, y - 2) + l(x, y + 2)) / 4; if (v > .72 && v - around > .16) out.push([x / N, y / N, v - around]); }
  return out.sort((a, b) => b[2] - a[2]).filter((p, i, all) => all.slice(0, i).every(q => Math.hypot(p[0] - q[0], p[1] - q[1]) > .12)).slice(0, 5);
}

export async function openPoster() {
  // Where songs can come from. The same song can come from different uploads: list it once.
  const known = new Map(), songOf = id => known.get(id);
  const once = lists => {
    const seen = new Set(), out = [];
    for (const t of lists.flat()) {
      const key = t && `${t.title}|${t.artist}`.toLowerCase();
      if (!t?.thumb || seen.has(t.id) || seen.has(key)) continue;
      seen.add(t.id).add(key); if (!known.has(t.id)) known.set(t.id, t); out.push(t);
    }
    return out;
  };
  const oftenPlayed = () => { const n = new Map(); for (const p of state.plays) { const x = n.get(p.id) ?? { t: p, n: 0 }; x.n++; n.set(p.id, x); } return [...n.values()].sort((a, b) => b.n - a.n).map(x => known.get(x.t.id) ?? x.t); };
  const pool = once([player.current(), player.queue, state.history, state.liked]);
  const sources = [['semua', say('Semua lagu'), () => pool], ['sering', say('Paling sering diputar'), () => once([oftenPlayed()])], ['suka', say('Lagu disukai'), () => once([state.liked])], ['antrean', say('Antrean'), () => once([player.queue])],
    ...state.playlists.map(p => ['p' + p.id, p.title, () => once([p.tracks])])].filter(x => x[2]().length);
  let from = 'semua', find = '';
  if (!pool.length) { toast(say('Putar atau sukai beberapa lagu dulu.')); return; }

  // ---- What the poster is. `o` holds only plain values, so that every step can be undone.
  let o = { shape: 'story', style: 'konser', layout: '', glass: '', ground: '', base: null, light: {}, film: {}, cards: [], items: [], badge: 'logo', fresh: false, brand: true, seed: 1,
    photo: { x: 0, y: 0, zoom: 1, turn: 0, mirror: false, fit: false, dim: .3, blur: 0 }, cutout: true };
  const media = { kind: null, src: null, mask: null, maskCanvas: newCanvas(1, 1), spots: [] };
  const arts = new Map(), pals = new Map(), pictures = new Map(); // pictures: the user's own stickers
  let sel = null, video = { seconds: 10, volume: 1, size: 1 }; // sel: { card } or { item }
  const size = () => SHAPES[o.shape];
  const seedColor = () => pals.get(o.cards[0]?.id)?.[0] ?? { h: 265, c: 7, t: 40, rgb: [92, 95, 104] };
  const loadSongs = ids => Promise.all(ids.filter(id => !arts.has(id)).map(async id => { const a = await loadArt(songOf(id)?.thumb); arts.set(id, a); pals.set(id, palette(a)); }));
  const layCards = () => { const [W, H] = size(), spots = arrange(o.layout, o.cards.length, W, H, { seed: o.seed, person: !!media.mask && o.cutout, photo: !!media.src }); o.cards = o.cards.map((c, i) => ({ id: c.id, at: c.at, over: c.over ?? false, ...spots[i] })); };
  const startAt = (id, i) => ((i * .618 + .3333) % 1) * (songOf(id).duration || 200);
  const wear = name => { const [, layout, glass, ground, light, film] = STYLES[name]; o = { ...o, style: name, layout, glass, ground, base: null, light: { ...light }, film: { ...film } }; layCards(); };
  /** Up to n songs of a list, first those with a cover of their own: an album would give the same card again and again. */
  const mixed = (list, n) => { const seen = new Set(), fresh = list.filter(t => !seen.has(t.thumb) && seen.add(t.thumb)); return [...fresh, ...list.filter(t => !fresh.includes(t))].slice(0, n); };
  const deal = list => list.map((t, i) => ({ id: t.id, at: startAt(t.id, i) }));
  o.cards = deal(mixed(pool, 5));
  wear('konser');

  // ---- Undo
  let clean = JSON.stringify(o);
  const steps = history(() => JSON.stringify(o), async text => {
    o = JSON.parse(text); if (sel?.card != null && !o.cards[sel.card]) sel = null; if (sel?.item != null && !o.items[sel.item]) sel = null;
    await loadSongs(o.cards.map(c => c.id)); touch('ground', 'over', 'person'); s.refresh();
  }), { note, step } = steps;

  // ---- Drawing
  const canvas = el('canvas.ed-canvas', { tabIndex: 0, attrs: { role: 'img', 'aria-label': say('Pratinjau poster. Tombol panah menggeser yang dipilih.') } });
  let gl;
  try { gl = new PosterGL(canvas); } catch (e) { toast(say('Poster butuh kartu grafis yang mendukung WebGL.')); console.warn(e); return; }
  const buffers = { ground: newCanvas(1, 1), person: newCanvas(1, 1), over: newCanvas(1, 1), faces: new Map() };
  const version = { ground: 0, person: 0, over: 0 }, done = {};
  let frame = 0, moving = false, recording = false, clockT = 0; // clockT: seconds into the motion, 0 for a still
  const touch = (...what) => { for (const w of what) version[w]++; if (!frame && !recording) frame = requestAnimationFrame(() => { frame = 0; paint(); }); };

  /** Everything the graphics card needs for one moment. */
  function sceneAt(time, scale, cache = buffers, mark = done) {
    const [W, H] = size(), L = o.light, F = o.film, live = media.kind === 'video', seed = seedColor(), pal = pals.get(o.cards[0]?.id) ?? [seed];
    const photo = media.src && { ...o.photo, src: media.src };
    const fresh = (name, extra = '') => { const v = `${version[name]}|${scale}|${extra}`; if (mark[name] === v) return false; mark[name] = v; return true; };
    if (fresh('ground', live ? time : '')) paintGround(cache.ground, { W, H, scale, kind: o.ground, base: o.base, pal, art: arts.get(o.cards[0]?.id), photo, spots: o.cards });
    const person = photo && o.cutout && media.mask;
    if (person && fresh('person', live ? time : '')) paintPerson(cache.person, { W, H, scale, photo, mask: media.mask });
    if (fresh('over')) paintOver(cache.over, { W, H, scale, brand: o.brand, items: o.items.map(it => (it.kind === 'gambar' ? { ...it, img: pictures.get(it.pic) } : it)) });
    const ease = Math.min(1, time / 1.2); // the float begins gently from the still
    const cards = o.cards.map((c, i) => {
      const song = songOf(c.id), k = clamp(c.w / 480 * scale * 1.5, .3, 2.2), at = Math.min((c.at + time) % (song.duration || 1e9), song.duration || 1e9), key = c.id;
      const want = `${Math.floor(at)}|${k.toFixed(2)}|${o.badge}|${o.fresh}`;
      let face = cache.faces.get(key);
      if (!face) cache.faces.set(key, face = { canvas: newCanvas(1, 1), version: 0, want: '' });
      if (face.want !== want) { paintFace(face.canvas, { song, art: arts.get(c.id), seconds: at, kind: o.badge, fresh: o.fresh, pal: pals.get(c.id) ?? [seed], k }); face.want = want; face.version++; }
      const p = pals.get(c.id)?.[0] ?? seed, w = i * 1.7;
      return { ...c, key, face, tint: tone(p.h, Math.min(p.c * 1.2, 60), 48), shadow: castColor(L.cast, seed),
        y: c.y + (Math.sin(time * 1.15 + w) - Math.sin(w)) * 11 * ease, yaw: c.yaw + Math.sin(time * .8 + w * 1.3) * 3.2 * ease, roll: c.roll + Math.sin(time * .62 + w) * .9 * ease };
    });
    // glints sit on the corners nearest the lamp and on bright spots of the photo, never on texts
    const spots = [], many = Math.round(F.glints * 12), words = o.items.map(it => itemCorners({ ...it, img: pictures.get(it.pic) }));
    const free = (x, y) => spots.every(s => Math.hypot(s.x - x, s.y - y) > 120) && !words.some(q => inside(q, x, y)) && x > 30 && y > 30 && x < W - 30 && y < H - 30;
    if (photo && !live) for (const [x, y, v] of media.spots) { const sx = Math.max(W / media.src.width, H / media.src.height); const X = W / 2 + (x - .5) * media.src.width * sx, Y = H / 2 + (y - .5) * media.src.height * sx; if (!o.photo.turn && !o.photo.mirror && !o.photo.fit && o.photo.zoom === 1 && free(X, Y)) spots.push({ x: X, y: Y, v }); }
    for (const c of [...cards].sort((a, b) => b.elev - a.elev)) { const q = corners(c).sort((a, b) => (b[0] - a[0]) * (L.x || .2) + (b[1] - a[1]) * (L.y || -.6)); for (const [x, y] of q.slice(0, 2)) if (free(x, y) && !cards.some(d => d.elev > c.elev && inside(corners(d), x, y))) spots.push({ x: x + (c.x - x) * .035, y: y + (c.y - y) * .035 }); }
    const glints = spots.slice(0, many).map((p, i) => ({ x: p.x, y: p.y, size: (1 + (i * .37 + .4) % 1) * 58, roll: 0, amount: (.55 + .45 * F.glints) * (1 - ease * .75 * (.5 + .5 * Math.sin(time * 2.1 + i * 2.4))) }));
    const [contrast, lift, gain, sat, temp] = GRADES[F.grade];
    return { W, H, scale, seed: Math.floor(time * 12) % 97, ground: { canvas: cache.ground, version: mark.ground }, person: person ? { canvas: cache.person, version: mark.person } : null, over: { canvas: cache.over, version: mark.over }, cards, glints,
      light: { ...L, lamp: lampColor(L.lamp, seed) }, glass: GLASS[o.glass], film: { ...F, contrast, lift, gain, sat, temp } };
  }
  const previewScale = () => Math.min(1, 1500 / Math.max(...size()));
  function paint(scale = previewScale()) { if (gl.lost) return; gl.render(sceneAt(clockT, scale)); frameUi(); }

  // ---- Moving preview
  let lastMask = 0;
  async function videoMask() {
    const now = performance.now();
    if (media.kind !== 'video' || !o.cutout || now - lastMask < 60) return;
    lastMask = now;
    try { media.mask = maskFrom((await segmenter('VIDEO')).segmentForVideo(media.src, now), media.maskCanvas); } catch { media.mask = null; }
  }
  const modeBar = segmented([['gambar', say('Gambar')], ['video', 'Video']], 'gambar', v => (v === 'video' ? run() : halt()));
  function run() {
    if (moving || recording) return;
    moving = true; modeBar.show('video');
    const t0 = performance.now() - clockT * 1000;
    const loop = async () => {
      if (!moving || !canvas.isConnected) return;
      clockT = (performance.now() - t0) / 1000;
      if (media.kind === 'video') await videoMask();
      if (moving) { paint(); requestAnimationFrame(loop); }
    };
    loop();
  }
  function halt() { moving = false; modeBar.show('gambar'); clockT = 0; touch(); }

  // ---- Picking and dragging on the picture
  const ns = 'http://www.w3.org/2000/svg', wire = document.createElementNS(ns, 'svg'), outline = document.createElementNS(ns, 'polygon');
  const guides = [0, 1].map(() => document.createElementNS(ns, 'line')); let snap = [false, false]; // the middle lines, while something is dragged onto them
  wire.setAttribute('class', 'ed-wire'); wire.append(...guides, outline);
  const lampDot = el('button.ed-lamp', { hidden: true, title: say('Geser sumber cahaya'), attrs: { 'aria-label': say('Geser sumber cahaya') } }, icon('sun', { size: 18 }));
  const stage = el('div.ed-frame', {}, canvas, wire, lampDot);
  const inside = (q, x, y) => { let hit = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > y) !== (q[j][1] > y) && x < (q[j][0] - q[i][0]) * (y - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) hit = !hit; return hit; };
  const withPic = it => ({ ...it, img: pictures.get(it.pic) });
  const shape = () => (sel?.card != null ? corners(o.cards[sel.card]) : sel?.item != null ? itemCorners(withPic(o.items[sel.item])) : null);
  function frameUi() {
    const [W, H] = size(), q = moving || recording ? null : shape(), box = { x: canvas.offsetLeft, y: canvas.offsetTop, w: canvas.offsetWidth, h: canvas.offsetHeight };
    Object.assign(wire.style, { left: box.x + 'px', top: box.y + 'px', width: box.w + 'px', height: box.h + 'px' }); wire.setAttribute('viewBox', `0 0 ${W} ${H}`);
    outline.setAttribute('points', q ? q.map(p => p.join()).join(' ') : ''); outline.setAttribute('stroke-width', 2.2 * W / (box.w || 1));
    guides.forEach((g, k) => { const on = snap[k] && !!q, a = on ? (k ? [0, H / 2, W, H / 2] : [W / 2, 0, W / 2, H]) : [0, 0, 0, 0]; ['x1', 'y1', 'x2', 'y2'].forEach((n, i) => g.setAttribute(n, a[i])); g.setAttribute('stroke-width', on ? 1.6 * W / (box.w || 1) : 0); });
    lampDot.hidden = s?.tool !== 'cahaya' || recording;
    lampDot.style.left = box.x + box.w * (.5 + o.light.x * .46) + 'px'; lampDot.style.top = box.y + box.h * (.5 + o.light.y * .46) + 'px';
  }
  const toScene = e => { const r = canvas.getBoundingClientRect(), [W, H] = size(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; };
  const drag = (e, move) => { const at = toScene(e), go = ev => move(...toScene(ev).map((v, i) => v - at[i]), ev.altKey), end = () => { removeEventListener('pointermove', go); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); snap = [false, false]; frameUi(); note(); }; addEventListener('pointermove', go); addEventListener('pointerup', end); addEventListener('pointercancel', end); };
  canvas.addEventListener('pointerdown', e => {
    if (recording || e.button) return;
    if (moving) halt();
    const [x, y] = toScene(e), item = o.items.findLastIndex(it => inside(itemCorners(withPic(it)), x, y));
    const front = i => (media.mask && o.cutout && o.cards[i].over ? 1e4 : 0) + o.cards[i].elev;
    const card = item >= 0 ? undefined : o.cards.map((c, i) => i).filter(i => inside(corners(o.cards[i]), x, y)).sort((a, b) => front(b) - front(a))[0];
    const before = JSON.stringify(sel);
    sel = item >= 0 ? { item } : card != null ? { card } : null;
    if (sel) { const tool = sel.card != null ? 'kartu' : 'teks'; if (s.tool !== tool || before !== JSON.stringify(sel)) s.show(tool); } else if (before !== 'null') s.refresh();
    frameUi();
    if (sel) { const [list, i, what] = sel.card != null ? ['cards', sel.card, 'ground'] : ['items', sel.item, 'over'], from = o[list][i]; drag(e, (dx, dy, free) => {
      const [W, H] = size(), pull = (v, half, k) => { snap[k] = !free && Math.abs(v - half) < 14; return snap[k] ? half : v; };
      o[list] = o[list].with(i, { ...o[list][i], x: clamp(pull(from.x + dx, W / 2, 0), 0, W), y: clamp(pull(from.y + dy, H / 2, 1), 0, H) }); touch(what === 'over' ? 'over' : 'ground'); }); }
    else if (media.src && s.tool === 'latar') { const [W, H] = size(), room = photoRoom(media.src, o.photo, W, H), from = o.photo; drag(e, (dx, dy) => { const by = (d, r, half) => d / (o.photo.fit ? half : r || 1e9); o.photo = { ...o.photo, x: clamp(from.x + by(dx, room[0], W / 2), -1, 1), y: clamp(from.y + by(dy, room[1], H / 2), -1, 1) }; touch('ground', 'person'); }); }
  });
  canvas.addEventListener('wheel', e => {
    if (recording) return;
    e.preventDefault();
    const k = Math.exp(-e.deltaY * .0011);
    if (sel?.card != null) set('cards', sel.card, { w: clamp(o.cards[sel.card].w * k, 160, 960) });
    else if (sel?.item != null) set('items', sel.item, { size: clamp(o.items[sel.item].size * k, 24, 900) });
    else if (media.src) { o.photo = { ...o.photo, zoom: clamp(o.photo.zoom * k, 1, 4) }; touch('ground', 'person'); step(); }
    s.refreshSoon?.();
  }, { passive: false });
  canvas.addEventListener('keydown', e => {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], list = sel?.card != null ? 'cards' : 'items', i = sel?.card ?? sel?.item;
    if (i == null) return;
    if (by) { e.preventDefault(); e.stopPropagation(); const k = e.shiftKey ? 40 : 10; set(list, i, { x: o[list][i].x + by[0] * k, y: o[list][i].y + by[1] * k }); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); }
  });
  lampDot.addEventListener('pointerdown', e => { const { x, y } = o.light, [W, H] = size(); e.preventDefault(); drag(e, (dx, dy) => { o.light = { ...o.light, x: clamp(x + dx / W / .46, -1, 1), y: clamp(y + dy / H / .46, -1, 1) }; touch(); }); });
  lampDot.addEventListener('keydown', e => { const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (by) { e.preventDefault(); o.light = { ...o.light, x: clamp(o.light.x + by[0] * .08, -1, 1), y: clamp(o.light.y + by[1] * .08, -1, 1) }; touch(); step(); } });

  // ---- Changes
  const set = (list, i, more) => { o[list] = o[list].with(i, { ...o[list][i], ...more }); touch(list === 'items' ? 'over' : 'ground'); step(); };
  const change = (more, again = false) => { Object.assign(o, more); touch('ground', 'over', 'person'); step(); if (again) s.refresh(); };
  const remove = () => {
    if (sel?.card != null) { if (o.cards.length < 2) { toast(say('Poster butuh minimal satu lagu.')); return; } o.cards = o.cards.toSpliced(sel.card, 1); } else if (sel?.item != null) o.items = o.items.toSpliced(sel.item, 1); else return;
    sel = null; change({}, true);
  };
  const percent = v => `${Math.round(v * 100)}%`, degrees = v => `${Math.round(v)}°`;
  const range = (label, obj, key, { min = 0, max = 1, step: st = .01, format = percent } = {}) => slider(label, { min, max, step: st, value: o[obj][key], format, onInput: v => { o[obj] = { ...o[obj], [key]: v }; touch('ground', 'person'); step(); } });

  // ---- Small pictures for the tools, drawn by a second, small renderer
  let small = null;
  const thumb = (more, W2 = 132) => {
    const keep = o, out = newCanvas(1, 1);
    try {
      small ??= { gl: new PosterGL(newCanvas(1, 1)), n: 0 };
      o = { ...o, items: [], brand: false }; Object.assign(o, typeof more === 'function' ? more(o) : more);
      const [W] = size(), cache = { ground: newCanvas(1, 1), person: newCanvas(1, 1), over: newCanvas(1, 1), faces: (small.faces ??= new Map()) }, mark = {}, sc = sceneAt(0, W2 / W, cache, mark);
      for (const k of ['ground', 'person', 'over']) if (sc[k]) sc[k].version = ++small.n;
      small.gl.render(sc);
      out.width = small.gl.canvas.width; out.height = small.gl.canvas.height; out.getContext('2d').drawImage(small.gl.canvas, 0, 0);
    } catch (e) { console.warn('thumb', e); }
    o = keep;
    return out;
  };
  const styled = name => cur => { const [, layout, glass, ground, light, film] = STYLES[name], [W, H] = size(); return { layout, glass, ground, base: null, light, film, cards: arrange(layout, cur.cards.length, W, H, { seed: cur.seed, person: !!media.mask && cur.cutout, photo: !!media.src }).map((c, i) => ({ id: cur.cards[i].id, at: cur.cards[i].at, over: false, ...c })) }; };
  /** An arrangement as a drawing of its cards. */
  const plan = name => {
    const [W, H] = size(), k = 150 / Math.max(W, H), c = newCanvas(W * k, H * k), g = c.getContext('2d'); g.scale(k, k); g.lineJoin = 'round';
    for (const card of arrange(name, o.cards.length, W, H, { seed: o.seed, person: !!media.mask && o.cutout, photo: !!media.src }).sort((a, b) => a.elev - b.elev)) { g.beginPath(); corners(card).forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); g.lineWidth = 46; g.strokeStyle = 'rgba(20,22,28,.9)'; g.stroke(); g.lineWidth = 30; g.fillStyle = g.strokeStyle = '#cfd3db'; g.stroke(); g.fill(); }
    return c;
  };

  // ---- Own photo or video
  const fileInput = el('input', { type: 'file', hidden: true, on: { change: e => { useFile(e.target.files[0]); e.target.value = ''; } } });
  const stickerInput = el('input', { type: 'file', accept: 'image/*', hidden: true, on: { change: async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; const pic = `p${pictures.size}`; try { pictures.set(pic, await loadImage(URL.createObjectURL(f))); } catch { toast(say('Gambar itu tidak bisa dibuka.')); return; } addItem({ kind: 'gambar', pic, size: 380 }); } } });
  const ask = kind => { fileInput.accept = kind + '/*'; fileInput.click(); };
  async function useFile(file) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      if (file.type.startsWith('video/')) {
        const v = el('video', { src: url, muted: true, loop: true, playsInline: true });
        await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = rej; });
        await v.play(); dropMedia(); media.kind = 'video'; media.src = v;
      } else { const img = await loadImage(url); dropMedia(); media.kind = 'image'; media.src = img; media.spots = brightSpots(img); }
    } catch { toast(say('Berkas itu tidak bisa dibuka.')); return; }
    o.photo = { ...o.photo, x: 0, y: 0, zoom: 1, turn: 0, mirror: false };
    await cutOut(); layCards(); change({}, true);
    if (media.kind === 'video') run();
  }
  const dropMedia = () => { media.src?.pause?.(); media.kind = media.src = media.mask = null; media.spots = []; };
  async function cutOut() {
    media.mask = null;
    if (!o.cutout || !media.src) return;
    s.note(say('Mencari orang di foto…'));
    try {
      if (media.kind === 'image') media.mask = maskFrom((await segmenter('IMAGE')).segment(media.src), media.maskCanvas); else { lastMask = 0; await videoMask(); }
      s.note(media.mask ? say('Kamu berdiri di depan kartu.') : say('Tidak ada orang yang terlihat di sana.'));
    } catch (e) { s.note(say('Pemotong latar tidak tersedia: ') + e.message); }
  }
  const addItem = more => { const [W, H] = size(); o.items = [...o.items, { x: W / 2, y: H * .16, roll: 0, color: '#ffffff', ...more }]; sel = { item: o.items.length - 1 }; change({}, false); s.show('teks'); };

  /** Titles for a poster, with how each is written. */
  const headings = () => {
    const now = new Date(), n = o.cards.length;
    return [[`TOP ${n}`, 'judul'], [say('Sedang kuputar'), 'bersih'], [now.toLocaleDateString(locale, { month: 'long', year: 'numeric' }), 'serif'], [say('Favoritku'), 'tebal'], [say('Soundtrack minggu ini'), 'sorot'], [say('Dengar ini deh'), 'ketik']];
  };

  // ---- Tools
  const tools = {
    gaya: () => [
      el('button.pill.full', { on: { click: () => {
        const r = (a, b) => a + Math.random() * (b - a), base = STYLES[any(Object.keys(STYLES))];
        Object.assign(o, { style: null, seed: Math.random() * 100, layout: any(LAYOUT_NAMES)[0], glass: any(GLASS_NAMES)[0], ground: any(GROUND_NAMES)[0], base: null, light: { ...base[4], x: r(-.9, .9), y: r(-.9, .3), lamp: any(LAMP_NAMES)[0], pool: r(0, .7) }, film: { ...base[5], grade: any(GRADE_NAMES)[0] } });
        layCards(); sel = null; change({}, true);
      } } }, icon('shuffle', { size: 17 }), say('Acak desain')),
      tiles(Object.keys(STYLES).map(k => [k, STYLES[k][0], thumb(styled(k), 190)]), o.style, v => { wear(v); sel = null; change({}); }, { cls: 'three', label: say('Gaya siap') }),
    ],
    lagu: () => {
      const count = el('span.ed-count'), list = el('div.ed-lines', { attrs: { role: 'listbox', 'aria-multiselectable': 'true', 'aria-label': say('Lagu') } });
      const row = el('div.ed-chosen', { attrs: { role: 'group', 'aria-label': say('Lagu di poster') } });
      let shown = [];
      const relay = () => { sel = null; layCards(); sync(); change({}); s.backdrop(songOf(o.cards[0].id).thumb); };
      const move = (i, to) => { if (to < 0 || to >= o.cards.length || to === i) return false; const c = o.cards[i]; o.cards = o.cards.toSpliced(i, 1).toSpliced(to, 0, c); relay(); return true; };
      const drop = i => { if (o.cards.length < 2) { toast(say('Poster butuh minimal satu lagu.')); return; } o.cards = o.cards.toSpliced(i, 1); relay(); };
      const chosen = (c, i) => {
        const t = songOf(c.id), b = el('button.ed-pickcard', { title: `${t.title} · ${t.artist}`, attrs: { 'aria-label': say`${i + 1}. ${t.title}. Panah kiri dan kanan memindahkan, Delete menghapus.` } }, cover(t.thumb), el('i', { textContent: i + 1 }));
        b.addEventListener('keydown', e => {
          const to = { ArrowLeft: i - 1, ArrowRight: i + 1 }[e.key];
          if (to != null) { e.preventDefault(); e.stopPropagation(); if (move(i, to)) row.children[to].focus(); }
          else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); drop(i); row.children[Math.min(i, o.cards.length - 1)]?.focus(); }
        });
        b.addEventListener('pointerdown', e => { // dragged to another place in the row
          if (e.button) return;
          b.setPointerCapture(e.pointerId);
          const x0 = e.clientX, wide = row.children[1] ? row.children[1].offsetLeft - row.children[0].offsetLeft : 1; let to = i;
          const go = ev => { const dx = ev.clientX - x0; if (!b.classList.contains('held') && Math.abs(dx) < 5) return; b.classList.add('held'); b.style.translate = `${dx}px`; to = clamp(Math.round(i + dx / wide), 0, o.cards.length - 1); [...row.children].forEach((n, k) => { if (n !== b) n.style.translate = k > i && k <= to ? `${-wide}px` : k < i && k >= to ? `${wide}px` : ''; }); };
          const end = () => { b.removeEventListener('pointermove', go); b.classList.remove('held'); for (const n of row.children) n.style.translate = ''; move(i, to); };
          b.addEventListener('pointermove', go); b.addEventListener('pointerup', end, { once: true }); b.addEventListener('pointercancel', end, { once: true });
        });
        return b;
      };
      const sync = () => {
        count.textContent = say`${o.cards.length} dari ${MAX_CARDS} lagu`;
        row.replaceChildren(...o.cards.map(chosen));
        [...list.children].forEach((b, i) => { if (!shown[i]) return; const n = o.cards.findIndex(c => c.id === shown[i].id); b.classList.toggle('on', n >= 0); b.setAttribute('aria-selected', String(n >= 0)); b.lastChild.textContent = n >= 0 ? n + 1 : ''; });
      };
      const songs = () => sources.find(x => x[0] === from)[2]();
      const draw = () => {
        const want = find.toLowerCase().split(/\s+/).filter(Boolean);
        shown = songs().filter(t => want.every(w => `${t.title} ${t.artist}`.toLowerCase().includes(w))).slice(0, 80);
        list.replaceChildren(...shown.map(t => el('button.ed-line.ed-song', { attrs: { role: 'option' }, on: { click: async () => {
          const i = o.cards.findIndex(c => c.id === t.id);
          if (i >= 0) { drop(i); return; }
          if (o.cards.length >= MAX_CARDS) { toast(say('Paling banyak delapan lagu.')); return; }
          await loadSongs([t.id]); o.cards = [...o.cards, { id: t.id, at: startAt(t.id, o.cards.length) }]; relay();
        } } }, cover(t.thumb), el('span', {}, el('b', { textContent: t.title }), el('small', { textContent: t.artist })), el('span.ed-dot'))));
        if (!shown.length) list.append(el('p.ed-hint.ed-none', { textContent: say('Tidak ada lagu yang cocok.') }));
        sync();
      };
      draw();
      return [
        group(say('Lagu di poster'), row, el('div.ed-row', {}, el('p.ed-hint', { textContent: say('Seret untuk mengurutkan. Yang pertama memberi warna.') }), count)),
        el('div.ed-row', {},
          el('select.input.ed-from', { attrs: { 'aria-label': say('Ambil lagu dari') }, on: { change: e => { from = e.target.value; draw(); } } }, ...sources.map(([v, n]) => el('option', { value: v, textContent: n, selected: v === from }))),
          el('button.pill', { title: say('Ganti semua kartu dengan lagu teratas dari daftar ini'), on: { click: async () => { const top = mixed(shown, Math.max(3, o.cards.length)); if (!top.length) return; await loadSongs(top.map(t => t.id)); o.cards = deal(top); relay(); } } }, icon('sparkles', { size: 15 }), say('Isi otomatis'))),
        el('input.input', { type: 'search', placeholder: say('Cari judul atau artis'), value: find, attrs: { 'aria-label': say('Cari judul atau artis') }, on: { input: e => { find = e.target.value; draw(); } } }),
        list];
    },
    kartu() {
      const c = o.cards[sel?.card], i = sel?.card;
      if (c) {
        const one = (label, key, min, max, format = degrees, st = 1) => slider(label, { min, max, step: st, value: c[key], format, onInput: v => set('cards', i, { [key]: v }) }), dur = songOf(c.id).duration || 200;
        return [
          el('div.ed-picked', {}, cover(songOf(c.id).thumb), el('span', {}, el('b', { textContent: songOf(c.id).title }), el('small', { textContent: songOf(c.id).artist })), el('button.pill', { textContent: say('Selesai'), on: { click: () => { sel = null; frameUi(); s.refresh(); } } })),
          one(say('Lebar'), 'w', 160, 960, v => Math.round(v)), one(say('Putar##miring'), 'roll', -45, 45), one(say('Hadap samping'), 'yaw', -60, 60), one(say('Hadap atas'), 'pitch', -60, 60), one(say('Melayang'), 'elev', 0, 240, v => Math.round(v)),
          slider(say('Detik lagu'), { min: 0, max: dur, step: 1, value: c.at, format: v => `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, '0')}`, onInput: v => set('cards', i, { at: v }) }),
          media.mask ? toggle(say('Di depan orang'), c.over, v => set('cards', i, { over: v })) : null,
          el('div.ed-buttons', {},
            el('button.pill', { textContent: say('Ke belakang'), on: { click: () => { set('cards', i, { elev: Math.max(0, Math.min(...o.cards.map(x => x.elev)) - 12) }); s.refresh(); } } }),
            el('button.pill', { textContent: say('Ke depan'), on: { click: () => { set('cards', i, { elev: Math.min(240, Math.max(...o.cards.map(x => x.elev)) + 12) }); s.refresh(); } } }),
            el('button.pill', { textContent: say('Luruskan'), on: { click: () => { set('cards', i, { roll: 0, yaw: 0, pitch: 0 }); s.refresh(); } } }),
            el('button.pill', { textContent: say('Hapus'), on: { click: remove } })),
        ];
      }
      return [
        group(say('Susunan'), tiles(LAYOUT_NAMES.map(([v, n]) => [v, n, plan(v)]), o.layout, v => { o.layout = v; layCards(); change({}); }, { cls: 'three.plan', label: say('Susunan') }),
          el('button.pill.full', { on: { click: () => { o.seed = Math.random() * 100; layCards(); const [W, H] = size(); o.cards = o.cards.map(c => keepIn({ ...c, x: c.x + (Math.random() - .5) * W * .1, y: c.y + (Math.random() - .5) * H * .07, roll: c.roll + (Math.random() - .5) * 14, yaw: c.yaw + (Math.random() - .5) * 16 }, W, H, 26, 84)); change({}); } } }, icon('shuffle', { size: 16 }), say('Geser acak'))),
        group(say('Jenis kaca'), tiles(GLASS_NAMES.map(([v, n]) => [v, n, thumb(cur => ({ glass: v, ground: cur.ground === 'polos' ? 'kabut' : cur.ground, cards: [{ ...cur.cards[0], x: size()[0] / 2, y: size()[1] / 2, w: 760, roll: -5, yaw: 14, pitch: 0, elev: 90, over: true }] }), 180)]), o.glass, v => change({ glass: v }), { cls: 'three', label: say('Jenis kaca') })),
        group(say('Tanda di atas kartu'), segmented(BADGES, o.badge, v => change({ badge: v }))),
        toggle(say('Label "Baru keluar"'), o.fresh, v => change({ fresh: v })),
        el('p.ed-hint', { textContent: say('Klik kartu di gambar untuk menggeser, memiringkan, atau menghapusnya. Roda tetikus mengubah ukurannya.') }),
      ];
    },
    latar: () => [
      group(say('Foto atau video sendiri'), el('div.ed-buttons', {},
        el('button.pill', { on: { click: () => ask('image') } }, icon('image', { size: 16 }), say('Pilih foto')), el('button.pill', { on: { click: () => ask('video') } }, icon('video', { size: 16 }), say('Pilih video')),
        media.src ? el('button.pill', { textContent: say('Lepas'), on: { click: () => { halt(); dropMedia(); layCards(); change({}, true); } } }) : null)),
      media.src ? [
        toggle(say('Potong orang dari latar'), o.cutout, async v => { o.cutout = v; await cutOut(); layCards(); change({}); }, say('Kamu berdiri di depan kartu lagu.')),
        segmented([[false, say('Penuhi gambar')], [true, say('Tampil utuh')]], o.photo.fit, v => { o.photo = { ...o.photo, fit: v }; change({}); }),
        range(say('Perbesar'), 'photo', 'zoom', { min: 1, max: 4 }), range(say('Redupkan'), 'photo', 'dim'), range(say('Kabur'), 'photo', 'blur', { max: 40, step: 1, format: v => String(v) }),
        el('div.ed-buttons', {}, el('button.pill', { textContent: say('Cerminkan'), on: { click: () => { o.photo = { ...o.photo, mirror: !o.photo.mirror }; change({}); } } }), el('button.pill', { textContent: say('Putar 90°'), on: { click: () => { o.photo = { ...o.photo, turn: (o.photo.turn + 90) % 360 }; change({}); } } })),
        el('p.ed-hint', { textContent: say('Tarik gambar untuk menggeser fotonya.') }),
      ] : null,
      !media.src || o.photo.fit || o.ground === 'dua' ? group(say('Latar'), tiles(GROUND_NAMES.map(([v, n]) => [v, n, thumb({ ground: v, cards: o.cards.slice(0, 1).map(c => ({ ...c, w: 1, x: -900 })), film: { ...o.film, glints: 0, flare: 0 }, light: { ...o.light, pool: 0 } }, 120)]), o.ground, v => change({ ground: v }, true), { cls: 'three.low', label: say('Latar') })) : toggle(say('Dua warna'), false, () => change({ ground: 'dua' }, true)),
      group(say('Warna latar'), swatches((pals.get(o.cards[0].id) ?? []).slice(0, 4).flatMap(p => [tone(p.h, Math.min(p.c, 50), 22), tone(p.h, Math.min(p.c, 55), 45)]), o.base, v => change({ base: v }), { auto: say('Sampul') })),
    ],
    cahaya: () => [
      el('p.ed-hint', { textContent: say('Tarik matahari di gambar untuk memindahkan cahayanya.') }),
      group(say('Warna cahaya'), swatches2(LAMP_NAMES.map(([v, n]) => [v, n, hex(lampColor(v, seedColor()))]), o.light.lamp, v => { o.light = { ...o.light, lamp: v }; change({}); })),
      group(say('Cahaya'), range(say('Terang##nada'), 'light', 'key'), range(say('Tepi menyala'), 'light', 'rim'), range(say('Pendar di dinding'), 'light', 'pool')),
      group(say('Bayangan'), range(say('Pekat'), 'light', 'depth'), range(say('Lembut'), 'light', 'spread'), segmented(CAST_NAMES, o.light.cast, v => { o.light = { ...o.light, cast: v }; change({}); })),
    ],
    film: () => [
      group(say('Nuansa warna'), tiles(GRADE_NAMES.map(([v, n]) => [v, n, thumb({ film: { ...o.film, grade: v } }, 130)]), o.film.grade, v => { o.film = { ...o.film, grade: v }; change({}); }, { cls: 'three.low', label: say('Nuansa warna') })),
      group(say('Efek'), range(say('Pendar'), 'film', 'bloom'), range(say('Kilau'), 'film', 'glints'), range(say('Suar lensa'), 'film', 'flare'), range(say('Bintik film'), 'film', 'grain'), range(say('Tepi gelap'), 'film', 'vignette')),
    ],
    teks() {
      const it = o.items[sel?.item], i = sel?.item;
      const add = [
        group(say('Judul siap pakai'), el('div.ed-buttons', {}, headings().map(([text, v]) => el('button.pill.small', { textContent: text, on: { click: async () => {
          const [, , font, weight] = TEXT_STYLES.find(x => x[0] === v), [W, H] = size(); await loadFont(font);
          const it = { kind: 'teks', style: v, font, weight, text, size: 150 }, q = itemCorners({ x: 0, y: 0, roll: 0, ...it }), wide = q[1][0] - q[0][0];
          addItem({ ...it, size: Math.min(190, 150 * W * .8 / wide), y: H * .1 });
        } } })))),
        group(say('Tambah tulisan'), el('div.ed-words', {}, TEXT_STYLES.map(([v, n, font, weight]) => { loadFont(font); return el('button.ed-word.w-' + v, { style: `font-family:'${font}';font-weight:${weight}`, on: { click: async () => { await loadFont(font); addItem({ kind: 'teks', style: v, font, weight, text: say('Tulisanmu'), size: 120 }); } } }, el('span', { textContent: n })); }))),
        group(say('Stiker'), el('div.ed-buttons', {}, STICKERS.map(([v, n]) => el('button.pill', { textContent: n, on: { click: () => addItem({ kind: v, size: v === 'kilau' || v === 'burung' ? 300 : 200 }) } })), el('button.pill', { on: { click: () => stickerInput.click() } }, icon('plus', { size: 15 }), say('Gambar sendiri')))),
        toggle(say('Nama rythMe di bawah'), o.brand, v => change({ brand: v })),
      ];
      if (!it) return add;
      const area = it.kind === 'teks' ? el('textarea.input.ed-text', { value: it.text, rows: 2, maxLength: 160, attrs: { 'aria-label': say('Tulisan') }, on: { input: e => set('items', i, { text: e.target.value }), focus: e => { if (e.target.value === say('Tulisanmu')) e.target.select(); } } }) : null;
      return [
        area, area ? segmentedWrap(TEXT_STYLES.map(([v, n]) => [v, n]), it.style, async v => { const [, , font, weight] = TEXT_STYLES.find(x => x[0] === v); await loadFont(font); set('items', i, { style: v, font, weight }); }) : null,
        slider(say('Ukuran'), { min: 24, max: it.kind === 'teks' ? 420 : 900, step: 1, value: it.size, format: v => Math.round(v), onInput: v => set('items', i, { size: v }) }),
        slider(say('Putar##miring'), { min: -180, max: 180, step: 1, value: it.roll, format: degrees, onInput: v => set('items', i, { roll: v }) }),
        it.kind !== 'gambar' ? group(say('Warna'), swatches([[255, 255, 255], [17, 17, 20], ...(pals.get(o.cards[0].id) ?? []).slice(0, 4).map(p => tone(p.h, Math.min(p.c, 55), 82))], it.color, v => set('items', i, { color: v }))) : null,
        el('div.ed-buttons', {},
          el('button.pill', { textContent: say('Ke tengah'), on: { click: () => set('items', i, { x: size()[0] / 2 }) } }),
          el('button.pill', { textContent: say('Gandakan'), on: { click: () => { addItem({ ...o.items[i], x: clamp(o.items[i].x + 50, 0, size()[0]), y: clamp(o.items[i].y + 70, 0, size()[1]) }); } } }),
          el('button.pill', { textContent: say('Hapus'), on: { click: remove } }), el('button.pill', { textContent: say('Selesai'), on: { click: () => { sel = null; frameUi(); s.refresh(); } } })),
      ];
    },
    ukuran: () => [
      tiles(SHAPE_NAMES.map(([v, n]) => [v, n, shapePic(...SHAPES[v])]), o.shape, v => { const [w0, h0] = size(); o.shape = v; layCards(); sel = null; const [W, H] = size(); o.items = o.items.map(it => ({ ...it, x: it.x / w0 * W, y: it.y / h0 * H })); change({}); }, { cls: 'three', label: say('Bentuk') }),
      group(say('Ketajaman gambar'), segmented([[1, say('Tajam')], [4 / 3, 'HD'], [2, '4K']], video.size, v => { video.size = v; })),
      group(say('Video'), segmented([[8, say('8 dtk')], [10, say('10 dtk')], [15, say('15 dtk')], [30, say('30 dtk')]], video.seconds, v => { video.seconds = v; }), slider(say('Volume'), { min: 0, max: 1, step: .01, value: video.volume, format: percent, onInput: v => { video.volume = v; } })),
      el('button.pill.full', { on: { click: () => film3(false) } }, icon('sparkles', { size: 16 }), say('Simpan foto bergerak (3 detik)')),
    ],
  };
  const swatches2 = (list, value, onPick) => { const box = el('div.ed-lamps', { attrs: { role: 'radiogroup' } }); box.append(...list.map(([v, n, c]) => el('button.ed-lampc' + (v === value ? '.on' : ''), { attrs: { role: 'radio', 'aria-checked': String(v === value) }, on: { click: e => { for (const b of box.children) { const on = b === e.currentTarget; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); } onPick(v); } } }, el('i', { style: `background:${c}` }), el('span', { textContent: n })))); return box; };
  const segmentedWrap = (list, value, onPick) => swatches2(list.map(([v, n]) => [v, n, 'transparent']), value, onPick);

  // ---- Saving
  const bigScale = () => Math.min(video.size, 4096 / Math.max(...size()));
  async function still(then) { halt(); sel = null; note(); recording = true; try { paint(bigScale()); await then(canvas); clean = JSON.stringify(o); } catch (e) { toast(say('Gambar gagal dibuat: ') + e.message); } recording = false; touch('ground', 'over', 'person'); s.refresh(); }
  async function film3(withSound) {
    if (recording) return;
    halt(); sel = null; note(); recording = true; stage.closest('.ed').classList.add('recording'); s.refresh();
    const scale = Math.min(1, 1920 / Math.max(...size())) * (video.size > 1 && withSound ? 4 / 3 : 1), seconds = withSound ? video.seconds : 3;
    clockT = 0; paint(scale);
    let ok = false, stopMask = false;
    if (media.kind === 'video') (async () => { while (!stopMask && canvas.isConnected) { await videoMask(); await new Promise(r => setTimeout(r, 30)); } })();
    try {
      ok = await recordVideo({
        canvas, seconds, volume: video.volume, sound: withSound, bitrate: scale > 1 ? 18_000_000 : 12_000_000, name: withSound ? 'poster-rythme' : say('poster-rythme-bergerak'),
        message: withSound ? say('Video poster disimpan.') : say('Foto bergerak disimpan.'), onProgress: s.busy,
        prepare: !withSound ? undefined : async () => {
          // Sound: the song playing now if it is on the poster, otherwise the first one from the middle.
          const now = player.current(), main = o.cards.some(c => c.id === now?.id) ? now : songOf(o.cards[0].id);
          if (now?.id !== main.id) { playList([main], 0, 'Poster'); await new Promise(r => setTimeout(r, 2500)); seek(Math.min(45, (main.duration || 90) / 3)); }
          play(); await new Promise(r => setTimeout(r, 600));
        },
        draw: t => { clockT = t; paint(scale); },
      });
    } catch (e) { s.busy(null); toast(say('Video gagal dibuat: ') + e.message); }
    stopMask = true; recording = false; clockT = 0; if (ok) clean = JSON.stringify(o);
    stage.closest('.ed')?.classList.remove('recording');
    touch('ground', 'over', 'person');
  }

  // ---- Window
  const hint = el('span.ed-note', { attrs: { role: 'status' } });
  let s = null;
  await Promise.all([loadSongs(o.cards.map(c => c.id)), document.fonts.load("650 40px 'Plus Jakarta Sans'")]);
  s = studio(say('Poster lagu'), {
    stage, art: songOf(o.cards[0].id).thumb, steps, bar: [modeBar, hint, fileInput, stickerInput],
    tools: [['gaya', 'sparkles', say('Gaya'), tools.gaya], ['lagu', 'music', say('Lagu'), tools.lagu], ['kartu', 'cards', say('Kartu'), tools.kartu], ['latar', 'image', say('Latar##poster'), tools.latar],
      ['cahaya', 'sun', say('Cahaya'), tools.cahaya], ['film', 'palette', 'Film', tools.film], ['teks', 'text', say('Teks'), tools.teks], ['ukuran', 'resize', say('Hasil'), tools.ukuran]],
    actions: [
      iconBtn('copy', say('Salin gambar'), () => still(copyPng), { cls: 'round' }),
      el('button.pill', { on: { click: () => still(c => savePng(c, 'poster-rythme')) } }, icon('image', { size: 17 }), say('Simpan gambar')),
      el('button.pill.primary', { on: { click: () => film3(true) } }, icon('video', { size: 17 }), say('Simpan video')),
    ],
    onShow: () => frameUi(),
    mayClose: leave => {
      note();
      if (recording || JSON.stringify(o) === clean) return true;
      const q = sheet(say('Tutup poster ini?'), el('div.stack', {}, el('p.ed-hint', { textContent: say('Perubahannya belum disimpan sebagai gambar atau video.') }), el('div.ed-buttons.end', {}, el('button.pill', { textContent: say('Tetap di sini'), on: { click: () => q.close() } }), el('button.pill.primary', { textContent: say('Tutup'), on: { click: () => { q.close(); leave(); } } }))));
      return false;
    },
    onClose: () => { moving = false; dropMedia(); watch.disconnect(); setTimeout(() => { gl.dispose(); small?.gl.dispose(); }, 400); },
  });
  s.note = text => { hint.textContent = text; };
  s.refreshSoon = () => { clearTimeout(s.soon); s.soon = setTimeout(s.refresh, 180); };
  const watch = new ResizeObserver(() => frameUi()); watch.observe(stage);
  touch('ground');
}
