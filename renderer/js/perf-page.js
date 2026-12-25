// The Performance page: a mode for weak and strong PCs, each effect on its own, and a 3-second test.
import { state, on, whileShown, emit, setSetting } from './state.js';
import { el, icon, segmented, toggle, toast, fill } from './ui.js';
import { group, item, rowEl } from './rows.js';
import { EFFECTS, fx, decide, judge } from './perf.mjs';
import { say } from './i18n.js';

const api = window.api;
const LOW = .2, SETTLE = 500, TEST = 3000; // battery left; ms before and during the test
let specs = { ram: 8192, cores: 8, hz: 60, software: false }, lowBattery = false, testing = false, used = 'balanced';

const levelName = l => ({ auto: say('Otomatis'), saver: say('Hemat'), balanced: say('Seimbang'), max: say('Maksimal'), custom: say('Kustom') }[l]);
const LEVEL_HINTS = {
  auto: say('Sesuai kemampuan PC ini.'), saver: say('Paling ringan, untuk laptop dengan RAM kecil.'), balanced: say('Hampir semua efek, dengan batas aman.'),
  max: say('Semua efek aktif.'), custom: say('Atur setiap pilihan.'),
};
const ICONS = { frost: 'image', lens: 'search', lyricBlur: 'lyrics', moving: 'sparkles', motion: 'wave', highRefresh: 'gauge', pictures: 'disc', video: 'video' };
const NAMES = {
  frost: say('Kaca buram'), lens: say('Lensa kaca'), lyricBlur: say('Blur baris lirik'), moving: say('Cahaya dan latar bergerak'), motion: say('Animasi halus'),
  highRefresh: say('Refresh rate tinggi'), pictures: say('Kualitas gambar'), video: say('Kualitas video yang dibagikan'),
};

/** Puts the chosen mode into effect. */
export function applyPerf() {
  const s = state.settings, got = decide({ level: testing ? 'max' : s.perfLevel, custom: s.perfCustom, specs, glass: s.glass, lowBattery, tested: s.perfTest?.pick });
  used = got.level;
  Object.assign(fx, got.effects);
  const c = document.body.classList;
  c.toggle('no-frost', !fx.frost); c.toggle('lens-on', fx.lens); c.toggle('no-lyric-blur', !fx.lyricBlur); c.toggle('still-light', !fx.moving); c.toggle('no-motion', !fx.motion);
  emit('perf');
}

/** Before the first page: learns what this PC can do, then keeps an eye on the battery. */
export async function startPerf() {
  specs = await api.app.specs().catch(() => specs);
  applyPerf();
  const battery = await navigator.getBattery?.().catch(() => null);
  if (!battery) return;
  const look = () => { const low = !battery.charging && battery.level <= LOW; if (low !== lowBattery) { lowBattery = low; applyPerf(); } };
  battery.addEventListener('levelchange', look); battery.addEventListener('chargingchange', look);
  look();
}
on('settings', k => { if (k === 'glass' || k === 'perfLevel' || k === 'perfCustom' || k === 'perfTest') applyPerf(); });

/** Times every frame with all effects on. Null when the page was left or the window put away. */
async function runTest(node, onFrame) {
  testing = true;
  applyPerf();
  try {
    const frames = [];
    const ended = await new Promise(done => {
      let first = 0, last = 0;
      const step = now => {
        first ||= now;
        const took = now - last, t = now - first;
        if (!node.isConnected || (last && took > 1500)) { done(false); return; }
        if (last && t > SETTLE) frames.push(took);
        last = now;
        onFrame(t, frames);
        if (t < SETTLE + TEST) requestAnimationFrame(step); else done(true);
      };
      requestAnimationFrame(step);
    });
    return ended ? judge(frames, specs.hz) : null;
  } finally { testing = false; applyPerf(); }
}

const svg = (tag, attrs, ...kids) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); n.append(...kids); return n; };

/** The ring: one part per effect, or a gauge while the test runs. */
function ring() {
  const arc = (cls, extra) => svg('circle', { class: cls, cx: 60, cy: 60, r: 52, ...extra });
  const parts = EFFECTS.map((k, i) => arc('pf-part', { pathLength: 80, 'stroke-dasharray': '6.4 73.6', transform: `rotate(${i * 45 - 90 + 3.6} 60 60)`, style: `transition-delay:${i * 28}ms` }));
  const gauge = arc('pf-gauge', { pathLength: 100, 'stroke-dasharray': '0 100', transform: 'rotate(-90 60 60)' });
  const big = el('b'), unit = el('small');
  const node = el('div.pf-ring', { attrs: { 'aria-hidden': 'true' } }, svg('svg', { viewBox: '0 0 120 120' }, arc('pf-track', {}), ...parts, gauge), el('span', {}, big, unit));
  return {
    node,
    effects() {
      node.classList.remove('gauging');
      parts.forEach((p, i) => p.classList.toggle('on', fx[EFFECTS[i]]));
      big.textContent = EFFECTS.filter(k => fx[k]).length; unit.textContent = say`dari ${EFFECTS.length} efek`;
    },
    fps(value, share) {
      node.classList.add('gauging');
      gauge.setAttribute('stroke-dasharray', `${Math.max(.01, Math.min(1, share) * 100).toFixed(1)} 100`);
      big.textContent = value ?? '–'; unit.textContent = 'fps';
    },
  };
}

/** How smooth each moment of the test was: the line stays at the top as long as the screen gets every frame it can show. */
function drawGraph(canvas, frames, hz, whole = SETTLE + TEST) {
  const w = canvas.clientWidth * devicePixelRatio, h = canvas.clientHeight * devicePixelRatio, g = canvas.getContext('2d');
  if (!w) return;
  if (canvas.width !== Math.round(w) || canvas.height !== Math.round(h)) { canvas.width = w; canvas.height = h; } else g.clearRect(0, 0, w, h);
  const pad = 3 * devicePixelRatio, points = [];
  let time = 0, smooth = 1;
  for (const took of frames) { time += took; smooth += (Math.min(1, 1000 / hz / took) - smooth) * .25; points.push([time / (whole - SETTLE) * w, pad + (1 - smooth) * (h - pad * 2)]); }
  const colour = getComputedStyle(canvas).color;
  g.strokeStyle = colour; g.lineWidth = devicePixelRatio; g.globalAlpha = .28; g.setLineDash([3 * devicePixelRatio, 4 * devicePixelRatio]);
  g.beginPath(); g.moveTo(0, pad); g.lineTo(w, pad); g.stroke();
  if (points.length < 2) return;
  g.setLineDash([]); g.globalAlpha = 1; g.lineWidth = 2 * devicePixelRatio; g.lineJoin = 'round';
  g.beginPath(); for (const p of points) g.lineTo(...p); g.stroke();
  g.lineTo(points.at(-1)[0], h); g.lineTo(points[0][0], h); g.closePath();
  g.globalAlpha = .16; g.fillStyle = colour; g.fill(); g.globalAlpha = 1;
}

export function performanceRows() {
  const s = state.settings;
  let result = null, record = []; // what the test found, and every frame it timed
  const eyebrow = el('small.eyebrow'), name = el('strong.pf-name'), line = el('p.muted', { attrs: { 'aria-live': 'polite' } });
  const dial = ring(), chips = el('div.pf-chips'), foot = el('div.pf-foot'), graph = el('canvas.pf-graph', { attrs: { 'aria-hidden': 'true' } });
  const hero = el('section.surface.pf-hero', {}, dial.node, el('div.pf-words', {}, eyebrow, name, line, chips), foot);
  const testBtn = el('button.pill', { on: { click: () => test() } }), testHint = el('small.pf-hint');

  // Custom begins with what is on now, so nothing jumps.
  const asNow = () => ({ ...fx, frost: fx.frost || !s.glass, highRefresh: fx.highRefresh || specs.hz <= 61 });
  const pick = v => {
    if (v === 'custom' && !s.perfCustom) s.perfCustom = asNow();
    result = null;
    setSetting('perfLevel', v);
  };
  /** One effect on its own. From another mode this moves to Custom, and says so. */
  const change = (k, v) => {
    result = null;
    if (s.perfLevel === 'custom') { setSetting('perfCustom', { ...s.perfCustom, [k]: v }); return; }
    const before = [s.perfLevel, s.perfCustom];
    s.perfCustom = { ...asNow(), [k]: v };
    setSetting('perfLevel', 'custom');
    toast(say('Mode menjadi Kustom.'), { action: { label: say('Urungkan'), run: () => { s.perfCustom = before[1]; setSetting('perfLevel', before[0]); } } });
  };

  // ---- Modes
  const cards = Object.keys(LEVEL_HINTS).map(l => {
    const note = el('span.pf-note'), pips = l === 'auto' ? null : el('span.pf-pips', { attrs: { 'aria-hidden': 'true' } }, ...EFFECTS.map(() => el('i')));
    const node = el('button.pf-mode' + (l === 'auto' || l === 'custom' ? '.wide' : ''), { attrs: { role: 'radio' }, on: { click: () => { if (s.perfLevel !== l || result) pick(l); } } },
      el('span.pf-mode-words', {}, el('strong', { textContent: levelName(l) }), el('small', { textContent: LEVEL_HINTS[l] })), pips ?? note, el('span.pf-tick', {}, icon('check', { size: 14 })));
    return { node, sync() {
      const now = s.perfLevel === l;
      node.classList.toggle('on', now); node.setAttribute('aria-checked', String(now));
      const got = decide({ level: l, custom: s.perfCustom ?? asNow(), specs, glass: s.glass, lowBattery, tested: s.perfTest?.pick });
      note.textContent = levelName(got.level);
      const n = EFFECTS.filter(k => got.effects[k]).length;
      if (pips) { [...pips.children].forEach((p, i) => p.classList.toggle('on', i < n)); node.title = say`${n} dari ${EFFECTS.length} efek aktif`; }
    } };
  });

  // ---- Effects: built once, so that the switch under the finger keeps its focus and its motion.
  const HINTS = { frost: say('Yang ada di belakang panel terlihat buram'), lens: say('Tepi bar pemutar membiaskan halaman di belakangnya'), lyricBlur: say('Tanpa ini, baris lain cukup dibuat pudar'),
    moving: say('Cahaya dan piringan di bar pemutar, dan latar mode ambient'), motion: say('Perpindahan halaman, tombol, dan lirik'), highRefresh: say('Lirik digambar mengikuti layar, bukan sekitar 60 kali per detik'),
    pictures: say('Hemat memakai sampul yang lebih kecil, jadi RAM lebih ringan'), video: say('Untuk kartu lirik dan poster') };
  const PAIRS = { pictures: [say('Normal'), say('Hemat')], video: ['1080p', '720p'] };
  const effects = EFFECTS.map(k => {
    const two = PAIRS[k];
    let shown = null;
    const seg = () => segmented([[true, two[0]], [false, two[1]]], shown = fx[k], v => { shown = v; change(k, v); });
    const node = two ? rowEl(ICONS[k], NAMES[k], HINTS[k], seg()) : item(ICONS[k], toggle(NAMES[k], fx[k], v => change(k, v), HINTS[k]));
    const hint = node.querySelector('small'), input = node.querySelector('input');
    return { node, sync() {
      const why = k === 'frost' && !s.glass ? say('Perlu gaya Kaca di Tampilan') : k === 'lens' && !fx.frost ? say('Perlu kaca buram') : k === 'highRefresh' && specs.hz <= 61 ? say('Layar ini hanya 60 Hz') : '';
      hint.textContent = why || HINTS[k];
      node.classList.toggle('lit', fx[k]); node.classList.toggle('barred', !!why);
      if (input) { input.checked = fx[k]; input.disabled = !!why; } else if (shown !== fx[k]) node.querySelector('.seg').replaceWith(seg());
    } };
  });

  const drawHero = () => {
    const auto = s.perfLevel === 'auto', last = s.perfTest;
    eyebrow.textContent = result ? say('Hasil tes') : auto ? say('Otomatis') : say('Mode performa');
    name.textContent = levelName(result ? result.pick : used);
    line.textContent = result ? say`Cocok untuk PC ini. ${Math.round(result.slow * 100)}% frame lambat.`
      : auto ? (lowBattery ? say('Baterai tinggal sedikit, jadi dibuat hemat.') : last ? say('Disetel dari hasil tes PC ini.') : say('Disetel untuk PC ini.')) : LEVEL_HINTS[s.perfLevel];
    fill(chips, ...[`RAM ${Math.max(1, Math.round(specs.ram / 1024))} GB`, say`${specs.cores} thread`, `${specs.hz} Hz`].map(t => el('span', { textContent: t })));
    if (result) dial.fps(result.fps, result.fps / specs.hz); else dial.effects();
    testBtn.textContent = last ? say('Tes lagi') : say('Tes PC ini'); testBtn.disabled = false;
    testHint.textContent = last ? say`Terakhir: cocok ${levelName(last.pick)}, ${last.fps} fps` : say('Uji kelancaran selama 3 detik');
    const inUse = result && result.pick === used;
    fill(foot, ...(result ? [graph,
      el('button.pill.primary', { textContent: inUse ? say('Sedang dipakai') : say`Pakai ${levelName(result.pick)}`, disabled: inUse, on: { click: () => pick(result.pick) } }),
      el('button.pill', { textContent: say('Tutup'), on: { click: () => { result = null; draw(); } } }),
    ] : [testHint, testBtn]));
    if (result) drawGraph(graph, record, specs.hz);
  };
  const draw = () => {
    if (testing) return;
    drawHero();
    for (const part of [...cards, ...effects]) part.sync();
  };
  async function test() {
    if (testing) return;
    result = null;
    eyebrow.textContent = say('Tes PC ini'); name.textContent = say('Mengukur…'); line.textContent = say('Tetap di layar ini.');
    testBtn.textContent = say('Mengukur…'); testBtn.disabled = true;
    fill(foot, graph, testBtn);
    dial.fps(null, 0);
    // Gauge and graph are drawn on every frame on purpose: that makes the glass redraw, which is what a weak PC can't keep up with.
    const got = await runTest(hero, (t, frames) => {
      const recent = frames.slice(-30);
      record = frames;
      dial.fps(recent.length > 5 ? Math.round(recent.length * 1000 / recent.reduce((a, b) => a + b, 0)) : null, t / (SETTLE + TEST));
      drawGraph(graph, frames, specs.hz);
    });
    if (got) { result = got; setSetting('perfTest', got); } else if (hero.isConnected) toast(say('Tesnya berhenti karena jendelanya ditutup.'));
    draw();
  }

  let shown = false;
  whileShown(hero, ['perf'], () => { if (hero.isConnected) { shown = true; draw(); } });
  draw();
  requestAnimationFrame(() => { shown = true; });
  // The screen may have changed since the app was opened.
  api.app.specs().then(now => { if (now.hz !== specs.hz) { specs = now; applyPerf(); } }, () => {});
  return [hero, ...group(say('Mode')).slice(0, 1), el('div.pf-modes', { attrs: { role: 'radiogroup', 'aria-label': say('Mode performa') } }, ...cards.map(c => c.node)),
    ...group(say('Efek')).slice(0, 1), el('section.settings-group.pf-effects', {}, ...effects.map(e => e.node)), el('p.set-caption', { textContent: say('Mengubah satu efek memindahkan mode ke Kustom.') })];
}
