// Guitar chords read from the song itself.
// Every 0.25 s the song's sound becomes a 12-note "chroma" plus a bass profile. A Viterbi pass
// over those frames picks the most likely chord sequence (major, minor, 7, maj7, m7, with the
// bass note for inversions such as G/B), favouring chords that fit the song's key.
// Songs from this PC are read whole before they play; streamed songs are read while they play
// and the result is kept, so the next listen shows chords ahead of time.
import { state, save, emit, on, setSetting } from './state.js';
import { player } from './player.js';
import { el, icon, iconBtn, sheet, segmented, toast, fill } from './ui.js';
import { captureAudio, audioContext } from './capture.js';

const NOTES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const ALIAS = { Db: 'C#', 'D#': 'Eb', Gb: 'F#', 'G#': 'Ab', 'A#': 'Bb' };
const STEP = 0.25; // seconds per analysis frame
const TYPES = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10] };
const MINORISH = new Set(['m', 'm7']);

let viewOn = false;
let analyser = null;
let liveChord = '';

export const chordsEnabled = () => viewOn;
/** Song time of the sound reaching the ears now (the audio engine adds a little delay). Chord times are song times. */
export const heardSongTime = () => player.time() - (state.engineOk ? state.settings.lyricLatency : 0);
// How far behind the player's clock the captured sound is when a live frame is read
// (capture delay plus half the analysis window). Measured, see the chord sync test.
export const LIVE_LAG = 0.3;
export const currentChord = () => liveChord;
export const chordOffsetFor = id => state.chordOffset?.[id] ?? 0;
// The chord clock: heard song time plus this song's manual nudge, so chords can be
// pulled a touch earlier or later to sit right on the beat.
export const chordClock = () => heardSongTime() + chordOffsetFor(player.current()?.id);

// ---- Chord names ------------------------------------------------------------------
const pcOf = n => NOTES.indexOf(ALIAS[n] ?? n);
const noteName = r => NOTES[((r % 12) + 12) % 12];
export function parse(c) {
  const m = /^([A-G][#b]?)(maj7|m7|m|7)?(?:\/([A-G][#b]?))?$/.exec(c ?? '');
  if (!m) return null;
  const root = pcOf(m[1]);
  return root < 0 ? null : { root, type: m[2] ?? '', bass: m[3] ? pcOf(m[3]) : -1 };
}
const nameOf = ({ root, type, bass }) => noteName(root) + type + (bass >= 0 && ((bass - root + 12) % 12) ? '/' + noteName(bass) : '');

// ---- Stored chords ----------------------------------------------------------------
// state.chords[id] = { v: 2, full, list: [{ t, c }] }  (older versions stored the list alone)
const entry = id => {
  const e = state.chords[id];
  if (!e) return null;
  return Array.isArray(e) ? { v: 1, full: false, list: e } : e;
};
let live = { id: null, frames: new Map(), list: null };

export function chordsFor(id) {
  if (!id) return [];
  if (live.id === id && live.list) return live.list;
  return entry(id)?.list ?? [];
}

function store(id, list, full) {
  if (!id || !list.length) return;
  delete state.chords[id]; // re-insert so the newest songs are kept when trimming
  state.chords[id] = { v: 2, full: !!full, list };
  const ids = Object.keys(state.chords);
  if (ids.length > 400) delete state.chords[ids[0]];
  save('chords', 3000);
}

// ---- Key -----------------------------------------------------------------------------
/** Song key from chord durations: { root, minor }. */
export function estimateKey(list) {
  const dur = new Map();
  list.forEach((c, i) => {
    const p = parse(c.c); if (!p) return;
    const k = p.root + (MINORISH.has(p.type) ? 'm' : '');
    dur.set(k, (dur.get(k) ?? 0) + Math.min(8, (list[i + 1]?.t ?? c.t + 2) - c.t));
  });
  let best = 0, bestScore = -1;
  for (let k = 0; k < 12; k++) {
    const d = (r, m) => dur.get(((r % 12) + 12) % 12 + (m ? 'm' : '')) ?? 0;
    const score = d(k) * 1.3 + d(k + 5) + d(k + 7) * 1.1 + d(k + 9, 1) * 1.2 + d(k + 2, 1) + d(k + 4, 1) * 0.9;
    if (score > bestScore) { bestScore = score; best = k; }
  }
  const tonic = (dur.get(best + '') ?? 0) * 1.05;
  const rel = dur.get(((best + 9) % 12) + 'm') ?? 0;
  return rel > tonic ? { root: (best + 9) % 12, minor: true } : { root: best, minor: false };
}
const keyName = k => noteName(k.root) + (k.minor ? 'm' : '');

// ---- Display: version, transpose, capo ---------------------------------------------
const EASY = new Set(['C', 'D', 'E', 'G', 'A', 'Am', 'Dm', 'Em']);
const simplify = p => ({ root: p.root, type: MINORISH.has(p.type) ? 'm' : '', bass: -1 });
function easyCapo(list) {
  const uniq = [...new Set(list.map(c => c.c))].map(parse).filter(Boolean).map(simplify);
  let best = 0, bestScore = -1;
  for (let capo = 0; capo <= 7; capo++) {
    const score = uniq.filter(p => EASY.has(nameOf({ ...p, root: p.root - capo }))).length - capo * 0.05;
    if (score > bestScore) { bestScore = score; best = capo; }
  }
  return best;
}

let shiftCache = { sig: '' };
/** How chords are shown for a song: semitone shift, capo, the song's key. */
export function displayShift(id = player.current()?.id) {
  const list = chordsFor(id);
  const s = state.settings;
  const sig = `${id}|${list.length}|${list.at(-1)?.t}|${s.chordMode}|${s.chordTranspose}|${s.chordCapo}`;
  if (shiftCache.sig === sig) return shiftCache;
  const key = list.length ? estimateKey(list) : null;
  let shift = s.chordTranspose, capo = s.chordMode === 'easy' ? 0 : s.chordCapo;
  if (s.chordMode === 'c' && key) shift += ((((key.minor ? 9 : 0) - key.root) % 12) + 18) % 12 - 6;
  if (s.chordMode === 'easy' && list.length) capo = easyCapo(list);
  shift -= capo;
  shiftCache = { sig, shift, capo, key };
  return shiftCache;
}

export function chordLabel(c) {
  const p = parse(c);
  if (!p) return c;
  const { shift } = displayShift();
  const shown = state.settings.chordMode === 'easy' ? simplify(p) : p;
  return nameOf({ root: shown.root + shift, type: shown.type, bass: shown.bass >= 0 ? shown.bass + shift : -1 });
}

// ---- Features: chroma + bass ------------------------------------------------------
/** 25 numbers per frame: 12 chroma, 12 bass chroma, loudness. mag(i) is a linear magnitude. */
function features(mag, bins, binHz) {
  const f = new Float32Array(25);
  let energy = 0;
  const lo = Math.max(1, Math.floor(40 / binHz)), hi = Math.min(bins, Math.ceil(2000 / binHz));
  for (let i = lo; i < hi; i++) {
    const hz = i * binHz;
    const m = Math.sqrt(mag(i)); // gentle compression: loud bass doesn't drown the rest
    const midi = 69 + 12 * Math.log2(hz / 440);
    const pc = ((Math.round(midi) % 12) + 12) % 12;
    const w = 1 - Math.min(1, Math.abs(midi - Math.round(midi)) * 2); // trust bins near a note centre
    if (hz >= 60) f[pc] += m * w;
    if (hz < 150) f[12 + pc] += m * w; // fundamentals of bass notes only: their overtones fool the bass check
    energy += m;
  }
  f[24] = energy;
  return f;
}

// ---- Decoding (Viterbi) -------------------------------------------------------------
const STATES = [];
for (const [type, iv] of Object.entries(TYPES)) {
  for (let r = 0; r < 12; r++) {
    const v = new Float32Array(12);
    iv.forEach((x, k) => { v[(r + x) % 12] = [1, 0.9, 0.8, 0.7][k]; });
    let n = 0; for (const x of v) n += x * x;
    STATES.push({ root: r, type, v, n: Math.sqrt(n), ext: iv.length > 3 });
  }
}
const NO_CHORD = STATES.length; // extra state: silence / no clear chord

function emissions(frames, key, quiet) {
  const diatonic = key ? new Set([0, 2, 4, 5, 7, 9].map((d, i) => ((key.major + d) % 12) + (i === 1 || i === 2 || i === 5 ? 'm' : ''))) : null;
  return frames.map(f => {
    const e = new Float32Array(STATES.length + 1);
    const c = f.subarray(0, 12);
    const max = Math.max(...c) || 1;
    const norm = c.map(x => Math.max(0, x / max - 0.15));
    let cn = 0; for (const x of norm) cn += x * x; cn = Math.sqrt(cn) || 1;
    for (let s = 0; s < STATES.length; s++) {
      const st = STATES[s];
      let dot = 0; for (let i = 0; i < 12; i++) dot += norm[i] * st.v[i];
      let score = dot / (cn * st.n);
      if (st.ext) score -= 0.05; // a 7th needs a clearly heard extra note
      if (diatonic?.has(st.root + (MINORISH.has(st.type) ? 'm' : ''))) score += 0.04;
      e[s] = score * 10;
    }
    e[NO_CHORD] = f[24] < quiet ? 12 : 5.2;
    return e;
  });
}

/** Most likely chord per frame: state indexes. */
function viterbi(em, gaps) {
  const S = STATES.length + 1, T = em.length;
  const SWITCH = 3.2;
  let prev = Float32Array.from(em[0] ?? []);
  const back = [];
  for (let t = 1; t < T; t++) {
    let bestPrev = 0;
    for (let s = 1; s < S; s++) if (prev[s] > prev[bestPrev]) bestPrev = s;
    const cost = gaps[t] ? 0 : SWITCH; // after a jump in time anything may follow
    const cur = new Float32Array(S);
    const bp = new Uint8Array(S);
    for (let s = 0; s < S; s++) {
      const stay = prev[s], move = prev[bestPrev] - cost;
      if (stay >= move) { cur[s] = stay + em[t][s]; bp[s] = s; } else { cur[s] = move + em[t][s]; bp[s] = bestPrev; }
    }
    back.push(bp);
    prev = cur;
  }
  let s = 0;
  for (let k = 1; k < S; k++) if (prev[k] > prev[s]) s = k;
  const path = new Array(T);
  for (let t = T - 1; t >= 0; t--) { path[t] = s; if (t > 0) s = back[t - 1][s]; }
  return path;
}

/** Frames (sorted [index, features], index = window centre in steps) -> [{ t, c }].
 *  A chord is first seen in the frame whose centre has passed the change, so the change
 *  itself is put half a step before that centre. */
const changeTime = idx => Math.max(0, Math.round((idx - 0.5) * STEP * 100) / 100);
function decode(entries) {
  if (entries.length < 4) return [];
  const frames = entries.map(e => e[1]);
  const loud = frames.map(f => f[24]).sort((a, b) => a - b);
  const quiet = loud[Math.floor(loud.length * 0.5)] * 0.12;
  const gaps = entries.map((e, i) => i > 0 && e[0] - entries[i - 1][0] > 4);
  const run = key => {
    const path = viterbi(emissions(frames, key, quiet), gaps);
    const segs = [];
    path.forEach((s, i) => {
      const last = segs.at(-1);
      if (last && last.s === s && !gaps[i]) { last.to = i; return; }
      segs.push({ s, from: i, to: i });
    });
    return segs;
  };
  // First pass finds the key; the second favours chords that belong to it.
  const first = run(null).filter(g => g.s !== NO_CHORD).map(g => ({ t: changeTime(entries[g.from][0]), c: nameOf({ ...STATES[g.s], bass: -1 }) }));
  const k = first.length ? estimateKey(first) : null;
  const segs = run(k ? { major: k.minor ? (k.root + 3) % 12 : k.root } : null);
  const out = [];
  for (const g of segs) {
    if (g.s === NO_CHORD || g.to - g.from < 1) continue; // under half a second: a passing note
    const st = STATES[g.s];
    // Inversion: the bass clearly sits on the chord's third (G/B, D/F#), or very clearly on its fifth (C/G).
    const bass = new Float32Array(12);
    for (let i = g.from; i <= g.to; i++) for (let p = 0; p < 12; p++) bass[p] += frames[i][12 + p];
    let bp = 0; for (let p = 1; p < 12; p++) if (bass[p] > bass[bp]) bp = p;
    const rel = (bp - st.root + 12) % 12;
    const third = rel === 3 || rel === 4;
    const slash = TYPES[st.type].includes(rel) && ((third && bass[bp] > bass[st.root] * 1.8) || (rel === 7 && bass[bp] > bass[st.root] * 3)) ? bp : -1;
    const c = nameOf({ root: st.root, type: st.type, bass: slash });
    if (out.at(-1)?.c === c) continue;
    out.push({ t: changeTime(entries[g.from][0]), c });
  }
  return out;
}

// ---- Live analysis (streamed songs) ---------------------------------------------------
// Songs on this PC are read whole before they play, unless they're very long (a whole file
// in memory would be too much): those are read while playing, like streamed songs.
const readWhole = t => t?.kind === 'local' && (t.duration || 0) <= 20 * 60;
async function ensureAnalyser() {
  if (analyser) return;
  const ctx = audioContext();
  const src = ctx.createMediaStreamSource(await captureAudio());
  analyser = ctx.createAnalyser();
  analyser.fftSize = 16384;
  analyser.smoothingTimeConstant = 0.35;
  src.connect(analyser);
}

let spec = null;
function liveFrame() {
  spec ??= new Float32Array(analyser.frequencyBinCount);
  analyser.getFloatFrequencyData(spec);
  return features(i => 10 ** (spec[i] / 10), spec.length, audioContext().sampleRate / analyser.fftSize);
}

/** Combine what was just heard with what was stored from earlier listens. */
function mergeLive() {
  const keys = [...live.frames.keys()].sort((a, b) => a - b);
  const fresh = decode(keys.map(k => [k, live.frames.get(k)]));
  const ranges = [];
  for (const k of keys) {
    const r = ranges.at(-1);
    if (r && k - r[1] <= 4) r[1] = k; else ranges.push([k, k]);
  }
  const inside = t => ranges.some(([a, b]) => t >= a * STEP - 0.01 && t <= b * STEP + 0.01);
  const old = (entry(live.id)?.list ?? []).filter(c => !inside(c.t));
  return [...old, ...fresh].sort((a, b) => a.t - b.t);
}

let ticks = 0;
setInterval(() => {
  const t = player.current();
  if (!viewOn || !analyser || !t || !player.playing || readWhole(t) || analysing) return;
  if (live.id !== t.id) startLive(t.id);
  const at = Math.round((player.time() - LIVE_LAG) / STEP);
  if (at < 0) return;
  live.frames.set(at, liveFrame());
  if (++ticks % 4 === 0) { // every 1 s — keep live/YouTube chords closer to the music
    live.list = mergeLive();
    const now = live.list.filter(c => c.t <= heardSongTime()).at(-1)?.c ?? '';
    if (now !== liveChord) { liveChord = now; emit('chord', now); }
    emit('chords', t.id);
  }
}, STEP * 1000);

function startLive(id) {
  finishLive();
  live = { id, frames: new Map(), list: null };
}
function finishLive() {
  if (live.id && live.frames.size >= 16) store(live.id, mergeLive(), entry(live.id)?.full);
  live = { id: null, frames: new Map(), list: null };
}
setInterval(() => { if (live.id && live.frames.size >= 16) store(live.id, live.list ?? mergeLive(), entry(live.id)?.full); }, 20000);
window.addEventListener('beforeunload', finishLive);

// Current chord for songs whose chords are already known.
setInterval(() => {
  if (!viewOn) return;
  const t = player.current();
  const now = chordsFor(t?.id).filter(c => c.t <= heardSongTime()).at(-1)?.c ?? '';
  if (now !== liveChord) { liveChord = now; emit('chord', now); }
}, 200);

// ---- Whole-file analysis (songs on this PC) -------------------------------------------
let analysing = null;
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
}

async function analyseFile(t) {
  if (analysing === t.id) return;
  analysing = t.id;
  emit('chordStatus', 'analysing');
  try {
    const buf = await (await fetch(`/local/${encodeURIComponent(t.id)}`)).arrayBuffer();
    const list = await analyseBuffer(buf, () => player.current()?.id === t.id);
    if (!list) return; // the song changed meanwhile
    store(t.id, list, true);
    emit('chords', t.id);
  } catch (e) {
    toast('Chord lagu ini tidak bisa dibaca: ' + e.message);
  } finally {
    if (analysing === t.id) analysing = null;
    emit('chordStatus', null);
  }
}

/** Chords of a whole recording (any format the browser decodes). null when stillWanted() turns false. */
export async function analyseBuffer(buf, stillWanted = () => true) {
    const SR = 22050, N = 8192, hop = Math.round(SR * STEP);
    const audio = await new OfflineAudioContext(1, 1, SR).decodeAudioData(buf); // resampled to SR
    const mono = new Float32Array(audio.length);
    for (let ch = 0; ch < audio.numberOfChannels; ch++) { const d = audio.getChannelData(ch); for (let i = 0; i < d.length; i++) mono[i] += d[i] / audio.numberOfChannels; }
    const hann = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
    const re = new Float32Array(N), im = new Float32Array(N);
    const entries = [];
    for (let k = 0, start = 0; start + N <= mono.length; k++, start = k * hop) {
      for (let i = 0; i < N; i++) { re[i] = mono[start + i] * hann[i]; im[i] = 0; }
      fft(re, im);
      // A frame's position is the centre of its window, in steps (fractional: no rounding error).
      const idx = (start + N / 2) / hop;
      entries.push([idx, features(i => (re[i] * re[i] + im[i] * im[i]) / (N * N), N / 2, SR / N)]);
      if (k % 40 === 0) { await new Promise(r => setTimeout(r)); if (!stillWanted()) return null; }
    }
    return decode(entries);
}
export const chordStatus = () => (analysing ? 'analysing' : null);

// ---- Turning chords on ----------------------------------------------------------------
async function prepare(t) {
  if (!viewOn || !t) return;
  if (readWhole(t)) { if (!entry(t.id)?.full) analyseFile(t); return; }
  try { await ensureAnalyser(); } catch (e) { toast('Chord butuh akses ke suara aplikasi: ' + e.message); return; }
  if (!chordsFor(t.id).length) toast('Chord lagu ini dibaca sambil diputar. Saat diputar lagi, chord sudah muncul dari awal.');
}

export async function setChordView(onOff) {
  viewOn = onOff;
  if (!onOff) finishLive();
  emit('chordView', viewOn);
  await prepare(player.current());
}
on('track', t => { liveChord = ''; finishLive(); prepare(t); });

export function resetChords(id = player.current()?.id) {
  if (!id) return;
  delete state.chords[id];
  save('chords');
  if (live.id === id) live = { id, frames: new Map(), list: null };
  emit('chords', id);
  prepare(player.current());
}

// ---- Diagrams ---------------------------------------------------------------------------
// Open shapes where guitarists use them; movable barre shapes for everything else.
const OPEN = {
  C: 'x32010', D: 'xx0232', E: '022100', G: '320003', A: 'x02220', F: '133211',
  Am: 'x02210', Dm: 'xx0231', Em: '022000', Bm: 'x24432',
  C7: 'x32310', D7: 'xx0212', E7: '020100', G7: '320001', A7: 'x02020', B7: 'x21202',
  Cmaj7: 'x32000', Dmaj7: 'xx0222', Emaj7: '021100', Fmaj7: 'xx3210', Gmaj7: '320002', Amaj7: 'x02120',
  Am7: 'x02010', Dm7: 'xx0211', Em7: '022030', Bm7: 'x20202',
  'G/B': 'x20003', 'C/E': '032010', 'C/G': '332010', 'D/F#': '200232', 'Am/G': '302210', 'Em/B': 'x22000', 'D/A': 'x00232', 'F/C': 'x33211',
};
const E_SHAPE = { '': [0, 2, 2, 1, 0, 0], m: [0, 2, 2, 0, 0, 0], 7: [0, 2, 0, 1, 0, 0], m7: [0, 2, 0, 0, 0, 0], maj7: [0, -9, 1, 1, 0, -9] };
const A_SHAPE = { '': [-9, 0, 2, 2, 2, 0], m: [-9, 0, 2, 2, 1, 0], 7: [-9, 0, 2, 0, 2, 0], m7: [-9, 0, 2, 0, 1, 0], maj7: [-9, 0, 2, 1, 2, 0] };
export function fingering(label) {
  const p = parse(label);
  if (!p) return null;
  const exact = OPEN[label] ?? OPEN[nameOf(p)];
  if (exact) return exact.split('').map(c => (c === 'x' ? -1 : Number(c)));
  const base = OPEN[nameOf({ ...p, bass: -1 })];
  if (base) return base.split('').map(c => (c === 'x' ? -1 : Number(c))); // the bass note is shown in the name
  const e = (p.root - 4 + 12) % 12 || 12;
  const a = (p.root - 9 + 12) % 12 || 12;
  const [fret, shape] = e <= a ? [e, E_SHAPE[p.type]] : [a, A_SHAPE[p.type]];
  return shape.map(x => (x < -1 ? -1 : fret + x));
}

export function diagram(label, size = 1) {
  const f = fingering(label);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 80 96');
  svg.setAttribute('width', 80 * size); svg.setAttribute('height', 96 * size);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Diagram chord ${label}`);
  svg.classList.add('chord-diagram');
  if (!f) return svg;
  const add = (tag, attrs) => { const n = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); svg.append(n); return n; };
  const played = f.filter(x => x > 0);
  const min = played.length ? Math.min(...played) : 1;
  const base = Math.max(...f) > 4 ? min : 1;
  const x = s => 12 + s * 11.2, y = fr => 20 + fr * 14;
  for (let s = 0; s < 6; s++) add('line', { x1: x(s), y1: y(0), x2: x(s), y2: y(5), class: 'str' });
  for (let fr = 0; fr <= 5; fr++) add('line', { x1: x(0), y1: y(fr), x2: x(5), y2: y(fr), class: fr === 0 && base === 1 ? 'nut' : 'fret' });
  if (base > 1) add('text', { x: 1, y: y(0.7), class: 'fretno' }).textContent = base;
  // Barre when the lowest fret covers several strings.
  const barre = f.map((v, i) => (v === min ? i : -1)).filter(i => i >= 0);
  if (min > 0 && barre.length >= 3 && Math.max(...f) > 1) {
    add('rect', { x: x(barre[0]) - 4, y: y(min - base + 0.5) - 4, width: x(barre.at(-1)) - x(barre[0]) + 8, height: 8, rx: 4, class: 'dot' });
  }
  f.forEach((v, s) => {
    if (v < 0) add('text', { x: x(s) - 3, y: 14, class: 'mark' }).textContent = '×';
    else if (v === 0) add('circle', { cx: x(s), cy: 10, r: 3, class: 'open' });
    else add('circle', { cx: x(s), cy: y(v - base + 0.5), r: 4.2, class: 'dot' });
  });
  return svg;
}

/** Small pop-up with one chord's diagram, next to the clicked label. */
export function chordPopover(anchor, label) {
  document.querySelector('.chord-pop')?.remove();
  const pop = el('div.chord-pop.glass', { attrs: { role: 'dialog', 'aria-label': `Chord ${label}` } }, el('strong', { textContent: label }), diagram(label, 1.2));
  document.body.append(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.left = Math.min(innerWidth - pop.offsetWidth - 8, Math.max(8, r.left + r.width / 2 - pop.offsetWidth / 2)) + 'px';
  pop.style.top = (r.top - pop.offsetHeight - 8 > 8 ? r.top - pop.offsetHeight - 8 : r.bottom + 8) + 'px';
  const off = e => { if (!pop.contains(e.target)) { pop.remove(); document.removeEventListener('mousedown', off, true); } };
  setTimeout(() => document.addEventListener('mousedown', off, true));
}

// ---- Chord settings sheet -----------------------------------------------------------------
const MODES = [['easy', 'Versi mudah'], ['c', 'Kunci C'], ['original', 'Asli']];
const changed = () => { shiftCache.sig = ''; emit('chordView', viewOn); };

export function chordSheet() {
  const body = el('div.stack');
  const stepper = (label, value, onDown, onUp) => el('div.chord-step', {},
    el('span', { textContent: label }),
    iconBtn('back', `${label} turun`, onDown, { size: 16 }),
    el('strong', { textContent: value }),
    el('button.ibtn', { title: `${label} naik`, attrs: { 'aria-label': `${label} naik` }, on: { click: onUp } }, icon('back', { size: 16, cls: 'flip' })));
  const renderBody = () => {
    const t = player.current();
    const list = chordsFor(t?.id);
    const { capo, key } = displayShift();
    const s = state.settings;
    const uniq = [...new Set(list.map(c => chordLabel(c.c)))];
    const setAndRedraw = (k, v) => { setSetting(k, v); changed(); renderBody(); };
    const off = state.chordOffset[t?.id] ?? 0;
    const nudge = d => { if (!t) return; state.chordOffset[t.id] = Math.round((off + d) * 100) / 100; save('chordOffset'); renderBody(); };
    fill(body, 
      segmented(MODES, s.chordMode, v => setAndRedraw('chordMode', v)),
      el('p.muted', { textContent: { easy: 'Bentuk chord gampang (C, G, Am, Em…) dengan capo yang dipilih otomatis.', c: 'Semua lagu dipindah ke kunci C atau Am.', original: 'Chord seperti yang dimainkan di lagunya, termasuk 7, maj7 dan bass (mis. G/B).' }[s.chordMode] }),
      el('div.chord-steps', {},
        stepper('Transpos', (s.chordTranspose > 0 ? '+' : '') + s.chordTranspose, () => setAndRedraw('chordTranspose', Math.max(-11, s.chordTranspose - 1)), () => setAndRedraw('chordTranspose', Math.min(11, s.chordTranspose + 1))),
        s.chordMode === 'easy'
          ? el('div.chord-step', {}, el('span', { textContent: 'Capo' }), el('strong', { textContent: capo ? `fret ${capo}` : 'tanpa capo' }), el('small.muted', { textContent: 'otomatis' }))
          : stepper('Capo', String(s.chordCapo), () => setAndRedraw('chordCapo', Math.max(0, s.chordCapo - 1)), () => setAndRedraw('chordCapo', Math.min(9, s.chordCapo + 1)))),
      el('div.chord-steps', {},
        stepper('Geser chord', `${off > 0 ? '+' : ''}${off.toFixed(2).replace('.', ',')} dtk`, () => nudge(-0.05), () => nudge(0.05)),
        el('small.muted', { textContent: 'Kalau chord terasa cepat atau lambat dari musiknya.' })),
      el('div.chord-facts', {},
        key ? el('span', {}, 'Kunci dasar lagu: ', el('strong', { textContent: keyName(key) })) : null,
        capo ? el('span', {}, 'Pasang capo di ', el('strong', { textContent: `fret ${capo}` })) : null),
      uniq.length
        ? el('div.chord-grid', {}, ...uniq.map(c => el('figure', {}, diagram(c), el('figcaption', { textContent: c }))))
        : el('p.muted', { textContent: analysing ? 'Sedang membaca chord dari lagu…' : 'Chord muncul setelah lagu diputar dengan tampilan chord menyala.' }),
      list.length ? el('button.link', { textContent: 'Baca ulang chord lagu ini', on: { click: () => { resetChords(); renderBody(); } } }) : null);
  };
  renderBody();
  sheet('Chord gitar', body, { wide: true });
}

/** The pill above the lyrics: version · capo · key, and the chord playing now. */
export function chordBadge() {
  const badge = el('button.chord-badge', { title: 'Pengaturan chord', on: { click: chordSheet } }, icon('guitar', { size: 15 }), el('span'));
  const update = () => {
    const { capo, key } = displayShift();
    const mode = MODES.find(m => m[0] === state.settings.chordMode)?.[1];
    badge.querySelector('span').textContent = analysing ? 'Membaca chord…' : [mode, capo ? `Capo ${capo}` : '', key ? `Kunci dasar: ${keyName(key)}` : ''].filter(Boolean).join(' · ');
  };
  update();
  return { badge, update };
}

/** Strip under the badge: the chord playing now and the next two, with diagrams. */
export function chordStrip() {
  const box = el('div.chord-strip', { attrs: { 'aria-live': 'polite' } });
  let sig = '';
  const update = () => {
    const t = player.current();
    const list = chordsFor(t?.id);
    const now = chordClock();
    let i = -1;
    while (i + 1 < list.length && list[i + 1].t <= now) i++;
    const shown = [list[i], list[i + 1], list[i + 2]].filter(Boolean).map(c => chordLabel(c.c));
    const next = `${shown.join('|')}|${state.settings.chordMode}`;
    if (next === sig) return;
    sig = next;
    box.replaceChildren(...shown.map((c, k) => el('button.chord-chip' + (k === 0 && i >= 0 ? '.now' : ''), {
      title: `Lihat chord ${c}`, on: { click: e => chordPopover(e.currentTarget, c) },
    }, diagram(c, k === 0 ? 0.62 : 0.5), el('span', { textContent: c }))));
  };
  return { box, update };
}
