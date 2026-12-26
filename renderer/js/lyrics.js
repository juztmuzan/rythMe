// Synced lyrics: per-word or per-line highlighting, chords above words,
// translation under lines, a choice of sources and a timing offset per song.
import { state, save, emit, on, whileShown, setSetting, resetSettings } from './state.js';
import { player, seek, toggle as playToggle } from './player.js';
import { el, icon, sheet, popover, toast, debounce, segmented, slider, toggle } from './ui.js';
import { moves } from './motion.js';
import { chordsFor, chordLabel, chordsEnabled, chordPopover, chordClock } from './chords.js';
import { say, point } from './i18n.js';
import { reffSpans } from './reff.mjs';
import { stage, dots, light } from './lyric-stage.js';
import { fontOf, loadFont } from './studio.js';

const api = window.api;
export const lyr = {
  track: null,
  data: { synced: [], plain: '', source: '', label: '', key: '' },
  translation: null, // array aligned with synced lines (or plain lines)
  romanized: null,   // Latin romanization aligned with the same lines
  showTranslation: false,
  loading: false,
  active: -1,
  currentText: '',
  seen: true,  // the lyrics are on the screen; out of sight no word is coloured
  sweptAt: 0,  // when a word was last coloured a bit further (performance.now)
};

let root = null;          // container element
// Optional parts (intro chords, source note) may be null; replaceChildren would print them as text.
const put = (...nodes) => root.replaceChildren(...nodes.filter(n => n != null && n !== false));
let lineEls = [];
let view = null;          // the Dynamic or Typewriter stage, when one of them is showing
let userScrollAt = 0;
let reSnapped = true;     // have we re-centred on the active line since the user last scrolled away?
let token = 0;
const chat = { items: [], n: -1, typing: null, moves: new Map() }; // the messages of the Chat style, and how many have arrived

export function mountLyrics(container) {
  root = container;
  root.addEventListener('wheel', () => { if (view) return; userScrollAt = performance.now(); reSnapped = false; if (!root.classList.contains('chat')) root.classList.add('browsing'); }, { passive: true });
  // The Chat thread stays at its newest message when the panel opens or changes size.
  new ResizeObserver(() => { if (root.classList.contains('chat') && !root.classList.contains('browsing')) root.scrollTop = root.scrollHeight; else reframe(); }).observe(root);
  render();
}
export function moveLyrics(container) {
  container.append(root);
  lyr.active = -1;
  chat.n = -1; // a new size: place the messages again
}

const offsetFor = id => (state.lyricOffset[id] ?? 0);
/** Song time as heard (the audio engine adds a little delay). */
export const heardTime = () => player.time() - (state.engineOk ? state.settings.lyricLatency : 0) + offsetFor(player.current()?.id);

// Some lyric sources tag every line with its section ("v1:", "Chorus:",
// "Reff:"). That marker is structure, not words — strip it from the text and
// from the leading word tokens so it never shows in the view, picker, or share.
const SECTION_RE = /^\s*(?:verse|chorus|pre[-\s]?chorus|post[-\s]?chorus|bridge|intro|outro|hook|refrain|reff?|coda|interlude|vamp|v)\s*\d*\s*[:：]\s*/i;
function stripSection(line) {
  const m = SECTION_RE.exec(line.text || '');
  if (!m) return line;
  let budget = m[0].replace(/\s+/g, '').length;
  const text = (line.text || '').slice(m[0].length);
  let words = line.words;
  if (Array.isArray(words) && words.length) {
    const kept = [];
    for (const w of words) {
      if (budget <= 0) { kept.push(w); continue; }
      const s = w.text || '';
      let removed = 0, i = 0;
      while (i < s.length && removed < budget) { if (!/\s/.test(s[i])) removed++; i++; }
      budget -= removed;
      const rest = s.slice(i);
      if (rest) kept.push({ ...w, text: rest });
    }
    words = kept;
  }
  return { ...line, text, words };
}

export async function loadLyrics(t) {
  const my = ++token;
  lyr.track = t;
  lyr.data = { synced: [], plain: '', source: '', label: '', key: '' };
  lyr.translation = null;
  lyr.romanized = null;
  lyr.loading = true;
  lyr.active = -1;
  lyr.currentText = '';
  render();
  let data;
  const customRaw = state.lyricCustom?.[t.id];
  try {
    data = (state.lyricChoice[t.id] === 'custom' && customRaw)
      ? await api.lyrics.custom(customRaw)
      : await api.lyrics.get(t, state.lyricChoice[t.id], state.settings.lyricMutedSources || []);
  } catch { data = null; }
  if (my !== token) return;
  lyr.loading = false;
  lyr.data = data ?? lyr.data;
  if (lyr.data.synced?.length) lyr.data.synced = lyr.data.synced.map(stripSection);
  if (lyr.data.plain) lyr.data.plain = lyr.data.plain.split('\n').map(t => t.replace(SECTION_RE, '')).join('\n');
  if (lyr.showTranslation) await translateNow(my, true);
  if (state.settings.lyricRomaji) await romanizeNow(my);
  render();
  emit('lyrics');
}

let refused = ''; // why the last translation failed: said once, not again for every song that starts
async function translateNow(my = token, byItself = false) {
  const lines = lyr.data.synced.length ? lyr.data.synced.map(l => l.text) : lyr.data.plain.split('\n');
  if (!lines.length) return;
  try {
    const tr = await api.lyrics.translate(lines, state.settings.translateTo);
    refused = '';
    if (my === token) lyr.translation = tr;
  } catch (e) {
    if (!byItself || refused !== e.message) toast(e.message);
    refused = e.message;
  }
}

export async function setTranslation(onOff) {
  lyr.showTranslation = onOff;
  if (onOff && !lyr.translation) { toast(say('Menerjemahkan lirik…')); await translateNow(); }
  render();
}

async function romanizeNow(my = token) {
  const lines = lyr.data.synced.length ? lyr.data.synced.map(l => l.text) : lyr.data.plain.split('\n');
  if (!lines.length) return;
  try { const r = await api.lyrics.romanize(lines); if (my === token) lyr.romanized = r; } catch { /* ignore */ }
}

export async function setRomaji(onOff) {
  setSetting('lyricRomaji', onOff);
  if (onOff && !lyr.romanized) { toast(say('Mengubah ke huruf Latin…')); await romanizeNow(); }
  render();
}

// ---- Rendering ------------------------------------------------------------------
/** When a line's singing is over: its last word's time plus a moment, or an estimate from its length. */
export function sungEnd(lines, i) {
  const l = lines[i];
  const next = lines[i + 1]?.time ?? Infinity;
  if (!l.text) return l.time; // instrumental gap line
  const end = l.words.length > 1 ? l.words.at(-1).time + 1.5 : l.time + Math.min(8, 0.8 + 0.45 * l.text.split(/\s+/).length);
  return Math.min(end, next);
}

/** Where each chord goes, so it sits over the word sung when it starts:
 *  { intro: [...], lines: [[{ wordIndex, label, t }]], after: [[...]] } — `after` holds chords played in an
 *  instrumental break after that line. Chord times are song times; lyric times include the song's offset. */
function chordMarks(lines) {
  const out = { intro: [], lines: lines.map(() => []), after: lines.map(() => []) };
  const list = chordsEnabled() ? chordsFor(lyr.track?.id) : [];
  if (!list.length) return out;
  const off = offsetFor(lyr.track?.id);
  const push = (marks, m) => { if (marks.at(-1)?.label !== m.label) marks.push(m); };
  let li = -1;
  for (const ch of list) {
    const t = ch.t + off;
    const label = chordLabel(ch.c);
    while (li + 1 < lines.length && lines[li + 1].time <= t + 0.15) li++;
    const next = lines[li + 1];
    // A chord struck just before a line starts belongs to that line's first word.
    if (next && next.time - t <= 0.6 && (li < 0 || t >= sungEnd(lines, li))) { push(out.lines[li + 1], { wordIndex: 0, label, t }); continue; }
    if (li < 0) { push(out.intro, { label, t }); continue; }
    if (lines[li].text && t > sungEnd(lines, li) + 0.3) { push(out.after[li], { label, t }); continue; }
    const words = lines[li].words.length ? lines[li].words : [{ time: lines[li].time }];
    let wi = 0;
    while (wi + 1 < words.length && words[wi + 1].time <= t + 0.15) wi++;
    push(out.lines[li], { wordIndex: wi, label, t });
  }
  return out;
}

let chordEls = []; // [{ t, el }] in song order, for highlighting the chord playing now
let chordNow = null;
let breakEl = null; // pulsing dots shown during instrumental gaps ("Titik saat jeda")
let breakAt = -2;   // the line index the break dots currently sit before (-2 = detached)
function chordTag(m) {
  const tag = el('span.ch', {
    textContent: m.label, title: `Lihat chord ${m.label}`,
    on: { click: e => { e.stopPropagation(); chordPopover(e.currentTarget, m.label); } },
  });
  chordEls.push({ t: m.t, el: tag });
  return tag;
}

// Duet "two sides": the second singer moves to the right. Sides come only from a
// leading "Name:" label in the lyric (≥2 distinct names); a single-singer song stays all on one
// side. Returns null, or 0 (left) / 1 (right) per synced line.
function duetSides(lines) {
  const re = /^\s*([\p{L}][\p{L}\p{N} .'-]{0,18}?)\s*[:：]\s+/u;
  const order = [];
  const names = lines.map(l => {
    if (!l.text) return null;
    const m = re.exec(l.text);
    if (!m) return null;
    const name = m[1].toLowerCase();
    if (!order.includes(name)) order.push(name);
    return name;
  });
  if (order.length < 2) {
    // Some sources number the singers instead.
    const voices = [...new Set(lines.map(l => l.voice).filter(Boolean))];
    return voices.length < 2 ? null : lines.map(l => (l.voice ? voices.indexOf(l.voice) % 2 : 0));
  }
  return names.map(n => (n ? order.indexOf(n) % 2 : 0));
}

export const LYRIC_STYLES = [['lines', say('Baris')], ['chat', 'Chat'], ['story', say('Dinamis')], ['type', say('Mesin tik')]];
export const LYRIC_LOOK = ['lyricStyle', 'lyricFont', 'lyricWeight', 'lyricGlow', 'lyricGlowForce', 'lyricPast', 'lyricTypeFont', 'lyricTyping', 'lyricTypePace', 'lyricCaret', 'lyricDuet', 'lyricMode', 'lyricSize', 'lyricAlign', 'lyricFollow', 'lyricBlur'];
/** The typefaces: [name, font, normal, bold]. */
const FACES = { modern: ['Modern', 'Plus Jakarta Sans', 500, 760], serif: [say('Elegan'), 'Playfair Display', 500, 800], minimal: [say('Minimalis'), 'Outfit', 300, 600], round: [say('Bulat'), 'Nunito', 600, 900], future: [say('Futuristik'), 'Sora', 400, 750] };
const TYPE_FACES = { courier: [say('Klasik'), 'Courier New', 400, 700], mono: ['Modern', 'Red Hat Mono', 400, 700], terminal: ['Terminal', 'Consolas', 400, 700] };
const SYSTEM = { 'Courier New': .571, Consolas: .638 }; // fonts that come with Windows, and how high their capitals are
function wear(node, [, font, normal, bold], weight) {
  const ready = SYSTEM[font] ? null : loadFont(font), cap = SYSTEM[font] ?? fontOf(font).cap;
  for (const [k, v] of [['--lyric-font', `'${font}', 'Plus Jakarta Sans', sans-serif`], ['--lyric-weight', weight === 'normal' ? normal : bold], ['--lyric-cap', (fontOf('Plus Jakarta Sans').cap / cap).toFixed(3)]]) node.style.setProperty(k, v);
  ready?.then(() => { if (node === root) { view?.fit(); reframe(); } });
  return node;
}
/** The chosen typeface for lyrics that stand somewhere else. */
export const wearLyricFont = node => wear(node, FACES[state.settings.lyricFont] ?? FACES.modern, state.settings.lyricWeight);
/** Font, weight, glow and the rest that needs no new lines. */
function dress() {
  if (!root) return;
  const s = state.settings, type = s.lyricStyle === 'type';
  wear(root, type ? TYPE_FACES[s.lyricTypeFont] ?? TYPE_FACES.courier : FACES[s.lyricFont] ?? FACES.modern, s.lyricWeight);
  root.classList.toggle('glow', !!s.lyricGlow);
  root.style.setProperty('--glow-by', s.lyricGlowForce / 100);
  root.classList.toggle('past-fade', s.lyricPast === 'fade');
  root.classList.toggle('no-caret', !s.lyricCaret);
  view?.fit();
  reframe();
}

// Where the sung line stands. Beside a cover in ambient mode its middle is level with the middle of that cover. Elsewhere it is a
// little above the middle, or, when sung lines disappear and would leave a hole there, right under the title of the song panel.
let beside = null; // part => how far a point of that cover (0 its top, .5 its middle, 1 its bottom) lies under the top of the lyrics, or null
let middle = null; // what it said last
const TOP = 14;
let resting = false; // level with a cover, the dots of a break take the place of the line before them, which has disappeared
const fades = () => state.settings.lyricPast === 'fade';
const level = () => fades() && middle !== null;
/** What the list follows: the line being sung or the dots; level with a cover the first line waits there too. */
const followed = () => (resting ? breakEl : lineEls[lyr.active]?.el ?? (level() ? lineEls[0]?.el : null));
/** Under a cover in the middle there is no room for Chat and Dynamic: there they give way to lines, and come back elsewhere. */
export const UNDER = ['lines', 'type'];
let under = false;
const styleNow = () => (under && !UNDER.includes(state.settings.lyricStyle) ? 'lines' : state.settings.lyricStyle);
const stand = line => (middle === null ? TOP : Math.max(TOP, middle - (line?.offsetHeight ?? 0) / 2)); // for lines that disappear: where the top of this one goes
const lineTop = line => line.offsetTop - (fades() ? stand(line) : root.clientHeight * 0.38);

function reframe() {
  if (!root?.clientHeight || root.classList.contains('chat')) return;
  middle = beside?.(.5) ?? null;
  root.classList.toggle('level', level());
  if (middle === null) root.style.removeProperty('--middle'); else root.style.setProperty('--middle', `${Math.round(middle)}px`);
  root.style.setProperty('--lead', `${level() ? Math.max(TOP, Math.round(middle)) : TOP}px`);
  const at = followed();
  if (at?.isConnected && !view && reSnapped && state.settings.lyricFollow !== false) root.scrollTop = lineTop(at);
}
/** Ambient mode: keep the sung line level with something beside the lyrics (see `beside`), or not any more (null).
 *  `below`: the lyrics are under the cover. */
export function alignLyrics(to, below = false) {
  beside = to;
  if (below !== under) { under = below; render(); } else reframe();
}

export function render() {
  if (!root) return;
  lineEls = [];
  const d = lyr.data;
  const tr = lyr.showTranslation ? lyr.translation : null;
  const rom = (state.settings.lyricRomaji && lyr.romanized) ? lyr.romanized : null;
  const same = (a, b) => String(a).toLowerCase().replace(/\s+/g, ' ').trim() === String(b).toLowerCase().replace(/\s+/g, ' ').trim();
  root.classList.toggle('word-mode', state.settings.lyricMode === 'word');
  root.style.setProperty('--lyric-pick', state.settings.lyricSize + 'px');
  const al = state.settings.lyricAlign || 'left';
  root.classList.toggle('al-center', al === 'center');
  root.classList.toggle('al-right', al === 'right');
  root.classList.toggle('blur-lines', !!state.settings.lyricBlur);
  dress();
  const style = styleNow(), isChat = style === 'chat', staged = (style === 'story' || style === 'type') && !lyr.loading && !!lyr.track && d.synced.length > 0;
  view = null;
  root.classList.toggle('stage', staged);
  root.classList.toggle('chat', isChat);
  root.classList.remove('browsing', 't-resting');
  chat.items = []; chat.n = -1; chat.typing = null;
  if (!lyr.track) { put(el('p.lyr-empty', { textContent: say('Pilih lagu untuk melihat lirik.') })); return; }
  if (lyr.loading) { put(el('p.lyr-empty', { textContent: say('Mencari lirik…') })); return; }
  chordEls = []; chordNow = null;
  if (staged) {
    root.scrollTop = 0; put(); hideBreak(); lyr.active = -1;
    view = stage(root, style, {
      lines: d.synced.map((l, i) => ({ ...l, end: Math.max(l.time + 0.3, l.end ?? sungEnd(d.synced, i)) })),
      under: i => { const text = d.synced[i].text; return [rom?.[i] && !same(rom[i], text) ? el('p.rom', { textContent: rom[i] }) : null, tr?.[i] ? el('p.tr', { textContent: tr[i] }) : null].filter(Boolean); },
      go: i => seek(d.synced[i].time + (state.engineOk ? state.settings.lyricLatency : 0) - offsetFor(lyr.track.id)),
      // Dynamic is exactly as tall as the cover beside it; without one it fills the lyrics, all but a little.
      span: () => { const H = root.clientHeight; if (!beside) return [H * .04, H * .96]; const from = beside(0), to = beside(1); return [from < TOP ? TOP : Math.ceil(from), to > H - TOP ? H - TOP : Math.floor(to)]; },
      look: () => { const s = state.settings; return { perWord: s.lyricMode === 'word', past: s.lyricPast, oneRow: under, scale: root.closest('#ambient') ? s.ambientTextSize / 100 : 1, typing: s.lyricTyping, pace: s.lyricTypePace, dots: s.lyricDots !== false }; },
    });
    reframe();
    return;
  }
  if (d.synced.length) {
    const marks = chordMarks(d.synced);
    // A row of chords with no words: the intro, and instrumental breaks between lines.
    const chordRow = ms => (ms.length ? el('div.line.chord-only', {}, el('p.txt', {}, el('span.w', {}, el('span.chs', {}, ...ms.map(chordTag)), '♪'))) : null);
    const intro = chordRow(marks.intro);
    if (isChat) { put(el('div.chat-top'), ...chatLines(d.synced, tr, rom, same), sourceNote()); lyr.active = -1; breakAt = -2; return; }
    const lines = d.synced.flatMap((l, i) => {
      const words = l.words.length ? l.words : [{ time: l.time, text: l.text || '♪' }];
      const wEls = words.map((w, wi) => {
        const here = marks.lines[i].filter(m => m.wordIndex === wi);
        return el('span.w', {}, here.length ? el('span.chs', {}, ...here.map(chordTag)) : null, w.text + ' ');
      });
      const filler = !l.text || /^[\s.．。…·♪♫〜~・ー\-—_]+$/u.test(l.text); // "..."/"♪"/empty instrumental markers
      const line = el('div.line' + (marks.lines[i].length ? '.has-chord' : '') + (l.text ? '' : '.gap') + (filler ? '.filler' : ''), {
        on: { click: () => seek(l.time + (state.engineOk ? state.settings.lyricLatency : 0) - offsetFor(lyr.track.id)) },
      }, el('p.txt', {}, ...wEls),
        rom?.[i] && l.text && !same(rom[i], l.text) ? el('p.rom', { textContent: rom[i] }) : null,
        tr?.[i] && l.text ? el('p.tr', { textContent: tr[i] }) : null);
      lineEls.push({ el: line, words: wEls, data: l });
      return [line, chordRow(marks.after[i])];
    });
    put(el('div.lyr-pad'), intro, ...lines, el('div.lyr-pad'), sourceNote());
  } else if (d.plain) {
    const lines = d.plain.split('\n');
    put(el('div.plain', {}, ...lines.map((t, i) => el('div', {}, el('p', { textContent: t || ' ' }),
      rom?.[i] && t && !same(rom[i], t) ? el('p.rom', { textContent: rom[i] }) : null,
      tr?.[i] && t ? el('p.tr', { textContent: tr[i] }) : null))),
      el('p.lyr-note', { textContent: say('Lirik ini belum tersinkron dengan lagu.') }), sourceNote());
  } else {
    put(el('div.lyr-none', {},
      el('p', { textContent: say('Belum ada lirik untuk lagu ini.') }),
      el('button.pill', { on: { click: pickSource } }, icon('search', { size: 16 }), say('Cari sumber lain'))));
  }
  lyr.active = -1;
  breakAt = -2; // put() detached any break dots
  resting = false;
  reframe();
}

function sourceNote() {
  return lyr.data.source ? el('p.lyr-note', {}, say`Sumber: ${lyr.data.source.replace(' (luas)', say(' (luas)'))}`, el('button.link', { textContent: say('Ganti'), on: { click: pickSource } })) : null;
}

const rerenderSoon = debounce(() => { const keep = root?.scrollTop; render(); if (root) root.scrollTop = keep; }, 1200);
on('chords', id => { if (id === lyr.track?.id) rerenderSoon(); });
on('chordView', () => render());
on('settings', k => {
  if (k === 'lyricAlign' || k === 'lyricBlur' || k === 'lyricStyle' || k === 'lyricDuet') render();
  else if (/^lyric(Font|Weight|Glow|GlowForce|Past|TypeFont|Caret)$/.test(k)) dress();
});

// ---- Sync (called every animation frame) ---------------------------------------
/** How much of a word is sung (0-1). Runs at every frame for a whole line, so only a word that moved on is written. */
const sung = new WeakMap(), widths = new WeakMap();
/** In how many steps a word fills up: half a point of the screen each. A long note moves slower than the screen draws, and a smaller step shows nothing new. */
function stepsOf(word) {
  if (!widths.has(word)) { const w = word.offsetWidth; if (!w) return 1000; widths.set(word, Math.max(20, Math.ceil(w * devicePixelRatio * 2))); }
  return widths.get(word);
}
const fill = (word, p) => { if (lyr.seen) sweep(word, p); };
export function sweep(word, p) {
  const all = p > 0 && p < 1 ? stepsOf(word) : 1, v = (Math.round(Math.min(1, Math.max(0, p)) * all) / all).toFixed(4);
  if (sung.get(word) !== v) { sung.set(word, v); word.style.setProperty('--p', v); lyr.sweptAt = performance.now(); }
}
const setBrowsing = on => { if (root.classList.contains('browsing') !== on) root.classList.toggle('browsing', on); };

export function syncLyrics() {
  const L = lyr.data.synced;
  if (!L.length || !(view || lineEls.length)) { lyr.currentText = ''; return; }
  const t = heardTime();
  // Chords ride their own clock (heard time + this song's chord nudge), not the lyric offset.
  if (chordEls.length) {
    const ct = chordClock();
    let k = -1;
    while (k + 1 < chordEls.length && chordEls[k + 1].t <= ct) k++;
    const now = chordEls[k]?.el ?? null;
    if (now !== chordNow) { chordNow?.classList.remove('now'); now?.classList.add('now'); chordNow = now; }
  }
  let i = -1;
  while (i + 1 < L.length && L[i + 1].time <= t) i++;
  if (view) { lyr.active = i; lyr.currentText = L[i]?.text ?? ''; view.sync(t); return; }
  if (root.classList.contains('chat')) { lyr.active = i; lyr.currentText = L[i]?.text ?? ''; syncChat(t); return; }
  const waited = resting ? lineEls[i]?.el : null, was = waited?.offsetTop;
  if (state.settings.lyricDots !== false) updateBreak(i, t); else hideBreak(); // before the scrolling: the dots take room
  const rest = level() && breakAt === i + 1;
  if (waited && !rest) root.scrollTop += waited.offsetTop - was; // the dots have gone: the next line glides into their place, it doesn't jump
  if (i !== lyr.active || rest !== resting) {
    resting = rest;
    lineEls.forEach((le, k) => {
      const past = k < i || (rest && k === i);
      le.el.classList.toggle('active', k === i && !rest);
      le.el.classList.toggle('past', past);
      if (past) le.el.style.setProperty('--d', Math.min(6, Math.max(1, i - k)));
    });
    lyr.active = i;
    lyr.currentText = L[i]?.text ?? '';
    const at = followed();
    if (state.settings.lyricFollow !== false && performance.now() - userScrollAt > 3000) {
      root.scrollTo({ top: at ? lineTop(at) : 0, behavior: 'smooth' });
      reSnapped = true;
    }
  }
  if (reSnapped) setBrowsing(false);
  // Re-follow once the user has stopped scrolling for a moment, even without a line change.
  if (!reSnapped && state.settings.lyricFollow !== false && lyr.active >= 0 && performance.now() - userScrollAt > 3000) {
    const at = followed();
    if (at) root.scrollTo({ top: lineTop(at), behavior: 'smooth' });
    reSnapped = true;
  }
  if (state.settings.lyricMode === 'word' && i >= 0) {
    const le = lineEls[i];
    const ws = le.data.words;
    for (let k = 0; k < le.words.length; k++) {
      const w = ws[k];
      const end = ws[k + 1]?.time ?? le.data.end ?? w.time + 0.6;
      fill(le.words[k], w ? (t - w.time) / Math.max(0.12, end - w.time) : 1);
    }
  }
}

// ---- Chat style: every line is a message that arrives when it is sung -------
const LEAD = 0.134;                                   // a message lands just before its first word
const GLIDE = { duration: 300, easing: 'cubic-bezier(.2,0,0,1)' };
const BRACKETS = /^\s*[(\[（]([^()[\]（）]*)[)\]）]\s*$/; // a whole line in brackets is a backing vocal

function chatLines(lines, tr, rom, same) {
  const duet = state.settings.lyricDuet, sides = duet ? duetSides(lines) : null, mainRight = state.settings.lyricAlign === 'right';
  let lead = 0; // the side of the last line that was not a backing vocal
  chat.items = [];
  lineEls = lines.map((l, i) => {
    const back = BRACKETS.test(l.text), words = l.words.length ? l.words : [{ time: l.time, text: l.text }];
    const side = !duet ? 0 : back ? 1 - lead : sides?.[i] ?? 0;
    if (!back) lead = side;
    const wEls = words.map((w, k) => el('span.w', { textContent: (back ? w.text.replace(/^\s*[(\[（]|[)\]）]\s*$/g, '') : w.text) + (k < words.length - 1 ? ' ' : '') }));
    const ticks = el('span.ticks', { attrs: { 'aria-hidden': 'true' } }, el('i'), el('i'), el('i'));
    const node = el('div.line.unsung' + (side ? '.other' : '') + ((side === 1) !== mainRight ? '.right' : ''), {
      on: { click: () => { userScrollAt = 0; reSnapped = true; seek(l.time + (state.engineOk ? state.settings.lyricLatency : 0) - offsetFor(lyr.track.id)); } },
    }, el('p.txt', {}, ...wEls),
      rom?.[i] && l.text && !same(rom[i], l.text) ? el('p.rom', { textContent: rom[i] }) : null,
      tr?.[i] && l.text ? el('p.tr', { textContent: tr[i] }) : null, ticks);
    const it = { el: node, words: wEls, data: l, ticks, lit: -1, mood: '', start: l.time, end: Math.max(l.time + 0.3, l.end ?? sungEnd(lines, i)) };
    // "..." and "♪" lines only mark a pause: the typing dots show that already.
    if (l.text && !/^[\s.．。…·♪♫〜~・ー\-—_]+$/u.test(l.text)) chat.items.push(it);
    return it;
  });
  return chat.items.map(it => it.el);
}

/** Change the thread, then let every message glide from where it was. */
function glide(change) {
  const seen = !moves() ? [] : [...root.children].filter(n => n.offsetHeight && n.offsetTop + n.offsetHeight > root.scrollTop - 200);
  const from = seen.map(n => n.getBoundingClientRect().top);
  change();
  root.scrollTop = root.scrollHeight;
  seen.forEach((n, i) => {
    chat.moves.get(n)?.cancel(); chat.moves.delete(n);
    const by = n.isConnected ? from[i] - n.getBoundingClientRect().top : 0;
    if (Math.abs(by) > 0.5 && Math.abs(by) < root.clientHeight) chat.moves.set(n, n.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], GLIDE));
  });
}

function syncChat(t) {
  const { items } = chat;
  const follow = state.settings.lyricFollow !== false, browsing = !reSnapped && (!follow || performance.now() - userScrollAt < 3000);
  let n = 0;
  while (n < items.length && items[n].start - LEAD <= t) n++;
  const back = root.classList.contains('browsing') && !browsing; // done looking around: return to the newest message
  setBrowsing(browsing);
  if (!browsing) reSnapped = true;

  // The next singer "types" for a moment, or through a whole instrumental break.
  const next = items[n], lands = next ? next.start - LEAD : 0, since = n ? items[n - 1].end : 0, gap = lands - since, last = Math.min(gap, 1.2);
  const wait = gap >= 5 && state.settings.lyricDots !== false ? gap - 0.4 : last;
  const typing = next && gap >= 0.8 && t >= lands - wait && !browsing ? n : null;

  if (n !== chat.n || typing !== chat.typing || back) {
    const arrives = n === chat.n + 1 && chat.n >= 0 && !browsing && !back, old = breakEl?.isConnected && chat.typing === n - 1 ? { w: breakEl.offsetWidth, h: breakEl.offsetHeight } : null;
    const apply = () => {
      // The newest bubble alone has a tail: the one being typed, or else the last message.
      items.forEach((it, k) => { it.el.classList.toggle('unsung', k >= n); it.el.classList.toggle('tail', k === n - 1 && typing == null); });
      if (typing == null) breakEl?.remove();
      else {
        breakEl = el('div.lyric-break.tail' + (next.el.classList.contains('right') ? '.right' : '') + (next.el.classList.contains('other') ? '.other' : ''), { attrs: { 'aria-hidden': 'true' } }, el('i'), el('i'), el('i'));
        root.querySelectorAll('.lyric-break').forEach(b => b.remove());
        next.el.before(breakEl);
      }
      root.classList.toggle('ended', n === items.length);
    };
    if (browsing) apply();
    else if (chat.n < 0 || Math.abs(n - chat.n) > 1) { apply(); root.scrollTop = root.scrollHeight; }
    else glide(apply);
    if (arrives && moves()) {
      const m = items[n - 1].el, side = m.classList.contains('right') ? 'left' : 'right', from = old ? { top: `${Math.max(0, m.offsetHeight - old.h)}px`, [side]: `${Math.max(0, m.offsetWidth - old.w)}px` } : { opacity: 0, transform: 'scale(.92)' };
      for (const pseudoElement of ['::before', '::after']) m.animate([from, old ? { top: 0, [side]: 0 } : { opacity: 1, transform: 'none' }], { ...GLIDE, pseudoElement }); // the typing bubble grows into the message
      for (const c of m.children) c.animate([{ opacity: 0 }, { opacity: 0, offset: old ? 0.25 : 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
    }
    chat.n = n; chat.typing = typing;
  }
  if (typing != null) {
    light(breakEl, t, lands - wait, lands);
  }

  const perWord = state.settings.lyricMode === 'word';
  for (const it of items) {
    const mood = t < it.start ? 'soon' : t < it.end ? 'active' : 'past';
    if (mood !== it.mood) { it.mood = mood; for (const m of ['soon', 'active', 'past']) it.el.classList.toggle(m, m === mood); }
    const lit = mood === 'soon' ? 0 : mood === 'past' ? 3 : Math.min(3, Math.max(1, Math.ceil((t - it.start) / (it.end - it.start) * 3)));
    if (lit !== it.lit) { it.lit = lit; [...it.ticks.children].forEach((b, k) => b.classList.toggle('on', k < lit)); }
    if (mood === 'active' && perWord) it.words.forEach((w, k) => {
      const at = it.data.words[k]?.time ?? it.start, end = it.data.words[k + 1]?.time ?? it.end;
      fill(w, (t - at) / Math.max(0.12, it.data.words[k + 1] ? end - at : Math.min(end - at, 0.6)));
    });
  }
}

// Instrumental-break dots: shown in the flow before the upcoming line during a long gap.
function hideBreak() { if (breakAt !== -2) { breakEl?.remove(); breakAt = -2; } }
function updateBreak(i, t) {
  const L = lyr.data.synced;
  const next = L[i + 1];
  if (!next) return hideBreak();
  const gapStart = i >= 0 ? sungEnd(L, i) : 0;
  if (next.time - gapStart < 5 || t < gapStart + 0.4 || t >= next.time) return hideBreak();
  if (!breakEl) breakEl = dots();
  light(breakEl, t, gapStart, next.time);
  if (breakAt !== i + 1) { lineEls[i + 1]?.el.before(breakEl); breakAt = i + 1; }
}

// ---- Lyric tools: "Lirik" sheet + tabbed "Atur lirik" --------------
const fmtOff = v => (v > 0 ? '+' : '') + v.toFixed(1).replace('.', point) + say(' dtk');

/** The styles in small: lines, bubbles, big words, a typewriter. */
const [ON, OFF] = ['fill="currentColor"', 'fill="currentColor" opacity=".34"'];
const bar = (x, y, w, how, h = 4) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" ${how}/>`;
const STYLE_PICS = {
  lines: bar(9, 7, 30, OFF) + bar(9, 17, 42, ON, 6) + bar(9, 29, 34, OFF),
  chat: `<path d="M12 5h22a6 6 0 0 1 0 12H12a6 6 0 0 1 0-12z" ${OFF}/><path d="M27 22h22a6 6 0 0 1 6 6c0 3 .4 5.2 2.2 7-2.6.3-4.6-.3-6-1.4A6 6 0 0 1 49 34H27a6 6 0 0 1 0-12z" ${ON}/>`,
  story: bar(8, 5, 18, OFF, 7) + bar(30, 5, 22, ON, 7) + bar(8, 16, 44, ON, 10) + bar(8, 30, 26, OFF, 6),
  type: `${[9, 16, 23, 30].map(x => bar(x, 9, 5, OFF)).join('')}${[9, 16, 23, 30, 37].map(x => bar(x, 24, 5, ON)).join('')}<rect x="46" y="19" width="2.5" height="13" ${ON}/>`,
};

/** The menu of the lyrics: what one wants to change while reading along. Everything else is one press further, in "Atur lirik". */
export function lyricOptions(e) {
  popover(e.currentTarget, say('Lirik'), close => {
    const s = state.settings, more = tab => { close(); lyricSetup(tab); };
    const styles = el('div.lm-styles', { attrs: { role: 'radiogroup', 'aria-label': say('Gaya lirik') } });
    const size = slider(say('Ukuran teks'), { min: 18, max: 40, value: s.lyricSize, format: v => `${v}px`, onInput: v => setSetting('lyricSize', v) });
    const drawStyles = () => {
      for (const b of styles.children) { const on = b.dataset.style === s.lyricStyle; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
      size.hidden = s.lyricStyle === 'story'; // fills its place by itself
    };
    styles.append(...LYRIC_STYLES.map(([v, label]) => el('button', { dataset: { style: v }, attrs: { role: 'radio' }, on: { click: () => { setSetting('lyricStyle', v); drawStyles(); } } },
      el('i', { innerHTML: `<svg viewBox="0 0 60 40" aria-hidden="true">${STYLE_PICS[v]}</svg>` }), label)));

    /** A tile that switches something and stays open. */
    const flip = (ic, label, isOn, words, run) => {
      const status = el('small'), b = el('button.cp-tile', { on: { click: async () => { const p = run(!isOn()); draw(); await p; draw(); } } }, icon(ic), el('span', { textContent: label }), status);
      const draw = () => { b.classList.toggle('on', isOn()); b.setAttribute('aria-pressed', String(isOn())); status.textContent = isOn() ? words() : say('Mati'); };
      draw();
      return b;
    };
    const out = el('output'), step = (ic, label, by) => el('button.ibtn.lm-step', { title: label, attrs: { 'aria-label': label }, on: { click: () => shift(offsetFor(lyr.track.id) + by) } }, icon(ic, { size: 16 }));
    const showTime = () => { const v = offsetFor(lyr.track?.id); out.textContent = fmtOff(v); out.classList.toggle('set', !!v); };
    const shift = v => { state.lyricOffset[lyr.track.id] = Math.round(v * 100) / 100; save('lyricOffset'); showTime(); };
    const time = el('div.lm-time', {}, el('span', { textContent: say('Waktu lirik') }), step('minus', say('Lirik lebih lambat 0,5 detik'), -.5), out, step('plus', say('Lirik lebih cepat 0,5 detik'), .5));
    const from = el('button.lm-from', { title: say('Ganti versi lirik'), on: { click: () => more('versi') } });
    const none = el('p.lm-none', { textContent: say('Lagu ini belum punya lirik. Cari dengan kata lain, atau tulis sendiri.') });
    const drawSong = () => { // the song can change while the menu is open
      const d = lyr.data, some = d.synced.length || d.plain;
      from.replaceChildren(some ? d.source || say('Versi') : say('Cari lirik'), icon('chevron-right', { size: 14 }));
      from.hidden = !lyr.track;
      time.hidden = !d.synced.length;
      none.hidden = !!some || lyr.loading || !lyr.track;
      showTime();
    };
    drawStyles(); drawSong();
    whileShown(time, ['lyrics'], drawSong);
    return [
      el('header.lm-head', {}, el('h2', { textContent: say('Lirik') }), from),
      none, styles, size,
      el('div.cp-tiles.lm-tiles', {},
        flip('text', say('Huruf Latin'), () => !!s.lyricRomaji, () => say('Nyala'), setRomaji),
        flip('translate', say('Terjemahan'), () => lyr.showTranslation, () => LANGS.find(l => l[0] === s.translateTo)?.[1] ?? say('Nyala'), setTranslation)),
      time,
      el('button.cp-link', { on: { click: () => more('tampilan') } }, el('span', { textContent: say('Semua pengaturan lirik') }), icon('chevron-right', { size: 16 })),
    ];
  }, { beside: document.querySelector('#np') });
}

const LANGS = [['id', say('Indonesia')], ['en', say('Inggris')], ['jv', say('Jawa')], ['su', say('Sunda')], ['ms', say('Melayu')], ['ja', say('Jepang')], ['ko', say('Korea')], ['zh', say('Mandarin')], ['ar', say('Arab')], ['es', say('Spanyol')]];

/** The tabbed "Atur lirik" sheet: Bahasa · Waktu · Versi · Tampilan. */
export function lyricSetup(start = 'versi') {
  const tabs = [['bahasa', say('Bahasa')], ['waktu', say('Waktu')], ['versi', say('Versi')], ['tampilan', say('Tampilan')]];
  const content = el('div.ls-content');
  const swap = k => {
    content.replaceChildren(tabContent(k));
    content.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.22,1,.36,1)' });
  };
  const bar = segmented(tabs, start, swap);
  swap(start);
  return sheet(say('Atur lirik'), el('div.lyric-setup', {}, bar, content), { cls: 'sheet-lyric-setup' });
}

function tabContent(k) {
  return k === 'bahasa' ? bahasaTab() : k === 'waktu' ? waktuTab() : k === 'tampilan' ? tampilanTab() : versiTab();
}

function bahasaTab() {
  return el('div.stack', {},
    toggle(say('Huruf Latin'), !!state.settings.lyricRomaji, v => setRomaji(v), say('Ubah aksara non-Latin (Jepang, Korea, Mandarin, dll.) jadi huruf Latin supaya bisa dibaca.')),
    toggle(say('Terjemahkan lirik'), lyr.showTranslation, v => setTranslation(v), say('Tampilkan terjemahan di bawah tiap baris.')),
    el('label.ls-row', {}, el('span', { textContent: say('Terjemahkan ke') }),
      el('select.input', { on: { change: e => { setSetting('translateTo', e.target.value); lyr.translation = null; if (lyr.showTranslation) setTranslation(true); } } },
        ...LANGS.map(([v, l]) => el('option', { value: v, textContent: l, selected: state.settings.translateTo === v })))));
}

function waktuTab() {
  const t = lyr.track;
  const out = el('output', { textContent: fmtOff(offsetFor(t?.id)) });
  const set = v => { if (!t) return; state.lyricOffset[t.id] = Math.round(v * 100) / 100; save('lyricOffset'); out.textContent = fmtOff(offsetFor(t.id)); };
  const synced = lyr.data.synced;
  const curLine = synced[Math.max(0, lyr.active)]?.text || synced[0]?.text || '';
  const onCustom = !!t && state.lyricChoice[t.id] === 'custom';
  // Leave your own/edited timing and go back to the source lyrics' built-in timing.
  const revertToSource = async () => {
    if (!t) return;
    delete state.lyricChoice[t.id]; save('lyricChoice');
    set(0);
    await loadLyrics(t);
    toast(say('Kembali ke lirik sumber.'));
  };
  return el('div.stack', {},
    el('p.muted', { textContent: say('Kalau lirik terasa lebih cepat atau lebih lambat dari suara, geser di sini. Disimpan untuk lagu ini.') }),
    el('div.row-center', {},
      el('button.pill', { textContent: say('−0,5 dtk'), on: { click: () => set(offsetFor(t?.id) - 0.5) } }),
      out,
      el('button.pill', { textContent: say('+0,5 dtk'), on: { click: () => set(offsetFor(t?.id) + 0.5) } })),
    synced.length && curLine ? el('div.ls-tap', {},
      el('small.muted', { textContent: say('Ketuk saat baris ini mulai terdengar') }),
      el('div.ls-tap-row', {}, el('b', { textContent: curLine }),
        el('button.pill', { textContent: say('Pas di sini'), on: { click: () => {
          const line = synced[Math.max(0, lyr.active)];
          if (line) { set(line.time - player.time() + (state.engineOk ? state.settings.lyricLatency : 0)); toast(say('Waktu lirik disesuaikan.')); }
        } } })) ) : null,
    el('button.pill.full', { on: { click: syncEditor } }, icon('clock', { size: 16 }), synced.length ? say('Perbaiki waktu per baris') : say('Sinkronkan lirik')),
    onCustom
      ? el('div.ls-reset', {},
          el('button.link', { textContent: say('Pakai waktu kamu lagi'), on: { click: () => { set(0); toast(say('Offset dinolkan.')); } } }),
          el('button.link', { textContent: say('Pakai waktu sumbernya lagi'), on: { click: revertToSource } }))
      : el('button.link', { textContent: say('Pakai waktu sumbernya lagi'), on: { click: () => { set(0); toast(say('Offset dinolkan.')); } } }));
}

function tampilanTab() {
  const box = el('div.stack'), draw = () => box.replaceChildren(...lyricLook(), el('button.link.reset-look', { textContent: say('Kembalikan tampilan lirik ke awal'), on: { click: () => undoable(LYRIC_LOOK, draw) } }));
  draw();
  return box;
}

/** Everything that decides how the words look: in the lyric sheet and in ambient mode, which has a text size of its own. `below`: for
 *  lyrics under the cover. */
export function lyricLook({ ambient = false, below = false } = {}) {
  const s = state.settings, box = el('div.stack'), style = () => (below && !UNDER.includes(s.lyricStyle) ? 'lines' : s.lyricStyle);
  const pick = (label, key, list) => el('div.look-opt', {}, el('span', { textContent: label }), segmented(list, s[key], v => { setSetting(key, v); draw(); }));
  const samples = [];
  const faces = (label, key, list) => {
    const mark = () => all.forEach(([k, b]) => { b.classList.toggle('on', k === s[key]); b.setAttribute('aria-checked', String(k === s[key])); });
    const all = Object.entries(list).map(([k, face]) => {
      const sample = el('b', { textContent: 'Aa' });
      samples.push([sample, face]);
      return [k, el('button', { attrs: { role: 'radio', 'aria-label': face[0] }, on: { click: () => { setSetting(key, k); mark(); } } }, sample, el('span', { textContent: face[0] }))];
    });
    mark();
    return el('div.look-opt', {}, el('span', { textContent: label }), el('div.look-faces', { attrs: { role: 'radiogroup', 'aria-label': label } }, ...all.map(([, b]) => b)));
  };
  const flip = (label, key, hint) => toggle(label, s[key] !== false && !!s[key], v => setSetting(key, v), hint);
  // Every row is made once and then only shown or hidden: made anew, the glass that is gliding in it would be lost.
  const is = (...styles) => styles.includes(style()), lines = () => !is('chat', 'type', 'story');
  // Dynamic fills its area at 100% already, so there the scale ends at 100.
  const size = el('div'), sized = () => {
    const most = is('story') ? 100 : 160;
    if (size.most !== most) size.replaceChildren(slider(say('Ukuran font'), { min: 60, max: size.most = most, step: 5, value: Math.min(most, s.ambientTextSize), format: v => `${v}%`, onInput: v => setSetting('ambientTextSize', v) }));
  };
  const rows = [
    [el('div.look-opt', {}, el('span', { textContent: say('Gaya lirik') }), segmented(below ? LYRIC_STYLES.filter(([key]) => UNDER.includes(key)) : LYRIC_STYLES, style(), v => { setSetting('lyricStyle', v); draw(); }))],
    [size, () => ambient],
    [faces(say('Gaya font'), 'lyricTypeFont', TYPE_FACES), () => is('type')],
    [faces(say('Gaya font'), 'lyricFont', FACES), () => !is('type')],
    [pick(say('Ketebalan'), 'lyricWeight', [['normal', 'Normal'], ['bold', say('Tebal')]])],
    [toggle(say('Cahaya lirik'), s.lyricGlow, v => { setSetting('lyricGlow', v); draw(); }, say('Yang sedang dinyanyikan bercahaya.'))],
    [slider(say('Kekuatan cahaya'), { min: 0, max: 100, step: 5, value: s.lyricGlowForce, format: v => `${v}%`, onInput: v => setSetting('lyricGlowForce', v) }), () => s.lyricGlow],
    [pick(say('Lirik yang sudah lewat'), 'lyricPast', [['trail', say('Meninggalkan jejak')], ['fade', say('Menghilang')]]), () => lines() || is('type') && !below],
    [toggle(say('Ketik huruf demi huruf'), s.lyricTyping, v => { setSetting('lyricTyping', v); draw(); }, say('Mengikuti suara penyanyi. Mati: baris langsung muncul utuh.')), () => is('type')],
    [pick(say('Kecepatan ketik'), 'lyricTypePace', [['slow', say('Pelan')], ['normal', say('Sedang')], ['fast', say('Cepat##ketik')]]), () => is('type') && s.lyricTyping],
    [flip(say('Kursor berkedip'), 'lyricCaret'), () => is('type')],
    [flip(say('Duet di dua sisi'), 'lyricDuet', say('Penyanyi kedua dan suara latar (dalam kurung) muncul di sisi seberang.')), () => is('chat')],
    [pick(say('Cara baca'), 'lyricMode', [['word', say('Per kata')], ['line', say('Per baris')]]), () => !is('type')],
    [slider(say('Ukuran teks'), { min: 18, max: 40, value: s.lyricSize, format: v => `${v}px`, onInput: v => setSetting('lyricSize', v) }), () => !ambient && !is('story')],
    [pick(say('Susunan baris'), 'lyricAlign', [['left', say('Kiri')], ['center', say('Tengah')], ['right', say('Kanan')]]), () => !is('story') && !below],
    [flip(say('Ikuti baris yang dinyanyikan'), 'lyricFollow', say('Mati: lirik diam di tempat kamu menggulirnya.')), () => lines() || is('chat')],
    [flip(say('Blur baris lirik'), 'lyricBlur', say('Baris yang tidak sedang dinyanyikan sedikit diburamkan.')), lines],
  ];
  const draw = () => {
    if (ambient) sized();
    for (const [row, when] of rows) row.hidden = when ? !when() : false;
    for (const [sample, face] of samples) wear(sample, face, s.lyricWeight);
  };
  box.append(...rows.map(([row]) => row));
  draw();
  return [box];
}

/** "Back to the start" for some settings: shows them changed at once and offers undo. */
export function undoable(keys, redraw) {
  const undo = resetSettings(keys);
  redraw();
  toast(say('Tampilan dikembalikan ke awal.'), { ms: 6000, action: { label: say('Urungkan'), run: () => { undo(); redraw(); } } });
}

const LYRIC_SOURCES = ['LRCLIB', 'BetterLyrics', 'Zarz-LRC', 'LyricsPlus', 'BiniLyrics', 'lrc.red', 'KuGou', 'Unison', 'Paxsenix', 'YouTube Music'];
function versiTab() {
  const t = lyr.track;
  const box = el('div.versi', {});
  const muted = () => state.settings.lyricMutedSources || [];
  const pick = async c => { state.lyricChoice[t.id] = c.key; save('lyricChoice'); await loadLyrics(t); toast(say('Lirik diganti.')); load(); };
  const card = (c, current) => el('button.versi-card' + (c.key === current ? '.on' : ''), { on: { click: () => pick(c) } },
    el('div.versi-main', {},
      el('strong', { textContent: c.label || c.source }),
      el('small', { textContent: `${c.source.replace(' (luas)', say(' (luas)'))} · ${!c.synced ? say('tanpa sinkron') : c.word ? say('tersinkron per kata') : say('tersinkron')}${c.synced && c.durationDiff < 60 ? say` · selisih ${Math.round(c.durationDiff)} dtk` : ''}` }),
      c.preview ? el('small.versi-prev', { textContent: c.preview.replace(/\[[^\]]*\](?:v\d+:)?|<[^>]*>/g, '').replace(/\s+/g, ' ').slice(0, 90) }) : null),
    c.key === current ? el('span.versi-pick', {}, icon('check', { size: 15 }), say('Dipilih')) : null);

  // Sources that can be muted so they are not contacted ("…tidak dihubungi lagi").
  const toggleMute = name => {
    const cur = muted();
    const on = cur.includes(name);
    setSetting('lyricMutedSources', on ? cur.filter(s => s !== name) : [...cur, name]);
    toast(on ? say`${name} dihubungi lagi` : say`${name} tidak dihubungi lagi. Ketuk sekali lagi untuk menyalakan.`);
    load();
  };
  const sourcesBox = () => el('div.versi-group', {},
    el('p.versi-head', { textContent: say('Sumber lirik') }),
    ...LYRIC_SOURCES.map(name => {
      const off = muted().includes(name);
      return el('button.src-row' + (off ? '.off' : ''), { on: { click: () => toggleMute(name) } },
        el('span', { textContent: name }),
        el('small', { textContent: off ? say('Dimatikan — ketuk untuk nyalakan') : say('Aktif') }));
    }));

  // Manual free-text search ("Cari dengan kata lain").
  const findBox = () => {
    const results = el('div.versi-list', {});
    const input = el('input.find-field', { attrs: { type: 'text', placeholder: say('Penyanyi - judul') } });
    const run = async () => {
      const q = input.value.trim();
      if (!q) return;
      results.replaceChildren(el('p.muted', { textContent: say`Mencari “${q}”` }));
      let r = [];
      try { r = await api.lyrics.search(q); } catch { /* shown below */ }
      results.replaceChildren(r.length ? el('div.versi-list', {}, ...r.map(c => card(c, lyr.data.key)))
        : el('p.muted', { textContent: say('Lirik tidak ditemukan. Coba kata lain.') }));
    };
    input.addEventListener('keydown', e => { if (e.key === 'Enter') run(); });
    return el('div.versi-group', {},
      el('p.versi-head', { textContent: say('Tidak ada yang cocok?') }),
      el('div.find-row', {}, input, el('button.pill', { on: { click: run } }, icon('search', { size: 15 }), say('Cari'))),
      el('small.muted', { textContent: say('Tulis penyanyi - judul, atau judulnya saja.') }),
      results);
  };

  const load = async () => {
    box.replaceChildren(el('p.muted', { textContent: say('Mencari versi lirik…') }));
    if (!t) { box.replaceChildren(el('p.muted', { textContent: say('Putar lagu dulu untuk memilih versi lirik.') })); return; }
    let cands = [];
    try { cands = await api.lyrics.candidates(t, muted()); } catch { /* shown below */ }
    const current = lyr.data.key;
    const customRaw = state.lyricCustom?.[t.id];
    const customCard = customRaw ? el('button.versi-card' + (current === 'custom' ? '.on' : ''), { on: { click: () => pick({ key: 'custom' }) } },
      el('div.versi-main', {},
        el('strong', { textContent: say('Tulisan kamu') }),
        el('small', { textContent: say`${/\[\d+:\d+/.test(customRaw) ? say('tersinkron') : say('tanpa sinkron')} · lirikmu sendiri` })),
      el('span.versi-edit', { attrs: { 'aria-label': say('Ubah lirik') }, on: { click: e => { e.stopPropagation(); lyricWriter(); } } }, icon('edit', { size: 15 }))) : null;
    const writeBtn = el('button.versi-card.versi-write', { on: { click: () => lyricWriter() } },
      el('div.versi-main', {}, el('strong', { textContent: say('Tulis lirik') }), el('small', { textContent: say('Tulis atau tempel lirikmu sendiri') })),
      icon('edit', { size: 16 }));
    box.replaceChildren(...[
      el('div.versi-list', {}, customCard, ...cands.map(c => card(c, current)), writeBtn),
      cands.length ? null : el('p.muted', { textContent: say('Tidak ada versi lirik online — kamu bisa tulis sendiri.') }),
      sourcesBox(),
      findBox(),
    ].filter(Boolean));
  };
  load();
  return box;
}

// "Tulis lirik" / "Lirik lagu ini" — write or paste your own lyrics.
function lyricWriter() {
  const t = lyr.track;
  if (!t) { toast(say('Putar lagu dulu.')); return; }
  const existing = state.lyricCustom?.[t.id] || '';
  const seed = existing || (lyr.data.synced?.length
    ? lyr.data.synced.map(l => l.text).filter(Boolean).join('\n')
    : lyr.data.plain || '');
  const area = el('textarea.lyric-writer', { attrs: { placeholder: say('Tempel atau tulis lirik di sini…'), spellcheck: 'false' } });
  area.value = seed;
  const removeCustom = async () => {
    const m = { ...(state.lyricCustom || {}) }; delete m[t.id]; state.lyricCustom = m; save('lyricCustom');
    if (state.lyricChoice[t.id] === 'custom') { delete state.lyricChoice[t.id]; save('lyricChoice'); }
    s.close(); await loadLyrics(t); toast(say('Tulisanmu dihapus.'));
  };
  const saveCustom = async () => {
    const raw = area.value.trim();
    if (!raw) { toast(say('Lirik masih kosong.')); return; }
    state.lyricCustom = { ...(state.lyricCustom || {}), [t.id]: raw }; save('lyricCustom');
    state.lyricChoice[t.id] = 'custom'; save('lyricChoice');
    s.close(); await loadLyrics(t); toast(say('Lirik disimpan.'));
  };
  const body = el('div.stack', {},
    area,
    el('p.muted', { textContent: say('Tip: beri [00:12.50] di depan baris untuk menyinkronkan dengan lagu.') }),
    el('div.writer-actions', {},
      el('button.link', { on: { click: () => api.openExternal(`https://www.google.com/search?q=${encodeURIComponent(say`${t.artist} ${t.title} lirik`)}`) } }, say('Cari teksnya di web')),
      el('span.spacer'),
      existing ? el('button.link.danger', { on: { click: removeCustom } }, say('Hapus')) : null,
      el('button.pill', { on: { click: saveCustom } }, icon('check', { size: 16 }), say('Simpan'))));
  const s = sheet(say('Lirik lagu ini'), body, { cls: 'writer-sheet' });
}

// Tap-to-sync / fix per-line timing ("Sinkronkan lirik" / "Perbaiki waktu").
const lrcStamp = s => { const v = Math.max(0, s || 0); const m = Math.floor(v / 60); return `[${String(m).padStart(2, '0')}:${(v - m * 60).toFixed(2).padStart(5, '0')}]`; };
function syncEditor() {
  const t = lyr.track;
  if (!t) { toast(say('Putar lagu dulu.')); return; }
  if (player.current()?.id !== t.id) { toast(say('Putar lagu ini dulu untuk menyinkronkan.')); return; }
  const wasSynced = (lyr.data.synced?.length || 0) > 0;
  const lines = wasSynced
    ? lyr.data.synced.filter(l => l.text).map(l => ({ text: l.text, time: l.time }))
    : (lyr.data.plain || '').split('\n').map(x => x.trim()).filter(Boolean).map(text => ({ text, time: null }));
  if (!lines.length) { toast(say('Lirik ini belum punya teks.')); return; }
  let idx = 0, closed = false;

  const counter = el('p.se-count', {});
  const prevEl = el('p.se-ctx', {});
  const curEl = el('p.se-cur', {});
  const nextEl = el('p.se-ctx', {});
  const tapBtn = el('button.se-tap', {});
  const playBtn = el('button.se-ctl', { attrs: { 'aria-label': say('Putar / jeda') } });
  const draw = () => {
    const done = idx >= lines.length;
    counter.textContent = done ? say('Semua baris sudah diketuk') : say`Baris ${idx + 1} dari ${lines.length}`;
    prevEl.textContent = idx > 0 ? lines[idx - 1].text : ' ';
    curEl.textContent = done ? say('✓ Selesai') : lines[idx].text;
    nextEl.textContent = idx + 1 < lines.length ? lines[idx + 1].text : ' ';
    tapBtn.textContent = done ? say('Selesai') : say('Ketuk');
    tapBtn.classList.toggle('done', done);
  };
  const drawPlay = () => playBtn.replaceChildren(icon(player.playing ? 'pause' : 'play', { size: 20 }));
  const tap = () => { if (idx < lines.length) { lines[idx].time = heardTime(); idx++; draw(); } };
  const undo = () => { if (idx > 0) { idx--; lines[idx].time = null; draw(); } };
  const restart = () => { idx = 0; for (const l of lines) l.time = null; seek(0); draw(); };
  const saveTimes = async () => {
    if (!lines.some(l => l.time != null)) { toast(say('Belum ada baris yang diketuk.')); return; }
    let last = 0;
    const lrc = lines.map(l => { const tt = l.time != null ? l.time : last; last = tt; return `${lrcStamp(tt)}${l.text}`; }).join('\n');
    state.lyricCustom = { ...(state.lyricCustom || {}), [t.id]: lrc }; save('lyricCustom');
    state.lyricChoice[t.id] = 'custom'; save('lyricChoice');
    closed = true; s.close(); await loadLyrics(t); toast(say('Waktu lirik disimpan'));
  };

  tapBtn.addEventListener('click', tap);
  playBtn.addEventListener('click', () => playToggle());
  on('playing', () => { if (!closed) drawPlay(); });

  const body = el('div.stack.sync-ed', {},
    counter,
    el('div.se-lines', {}, prevEl, curEl, nextEl),
    el('small.muted.se-hint', { textContent: say('Ketuk saat baris ini mulai terdengar') }),
    tapBtn,
    el('div.se-ctls', {},
      playBtn,
      el('button.pill.ghost', { textContent: say('Mundur 5 dtk'), on: { click: () => seek(Math.max(0, player.time() - 5)) } }),
      el('button.pill.ghost', { textContent: say('Urungkan'), on: { click: undo } }),
      el('button.pill.ghost', { textContent: say('Mulai lagi'), on: { click: restart } })),
    el('div.writer-actions', {}, el('span.spacer'), el('button.pill', { on: { click: saveTimes } }, icon('check', { size: 16 }), say('Simpan'))));

  const s = sheet(wasSynced ? say('Perbaiki waktu') : say('Sinkronkan lirik'), body, { cls: 'sync-ed-sheet', onClose: () => { closed = true; } });
  draw(); drawPlay();
  s.panel.setAttribute('tabindex', '-1');
  s.panel.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); tap(); } });
  s.panel.focus?.();
}

/** Kept for the empty state and the source note: opens the Versi tab. */
export function pickSource() { lyricSetup('versi'); }

// ---- Reff (chorus) ------------------------------------------------------------------
let reffFound = { lines: null, spans: [] };
/** The choruses in PLAYER time, as the seek bar and seeking use it. */
export function reffs() {
  const lines = lyr.data.synced;
  if (reffFound.lines !== lines) reffFound = { lines, spans: reffSpans(lines ?? []) };
  const by = (state.engineOk ? state.settings.lyricLatency : 0) - offsetFor(lyr.track?.id);
  return reffFound.spans.map(s => ({ start: Math.max(0, s.start + by), end: s.end + by }));
}
export const hasReff = () => reffs().length > 0;
/** Jump to just before the next reff; after the last one, back to the first. */
export function jumpToReff() {
  const starts = reffs().map(s => Math.max(0, s.start - 0.25));
  if (!starts.length) { toast(say('Reff lagu ini belum diketahui.')); return; }
  const now = player.time();
  seek(starts.find(s => s > now + 0.5) ?? starts[0]);
  emit('reff');
}
