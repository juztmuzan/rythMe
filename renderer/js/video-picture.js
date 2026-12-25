// The picture in video mode: its quality, a frame in its own shape without black bars, and its light on the page around it.
import { state, setSetting } from './state.js';
import { player } from './player.js';
import { el, $, icon, menu } from './ui.js';
import { fx } from './perf.mjs';
import { say } from './i18n.js';
import { Shape, levelFor, levelName, lines } from './video-shape.mjs';

const api = window.api, shapes = new Map(); // video id -> Shape, so a video that comes back has its frame at once
let forced = false; // a player still holds a quality we asked for
let run = 0, timer = 0, levels = [], now = '', asked = '', shown = '', reshape = () => {};

/** The button for the quality, named after what plays. onShape(change) wraps every change of the frame, so it can glide. */
export function qualityButton(onShape) {
  reshape = onShape;
  return el('button.vq', { hidden: true, title: say('Kualitas video'), attrs: { 'aria-haspopup': 'menu' }, on: { click: e => openLevels(e.currentTarget) } }, el('span'), icon('chevron-down', { size: 16 }));
}
function drawButton() {
  const b = $('.vq'), label = levelFor(levels, state.settings.videoQuality)?.label ?? now;
  b.hidden = !levels.length || !label;
  b.firstChild.textContent = label;
  b.setAttribute('aria-label', say`Kualitas video: ${label}`);
}
function openLevels(button) {
  const own = levelFor(levels, state.settings.videoQuality);
  const pick = wish => { setSetting('videoQuality', wish); drawButton(); look(run); };
  menu(button, [
    ...levels.map(l => ({ label: levelName(l.label), icon: own === l ? 'check' : '', run: () => pick(lines(l.label)) })), '-',
    { label: own || !now ? say('Otomatis') : say`Otomatis (${now})`, icon: own ? '' : 'check', run: () => pick(0) },
  ], el('div.menu-cap', {}, el('strong', { textContent: say('Kualitas video') }), el('small', { textContent: say('Berlaku juga untuk video berikutnya') })));
}

/** Follows the video that plays, from now until pictureOff(). */
export function pictureOn() {
  clearTimeout(timer);
  levels = []; now = ''; asked = '';
  drawButton(); fit(); look(++run);
}
export function pictureOff() {
  clearTimeout(timer);
  run++;
  if (forced) api.ytLook('', 'auto', false).catch(() => {}); // nobody sees the picture now: every player goes back to its own choice
  forced = false;
  glow = null;
  for (const k of ['', 0, 1, 2, 3]) document.body.style.removeProperty(`--lit${k}`);
}

async function look(turn) {
  clearTimeout(timer);
  const id = player.current()?.id;
  if (!id || turn !== run) return;
  let shape = shapes.get(id);
  const seen = await api.ytLook(id, null, fx.moving && !document.hidden).catch(() => null);
  if (turn !== run) return;
  if (seen) {
    if (!shape) shapes.set(id, shape = new Shape());
    if (seen.live) shape.add(seen);
    levels = seen.levels; now = seen.now;
    const want = levelFor(levels, state.settings.videoQuality)?.q ?? 'auto';
    if (levels.length && asked !== want && (forced || want !== 'auto')) { asked = want; forced = true; api.ytLook(id, want, false).catch(() => {}); }
    drawButton(); fit(); shine(seen.light);
  }
  timer = setTimeout(look, !shape || shape.looks < 8 ? 900 : 1500, turn);
}

function fit() {
  const { x, y, ratio } = (shapes.get(player.current()?.id) ?? new Shape()).cut, key = [x, y, ratio].map(v => v.toFixed(3)).join();
  if (key === shown) return;
  shown = key;
  reshape(() => {
    const s = document.body.style;
    s.setProperty('--pic', ratio.toFixed(4));
    s.setProperty('--wide', (1 / (1 - 2 * x)).toFixed(4));
    s.setProperty('--tall', (1 / (1 - 2 * y)).toFixed(4));
  });
}

/** The colours of the picture's corners become the glow around its frame. They come nearer in small steps, without an animation:
 *  a moving layer this large would cost half as much again as the video itself. */
let glow = null;
function shine(light) {
  if (!light || !fx.moving) return;
  glow = glow ? glow.map((v, i) => v + (light[i] - v) * .45) : light;
  const s = document.body.style;
  s.setProperty('--lit', '.55');
  for (let k = 0; k < 4; k++) {
    const c = glow.slice(k * 3, k * 3 + 3), more = Math.min(2.2, Math.max(1, 150 / Math.max(...c, 1))); // a dark scene still gives some light
    s.setProperty(`--lit${k}`, c.map(v => Math.round(v * more)).join(' '));
  }
}
