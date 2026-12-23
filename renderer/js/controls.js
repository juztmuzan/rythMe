// The control panel of the player bar, the sound styles, and speed & pitch.
import { state, setSetting, on } from './state.js';
import { player, applyRate, effectiveRate, tapeWorks } from './player.js';
import { EFFECTS, engineSound } from './styles.mjs';
import { headroomDb } from './tone.js';
import { el, icon, menu, popover, ruler, sheet, slider, toast } from './ui.js';
import { setVideoMode } from './nowplaying.js';
import { go } from './views.js';
import { sleep } from './automation.js';
import { currentFix } from './tone-page.js';
import { locale, say, point } from './i18n.js';

const api = window.api;

// ---- Engine settings -------------------------------------------------------------------
/** Sends the sound settings to the engine. `plain`: the song as recorded, to compare with ("Dengar asli"). */
export function pushEngine({ plain = false } = {}) {
  const s = state.settings, fix = currentFix(), full = engineSound(s, fix, { tapeWorks });
  api.engine.set({ ...(plain ? engineSound(s, fix, { plain, tapeWorks }) : full), down: headroomDb(full.tone, full.fix) });
}
// Headphones have their own correction.
on('tape', () => pushEngine());
on('output', () => pushEngine());
const needsEngine = () => { if (!state.engineOk) toast(say('Fitur ini butuh mesin audio, yang belum aktif di PC ini.')); return state.engineOk; };

// ---- Control panel ------------------------------------------------------------------------
/** Opens from its button in the player bar: what can change while a song plays, each with its state. */
export async function controlPanel(anchor) {
  const { sleepSheet, nextWake } = await import('./playback.js');
  const hm = d => new Date(d).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  popover(anchor, say('Panel kontrol'), close => {
    const tile = (ic, label, status, on, run) => el('button.cp-tile' + (on ? '.on' : ''), { on: { click: () => { close(); run(); } } }, icon(ic), el('span', { textContent: label }), el('small', { textContent: status }));
    const video = document.body.classList.contains('video-mode'), wake = nextWake(), sound = soundControls();
    return [
      el('div.cp-tiles', {},
        tile('moon', say('Timer tidur'), sleep.until === -1 ? say('Akhir lagu ini') : sleep.until ? hm(sleep.until) : say('Mati'), sleep.until !== 0, sleepSheet),
        state.settings.videoFrom !== 'off' && player.current() && player.current().kind !== 'local' ? tile('video', say('Mode video'), video ? say('Nyala') : say('Mati'), video, () => setVideoMode(!video)) : null,
        tile('sun', say('Musik pagi'), wake ? hm(wake) : say('Mati'), !!wake, () => go('wakes'))),
      el('header.cp-head', {}, el('h2', { textContent: say('Suara') }), sound.reset),
      ...sound.rows,
      el('button.cp-link', { on: { click: () => { close(); go('tone'); } } }, el('span', { textContent: say('Bentuk suara') }),
        el('small', { textContent: state.settings.tone.some(Boolean) || state.settings.turn !== 1 ? say('Diubah') : '' }), icon('chevron-right', { size: 16 })),
    ];
  }, { edge: document.querySelector('#bar') });
}

// ---- Sound style -----------------------------------------------------------------------------
export const STYLES = [
  ['normal', say('Asli'), say('Tanpa efek')],
  ['bass', say('Bass tebal'), say('Bass lebih dalam, vokal tetap jelas')],
  ['clear', say('Jernih'), say('Vokal maju, kata lebih jelas')],
  ['hush', say('Lirih'), say('Bagian pelan tetap terdengar di volume kecil')],
  ['concert', say('Konser'), say('Gema aula besar')],
  ['8d', say('Keliling'), say('Efek 8D, pakai headphone')],
  ['lofi', 'Lo-fi', say('Kaset lama dengan derak piringan')],
  ['slowed', 'Slowed + reverb', say('Lebih lambat dengan gema')],
  ['spedup', 'Speed up', say('Naik tempo dan nada')],
  ['nightcore', 'Nightcore', say('Paling cepat dan tinggi')],
];
export const styleLabel = () => (STYLES.find(x => x[0] === state.settings.style) ?? STYLES[0])[1];
export function setStyle(k) { setSetting('style', k); applyRate(); pushEngine(); }
export function styleSheet() {
  const list = el('div.list');
  const draw = () => list.replaceChildren(...STYLES.map(([k, label, desc]) => el('button.choice' + (state.settings.style === k ? '.on' : ''), {
    on: { click: () => { setStyle(k); draw(); } },
  }, el('div.choice-main', {}, el('strong', { textContent: label }), el('small', { textContent: desc })), state.settings.style === k ? icon('check') : null)));
  draw();
  sheet(say('Gaya suara'), list);
  needsEngine();
}

// ---- Suara (Gaya suara, Kecepatan, Nada, Ruang) ---------------------------
const num = v => { const t = v.toFixed(2).replace(/0$/, ''); return t.replace('.', point); };
// The speed marks are semitones apart; the numbered ones are round.
const SPEEDS = { [-12]: 0.5, [-8]: 0.63, [-4]: 0.8, 0: 1, 4: 1.25, 8: 1.6, 12: 2 };
const speedAt = i => SPEEDS[i] ?? Math.round(2 ** (i / 12) * 100) / 100;

/** Ruang as text. A style with an echo of its own wins until the slider goes past it. */
export const roomLabel = v => {
  const own = EFFECTS[state.settings.style]?.room ?? 0;
  return own > v ? say`${Math.round(own * 100)}% dari gaya` : v ? `${Math.round(v * 100)}%` : say('Tanpa ruang');
};

function soundControls() {
  const s = state.settings;
  const styleName = el('span'), note = el('p.muted.cp-note');
  const reset = el('button.link', { textContent: say('Atur ulang'), on: { click: () => {
    for (const [k, v] of Object.entries({ style: 'normal', tempo: 1, pitch: 0, reverb: 0 })) setSetting(k, v);
    speed.setValue(0); tone.setValue(0); room.setValue(0);
    send();
  } } });
  const draw = () => {
    styleName.textContent = styleLabel();
    room.setValue(s.reverb);
    reset.hidden = s.style === 'normal' && s.tempo === 1 && !s.pitch && !s.reverb;
    const rate = effectiveRate();
    note.textContent = !state.engineOk ? say('Fitur ini butuh mesin audio, yang belum aktif di PC ini.') : rate !== s.tempo ? say`Kecepatan akhir: ${num(rate)}×${s.style !== 'normal' ? say(' (termasuk gaya suara)') : ''}` : '';
    note.hidden = !note.textContent;
  };
  const send = () => { applyRate(); pushEngine(); draw(); };
  const set = (k, v) => { setSetting(k, v); send(); };
  const styleBtn = el('button.pill.cp-pick', { attrs: { 'aria-haspopup': 'menu' }, on: { click: e => menu(e.currentTarget, STYLES.map(([k, label]) => ({ icon: k === s.style ? 'check' : '', label, run: () => { setStyle(k); draw(); } }))) } }, styleName, icon('chevron-down', { size: 15 }));
  const speed = ruler(say('Kecepatan'), { min: -12, max: 12, major: 4, value: 12 * Math.log2(s.tempo), name: i => num(speedAt(i)) + '×', format: i => num(Number.isInteger(i) ? speedAt(i) : s.tempo) + '×', onInput: i => set('tempo', speedAt(i)) });
  const tone = ruler(say('Nada'), { min: -6, max: 6, major: 3, value: s.pitch, name: i => (i > 0 ? '+' : '') + i, format: v => (v ? say`${v > 0 ? '+' : ''}${v} semiton` : say('Asli')), onInput: v => set('pitch', v) });
  const room = slider(say('Ruang'), { min: 0, max: 1, step: 0.05, value: s.reverb, format: roomLabel, onInput: v => set('reverb', v) });
  draw();
  return { reset, rows: [el('div.cp-row', {}, el('span', { textContent: say('Gaya suara') }), styleBtn), speed, tone, room, note] };
}
export function tempoSheet() {
  const sound = soundControls();
  const s = sheet(say('Suara'), el('div.cp-sheet', {}, ...sound.rows));
  s.panel.querySelector('h2').after(sound.reset);
}
