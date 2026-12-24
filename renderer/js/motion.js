// Touch-like feedback and motion shared by the whole app:
// a pressed control grows, lights up under the finger and springs back; big cards sink instead;
// liking a song pops the heart inside a ring of dots; pages crossfade between tabs and slide when
// you go deeper or back.
import { on } from './state.js';
import { say, locale } from './i18n.js';
import { fx } from './perf.mjs';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const moves = () => fx.motion && !calm.matches;
export const SPRING = 'linear(0, .12 3%, .44 8%, .9 15%, 1.06 20%, 1.1 24%, 1.04 32%, .99 42%, 1)';
export const GLIDE = 'cubic-bezier(.22, 1, .36, 1)';

// ---- Press ------------------------------------------------------------------------------------
const PRESSABLE = 'button, .trow, .srow, .streak-card';
// Groups with a sliding glass lens already react through the lens; story taps have no shape of their own.
const LENS = '.seg, #nav, .np-tabs, .text-tabs, .chips:has(.tab-lens), .recap-nav';
const HOLD = 110; // ms a quick tap stays pressed, so it is still seen
let press = null;

function lightAt(p, e) {
  p.light.style.setProperty('--px', `${e.clientX - p.box.left}px`);
  p.light.style.setProperty('--py', `${e.clientY - p.box.top}px`);
}

function pressStart(e) {
  if (e.button !== 0) return;
  const node = e.target.closest?.(PRESSABLE);
  if (!node || node.disabled || node.closest(LENS)) return;
  pressEnd();
  const box = node.getBoundingClientRect();
  const small = box.width <= 260 && box.height <= 64;
  if (getComputedStyle(node).position === 'static') node.style.position = 'relative';
  const light = document.createElement('i');
  light.className = 'press-light';
  node.append(light);
  press = { node, box, light, small, x: e.clientX, y: e.clientY, at: performance.now() };
  lightAt(press, e);
  if (!moves()) return;
  const to = small ? 1 + Math.min(.12, 7 / box.width) : 1 - Math.min(.04, 9 / box.width);
  press.anim = node.animate([{ scale: String(to) }], { duration: 150, easing: GLIDE, fill: 'forwards' });
}

function pressMove(e) {
  if (!press) return;
  lightAt(press, e);
  if (!press.small || !moves()) return;
  // The control leans a few pixels after the pointer, like a drop of glass being pulled.
  const lean = d => (Math.tanh(d / 60) * 5).toFixed(2);
  press.node.style.translate = `${lean(e.clientX - press.x)}px ${lean(e.clientY - press.y)}px`;
}

function pressEnd() {
  if (!press) return;
  const p = press;
  press = null;
  setTimeout(() => {
    p.light.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, easing: 'ease-out' }).finished.then(() => p.light.remove(), () => p.light.remove());
    p.light.style.opacity = '0';
    if (!p.anim) return;
    const { scale, translate } = getComputedStyle(p.node);
    p.anim.cancel();
    p.node.style.translate = '';
    p.node.animate([{ scale: scale === 'none' ? '1' : scale, translate: translate === 'none' ? '0px' : translate }, { scale: '1', translate: '0px' }], { duration: 560, easing: SPRING });
  }, Math.max(0, HOLD - (performance.now() - p.at)));
}

export function initPress() {
  document.addEventListener('pointerdown', pressStart, true);
  document.addEventListener('pointermove', pressMove, { passive: true });
  for (const ev of ['pointerup', 'pointercancel', 'dragend']) document.addEventListener(ev, pressEnd, true);
  addEventListener('blur', pressEnd);
}

// ---- Like burst -------------------------------------------------------------------------------
let heartAt = null;
document.addEventListener('click', e => {
  const b = e.target.closest?.(`button.ibtn[aria-label="${say('Suka')}"]`);
  if (b) heartAt = b.getBoundingClientRect();
}, true);

on('liked', (id, liked) => {
  const r = heartAt;
  heartAt = null;
  if (!liked || !r || !moves()) return;
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const burst = document.createElement('div');
  burst.className = 'like-burst';
  burst.style.cssText = `left:${cx}px;top:${cy}px`;
  const ring = document.createElement('i');
  burst.append(ring);
  document.body.append(burst);
  ring.animate([{ scale: '.3', opacity: .9 }, { scale: '1.15', opacity: 0 }], { duration: 480, easing: GLIDE, fill: 'forwards' });
  for (let i = 0; i < 9; i++) {
    const dot = document.createElement('b');
    const a = (i / 9) * Math.PI * 2;
    burst.append(dot);
    const to = `${(Math.cos(a) * 27).toFixed(1)}px ${(Math.sin(a) * 27).toFixed(1)}px`;
    dot.animate([{ translate: '0px 0px', scale: '0', opacity: 1 }, { translate: to, scale: '1', opacity: 1, offset: .55 }, { translate: to, scale: '0', opacity: 0 }],
      { duration: 680, delay: 40, easing: GLIDE, fill: 'both' });
  }
  setTimeout(() => burst.remove(), 760);
  // The heart button may be redrawn by the page, so pop whichever one is there now.
  requestAnimationFrame(() => document.elementsFromPoint(cx, cy).find(n => n.matches('.ibtn'))?.querySelector('svg')
    ?.animate([{ scale: '.4' }, { scale: '1' }], { duration: 620, easing: SPRING }));
});

// ---- Pages ------------------------------------------------------------------------------------
/** Lift the current page out of `view` into a layer that animates away. Call before filling `view`. */
export function leavePage(view, dir) {
  if (!moves() || !view.childNodes.length) return;
  document.querySelector('.page-ghost')?.remove();
  const r = view.getBoundingClientRect();
  const inner = document.createElement('div');
  inner.style.marginTop = `${-view.scrollTop}px`;
  const ghost = document.createElement('div');
  ghost.className = 'page-ghost';
  ghost.inert = true;
  ghost.style.cssText = `left:${r.left}px;top:${r.top}px;width:${view.clientWidth}px;height:${r.height}px`;
  inner.append(...view.childNodes);
  ghost.append(inner);
  document.body.append(ghost);
  const x = { push: -44, pop: 72 }[dir] ?? 0;
  ghost.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${x}px)` }], { duration: x ? 240 : 130, easing: x ? GLIDE : 'ease-out', fill: 'forwards' })
    .finished.then(() => ghost.remove(), () => ghost.remove());
}

/** Bring the new page in, then let its cards and rows rise one after another. */
export function enterPage(view, dir) {
  if (!moves()) return;
  const x = { push: 72, pop: -44 }[dir] ?? 0;
  view.animate([{ opacity: 0, transform: `translateX(${x}px)` }, { opacity: 1, transform: 'none' }], { duration: x ? 380 : 190, easing: x ? GLIDE : 'ease-out' });
  if (dir === 'pop') return; // coming back lands on a page you already know
  let i = 0;
  for (const it of view.querySelectorAll('.surface, .card, .trow, .tile')) {
    if (i > 16) break;
    if (it.parentElement.closest('.surface')) continue;
    it.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: i * 26, easing: GLIDE, fill: 'backwards' });
    i++;
  }
}

/** Count a number up from zero, for the big figures. */
export function countUp(node, to) {
  if (!moves() || to < 2) { node.textContent = to.toLocaleString(locale); return; }
  const t0 = performance.now();
  const step = now => {
    const k = Math.min(1, (now - t0) / 700);
    node.textContent = Math.round(to * (1 - (1 - k) ** 4)).toLocaleString(locale);
    if (k < 1) requestAnimationFrame(step);
  };
  step(t0);
}
