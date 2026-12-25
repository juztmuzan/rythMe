// Shared app state, persisted through the main process, plus a tiny event bus.
import { fromOldEq } from './tone.js';
import { say, lang } from './i18n.js';

const api = window.api;

export const DEFAULT_SETTINGS = {
  theme: 'dark',            // dark | light | auto
  glass: true,              // Liquid Glass (true) or flat
  appIcon: 'default',
  perfLevel: 'auto',        // auto | saver | balanced | max | custom (perf.mjs)
  perfCustom: null,         // { effect: on } of Custom, once it has been used
  perfTest: null,           // last smoothness test: { fps, slow, pick }
  playerBackdrop: 'smoke',  // player background: smoke (blurred cover) | plain (one colour from cover) ("Latar pemutar")
  ambientLayout: 'plain',   // plain (no frames) | joined (one frame around player and lyrics) | cards (a frame each)
  ambientMotion: 'flow',    // flow | calm | still
  ambientCover: 'left',     // left | center | right | split (the cover fills the left third)
  ambientCoverSize: 'l',    // xs | s | m | l | xl
  ambientShape: 'round',    // sharp | round | glass
  ambientRim: 60,           // strength of the glass edge, 0-100
  ambientFade: 60,          // split: how early the cover begins to melt into the background, 0-100
  ambientColor: true,       // background from the cover's colours, or a plain dark one
  ambientClock: true,
  ambientClockSize: 'big',  // big | small
  ambientClockPlace: 'auto', // auto (over the lyrics, or large in their place) | top | bottom, with -left or -right for a side
  ambientClockFont: 'thin', // see CLOCKS in ambient.js
  ambientLyrics: true,
  ambientTextSize: 100,     // lyrics in ambient mode, in percent; the song panel has lyricSize
  ambientControls: true,    // seek bar, buttons and the heart
  npTab: 'song',            // what the player shows: song (cover) | lyrics | queue
  lyricMode: 'word',        // word | line
  lyricSize: 26,
  lyricAlign: 'left',       // left | center | right
  lyricFollow: true,        // auto-scroll to the line being sung ("Ikuti baris yang dinyanyikan")
  lyricBlur: false,         // blur the lines that aren't active ("Blur baris lirik")
  lyricDots: true,          // pulsing dots during instrumental breaks ("Titik saat jeda")
  lyricStyle: 'lines',      // lines | chat ("Gaya lirik") | story (Dynamic) | type (Typewriter)
  lyricFont: 'modern',      // see FACES in lyrics.js
  lyricWeight: 'bold',      // normal | bold
  lyricGlow: false,         // light around what is being sung
  lyricGlowForce: 60,       // 0-100
  lyricPast: 'trail',       // sung lines: trail (fade step by step on their way up) | fade (gone)
  lyricTypeFont: 'courier', // see TYPE_FACES in lyrics.js
  lyricTyping: true,        // typewriter: letter by letter
  lyricTypePace: 'normal',  // slow | normal | fast
  lyricCaret: true,         // typewriter: blinking cursor
  lyricDuet: true,          // chat: second singer on the other side ("Duet di dua sisi")
  lyricMutedSources: [],    // lyric sources not to contact ("…tidak dihubungi lagi")
  translateTo: lang,
  lyricRomaji: false,        // show Latin romanization under non-Latin lines ("Huruf Latin")
  lockLyrics: false,        // current lyric line in Windows media controls / lock screen
  reffMarks: true,          // show reff (chorus) markers on the seek bar
  streakOnHome: true,       // show the streak card on the Home page ("Tampilkan streak di Beranda")
  streakMotion: true,       // animate the streak flame ("Animasi streak")
  outputSinkId: '',         // chosen audio output device (empty = system default)
  lyricLatency: 0.15,       // seconds; the audio engine adds a little delay
  // Settings > Pemutaran
  between: 'gap',           // Di antara lagu: gap (Langsung) | tight (Rapat) | blend (Berbaur)
  blendSec: 6,              // Lama berbaur, 1..10 seconds
  waiting: 'move',          // Lagu yang sudah menunggu: move | again
  shuffleKind: 'smart',     // Urutan acak: smart | plain
  videoFrom: 'ask',         // Video musik: off | ask | auto
  videoLyric: 'word',       // one row of lyrics while the video fills the screen: word | line | off
  videoQuality: 0,          // video mode: lines of the picture (1080, 720 ...), 0 = YouTube decides
  loudness: 'std',          // Kenyaringan lagu: off | std (-16 LUFS) | calm (-20) | night (-23)
  loudnessOnSpeaker: true,  // also even out songs on the PC's own speakers
  usbDac: true,             // use a USB DAC as soon as it is connected (until 1.3.1 `preferDac`, off for everyone)
  passedDac: '',            // the connected DAC for which another device was chosen by hand; forgotten once it is unplugged
  onOpen: 'resume',         // Saat aplikasi dibuka: resume | empty
  onBluetooth: 'wait',      // Saat Bluetooth tersambung: play | wait
  autoRadio: true,          // Saat antrean habis: similar songs, or stop
  otherSound: 'keep',       // Saat aplikasi lain bersuara: keep | pause (pausing would surprise people on a PC)
  fullscreenVolume: 0,      // Saat layar penuh: 0 = leave it, else turn down to this many percent
  onClose: 'keep',          // Saat aplikasi ditutup: keep playing in the tray | stop
  // Jam tidur: minutes after midnight per weekday (1 = Monday), null = not that night
  night: { on: false, nights: { 1: 1260, 2: 1260, 3: 1260, 4: 1260, 5: 1260, 6: 1260, 7: 1260 }, morning: 300 },
  sleepMinutes: 20,         // Lama musik, also the last timer length used
  sleepEnd: 'fade',         // Cara berhenti: fade | fadeSong | song | cut
  chordMode: 'original',    // original | c | easy
  chordTranspose: 0,
  chordCapo: 0,
  tone: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // Bentuk suara: dB per band (tone.js)
  treble: 0,                // Treble, -1..1 (styles.mjs)
  turn: 1,                  // Laju: like a turntable, pitch moves along (0.74..1.35)
  headphones: {},           // output device name -> { name, by, filters }: its headphone correction
  style: 'normal',
  tempo: 1,
  pitch: 0,
  reverb: 0,   // manual room amount 0..1 ("Ruang")
};

export const state = {
  settings: structuredClone(DEFAULT_SETTINGS),
  liked: [],
  history: [],
  plays: [],
  playlists: [],
  podcasts: [],
  positions: {},
  localFolders: [],
  localTracks: [],
  searches: [],
  lyricChoice: {},
  lyricOffset: {},
  lyricCustom: {},          // user-written lyrics per track id ("Tulisan kamu")
  chords: {},
  chordOffset: {},          // per-song chord timing nudge in seconds (like lyricOffset)
  streakSaves: [],          // day-keys recovered with a streak "pemulihan"
  wakes: [],                // Musik pagi: { id, on, hour, minute, days, once, from, playlistId, title, random }
  routines: [],             // Rutinitas: { id, on, trigger, hour, minute, days, once, actions, text }
  sounds: [],               // Suara tersimpan: { id, name, tone, treble, turn, reverb, style }
  session: null,            // the queue as it was, to go on with next time
  playAt: 0,                // seconds into its current song
  picks: null,              // what YouTube Music gave for the day's recommendations: { day, songs, albums, lists }
  alarm: null,              // one alarm, from before Musik pagi; moved into `wakes` on load
  volume: 0.8,
  profile: { name: '', bio: '', photo: '' }, // local profile only, no online account
  engineOk: false,
};

// Each key also needs its shape in lib/store.mjs.
const PERSIST = ['liked', 'history', 'plays', 'playlists', 'podcasts', 'positions', 'localFolders', 'localTracks',
  'searches', 'lyricChoice', 'lyricOffset', 'lyricCustom', 'chords', 'chordOffset', 'streakSaves', 'alarm', 'volume', 'profile',
  'wakes', 'routines', 'sounds', 'session', 'playAt', 'picks'];

export async function loadState() {
  const vals = await Promise.all(['settings', ...PERSIST].map(k => api.store.get(k)));
  const [settings, ...rest] = vals;
  state.settings = { ...structuredClone(DEFAULT_SETTINGS), ...(settings ?? {}) };
  PERSIST.forEach((k, i) => { if (rest[i] != null) state[k] = rest[i]; });
  state.settings.pitch = Math.max(-6, Math.min(6, state.settings.pitch)); // Nada once reached a whole octave
  // The clock's switch and size were once a single choice.
  if (typeof state.settings.ambientClock === 'string') Object.assign(state.settings, { ambientClock: state.settings.ambientClock !== 'off', ambientClockSize: state.settings.ambientClock === 'small' ? 'small' : 'big' });
  // Ambient mode once took its text size from the song panel; the first time, it keeps the size it had.
  if (settings && settings.ambientTextSize == null) {
    const by = screen.width * .0125; // its share that grows with the screen
    state.settings.ambientTextSize = Math.round((state.settings.lyricSize * .6 + by) / (26 * .6 + by) * 20) * 5;
    save('settings');
  }
  // Songs without an artist were saved in the language of that moment.
  const mine = say('Tidak diketahui'), other = lang === 'en' ? 'Tidak diketahui' : 'Unknown';
  for (const list of [state.localTracks, state.liked, state.history, state.plays, state.session?.queue ?? [], ...state.playlists.map(p => p.tracks)]) {
    for (const t of list) if (t?.artist === other) t.artist = mine;
  }
  // The old equalizer and single alarm live on in their new places.
  const eq = settings?.eq;
  if (eq) {
    if (!settings.tone) state.settings.tone = fromOldEq(eq);
    delete state.settings.eq;
    save('settings');
  }
  const a = state.alarm;
  if (a) {
    if (a.on || a.time !== '07:00') {
      const [hour, minute] = a.time.split(':').map(Number), list = state.playlists.find(p => p.id === a.source);
      state.wakes.push({ id: newId('w'), on: a.on && a.days.length > 0, hour, minute, days: a.days.map(d => d || 7).sort(), from: list ? 'playlist' : a.source === 'history' ? 'history' : 'liked', playlistId: list?.id ?? '', title: list?.title ?? '', random: true });
      save('wakes');
    }
    state.alarm = null;
    save('alarm');
  }
}
export const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

const timers = {};
const write = key => {
  clearTimeout(timers[key]);
  delete timers[key];
  return api.store.set(key, key === 'settings' ? state.settings : state[key])
    .catch(e => { console.error('save', key, e); emit('saveFailed', key); });
};
/** Save a key soon (coalesces rapid changes). */
export function save(key, delay = 300) {
  clearTimeout(timers[key]);
  timers[key] = setTimeout(write, delay, key);
}
/** Write everything still waiting, before the app closes. */
export const saveNow = () => Promise.all(Object.keys(timers).map(write));

export function setSetting(key, value) {
  state.settings[key] = value;
  save('settings');
  emit('settings', key);
}

/** Back to how a new library starts. Returns a function that undoes it. */
export function resetSettings(keys) {
  const before = keys.map(k => [k, state.settings[k]]);
  const put = list => list.forEach(([k, v]) => setSetting(k, v));
  put(keys.map(k => [k, structuredClone(DEFAULT_SETTINGS[k])]));
  return () => put(before);
}

// ---- Event bus ----------------------------------------------------------------
const handlers = {};
export const on = (ev, fn) => { (handlers[ev] ??= new Set()).add(fn); return () => handlers[ev].delete(fn); };
export const emit = (ev, ...args) => handlers[ev]?.forEach(fn => { try { fn(...args); } catch (e) { console.error(ev, e); } });

/** Hears `events` for as long as `node` is on the page. Without this a page left behind stays in memory for good, with all its rows:
 *  whatever listens holds on to it. A node that never made it onto the page is let go two pages later. */
export function whileShown(node, events, fn) {
  let seen = false, missed = 0;
  const gone = () => { seen ||= node.isConnected; return seen && !node.isConnected; };
  const end = () => offs.forEach(off => off());
  const offs = events.map(ev => on(ev, (...args) => { if (gone()) end(); else fn(...args); }));
  offs.push(on('route', () => { if (gone() || (!seen && ++missed > 1)) end(); }));
}

// ---- Library helpers ------------------------------------------------------------
export const slim = t => ({
  type: 'track', kind: t.kind ?? 'song', id: t.id, title: t.title, artist: t.artist ?? '', artistId: t.artistId ?? '',
  album: t.album ?? '', albumId: t.albumId ?? '', duration: t.duration ?? 0, thumb: t.thumb ?? '',
  // Songs on this PC keep their file location so they still play after a restart.
  ...(t.kind === 'local' && t.path ? { path: t.path, audio: t.audio } : {}),
});
export const isLiked = id => state.liked.some(t => t.id === id);
export function toggleLike(t) {
  const liked = isLiked(t.id);
  state.liked = liked ? state.liked.filter(l => l.id !== t.id) : [slim(t), ...state.liked];
  save('liked');
  emit('liked', t.id, !liked);
  return !liked;
}

export function newPlaylist(title, tracks = [], thumb = '') {
  const p = { id: 'pl_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title, thumb, tracks: tracks.map(slim), created: Date.now() };
  state.playlists.unshift(p);
  save('playlists');
  emit('playlists');
  return p;
}
export function addToPlaylist(pid, tracks) {
  const p = state.playlists.find(x => x.id === pid);
  if (!p) return 0;
  const have = new Set(p.tracks.map(t => t.id));
  const add = tracks.filter(t => !have.has(t.id)).map(slim);
  p.tracks.push(...add);
  save('playlists');
  emit('playlists');
  return add.length;
}

/** Days (local date strings) with listening activity, newest first. */
export const STREAK_GOAL_MIN = 15; // a day joins the streak once you pass the daily minutes goal
export const STREAK_RECOVER_CAP = 4; // recoveries ("pemulihan") allowed per calendar month ("x/4")
export const FLAMES = [say('Redup'), say('Lilin'), say('Pelita'), say('Obor'), say('Api unggun'), say('Suar'), say('Api las'), say('Komet'), say('Matahari'), say('Galaksi')];
export const FLAME_AT = [0, 1, 7, 14, 30, 61, 91, 183, 365, 730]; // streak days for each flame level ("Tingkat api")
export function flameLevel(days) {
  let lv = 0;
  for (let i = 0; i < FLAME_AT.length; i++) if (days >= FLAME_AT[i]) lv = i;
  return { level: lv, name: FLAMES[lv] };
}
const dayStr = d => d.toDateString();
export function streak() {
  // Minutes listened per calendar day; a day counts once it reaches the goal, or was recovered.
  const perDay = new Map();
  for (const p of state.plays) { const k = dayStr(new Date(p.ts)); perDay.set(k, (perDay.get(k) ?? 0) + p.sec); }
  const saves = new Set(state.streakSaves ?? []);
  const met = k => saves.has(k) || (perDay.get(k) ?? 0) >= STREAK_GOAL_MIN * 60;
  // Current run, counting back from today (today doesn't break the run until it's over).
  let n = 0;
  const d = new Date();
  if (!met(dayStr(d))) d.setDate(d.getDate() - 1);
  while (met(dayStr(d))) { n++; d.setDate(d.getDate() - 1); }
  // Longest run ever over the goal-met days.
  const days = [...perDay.keys()].filter(met).map(k => new Date(k).setHours(0, 0, 0, 0)).sort((a, b) => a - b);
  let best = 0, run = 0, prev = null;
  for (const t of days) { run = prev != null && t - prev <= 1.5 * 864e5 ? run + 1 : 1; if (run > best) best = run; prev = t; }
  const today = dayStr(new Date());
  // Recovery: yesterday missed but the day before was kept, and a recovery is still free this month.
  const y = new Date(); y.setDate(y.getDate() - 1);
  const by = new Date(); by.setDate(by.getDate() - 2);
  const mk = t => `${new Date(t).getFullYear()}-${new Date(t).getMonth()}`;
  const monthUsed = [...saves].filter(k => mk(k) === mk(Date.now())).length;
  const recoverable = !met(dayStr(y)) && met(dayStr(by)) && monthUsed < STREAK_RECOVER_CAP;
  return {
    days: n, best, today: met(today), todayMin: Math.round((perDay.get(today) ?? 0) / 60), goal: STREAK_GOAL_MIN,
    totalDays: perDay.size, recover: { recoverable, missedKey: dayStr(y), monthUsed, cap: STREAK_RECOVER_CAP },
    ...flameLevel(n),
  };
}
/** Spend a monthly recovery to fill the missed day so the streak bridges it. */
export function recoverStreak() {
  const st = streak();
  if (!st.recover.recoverable || !st.today) return false; // only once today's goal is met
  state.streakSaves = [...(state.streakSaves ?? []), st.recover.missedKey];
  save('streakSaves');
  return true;
}
