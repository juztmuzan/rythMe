// The effects of fx.mjs in the audio thread. Input 0: the sound; input 1: the song before anything was done to it.
import { Effects } from './fx.mjs';

const SILENCE = new Float32Array(128);
class EffectsNode extends AudioWorkletProcessor {
  constructor() {
    super();
    this.fx = new Effects(sampleRate);
    this.port.onmessage = e => this.fx.set(e.data);
  }

  process([sound, song], [output]) {
    output.forEach((o, c) => o.set(sound[c] ?? sound[0] ?? SILENCE));
    this.fx.process(output, [song[0] ?? SILENCE, song[1] ?? song[0] ?? SILENCE]);
    return true;
  }
}
registerProcessor('effects', EffectsNode);
