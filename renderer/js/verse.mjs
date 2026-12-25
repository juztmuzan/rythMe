// The arithmetic behind two lyric styles. Dynamic: which words share a row and which are large, the way music
// templates in Stories set them. Typewriter: how many letters have been struck at a moment of the song.

const SMALL = new Set(('a an and are as at be but by do for from had has have he her him his i i\'m i\'ve if in into is it its just me my no not of oh on or our she so that the their them then there they this to too up us was we were what when who will with yeah you your you\'re '
  + 'aku kamu dan yang di ke dari ini itu untuk dengan pada ku mu nya tak tidak akan ada juga saja jika bila kau dia kita kami oh').split(' '));
const plain = w => w.toLowerCase().replace(/’/g, "'").replace(/[^\p{L}\p{N}']/gu, '');
const NO_SPACES = /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3040-\u30ff\u3400-\u9fff]/;

/** The words of a line with where each begins and ends. Scripts without spaces are cut into words first. */
export function timed(line) {
  const src = line.words?.length ? line.words : [{ text: line.text, time: line.time }], out = [];
  src.forEach((w, i) => {
    const end = Math.max(w.time + .05, src[i + 1]?.time ?? line.end ?? w.time + .6), text = w.text.trim();
    if (!text) return;
    if (!NO_SPACES.test(text) || text.length < 4) { out.push({ text, time: w.time, end, space: true }); return; }
    // Short pieces (particles) stay with the word before them.
    const parts = [];
    for (const { segment } of new Intl.Segmenter('ja', { granularity: 'word' }).segment(text)) if (parts.length && (segment.length < 2 || parts.at(-1).length < 2)) parts[parts.length - 1] += segment; else parts.push(segment);
    let at = 0;
    parts.forEach((p, k) => { const from = w.time + (end - w.time) * at / text.length; at += p.length; out.push({ text: p, time: from, end: w.time + (end - w.time) * at / text.length, space: k === parts.length - 1 }); });
  });
  return out;
}

/** The last of the three dots of a break that is lit: one more with every third of the wait. */
export const lamp = (t, from, to) => Math.min(2, Math.max(0, Math.floor((t - from) / (to - from) * 3)));
/** The letter size for lines that must each stay on one row, given their widths at size `most`: one size for the song that most of
 *  its lines fit at. Only the longest are set smaller. `scale`: how much larger or smaller than usual `most` is; the lines follow it
 *  for as long as they fit. */
export function rowSizes(widths, room, most, scale = 1) {
  const sorted = [...widths].sort((a, b) => a - b), usual = sorted[Math.floor((sorted.length - 1) * .8)] || 1, song = most * Math.min(1, room * scale / usual);
  return widths.map(w => Math.min(song, most * room / (w || 1)));
}

/** The one line (with its `end`) to show at `t`, or -1. It stays until the next one, but not into a break of a few seconds. */
export function rowAt(lines, t, stay = 1.2, gap = 3) {
  let i = -1;
  while (i + 1 < lines.length && lines[i + 1].time <= t) i++;
  const l = lines[i];
  if (!l || !/[\p{L}\p{N}]/u.test(l.text || '')) return -1; // "…" and "♪" only mark a pause
  return t > l.end + stay && (lines[i + 1]?.time ?? Infinity) - l.end > gap ? -1 : i;
}

// ---- Dynamic -----------------------------------------------------------------------------------
const MOST = 7, LONG = 36; // words and letters in one arrangement
const SCALES = { 1: [[1]], 2: [[1, .5], [.5, 1], [1, .36], [.36, 1], [1, .7], [.7, 1]], 3: [[.36, 1, .5], [.5, 1, .36], [.5, .36, 1], [.36, .6, 1], [1, .5, .36], [1, .36, .6], [.6, 1, .6], [.6, .6, 1], [1, .6, .6]] };
const letters = ws => ws.reduce((n, w) => n + w.text.length + (w.space ? 1 : 0), 0);

/** Cuts a long line where the singer breathes, at a comma, or in the middle. */
function parts(ws) {
  if (ws.length < 2 || (ws.length <= MOST && letters(ws) <= LONG)) return [ws];
  const all = letters(ws);
  let best = 1, most = -Infinity;
  for (let i = 1; i < ws.length; i++) {
    const even = 1 - Math.abs(letters(ws.slice(0, i)) / all - .5) * 2, held = ws[i - 1].end - ws[i - 1].time;
    const score = even * 1.6 + (/[,.;!?，、。]$/.test(ws[i - 1].text) ? .7 : 0) + Math.min(.5, held * .3) - (SMALL.has(plain(ws[i - 1].text)) ? .35 : 0);
    if (score > most) { most = score; best = i; }
  }
  return [...parts(ws.slice(0, best)), ...parts(ws.slice(best))];
}

/** Every way to put n words on one to three rows, as the places where a row begins. */
function* cuts(n) {
  yield [0];
  for (let a = 1; a < n; a++) { yield [0, a]; for (let b = a + 1; b < n; b++) yield [0, a, b]; }
}
const chance = text => { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32; };

/** Letter sizes that make rows reach from the top of an area of W x H to its bottom. `rows`: their `scale` (1 for the large
 *  one), and how wide and tall that makes them at size 1. The large row decides; when it is as wide as the area, the others grow, and what is still free goes between
 *  the rows, up to a point: two long words would drift apart. Returns { sizes, gap, height }. */
export function fillRows(rows, W, H) {
  const n = rows.length, tall = rows.reduce((sum, r) => sum + r.tall, 0);
  const size = Math.min(W / Math.max(...rows.map(r => r.wide)), H / (tall + GAP * (n - 1)), H * .48, W * .36); // no word becomes a wall
  const at = f => rows.map(r => Math.min(size * f, Math.max(size, Math.min(W / r.wide, H * .55 / r.scale)))), high = sizes => sizes.reduce((sum, s, i) => sum + s * rows[i].tall, 0);
  let grow = 1;
  if (n > 1) for (let step = .4; step > .01; step /= 2) while (grow + step <= 1.8 && high(at(grow + step)) + GAP * size * (n - 1) <= H) grow += step;
  const sizes = at(grow), used = high(sizes), gap = n > 1 ? Math.min((H - used) / (n - 1), size * WIDE) : 0;
  return { sizes, gap, height: used + gap * (n - 1) };
}
const GAP = .2, WIDE = .75; // between two rows, in letter sizes: usual and at most

function arrange(ws, aspect, name, last) {
  // The word to stress: the longest that is not a little one; of equals the later.
  const key = ws.reduce((b, w) => { const n = plain(w.text).length - (SMALL.has(plain(w.text)) ? 20 : 0); return n >= b.n ? { n, w } : b; }, { n: -99, w: ws[0] }).w;
  let best = null;
  for (const at of cuts(ws.length)) {
    const rows = at.map((from, i) => ws.slice(from, at[i + 1]));
    for (const scales of SCALES[rows.length]) {
      const wide = rows.map((r, i) => letters(r) * .62 * scales[i]), look = scales.join('/'), large = rows[scales.indexOf(1)];
      const { sizes, height, gap } = fillRows(rows.map((r, i) => ({ scale: scales[i], wide: wide[i], tall: .76 * scales[i] })), aspect, 1);
      const filled = rows.reduce((a, r, i) => a + wide[i] * scales[i] * sizes[i] ** 2, 0) / aspect;
      const score = filled * 1.5 + height * .9 - gap * 1.6 + (large.includes(key) ? .45 : 0) - (large.every(w => SMALL.has(plain(w.text))) ? .3 : 0) - (Math.min(...scales.map((s, i) => s * sizes[i])) < .07 ? .5 : 0)
        - (rows.length === 1 && ws.length > 2 ? .4 : 0) - (rows.some((r, i) => i && SMALL.has(plain(rows[i - 1].at(-1).text)) && rows[i - 1].length > 1) ? .06 : 0)
        - (look === last ? 2 : 0) + chance(name + look + at) * .3;
      if (!best || score > best.score) best = { score, look, rows: rows.map((words, i) => ({ scale: scales[i], words })) };
    }
  }
  return best;
}

/** The whole song as arrangements for an area of this width/height: [{ line, start, end, look, rows: [{ scale, words }] }].
 *  `whole`: a long line stays together, for a picture that shows it once. */
export function verses(lines, aspect, whole) {
  const out = [];
  lines.forEach((l, line) => {
    if (!/[\p{L}\p{N}]/u.test(l.text || '')) return; // "..." and "♪" only mark a pause
    (whole ? [timed(l)] : parts(timed(l))).forEach((ws, i) => {
      const { look, rows } = arrange(ws, aspect, `${line}.${i}.${l.text}`, out.at(-1)?.look);
      out.push({ line, start: ws[0].time, end: ws.at(-1).end, look, rows });
    });
  });
  return out;
}

// ---- Typewriter --------------------------------------------------------------------------------
/** How many letters (with the spaces between words) are on the paper at `t`. A word's letters come while it is
 *  sung: `pace` is the part of its time they take. */
export function typed(words, t, pace) {
  let n = 0;
  for (const [i, w] of words.entries()) {
    if (t < w.time) break;
    const size = w.text.length, takes = Math.min(w.end - w.time, size * .17) * pace;
    n += (i && words[i - 1].space ? 1 : 0) + Math.min(size, Math.floor((t - w.time) / takes * size + 1e-6) + 1);
  }
  return n;
}
