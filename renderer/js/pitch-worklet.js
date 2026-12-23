// Nada in the audio thread (the maths is in pitch.mjs). Sound that needs no shift passes untouched.
import { PitchShifter } from './pitch.mjs';

class PitchNode extends AudioWorkletProcessor {
  constructor() {
    super();
    this.shift = new PitchShifter(sampleRate);
    this.want = { ratio: 1, body: 1 };
    this.now = this.want;
    this.mix = 0; // 0: as it came in, 1: shifted
    this.warm = 0;
    this.wet = [new Float32Array(128), new Float32Array(128)];
    this.port.onmessage = e => { this.want = e.data; };
  }

  process([input], [output]) {
    if (!input.length) return true;
    const len = input[0].length, on = Math.abs(this.want.ratio - 1) > 1e-4;
    if (on) this.now = this.want; // fades out at the old pitch
    if (!on && !this.mix) {
      if (this.warm) { this.shift.reset(); this.warm = 0; }
      output.forEach((o, c) => o.set(input[Math.min(c, input.length - 1)]));
      return true;
    }
    this.shift.process(input, this.wet, this.now.ratio, this.now.body);
    this.warm += len;
    const step = 1 / (sampleRate * 0.03), go = on ? this.warm > this.shift.n * 1.5 : false;
    for (let i = 0; i < len; i++) {
      this.mix = go ? Math.min(1, this.mix + step) : on ? this.mix : Math.max(0, this.mix - step);
      for (let c = 0; c < output.length; c++) { const dry = input[Math.min(c, input.length - 1)][i]; output[c][i] = dry + (this.wet[c][i] - dry) * this.mix; }
    }
    return true;
  }
}
registerProcessor('pitch', PitchNode);
