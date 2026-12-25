// Bentuk suara: sound styles, saved sounds, headphone correction, the feel pad, bass, room, speed and the curve.
import { state, save, setSetting, newId, on, whileShown } from './state.js';
import { applyRate, outputNow, outputName, isHeadset } from './player.js';
import { el, icon, iconBtn, fill, fold as foldPart, sheet, slider, toast, debounce, clamp } from './ui.js';
import { SHELF, bandsOf, shelvesOf, turnOf } from './styles.mjs';
import { registerPage, head, prompt2 } from './views.js';
import { group, linkRow } from './rows.js';
import { STYLES, pushEngine, roomLabel, setStyle } from './controls.js';
import { BANDS, LIMIT, STARTS, compose, decompose, feelName, headroomDb, parseEq, parseIndex, bandFilters, responseDb } from './tone.js';
import { say, locale, point } from './i18n.js';

const api = window.api;
const FLAT = BANDS.map(() => 0);
const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 0.01);
const LABELS = ['32', '64', '125', '250', '500', '1K', '2K', '4K', '8K', '16K'];

const KEPT = ['tone', 'treble', 'turn', 'reverb', 'style']; // what a saved sound remembers
const isNow = x => { const s = state.settings; return same(x.tone, s.tone) && (x.treble ?? 0) === s.treble && x.turn === s.turn && x.reverb === s.reverb && (x.style ?? 'normal') === s.style; };
/** What the hand-made part of the sound is called: a saved sound, a starting sound, or how it feels. */
export function shapeName() {
  const s = state.settings, plain = s.turn === 1 && !s.reverb && !s.treble, own = state.sounds.find(isNow);
  if (own) return own.name;
  if (plain && same(s.tone, FLAT)) return say('Semua asli');
  return (plain && STARTS.find(x => same(x[3], s.tone))?.[1]) || feelName(decompose(s.tone));
}

// ---- Headphone correction (Dengar pakai) ---------------------------------------------------------
const deviceKey = () => outputName() || say('Perangkat sistem');
/** The correction for the device in use, remembered per device. */
export const currentFix = () => { const f = state.settings.headphones[deviceKey()]; return f?.filters ? f : null; };
function setFix(fix) {
  setSetting('headphones', { ...state.settings.headphones, [deviceKey()]: fix });
  pushEngine();
}
let models = null;
function fixSheet(done) {
  const device = deviceKey(), status = el('p.muted'), list = el('div.list');
  const s = sheet(say('Dengar pakai'), el('div.stack', {},
    el('p.muted', { textContent: say`Terhubung: ${device}` }),
    outputNow() && !isHeadset(outputNow()) ? el('p.faint', { textContent: say('Koreksi hanya untuk headphone. Windows menyebut perangkat ini speaker.') }) : null,
    el('div.searchbox', {}, icon('search'), el('input', { type: 'search', placeholder: say('Cari model headphone'), attrs: { 'aria-label': say('Cari model headphone') }, on: { input: debounce(e => find(e.target.value), 120) } })),
    status, list,
    el('div.row-center', {},
      el('button.pill', { textContent: say('Biarkan asli'), on: { click: () => { setFix({ name: '' }); done(); s.close(); } } }),
      el('button.pill', { textContent: say('Koreksi dari file'), on: { click: () => file.click() } })),
    el('p.faint', { textContent: say('Data headphone dari proyek AutoEq (lisensi MIT).') })), { cls: 'sheet-fix' });
  const use = (name, by, text) => {
    const eq = parseEq(text);
    if (!eq) { toast(say('Berkas itu tidak berisi koreksi yang bisa dibaca.')); return; }
    setFix({ name, by, filters: eq.filters });
    toast(say`Dikoreksi: ${name}`);
    done(); s.close();
  };
  const file = el('input', { type: 'file', accept: '.txt', on: { change: async e => { const f = e.target.files[0]; if (f) use(f.name.replace(/( ParametricEQ)?\.txt$/i, ''), '', await f.text()); } } });
  const pick = async m => {
    status.textContent = say`Mengambil koreksi ${m.name}…`;
    try { use(m.name, m.by, await api.autoEq.fetch(m.dir)); } catch { status.textContent = say('Koreksi belum bisa diambil. Coba lagi.'); }
  };
  function find(q) {
    const want = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!models) return;
    if (!want.length) { status.textContent = say`${models.length.toLocaleString(locale)} pengukuran. Ketik model headphone-mu.`; list.replaceChildren(); return; }
    const hits = models.filter(m => { const n = m.name.toLowerCase(); return want.every(w => n.includes(w)); }).slice(0, 40);
    status.textContent = hits.length ? '' : say('Model ini belum ada di daftar');
    fill(list, ...hits.map(m => el('button.choice', { on: { click: () => pick(m) } }, el('div.choice-main', {}, el('strong', { textContent: m.name }), m.by ? el('small', { textContent: say`Diukur oleh ${m.by}` }) : null))));
  }
  const load = async () => {
    status.textContent = say('Memuat daftar headphone…');
    try { models ??= parseIndex(await api.autoEq.index()); find(s.panel.querySelector('input').value); }
    catch { fill(status, say('Daftar belum bisa dimuat. '), el('button.link', { textContent: say('Coba lagi'), on: { click: load } })); }
  };
  load();
}

// ---- Page ---------------------------------------------------------------------------------------------
const place = ({ x, y }) => `left:${(Math.max(-1, Math.min(1, x)) + 1) * 50}%;top:${(1 - Math.max(-1, Math.min(1, y))) * 50}%`;
const db = v => `${v > 0 ? '+' : ''}${v.toFixed(1).replace('.', point)} dB`;

registerPage('tone', () => {
  const s = state.settings;
  let feel = decompose(s.tone), queued = 0;

  // A drag gives many values a frame; the engine and the page get one of them.
  const later = () => { queued ||= requestAnimationFrame(() => { queued = 0; pushEngine(); draw(); }); };
  /** Uses new bands. `keep` holds the pad's point, so it doesn't creep by rounding while it is dragged. */
  const setTone = (tone, keep) => { setSetting('tone', tone); feel = keep ?? decompose(tone); later(); };
  const setTurn = v => { setSetting('turn', v); applyRate(); later(); };
  const setRoom = v => { setSetting('reverb', v); later(); };
  const setShelf = (k, v) => { setSetting(k, v); later(); };
  const wear = x => { setSetting('treble', x.treble ?? 0); setSetting('style', x.style ?? 'normal'); setSetting('reverb', x.reverb); setTurn(x.turn); setTone([...x.tone]); };
  const plainNow = () => s.tempo === 1 && !s.pitch && s.style === 'normal' && s.turn === 1 && !s.reverb && !s.treble && same(s.tone, FLAT);

  // Pilih suara: the styles, then what was saved.
  const tile = (key, label, hint) => el('button.st-tile' + (key === 'normal' ? '.wide' : ''), { dataset: { key }, attrs: { role: 'radio' }, on: { click: () => { setStyle(key); draw(); } } },
    el('span.st-ic', {}, icon('sty-' + key)), el('strong', { textContent: label }), el('small', { textContent: hint }), icon('check', { size: 18, cls: 'st-check' }));
  const styles = el('div.st-grid', { attrs: { role: 'radiogroup', 'aria-label': say('Gaya suara') } }, ...STYLES.map(x => tile(...x)));
  const about = el('p.st-line'), mine = el('div.st-grid.st-mine');
  const drop = x => {
    const at = state.sounds.indexOf(x);
    state.sounds = state.sounds.filter(y => y !== x); save('sounds'); drawMine();
    toast(say`"${x.name}" dihapus`, { action: { label: say('Urungkan'), run: () => { state.sounds.splice(at, 0, x); save('sounds'); drawMine(); } } });
  };
  const keepSound = async () => {
    const name = (await prompt2(say('Simpan suara ini'), ''))?.trim();
    if (!name) return;
    state.sounds.push({ id: newId('s'), name: name.slice(0, 40), ...Object.fromEntries(KEPT.map(k => [k, structuredClone(s[k])])) });
    save('sounds'); drawMine();
  };
  const allPlain = () => {
    const before = Object.fromEntries([...KEPT, 'tempo', 'pitch'].map(k => [k, structuredClone(s[k])]));
    const all = x => { for (const k of ['tempo', 'pitch']) setSetting(k, x[k]); wear(x); };
    all({ tone: FLAT, turn: 1, reverb: 0, tempo: 1, pitch: 0 });
    toast(say('Semua kembali asli'), { action: { label: say('Urungkan'), run: () => all(before) } });
  };
  const drawMine = () => {
    const plain = plainNow();
    fill(mine,
      el('button.st-tile', { disabled: plain, on: { click: keepSound } }, el('span.st-ic', {}, icon('plus')), el('strong', { textContent: say('Simpan') }), el('small', { textContent: say('Pakai lagi kapan saja') })),
      el('button.st-tile', { disabled: plain, on: { click: allPlain } }, el('span.st-ic', {}, icon('undo')), el('strong', { textContent: say('Semua asli') }), el('small', { textContent: say('Hapus gaya dan aturan manual') })),
      ...state.sounds.map(x => el('div.st-own', {}, el('button.st-tile' + (isNow(x) ? '.on' : ''), { attrs: { 'aria-pressed': String(isNow(x)) }, on: { click: () => wear(x) } },
        el('span.st-ic', {}, icon('sty-' + (x.style ?? 'normal'))), el('strong', { textContent: x.name }), el('small', { textContent: summary(x) })), iconBtn('x', say`Hapus "${x.name}"`, () => drop(x), { size: 14 }))));
  };

  // Dengar pakai
  const ear = linkRow('headphones', deviceKey(), null, () => fixSheet(draw));

  // Dengar asli: held down, the song sounds as recorded.
  const compare = el('button.pill.hold', { attrs: { 'aria-pressed': 'false' } }, icon('volume', { size: 16 }), el('span', { textContent: say('Tahan: dengar asli') }));
  const hold = down => { if (compare.classList.contains('on') === down) return; compare.classList.toggle('on', down); compare.setAttribute('aria-pressed', String(down)); compare.children[1].textContent = down ? say('Suara asli diputar') : say('Tahan: dengar asli'); pushEngine({ plain: down }); };
  compare.addEventListener('pointerdown', e => { compare.setPointerCapture(e.pointerId); hold(true); });
  for (const e of ['pointerup', 'pointercancel', 'blur']) compare.addEventListener(e, () => hold(false));
  compare.addEventListener('keydown', e => { if (e.code === 'Space' || e.key === 'Enter') { e.preventDefault(); hold(true); } });
  compare.addEventListener('keyup', () => hold(false));

  const svg = (tag, cls) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); if (cls) n.setAttribute('class', cls); return n; };
  const chart = cls => { const n = svg('svg', cls), a = svg('path', 'c-sum'), b = svg('path', 'c-own'); n.setAttribute('viewBox', '0 0 1000 280'); n.setAttribute('preserveAspectRatio', 'none'); n.setAttribute('aria-hidden', 'true'); n.append(a, b); return n; };

  // Atur manual: warm to bright across, open to near upwards.
  const knob = el('i.feel-knob'), name = el('strong'), tip = el('small.muted');
  // Ready-made tones: a dot in the field and its name below; either one lights up the other.
  const starts = STARTS.map(([, label, hint, tone]) => {
    const use = () => setTone([...tone]), p = decompose(tone);
    const dot = el('button.feel-dot' + (p.y > 0.6 ? '.low' : ''), { style: place(p), tabIndex: -1, attrs: { 'aria-hidden': 'true' }, on: { pointerdown: e => e.stopPropagation(), click: use } }, el('span', { textContent: label }));
    const pick = el('button.pill.small.feel-start', { textContent: label, title: hint, on: { click: use } });
    for (const [a, b] of [[dot, pick], [pick, dot]]) for (const [when, on] of [['pointerenter', true], ['pointerleave', false], ['focus', true], ['blur', false]]) a.addEventListener(when, () => b.classList.toggle('near', on));
    return { dot, pick, hint, tone };
  });
  const side = (cls, ic, label) => el('span.feel-side.' + cls, {}, icon(ic, { size: 15 }), label);
  const shape = chart('feel-curve');
  const pad = el('div.feel', { tabIndex: 0, attrs: { role: 'application', 'aria-label': say('Rasa. Panah kiri dan kanan: hangat ke terang. Panah atas dan bawah: dekat ke lapang.') } },
    el('i.feel-glow'), shape, el('i.feel-line.across'), el('i.feel-line.down'),
    side('f-l', 'flame', say('Hangat')), side('f-r', 'sun', say('Terang##nada')), side('f-t', 'user', say('Dekat')), side('f-b', 'expand', say('Lapang')), ...starts.map(x => x.dot), knob);
  const neutral = el('button.link', { textContent: say('Kembali ke tengah'), on: { click: () => { const p = { ...feel, x: 0, y: 0 }; setTone(compose(p), p); } } });
  const moveTo = (x, y) => { const p = { ...feel, x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) }; setTone(compose(p), p); };
  let grab = null;
  pad.addEventListener('pointerdown', e => {
    if (e.button) return;
    const b = pad.getBoundingClientRect(), at = [(e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2];
    const near = Math.hypot((at[0] - feel.x) * b.width / 2, (at[1] - feel.y) * b.height / 2) < 24; // taken by the knob it doesn't jump
    grab = near ? [feel.x - at[0], feel.y - at[1]] : [0, 0];
    pad.setPointerCapture(e.pointerId); pad.classList.add('held');
    if (!near) moveTo(...at);
  });
  pad.addEventListener('pointermove', e => { if (!grab) return; const b = pad.getBoundingClientRect(); moveTo((e.clientX - b.left) / b.width * 2 - 1 + grab[0], 1 - (e.clientY - b.top) / b.height * 2 + grab[1]); });
  for (const e of ['pointerup', 'pointercancel']) pad.addEventListener(e, () => { grab = null; pad.classList.remove('held'); });
  pad.addEventListener('dblclick', e => { if (e.target === pad) moveTo(0, 0); });
  pad.addEventListener('keydown', e => { const d = { ArrowLeft: [-.1, 0], ArrowRight: [.1, 0], ArrowUp: [0, .1], ArrowDown: [0, -.1] }[e.key]; if (d && e.target === pad) { e.preventDefault(); e.stopPropagation(); moveTo(feel.x + d[0], feel.y + d[1]); } });

  const bass = slider('Bass', { min: -1, max: 1, step: 0.05, value: 0, format: v => db(v * 6), onInput: v => { const p = { ...feel, bass: v }; setTone(compose(p), p); } });
  const treble = slider('Treble', { min: -1, max: 1, step: 0.05, value: s.treble, format: v => db(v * SHELF), onInput: v => setShelf('treble', v) });
  const room = slider(say('Ruang'), { min: 0, max: 1, step: 0.05, value: s.reverb, format: roomLabel, onInput: setRoom });
  const turn = slider(say('Laju'), { min: 0.74, max: 1.35, step: 0.01, value: s.turn, format: v => { const now = Math.round(turnOf({ ...s, turn: v }) * 100); return now !== Math.round(v * 100) ? say`${now}% dari gaya` : now === 100 ? 'Normal' : `${now}%`; }, onInput: setTurn });
  // A double click on a slider goes back to its middle.
  for (const [row, back] of [[bass, () => { const p = { ...feel, bass: 0 }; setTone(compose(p), p); }], [treble, () => setShelf('treble', 0)], [room, () => setRoom(0)], [turn, () => setTurn(1)]]) row.querySelector('input').addEventListener('dblclick', back);

  // Kurva nada: a point per band; drag anywhere and the nearest one follows.
  const TOP = LIMIT + 2, toY = v => 50 - v / TOP * 50;
  const small = chart('c-small'), big = chart('c-big'), read = el('output.tone-read'), trim = el('small.muted');
  const points = BANDS.map((f, i) => el('i.c-point', { style: `left:${i * 10 + 5}%` }));
  const bands = BANDS.map((f, i) => el('input', { type: 'range', min: -LIMIT, max: LIMIT, step: 0.5, attrs: { 'aria-label': `${LABELS[i]} Hz` }, on: { input: e => setBand(i, Number(e.target.value)), focus: () => mark(i), blur: () => mark(-1) } }));
  const mark = i => { points.forEach((p, k) => p.classList.toggle('on', k === i)); read.textContent = i < 0 ? '' : `${LABELS[i]} Hz · ${db(s.tone[i])}`; };
  const setBand = (i, v) => { const tone = [...s.tone]; tone[i] = Math.max(-LIMIT, Math.min(LIMIT, Math.round(v * 2) / 2)); setTone(tone); mark(i); };
  const plot = el('div.c-plot', {}, ...[12, 6, 0, -6, -12].map(v => el('span.c-line' + (v ? '' : '.zero'), { style: `top:${toY(v)}%` }, el('small', { textContent: v > 0 ? `+${v}` : v }))), big, ...points);
  const bandAt = e => { const b = plot.getBoundingClientRect(); return [Math.max(0, Math.min(9, Math.floor((e.clientX - b.left) / b.width * 10))), (0.5 - (e.clientY - b.top) / b.height) * 2 * TOP]; };
  let bending = false;
  plot.addEventListener('pointerdown', e => { if (e.button) return; plot.setPointerCapture(e.pointerId); bending = true; setBand(...bandAt(e)); });
  plot.addEventListener('pointermove', e => { const [i, v] = bandAt(e); if (bending) setBand(i, v); else mark(i); });
  plot.addEventListener('pointerleave', () => { if (!bending) mark(-1); });
  for (const e of ['pointerup', 'pointercancel']) plot.addEventListener(e, () => { bending = false; });
  plot.addEventListener('dblclick', e => setBand(bandAt(e)[0], 0));
  const flat = el('button.link', { textContent: say('Ratakan'), on: { click: () => setTone([...FLAT]) } });
  const inner = el('div.c-open', { hidden: true }, el('div.tone-line', {}, el('small.muted', { textContent: say('Geser titik untuk mengubah, klik dua kali untuk 0 dB.') }), read, flat), plot, el('div.tone-freq', {}, ...LABELS.map(l => el('span', { textContent: l }))), el('div.sr-bands', {}, ...bands));
  const fold = el('button.c-head', { attrs: { 'aria-expanded': 'false' }, on: { click: () => { const open = inner.hidden || inner.inert; foldPart(inner, open); fold.setAttribute('aria-expanded', String(open)); } } },
    el('span', {}, el('strong', { textContent: say('Kurva nada') }), trim), small, icon('chevron-down', { size: 18, cls: 'chev' }));

  const note = el('p.st-note', { hidden: true, textContent: say('Bentuk suara butuh mesin audio, yang belum aktif di PC ini.') });
  function draw() {
    const fix = currentFix(), total = bandsOf(s), others = [...shelvesOf(s).filter(f => f.gain), ...(fix?.filters ?? [])], down = headroomDb(total, { filters: others });
    for (const b of styles.children) { const now = b.dataset.key === s.style; b.classList.toggle('on', now); b.setAttribute('aria-checked', String(now)); }
    about.textContent = s.style === 'normal' ? '' : STYLES.find(x => x[0] === s.style)?.[2] ?? '';
    about.hidden = !about.textContent;
    drawMine();
    ear.querySelector('strong').textContent = deviceKey();
    ear.setValue(fix ? say`Dikoreksi: ${fix.name}` : say('Biarkan asli'));
    pad.style.setProperty('--x', (clamp(feel.x, -1, 1) + 1) / 2); pad.style.setProperty('--y', (1 - clamp(feel.y, -1, 1)) / 2);
    name.textContent = feelName(feel);
    let on = null;
    for (const x of starts) { const now = same(s.tone, x.tone); if (now) on = x; x.dot.classList.toggle('on', now); x.pick.classList.toggle('on', now); x.pick.setAttribute('aria-pressed', String(now)); }
    tip.textContent = on ? on.hint : say('Geser titiknya, atau mulai dari salah satu nada di atas.');
    neutral.hidden = Math.abs(feel.x) < .02 && Math.abs(feel.y) < .02;
    bass.setValue(Math.max(-1, Math.min(1, Math.round(feel.bass * 20) / 20)));
    treble.setValue(s.treble); room.setValue(s.reverb); turn.setValue(s.turn);
    trim.textContent = down ? say`Diturunkan ${String(down).replace('.', point)} dB agar tidak pecah` : say('Sepuluh pita, dari bass sampai desis');
    flat.hidden = same(s.tone, FLAT);
    bands.forEach((b, i) => { b.value = s.tone[i]; });
    points.forEach((p, i) => { p.style.top = toY(s.tone[i]) + '%'; });
    const own = curvePath(bandFilters(s.tone)), sum = others.length || !same(total, s.tone) ? curvePath([...bandFilters(total), ...others]) : '';
    shape.children[1].setAttribute('d', `${own}L1010 290L-10 290Z`);
    for (const c of [small, big]) { c.children[0].setAttribute('d', sum); c.children[1].setAttribute('d', own); }
  }
  draw();
  // Just after the app opens the engine may still be starting.
  setTimeout(() => { note.hidden = state.engineOk; }, state.engineOk ? 0 : 4000);

  const page = el('div.tone-page', {},
    note,
    ...group(say('Pilih suara'), styles, about, mine),
    ...group(say('Dengar pakai'), ear),
    ...group(say('Atur manual'),
      el('div.tone-card', {}, pad, el('div.feel-starts', { attrs: { role: 'group', 'aria-label': say('Nada awal') } }, ...starts.map(x => x.pick)), el('div.feel-foot', {}, el('span', {}, el('span.feel-name', {}, name, neutral), tip), compare)),
      el('div.tone-card.tone-sliders', {}, bass, treble),
      el('div.tone-card.tone-sliders', {}, room, turn, el('small.muted', { textContent: say('Laju mengubah kecepatan dan nada sekaligus, seperti piringan hitam.') })),
      el('div.tone-card', {}, fold, inner)));
  // The same settings can change elsewhere (Panel kontrol, another headphone) while this page is open.
  whileShown(page, ['settings'], k => { if (['style', 'reverb', 'headphones', 'tempo', 'pitch'].includes(k)) later(); });
  whileShown(page, ['output'], draw);
  return [head(say('Bentuk suara')), page];
});

/** "Lo-fi · Hangat · Ruang 40%": what is in a saved sound. */
function summary(x) {
  const style = STYLES.find(y => y[0] === x.style && y[0] !== 'normal')?.[1];
  return [style, same(x.tone, FLAT) ? null : feelName(decompose(x.tone)), x.treble ? `Treble ${db(x.treble * SHELF)}` : null, x.reverb ? say`Ruang ${Math.round(x.reverb * 100)}%` : null, x.turn === 1 ? null : say`Laju ${Math.round(x.turn * 100)}%`].filter(Boolean).join(' · ') || say('Tanpa efek');
}

/** What filters do to the sound, as a line of 1000 x 280; each band sits in the middle of its tenth. */
function curvePath(filters) {
  let d = '';
  for (let x = 0; x <= 1000; x += 10) d += `${x ? 'L' : 'M'}${x} ${(140 - responseDb(filters, Math.min(20000, 32 * 2 ** (x / 100 - 0.5))) / (LIMIT + 2) * 140).toFixed(1)}`;
  return d;
}
