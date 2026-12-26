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
const MOST = 9, LONG = 48; // words and letters in one arrangement
// How large each row is, from the top. Neighbours always differ, so the right edge steps in and out instead of making a box.
const SCALES = {
  1: [[1]],
  2: [[1, .55], [.6, 1], [1, .78], [.75, 1], [1, .38], [.42, 1], [.86, 1]],
  3: [[1, .65, .85], [.9, .65, 1], [1, .6, .34], [.5, 1, .62], [.42, 1, .72], [.7, .44, 1], [1, .5, .74], [.62, 1, .38], [.36, .62, 1]],
  4: [[.5, 1, .58, .36], [1, .62, .88, .5], [.6, .42, 1, .62], [.8, .5, .64, 1], [1, .5, .36, .76], [.45, .8, .52, 1], [.62, 1, .45, .8]],
  5: [[.94, .76, 1, .6, .36], [.5, 1, .6, .48, .34], [.6, .4, 1, .5, .74], [1, .6, .88, .5, .72], [.42, .7, .5, 1, .6], [.76, .5, .36, 1, .56]],
};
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

/** Every way to put n words on one to five rows, as the places where a row begins. */
function* cuts(n, at = [0]) {
  yield at;
  if (at.length < 5) for (let next = at.at(-1) + 1; next < n; next++) yield* cuts(n, [...at, next]);
}
const chance = text => { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32; };

/** The size of the large letters at which rows fit an area of W x H, and the space between them. `rows`: how wide and tall each is
 *  when the large letters are 1. All rows grow together: a short one stays short. The rows may move apart a little to reach the
 *  bottom, but stay one block. Returns { size, gap, height }. */
export function fillRows(rows, W, H) {
  const n = rows.length, tall = rows.reduce((sum, r) => sum + r.tall, 0);
  const size = Math.min(W / Math.max(...rows.map(r => r.wide)), H / (tall + GAP * (n - 1)), H * .48, W * .36); // no word becomes a wall
  const gap = n > 1 ? Math.min((H - tall * size) / (n - 1), size * WIDE) : 0;
  return { size, gap, height: tall * size + gap * (n - 1) };
}
const LUCK = .35; // how much chance has a say
const GAP = .15, WIDE = .3; // between two rows, in large letters: usual and at most

/** `past`: the looks of the last few arrangements, which this one should not repeat. */
function arrange(ws, aspect, name, past) {
  // A very long line (only pictures show one whole) is set in pieces of a few words: there are too many ways to cut it.
  const step = Math.ceil(ws.length / 14), pieces = Math.ceil(ws.length / step);
  // The word to stress: the longest that is not a little one; of equals the later.
  const key = ws.reduce((b, w) => { const n = plain(w.text).length - (SMALL.has(plain(w.text)) ? 20 : 0); return n >= b.n ? { n, w } : b; }, { n: -99, w: ws[0] }).w;
  const small = new Set(ws.filter(w => SMALL.has(plain(w.text)))), sums = [0]; // letters before each word
  for (const w of ws) sums.push(sums.at(-1) + letters([w]));
  let best = null;
  for (const at of cuts(pieces)) {
    const rows = at.map((from, i) => ws.slice(from * step, (at[i + 1] ?? pieces) * step)), long = at.map((from, i) => (sums[Math.min(ws.length, (at[i + 1] ?? pieces) * step)] - sums[from * step]) * .62);
    if (rows.some(r => r.length > Math.max(4, ws.length / 3))) continue;
    // A row holds a phrase of two or three words; one word by itself now and then.
    const crowded = rows.reduce((sum, r) => sum + Math.max(0, r.length - 3), 0), alone = Math.max(0, rows.filter(r => r.length === 1).length - Math.max(1, 5 - ws.length)), hanging = rows.some((r, i) => i && small.has(rows[i - 1].at(-1)) && rows[i - 1].length > 1);
    for (const scales of SCALES[rows.length]) {
      const wide = long.map((w, i) => w * scales[i]), look = scales.join('/'), most = Math.max(...wide), large = rows[scales.indexOf(1)];
      const { size, height } = fillRows(rows.map((r, i) => ({ wide: wide[i], tall: .76 * scales[i] })), aspect, 1);
      const filled = wide.reduce((sum, w, i) => sum + w * scales[i], 0) * size ** 2 / aspect;
      const even = wide.reduce((sum, w, i) => sum + (i && Math.abs(w - wide[i - 1]) < most * .14 ? 1 : 0), 0); // rows that end under each other
      const score = filled * 1.4 + height * .9 - even * .4 - crowded * .3 - alone * .35 + (large.includes(key) ? .3 : 0) - (large.every(w => small.has(w)) ? .15 : 0)
        - (Math.min(...scales) * size < .06 ? .5 : 0) - (rows.length === 1 && ws.length > 2 ? .4 : 0) - (hanging ? .06 : 0)
        - (look === past[0] ? 2 : past.includes(look) ? .3 : 0) ;
      if (best && score + LUCK <= best.score) continue;
      const lucky = score + chance(name + look + at) * LUCK;
      if (!best || lucky > best.score) best = { score: lucky, look, rows: rows.map((words, i) => ({ scale: scales[i], words })) };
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
      const { look, rows } = arrange(ws, aspect, `${line}.${i}.${l.text}`, out.slice(-3).map(v => v.look).reverse());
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
