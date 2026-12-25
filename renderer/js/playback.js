// Settings > Pemutaran, and its pages: Musik pagi, Rutinitas and Jam tidur.
import { state, setSetting, on, whileShown } from './state.js';
import { player, outputNow, outputName, outputSink, usbDac } from './player.js';
import { el, icon, blank, fill, sheet, toggle, slider, segmented, toast } from './ui.js';
import { registerPage, head, go, rerender, route } from './views.js';
import { group, item, rowEl, linkRow, choices, pickRow } from './rows.js';
import { sleep, setSleep, nightText, nightSkipped, skipNight, nextOf, plan, put, drop, SOURCES, MOOD_SOURCES } from './automation.js';
import { clock, whenText, daysText, DAY_LETTERS } from './timing.js';
import { parseRoutine } from './routine-text.js';
import { shapeName } from './tone-page.js';
import { openQuality, openOutput } from './quality.js';
import { styleLabel, styleSheet, tempoSheet } from './controls.js';
import { say, locale } from './i18n.js';

const pad = n => String(n).padStart(2, '0');
export const nextWake = () => state.wakes.filter(w => w.on).map(w => nextOf(w)).filter(Boolean).sort((a, b) => a - b)[0];

// ---- Pemutaran -----------------------------------------------------------------------------------
export function playbackRows() {
  const s = state.settings, set = key => v => setSetting(key, v);
  const between = v => (v === 'blend' ? say`Berbaur ${s.blendSec} detik` : v === 'tight' ? say('Rapat') : say('Langsung'));
  const betweenRow = pickRow('next', say('Di antara lagu'), null, [
    ['gap', say('Langsung'), say('Jeda antarlagu tetap ada')], ['tight', say('Rapat'), say('Hening di sambungan dilewati')], ['blend', say('Berbaur'), say('Akhir lagu menyatu ke lagu berikutnya')],
  ], s.between, (v, row) => { setSetting('between', v); row.setValue(between(v)); },
  (v, row) => v === 'blend' && slider(say('Lama berbaur'), { min: 1, max: 10, value: s.blendSec, format: n => say`${n} detik`, onInput: n => { setSetting('blendSec', n); row.setValue(between('blend')); } }));
  betweenRow.setValue(between(s.between));

  const out = linkRow('volume', say('Sekarang lewat'), null, openOutput, player.current() ? outputName() || say('Perangkat sistem') : say('Putar lagu untuk melihatnya'));
  whileShown(out, ['output'], () => out.setValue(outputName() || say('Perangkat sistem')));
  const dac = item('link', toggle(say('Utamakan DAC USB'), s.usbDac, v => { setSetting('passedDac', ''); setSetting('usbDac', v); }, say('Dipakai begitu tersambung')));
  const drawDac = () => { const d = usbDac(); dac.querySelector('small').textContent = d && outputSink() === d.deviceId ? say`${outputName(d)} sedang dipakai` : say('Dipakai begitu tersambung'); };
  whileShown(dac, ['output'], drawDac); drawDac();
  const speaker = item('volume', toggle(say('Samakan juga di speaker PC'), s.loudnessOnSpeaker, set('loudnessOnSpeaker'), say('Matikan supaya speaker bawaan memakai kenyaringan asli lagu.')));
  speaker.hidden = s.loudness === 'off';
  const next = nextWake(), routines = state.routines.filter(r => r.on).length;

  return [
    ...group(say('Kualitas'),
      linkRow('gauge', say('Kualitas lagu ini'), say('Pemutar YouTube memilih kualitas sendiri menurut koneksi. File di PC diputar utuh.'), () => openQuality())),
    ...group(say('Selama diputar'),
      betweenRow,
      rowEl('queue', say('Lagu yang sudah menunggu'), say('Saat ditambahkan lagi ke antrean'), segmented([['move', say('Pindahkan')], ['again', say('Tambah lagi')]], s.waiting, set('waiting'))),
      rowEl('shuffle', say('Urutan acak'), say('Acak pintar menjauhkan lagu dari artis yang sama dan yang baru diputar'), segmented([['smart', say('Acak pintar')], ['plain', say('Acak biasa')]], s.shuffleKind, set('shuffleKind'))),
      pickRow('video', say('Video musik'), null, [['off', say('Mati'), say('Hanya sampul lagu')], ['ask', say('Pilih di pemutar'), say('Buka lewat Mode video')], ['auto', say('Langsung dari hasil Video'), say('Video terbuka begitu diputar')]], s.videoFrom, set('videoFrom')),
      rowEl('lyrics', say('Lirik di layar penuh'), say('Satu baris di bawah video, saat videonya memenuhi layar'), segmented([['word', say('Per kata')], ['line', say('Per baris')], ['off', say('Mati')]], s.videoLyric, set('videoLyric'))),
      item('wave', toggle(say('Tanda Reff di bilah putar'), s.reffMarks, set('reffMarks'), say('Bagian reff tampak lebih terang. Tahan tombol Berikutnya untuk loncat ke sana.')))),
    ...group(say('Suara keluar'),
      out,
      linkRow('sliders', say('Bentuk suara'), null, () => go('tone'), shapeName()),
      pickRow('music', say('Kenyaringan lagu'), null, [
        ['off', say('Asli tiap lagu'), say('Sesuai rekaman')], ['std', say('Standar'), '-16 LUFS'], ['calm', say('Tenang'), '-20 LUFS'], ['night', say('Malam'), '-23 LUFS'],
      ], s.loudness, v => { setSetting('loudness', v); speaker.hidden = v === 'off'; }),
      speaker,
      rowEl('disc', say('Presisi'), say('Suara selalu diolah dalam 32-bit float, cocok untuk headset dan DAC'), el('span.set-value', { textContent: '32-bit float' })),
      dac,
      linkRow('sparkles', say('Gaya suara'), null, styleSheet, styleLabel()),
      linkRow('gauge', say('Kecepatan dan nada'), null, tempoSheet)),
    ...group(say('Musik mulai'),
      rowEl('play', say('Saat aplikasi dibuka'), null, segmented([['resume', say('Lanjutkan antrean')], ['empty', say('Mulai kosong')]], s.onOpen, set('onOpen'))),
      rowEl('link', say('Saat Bluetooth tersambung'), null, segmented([['play', say('Langsung putar')], ['wait', say('Tunggu')]], s.onBluetooth, set('onBluetooth'))),
      linkRow('sun', say('Musik pagi'), say('Bangun dengan playlist kamu'), () => go('wakes'), next ? clock(next.getHours() * 60 + next.getMinutes()) : state.wakes.length ? say('Tidak berbunyi') : say('Belum ada')),
      linkRow('clock', say('Rutinitas'), say('Musik jalan sendiri menurut jam, headset, atau daya'), () => go('routines'), routines ? say`${routines} aktif` : state.routines.length ? say('Tidak berjalan') : say('Belum ada'))),
    ...group(say('Musik berhenti'),
      rowEl('radio', say('Saat antrean habis'), say('Lagu sejenis tersedia untuk lagu dari YouTube Music'), segmented([[true, say('Lanjut lagu sejenis')], [false, say('Berhenti')]], s.autoRadio, set('autoRadio'))),
      rowEl('volume', say('Saat aplikasi lain bersuara'), say('Kalau dijeda, musik lanjut setelah aplikasi itu diam'), segmented([['keep', say('Tetap putar')], ['pause', say('Jeda')]], s.otherSound, set('otherSound'))),
      rowEl('expand', say('Saat layar penuh'), say('Turunkan volume RythMe saat game atau video memenuhi layar'), segmented([[0, say('Mati')], [25, '25%'], [40, '40%'], [60, '60%'], [80, '80%']], s.fullscreenVolume, set('fullscreenVolume'))),
      rowEl('x', say('Saat aplikasi ditutup'), say('Tetap putar: jendela sembunyi di tray selama musik menyala'), segmented([['keep', say('Tetap putar')], ['stop', say('Hentikan musik')]], s.onClose, set('onClose'))),
      linkRow('moon', say('Jam tidur'), say('Musik berhenti sendiri di malam hari'), () => go('night'), nightText()),
      linkRow('clock', say('Timer tidur'), say('Untuk sekarang saja'), sleepSheet, sleep.until ? sleepText() : say('Mati'))),
  ];
}

// ---- Shared pieces ----------------------------------------------------------------------------------
/** Two wheels to pick a time: "Jam" and "Menit". Scroll, click, or use the arrow keys. */
function timeWheels(hour, minute, onChange) {
  const now = [hour, minute], H = 44;
  const wheel = (i, n, label) => {
    const cells = Array.from({ length: n }, (_, v) => el('span', { textContent: pad(v), on: { click: () => to(v) } }));
    const box = el('div.wheel', { tabIndex: 0, attrs: { role: 'spinbutton', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': n - 1 } }, el('i'), ...cells, el('i'));
    const to = (v, smooth = true) => box.scrollTo({ top: ((v + n) % n) * H, behavior: smooth ? 'smooth' : 'instant' });
    const mark = v => { cells.forEach((c, k) => c.classList.toggle('on', k === v)); box.setAttribute('aria-valuenow', v); };
    box.addEventListener('scroll', () => {
      const v = Math.max(0, Math.min(n - 1, Math.round(box.scrollTop / H)));
      if (v === now[i]) return;
      now[i] = v; mark(v); onChange(...now);
    }, { passive: true });
    box.addEventListener('keydown', e => { const d = { ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5 }[e.key]; if (d) { e.preventDefault(); to(now[i] + d, false); } });
    mark(now[i]);
    requestAnimationFrame(() => to(now[i], false));
    return el('div.wheel-box', {}, box, el('small', { textContent: label }));
  };
  return el('div.wheels', {}, wheel(0, 24, say('Jam')), el('b', { textContent: ':' }), wheel(1, 60, say('Menit')));
}
function dayChips(days, onChange) {
  const box = el('div.chips.days');
  const draw = () => fill(box, ...DAY_LETTERS.map(([n, label]) => el('button.chip' + (days.includes(n) ? '.on' : ''), {
    textContent: label, attrs: { 'aria-pressed': String(days.includes(n)) },
    on: { click: () => { days = days.includes(n) ? days.filter(x => x !== n) : [...days, n].sort(); draw(); onChange(days); } },
  })));
  draw();
  return box;
}
const field = (label, node) => el('div.field', {}, el('span', { textContent: label }), node);
const select = (options, value, onChange) => el('select.input', { on: { change: e => onChange(e.target.value) } },
  ...options.map(([v, l]) => el('option', { value: v, textContent: l, selected: String(v) === String(value) })));
const playlistOptions = () => state.playlists.map(p => [`playlist:${p.id}`, p.title]);
const button = (label, run, cls = '') => el('button.pill' + cls, { textContent: label, on: { click: run } });
const switchOf = (label, on, change) => { const t = toggle(label, on, change); t.classList.add('bare'); return t; };

/** One entry of Musik pagi or Rutinitas: a big line, a small one and its switch. */
function entry(big, line, on, hint, { open, flip }) {
  return el('div.surface.timed' + (on ? '' : '.off'), {},
    el('button.timed-main', { on: { click: open } }, el('strong', { textContent: big }), el('span', { textContent: line }), el('small', { textContent: hint })),
    switchOf(`${big} ${line}`, on, flip));
}
// These pages follow their lists while they are open.
for (const [ev, name] of [['wakes', 'wakes'], ['routines', 'routines']]) on(ev, () => { if (route()?.name === name) rerender(); });

// ---- Musik pagi ------------------------------------------------------------------------------------------
registerPage('wakes', () => {
  const next = nextWake();
  return [
    head(say('Musik pagi'), el('button.pill.primary', { on: { click: () => wakeSheet() } }, icon('plus', { size: 16 }), say('Tambah musik pagi'))),
    el('p.muted.page-note', { textContent: next ? say`Berbunyi ${whenText(next)}` : state.wakes.length ? say('Tidak berbunyi') : say('Bangun dengan playlist kamu') }),
    state.wakes.length ? null : blank('sun', say('Belum ada musik pagi')),
    ...[...state.wakes].sort((a, b) => a.hour * 60 + a.minute - b.hour * 60 - b.minute).map(w => entry(
      clock(w.hour * 60 + w.minute), w.title || SOURCES.find(x => x[0] === w.from)?.[1] || '', w.on, `${daysText(w.days)} · ${w.random ? say('lagu acak') : say('lagu pertama')}`,
      { open: () => wakeSheet(w), flip: v => { w.on = v; put('wakes', w); } })),
    el('p.faint.set-foot', { textContent: say('PC harus menyala dan tidak tidur (sleep). RythMe boleh bersembunyi di tray.') }),
  ];
});
function wakeSheet(old) {
  const w = structuredClone(old ?? { on: true, hour: 5, minute: 0, days: [], from: state.playlists.length ? 'playlist' : 'liked', playlistId: state.playlists[0]?.id ?? '', title: state.playlists[0]?.title ?? '', random: false });
  const line = el('p.muted'), draw = () => { line.textContent = say`Berbunyi ${whenText(nextOf(plan({ ...w })))}`; };
  draw();
  const s = sheet(old ? say('Ubah musik pagi') : say('Tambah musik pagi'), el('div.stack', {},
    timeWheels(w.hour, w.minute, (h, m) => { w.hour = h; w.minute = m; draw(); }), line,
    field(say('Hari (kosong berarti sekali)'), dayChips(w.days, d => { w.days = d; draw(); })),
    field('Playlist', select([...playlistOptions(), ...SOURCES], w.from === 'playlist' ? `playlist:${w.playlistId}` : w.from, v => {
      const id = v.startsWith('playlist:') ? v.slice(9) : '';
      Object.assign(w, { from: id ? 'playlist' : v, playlistId: id, title: id ? state.playlists.find(p => p.id === id)?.title ?? '' : '' });
    })),
    field(say('Mulai dari'), segmented([[false, say('Lagu pertama')], [true, say('Lagu acak')]], w.random, v => { w.random = v; })),
    el('p.faint', { textContent: say('Musik mulai pelan lalu membesar selama 30 detik.') }),
    el('div.row-center', {},
      button(say('Simpan'), () => { w.on = true; put('wakes', w); s.close(); toast(say`Musik pagi berbunyi ${whenText(nextOf(w))}.`); }, '.primary'),
      button(say('Batal'), () => s.close()), old ? button(say('Hapus'), () => { drop('wakes', w.id); s.close(); }) : null)));
}

// ---- Rutinitas -----------------------------------------------------------------------------------------------
const TRIGGERS = [['time', say('Jam tertentu')], ['headset', say('Headset tersambung')], ['charging', say('Mulai mengisi daya')]];
const MUSIC = () => [['', say('Tidak diubah')], ['resume', say('Lanjutkan yang terakhir')], ...playlistOptions(), ...SOURCES.filter(x => x[0] !== 'history'), ...MOOD_SOURCES, ['stop', say('Hentikan musik')]];
const musicName = m => (m.from === 'playlist' ? (state.playlists.some(p => p.id === m.id) ? m.title : say`${m.title} (tidak ditemukan)`) : MUSIC().find(x => x[0] === m.from)?.[1] ?? '');
function actionText({ music, shuffle, volume, sleep: min, blend, alarm }) {
  return [music && musicName(music), shuffle && say('acak'), volume != null && `volume ${volume}%`, min != null && (min ? say`timer ${min} menit` : say('timer tidur')),
    blend != null && (blend ? say('berbaur nyala') : say('berbaur mati')), alarm && 'alarm'].filter(Boolean).join(' · ');
}
registerPage('routines', () => {
  const input = el('input.input', { placeholder: say('Contoh: tiap jam 10 malam putar lagu santai, matikan 30 menit'), maxLength: 300, attrs: { 'aria-label': say('Tulis rutinitas') }, on: { keydown: e => { if (e.key === 'Enter') make(); } } });
  const make = () => {
    if (full()) return;
    const r = parseRoutine(input.value, state.playlists);
    if (!r) { toast(say('Belum dipahami. Tulis kapan dan apa yang dilakukan.')); return; }
    routineSheet({ hour: 22, minute: 0, ...r, on: true, text: input.value.trim() }, true);
  };
  const full = () => { if (state.routines.length < 30) return false; toast(say('Sudah ada 30 rutinitas. Hapus satu dulu.')); return true; };
  return [
    head(say('Rutinitas'), el('button.pill', { on: { click: () => full() || routineSheet({ on: true, trigger: 'time', hour: 22, minute: 0, days: [], actions: {}, text: '' }, true) } }, icon('plus', { size: 16 }), say('Tambah rutinitas'))),
    el('section.surface.write', {}, el('strong', { textContent: say('Tulis rutinitas') }), el('div.write-row', {}, input, button(say('Buat dari kalimat'), make, '.primary'))),
    !state.routines.length ? blank('clock', say('Belum ada rutinitas')) : null,
    ...state.routines.map(r => {
      const at = r.trigger === 'time' ? r.on && nextOf(r) : null;
      return entry(r.trigger === 'time' ? clock(r.hour * 60 + r.minute) : TRIGGERS.find(t => t[0] === r.trigger)[1], actionText(r.actions), r.on,
        !r.on ? say('Tidak berjalan') : at ? say`${daysText(r.days)} · berjalan ${whenText(at)}` : say('Berjalan selama RythMe terbuka'),
        { open: () => routineSheet(r), flip: v => { r.on = v; put('routines', r); } });
    }),
  ];
});
function routineSheet(old, fresh = false) {
  const r = structuredClone(old), a = r.actions;
  const when = el('div.stack'), line = el('p.muted');
  const draw = () => { line.textContent = r.trigger === 'time' ? say`Berjalan ${whenText(nextOf(plan({ ...r })))}` : say('Berjalan selama RythMe terbuka'); };
  const drawWhen = () => {
    fill(when, r.trigger === 'time' ? [timeWheels(r.hour, r.minute, (h, m) => { r.hour = h; r.minute = m; draw(); }), field(say('Hari (kosong berarti sekali)'), dayChips(r.days, d => { r.days = d; draw(); }))] : null, line);
    draw();
  };
  drawWhen();
  const setOr = (key, v, to = Number) => { if (v === '') delete a[key]; else a[key] = to(v); };
  const music = a.music?.from === 'playlist' ? `playlist:${a.music.id}` : a.music?.from ?? '';
  const minutes = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240];
  if (a.sleep && !minutes.includes(a.sleep)) minutes.push(a.sleep);
  const volumes = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
  if (a.volume != null && !volumes.includes(a.volume)) volumes.push(a.volume);
  const s = sheet(fresh ? say('Tambah rutinitas') : say('Ubah rutinitas'), el('div.stack', {},
    r.text ? el('p.said', { textContent: `“${r.text}”` }) : null,
    field(say('Kapan'), select(TRIGGERS, r.trigger, v => { r.trigger = v; drawWhen(); })), when,
    field(say('Musik'), select(MUSIC(), music, v => setOr('music', v, x => (x.startsWith('playlist:') ? { from: 'playlist', id: x.slice(9), title: state.playlists.find(p => p.id === x.slice(9))?.title ?? '' } : { from: x })))),
    toggle(say('Urutan acak'), a.shuffle, v => { if (v) a.shuffle = true; else delete a.shuffle; }),
    el('div.fields', {},
      field('Volume', select([['', say('Tidak diubah')], ...volumes.sort((x, y) => x - y).map(v => [v, `${v}%`])], a.volume ?? '', v => setOr('volume', v))),
      field(say('Timer tidur'), select([['', say('Tidak diubah')], [0, say('Lama terakhir')], ...minutes.sort((x, y) => x - y).map(v => [v, say`${v} menit`])], a.sleep ?? '', v => setOr('sleep', v))),
      field(say('Berbaur'), select([['', say('Tidak diubah')], ['ya', say('Nyalakan')], ['tidak', say('Matikan')]], a.blend == null ? '' : a.blend ? 'ya' : 'tidak', v => setOr('blend', v, x => x === 'ya')))),
    toggle(say('Bunyikan sebagai alarm'), a.alarm, v => { if (v) a.alarm = true; else delete a.alarm; }, say('Musik mulai pelan lalu membesar, dan jendela RythMe muncul.')),
    el('div.row-center', {},
      button(say('Simpan'), () => {
        if (!['music', 'volume', 'sleep', 'blend'].some(k => a[k] != null)) { toast(say('Pilih yang dilakukan')); return; }
        r.on = true;
        if (r.trigger !== 'time') r.days = [];
        put('routines', r); s.close();
        if (fresh) toast(say('Rutinitas dibuat'));
      }, '.primary'),
      button(say('Batal'), () => s.close()), fresh ? null : button(say('Hapus'), () => { drop('routines', r.id); s.close(); }))));
}

// ---- Jam tidur ---------------------------------------------------------------------------------------------------
const ENDS = [['fade', say('Meredup'), say('Suara mengecil pelan-pelan sampai waktunya habis')], ['fadeSong', say('Meredup di akhir lagu'), say('Lagu terakhir diputar sampai habis sambil mengecil')],
  ['song', say('Tunggu lagu habis'), say('Lagu terakhir diputar sampai habis')], ['cut', say('Langsung berhenti'), say('Musik dijeda tepat waktu')]];
const DAY_NAMES = ['', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'].map(d => say(d));
/** A time that opens the wheels to change it. */
function timeButton(label, min, onChange) {
  const b = el('button.pill.time', { textContent: clock(min), attrs: { 'aria-label': `${label}, ${clock(min)}` }, on: { click: () => {
    let pick = min;
    const s = sheet(label, el('div.stack', {}, timeWheels(Math.floor(min / 60), min % 60, (h, m) => { pick = h * 60 + m; }),
      el('div.row-center', {}, button(say('Simpan'), () => { min = pick; b.textContent = clock(min); onChange(min); s.close(); }, '.primary'), button(say('Batal'), () => s.close()))));
  } } });
  b.minutes = () => min;
  return b;
}

registerPage('night', () => {
  const s = state.settings, n = s.night;
  const save = change => setSetting('night', { ...s.night, ...change });
  return [
    head(say('Jam tidur')),
    ...group(null, item('moon', toggle(say('Jam tidur'), n.on, v => { save({ on: v, skip: '' }); rerender(); }, say('Kalau musik menyala di jam tidur, timer tidur berjalan sendiri.'))),
      n.on ? item('x', toggle(say('Tidak malam ini'), nightSkipped(), v => skipNight(v))) : null),
    ...group(say('Mulai pukul'), ...DAY_LETTERS.map(([d]) => {
      const time = timeButton(DAY_NAMES[d], n.nights[d] ?? 1260, v => save({ nights: { ...s.night.nights, [d]: v } }));
      time.disabled = n.nights[d] == null;
      return el('div.set-item.night-row', {}, el('strong', { textContent: DAY_NAMES[d] }), time, switchOf(DAY_NAMES[d], n.nights[d] != null, v => {
        time.disabled = !v;
        save({ nights: { ...s.night.nights, [d]: v ? time.minutes() : null } });
      }));
    })),
    ...group(say('Lalu'),
      item('clock', slider(say('Lama musik'), { min: 5, max: 240, step: 5, value: s.sleepMinutes, format: v => say`${v} menit`, onInput: v => setSetting('sleepMinutes', v) })),
      rowEl('sun', say('Malam berakhir pukul'), null, timeButton(say('Malam berakhir pukul'), n.morning, v => save({ morning: v })))),
    ...group(say('Cara berhenti'), choices(ENDS, s.sleepEnd, v => setSetting('sleepEnd', v))),
  ];
});

const sleepText = () => (sleep.until === -1 ? say('Akhir lagu ini') : sleep.until ? say`Berhenti pukul ${new Date(sleep.until).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}` : say('Mati'));
export function sleepSheet() {
  const s = state.settings, status = el('p.muted'), chips = el('div.chips');
  let minutes = s.sleepMinutes;
  const options = [[0, say('Mati')], [5, say('5 mnt')], [15, say('15 mnt')], [30, say('30 mnt')], [45, say('45 mnt')], [60, say('1 jam')], [90, say('1,5 jam')], ['end', say('Akhir lagu')]];
  const draw = () => { status.textContent = sleep.until ? `${sleepText()}.` : say('Timer mati.'); };
  const pick = v => { setSleep(v); draw(); };
  chips.append(...options.map(([v, label]) => el('button.chip', { textContent: label, on: { click: () => pick(v) } })));
  draw();
  const custom = slider(say('Lama musik'), { min: 5, max: 240, step: 5, value: minutes, format: v => say`${v} menit`, onInput: v => { minutes = v; } });
  sheet(say('Timer tidur'), el('div.stack', {}, chips, custom, el('div.row-center', {}, button(say('Mulai timer'), () => pick(minutes), '.primary'), status),
    field(say('Cara berhenti'), choices(ENDS, s.sleepEnd, v => setSetting('sleepEnd', v))),
    linkRow('moon', say('Jam tidur'), say('Timer yang berjalan sendiri tiap malam'), e => { e.currentTarget.closest('.overlay')?.querySelector('.sheet-head .ibtn')?.click(); go('night'); }, nightText())));
}
