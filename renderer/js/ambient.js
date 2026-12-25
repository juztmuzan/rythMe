// Ambient mode: the whole screen for the song that is playing, over a background made of its cover.
import { DEFAULT_SETTINGS, state, on, isLiked, toggleLike, setSetting } from './state.js';
import { player, toggle as playPause, prev } from './player.js';
import { alignLyrics, LYRIC_LOOK, lyricLook, moveLyrics, undoable } from './lyrics.js';
import { lyricsHome, nextBtn, seekBar, setVideoFull } from './nowplaying.js';
import { backdrop } from './backdrop.js';
import { fitLens } from './liquid.js';
import { moves, GLIDE } from './motion.js';
import { el, $, iconBtn, artColors, large, cover, popover, restClass, segmented, slider, toast, toggle, playIcon, setPlayIcon } from './ui.js';
import { fontOf, loadFont } from './studio.js';
import { say, locale } from './i18n.js';

const api = window.api;
const LAYOUTS = [['plain', say('Polos')], ['joined', say('Menyatu')], ['cards', say('Dua kartu')]];
const COVERS = [['left', say('Kiri')], ['center', say('Tengah')], ['right', say('Kanan')], ['split', say('Terbagi')]];
const SHAPES = [['sharp', say('Tajam')], ['round', say('Membulat')], ['glass', say('Kaca')]];
const LOOK = Object.keys(DEFAULT_SETTINGS).filter(k => k.startsWith('ambient'));
const PLACES = [['auto', say('Otomatis')], ['top-left', say('Atas kiri')], ['top', say('Atas tengah')], ['top-right', say('Atas kanan')], ['bottom-left', say('Bawah kiri')], ['bottom', say('Bawah tengah')], ['bottom-right', say('Bawah kanan')]];
/** The clock's faces: [name, font, weight]. */
const CLOCKS = {
  bold: [say('Tebal'), 'Plus Jakarta Sans', 800], thin: [say('Tipis'), 'Outfit', 200], round: [say('Bulat'), 'Nunito', 900], serif: [say('Klasik'), 'Fraunces', 600],
  mono: ['Mono', 'Red Hat Mono', 600], tall: [say('Tinggi##huruf'), 'Bebas Neue', 400], modern: ['Modern', 'Space Grotesk', 600], hand: [say('Tangan'), 'Caveat', 700],
};
const PLAIN = ['rgb(108, 140, 255)', 'rgb(176, 108, 255)'];
let leave = null, tab = 'cover';

const clockText = () => { const n = new Date(); return `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`; };
/** Sets an element in one of the clock's faces; `--cap` keeps them all equally tall. */
function clockFace(node, key) {
  const [, font, weight] = CLOCKS[key] ?? CLOCKS.bold;
  loadFont(font);
  Object.assign(node.style, { fontFamily: `'${font}', 'Plus Jakarta Sans', sans-serif`, fontWeight: weight });
  node.style.setProperty('--cap', (fontOf('Plus Jakarta Sans').cap / fontOf(font).cap).toFixed(3));
  return node;
}

/** The choices for this screen, in four groups: shown over it, and in the settings. */
export function ambientOptions() {
  const s = state.settings, set = setSetting;
  const radios = (cls, label, key, list, then = () => {}) => {
    const mark = () => all.forEach((b, i) => { const now = list[i][0] === s[key]; b.classList.toggle('on', now); b.setAttribute('aria-checked', String(now)); });
    const all = list.map(([value, name, ...face]) => el('button', { title: face.length ? '' : name, attrs: { role: 'radio', 'aria-label': name }, on: { click: () => { set(key, value); mark(); then(); } } }, ...face));
    mark();
    return el('div.' + cls, { attrs: { role: 'radiogroup', 'aria-label': label } }, ...all);
  };
  const row = (label, control) => el('div.amb-opt', {}, el('span', { textContent: label }), control);
  const pick = (label, key, list) => row(label, segmented(list, s[key], v => set(key, v)));
  const name = textContent => el('span', { textContent });
  const part = (label, key) => slider(label, { min: 0, max: 100, step: 5, value: s[key], format: v => `${v}%`, onInput: v => set(key, v) });
  const lines = () => [el('u'), el('u'), el('u')];

  const cover = () => {
    const split = s.ambientCover === 'split';
    return [
      row(say('Posisi'), radios('amb-picks', say('Posisi'), 'ambientCover', COVERS.map(([key, label]) => [key, label, el('span.amb-mini', { dataset: { cover: key } }, el('i', {}, el('b')), el('i', {}, ...lines())), name(label)]), draw)),
      toggle(say('Tampilkan kontrol lagu'), s.ambientControls, v => set('ambientControls', v), say('Mati: hanya sampul, judul, dan lirik. Spasi dan tombol panah tetap mengendalikan lagu.')),
      ...split ? [
        part(say('Gradasi'), 'ambientFade'),
      ] : [
        pick(say('Ukuran'), 'ambientCoverSize', [['xs', 'XS'], ['s', 'S'], ['m', 'M'], ['l', 'L'], ['xl', 'XL']]),
        row(say('Bentuk'), radios('amb-picks', say('Bentuk'), 'ambientShape', SHAPES.map(([key, label]) => [key, label, el('span.amb-shape', { dataset: { shape: key } }), name(label)]), draw)),
        s.ambientShape === 'glass' ? part(say('Kekuatan kaca'), 'ambientRim') : null,
        row(say('Bingkai'), radios('amb-picks', say('Bingkai'), 'ambientLayout', LAYOUTS.map(([key, label]) => [key, label, el('span.amb-mini', { dataset: { layout: key } }, el('i', {}, el('b')), el('i', {}, ...lines())), name(label)]))),
      ],
    ];
  };
  const words = () => [toggle(say('Tampilkan lirik'), s.ambientLyrics, v => { set('ambientLyrics', v); draw(); }), ...s.ambientLyrics ? lyricLook({ ambient: true, below: s.ambientCover === 'center' }) : []];
  const back = () => [
    toggle(say('Warna dari sampul'), s.ambientColor, v => { set('ambientColor', v); draw(); }, say('Mati: latar gelap polos.')),
    s.ambientColor ? pick(say('Gerak latar'), 'ambientMotion', [['flow', say('Mengalir')], ['calm', say('Tenang')], ['still', say('Diam')]]) : null,
  ];
  const clock = () => [
    toggle(say('Tampilkan jam'), s.ambientClock, v => { set('ambientClock', v); draw(); }),
    ...s.ambientClock ? [
      el('div.amb-two', {},
        pick(say('Ukuran'), 'ambientClockSize', [['big', say('Besar')], ['small', say('Kecil')]]),
        row(say('Posisi'), radios('amb-places', say('Posisi'), 'ambientClockPlace', PLACES.map(([key, label]) => (key === 'auto' ? [key, label, name(label)] : [key, label]))))),
      row(say('Gaya font'), radios('amb-faces', say('Gaya font'), 'ambientClockFont', Object.entries(CLOCKS).map(([key, [label]]) => [key, label, clockFace(el('b', { textContent: clockText() }), key), name(label)]))),
    ] : [],
  ];
  const groups = { cover, words, back, clock }, box = el('div.stack');
  const draw = () => box.replaceChildren(...groups[tab]().filter(Boolean));
  draw();
  return [
    el('div.amb-tabs', {}, segmented([['cover', say('Sampul')], ['words', say('Lirik')], ['back', say('Latar')], ['clock', say('Jam##layar')]], tab, v => { tab = v; draw(); })),
    box,
    el('button.link.reset-look', { textContent: say('Kembalikan semua tampilan ini ke awal'), on: { click: () => undoable([...LOOK, ...LYRIC_LOOK.filter(k => k !== 'lyricSize')], draw) } }),
  ];
}

export function ambient(onOff) {
  if (leave) { leave(); return; }
  if (!onOff) return;
  let cur = player.current();
  if (!cur) { toast(say('Putar lagu dulu untuk masuk mode ambient.')); return; }
  const s = state.settings;
  setVideoFull(false);

  const canvas = el('canvas.amb-bg', { attrs: { 'aria-hidden': 'true' } });
  const date = el('span.amb-date'), clock = el('span.amb-time');
  const pic = el('div.amb-pic'), rim = el('i.amb-rim', { attrs: { 'aria-hidden': 'true' } }), cov = el('div.amb-cover', {}, pic, rim), title = el('div.amb-title'), artist = el('div.amb-artist'), likeSlot = el('div.amb-like');
  const track = el('input.pos', { type: 'range', min: 0, max: 0, step: 0.1, value: 0, attrs: { 'aria-label': say('Posisi lagu') } });
  const curT = el('span'), remT = el('span'), drawSeek = seekBar(track, curT, remT);
  const playIc = playIcon(player.playing, 30), playBtn = iconBtn('play', say('Putar'), playPause, { cls: 'amb-play' });
  playBtn.replaceChildren(playIc);
  const right = el('div.amb-right');
  const tune = iconBtn('sliders', say('Tampilan ambient'), () => popover(tune, say('Tampilan ambient'), ambientOptions));
  tune.classList.add('amb-round');

  const clockBox = el('div.amb-clock', {}, date, clock), area = el('div.amb-area', {}, el('div.amb-stage', {},
      el('div.amb-player', {}, cov,
        el('div.amb-meta', {}, el('div.amb-info', {}, title, artist), likeSlot),
        el('div.amb-seek', {}, track, el('div.amb-times', {}, curT, remT)),
        el('div.amb-controls', {}, iconBtn('prev', say('Sebelumnya'), prev, { size: 28 }), playBtn, nextBtn(28))),
      right));
  const box = el('div#ambient', { attrs: { role: 'dialog', 'aria-label': say('Mode ambient') } }, canvas,
    el('div.amb-top', {}, iconBtn('x', say('Keluar dari mode ambient'), () => ambient(false), { cls: 'amb-round' }), tune),
    clockBox, area);
  const scene = backdrop(canvas);

  // The glass edge: a bevel that grows with its strength, bends the picture like the player bar's lens and catches the light. It bends the
  // picture itself, which stands still, so it is drawn once.
  const lens = fitLens(cov, () => {
    if (s.ambientShape !== 'glass' || s.ambientCover === 'split') return null;
    const g = s.ambientRim / 100, w = cov.offsetWidth;
    return { radius: w * (.07 + .05 * g), bezel: Math.max(2, w * (.012 + .088 * g)), bend: Math.round(w * .085 * g), split: .02, shine: .25 + .75 * g, res: .4 };
  });
  /** How far a point of the cover (0 its top, .5 its middle, 1 its bottom) lies under the top of the lyrics; gliding and the smaller paused cover aside. */
  const coverAt = part => {
    const y = n => { let sum = 0; for (; n && n !== box; n = n.offsetParent) sum += n.offsetTop; return sum; };
    return y(cov) + cov.offsetHeight * part - y($('#lyrics'));
  };
  /** When sung lines disappear, and with Dynamic, the clock begins level with the top of a cover beside it; the sung line stands at the cover's middle. */
  const level = () => {
    const next = s.ambientCover === 'left' || s.ambientCover === 'right', on = next && (s.lyricStyle === 'story' || s.lyricPast === 'fade' && ['lines', 'type'].includes(s.lyricStyle)) && s.ambientLyrics && clockBox.parentNode === right;
    clockBox.style.marginTop = '';
    if (on) clockBox.style.marginTop = `${Math.max(0, coverAt(0) + $('#lyrics').offsetTop - clockBox.offsetTop)}px`;
    const below = s.ambientCover === 'center';
    alignLyrics(part => (below ? 0 : coverAt(part)), below); // under a cover the sung line hangs from the top of the lyrics
  };
  const sized = new ResizeObserver(() => level());
  sized.observe(pic);

  const place = () => {
    const split = s.ambientCover === 'split', auto = s.ambientClockPlace === 'auto', center = s.ambientCover === 'center';
    Object.assign(box.dataset, {
      cover: s.ambientCover, size: s.ambientCoverSize, shape: split ? 'none' : s.ambientShape, layout: split ? 'plain' : s.ambientLayout,
      words: s.lyricStyle === 'type' ? 'type' : 'lines', clock: s.ambientClock ? s.ambientClockSize : 'off', place: auto && center ? 'quiet' : s.ambientClockPlace,
    });
    box.style.setProperty('--rim-force', s.ambientRim / 100);
    box.style.setProperty('--words', s.ambientTextSize / 100);
    // The clock belongs to the lyrics; beside a cover that fills its third, always.
    if (split && s.ambientClockPlace.startsWith('bottom')) right.append(clockBox); else if (split || auto && !center) right.prepend(clockBox); else area.before(clockBox);
    clockFace(clock, s.ambientClockFont);
    box.style.setProperty('--fade', s.ambientFade / 100);
    box.classList.toggle('no-color', !s.ambientColor);
    box.classList.toggle('no-lyrics', !s.ambientLyrics);
    box.classList.toggle('bare', !s.ambientControls);
    box.classList.toggle('solo', !s.ambientLyrics && !(s.ambientClock && (split || auto && !center))); // nothing beside the player
    scene.motion(s.ambientMotion); scene.visible(s.ambientColor);
    lens.fit(); level();
  };
  const MOVES = /^ambient(Cover|CoverSize|Layout|Lyrics|Clock|ClockPlace|ClockSize|Controls)$|^lyricStyle$/;
  /** After a change of layout everything glides from where it was. */
  const dress = key => {
    const parts = box.isConnected && moves() && (!key || MOVES.test(key)) ? [cov, ...cov.parentNode.children, right].filter((n, i, all) => n.offsetWidth && all.indexOf(n) === i) : [], from = parts.map(n => n.getBoundingClientRect());
    parts.forEach(n => n.getAnimations().forEach(a => a.id === 'glide' && a.cancel()));
    place();
    parts.forEach((n, i) => {
      const a = from[i], b = n.getBoundingClientRect(), pictures = n === cov;
      if (!b.width || Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.width - b.width) < 1) return;
      const x = pictures ? a.x + a.width / 2 - b.x - b.width / 2 : a.x - b.x, y = pictures ? a.y + a.height / 2 - b.y - b.height / 2 : a.y - b.y;
      n.animate([{ transform: `translate(${x}px, ${y}px)${pictures ? ` scale(${a.width / b.width}, ${a.height / b.height})` : ''}` }, { transform: 'none' }], { id: 'glide', duration: 620, easing: GLIDE });
    });
  };
  const fillLike = () => { const liked = isLiked(cur.id); likeSlot.replaceChildren(iconBtn('heart', liked ? say('Hapus dari Disukai') : say('Suka'), () => toggleLike(cur), { cls: 'amb-heart' + (liked ? ' liked' : ''), fill: liked })); };
  const fillTrack = async tr => {
    cur = tr;
    title.textContent = tr.title; artist.textContent = tr.artist;
    pic.replaceChildren(cover(large(tr.thumb), '', { full: true }));
    fillLike();
    const c = await artColors(tr.thumb);
    if (cur !== tr || !box.isConnected) return;
    const colors = c ? [c.accent, c.second] : PLAIN;
    box.style.setProperty('--amb-a', colors[0]); box.style.setProperty('--amb-s', colors[1]);
    scene.show(tr.thumb, colors);
  };
  const setPlay = p => { setPlayIcon(playIc, p); playBtn.title = p ? say('Jeda') : say('Putar'); box.classList.toggle('paused', !p); scene.playing(p); };
  const tick = () => {
    clock.textContent = clockText();
    date.textContent = new Date().toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
    drawSeek(player.time(), player.duration());
  };

  // Left alone for a moment, the buttons in the corner and the pointer make way for the music.
  const unrest = restClass(box, 'idle', () => document.querySelector('body > .popover, .overlay') || box.querySelector('.amb-top :focus-visible'));
  // Whatever lies on top (the options, a sheet) closes first.
  const esc = e => { if (e.key === 'Escape' && !document.querySelector('body > .popover:not([inert]), body > .menu, .overlay')) ambient(false); };
  const offs = [on('track', tr => fillTrack(tr)), on('liked', fillLike), on('playing', setPlay), on('perf', () => scene.playing(player.playing)), on('settings', key => { if (key.startsWith('ambient') || key === 'lyricStyle') dress(key); else if (key === 'lyricPast') level(); })];
  const timer = setInterval(tick, 250);
  document.addEventListener('keydown', esc);

  leave = () => {
    leave = null;
    document.querySelector('body > .popover')?.shut();
    offs.forEach(off => off());
    clearInterval(timer); unrest();
    document.removeEventListener('keydown', esc);
    alignLyrics(null); lyricsHome();
    sized.disconnect(); lens.stop();
    scene.stop();
    box.remove();
    api.app.fullscreen(false);
  };

  dress();
  document.body.append(box);
  moveLyrics(right);
  $('#lyrics').hidden = false;
  fillTrack(cur); setPlay(player.playing); tick();
  api.app.fullscreen(true);
}
