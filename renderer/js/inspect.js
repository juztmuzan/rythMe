// The checks in the quality sheet: what lib/inspect.mjs found in a file on this PC, or what a song from YouTube
// sounds like while it plays. As a conclusion, a picture and numbers.
import { el, icon, segmented, toast, fmt, clamp } from './ui.js';
import { savePng, slug } from './studio.js';
import { captureAudio } from './capture.js';
import { player, effectiveRate } from './player.js';
import { createCheck } from './sound-check.mjs';
import { say, point } from './i18n.js';

const api = window.api;
const COLS = 480, ROWS = 192, FLOOR = 120; // as in lib/sound-check.mjs

const dec = (v, digits = 1) => v.toFixed(digits).replace('.', point);
const kHz = hz => dec(hz / 1000).replace(/[.,]0$/, '') + ' kHz';
const db = v => dec(v) + ' dB';

/** Icon, title and explanation of each verdict. */
const verdict = r => ({
  clean: ['check', say('Lossless, tidak ada yang mencurigakan'), say('Tidak ada tanda kerusakan, kualitas yang dinaikkan, atau bekas kompresi lossy.')],
  plain: ['info', say('File lossy yang utuh'), say('Format ini memang membuang sebagian suara supaya filenya kecil. Isinya terbaca sampai akhir.')],
  quiet: ['info', say('Belum bisa disimpulkan'), say('Lagunya terlalu pendek atau terlalu pelan untuk diperiksa.')],
  doubt: ['search', say('Mungkin tidak seasli formatnya'), say('Ada tanda sumbernya lossy atau beresolusi lebih rendah, tapi belum cukup untuk memastikan. Mastering juga bisa menghasilkan ini.')],
  raised: ['trend-up', say('Kualitasnya dinaikkan'), say('File ini mengaku lebih tinggi daripada isi suaranya.')],
  lossy: ['trend-down', say('Dibuat dari file lossy'), say`Ada pola frame ${r.trace?.codec ?? ''}. Suaranya pernah lossy sebelum disimpan sebagai lossless, dan detail yang hilang tidak kembali.`],
  damaged: ['x', say('File ini rusak'), say('Sebagian suaranya hilang atau berubah. Ambil salinan baru dari sumbernya.')],
}[r.verdict]);

/** Each sign in plain words. */
const sign = (r, s) => ({
  md5: () => say('Suaranya tidak cocok dengan sidik yang tersimpan di file.'),
  short: () => say`Terbaca ${fmt(r.seconds)} dari ${fmt(r.total / r.rate)}. File terpotong.`,
  errors: () => say`Ada ${r.errors} kesalahan saat membaca isinya.`,
  copy: () => say('Setiap sampel diulang: hasil menggandakan data.'),
  line: () => say('Sampel di antaranya hanya nilai tengah dari dua tetangganya.'),
  mirror: () => say`Suara di atas ${kHz(r.mirror)} adalah pantulan dari bawahnya, bekas menaikkan sampel.`,
  bits: () => say`Tertulis ${r.bits} bit, yang terisi hanya ${r.carried} bit.`,
  grid: () => say`Sumber 16 bit yang ditambah derau halus lalu disimpan sebagai ${r.bits} bit.`,
  cut: () => say`Spektrum terpotong tajam di ${kHz(r.cutoff.hz)}, tempat encoder lossy biasa memotong.`,
  rate: () => say`Tertulis ${kHz(r.rate)}, tapi suaranya berhenti tajam di ${kHz(r.cutoff.hz)}.`,
}[s]());

const row = (label, value, sub) => ({ label, value, sub });

/** The report as groups of rows; the copied text is made from the same. */
function groups(r) {
  const same = r.whole === 'same' && !r.short && !r.errors;
  const checks = [
    row(say('Keutuhan'), r.verdict === 'damaged' ? say('Rusak') : say('Utuh'), same ? say('Suaranya cocok dengan sidik MD5 di file') : r.verdict === 'damaged' ? '' : say('Terbaca sampai akhir. File ini tidak menyimpan sidik untuk dicocokkan')),
    r.lossless && (r.float ? row(say('Bit yang terisi'), 'Floating point', say('Tidak punya jumlah bit yang tetap'))
      : row(say('Bit yang terisi'), say`${r.grid16 ? 16 : Math.min(r.carried, r.bits || r.carried)} dari ${r.bits || r.carried} bit`)),
    reachRow(r, r.rate / 2),
    r.lossless && row(say('Bekas kompresi lossy'), r.trace?.found ? r.trace.codec : r.trace ? say('Tidak ditemukan') : say('Tidak bisa dicek'),
      r.trace?.found ? '' : r.trace ? say('Dicari: MP3, AAC, dan Vorbis. Opus tidak meninggalkan pola') : r.rate > 48000 ? say('Polanya hilang kalau sampel per detiknya dinaikkan') : ''),
  ];
  const clips = r.sides.reduce((n, s) => n + s.clips, 0), ranges = r.sides.map(s => s.range).filter(v => v != null);
  const levels = [
    r.lufs != null && row(say('Kenyaringan'), dec(r.lufs) + ' LUFS'),
    r.truePeak != null && row(say('Puncak sebenarnya'), dec(r.truePeak) + ' dBTP', r.truePeak > 0 ? say('Di atas 0, bisa pecah di sebagian perangkat') : ''),
    ranges.length && row(say('Rentang dinamis'), 'DR' + Math.round(ranges.reduce((a, b) => a + b) / ranges.length), say('Makin besar, makin jauh jarak bagian pelan dan keras')),
    r.spread != null && row(say('Variasi kenyaringan'), dec(r.spread) + ' LU'),
    row(say('Clipping'), clips ? say`${clips} tempat` : say('Tidak ada')),
  ];
  const packed = r.size / (r.frames * r.channels * (r.bits || 16) / 8) * 100;
  const file = [
    row(say('Ukuran file'), dec(r.size / 1e6) + ' MB', r.lossless && !r.float ? say`${Math.round(packed)}% dari ukuran tanpa kompresi` : ''),
    r.mono && row(say('Kanal suara'), 'Mono', say('Kiri dan kanan sama persis')),
  ];
  return [[say('Pemeriksaan'), checks], [say('Level suara'), levels], [say('Berkas'), file]].map(([name, rows]) => [name, rows.filter(Boolean)]);
}

const rowEl = ({ label, value, sub }) => el('div.q-row', {}, el('span.q-label', { textContent: label }),
  el('div.q-val', {}, el('span', { textContent: value }), sub ? el('small', { textContent: sub }) : null));

// ---- Pictures -----------------------------------------------------------------------------------
// One hue from dark to light, on a dark ground in both themes: that is how spectrograms are read.
const RAMP = [[0, 7, 10, 18], [.35, 18, 48, 98], [.65, 42, 120, 214], [.85, 134, 182, 239], [1, 240, 247, 255]];
const shade = v => {
  const i = RAMP.findIndex(s => s[0] >= v), b = RAMP[Math.max(1, i)], a = RAMP[Math.max(1, i) - 1], k = (v - a[0]) / (b[0] - a[0]);
  return [1, 2, 3].map(n => a[n] + (b[n] - a[n]) * k);
};
const QUIET = -115, LOUD = -20; // dB; one line of a spectrum hardly ever holds more
const INK = 'rgba(255, 255, 255, .72)', LINE = 'rgba(255, 255, 255, .12)';

/** How far up the sound reaches; `top`: what the format could hold. Faint sound may go on above a cut. */
const reachRow = (r, top) => row(say('Jangkauan frekuensi'), say`Sampai ${kHz(r.cutoff && r.reach <= r.cutoff.hz + 500 ? r.cutoff.hz : Math.min(r.reach, top))}`,
  !r.cutoff ? say`Batas format ini ${kHz(top)}`
    : r.reach > r.cutoff.hz + 500 ? say`Turun tajam di ${kHz(r.cutoff.hz)}, di atasnya pelan. Batas format ini ${kHz(top)}`
      : say`Terpotong tajam di ${kHz(r.cutoff.hz)}. Batas format ini ${kHz(top)}`);

/** How long the song should be, in seconds: a file cut short has less. */
const lengthOf = r => Math.max(r.total, r.frames) / r.rate;

/** Draws either picture at `w` × `h`, axes included, and returns where the plot itself is. */
function draw(canvas, r, kind, w, h, scale) {
  canvas.width = w * scale; canvas.height = h * scale;
  const g = canvas.getContext('2d'), box = { x: 44, y: 12, w: w - 56, h: h - 38 }, top = r.rate / 2, length = lengthOf(r);
  g.scale(scale, scale);
  g.fillStyle = `rgb(${RAMP[0].slice(1)})`; g.fillRect(0, 0, w, h);
  g.font = '11px system-ui, sans-serif'; g.fillStyle = INK; g.lineWidth = 1;
  const tickHz = [5000, 10000, 20000].find(s => top / s <= 5) ?? 40000;
  const label = (text, x, y, align, base) => { g.fillStyle = INK; g.textAlign = align; g.textBaseline = base; g.fillText(text, x, y); };
  const grid = (x0, y0, x1, y1) => { g.strokeStyle = LINE; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  if (kind === 'time') {
    const img = new ImageData(COLS, ROWS);
    for (let c = 0; c < COLS; c++) for (let q = 0; q < ROWS; q++) {
      const at = ((ROWS - 1 - q) * COLS + c) * 4, [R, G, B] = shade(clamp(((r.picture[c * ROWS + q] / 255 - 1) * FLOOR - QUIET) / (LOUD - QUIET), 0, 1));
      img.data[at] = R; img.data[at + 1] = G; img.data[at + 2] = B; img.data[at + 3] = 255;
    }
    const raw = new OffscreenCanvas(COLS, ROWS); raw.getContext('2d').putImageData(img, 0, 0);
    g.drawImage(raw, box.x, box.y, box.w, box.h);
    for (let f = 0; f <= top; f += tickHz) { const y = box.y + box.h * (1 - f / top); if (f) grid(box.x, y, box.x + box.w, y); label(f ? `${f / 1000}k` : '0', box.x - 8, y, 'right', 'middle'); }
    const step = [10, 30, 60, 120, 300, 600, 1800].find(s => length / s <= 6) ?? 3600;
    for (let s = 0; s <= length; s += step) label(fmt(s), box.x + box.w * s / length, box.y + box.h + 8, s ? (s > length * .97 ? 'right' : 'center') : 'left', 'top');
  } else {
    const y = v => box.y + box.h * clamp(-v / FLOOR, 0, 1);
    for (let v = 0; v >= -FLOOR; v -= 30) { grid(box.x, y(v), box.x + box.w, y(v)); label(String(v), box.x - 8, y(v), 'right', 'middle'); }
    for (let f = tickHz; f <= top; f += tickHz) label(`${f / 1000}k`, box.x + box.w * f / top, box.y + box.h + 8, f > top * .97 ? 'right' : 'center', 'top');
    g.strokeStyle = `rgb(${RAMP[3].slice(1)})`; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath();
    r.curve.forEach((v, i) => g.lineTo(box.x + box.w * (i + .5) / r.curve.length, y(v)));
    g.stroke();
  }
  if (r.cutoff) { // where the sound is cut off
    g.setLineDash([5, 4]); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath();
    const k = r.cutoff.hz / top, name = kHz(r.cutoff.hz);
    if (kind === 'time') { const y = box.y + box.h * (1 - k); g.moveTo(box.x, y); g.lineTo(box.x + box.w, y); g.stroke(); tag(g, name, box.x + box.w - 6, Math.max(y - 13, box.y + 9)); } else {
      const x = box.x + box.w * k; g.moveTo(x, box.y); g.lineTo(x, box.y + box.h); g.stroke(); tag(g, name, x - 6, box.y + 10);
    }
    g.setLineDash([]);
  }
  return box;
}
/** A right-aligned label that stays readable on any colour. */
function tag(g, text, x, y) {
  g.font = '600 11px system-ui, sans-serif'; g.textAlign = 'right'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(7, 10, 18, .8)'; g.beginPath(); g.roundRect(x - g.measureText(text).width - 5, y - 9, g.measureText(text).width + 10, 18, 5); g.fill();
  g.fillStyle = '#fff'; g.fillText(text, x, y);
}

function pictures(r) {
  let kind = 'time', box;
  const canvas = el('canvas', { attrs: { role: 'img' } }), read = el('output.qi-read');
  const paint = () => {
    const w = canvas.clientWidth;
    if (!w) return;
    box = draw(canvas, r, kind, w, 230, devicePixelRatio);
    canvas.setAttribute('aria-label', (kind === 'time' ? say('Spektrogram') : say('Spektrum rata-rata')) + '. ' + say`Sampai ${kHz(r.reach)}`);
    rest();
  };
  const rest = () => { read.textContent = kind === 'time' ? say`Gelap = pelan (${QUIET} dB), terang = keras (${LOUD} dB)` : r.live ? say('Rata-rata bagian yang didengar, dalam dB') : say('Rata-rata seluruh lagu, dalam dB'); };
  canvas.addEventListener('pointerleave', rest);
  canvas.addEventListener('pointermove', e => {
    const x = (e.offsetX - box.x) / box.w, y = (e.offsetY - box.y) / box.h;
    if (x < 0 || x >= 1 || y < 0 || y >= 1) { rest(); return; }
    if (kind === 'time') read.textContent = [fmt(x * lengthOf(r)), kHz((1 - y) * r.rate / 2), db((r.picture[Math.floor(x * COLS) * ROWS + Math.floor((1 - y) * ROWS)] / 255 - 1) * FLOOR)].join(' · ');
    else read.textContent = [kHz(x * r.rate / 2), db(r.curve[Math.floor(x * r.curve.length)])].join(' · ');
  });
  new ResizeObserver(paint).observe(canvas);
  return Object.assign(el('div.qi-pics', {}, segmented([['time', say('Spektrogram')], ['mean', say('Spektrum rata-rata')]], kind, v => { kind = v; paint(); }), canvas, read), { show(next) { r = next; paint(); } });
}

function report(t, r, header) {
  const [ico, title, text] = verdict(r), parts = groups(r), signs = r.signs.filter(s => s !== 'trace').map(s => sign(r, s)); // the title names that one
  const copy = async () => {
    const lines = [`${t.title} - ${t.artist}`, title, ...signs, ...parts.flatMap(([, rows]) => rows.map(x => `${x.label}: ${x.value}${x.sub ? ` (${x.sub})` : ''}`)),
      ...header.map(n => `${n.firstChild.textContent}: ${n.lastChild.firstChild.textContent}`)];
    await navigator.clipboard.writeText(lines.join('\n'));
    toast(say('Hasil disalin.'));
  };
  const save = () => { const c = document.createElement('canvas'); draw(c, r, 'time', 1200, 560, 2); return savePng(c, say`spektrogram-${slug(t.title)}`); };
  const sides = r.sides.length > 1 ? el('table.qi-sides', {},
    el('thead', {}, el('tr', {}, [say('Kanal'), say('Puncak'), 'RMS', 'DR', 'Clipping'].map(h => el('th', { textContent: h, attrs: { scope: 'col' } })))),
    el('tbody', {}, r.sides.map((s, i) => el('tr', {}, [r.sides.length === 2 ? [say('Kiri'), say('Kanan')][i] : String(i + 1), db(s.peak), db(s.rms), s.range ?? '–', s.clips].map(v => el('td', { textContent: v })))))) : null;
  return [
    el('div.qi-verdict', { dataset: { is: r.verdict } }, icon(ico, { size: 22 }), el('div', {}, el('strong', { textContent: title }), el('p', { textContent: text }),
      signs.length ? el('ul', {}, signs.map(s => el('li', { textContent: s }))) : null)),
    pictures(r),
    ...parts.flatMap(([name, rows], i) => [el('h3.qi-head', { textContent: name }), ...(i === 2 ? header : []), ...rows.map(rowEl), i === 1 ? sides : null]),
    el('div.qi-acts', {}, el('button.pill', { on: { click: copy } }, icon('copy', { size: 17 }), say('Salin hasil')), el('button.pill', { on: { click: save } }, icon('image', { size: 17 }), say('Simpan spektrogram'))),
    el('p.q-hint', { textContent: say('Pemeriksaan ini membaca suaranya, bukan asal-usulnya. Hasil bersih tidak membuktikan file ini sama dengan master aslinya.') }),
  ].filter(Boolean);
}

/** Looks through the file of `t` and shows the result when it is there. `header`: rows with what the file says of itself. */
export function inspectView(t, header) {
  const bar = el('i'), words = el('span', { textContent: say('Memeriksa isi file…') });
  const box = el('div.qi', { attrs: { 'aria-live': 'polite' } }, el('div.qi-wait', {}, words, el('div.progress', {}, bar)), ...header);
  const off = api.sound.onInspect((id, done) => { if (id === t.id) bar.style.width = `${Math.round(done * 100)}%`; });
  api.sound.inspect(t.id).then(r => box.replaceChildren(...report(t, r, header)),
    e => { if (e.message !== 'stopped') box.replaceChildren(el('p.q-hint', { textContent: say('Isi file tidak bisa diperiksa: ') + e.message }), ...header); }).finally(off);
  return box;
}

// ---- Songs from YouTube ----------------------------------------------------------------------------
const LISTEN = 30; // seconds of sound to look at
const RATE = 48000;

/** Looks at the sound of the YouTube song `id` while it plays; nothing of it is kept. `q`: what YouTube says about it. */
export function listenView(id, q, closed, header, codec) {
  const bar = el('i'), words = el('span'), wait = el('div.qi-wait', {}, words, el('div.progress', {}, bar)), found = el('div.qi-found');
  const loud = q?.loudness;
  const box = el('div.qi', {},
    el('div.qi-verdict', { dataset: { is: q ? 'plain' : 'quiet' } }, icon('info', { size: 22 }), el('div', {},
      el('strong', { textContent: q ? say`Stream lossy ${codec}` : say('Detail stream tidak terbaca') }),
      el('p', { textContent: q ? say('YouTube tidak menyediakan lossless. Ini stream terbaik yang dipakai pemutarnya untuk lagu ini.') : say('YouTube tidak memberi keterangannya sekarang. Suaranya tetap bisa diperiksa selama lagunya diputar.') }))),
    wait, found, el('h3.qi-head', { textContent: say('Stream') }), ...header,
    Number.isFinite(loud) ? rowEl(row(say('Kenyaringan'), dec(loud - 14) + ' LUFS', loud > .05 ? say`YouTube memelankannya ${db(loud)}` : say('Menurut YouTube'))) : null);
  const check = createCheck({ rate: RATE, channels: 2, total: RATE * LISTEN });
  let pics = null, seconds = 0, shown = 0, ctx = null;
  const mine = () => player.playing && player.current()?.id === id;
  const tell = () => { words.textContent = mine() ? say`Mendengarkan… ${Math.floor(seconds)} dari ${LISTEN} detik` : seconds ? say('Dijeda. Putar lagu ini lagi untuk melanjutkan.') : say('Putar lagu ini untuk memeriksa suaranya.'); };
  const show = () => {
    const r = check.finish({ trace: false }), ranges = r.sides.map(s => s.range).filter(v => v != null), top = (q?.sampleRate || RATE) / 2;
    r.total = RATE * LISTEN; r.live = true;
    if (r.cutoff?.hz > top * .95) r.cutoff = null; // where every song of this format ends
    if (pics) pics.show(r); else pics = pictures(r);
    found.replaceChildren(pics, el('h3.qi-head', { textContent: say('Pemeriksaan') }), ...[
      reachRow(r, top),
      row(say('Kiri dan kanan'), r.mono ? say('Sama persis') : say('Berbeda'), r.mono ? say('Terdengar mono') : ''),
      ranges.length ? row(say('Rentang dinamis'), 'DR' + Math.round(ranges.reduce((a, b) => a + b) / ranges.length), say('Dari bagian yang didengar')) : null,
    ].filter(Boolean).map(rowEl), effectiveRate() !== 1 ? el('p.q-hint', { textContent: say('Kecepatan lagu sedang diubah, jadi frekuensinya bisa ikut bergeser.') }) : '');
  };
  const timer = setInterval(tell, 500);
  const stop = () => { clearInterval(timer); ctx?.close(); ctx = null; };
  closed.addEventListener('abort', stop);
  tell();
  (async () => {
    const stream = await captureAudio();
    if (closed.aborted) return;
    ctx = new AudioContext({ sampleRate: RATE });
    const own = ctx;
    await own.audioWorklet.addModule('js/tap-worklet.js');
    if (closed.aborted) return;
    const tap = new AudioWorkletNode(own, 'tap', { channelCount: 2, channelCountMode: 'explicit' });
    own.createMediaStreamSource(stream).connect(tap).connect(own.destination);
    tap.port.onmessage = ({ data }) => {
      if (!ctx || !mine()) return; // another song has begun
      check.feed(data);
      seconds += data.length / 2 / RATE;
      bar.style.width = `${Math.min(100, seconds / LISTEN * 100)}%`;
      if (seconds >= shown + 1) { shown = Math.floor(seconds); show(); }
      if (seconds >= LISTEN) { stop(); show(); wait.remove(); }
    };
  })().catch(e => { stop(); console.warn('listen', e); wait.replaceChildren(el('span', { textContent: say('Suaranya tidak bisa diperiksa: ') + e.message })); });
  return box;
}
