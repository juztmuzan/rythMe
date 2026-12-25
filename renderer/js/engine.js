// Audio engine (hidden window). Captures the main window's sound, which the
// main window itself keeps muted, and plays it through our own effects chain:
//   capture -> pitch -> headphone correction -> ten bands -> effects, loudness match and limiter -> volume -> speakers
import { BANDS, headroomDb } from './tone.js';

const api = window.api;
const FIXES = 21; // filters kept ready: Treble and a headphone correction

let ctx = null, nodes = null;
let stream = null; // the main window's sound
let sink = '';     // the device to play on; '' is the one Windows uses
let cfg = { volume: 0.8, boost: 1, tone: BANDS.map(() => 0), fix: null, plain: false, pitch: 0, own: 0, room: 0, early: -1, lofi: false, orbit: false, hush: false, listen: false };

/** Sets up the whole chain on a device, in place of the one there was. */
async function build(sinkId) {
  // 48 kHz is what the capture delivers; a faster device would only double the work.
  const old = ctx, next = new AudioContext({ latencyHint: 0.03, sampleRate: 48000, sinkId });
  next.addEventListener('error', () => { if (next === ctx) renew(); });
  await Promise.all(['pitch', 'fx'].map(n => next.audioWorklet.addModule(`js/${n}-worklet.js`)));
  let src = null;
  /** Takes the sound in afresh. An old source keeps what came in while the context slept, and would play everything that much later. */
  const listen = () => {
    src?.disconnect();
    src = next.createMediaStreamSource(stream);
    src.connect(pitch); src.connect(effects, 0, 1); src.connect(ear);
  };
  const pitch = new AudioWorkletNode(next, 'pitch', { outputChannelCount: [2] });
  const effects = new AudioWorkletNode(next, 'effects', { numberOfInputs: 2, outputChannelCount: [2] });
  const fixes = Array.from({ length: FIXES }, () => Object.assign(next.createBiquadFilter(), { type: 'peaking' }));
  const bands = BANDS.map((f, i) => {
    const b = next.createBiquadFilter();
    b.type = i === 0 ? 'lowshelf' : i === BANDS.length - 1 ? 'highshelf' : 'peaking';
    b.frequency.value = f; b.Q.value = 1.1;
    return b;
  });
  const master = next.createGain();
  master.gain.value = 0; // rises to the volume: no loud start in the middle of a song

  // Straight to the device. Through an <audio> element with a MediaStream, Chromium would play some 10 % too slow or too fast
  // for many seconds, to make up for the time the engine slept: a song changed its pitch and then went back.
  [pitch, ...fixes, ...bands, effects, master, next.destination].reduce((a, b) => a.connect(b));

  const ear = Object.assign(next.createAnalyser(), { fftSize: 4096 }); // hears when a song has gone silent
  listen();

  ctx = next; sent = '';
  nodes = { listen, pitch, fixes, bands, effects, ear, master };
  old?.close().catch(() => {});
  apply();
}

// ---- Rest: working through silence takes a tenth of a processor core, so with nothing playing the engine sleeps after a while.
const REST = 30000;
let restTimer = 0, awake = false, turn = Promise.resolve();
/** One thing after the other. A device that is gone may never answer, so nothing is waited for longer than 2 seconds. */
const inTurn = job => {
  turn = turn.then(() => Promise.race([job(), new Promise(done => setTimeout(done, 2000))])).catch(e => console.error('audio engine', e));
};
const sleep = on => inTurn(async () => {
  awake = !on;
  if (!nodes || on === (ctx.state === 'suspended')) return;
  if (on) await ctx.suspend(); else { nodes.listen(); await ctx.resume(); }
});
/** Something plays, or is about to. */
function stir() {
  clearTimeout(restTimer);
  restTimer = setTimeout(sleep, REST, true);
  sleep(false);
}

// ---- Devices come and go. A context whose device was unplugged can stay silent for good, also on another device, so
// every change of device gets a new one. The guard does the same when the sound stands still although something plays.
let renewTimer = 0, tries = 0, heardAt = -1;
function renew() {
  clearTimeout(renewTimer);
  renewTimer = setTimeout(inTurn, 150, async () => {
    if (!stream) return;
    await build(tries++ ? '' : sink); // the chosen device doesn't answer: the one Windows uses
    heardAt = -1;
    if (awake) await ctx.resume(); else await ctx.suspend();
  });
}
setInterval(() => {
  if (!awake || !ctx) { heardAt = -1; return; }
  if (ctx.currentTime !== heardAt) { if (heardAt > 0) tries = 0; heardAt = ctx.currentTime; } else renew();
}, 1500);

let sent = '';
function apply() {
  if (!nodes) return;
  const t = ctx.currentTime;
  const up = v => 2 ** (v / 12);
  nodes.pitch.port.postMessage({ ratio: up(cfg.pitch), body: up(cfg.own) });
  nodes.bands.forEach((b, i) => b.gain.setTargetAtTime(cfg.tone[i] ?? 0, t, 0.05));
  nodes.fixes.forEach((b, i) => {
    const f = cfg.fix?.filters[i];
    if (f) { b.type = f.type; b.frequency.value = f.f; b.Q.value = f.q; }
    b.gain.setTargetAtTime(f?.gain ?? 0, t, 0.05);
  });
  const down = headroomDb(cfg.tone, cfg.fix), { room, early, lofi, orbit, hush, plain } = cfg;
  const shaped = down > 0 || cfg.tone.some(Boolean) || !!cfg.fix?.filters.some(f => f.gain) || room > 0 || lofi || orbit || hush || Math.abs(cfg.pitch) > 1e-3;
  // Compared with the original, both should sound equally loud: a changed sound gets at most 3 dB of its headroom back.
  const level = cfg.boost * 10 ** (-(plain ? Math.max(0, (cfg.down ?? 0) - 3) : down) / 20);
  const fx = { room, early, lofi, orbit, hush, level, match: shaped && !plain, limit: shaped || cfg.boost > 1 };
  if (sent !== (sent = JSON.stringify(fx))) nodes.effects.port.postMessage(fx);
  nodes.master.gain.setTargetAtTime(cfg.volume, t, 0.03);
  listenForQuiet(cfg.listen);
}

/** "Rapat": near the end of a song the player asks to be told when it has gone silent for a moment. */
let earTimer = null, hushed = 0;
function listenForQuiet(on) {
  if (on === !!earTimer) return;
  clearInterval(earTimer);
  earTimer = null; hushed = 0;
  if (!on) return;
  const buf = new Float32Array(nodes.ear.fftSize);
  earTimer = setInterval(() => {
    nodes.ear.getFloatTimeDomainData(buf);
    const loud = Math.sqrt(buf.reduce((s, v) => s + v * v, 0) / buf.length);
    hushed = loud < 0.0025 ? hushed + 1 : 0; // about -52 dB
    api.engine.quiet(hushed >= 4);
  }, 80);
}

api.engine.onSet(next => {
  if (next.play) { stir(); return; }
  if (next.sinkId !== undefined && (next.gone || next.sinkId !== sink)) { sink = next.sinkId; tries = 0; renew(); }
  cfg = { ...cfg, ...next }; apply();
});

// ---- Windows media controls (media widgets, keyboard media keys, volume flyout, lock screen)
// Chromium only reports ordinary media elements to Windows, not an AudioContext,
// so a silent looping "anchor" plays and pauses with the real player.
// That makes rythMe a media session Windows and other apps can see and control.
function silentWav(seconds = 15, rate = 8000) {
  const n = seconds * rate;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}
const anchor = new Audio(silentWav());
anchor.loop = true;

let lastMeta = '';
api.onState(s => {
  if (s?.playing) stir();
  if (!s?.track) { if (!anchor.paused) anchor.pause(); return; }
  if (s.playing && anchor.paused) anchor.play().catch(() => {});
  else if (!s.playing && !anchor.paused) anchor.pause();
  const artist = s.lockLyrics && s.lyric ? s.lyric : s.track.artist;
  const key = [s.track.id, s.track.title, artist, s.track.thumb].join('|');
  if (key !== lastMeta) {
    lastMeta = key;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: s.track.title,
      artist,
      album: s.lockLyrics && s.lyric ? `${s.track.artist} · rythMe` : s.track.album || 'rythMe',
      artwork: s.track.thumb ? [{ src: new URL(s.track.thumb, location.origin).href, sizes: '544x544' }] : [],
    });
  }
  navigator.mediaSession.playbackState = s.playing ? 'playing' : 'paused';
  if (s.duration > 0 && s.time <= s.duration) {
    try { navigator.mediaSession.setPositionState({ duration: s.duration, position: Math.max(0, s.time), playbackRate: 1 }); } catch { /* ignore */ }
  }
});
for (const [action, cmd] of [['play', 'play'], ['pause', 'pause'], ['nexttrack', 'next'], ['previoustrack', 'prev'], ['stop', 'pause']]) {
  navigator.mediaSession.setActionHandler(action, () => api.command(cmd));
}
navigator.mediaSession.setActionHandler('seekto', d => api.command('seek', d.seekTime));

// ---- Start
(async () => {
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    stream.getVideoTracks().forEach(t => t.stop());
    if (!stream.getAudioTracks().length) throw new Error('no audio track');
    await build(sink);
    if (ctx.state !== 'running') await ctx.resume();
    stir();
    api.engine.status(true);
    stream.getAudioTracks()[0].addEventListener('ended', () => api.engine.status(false));
  } catch (e) {
    console.error('audio engine unavailable', e);
    api.engine.status(false);
  }
})();
