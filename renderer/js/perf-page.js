// The Performance page: a mode for weak and strong PCs, each effect on its own, and a 3-second test.
import { state, on, emit, setSetting } from './state.js';
import { el, icon, segmented, toggle, toast, fill } from './ui.js';
import { group, item, rowEl, choices } from './rows.js';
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
        onFrame(t, frames.slice(-30));
        if (t < SETTLE + TEST) requestAnimationFrame(step); else done(true);
      };
      requestAnimationFrame(step);
    });
    return ended ? judge(frames, specs.hz) : null;
  } finally { testing = false; applyPerf(); }
}

export function performanceRows() {
  const s = state.settings;
  let result = null;
  const eyebrow = el('small.eyebrow'), name = el('strong.pf-name'), line = el('p.muted', { attrs: { 'aria-live': 'polite' } });
  const big = el('b'), unit = el('small'), foot = el('div.pf-foot');
  const bars = EFFECTS.map((k, i) => el('i', { style: `transition-delay:${i * 32}ms` }));
  const marks = EFFECTS.map(k => el('span', { title: NAMES[k] }, icon(ICONS[k], { size: 16 })));
  const hero = el('section.surface.pf-hero', {},
    el('div.pf-top', {}, el('div', {}, eyebrow, name, line), el('div.pf-count', {}, big, unit)),
    el('div.pf-bars', { attrs: { 'aria-hidden': 'true' } }, ...bars), el('div.pf-marks', { attrs: { 'aria-hidden': 'true' } }, ...marks), foot);
  const modes = el('div'), details = el('section.surface.settings-group'), rule = el('p.set-caption');
  const testBtn = el('button.pill', { on: { click: () => test() } });
  const testRow = rowEl('gauge', say('Tes PC ini'), ' ', testBtn), testHint = testRow.querySelector('small');

  const pick = v => {
    // Custom begins with what is on now, so nothing jumps.
    if (v === 'custom' && !s.perfCustom) s.perfCustom = { ...fx, frost: fx.frost || !s.glass, highRefresh: fx.highRefresh || specs.hz <= 61 };
    result = null;
    setSetting('perfLevel', v);
  };
  const row = k => {
    const custom = s.perfLevel === 'custom', want = s.perfCustom?.[k] ?? true, set = v => setSetting('perfCustom', { ...s.perfCustom, [k]: v });
    const why = k === 'frost' && !s.glass ? say('Perlu gaya Kaca di Tampilan') : k === 'lens' && !fx.frost ? say('Perlu kaca buram') : k === 'highRefresh' && specs.hz <= 61 ? say('Layar ini hanya 60 Hz') : '';
    const hint = why || { frost: say('Yang ada di belakang panel terlihat buram'), lens: say('Tepi bar pemutar membiaskan halaman di belakangnya'), lyricBlur: say('Tanpa ini, baris lain cukup dibuat pudar'),
      moving: say('Cahaya di bar pemutar dan latar mode ambient'), motion: say('Perpindahan halaman, tombol, dan lirik'), highRefresh: say('Lirik digambar mengikuti layar, bukan sekitar 60 kali per detik'),
      pictures: say('Hemat memakai sampul yang lebih kecil, jadi RAM lebih ringan'), video: say('Untuk kartu lirik dan poster') }[k];
    const two = { pictures: [say('Normal'), say('Hemat')], video: ['1080p', '720p'] }[k];
    if (!custom || why) return rowEl(ICONS[k], NAMES[k], hint, el('span.set-value', { textContent: two ? two[fx[k] ? 0 : 1] : fx[k] ? say('Aktif') : say('Mati') }));
    return two ? rowEl(ICONS[k], NAMES[k], hint, segmented([[true, two[0]], [false, two[1]]], want, set)) : item(ICONS[k], toggle(NAMES[k], want, set, hint));
  };

  const drawHero = () => {
    const count = EFFECTS.filter(k => fx[k]).length, auto = s.perfLevel === 'auto';
    eyebrow.textContent = result ? say('Hasil tes') : auto ? say('Otomatis') : say('Mode performa');
    name.textContent = levelName(result ? result.pick : used);
    line.textContent = result ? say`Cocok untuk PC ini. ${Math.round(result.slow * 100)}% frame lambat · RAM ${Math.max(1, Math.round(specs.ram / 1024))} GB · layar ${specs.hz} Hz`
      : auto ? (lowBattery ? say('Baterai tinggal sedikit, jadi dibuat hemat.') : s.perfTest ? say('Disetel dari hasil tes PC ini.') : say('Disetel untuk PC ini.')) : LEVEL_HINTS[s.perfLevel];
    big.textContent = result ? result.fps : count; unit.textContent = result ? 'fps' : say`/${EFFECTS.length} efek`;
    bars.forEach((b, i) => { b.classList.toggle('on', fx[EFFECTS[i]]); b.style.scale = ''; });
    marks.forEach((m, i) => m.classList.toggle('on', fx[EFFECTS[i]]));
    const inUse = result && (result.pick === used);
    fill(foot, ...(result ? [
      el('button.pill.primary', { textContent: inUse ? say('Sedang dipakai') : say`Pakai ${levelName(result.pick)}`, disabled: inUse, on: { click: () => pick(result.pick) } }),
      el('button.pill', { textContent: say('Tutup'), on: { click: () => { result = null; draw(); } } }),
    ] : [el('small.faint', { textContent: say`${count} dari ${EFFECTS.length} efek aktif` })]));
  };
  const drawTest = () => {
    const last = s.perfTest;
    testBtn.textContent = last ? say('Tes lagi') : say('Mulai tes'); testBtn.disabled = testing;
    testHint.textContent = last ? say`Terakhir: cocok ${levelName(last.pick)}, ${last.fps} fps` : say('Uji kelancaran selama 3 detik');
  };
  const draw = () => {
    if (testing) return;
    drawHero(); drawTest();
    fill(modes, el('section.surface.settings-group.pf-modes', {}, choices(Object.keys(LEVEL_HINTS).map(l => [l, levelName(l), LEVEL_HINTS[l]]), s.perfLevel, pick)));
    fill(details, ...EFFECTS.map(row));
    rule.textContent = s.perfLevel === 'custom' ? say('Berlaku langsung.') : say('Pilih Kustom untuk mengubahnya satu per satu.');
  };
  async function test() {
    if (testing) return;
    result = null;
    eyebrow.textContent = say('Tes PC ini'); name.textContent = say('Mengukur…'); line.textContent = say('Tetap di layar ini.'); unit.textContent = 'fps'; big.textContent = '–'; testBtn.disabled = true;
    fill(foot, el('small.faint', { textContent: say('Mengukur setiap frame dengan semua efek aktif') }));
    bars.forEach(b => { b.classList.add('on'); b.style.transition = 'none'; });
    const got = await runTest(hero, (t, frames) => {
      bars.forEach((b, i) => { b.style.scale = `1 ${(.55 + .45 * Math.sin(t / 210 - i * .7)).toFixed(3)}`; });
      if (frames.length > 5) big.textContent = Math.round(frames.length * 1000 / frames.reduce((a, b) => a + b, 0));
    });
    bars.forEach(b => { b.style.transition = ''; });
    if (got) { result = got; setSetting('perfTest', got); } else if (hero.isConnected) toast(say('Tesnya berhenti karena jendelanya ditutup.'));
    draw();
  }

  let shown = false;
  const off = on('perf', () => { if (hero.isConnected) { shown = true; draw(); } else if (shown) off(); });
  draw();
  requestAnimationFrame(() => { shown = true; });
  // The screen may have changed since the app was opened.
  api.app.specs().then(now => { if (now.hz !== specs.hz) { specs = now; applyPerf(); } }, () => {});
  return [hero, ...group(say('Mode')).slice(0, 1), modes, ...group(null, testRow), ...group(say('Rincian')).slice(0, 1), details, rule];
}
