// The sliding indicator of a tab group: a quiet grey capsule at rest. Touched, it
// lifts off the bar as a clear drop of glass that bends the labels under it, glides (or is dragged) to
// another tab and settles there. CSS reads --lx/--ly (place), --sx/--sy (squash along the travel) and
// --gx/--gy (how much it grows while lifted); .lift is the glass state, .drag follows the pointer.
//
// Two ways to drive it:
//   attach(container, axis)    — watches the container for .on changes (used for
//                                persistent groups whose state other code flips:
//                                the sidebar nav and now-playing tabs).
//   slideLens(container, axis) — observer-free; the component repositions the lens
//                                itself via the returned controller's to(btn). Used
//                                by segmented controls and filter-chip rows, which are
//                                rebuilt on navigation, so no MutationObserver lingers.
import { lensFor } from './liquid.js';
import { moves } from './motion.js';
import { fx } from './perf.mjs';

const TRAVEL = 400; // ms the glass stays lifted while it glides to a clicked tab
const GRAB = 5;     // px the pointer has to move before a press becomes a drag

// Whenever a group gets another size (first shown, window resized, a scrollbar beside it), its glass follows.
// One observer and a WeakMap, so a group that is gone from the page is not kept alive.
const fit = new WeakMap();
const sizes = new ResizeObserver(all => { for (const { target } of all) fit.get(target)?.(); });

function makeLens(container, axis) {
  const lens = document.createElement('div');
  lens.className = 'tab-lens';
  let pL = 0, pT = 0, W = 0, H = 0, cur = null, held = false, settle = 0;
  const set = (k, v) => lens.style.setProperty(k, v);
  const buttons = () => [...container.querySelectorAll('button')];

  const ensure = () => { if (!lens.isConnected || container.firstChild !== lens) container.prepend(lens); };

  // The refraction is drawn for one exact size, so the box takes its new size at once and the change is
  // animated as a scale that starts from what is on screen now.
  const resize = (w, h, animate) => {
    if (w === W && h === H) return;
    const m = animate && W && w ? new DOMMatrix(getComputedStyle(lens).transform) : null;
    if (m) {
      lens.style.transition = 'none';
      lens.style.transform = `matrix(${m.a * W / w}, 0, 0, ${m.d * H / h}, ${m.e + (W - w) / 2}, ${m.f + (H - h) / 2})`;
    }
    lens.style.width = w + 'px';
    lens.style.height = h + 'px';
    W = w; H = h;
    if (m) { lens.getBoundingClientRect(); lens.style.transition = lens.style.transform = ''; }
  };

  const lift = () => {
    clearTimeout(settle);
    if (!moves()) return;
    set('--lens', fx.lens ? lensFor(W, H, H / 2, { bezel: Math.min(15, H * .28), bend: 11, split: .06 }) : 'none');
    lens.classList.add('lift');
  };
  const land = (after = 0) => { clearTimeout(settle); settle = setTimeout(() => lens.classList.remove('lift'), after); };

  const place = (btn, animate) => {
    ensure();
    if (!btn) { lens.style.opacity = '0'; cur = null; return; }
    const l = btn.offsetLeft, t = btn.offsetTop, w = btn.offsetWidth, h = btn.offsetHeight;
    // Nothing to glide from: it simply is there, instead of flying in from the corner of the bar.
    const glide = animate && cur;
    if (!glide) lens.style.transition = 'none';
    lens.style.opacity = '1';
    resize(w, h, glide);
    set('--lx', l + 'px');
    set('--ly', t + 'px');
    if (w && h) { set('--gx', 1 + 12 / w); set('--gy', 1 + 10 / h); }
    const far = cur ? Math.hypot(l - pL, t - pT) : 0;
    pL = l; pT = t; cur = btn;
    if (!glide) { lens.getBoundingClientRect(); lens.style.transition = ''; }
    if (!glide || !far) return;
    lift();
    if (!held) land(TRAVEL);
    const a = Math.min(.2, far / 700); // stretch grows with travel distance, then relaxes
    set(axis === 'x' ? '--sx' : '--sy', 1 + a);
    set(axis === 'x' ? '--sy' : '--sx', 1 - a * .55);
    requestAnimationFrame(() => requestAnimationFrame(() => { set('--sx', 1); set('--sy', 1); }));
  };

  // While the glass is held it answers to the pointer, not to the group's state.
  const sync = animate => { if (!held) place(container.querySelector('.on'), animate); };

  container.addEventListener('pointerdown', e => {
    const pressed = e.target.closest('button');
    if (e.button !== 0 || !pressed || pressed.disabled) return;
    held = true;
    place(pressed, true);
    lift();
    const all = buttons();
    // Rows that wrap have no single line to slide along, so there only a click works.
    const inLine = axis === 'y' || all.every(b => b.offsetTop === all[0].offsetTop);
    const along = ev => (axis === 'x' ? ev.clientX : ev.clientY);
    const start = along(e), from = axis === 'x' ? pressed.offsetLeft : pressed.offsetTop;
    const pos = b => (axis === 'x' ? b.offsetLeft : b.offsetTop), size = b => (axis === 'x' ? b.offsetWidth : b.offsetHeight);
    let over = pressed, dragging = false;

    const move = ev => {
      const by = along(ev) - start;
      if (!dragging && (!inLine || Math.abs(by) < GRAB)) return;
      dragging = true;
      lens.classList.add('drag');
      const first = all[0], last = all.at(-1);
      const at = Math.min(pos(last), Math.max(pos(first), from + by));
      const mid = at + size(over) / 2;
      const near = all.reduce((a, b) => (Math.abs(pos(b) + size(b) / 2 - mid) < Math.abs(pos(a) + size(a) / 2 - mid) ? b : a));
      if (near !== over) { over = near; resize(near.offsetWidth, near.offsetHeight, true); lift(); }
      set(axis === 'x' ? '--lx' : '--ly', at + 'px');
    };
    const end = ev => {
      for (const [k, f] of [['pointermove', move], ['pointerup', end], ['pointercancel', end]]) document.removeEventListener(k, f, true);
      held = false;
      lens.classList.remove('drag');
      if (dragging && ev.type === 'pointerup') {
        // The browser may still send a click to whatever is under the pointer: only the chosen tab counts.
        const mute = c => { if (c.isTrusted) { c.stopPropagation(); c.preventDefault(); } };
        document.addEventListener('click', mute, { capture: true });
        setTimeout(() => { document.removeEventListener('click', mute, { capture: true }); if (!over.classList.contains('on')) over.click(); sync(true); });
      } else setTimeout(() => sync(true)); // a click has flipped the tab by now; a press let go elsewhere has not
      land(TRAVEL);
    };
    for (const [k, f] of [['pointermove', move], ['pointerup', end], ['pointercancel', end]]) document.addEventListener(k, f, true);
  });

  ensure();
  fit.set(container, () => sync(lens.classList.contains('lift'))); // a glide under way goes on to the new place
  sizes.observe(container);
  return { lens, place, sync };
}

/** Observer-free lens a component drives: call controller.to(activeButton, animate) on change. */
export function slideLens(container, axis = 'x') {
  if (!container) return null;
  const g = makeLens(container, axis);
  return { to: g.place, sync: g.sync };
}

/** Lens that watches a persistent container for .on changes (sidebar nav, now-playing tabs). */
function attach(container, axis) {
  if (!container) return;
  const g = makeLens(container, axis);
  new MutationObserver(muts => {
    let cls = false, child = false;
    for (const m of muts) {
      if (m.target === g.lens) continue;             // ignore our own style/class writes
      if (m.type === 'childList') child = true;
      else if (m.type === 'attributes') cls = true;
    }
    if (!cls && !child) return;
    g.sync(cls && !child);                            // animate on a class flip, snap on a rebuild
  }).observe(container, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
}

export function initGlassTabs() {
  attach(document.getElementById('nav'), 'y');       // sidebar nav slides vertically
  attach(document.getElementById('npTabs'), 'x');    // now-playing tabs slide horizontally
}
