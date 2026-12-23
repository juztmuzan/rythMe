// Pitch shifting with a phase vocoder. The sound is stretched in time frame by frame and read back faster or
// slower, so the speed stays and the pitch moves.
//  - Every spectral peak keeps its own frequency and carries the bins around it along ("phase locking"), and both
//    channels turn by the same angle: no flutter, and the stereo image stays.
//  - On a drum hit the phases start afresh, so the attack stays sharp.
//  - The tone colour (formants) stays where it was for the part of the shift the listener asked for: a voice an
//    octave up is a high voice and not a chipmunk.

const TAPS = 16, STEPS = 512;
const SINC = (() => { // windowed sinc, STEPS positions between two samples
  const t = new Float32Array((STEPS + 1) * TAPS);
  for (let s = 0; s <= STEPS; s++) for (let i = 0; i < TAPS; i++) {
    const x = i - TAPS / 2 + 1 - s / STEPS, w = Math.cos(Math.PI * x / TAPS) ** 2;
    t[s * TAPS + i] = Math.abs(x) < 1e-9 ? 1 : Math.abs(x) >= TAPS / 2 ? 0 : Math.sin(Math.PI * x) / (Math.PI * x) * w;
  }
  return t;
})();

class FFT {
  constructor(n) {
    this.n = n;
    this.cos = new Float64Array(n / 2); this.sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) { this.cos[i] = Math.cos(2 * Math.PI * i / n); this.sin[i] = Math.sin(2 * Math.PI * i / n); }
    this.rev = new Uint32Array(n);
    for (let i = 1, bits = Math.log2(n); i < n; i++) this.rev[i] = (this.rev[i >> 1] >> 1) | ((i & 1) << (bits - 1));
  }

  /** In place; swap `re` and `im` for the inverse (not scaled). */
  run(re, im) {
    const { n, rev, cos, sin } = this;
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let i = 0; i < n; i += 2) { const r = re[i + 1], m = im[i + 1]; re[i + 1] = re[i] - r; im[i + 1] = im[i] - m; re[i] += r; im[i] += m; }
    for (let half = 2; half < n; half *= 2) {
      const step = n / (2 * half);
      for (let k = 0, a = 0; k < half; k++, a += step) {
        const c = cos[a], s = sin[a];
        for (let i = k; i < n; i += 2 * half) {
          const j = i + half, r = re[j] * c + im[j] * s, m = im[j] * c - re[j] * s;
          re[j] = re[i] - r; im[j] = im[i] - m; re[i] += r; im[i] += m;
        }
      }
    }
  }
}

const wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

export class PitchShifter {
  constructor(rate) {
    const n = this.n = 2 ** Math.round(Math.log2(rate * 0.085)), bins = this.bins = n / 2 + 1; // 4096 at 48 kHz
    this.rate = rate;
    this.fft = new FFT(n);
    this.win = Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));
    this.input = [new Float32Array(n * 4), new Float32Array(n * 4)];
    this.stretched = [new Float64Array(n * 2), new Float64Array(n * 2), new Float64Array(n * 2)]; // left, right and the windows' weight
    this.re = new Float64Array(n); this.im = new Float64Array(n);
    for (const k of ['lr', 'li', 'rr', 'ri', 'power', 'before', 'phase', 'last', 'out', 'sum', 'body']) this[k] = new Float64Array(bins + 1);
    this.owner = new Int32Array(bins);
    this.reset();
  }

  reset() {
    for (const a of [...this.input, ...this.stretched, this.before, this.last, this.out]) a.fill(0);
    this.written = 0;       // input samples so far
    this.at = -this.n;      // where the newest frame starts in the input
    this.made = 0;          // finished samples of the stretched sound
    this.read = 0;          // reading position in it
    this.fresh = true;
    this.calm = 0;
    this.lastHop = this.n;
  }

  /** Delay between a sound going in and coming out, in seconds. */
  get latency() { return this.n / 2 / this.rate; }

  /** `ratio` moves the pitch; `body` is the part of it that must leave the tone colour alone. */
  process(input, output, ratio, body = ratio) {
    const len = input[0].length, size = this.input[0].length, ring = this.stretched[0].length, weight = this.stretched[2];
    for (let i = 0; i < len; i++) {
      const w = (this.written + i) % size;
      this.input[0][w] = input[0][i];
      this.input[1][w] = (input[1] ?? input[0])[i];
    }
    this.written += len;
    while (this.made < this.read + len * ratio + TAPS) this.frame(ratio, body);
    for (let i = 0; i < len; i++) {
      const whole = Math.floor(this.read), row = Math.round((this.read - whole) * STEPS) * TAPS;
      for (let c = 0; c < 2; c++) {
        const s = this.stretched[c];
        let v = 0;
        for (let k = 0; k < TAPS; k++) { const p = (whole + k - TAPS / 2 + 1 + ring) % ring; v += s[p] / Math.max(weight[p], 0.1) * SINC[row + k]; }
        if (output[c]) output[c][i] = v / this.n;
      }
      this.read += ratio;
    }
  }

  frame(ratio, body) {
    const hop = this.n / (ratio > 1.3 ? 4 : 8); // between frames of the stretched sound
    const { n, bins, fft, win, re, im, lr, li, rr, ri, power, before, phase, last, out, owner } = this;
    const size = this.input[0].length;
    // Step through the input; a small correction keeps the delay constant when the ratio changes.
    const goal = this.written - n - (this.made - this.read) / ratio, plan = this.at + hop / ratio;
    const from = Math.abs(goal - plan) > n ? goal : plan + (goal - plan) * 0.02;
    const start = Math.min(Math.round(from), this.written - n), step = start - Math.round(this.at);
    this.at = Math.min(from, this.written - n);

    for (let i = 0; i < n; i++) {
      const p = (((start + i) % size) + size) % size;
      re[i] = this.input[0][p] * win[i]; im[i] = this.input[1][p] * win[i];
    }
    fft.run(re, im);
    // Two real channels in one transform: take them apart.
    let rise = 0, total = 1e-12;
    for (let k = 0; k < bins; k++) {
      const m = (n - k) % n;
      lr[k] = (re[k] + re[m]) / 2; li[k] = (im[k] - im[m]) / 2;
      rr[k] = (im[k] + im[m]) / 2; ri[k] = (re[m] - re[k]) / 2;
      power[k] = lr[k] * lr[k] + li[k] * li[k] + rr[k] * rr[k] + ri[k] * ri[k];
      // the phase of the louder channel stands for both
      phase[k] = lr[k] * lr[k] + li[k] * li[k] >= rr[k] * rr[k] + ri[k] * ri[k] ? Math.atan2(li[k], lr[k]) : Math.atan2(ri[k], rr[k]);
      const a = Math.sqrt(power[k]), b = Math.sqrt(before[k]);
      if (a > b) rise += a - b;
      total += a;
    }

    // A hit: much of the spectrum jumps up at once.
    const hit = rise / total > 0.42 && this.calm <= 0;
    this.calm = hit ? Math.round(n / 2 / Math.max(1, step)) : this.calm - 1;
    const restart = this.fresh || hit || step <= 0;

    // Peaks, and which of them each bin follows.
    let prev = -1;
    for (let k = 0; k < bins; k++) {
      const v = power[k];
      if (v < (power[k - 1] ?? 0) || v < (power[k - 2] ?? 0) || v <= (power[k + 1] ?? 0) && k + 1 < bins || v <= (power[k + 2] ?? 0) && k + 2 < bins) continue;
      let cut = 0;
      if (prev >= 0) { // the border lies at the quietest bin in between
        cut = prev;
        for (let j = prev + 1; j < k; j++) if (power[j] < power[cut]) cut = j;
      }
      for (let j = prev < 0 ? 0 : cut; j <= k; j++) owner[j] = k;
      prev = k;
      for (let j = k + 1; j < bins; j++) owner[j] = k;
    }
    if (prev < 0) owner.fill(0);

    this.envelope(body);
    const top = Math.min(bins - 1, Math.floor((bins - 1) / Math.max(1, ratio))); // above this it would fold back
    re.fill(0); im.fill(0);
    let peak = -1, c = 1, s = 0;
    for (let k = 0; k <= top; k++) {
      if (owner[k] !== peak) {
        peak = owner[k];
        const w = 2 * Math.PI * peak / n;
        const turn = restart ? 0 : out[peak] + hop * (w + wrap(phase[peak] - last[peak] - w * step) / step) - phase[peak];
        c = Math.cos(turn); s = Math.sin(turn);
        this.turn = turn;
      }
      const g = this.body[k];
      const a = (lr[k] * c - li[k] * s) * g, b = (lr[k] * s + li[k] * c) * g, d = (rr[k] * c - ri[k] * s) * g, e = (rr[k] * s + ri[k] * c) * g;
      sum2(re, im, k, n, a, b, d, e);
      out[k] = phase[k] + this.turn;
    }
    for (let k = top + 1; k < bins; k++) out[k] = phase[k];
    last.set(phase); before.set(power);
    this.fresh = false;

    fft.run(im, re); // inverse
    const [left, right, weight] = this.stretched, ring = left.length;
    for (let i = 0; i < n; i++) {
      const p = (this.made + i) % ring, g = win[i];
      if (i >= n - this.lastHop) left[p] = right[p] = weight[p] = 0; // reached for the first time
      left[p] += re[i] * g; right[p] += im[i] * g; weight[p] += g * g;
    }
    this.lastHop = hop;
    this.made += hop;
  }

  /** Per bin, the gain that puts the original tone colour back after the shift. */
  envelope(body) {
    const { bins, power, sum, body: gain, rate, n } = this;
    if (Math.abs(body - 1) < 1e-3) { gain.fill(1); return; }
    sum[0] = 0;
    for (let k = 0; k < bins; k++) sum[k + 1] = sum[k] + power[k];
    const floor = sum[bins] / bins * 1e-7 + 1e-18, hz = rate / n;
    const level = k => { // average power around bin k: 250 Hz wide in the bass, a quarter of the frequency above
      const half = Math.max(250, k * hz * 0.25) / 2 / hz, a = Math.max(0, Math.round(k - half)), b = Math.min(bins, Math.round(k + half) + 1);
      return b > a ? (sum[b] - sum[a]) / (b - a) + floor : floor;
    };
    for (let k = 0; k < bins; k++) gain[k] = Math.min(4, Math.max(0.25, Math.sqrt(level(Math.min(bins - 1, k * body)) / level(k))));
  }
}

/** Adds the bins of two real channels back into one complex spectrum (left + i·right). */
function sum2(re, im, k, n, a, b, d, e) {
  re[k] = a - e; im[k] = b + d;
  if (k && k < n / 2) { re[n - k] = a + e; im[n - k] = d - b; }
}
