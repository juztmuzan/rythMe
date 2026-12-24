// Looks through every sample of a file for what its header doesn't tell: whether the sound is whole, how many bits
// carry anything, how far up the spectrum reaches, and whether it went through a lossy encoder first.
// Only arithmetic: lib/inspect-worker.mjs feeds it whole files, inspect.js what is playing.

const dB = power => (power > 1e-20 ? 10 * Math.log10(power) : -200);
const round = (v, digits = 1) => Math.round(v * 10 ** digits) / 10 ** digits;

/** In-place FFT of a fixed power-of-two size. */
export function fft(n) {
  const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), rev = new Uint32Array(n), bits = Math.log2(n);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = -Math.sin(2 * Math.PI * i / n); }
  for (let i = 0; i < n; i++) rev[i] = (rev[i >> 1] >> 1) | ((i & 1) << (bits - 1));
  return (re, im) => {
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let half = 1, step = n / 2; half < n; half *= 2, step /= 2) {
      for (let a = 0; a < n; a += 2 * half) {
        for (let k = 0, w = 0; k < half; k++, w += step) {
          const p = a + k, q = p + half, r = re[q] * cos[w] - im[q] * sin[w], i = re[q] * sin[w] + im[q] * cos[w];
          re[q] = re[p] - r; im[q] = im[p] - i; re[p] += r; im[p] += i;
        }
      }
    }
  };
}

// ---- Traces of a lossy encoder ---------------------------------------------------------------------
// AAC, Vorbis and MP3 cut a song into frames, turn each into frequencies and round many of those to zero. Doing the
// same again brings the zeros back, but only when the frames start at the very same samples. So every start is tried:
// in a song that was never lossy they are all alike, else one stands out.

/** Orthonormal MDCT of 2·m samples of x from `at`, through `win`, into out[0..m). */
export function mdct(m) {
  const q = m / 2, run = fft(q), re = new Float64Array(q), im = new Float64Array(q), c = new Float64Array(q), s = new Float64Array(q);
  const r = new Float64Array(m), scale = Math.sqrt(2 / m);
  for (let k = 0; k < q; k++) { c[k] = Math.cos(Math.PI * (k + .125) / m); s[k] = Math.sin(Math.PI * (k + .125) / m); }
  return (x, at, win, out) => {
    // Fold 2m samples into m (the aliasing an MDCT makes), then a DCT-IV by way of an FFT of m/2.
    for (let n = 0; n < q; n++) {
      r[n] = -x[at + 3 * q - 1 - n] * win[3 * q - 1 - n] - x[at + 3 * q + n] * win[3 * q + n];
      r[q + n] = x[at + n] * win[n] - x[at + m - 1 - n] * win[m - 1 - n];
    }
    for (let k = 0; k < q; k++) { const a = r[2 * k], b = r[m - 1 - 2 * k]; re[k] = a * c[k] + b * s[k]; im[k] = b * c[k] - a * s[k]; }
    run(re, im);
    for (let k = 0; k < q; k++) {
      out[2 * k] = (re[k] * c[k] + im[k] * s[k]) * scale;
      out[m - 1 - 2 * k] = -(im[k] * c[k] - re[k] * s[k]) * scale;
    }
  };
}

function windows(m) {
  const n = 2 * m, sine = new Float64Array(n), vorbis = new Float64Array(n), kbd = new Float64Array(n);
  for (let i = 0; i < n; i++) { sine[i] = Math.sin(Math.PI * (i + .5) / n); vorbis[i] = Math.sin(Math.PI / 2 * sine[i] ** 2); }
  const bessel = x => { let sum = 1, t = 1; for (let k = 1; k < 60; k++) { t *= (x / 2 / k) ** 2; sum += t; } return sum; };
  const w = Array.from({ length: m + 1 }, (_, i) => bessel(Math.PI * 4 * Math.sqrt(1 - (2 * i / m - 1) ** 2)));
  const all = w.reduce((a, b) => a + b);
  for (let i = 0, sum = 0; i < m; i++) { sum += w[i]; kbd[i] = kbd[n - 1 - i] = Math.sqrt(sum / all); }
  return { sine, kbd, vorbis };
}

// First half of the window every MP3 decoder uses (ISO 11172-3, times 65536).
const MP3_WINDOW = [
  0,-1,-1,-1,-1,-1,-1,-2,-2,-2,-2,-3,-3,-4,-4,-5,-5,-6,-7,-7,-8,-9,-10,-11,-13,-14,-16,-17,-19,-21,-24,-26,-29,-31,-35,
  -38,-41,-45,-49,-53,-58,-63,-68,-73,-79,-85,-91,-97,-104,-111,-117,-125,-132,-139,-147,-154,-161,-169,-176,-183,-190,
  -196,-202,-208,213,218,222,225,227,228,228,227,224,221,215,208,200,189,177,163,146,127,106,83,57,29,-2,-36,-72,-111,
  -153,-197,-244,-294,-347,-401,-459,-519,-581,-645,-711,-779,-848,-919,-991,-1064,-1137,-1210,-1283,-1356,-1428,-1498,
  -1567,-1634,-1698,-1759,-1817,-1870,-1919,-1962,-2001,-2032,-2057,-2075,-2085,-2087,-2080,-2063,2037,2000,1952,1893,
  1822,1739,1644,1535,1414,1280,1131,970,794,605,402,185,-45,-288,-545,-814,-1095,-1388,-1692,-2006,-2330,-2663,-3004,
  -3351,-3705,-4063,-4425,-4788,-5153,-5517,-5879,-6237,-6589,-6935,-7271,-7597,-7910,-8209,-8491,-8755,-8998,-9219,
  -9416,-9585,-9727,-9838,-9916,-9959,-9966,-9935,-9863,-9750,-9592,-9389,-9139,-8840,-8492,-8092,-7640,-7134,6574,5959,
  5288,4561,3776,2935,2037,1082,70,-998,-2122,-3300,-4533,-5818,-7154,-8540,-9975,-11455,-12980,-14548,-16155,-17799,
  -19478,-21189,-22929,-24694,-26482,-28289,-30112,-31947,-33791,-35640,-37489,-39336,-41176,-43006,-44821,-46617,
  -48390,-50137,-51853,-53534,-55178,-56778,-58333,-59838,-61289,-62684,-64019,-65290,-66494,-67629,-68692,-69679,
  -70590,-71420,-72169,-72835,-73415,-73908,-74313,-74630,-74856,-74992,75038];

/** MP3's own way from samples to frequencies: 32 bands, 18 lines each. */
export function mp3Lines() {
  const win = new Float64Array(512), turn = new Float64Array(32 * 64), long = new Float64Array(18 * 36);
  // Scaled so that noise of one step comes out as lines of one step.
  MP3_WINDOW.forEach((v, i) => { win[i] = v / 65536 / Math.sqrt(32); if (i) win[512 - i] = (i & 63 ? -v : v) / 65536 / Math.sqrt(32); });
  for (let b = 0; b < 32; b++) for (let i = 0; i < 64; i++) turn[b * 64 + i] = Math.cos((2 * b + 1) * (i - 16) * Math.PI / 64);
  for (let k = 0; k < 18; k++) for (let n = 0; n < 36; n++) long[k * 36 + n] = Math.sin(Math.PI / 36 * (n + .5)) * Math.cos(Math.PI / 72 * (2 * n + 19) * (2 * k + 1)) / 3;
  const C = [-.6, -.535, -.33, -.185, -.095, -.041, -.0142, -.0037], cs = C.map(c => 1 / Math.sqrt(1 + c * c)), ca = C.map((c, i) => c * cs[i]);
  const y = new Float64Array(64);
  return {
    /** Band samples of x: `slots` steps of 32 from `at`, as bands[slot * 32 + band]. */
    bands(x, at, slots) {
      const out = new Float64Array(slots * 32);
      for (let t = 0; t < slots; t++) {
        const newest = at + t * 32 + 511;
        for (let i = 0; i < 64; i++) { let v = 0; for (let j = i; j < 512; j += 64) v += win[j] * x[newest - j]; y[i] = v; }
        for (let b = 0; b < 32; b++) {
          let v = 0;
          for (let i = 0; i < 64; i++) v += turn[b * 64 + i] * y[i];
          out[t * 32 + b] = t & b & 1 ? -v : v;
        }
      }
      return out;
    },
    /** The 576 lines of the frame that starts at `slot`. */
    lines(bands, slot, out) {
      for (let b = 0; b < 32; b++) for (let k = 0; k < 18; k++) {
        let v = 0;
        for (let n = 0; n < 36; n++) v += long[k * 36 + n] * bands[(slot + n) * 32 + b];
        out[b * 18 + k] = slot & b & 1 ? -v : v;
      }
      for (let b = 1; b < 32; b++) for (let i = 0; i < 8; i++) {
        const up = b * 18 + i, down = b * 18 - 1 - i, u = out[up], d = out[down];
        out[down] = d * cs[i] + u * ca[i]; out[up] = u * cs[i] - d * ca[i];
      }
    },
  };
}

/** How far the best frame start stands out from the others: in robust deviations, and in share of zeros. */
function outlier(zeros) {
  const sorted = Float64Array.from(zeros).sort(), mid = sorted[sorted.length >> 1];
  const dev = Float64Array.from(zeros, z => Math.abs(z - mid)).sort()[zeros.length >> 1];
  return { score: (sorted.at(-1) - mid) / (1.48 * dev + .001), gain: sorted.at(-1) - mid };
}

export const PIECE = 5120, GRID = 9216; // samples in a piece; pieces start on a multiple of both frame lengths

/** Look for frames in `pieces` ({ l, r } in 16-bit steps) up to `top` Hz: the best fit, and whether it is `found`. */
export function findFrames(pieces, rate, top) {
  const signals = pieces.flatMap(({ l, r }) => (r ? [l, l.map((v, i) => (v + r[i]) * Math.SQRT1_2), l.map((v, i) => (v - r[i]) * Math.SQRT1_2)] : [l]))
    .filter(x => x.some(v => Math.abs(v) > 50));
  const span = lines => [3000, Math.min(top - 400, 15500)].map(f => Math.round(f / rate * 2 * lines));
  const hits = [];
  const offer = (codec, zeros) => hits.push({ codec, ...outlier(zeros) });
  const count = (out, from, to) => { let z = 0; for (let k = from; k < to; k++) if (out[k] < 1 && out[k] > -1) z++; return z; };
  const M = 1024, [from, to] = span(M);
  if (!signals.length || to - from < 100) return null;
  {
    const run = mdct(M), win = windows(M), out = new Float64Array(M);
    for (const [name, codec] of [['sine', 'AAC'], ['kbd', 'AAC'], ['vorbis', 'Vorbis']]) {
      offer(codec, Float64Array.from({ length: M }, (_, o) => {
        let z = 0;
        for (const x of signals) { run(x, o, win[name], out); z += count(out, from, to); }
        return z / (signals.length * (to - from));
      }));
    }
  }
  {
    const mp3 = mp3Lines(), out = new Float64Array(576), [a, b] = span(576), zeros = new Float64Array(576), slots = 54;
    for (let phase = 0; phase < 32; phase++) for (const x of signals) {
      const bands = mp3.bands(x, phase, slots);
      for (let slot = 0; slot < 18; slot++) { mp3.lines(bands, slot, out); zeros[slot * 32 + phase] += count(out, a, b) / (signals.length * (b - a)); }
    }
    offer('MP3', zeros);
  }
  const weight = h => h.score * h.gain, [first, ...others] = hits.sort((a, b) => weight(b) - weight(a));
  // AAC and Vorbis differ only in the shape of the window, which some songs don't show clearly.
  const twin = others.find(h => h.codec !== first.codec && h.codec !== 'MP3');
  const codec = first.codec !== 'MP3' && twin && weight(twin) > weight(first) / 3 ? 'AAC / Vorbis' : first.codec;
  return { codec, score: round(first.score), gain: round(first.gain, 3), found: first.score >= 8 && first.gain >= .02 };
}

// ---- Every sample ----------------------------------------------------------------------------------
const SECTIONS = 6; // the loudest piece of each sixth of the song is kept for a closer look
export const COLS = 480, ROWS = 192; // size of the spectrogram
const FLOOR = -120; // dB, its darkest value

/** Takes a song as interleaved 32-bit samples: feed() as often as needed; finish() tells about what came so far.
 *  `hash` gets the samples as a file of `bits` stores them. */
export function createCheck({ rate, channels, bits = 0, total = 0, hash = null }) {
  const size = rate > 100000 ? 16384 : rate > 50000 ? 8192 : 4096, half = size / 2, run = fft(size);
  const hop = Math.max(half, Math.ceil(total / 2400)), re = new Float64Array(size), im = new Float64Array(size);
  const hann = Float64Array.from({ length: size }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / size));
  const ringL = new Float64Array(size), ringR = new Float64Array(size), stereo = channels > 1;
  const mean = new Float64Array(half), cells = new Float64Array(COLS * ROWS), counts = new Uint32Array(COLS);
  const block = rate * 3, ch = Array.from({ length: channels }, () => ({ peak: 0, power: 0, clips: 0, run: 0, sum: 0, top: 0, blocks: [] }));
  const bytes = { 8: 1, 16: 2, 24: 3, 32: 4 }[bits] ?? 0;
  const best = Array(SECTIONS).fill(null), low = new Float64Array(256);
  let piece = null, frames = 0, spectra = 0, used = 0, apart = 0, next = size;

  function spectrum() {
    for (let i = 0, j = frames % size; i < size; i++, j = j + 1 === size ? 0 : j + 1) { re[i] = ringL[j] * hann[i]; im[i] = ringR[j] * hann[i]; }
    run(re, im); // both sides at once: the powers of L and R add up in mirrored lines
    const col = Math.min(COLS - 1, Math.floor((frames - half) / Math.max(total, frames) * COLS)), k0 = 8 / size / size;
    for (let k = 1; k < half; k++) {
      const m = size - k, p = (re[k] * re[k] + im[k] * im[k] + re[m] * re[m] + im[m] * im[m]) * k0;
      mean[k] += p; cells[col * ROWS + (k * ROWS / half | 0)] += p;
    }
    counts[col]++; spectra++;
  }
  function closePiece() {
    const at = Math.min(SECTIONS - 1, Math.floor(piece.at / Math.max(total, 1) * SECTIONS));
    if (bits === 24) for (const v of piece.l) { const a = v * 256; if (a > 4096 || a < -4096) low[a & 255]++; }
    if (piece.power > (best[at]?.power ?? 0)) best[at] = piece;
    piece = null;
  }
  return {
    /** Whole frames only. */
    feed(x) {
      const n = x.length / channels;
      if (hash && bytes) {
        const out = Buffer.allocUnsafe(x.length * bytes), src = Buffer.from(x.buffer, x.byteOffset, x.byteLength), skip = 4 - bytes;
        for (let i = 0, o = 0, p = 0; i < x.length; i++) { p += skip; for (let b = 0; b < bytes; b++) out[o++] = src[p++]; }
        hash.update(out);
      }
      for (let f = 0, i = 0; f < n; f++) {
        const l = x[i], r = stereo ? x[i + 1] : l;
        apart |= l ^ r;
        for (let c = 0; c < channels; c++, i++) {
          const v = x[i], s = ch[c], a = v < 0 ? -v : v;
          used |= v;
          if (a > s.top) s.top = a;
          s.sum += v * v;
          if (a >= 2147418112) { if (++s.run === 3) s.clips++; } else s.run = 0; // three in a row at full scale
        }
        const slot = frames % size;
        ringL[slot] = l / 2147483648; ringR[slot] = r / 2147483648;
        const g = frames % GRID;
        if (g < PIECE) {
          if (!g) piece = { at: frames, l: new Float64Array(PIECE), r: new Float64Array(PIECE), power: 0 };
          const pl = l / 65536, pr = r / 65536;
          piece.l[g] = pl; piece.r[g] = pr; piece.power += pl * pl + pr * pr;
          if (g === PIECE - 1) closePiece();
        }
        frames++;
        if (frames === next) { spectrum(); next += hop; }
        if (frames % block === 0) for (const s of ch) { s.blocks.push([s.top, s.sum / block]); s.peak = Math.max(s.peak, s.top); s.power += s.sum; s.top = s.sum = 0; }
      }
    },
    /** What was found. `trace`: whether to look for a lossy encoder as well. */
    finish({ trace = true } = {}) {
      const P = Array.from(mean, p => p / Math.max(spectra, 1)), step = rate / size;
      const carried = used ? 32 - Math.min(31, 31 - Math.clz32(used & -used)) : 0;
      const reach = edges(P, step, carried || bits || 16, size);
      const pieces = best.filter(Boolean), all = low.reduce((a, b) => a + b, 0);
      const near = low.reduce((a, n, i) => a + (i <= 16 || i >= 240 ? n : 0), 0);
      return {
        rate, channels, frames, seconds: frames / rate, carried,
        grid16: all > 20000 && carried > 16 && near / all > .5, mono: stereo && !apart, repeats: repeats(pieces), ...reach,
        trace: trace && rate <= 48000 ? findFrames(pieces, rate, Math.min(reach.cutoff?.hz ?? 16000, 16000)) : null,
        sides: ch.map(s => ({ peak: round(dB((Math.max(s.peak, s.top) / 2147483648) ** 2)), rms: round(dB((s.power + s.sum) / Math.max(frames, 1) / 2 ** 62)), clips: s.clips, range: range(s.blocks) })),
        curve: bars(P, 240).map(p => round(Math.max(dB(p), -160))),
        picture: picture(cells, counts, half),
      };
    },
  };
}

/** Peak to loudness of the loudest fifth, over blocks of 3 s: the usual "DR" number. */
function range(blocks) {
  if (blocks.length < 3) return null;
  const peaks = blocks.map(b => b[0]).sort((a, b) => b - a), loud = blocks.map(b => b[1]).sort((a, b) => b - a).slice(0, Math.ceil(blocks.length / 5));
  const mean = loud.reduce((a, b) => a + b, 0) / loud.length;
  return mean ? Math.max(0, Math.round(dB(peaks[1] ** 2 / (2 * mean)))) : null;
}

function bars(P, n) {
  return Array.from({ length: n }, (_, i) => {
    const a = Math.floor(i * P.length / n), b = Math.max(a + 1, Math.floor((i + 1) * P.length / n));
    let sum = 0;
    for (let k = a; k < b; k++) sum += P[k];
    return sum / (b - a);
  });
}

function picture(cells, counts, half) {
  const out = new Uint8Array(COLS * ROWS), lines = half / ROWS, last = counts.findLastIndex(n => n);
  for (let c = 0, from = 0; c <= last; c++) { // what is missing at the end of a cut file stays dark
    if (counts[c]) from = c; // a short song has fewer spectra than columns
    for (let r = 0; r < ROWS; r++) out[c * ROWS + r] = counts[from] ? Math.max(0, Math.min(255, (1 - dB(cells[from * ROWS + r] / counts[from] / lines) / FLOOR) * 255)) : 0;
  }
  return out;
}

/** Samples made up by a crude resampler: every second one a copy of its neighbour, or halfway between two. */
function repeats(pieces) {
  let copy = [0, 0], line = [0, 0], n = 0;
  for (const { l } of pieces) for (let i = 2; i + 2 < l.length; i += 2) {
    if (Math.abs(l[i] - l[i + 2]) < 8) continue; // says nothing where the wave stands still
    n++;
    for (const o of [0, 1]) {
      const a = l[i + o - 1], b = l[i + o], c = l[i + o + 1];
      if (a === b) copy[o]++;
      if (Math.abs((a + c) / 2 - b) <= .51) line[o]++;
    }
  }
  return n < 2000 ? '' : Math.max(...copy) > n * .98 ? 'copy' : Math.max(...line) > n * .98 ? 'line' : '';
}

/** From the average spectrum: how high the sound reaches, a sharp cut in it, and whether what lies above is a mirror image. */
function edges(P, step, bits, size) {
  const w = Math.max(1, Math.round(120 / step)), sum = new Float64Array(P.length + 1);
  for (let k = 0; k < P.length; k++) sum[k + 1] = sum[k] + P[k];
  const level = (from, to) => { const a = Math.max(1, Math.round(from / step)), b = Math.min(P.length, Math.round(to / step)); return b > a ? dB((sum[b] - sum[a]) / (b - a)) : -200; };
  const end = P.length * step, rounding = 10 * Math.log10(6 / size * (2 ** (1 - bits)) ** 2 / 12);
  // The floor is the rounding noise of the format, or the quietest stretch if that is louder (dither).
  // Never close below the loudest stretch: then there is sound all the way up and no floor to see.
  let quiet = 0, loud = -200;
  for (let f = 1000; f + 300 < end; f += 100) { const v = level(f, f + 300); loud = Math.max(loud, v); if (f >= 8000) quiet = Math.min(quiet, v); }
  const floor = Math.min(loud - 50, Math.max(quiet, rounding, -165));
  let reach = 0;
  for (let k = P.length - w; k > w; k -= w) if (dB((sum[k + w] - sum[k]) / w) > floor + 4) { reach = (k + w / 2) * step; break; }
  // The lowest cliff counts: a resampler can leave faint copies above it, which end in a cliff of their own.
  let cutoff = null;
  for (let f = 9000; f + 500 < end * .985 && !(cutoff && f > cutoff.hz + 1000); f += 50) {
    const drop = level(f - 700, f - 250) - level(f + 150, Math.min(f + 600, end));
    if (drop > (cutoff?.drop ?? 14) && level(f + 150, end) < level(f - 700, f - 250) - 12) cutoff = { hz: f, drop: round(drop) };
  }
  if (cutoff?.hz > end * .95) cutoff = null; // where every recording at this rate ends
  if (cutoff?.drop > 20) reach = Math.min(reach, cutoff.hz);
  // A poor resampler leaves the sound below the old limit mirrored above it.
  let mirror = 0;
  for (const fold of [22050, 24000, 44100, 48000]) {
    if (fold > end * .8) break;
    const below = [], above = [];
    for (let d = 500; d < Math.min(9000, end - fold - 200); d += 100) { below.push(level(fold - d - 50, fold - d + 50)); above.push(level(fold + d - 50, fold + d + 50)); }
    if (Math.max(...above) > floor + 8 && likeness(bend(below), bend(above)) > .8) { mirror = fold; break; }
  }
  return { reach: Math.round(reach), cutoff, mirror };
}
/** The shape of a curve without its slope. */
const bend = v => v.slice(3, -3).map((x, i) => x - (v[i] + v[i + 6]) / 2);
function likeness(a, b) {
  const ma = a.reduce((x, y) => x + y, 0) / a.length, mb = b.reduce((x, y) => x + y, 0) / b.length;
  let ab = 0, aa = 0, bb = 0;
  a.forEach((x, i) => { ab += (x - ma) * (b[i] - mb); aa += (x - ma) ** 2; bb += (b[i] - mb) ** 2; });
  return ab / Math.sqrt(aa * bb || 1);
}

/**
 * The conclusion, as { verdict, signs }. verdict: damaged, lossy, raised (less than it claims), doubt, quiet, clean or plain
 * (a file that never claimed to be lossless); signs: what speaks for it, strongest first.
 */
export function judge(f) {
  const signs = [], loud = Math.max(...f.sides.map(s => s.peak)) > -50 && f.seconds > 5, cut = f.cutoff?.hz ?? 0;
  if (f.whole === 'differs') signs.push('md5');
  if (f.short) signs.push('short');
  if (f.errors) signs.push('errors');
  if (signs.length) return { verdict: 'damaged', signs };
  if (!f.lossless) return { verdict: loud ? 'plain' : 'quiet', signs };
  if (!loud) return { verdict: 'quiet', signs };
  if (f.trace?.found) signs.push('trace');
  if (f.repeats) signs.push(f.repeats);
  if (f.mirror) signs.push('mirror');
  if (f.bits > 16 && f.carried && f.carried <= 16) signs.push('bits');
  if (f.grid16) signs.push('grid');
  const sure = signs.length;
  if (cut && cut <= 19700 && !f.trace?.found) signs.push('cut');
  if (cut && f.rate > 50000 && cut > 19700 && cut <= 24600) signs.push('rate');
  return { verdict: f.trace?.found ? 'lossy' : sure ? 'raised' : signs.length ? 'doubt' : 'clean', signs };
}
