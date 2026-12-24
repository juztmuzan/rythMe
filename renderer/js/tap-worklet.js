// Hands the sound passing through to the page in blocks of interleaved 32-bit samples (inspect.js looks at them). Plays nothing.
const FRAMES = 4096;
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.block = new Int32Array(FRAMES * 2); this.n = 0; this.heard = false; }
  process([sound]) {
    const l = sound[0], r = sound[1] ?? l;
    if (!l) return true;
    for (let i = 0; i < l.length; i++) {
      if (l[i] || r[i]) this.heard = true;
      this.block[this.n * 2] = Math.max(-1, Math.min(1, l[i])) * 2147483647; this.block[this.n * 2 + 1] = Math.max(-1, Math.min(1, r[i])) * 2147483647;
      if (++this.n < FRAMES) continue;
      if (this.heard) this.port.postMessage(this.block); // nothing at all: paused, or still loading
      this.n = 0; this.heard = false;
    }
    return true;
  }
}
registerProcessor('tap', Tap);
