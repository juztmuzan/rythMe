// Music that starts and stops by itself: the sleep timer and Jam tidur, Musik pagi, Rutinitas,
// and what happens when a device connects, another app makes sound or fills the screen.
import { state, save, setSetting, emit, on, newId } from './state.js';
import { player, play, pause, playList, setVolume, turnDown, effectiveRate, applyLoudness, applyOutput, outputName, isBluetooth, isHeadset, shuffled } from './player.js';
import { toast } from './ui.js';
import { inNight, nextAt, fadeFor, clock } from './timing.js';
import { say } from './i18n.js';

const api = window.api;

// ---- Sleep timer ---------------------------------------------------------------------------
export const sleep = { until: 0, timer: null, fading: false }; // until: ms timestamp, -1 = end of song, 0 = off
const songLeft = () => (player.duration() - player.time()) / effectiveRate();

function clearSleep() {
  clearInterval(sleep.timer);
  Object.assign(sleep, { until: 0, timer: null, fading: false });
  player.stopAtEnd = null;
}
function finishSleep(text) {
  clearSleep();
  pause();
  setTimeout(() => turnDown('sleep', 1), 400); // the engine still holds a moment of sound
  toast(text);
  emit('sleep');
}
function waitForSong() {
  sleep.until = -1;
  player.stopAtEnd = () => finishSleep(say('Lagu selesai, musik berhenti sesuai timer tidur.'));
}
/** Stops the music after `min` minutes, at the end of this song ('end'), or cancels the timer (0). */
export function setSleep(min) {
  clearSleep();
  turnDown('sleep', 1);
  if (!min) { if (state.settings.night.on && inNight(state.settings.night, new Date())) skipNight(true); emit('sleep'); return; }
  if (min === 'end') waitForSong();
  else {
    setSetting('sleepMinutes', min);
    sleep.until = Date.now() + min * 60000;
  }
  sleep.timer = setInterval(() => {
    const how = state.settings.sleepEnd, fade = fadeFor(state.settings.sleepMinutes);
    if (sleep.until > 0) {
      const left = (sleep.until - Date.now()) / 1000;
      if (how === 'fade' && left <= fade && !sleep.fading) { sleep.fading = true; turnDown('sleep', 0, Math.max(1, left)); }
      if (left > 0) return;
      if (how === 'fade' || how === 'cut') { finishSleep(say('Musik dijeda oleh timer tidur. Selamat tidur.')); return; }
      waitForSong();
      emit('sleep');
    }
    if (how === 'fadeSong' && min !== 'end' && !sleep.fading && player.playing && songLeft() <= fade) { sleep.fading = true; turnDown('sleep', 0, Math.max(1, songLeft())); }
  }, 500);
  emit('sleep');
}

// ---- Jam tidur -------------------------------------------------------------------------------
/** The night `now` belongs to: before the morning hour it is still yesterday's. */
const nightOf = now => new Date(now - state.settings.night.morning * 60000).toDateString();
export const nightSkipped = () => state.settings.night.skip === nightOf(new Date());
export function skipNight(on) { setSetting('night', { ...state.settings.night, skip: on ? nightOf(new Date()) : '' }); }
function checkNight() {
  if (state.settings.night.on && player.playing && !sleep.until && !nightSkipped() && inNight(state.settings.night, new Date())) {
    setSleep(state.settings.sleepMinutes);
    toast(say`Jam tidur: musik berhenti dalam ${state.settings.sleepMinutes} menit.`, { ms: 6000, action: { label: say('Tidak malam ini'), run: () => setSleep(0) } });
  }
}
/** "21.00", "Tidak malam ini" or "Mati", for the settings row. */
export function nightText() {
  const n = state.settings.night, now = new Date(), day = new Date(now - n.morning * 60000).getDay() || 7;
  return !n.on ? say('Mati') : nightSkipped() || n.nights[day] == null ? say('Tidak malam ini') : clock(n.nights[day]);
}

// ---- Where songs come from ----------------------------------------------------------------------
export const SOURCES = [['liked', say('Lagu yang disukai')], ['top', say('Paling sering diputar')], ['history', say('Riwayat')], ['local', say('Lagu di PC')]];
export const MOOD_SOURCES = [['santai', say('Lagu santai')], ['semangat', say('Lagu semangat')], ['galau', say('Lagu galau')]];
const MOOD_NAMES = { santai: say('Bersantai'), semangat: say('Mengisi energi'), galau: say('Sedih') };

async function songsFrom({ from, id }) {
  if (from === 'playlist') return state.playlists.find(p => p.id === id)?.tracks ?? [];
  if (from === 'liked') return state.liked;
  if (from === 'history') return state.history;
  if (from === 'local') return state.localTracks;
  if (from === 'top') {
    const { songsOf } = await import('./groups.js'), n = new Map();
    const all = new Map([...state.history, ...songsOf('all')].map(t => [t.id, t]));
    for (const p of state.plays) if (all.has(p.id)) n.set(p.id, (n.get(p.id) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]).slice(0, 50).map(([k]) => all.get(k));
  }
  const { MOODS, moodRows } = await import('./home.js'), mood = MOODS.find(m => m[0] === MOOD_NAMES[from]);
  return mood ? (await moodRows(mood[0], mood[1])).songs : [];
}

// ---- Musik pagi and time routines ------------------------------------------------------------------
/** When a wake or time routine is next due; without days it runs once, at `once`. */
export const nextOf = (x, from = new Date()) => (x.days.length ? nextAt(x, from) : x.once > from ? new Date(x.once) : null);
/** Fills in when a one-time entry runs. Call after changing its time, its days or switching it on. */
export function plan(x) { x.once = x.days.length ? 0 : nextAt(x, new Date()).getTime(); return x; }

/** Wakes someone: over 30 seconds from silent to their volume, with the window in front. */
function rise() {
  setSleepOff();
  if (state.volume < 0.15) setVolume(0.5);
  turnDown('wake', 0);
  turnDown('wake', 1, 30);
  api.app.focusMain();
}
function setSleepOff() { if (sleep.until) { clearSleep(); emit('sleep'); } turnDown('sleep', 1); }
const notify = (title, body) => { try { new Notification(title, { body, silent: true }); } catch { /* the toast says it too */ } };

async function runWake(w) {
  if (!w.days.length) w.on = false;
  const list = await songsFrom({ from: w.from, id: w.playlistId }).catch(() => []), at = clock(w.hour * 60 + w.minute);
  if (!list.length) {
    w.on = false;
    toast(say`Musik pagi ${at} dimatikan karena ${w.from === 'playlist' ? say('playlist-nya kosong atau terhapus') : say('belum ada lagunya')}.`, { ms: 15000 });
  } else {
    rise();
    playList(list, w.random ? Math.floor(Math.random() * list.length) : 0, say('Musik pagi'));
    toast(say`Musik pagi dimulai. ${at}`, { ms: 10000 });
    notify(say('Musik pagi dimulai'), w.title || SOURCES.find(s => s[0] === w.from)?.[1] || '');
  }
  save('wakes');
  emit('wakes');
}

const ran = new Map(); // routine id -> when it last ran
async function runRoutine(r) {
  if (Date.now() - (ran.get(r.id) ?? 0) < 60000) return;
  ran.set(r.id, Date.now());
  if (r.trigger === 'time' && !r.days.length) { r.on = false; save('routines'); }
  const a = r.actions, m = a.music;
  if (a.volume != null) setVolume(a.volume / 100);
  if (a.blend != null) setSetting('between', a.blend ? 'blend' : 'gap');
  if (m?.from === 'stop') pause();
  else if (m) {
    const list = m.from === 'resume' ? null : await songsFrom(m).catch(() => []);
    if (list && !list.length) { toast(say('Rutinitas: tidak ada lagu untuk diputar.'), { ms: 10000 }); emit('routines'); return; }
    if (a.alarm) rise(); else setSleepOff();
    if (list) playList(a.shuffle ? shuffled(list) : list, 0, say('Rutinitas'));
    else if (player.current()) play();
    else if (state.history.length) playList(state.history, 0, say('Riwayat'));
  }
  if (a.sleep != null) setSleep(a.sleep || state.settings.sleepMinutes);
  toast(say('Rutinitas dimulai.'));
  if (a.alarm) notify(say('Rutinitas dimulai'), r.text || '');
  emit('routines');
}
const trigger = kind => state.routines.filter(r => r.on && r.trigger === kind).forEach(runRoutine);

const LATE = 5 * 60000; // after the PC slept through it, something this late no longer runs
let checked = Date.now();
function checkClock() {
  const now = Date.now(), from = new Date(checked);
  checked = now;
  const due = x => { const at = x.on && nextOf(x, from); return at && at <= now && now - at < LATE; };
  const wakes = state.wakes.filter(due), routines = state.routines.filter(r => r.trigger === 'time' && due(r));
  dropMissed(now);
  wakes.forEach(runWake);
  routines.forEach(runRoutine);
}
/** One-time entries whose moment went by while the app was closed or the PC slept. */
function dropMissed(now) {
  for (const key of ['wakes', 'routines']) {
    const gone = state[key].filter(x => x.on && !x.days?.length && x.once && x.once < now - LATE);
    if (gone.length) { gone.forEach(x => { x.on = false; }); save(key); emit(key); }
  }
}

// ---- Musik pagi and Rutinitas lists -------------------------------------------------------------------
export function put(key, x) {
  if (x.trigger === undefined || x.trigger === 'time') plan(x);
  const i = state[key].findIndex(y => y.id === x.id);
  if (i < 0) state[key].push({ ...x, id: newId(key[0]) }); else state[key][i] = x;
  save(key); emit(key);
}
export function drop(key, id) { state[key] = state[key].filter(x => x.id !== id); save(key); emit(key); }

// ---- Other apps ------------------------------------------------------------------------------------------
let yielded = false; // paused because another app made sound
function watch() {
  const s = state.settings;
  api.watch.set({ sound: s.otherSound === 'pause', screen: s.fullscreenVolume > 0 });
}
function onWatch({ sound, screen }) {
  turnDown('screen', screen && state.settings.fullscreenVolume ? state.settings.fullscreenVolume / 100 : 1, 0.6);
  if (sound && player.playing) { pause(); yielded = true; } else if (!sound && yielded) { yielded = false; play(); }
}

// ---- Start -------------------------------------------------------------------------------------------------
export function startAutomation() {
  dropMissed(Date.now());
  watch();
  api.watch.onChange(onWatch);
  on('settings', key => {
    if (key === 'otherSound' || key === 'fullscreenVolume') { yielded = false; watch(); }
    if (key === 'loudness' || key === 'loudnessOnSpeaker') applyLoudness();
    if (key === 'preferDac') applyOutput();
  });
  on('playing', v => { if (v) { yielded = false; checkNight(); } });
  on('outputAdded', list => {
    if (state.settings.onBluetooth === 'play' && list.some(isBluetooth) && !player.playing && player.current()) {
      play();
      toast(say`${outputName(list.find(isBluetooth))} tersambung. Musik diputar.`);
    }
    if (list.some(isHeadset)) trigger('headset');
  });
  navigator.getBattery?.().then(b => b.addEventListener('chargingchange', () => { if (b.charging) trigger('charging'); }));
  setInterval(() => { checkClock(); checkNight(); }, 5000);
}
