// The main window's own sound as a MediaStream (before effects), shared by chord
// detection and video recording. Captured once, on first use.
import { say } from './i18n.js';
let streamPromise = null;
let ctx = null;

export function captureAudio() {
  streamPromise ??= navigator.mediaDevices.getDisplayMedia({
    video: true,
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  }).then(s => {
    s.getVideoTracks().forEach(t => { t.stop(); s.removeTrack(t); });
    if (!s.getAudioTracks().length) throw new Error(say('Tidak ada suara yang bisa direkam.'));
    return s;
  }).catch(e => { streamPromise = null; throw e; });
  return streamPromise;
}

export function audioContext() {
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
