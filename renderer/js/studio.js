// What the two share studios (lyric card, song poster) have in common: the window with
// its preview and tools, the fonts, colours taken from a cover, recording and saving.
import { el, icon, iconBtn, sheet, toast, fmt, clamp, loadImage, bigger, savedToast } from './ui.js';
import { fx } from './perf.mjs';
import { slideLens } from './glasstabs.js';
import { captureAudio } from './capture.js';
import { finishVideo } from './videofile.js';
import { say } from './i18n.js';

const api = window.api;

// ---- Fonts -------------------------------------------------------------------------------
// [name, file, lightest, heaviest, cap height]. The cap height keeps every font the same
// visual size on the card. All are free fonts (OFL), see licenses/share-fonts-OFL-1.1.txt.
const F = (name, file, min, max, cap) => ({ name, file, min, max, cap });
export const FONT_GROUPS = [
  [say('Standar'), [F('Plus Jakarta Sans', null, 200, 800, .745), F('Inter', 'inter', 100, 900, .7275), F('Manrope', 'manrope', 200, 800, .72), F('Onest', 'onest', 100, 900, .707), F('DM Sans', 'dm_sans', 100, 1000, .7), F('Work Sans', 'work_sans', 100, 900, .66), F('Figtree', 'figtree', 300, 900, .7), F('Hanken Grotesk', 'hanken_grotesk', 100, 900, .697)]],
  [say('Modern'), [F('Poppins', 'poppins', 300, 700, .698), F('Sora', 'sora', 100, 800, .73), F('Montserrat', 'montserrat', 100, 900, .7), F('Urbanist', 'urbanist', 100, 900, .7), F('Space Grotesk', 'space_grotesk', 300, 700, .7), F('Outfit', 'outfit', 100, 900, .676), F('Josefin Sans', 'josefin_sans', 100, 700, .702)]],
  [say('Membulat'), [F('Comfortaa', 'comfortaa', 300, 700, .781), F('Rubik', 'rubik', 300, 900, .7), F('Quicksand', 'quicksand', 300, 700, .7), F('Nunito', 'nunito', 200, 1000, .705)]],
  [say('Serif'), [F('Playfair Display', 'playfair', 400, 900, .708), F('Lora', 'lora', 400, 700, .7), F('Fraunces', 'fraunces', 100, 900, .7), F('Crimson Pro', 'crimson_pro', 200, 900, .573)]],
  [say('Poster'), [F('Bebas Neue', 'bebas_neue', 400, 400, .7)]],
  [say('Tulisan tangan'), [F('Pacifico', 'pacifico', 400, 400, .84), F('Caveat', 'caveat', 400, 700, .63), F('Dancing Script', 'dancing_script', 400, 700, .72)]],
  [say('Mudah dibaca'), [F('Lexend', 'lexend', 100, 900, .7), F('Atkinson Hyperlegible Next', 'atkinson_next', 200, 800, .668)]],
  [say('Monospace'), [F('Red Hat Mono', 'red_hat_mono', 300, 700, .7)]],
];
const FONTS = new Map(FONT_GROUPS.flatMap(([, list]) => list).map(f => [f.name, f]));
export const fontOf = name => FONTS.get(name) ?? FONTS.get('Plus Jakarta Sans');
const UI_FONT = "'Plus Jakarta Sans', 'Segoe UI', sans-serif";
/** CSS font whose capitals are `cap` pixels high. */
export const capFont = (name, weight, cap) => { const f = fontOf(name); return `${clamp(weight, f.min, f.max)} ${cap / f.cap}px '${f.name}', ${UI_FONT}`; };

const loaded = new Map();
export function loadFont(name) {
  const f = fontOf(name);
  if (!loaded.has(f.name)) {
    const files = !f.file ? [] : f.file === 'poppins'
      ? [['poppins_light', 300], ['poppins', 400], ['poppins_medium', 500], ['poppins_semibold', 600], ['poppins_bold', 700]]
      : [[f.file, f.min === f.max ? f.min : `${f.min} ${f.max}`]];
    loaded.set(f.name, Promise.all(files.map(async ([file, weight]) => document.fonts.add(await new FontFace(f.name, `url(/fonts/${file}.ttf)`, { weight: String(weight) }).load())))
      .then(() => document.fonts.load(`700 20px '${f.name}'`)).catch(e => { loaded.delete(f.name); console.warn('font', f.name, e); }));
  }
  return loaded.get(f.name);
}

// ---- Colour ------------------------------------------------------------------------------
const lin = v => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
const enc = v => (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055);
function toLch([r, g, b]) {
  const [R, G, B] = [lin(r / 255), lin(g / 255), lin(b / 255)];
  const l = Math.cbrt(.4122214708 * R + .5363325363 * G + .0514459929 * B), m = Math.cbrt(.2119034982 * R + .6806995451 * G + .1073969566 * B), s = Math.cbrt(.0883024619 * R + .2817188376 * G + .6299787005 * B);
  const A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, Bb = .0259040371 * l + .7827717662 * m - .808675766 * s;
  return { l: .2104542553 * l + .793617785 * m - .0040720468 * s, c: Math.hypot(A, Bb), h: (Math.atan2(Bb, A) * 180 / Math.PI + 360) % 360 };
}
/** Colour from hue (0-360), chroma (0-100) and lightness (0-100, like L*), kept inside sRGB. */
export function tone(h, c, t) {
  if (t < 40 && h > 58 && h < 118) h = 58 + (h - 58) * .35; // a dark yellow looks like mud: go for amber
  const L = t <= 0 ? 0 : t < 8 ? Math.cbrt(t / 903.3) : (t + 16) / 116, a = h * Math.PI / 180;
  for (let C = c / 330; ; C *= .93) {
    const A = C * Math.cos(a), B = C * Math.sin(a);
    const l = (L + .3963377774 * A + .2158037573 * B) ** 3, m = (L - .1055613458 * A - .0638541728 * B) ** 3, s = (L - .0894841775 * A - 1.291485548 * B) ** 3;
    const rgb = [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s];
    if (!(C >= .003) || rgb.every(v => v >= -.002 && v <= 1.002)) return rgb.map(v => Math.round(enc(clamp(v, 0, 1)) * 255));
  }
}
export const rgba = (c, a = 1) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
export const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
export const fromHex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
export const luminance = c => .2126 * lin(c[0] / 255) + .7152 * lin(c[1] / 255) + .0722 * lin(c[2] / 255);

/** Up to five clearly different colours of a picture, strongest first: { h, c, t, rgb }. */
export function palette(img) {
  const N = 40, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d', { willReadFrequently: true });
  let d = null;
  try { g.drawImage(img, 0, 0, N, N); d = g.getImageData(0, 0, N, N).data; } catch { /* no cover */ }
  const bins = Array.from({ length: 24 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
  if (d) for (let i = 0; i < d.length; i += 4) {
    const p = toLch([d[i], d[i + 1], d[i + 2]]);
    const w = p.c ** 1.2 * (.25 + Math.min(p.l, 1.15 - p.l));
    if (p.c < .025) continue;
    const b = bins[Math.floor(p.h / 15) % 24];
    b.w += w; b.r += d[i] * w; b.g += d[i + 1] * w; b.b += d[i + 2] * w;
  }
  const out = [];
  for (const b of bins.filter(b => b.w > .15).sort((x, y) => y.w - x.w)) {
    const rgb = [b.r / b.w, b.g / b.w, b.b / b.w].map(Math.round), p = toLch(rgb);
    if (out.length < 5 && out.every(o => Math.abs((o.h - p.h + 540) % 360 - 180) > 28)) out.push({ h: p.h, c: clamp(p.c * 330, 12, 90), t: clamp(p.l * 116 - 16, 0, 100), rgb });
  }
  if (!out.length) out.push({ h: 265, c: 7, t: 40, rgb: [92, 95, 104] }); // black and white cover
  return out;
}

// ---- Canvas helpers ----------------------------------------------------------------------
export const newCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
export function coverFit(g, img, x, y, w, h) {
  const iw = img.videoWidth || img.width, ih = img.videoHeight || img.height, s = Math.max(w / iw, h / ih);
  g.drawImage(img, x + (w - iw * s) / 2, y + (h - ih * s) / 2, iw * s, ih * s);
}
/** A cover for drawing, as sharp as there is. Video stills lose the black bars above and below. */
export async function loadArt(url) {
  if (!url) return null;
  const img = await loadImage(bigger(url)).catch(() => loadImage(url)).catch(() => null);
  if (!img || !/ytimg\.com/.test(url) || Math.abs(img.width / img.height - 4 / 3) > .02) return img;
  const c = newCanvas(img.width, img.width * 9 / 16);
  c.getContext('2d').drawImage(img, 0, (c.height - img.height) / 2);
  return c;
}
export function ellipsis(g, text, max) {
  if (g.measureText(text).width <= max) return text;
  const chars = [...text];
  while (chars.length > 1 && g.measureText(chars.join('').trimEnd() + '…').width > max) chars.pop();
  return chars.join('').trimEnd() + '…';
}
export const roundRect = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
/** Three bars of sound. */
export function bars(g, x, cy, h, color) {
  g.fillStyle = color;
  const w = h * .2, gap = h * .145;
  [.52, 1, .68].forEach((k, i) => { roundRect(g, x + i * (w + gap), cy - h * k / 2, w, h * k, w / 2); g.fill(); });
}
/** The RythMe logo: an M of three capsules, drawn as edges. The middle one lies in front of the other two. */
export function logo(g, x, cy, h, color) {
  const width = h * .94, u = width / 336, line = 32 * u, top = cy - 132 * u;
  const capsule = (left, tall, grow = 0) => { const r = 71 * u + grow; g.roundRect(x + left * u - grow, top - grow, 2 * r, tall * u + 2 * grow, r); };
  g.save();
  g.strokeStyle = color; g.lineWidth = line;
  g.save();
  g.beginPath(); g.rect(x - h, cy - 2 * h, 4 * h, 4 * h); capsule(97, 178); g.clip('evenodd');
  for (const left of [0, 194]) { g.beginPath(); capsule(left, 264, -line / 2); g.stroke(); }
  g.restore();
  g.beginPath(); capsule(97, 178, -line / 2); g.stroke();
  g.restore();
}
/** The name as it is drawn in the sidebar (index.html), `cap` high with its left foot at x, base. */
export function wordmark(g, x, base, cap, color) {
  const u = cap / 53.6;
  g.save(); g.translate(x - 2.2 * u, base - 57.8 * u); g.scale(u, u);
  g.strokeStyle = color; g.lineWidth = 7.6; g.lineCap = g.lineJoin = 'round';
  for (const p of document.querySelectorAll('.wordmark path')) g.stroke(new Path2D(p.getAttribute('d')));
  g.restore();
}
/** The logo with the name beside it, `h` high, in the middle of `W`. */
export function brandMark(g, W, cy, h, color) {
  const cap = h * .72, name = h * 1.24, x = (W - name - cap * 4.66) / 2;
  logo(g, x, cy, h, color); wordmark(g, x + name, cy + cap / 2, cap, color);
}
let noise = null;
/** Fine film grain, so that soft gradients do not show steps. */
export function grain(g, W, H, amount) {
  if (!noise) {
    noise = newCanvas(256, 256);
    const n = noise.getContext('2d'), img = n.createImageData(256, 256);
    for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() < .5 ? 0 : 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = Math.random() * 255; }
    n.putImageData(img, 0, 0);
  }
  g.save(); g.globalAlpha = amount; g.fillStyle = g.createPattern(noise, 'repeat'); g.fillRect(0, 0, W, H); g.restore();
}

// ---- The window --------------------------------------------------------------------------
/** A studio: the picture on the left, tools on the right, sending at the bottom.
 *  tools: [[id, icon, label, build() → nodes]]. A tool is built again each time it is opened. */
export function studio(title, { stage, bar = [], tools, actions, steps, art, start, onClose, mayClose, onShow }) {
  const panel = el('div.ed-panel', { attrs: { role: 'tabpanel' } });
  const tabs = el('div.ed-tabs', { attrs: { role: 'tablist', 'aria-orientation': 'vertical', 'aria-label': title } });
  let current = null, lens = null;
  const show = (id, animate = true) => {
    const same = current === id, top = same ? panel.scrollTop : 0;
    current = id;
    for (const b of tabs.querySelectorAll('button')) { const on = b.dataset.id === id; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); if (on) lens?.to(b, animate); }
    const [, , name, build] = tools.find(t => t[0] === id);
    panel.replaceChildren(el('h3.ed-title', { textContent: name }), ...build().flat().filter(Boolean));
    panel.scrollTop = top;
    onShow?.(id);
  };
  tabs.append(...tools.map(([id, ic, label]) => el('button', { dataset: { id }, attrs: { role: 'tab' }, on: { click: () => show(id) } }, icon(ic, { size: 19 }), el('span', { textContent: label }))));
  const fill = el('i'), text = el('span'), stop = el('button.pill', { textContent: say('Hentikan') });
  const busy = el('div.ed-busy', { hidden: true }, el('div.progress', {}, fill), text, stop);
  const foot = el('footer.ed-foot', {}, busy, el('div.ed-actions', {}, actions));
  const s = sheet(title, el('div.ed', {}, el('div.ed-stage', {}, stage, bar.length || steps ? el('div.ed-bar', {}, bar, steps?.buttons) : null), el('div.ed-side', {}, tabs, panel, foot)), { cls: 'ed-sheet', onClose, mayClose });
  const backdrop = url => stage.style.setProperty('--ed-art', url ? `url("${url}")` : 'none');
  backdrop(art);
  if (steps) s.panel.addEventListener('keydown', e => { // the same keys as in any editor; a text field keeps its own
    const key = e.key.toLowerCase();
    if (!e.ctrlKey || e.altKey || !'zy'.includes(key) || e.target.matches('textarea, input[type=text], input:not([type])')) return;
    e.preventDefault(); e.stopPropagation(); if (key === 'y' || e.shiftKey) steps.redo(); else steps.undo();
  });
  lens = slideLens(tabs, 'y');
  show(start ?? tools[0][0], false);
  s.panel.tabIndex = -1;
  requestAnimationFrame(() => s.panel.focus({ preventScroll: true })); // not the time bar, and no ring around a tab nobody chose
  return {
    ...s, show, backdrop, refresh: () => show(current, false), get tool() { return current; },
    /** Show how far a recording is; null when it is over. */
    busy(part, label, onStop) {
      busy.hidden = part == null; foot.classList.toggle('is-busy', part != null);
      if (part == null) return;
      fill.style.width = `${clamp(part, 0, 1) * 100}%`; text.textContent = label; stop.hidden = !onStop; stop.onclick = onStop ?? null;
    },
  };
}
/** Undo and redo for an editor. read() gives its whole state as text, write(text) puts one back. */
export function history(read, write) {
  let past = [], future = [], saved = read(), timer = 0;
  const undoBtn = iconBtn('undo', `${say('Urungkan')} (Ctrl+Z)`, () => undo(), { cls: 'round' }), redoBtn = iconBtn('redo', `${say('Ulangi##langkah')} (Ctrl+Y)`, () => redo(), { cls: 'round' });
  const marks = () => { undoBtn.disabled = !past.length; redoBtn.disabled = !future.length; };
  const note = () => { clearTimeout(timer); timer = 0; const now = read(); if (now === saved) return; past.push(saved); if (past.length > 80) past.shift(); saved = now; future = []; marks(); };
  const travel = (from, to) => { note(); if (!from.length) return; to.push(saved); saved = from.pop(); marks(); write(saved); };
  const undo = () => travel(past, future), redo = () => travel(future, past);
  marks();
  return { note, undo, redo, buttons: [undoBtn, redoBtn], step() { clearTimeout(timer); timer = setTimeout(note, 350); } }; // one step per gesture, not per pixel
}
export const group = (label, ...kids) => el('section.ed-group', {}, label ? el('h3', { textContent: label }) : null, ...kids.flat().filter(Boolean));
/** Tiles to choose from. items: [value, label, picture node]. */
export function tiles(items, value, onPick, { cls = '', label } = {}) {
  const box = el('div.ed-tiles' + (cls ? '.' + cls : ''), { attrs: { role: 'radiogroup', 'aria-label': label ?? '' } });
  box.append(...items.map(([v, name, art]) => el('button.ed-tile' + (v === value ? '.on' : ''), {
    attrs: { role: 'radio', 'aria-checked': String(v === value), 'aria-label': name },
    on: { click: e => { for (const b of box.children) { const on = b === e.currentTarget; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); } onPick(v); } },
  }, el('span.ed-pic', {}, art, el('i.ed-check', {}, icon('check', { size: 11 }))), name ? el('span.ed-name', { textContent: name }) : null)));
  return box;
}
/** Colour dots; `auto` is the first one (value null), the last one opens the colour picker. */
export function swatches(colors, value, onPick, { auto } = {}) {
  const box = el('div.ed-colors', { attrs: { role: 'radiogroup' } });
  const known = colors.some(c => hex(c) === value);
  const own = el('input', { type: 'color', value: value ?? '#8a7bff', attrs: { 'aria-label': say('Warna sendiri') }, on: { input: e => pick(ownBtn, e.target.value) } });
  const pick = (b, v) => { for (const x of box.children) x.classList.toggle('on', x === b); onPick(v); };
  const ownBtn = el('label.ed-color.own' + (value && !known ? '.on' : ''), { title: say('Warna sendiri') }, own, icon('plus', { size: 15 }));
  if (auto) { const b = el('button.ed-color.auto' + (value == null ? '.on' : ''), { textContent: auto, on: { click: () => pick(b, null) } }); box.append(b); }
  for (const c of colors) { const v = hex(c), b = el('button.ed-color' + (v === value ? '.on' : ''), { style: `background:${v}`, attrs: { 'aria-label': v }, on: { click: () => pick(b, v) } }); box.append(b); }
  box.append(ownBtn);
  return box;
}
/** Pictogram of a picture format. */
export function shapePic(w, h) { const k = 34 / Math.max(w, h); return el('i.ed-shape', { style: `width:${w * k}px;height:${h * k}px` }); }
/** Every font, shown in its own letters. */
export function fontPicker(value, onPick) {
  return FONT_GROUPS.map(([name, list]) => group(name, el('div.ed-fonts', {}, list.map(f => {
    loadFont(f.name);
    return el('button.ed-font' + (f.name === value ? '.on' : ''), { on: { click: async e => { const b = e.currentTarget; b.closest('.ed-panel').querySelectorAll('.ed-font.on').forEach(x => x.classList.remove('on')); b.classList.add('on'); await loadFont(f.name); onPick(f.name); } } },
      el('b', { textContent: 'Aa', style: `font-family:'${f.name}'` }), el('span', { textContent: f.name, style: `font-family:'${f.name}'` }));
  }))));
}

// ---- Saving ------------------------------------------------------------------------------
export const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'lagu';
const pngOf = canvas => new Promise((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error('canvas'))), 'image/png'));
export async function savePng(canvas, name) {
  const blob = await pngOf(canvas);
  savedToast(await api.file.save(`${name}.png`, await blob.arrayBuffer(), [{ name: say('Gambar PNG'), extensions: ['png'] }]), say('Gambar disimpan.'));
}
export async function copyPng(canvas) {
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': await pngOf(canvas) })]); toast(say('Gambar disalin. Tempel di chat mana pun.')); } catch (e) { toast(say('Gambar tidak bisa disalin: ') + e.message); }
}

/** Record `canvas` as a video. draw(seconds) paints a frame and returns false when it is over.
 *  Sound (0-1) mixes in what the player plays. Resolves to true when the video was saved. */
export async function recordVideo({ canvas, seconds, draw, volume = 1, sound = true, name, bitrate = 12_000_000, onProgress, prepare, message = say('Video disimpan.') }) {
  let audio = null, ctx = null;
  // 720p: a smaller copy of the picture is what gets recorded.
  const even = v => 2 * Math.round(v * 360 / Math.min(canvas.width, canvas.height));
  const small = fx.video ? null : newCanvas(even(canvas.width), even(canvas.height)), pen = small?.getContext('2d', { alpha: false });
  if (small) bitrate /= 2;
  if (sound) {
    try {
      const src = await captureAudio();
      ctx = new AudioContext({ sampleRate: 48000 }); // the MP4 recorder refuses the 96 or 192 kHz some sound cards run at
      const gain = ctx.createGain(), out = ctx.createMediaStreamDestination();
      gain.gain.value = volume;
      ctx.createMediaStreamSource(src).connect(gain).connect(out);
      audio = out.stream;
    } catch (e) { ctx?.close(); toast(say('Tidak bisa merekam suara: ') + e.message); return false; }
  }
  const stream = new MediaStream([...(small ?? canvas).captureStream(30).getVideoTracks(), ...(audio?.getAudioTracks() ?? [])]);
  const release = () => { stream.getTracks().forEach(t => t.stop()); ctx?.close(); };
  if (await prepare?.() === false) { release(); return false; }
  const mime = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m));
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrate, audioBitsPerSecond: 192_000 });
  const chunks = [];
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  let state = 'run', failed = null;
  await new Promise(done => {
    rec.onstop = done;
    rec.onerror = e => { failed ??= e.error ?? new Error('MediaRecorder'); };
    rec.start(250);
    const t0 = performance.now();
    let frame = 0;
    const stop = () => { if (rec.state !== 'inactive') rec.stop(); };
    const loop = () => {
      if (rec.state === 'inactive') return;
      const t = (performance.now() - t0) / 1000;
      if (!document.body.contains(canvas)) { state = 'gone'; stop(); return; }
      if (state === 'cancel' || t >= seconds) { stop(); return; }
      try { if (draw(t) === false) { stop(); return; } pen?.drawImage(canvas, 0, 0, small.width, small.height); } catch (e) { failed = e; stop(); return; }
      onProgress(t / seconds, say`Merekam video ${Math.round(t / seconds * 100)}%`, () => { state = 'cancel'; });
      setTimeout(loop, Math.max(0, t0 + ++frame * 1000 / 30 - performance.now())); // a timer keeps going while the window is hidden; animation frames do not
    };
    loop();
  });
  release();
  if (state === 'run' && !failed && !chunks.length) failed = new Error(say('rekamannya kosong.'));
  if (failed) { onProgress(null); toast(say('Video gagal dibuat: ') + failed.message); return false; }
  if (state !== 'run') { onProgress(null); return false; }
  onProgress(1, say('Menyiapkan berkas video…'));
  const { bytes, ext } = await finishVideo(chunks, mime);
  const path = await api.file.save(`${name}.${ext}`, bytes, [{ name: 'Video', extensions: [ext] }]);
  onProgress(null);
  savedToast(path, message);
  return !!path;
}
export const clock = s => fmt(Math.max(0, s));
