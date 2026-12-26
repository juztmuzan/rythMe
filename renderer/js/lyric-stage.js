// Two lyric styles that show one moment of the song instead of a list: Dynamic (words of different sizes, set
// like music templates in Stories) and Typewriter. Both are drawn from the song's time alone, so pausing,
// seeking and resuming always land on the right letters.
import { el } from './ui.js';
import { moves, GLIDE } from './motion.js';
import { timed, typed, verses, fillRows, lamp, rowSizes } from './verse.mjs';

const LEAD = 0.08;                                   // a word is there just before it is heard
const CLEAR = 0.2;                                   // Dynamic: the old arrangement leaves this long before the next word
export const PACES = { slow: 1, normal: .7, fast: .35 };
export const dots = () => el('div.lyric-break', { attrs: { 'aria-hidden': 'true' } }, el('i'), el('i'), el('i'));
/** One dot more is lit with every third of the break; all three mean that the next line is near. */
export const light = (node, t, from, to) => { const k = lamp(t, from, to); [...node.children].forEach((dot, i) => dot.classList.toggle('on', i <= k)); };
/** The last item that has begun at `t`. */
const reached = (list, t, lead = LEAD) => { let n = -1; while (n + 1 < list.length && list[n + 1].start - lead <= t) n++; return n; };

/** `lines`: synced lines with an `end`; `under(i)`: reading and translation of a line; `go(i)`: play from there;
 *  `look()`: the settings; `span()`: the heights, from the top of `root`, that Dynamic reaches from and to. Returns { sync(t), fit() }. */
export function stage(root, kind, opts) { return (kind === 'type' ? typewriter : dynamic)(root, opts); }

/** The dots of an instrumental break, between two items. */
function breaks(root, look) {
  const node = dots();
  return (now, next, t) => {
    const from = now ? now.end : 0, on = look().dots && !!next && next.start - from >= 5 && t > from + .6 && t < next.start - LEAD;
    if (on) light(node, t, from, next.start);
    if (on !== node.isConnected) { if (on) root.append(node); else node.remove(); }
    return on;
  };
}

/** How far the letters of a row really reach above and below its middle, at size 1: a comma hangs lower than an A, an É stands higher. */
const pen = document.createElement('canvas').getContext('2d');
function ink(row) {
  const s = getComputedStyle(row), px = 1000; // large: the numbers come rounded to whole pixels
  pen.font = `${s.fontWeight} ${px}px ${s.fontFamily}`;
  const m = pen.measureText(row.innerText), base = (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2; // the baseline under the middle
  return { up: (m.actualBoundingBoxAscent - base) / px, down: (m.actualBoundingBoxDescent + base) / px };
}

function dynamic(root, { lines, under, go, look, span }) {
  let all = [], n = -2, node = null, words = [], lit = -1, size = '', top = 0, high = 0, shape = 0;
  const now = () => `${root.clientWidth}x${root.clientHeight}@${span()}*${look().scale}`;
  const pause = breaks(root, look);

  const build = v => {
    words = [];
    const rows = v.rows.map((r, k) => el('div.v-row', { style: `--k:${k}` }, ...r.words.flatMap((w, i) => {
      const s = el('span.v-w', { textContent: w.text });
      words.push({ s, time: w.time });
      return w.space && i < r.words.length - 1 ? [s, ' '] : [s];
    })));
    const set = el('div.v-set', {}, ...rows), box = el('div.verse', { style: `top:${top}px;height:${high}px`, on: { click: () => go(v.line) } }, set, ...under(v.line));
    return { box, set, rows, scales: v.rows.map(r => r.scale) };
  };
  /** As large as the area allows. Where the words are enough, the first row touches its top and the last its bottom; nothing passes them. */
  const measure = ({ box, set, rows, scales }) => {
    const W = root.clientWidth - 24, more = [...box.children].reduce((sum, c) => sum + (c === set ? 0 : c.offsetHeight + 14), 0), small = Math.min(1, look().scale); // it fills the area already, so it can only be made smaller
    rows.forEach(r => { r.style.fontSize = '100px'; });
    const reach = rows.map(ink), line = rows[0].offsetHeight / 100;
    const { size: large, gap } = fillRows(rows.map((r, i) => ({ wide: r.offsetWidth / 100 * scales[i], tall: (reach[i].up + reach[i].down) * scales[i] })), W, high - more);
    // Between the letters of two rows lies the gap; the free part of their line boxes is taken off again.
    let below = 0;
    rows.forEach((r, i) => {
      const px = large * scales[i] * small, above = (reach[i].up - line / 2) * px;
      Object.assign(r.style, { fontSize: `${px}px`, marginTop: `${above + below + (i ? gap * small : 0)}px` });
      below = (reach[i].down - line / 2) * px;
    });
    rows.at(-1).style.marginBottom = `${below}px`;
  };
  const show = (to, step) => {
    const old = node;
    n = to; lit = -1;
    if (old) {
      if (step && moves()) old.animate([{ opacity: 1, transform: 'none', filter: 'none' }, { opacity: 0, transform: 'translateY(-26px)', filter: 'blur(9px)' }], { duration: 130, easing: 'ease-out', fill: 'forwards' }).finished.then(() => old.remove(), () => old.remove());
      else old.remove();
    }
    node = null;
    if (n < 0) return;
    const made = build(all[n]);
    node = made.box;
    if (!step) node.classList.add('still'); // after a jump the words are simply there
    root.append(node);
    measure(made);
    if (!step) requestAnimationFrame(() => made.box.classList.remove('still'));
  };

  return {
    fit() {
      const W = root.clientWidth, H = root.clientHeight;
      if (!W || !H) return;
      const [from, to] = span();
      top = from; high = Math.max(1, to - from);
      // Only another shape asks for other rows: while the window is being resized the words stay where they are.
      const near = Math.max(.05, Math.round((W - 24) / high * 20) / 20);
      if (near !== shape) { shape = near; all = verses(lines, near); }
      size = now();
      root.querySelectorAll('.verse').forEach(v => v.remove());
      node = null; n = -2;
    },
    sync(t) {
      if (size !== now()) this.fit();
      if (!size) return;
      const to = reached(all, t, CLEAR);
      if (to !== n) show(to, to === n + 1 && n > -2);
      const resting = pause(all[n], all[n + 1], t);
      node?.classList.toggle('gone', resting);
      if (!node) return;
      let k = words.length;
      if (look().perWord) { k = 0; while (k < words.length && words[k].time - LEAD <= t) k++; }
      if (k !== lit) { lit = k; words.forEach((w, i) => { w.s.classList.toggle('on', i < k); w.s.classList.toggle('now', i === k - 1); }); }
    },
  };
}

const KEEP = 5; // how many typed lines stay above the one being typed
function typewriter(root, { lines, under, go, look }) {
  const all = lines.flatMap((l, line) => {
    if (!/[\p{L}\p{N}]/u.test(l.text || '')) return [];
    const words = timed(l), text = words.map((w, i) => w.text + (w.space && i < words.length - 1 ? ' ' : '')).join('');
    return [{ line, words, text, start: words[0].time, end: words.at(-1).end }];
  });
  const nodes = new Map(), pause = breaks(root, look), sheet = el('div.t-sheet');
  let n = -2, count = -1, past = '', sizes = [], fitted = '';
  root.append(sheet);
  const shape = () => (look().oneRow ? `${sheet.clientWidth}@${look().scale}` : '');
  /** One row under a cover in the middle: a letter size for every line, so that none needs a second row. */
  const fitRows = () => {
    fitted = shape(); sizes = [];
    if (!fitted || !sheet.clientWidth) return;
    const probe = el('div.t-probe', {}, ...all.map(l => el('p.txt', { textContent: l.text })));
    sheet.append(probe);
    const most = parseFloat(getComputedStyle(probe).fontSize);
    sizes = rowSizes([...probe.children].map(p => p.offsetWidth), sheet.clientWidth * .985, most, look().scale); // a little room for the caret
    probe.remove();
  };

  const make = i => {
    const ink = el('span'), rest = el('span.t-rest'), caret = el('i.t-caret', { attrs: { 'aria-hidden': 'true' } });
    // The letters still to come already take their room, so a word never jumps to the next row while it is typed.
    const node = el('div.t-line', { on: { click: () => go(all[i].line) } }, el('p.txt', {}, ink, caret, rest), ...under(all[i].line));
    if (sizes[i]) node.style.setProperty('--lyric-size', `${sizes[i].toFixed(2)}px`);
    return Object.assign(node, { ink, rest });
  };
  const write = (node, text, k) => { node.ink.textContent = text.slice(0, k); node.rest.textContent = text.slice(k); };
  const place = (to, step) => {
    const from = new Map([...nodes].map(([i, x]) => [i, x.getBoundingClientRect().top])), keep = look().past === 'trail' && !look().oneRow ? KEEP : 0;
    let left = null;
    n = to; count = -1;
    for (const [i, node] of nodes) if (i > n || i < n - keep) {
      nodes.delete(i);
      if (step && i === n - 1 && moves()) { // leaves upwards while the next line begins
        Object.assign(node.style, { position: 'absolute', top: `${node.offsetTop}px`, left: 0, right: 0 });
        left = node;
        node.animate([{ opacity: 1, filter: 'none', transform: 'none' }, { opacity: 0, filter: 'blur(8px)', transform: 'translateY(-1.4em)' }], { duration: 420, easing: GLIDE, fill: 'forwards' }).finished.then(() => node.remove(), () => node.remove());
      } else node.remove();
    }
    for (let i = Math.max(0, n - keep); i <= n; i++) {
      let node = nodes.get(i);
      if (!node) { node = make(i); nodes.set(i, node); }
      if (i < n) write(node, all[i].text, all[i].text.length);
      node.classList.toggle('active', i === n);
      node.style.setProperty('--d', n - i);
      if (sheet.children[i - Math.max(0, n - keep)] !== node) sheet.append(node);
    }
    // A sheet around the middle of the cover moves when the new line is taller; the one leaving stays where it was.
    if (left) left.style.top = `${left.offsetTop + from.get(n - 1) - left.getBoundingClientRect().top}px`;
    if (step && moves()) for (const [i, y] of from) {
      const node = nodes.get(i), by = node ? y - node.getBoundingClientRect().top : 0;
      if (Math.abs(by) > .5) node.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 420, easing: GLIDE });
    }
  };

  return {
    fit() { n = -2; fitted = null; },
    sync(t) {
      const s = look(), to = reached(all, t);
      if (s.past !== past) { past = s.past; n = -2; }
      if (fitted !== shape()) { fitRows(); n = -2; nodes.forEach(x => x.remove()); nodes.clear(); }
      if (to !== n) place(to, to === n + 1 && n > -2);
      const now = all[n];
      root.classList.toggle('t-resting', pause(now, all[n + 1], t));
      if (!now) return;
      const k = s.typing ? typed(now.words, t + LEAD, PACES[s.pace] ?? PACES.normal) : now.text.length, node = nodes.get(n);
      if (k === count) return;
      count = k;
      write(node, now.text, k);
      node.classList.toggle('typing', k < now.text.length && now.text[k] !== ' ');
    },
  };
}
