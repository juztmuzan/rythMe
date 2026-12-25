// Small UI toolkit: element builder, icons, sheets, menus, toasts, helpers.
import { slideLens } from './glasstabs.js';
import { moves, SPRING, GLIDE } from './motion.js';
import { say } from './i18n.js';
import { fx } from './perf.mjs';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** el('div.class#id', {props, on:{click}}, ...children) */
export function el(spec, props = {}, ...kids) {
  if (props instanceof Node || typeof props === 'string' || Array.isArray(props)) { kids.unshift(props); props = {}; }
  const [, tag = 'div', rest = ''] = spec.match(/^([a-z0-9-]*)(.*)$/i);
  const n = document.createElement(tag || 'div');
  for (const part of rest.match(/[.#][^.#]+/g) ?? []) {
    if (part[0] === '.') n.classList.add(part.slice(1)); else n.id = part.slice(1);
  }
  const { on, style, dataset, attrs, ...rest2 } = props ?? {};
  Object.assign(n, rest2);
  if (style) typeof style === 'string' ? (n.style.cssText = style) : Object.assign(n.style, style);
  if (dataset) Object.assign(n.dataset, dataset);
  if (attrs) for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v);
  if (on) for (const [k, v] of Object.entries(on)) n.addEventListener(k, v);
  n.append(...kids.flat().filter(k => k != null && k !== false));
  return n;
}

/** Replace a node's children, leaving out optional parts that are null/false (replaceChildren would print them). */
export const fill = (node, ...kids) => node.replaceChildren(...kids.flat().filter(k => k != null && k !== false));

// ---- Icons (24x24, stroke) ----------------------------------------------------
const P = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4.3-4.3',
  library: 'M4 4v16M9 4v16M14 4l5 16',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 9a8 8 0 0 1 16 0',
  play: 'M7 4.5v15l12.5-7.5z',
  pause: 'M7 4h3.5v16H7zM13.5 4H17v16h-3.5z',
  next: 'M3.5 6.2v11.6c0 .8.9 1.3 1.6.8l6.9-5v4.2c0 .8.9 1.3 1.6.8l8-5.8c.5-.4.5-1.2 0-1.6l-8-5.8c-.7-.5-1.6 0-1.6.8v4.2l-6.9-5c-.7-.5-1.6 0-1.6.8z',
  prev: 'M20.5 6.2v11.6c0 .8-.9 1.3-1.6.8l-6.9-5v4.2c0 .8-.9 1.3-1.6.8l-8-5.8c-.5-.4-.5-1.2 0-1.6l8-5.8c.7-.5 1.6 0 1.6.8v4.2l6.9-5c.7-.5 1.6 0 1.6.8z',
  shuffle: 'M3 7h3.5c2 0 3 1 4.5 3.5l2 3c1.5 2.5 2.5 3.5 4.5 3.5H21m0 0-3-3m3 3-3 3M3 17h3.5c1.2 0 2-.4 2.8-1.2M21 7h-3.5c-1.2 0-2 .4-2.8 1.2M21 7l-3-3m3 3-3 3',
  repeat: 'M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4',
  'repeat-one': 'M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4M10.4 10l2.2-1.6v7.2',
  heart: 'M12 20s-7.5-4.6-9.3-9.3C1.4 7.3 3.6 4 7 4c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.4 0 5.6 3.3 4.3 6.7C19.5 15.4 12 20 12 20z',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  text: 'M2.5 18 7.5 6l5 12M4.2 14h6.6M21 11.2V18M21 14.6a3.2 3.2 0 1 1-6.4 0 3.2 3.2 0 0 1 6.4 0z',
  lyrics: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5',
  queue: 'M4 6h12M4 12h12M4 18h8M18 15v6l4-3z',
  save: 'M12 3v12M7 10l5 5 5-5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6',
  share: 'M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z',
  sliders: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4',
  headphones: 'M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1-1z',
  'sty-normal': 'M3 12h6M15 12h6M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  'sty-bass': 'M3 12c3-10 6-10 9 0s6 10 9 0',
  'sty-clear': 'M3 19h3c4 0 4-14 6-14s2 14 6 14h3',
  'sty-hush': 'M3 14c2-5 4-5 6-1s4 4 6-1h6',
  'sty-concert': 'M3 18a9 9 0 0 1 18 0M7 18a5 5 0 0 1 10 0M11 18a1 1 0 0 1 2 0',
  'sty-8d': 'M9 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0M6 12c-6 4 0 7 6 7s12-3 6-7',
  'sty-lofi': 'M3 14h3V8h4v8h4v-6h4v4h3',
  'sty-slowed': 'M3 15c3-9 5-9 7-2s5 5 7-1 3-3 4-3',
  'sty-spedup': 'M3 12c1-8 2-8 3 0s2 8 3 0 2-8 3 0 2 8 3 0 2-8 3 0 2 8 3 0',
  'sty-nightcore': 'M3 12l1-5 2 10 2-10 2 10 2-10 2 10 2-10 2 10 2-10 1 5',
  wave: 'M3 12h2l2-6 3 12 3-9 2 5 2-2h4',
  gauge: 'M12 13l4-4M4 17a8 8 0 1 1 16 0',
  sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  radio: 'M4 10h16v10H4zM7 10l10-6M8 15h.01M14 13h3M14 17h3',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9h.01',
  artist: 'M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM9 18V5l11-2v12M20 15a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  video: 'M3 6h13v12H3zM16 10l5-3v10l-5-3',
  alarm: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2 2M5 3 2 6M19 3l3 3',
  x: 'M6 6l12 12M18 6 6 18',
  back: 'M15 18l-6-6 6-6',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  guitar: 'M19 2l3 3-4 4-3-3zM15 6l-5.5 5.5M11 13a4 4 0 0 0-5.6-.4C3 14.6 2.4 18 4.2 19.8S9.4 21 11.4 18.6A4 4 0 0 0 11 13zM8 16h.01',
  translate: 'M4 5h8M8 3v2M6 5c0 4 2 7 5 8M10 5c0 4-3 8-6 9M13 21l4-10 4 10M14.5 17h5',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  folder: 'M3 6h6l2 2h10v11H3z',
  upload: 'M12 16V4M7 9l5-5 5 5M5 20h14',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2zM6.5 6.5h1v1h-1zM16.5 6.5h1v1h-1zM6.5 16.5h1v1h-1z',
  flame: 'M12 22c4 0 7-2.7 7-6.7 0-3.6-2.4-5.8-4-7.8-.6 1.6-1.6 2.6-2.8 3C12.7 7.8 11.5 4.8 9 2c-.3 3.6-4 6.4-4 11.5C5 18.7 8 22 12 22z',
  sparkles: 'M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  volume: 'M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12',
  mute: 'M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6',
  check: 'M5 12l5 5L20 7',
  copy: 'M9 8h11v13H9zM15 8V3H4v13h5',
  undo: 'M8 5L4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'M16 5l4 4-4 4M20 9H10a6 6 0 0 0 0 12h3',
  crop: 'M6 2v16h16M2 6h16v16',
  cards: 'M4 8h10v13H4zM8 4h12v13',
  sticker: 'M4 4h16v9l-7 7H4zM20 13h-7v7',
  resize: 'M8 3h8v18H8zM3 8v8M21 8v8',
  expand: 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7',
  shrink: 'M20 10h-6V4M4 14h6v6M14 10l7-7M10 14l-7 7',
  ambient: 'M6.5 14a5.5 5.5 0 0 1 11 0M12 3.5v2.2M4.4 7L6 8.4M19.6 7L18 8.4M3 18.5c1.5-1.5 3-1.5 4.5 0s3 1.5 4.5 0 3-1.5 4.5 0 3 1.5 4.5 0', // the sun over water
  full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  unfull: 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
  phone: 'M7 2h10v20H7zM11 18h2',
  disc: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  podcast: 'M12 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12 15v6M7.5 15.5a6 6 0 1 1 9 0M4.6 18.4a10 10 0 1 1 14.8 0',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  download: 'M12 4v12M7 11l5 5 5-5M5 20h14',
  palette: 'M12 22a10 10 0 1 1 10-10c0 2.8-2.2 3-4 3h-2a2 2 0 0 0-1 3.7c.6.4 1 1 1 1.8 0 .9-1.6 1.5-4 1.5zM7.5 11h.01M10 7h.01M15 7h.01M17.5 11h.01',
  'chevron-right': 'M9 6l6 6-6 6',
  'chevron-down': 'M6 9l6 6 6-6',
  'chevron-up': 'M6 15l6-6 6 6',
  'trend-up': 'M3 17l6-6 4 4 7-7M16 7h5v5',
  'trend-down': 'M3 7l6 6 4-4 7 7M16 17h5v-5',
  music: 'M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM9 18V5l11-2v12M20 15a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 7.5h.01',
  puzzle: 'M9.5 6V4.8a2.2 2.2 0 0 1 4.4 0V6H18v4.1h1.2a2.2 2.2 0 0 1 0 4.4H18V20h-4.6v-1.2a2.1 2.1 0 0 0-4.2 0V20H4.5v-5h1.2a2.1 2.1 0 0 0 0-4.2H4.5V6z',
  layers: 'M12 3l9 5-9 5-9-5 9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5',
  'minus-circle': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12h8',
  refresh: 'M20 11a8 8 0 0 0-14.3-4L3.5 9.3M3.5 4.5v4.8h4.8M4 13a8 8 0 0 0 14.3 4l2.2-2.3M20.5 19.5v-4.8h-4.8',
  offline: 'M3 3l18 18M8.5 16.4a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 5.2-2.7M19 12.9a10 10 0 0 0-3.6-2.3M2 8.8a15 15 0 0 1 4.2-2.6M22 8.8A15 15 0 0 0 10.7 5M12 20h.01',
  picks: 'M10 6h11M10 12h11M10 18h11M3 6l1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17',
  leaf: 'M5.5 18.5C4 10 10 4.5 20 4c.5 10-5.5 16-14.5 14.5zM4 20.5c2.5-5.5 5.5-8.5 9.5-11',
  rain: 'M7 15.5a4.3 4.3 0 0 1-.5-8.56 6 6 0 0 1 11.5 1.46 3.6 3.6 0 0 1-.5 7.1zM8.5 18.5l-1 2.5M12.5 18.5l-1 2.5M16.5 18.5l-1 2.5',
  target: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM12 11.9v.2',
  car: 'M4 16.5v-4l2-5.2A2 2 0 0 1 7.9 6h8.2A2 2 0 0 1 18 7.3l2 5.2v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM4.5 12h15M7 17.5V19M17 17.5V19M7.5 14.7h.01M16.5 14.7h.01',
  lock: 'M6 11V8a6 6 0 0 1 12 0v3M5 11h14v9H5zM12 15v2',
};
const FILLED = new Set(['play', 'pause', 'next', 'prev']);
const STROKE = { play: 1.8, pause: 1.8, more: 3.4 }; // round corners on play and pause, dots big enough to see
/** An icon for drawing on a canvas (24 x 24). */
export const iconPath = name => new Path2D(P[name]);

/** A page with nothing on it yet: what would be here, and how to get it. */
export const blank = (name, text) => el('div.blank', {}, icon(name, { size: 24 }), el('p', { textContent: text }));
export function icon(name, { size = 20, fill = false, cls = '' } = {}) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size); svg.setAttribute('height', size);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `ico ${cls}`);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', P[name] ?? P.more);
  const solid = fill || FILLED.has(name);
  path.setAttribute('fill', solid ? 'currentColor' : 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', STROKE[name] ?? (solid ? 0.5 : 1.8));
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

/** Play/pause icon whose two halves morph into each other. Flip it with setPlayIcon(). */
export function playIcon(playing, size = 20) {
  const svg = icon('play', { size, cls: 'pp' });
  const half = svg.querySelector('path');
  half.removeAttribute('d');
  svg.append(half.cloneNode());
  setPlayIcon(svg, playing);
  return svg;
}
export const setPlayIcon = (svg, playing) => svg.classList.toggle('playing', playing);

/** Round icon button with accessible label. */
export function iconBtn(name, label, onclick, { cls = '', size = 20, fill = false } = {}) {
  return el('button.ibtn' + (cls ? '.' + cls.split(' ').join('.') : ''), { title: label, attrs: { 'aria-label': label }, on: { click: onclick } }, icon(name, { size, fill }));
}

// ---- Format helpers -----------------------------------------------------------
export const fmt = s => {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`;
};
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** Marks `node` with a class while nobody touches the mouse or the keyboard, unless `busy()` says something still needs it. Returns stop(). */
export function restClass(node, cls, busy, ms = 3500) {
  let timer = 0;
  let at = '';
  const wake = e => {
    // Windows also reports a mouse that lies still, for example when the window changes.
    if (e?.type === 'pointermove') { const now = e.screenX + ',' + e.screenY; if (now === at) return; at = now; }
    node.classList.remove(cls);
    clearTimeout(timer);
    timer = setTimeout(() => { if (busy()) wake(); else node.classList.add(cls); }, ms);
  };
  const events = ['pointermove', 'pointerdown', 'keydown'];
  for (const e of events) document.addEventListener(e, wake);
  wake();
  return () => { clearTimeout(timer); node.classList.remove(cls); for (const e of events) document.removeEventListener(e, wake); };
}
export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

// ---- Toasts -----------------------------------------------------------------
export function toast(msg, { ms = 3200, action } = {}) {
  const host = $('#toasts');
  const t = el('div.toast.glass', {}, el('span', { textContent: msg }),
    action ? el('button.link', { textContent: action.label, on: { click: () => { action.run(); t.remove(); } } }) : null);
  host.append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, ms);
}

/** After a file was saved: says so and offers to show it. Nothing when the user closed the window that asks where. */
export const savedToast = (path, msg) => path && toast(msg, { action: { label: say('Tampilkan'), run: () => window.api.file.show(path) } });

// ---- Sheets (modal panels) --------------------------------------------------
let sheetStack = [];
/** `bare`: the body alone, without the glass panel and its title. */
export function sheet(title, body, { wide = false, onClose, cls = '', mayClose, bare = false } = {}) {
  const close = force => {
    if (force !== true && mayClose && !mayClose(() => close(true))) return; // asks first
    overlay.classList.add('out');
    if (moves()) panel.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(56px) scale(.97)', opacity: 0 }], { duration: 220, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' });
    setTimeout(() => overlay.remove(), 220);
    sheetStack = sheetStack.filter(s => s !== close);
    onClose?.();
  };
  const attrs = { role: 'dialog', 'aria-modal': 'true', 'aria-label': title };
  const panel = bare ? el('div.' + cls, { attrs }, body) : el('div.sheet.glass' + (wide ? '.wide' : '') + (cls ? '.' + cls : ''), { attrs },
    el('header.sheet-head', {}, el('h2', { textContent: title }), iconBtn('x', say('Tutup'), close)),
    el('div.sheet-body', {}, body));
  const overlay = el('div.overlay', { on: { mousedown: e => { if (e.target === overlay) close(); } } }, panel);
  document.body.append(overlay);
  sheetStack.push(close);
  // Rises from below, overshoots a little and settles, while the page behind it dims.
  if (moves()) panel.animate([{ transform: 'translateY(90px) scale(.97)', opacity: 0 }, { transform: 'translateY(-7px)', opacity: 1, offset: .62 }, { transform: 'none', opacity: 1 }], { duration: 460, easing: GLIDE });
  requestAnimationFrame(() => panel.querySelector('input, select, button:not(.ibtn)')?.focus?.());
  return { close, panel, body: panel.querySelector('.sheet-body') };
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheetStack.length) { e.stopPropagation(); sheetStack.at(-1)(); } }, true);

// ---- Popup menu -----------------------------------------------------------------
// The button whose press has just closed its menu: the click that ends the same press must not open it again.
let pressed = null;
for (const e of ['mousedown', 'keydown']) document.addEventListener(e, () => { pressed = null; }, true);

/** Opens from a button and closes with a click outside, Escape, or the button again.
 *  An item that is a node is shown as it is, and does not close the menu; '-' is a line, `head` a node above it all. */
export function menu(anchor, items, head) {
  if (pressed === anchor) return;
  const open = document.querySelector('body > .menu:not([inert])');
  if (open) { open.shut(); if (open.anchor === anchor) return; }
  const close = () => {
    anchor.setAttribute('aria-expanded', 'false');
    document.removeEventListener('mousedown', off, true);
    document.removeEventListener('keydown', esc, true);
    if (!moves()) { m.remove(); return; }
    m.inert = true;
    m.animate([{ opacity: 1, scale: '1' }, { opacity: 0, scale: '.9' }], { duration: 130, easing: 'ease-in', fill: 'forwards' }).finished.then(() => m.remove());
  };
  const off = e => { if (m.contains(e.target)) return; close(); if (anchor.contains(e.target)) pressed = anchor; };
  const esc = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  // The label leads and its icon closes the row; a nested list is a row of small tiles.
  const entry = it => el('button.menu-item', { attrs: { role: 'menuitem' }, on: { click: () => { close(); it.run(); } } }, el('span', { textContent: it.label }), it.icon ? icon(it.icon, { size: 18 }) : null);
  const m = el('div.menu.glass', { attrs: { role: 'menu' } }, head, items.filter(Boolean).filter((it, i, all) => it !== '-' || (i && all[i + 1] && all[i + 1] !== '-')).map(it => it === '-' ? el('hr') : it instanceof Node ? it : Array.isArray(it) ? el('div.menu-quick', {}, it.map(entry)) : entry(it)));
  m.anchor = anchor;
  m.shut = close;
  anchor.setAttribute('aria-expanded', 'true');
  document.body.append(m);
  growFrom(m, anchor);
  setTimeout(() => document.addEventListener('mousedown', off, true));
  document.addEventListener('keydown', esc, true);
  m.querySelector('.menu-item')?.focus();
}

/** Places a floating panel beside its button (clear of `edge`; left of `beside` when it fits there) and lets it grow out of it. */
function growFrom(m, anchor, edge = anchor, beside) {
  const r = anchor.getBoundingClientRect(), e = edge.getBoundingClientRect();
  const mw = m.offsetWidth, mh = m.offsetHeight;
  let left = clamp(r.right - mw, 8, innerWidth - mw - 8);
  const up = e.bottom + mh + 8 > innerHeight;
  if (up && edge !== anchor) m.style.bottom = innerHeight - e.top + 6 + 'px'; // stays clear of the edge when it grows
  else if (up && e.top - mh - 6 < 8) { // too tall for above and below: next to the button, which has to stay free
    if (r.left - mw - 6 >= 8) left = r.left - mw - 6;
    else if (r.right + mw + 6 <= innerWidth - 8) left = r.right + 6;
    m.style.top = clamp(r.top + r.height / 2 - mh / 2, 8, Math.max(8, innerHeight - mh - 8)) + 'px';
  } else m.style.top = (up ? e.top - mh - 6 : e.bottom + 6) + 'px';
  const gap = beside ? beside.getBoundingClientRect().left - mw - 10 : 0;
  if (gap >= 8) {
    left = gap;
    m.style.bottom = '';
    m.style.top = clamp(r.top - 18, 8, Math.max(8, innerHeight - mh - 8)) + 'px';
  }
  m.style.left = left + 'px';
  m.style.transformOrigin = `${clamp(r.left + r.width / 2 - left, 0, mw)}px ${clamp(r.top + r.height / 2 - m.offsetTop, 0, mh)}px`;
  if (moves()) {
    m.animate([{ opacity: 0, scale: '.72' }, { opacity: 1, offset: .3 }, { opacity: 1, scale: '1' }], { duration: 420, easing: SPRING });
    [...m.children].forEach((it, i) => it.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 240, delay: 30 + i * 18, easing: GLIDE, fill: 'backwards' }));
  }
}

/** A glass panel that opens from a button and closes with a click outside, Escape, or the button again. */
export function popover(anchor, label, body, { edge, beside } = {}) {
  const open = document.querySelector('body > .popover');
  if (open) { open.shut(); if (open.anchor === anchor) return; }
  const p = el('div.popover.glass', { tabIndex: -1, attrs: { role: 'dialog', 'aria-label': label } });
  const close = p.shut = () => {
    if (p.inert) return;
    document.removeEventListener('mousedown', off, true);
    document.removeEventListener('keydown', esc);
    removeEventListener('resize', close);
    anchor.setAttribute('aria-expanded', 'false');
    p.inert = true;
    if (moves()) p.animate([{ opacity: 1, scale: '1' }, { opacity: 0, scale: '.92' }], { duration: 150, easing: 'ease-in', fill: 'forwards' }).finished.then(() => p.remove());
    else p.remove();
  };
  const off = e => { if (!p.contains(e.target) && !anchor.contains(e.target) && !e.target.closest('body > .menu')) close(); };
  const esc = e => { if (e.key === 'Escape') { close(); anchor.focus(); } };
  p.anchor = anchor;
  p.append(el('div.pop-body', {}, ...body(close))); // scrolls inside, so the glass behind it stays put
  document.body.append(p);
  growFrom(p, anchor, edge, beside);
  anchor.setAttribute('aria-expanded', 'true');
  document.addEventListener('mousedown', off, true);
  document.addEventListener('keydown', esc);
  addEventListener('resize', close);
  p.focus({ preventScroll: true });
}

/** Opens or closes a part of the page by its height. Pressed again on the way, it turns round from where it is. */
export function fold(part, open) {
  const from = part.hidden ? 0 : part.offsetHeight;
  part.getAnimations().forEach(a => a.cancel());
  part.hidden = false;
  part.inert = !open;
  const end = () => { part.hidden = !open; };
  if (!moves()) { end(); return; }
  const to = open ? part.offsetHeight : 0;
  part.animate([{ height: from + 'px', opacity: from ? 1 : 0, overflow: 'clip' }, { height: to + 'px', opacity: open ? 1 : 0, overflow: 'clip' }],
    { duration: open ? 360 : 240, easing: GLIDE }).finished.then(end, () => {});
}

// ---- Form bits --------------------------------------------------------------
export function segmented(options, value, onChange, { cls = '' } = {}) {
  const wrap = el('div.seg' + (cls ? '.' + cls : ''), { attrs: { role: 'radiogroup' } });
  let lens = null;
  // Build once and flip .on in place (don't rebuild), so the glass lens can slide to the pick.
  const btns = options.map(([val, label], i) => el('button' + (val === value ? '.on' : ''), {
    textContent: label, attrs: { role: 'radio', 'aria-checked': String(val === value) },
    on: { click: () => { if (mark(i)) onChange(val); } },
  }));
  const mark = i => {
    if (btns[i].classList.contains('on')) return false;
    btns.forEach((b, j) => { const on = j === i; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
    lens?.to(btns[i], true);
    return true;
  };
  wrap.show = val => mark(options.findIndex(o => o[0] === val)); // from outside, without a change to report
  wrap.append(...btns);
  lens = slideLens(wrap, 'x');
  return wrap;
}

export function toggle(label, value, onChange, hint) {
  const knob = el('b.knob');
  const input = el('input', { type: 'checkbox', checked: !!value, on: { change: e => {
    onChange(e.target.checked);
    // Liquid knob: stretch along the travel, then settle.
    const to = e.target.checked ? 18 : 0, from = 18 - to;
    knob.animate([
      { transform: `translateX(${from}px) scaleX(1)` },
      { transform: `translateX(${(from + to) / 2}px) scale(1.28, 1.12)`, offset: .45 },
      { transform: `translateX(${to}px) scaleX(1)` }
    ], { duration: 360, easing: 'cubic-bezier(.34, 1.4, .5, 1)' });
  } } });
  return el('label.row-toggle', {}, el('span.txt', {}, el('span', { textContent: label }), hint ? el('small', { textContent: hint }) : null), el('span.switch', {}, input, el('i', {}, knob)));
}

export function slider(label, { min, max, step = 1, value, format = v => v, onInput }) {
  const pct = v => `${((v - min) / (max - min || 1)) * 100}%`;
  const out = el('output', { textContent: format(value) });
  const input = el('input', { type: 'range', min, max, step, value, attrs: { 'aria-label': label }, on: { input: e => { const v = Number(e.target.value); e.target.style.setProperty('--v', pct(v)); out.textContent = format(v); onInput(v); } } });
  input.style.setProperty('--v', pct(value)); // fill the track up to the handle so the position is visible
  const row = el('label.row-slider', {}, el('span', { textContent: label }), input, out);
  row.setValue = v => { input.value = v; input.style.setProperty('--v', pct(v)); out.textContent = format(v); }; // move the handle on reset
  return row;
}

/** A ruler that slides under a fixed needle (Kecepatan and Nada). Whole steps; `origin` carries a dot. */
export function ruler(label, { min, max, major, value, origin = 0, name, format, onInput }) {
  const GAP = 13, fit = v => Math.min(max, Math.max(min, v));
  const strip = el('div.ruler-strip', {}, ...Array.from({ length: max - min + 1 }, (_, k) => k + min).map(i =>
    el('i' + (i % major ? '' : '.major') + (i === origin ? '.origin' : ''), { style: `left:${i * GAP}px` }, i % major ? null : el('small', { textContent: name(i) }))));
  const box = el('div.ruler', { tabIndex: 0, attrs: { role: 'slider', 'aria-label': label, 'aria-valuemin': min, 'aria-valuemax': max } }, strip, el('b'));
  const out = el('output');
  const show = v => { strip.style.transform = `translateX(${-v * GAP}px)`; };
  const mark = () => { out.textContent = format(value); box.setAttribute('aria-valuenow', value); box.setAttribute('aria-valuetext', out.textContent); };
  const pick = v => { v = fit(Math.round(v)); if (v === value) return; value = v; mark(); onInput(v); };
  let from = null;
  box.addEventListener('pointerdown', e => { if (e.button) return; box.setPointerCapture(e.pointerId); from = { x: e.clientX, v: value, moved: false }; });
  box.addEventListener('pointermove', e => {
    if (!from) return;
    const dx = e.clientX - from.x;
    if (!from.moved && Math.abs(dx) < 4) return;
    from.moved = true;
    box.classList.add('held');
    const v = fit(from.v - dx / GAP);
    show(v); pick(v);
  });
  const release = e => {
    if (!from) return;
    const { moved } = from, r = box.getBoundingClientRect();
    from = null;
    box.classList.remove('held');
    if (!moved && e.type === 'pointerup') pick(value + (e.clientX - r.left - r.width / 2) / GAP); // a click goes to that mark
    show(value);
  };
  box.addEventListener('pointerup', release);
  box.addEventListener('pointercancel', release);
  box.addEventListener('keydown', e => {
    const to = { ArrowLeft: value - 1, ArrowDown: value - 1, ArrowRight: value + 1, ArrowUp: value + 1, PageDown: value - major, PageUp: value + major, Home: min, End: max }[e.key];
    if (to === undefined) return;
    e.preventDefault(); e.stopPropagation();
    pick(to); show(value);
  });
  show(value); mark();
  const row = el('div.ruler-row', {}, el('span', { textContent: label }), out, box);
  row.setValue = v => { value = v; mark(); show(v); };
  return row;
}

// ---- Colors from artwork ------------------------------------------------------
/** Same-origin URL for an online image, so canvases that draw it stay exportable. */
export const proxied = url => (/^https:\/\//.test(url ?? '') ? `/img?u=${encodeURIComponent(url)}` : url);

const colorCache = new Map();
export function artColors(url) {
  url = proxied(url);
  if (!url) return Promise.resolve(null);
  if (colorCache.has(url)) return colorCache.get(url);
  const p = new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = c.height = 24;
        const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 24, 24);
        const d = g.getImageData(0, 0, 24, 24).data;
        const buckets = [];
        for (let i = 0; i < d.length; i += 4) {
          const [r, gg, b] = [d[i], d[i + 1], d[i + 2]];
          const max = Math.max(r, gg, b), min = Math.min(r, gg, b);
          buckets.push({ r, g: gg, b, sat: max ? (max - min) / max : 0, lum: (max + min) / 510 });
        }
        const vivid = [...buckets].sort((a, b) => (b.sat * (1 - Math.abs(b.lum - 0.5))) - (a.sat * (1 - Math.abs(a.lum - 0.5))));
        const avg = buckets.reduce((a, p) => ({ r: a.r + p.r / buckets.length, g: a.g + p.g / buckets.length, b: a.b + p.b / buckets.length }), { r: 0, g: 0, b: 0 });
        const css = p => `rgb(${Math.round(p.r)}, ${Math.round(p.g)}, ${Math.round(p.b)})`;
        resolve({ accent: css(vivid[0]), second: css(vivid[Math.floor(vivid.length / 4)]), avg: css(avg), dark: avg.r * 0.3 + avg.g * 0.59 + avg.b * 0.11 < 110 });
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
  colorCache.set(url, p);
  return p;
}

/** A larger picture of an album cover, where the source has one. */
export const bigger = url => (url ?? '').replace(/=w\d+-h\d+/, '=w1200-h1200');
/** The picture as its owner uploaded it, where that can be asked for. */
export const original = url => (url ?? '').replace(/=w\d+-h\d+[^/]*$/, '=s0').replace(/(scdn\.co\/image\/ab67616d)[0-9a-f]{8}/, '$1000082c1')
  .replace(/(ytimg\.com\/vi\/[\w-]{11}\/).*/, '$1maxresdefault.jpg');
/** The same for a picture on screen, smaller when pictures are kept light. */
export const large = url => (fx.pictures ? bigger(url) : (url ?? '').replace(/=w\d+-h\d+/, '=w720-h720'));
export function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = proxied(url);
  });
}

/** `full`: shown large, so a song on this PC gives its whole cover and not the small copy for lists. */
export function cover(url, cls = '', { full = false } = {}) {
  if (!url) return el('div.cover' + (cls ? '.' + cls : ''), {}, icon('disc', { size: 22 }));
  if (!fx.pictures) url = url.replace('=w544-h544', '=w226-h226');
  if (!full && url.startsWith('/covers/')) url += '?small';
  const img = el('img', { src: url, alt: '', loading: 'lazy', decoding: 'async' });
  // A cover that won't load: try once through the app's own image proxy, then show the disc icon
  // instead of a broken image.
  img.addEventListener('error', () => {
    const via = proxied(url);
    if (!img.dataset.retried && via !== url) { img.dataset.retried = '1'; img.src = via; }
    else img.replaceWith(icon('disc', { size: 22 }));
  });
  return el('div.cover' + (cls ? '.' + cls : ''), {}, img);
}
