// The effects after the equalizer: room, lo-fi, orbit (8D), quiet detail, loudness match and limiter.
// Plain sample processing, so it runs in the audio thread (fx-worklet.js) and in the tests alike.
const PI2 = 2 * Math.PI, STEP = 32; // slow values are worked out every 32 samples
const pole = (seconds, rate) => 1 - Math.exp(-1 / (seconds * rate)); // one-pole smoothing with this time constant
const lowpass = (hz, rate) => 1 - Math.exp(-PI2 * Math.min(hz, rate * 0.45) / rate);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Fades an effect in and out over 20 ms, and says when it can be skipped. */
class Mix {
  constructor(rate) { this.step = 1 / (rate * 0.02); this.v = 0; this.to = 0; }
  get idle() { return !this.v && !this.to; }
  next() { if (this.v !== this.to) this.v = this.to > this.v ? Math.min(this.to, this.v + this.step) : Math.max(this.to, this.v - this.step); return this.v; }
}

class Biquad {
  constructor(b0, b1, b2, a1, a2) { Object.assign(this, { b0, b1, b2, a1, a2, x: 0, y: 0 }); }
  run(v) { const o = this.b0 * v + this.x; this.x = this.b1 * v - this.a1 * o + this.y; this.y = this.b2 * v - this.a2 * o; return o; }
  power(w) {
    const { b0, b1, b2, a1, a2 } = this, c = Math.cos(w), d = Math.cos(2 * w), s = Math.sin(w), t = Math.sin(2 * w);
    return ((b0 + b1 * c + b2 * d) ** 2 + (b1 * s + b2 * t) ** 2) / ((1 + a1 * c + a2 * d) ** 2 + (a1 * s + a2 * t) ** 2);
  }
}
function pass(high, hz, rate) { // Butterworth
  const w = PI2 * Math.min(hz, rate * 0.45) / rate, c = Math.cos(w), al = Math.sin(w) / Math.SQRT2, a0 = 1 + al, k = high ? 1 + c : 1 - c;
  return new Biquad(k / 2 / a0, (high ? -k : k) / a0, k / 2 / a0, -2 * c / a0, (1 - al) / a0);
}

/** Average level of the music so far, unmoved by silence. */
class Level {
  constructor(rate, seconds) { this.len = Math.round(rate * 0.1); this.keep = 1 - Math.exp(-0.1 / seconds); this.reset(); }
  reset() { this.sum = this.n = this.blocks = 0; this.power = 10 ** -1.8; }
  add(p) {
    this.sum += p;
    if (++this.n < this.len) return;
    const mean = this.sum / this.n;
    this.sum = this.n = 0;
    if (mean > 1e-7) this.power += (mean - this.power) * Math.max(1 / ++this.blocks, this.keep);
  }
}

const prime = v => { for (v = Math.max(2, Math.round(v)); ; v++) { let i = 2; while (i * i <= v && v % i) i++; if (i * i > v) return v; } };
class AllPass {
  constructor(len) { this.buf = new Float64Array(len); this.i = 0; }
  run(v) { const old = this.buf[this.i], into = v + old * 0.6; this.buf[this.i] = into; if (++this.i === this.buf.length) this.i = 0; return old - into * 0.6; }
}

/** Ruang: eight delay lines feeding each other, with first echoes; it steps back while the music is loud. */
class Room {
  constructor(rate) {
    this.rate = rate;
    this.lens = Array.from({ length: 8 }, (_, i) => prime(0.02 * 4 ** (i / 7) * rate)); // 20 to 80 ms
    this.size = 2 ** Math.ceil(Math.log2(this.lens[7] + rate * 0.001 + 4));
    this.lines = this.lens.map(() => new Float64Array(this.size));
    this.pre = new Float64Array(2 ** Math.ceil(Math.log2(rate * 0.064 + 2)));
    this.high = pass(true, 125, rate); this.lowK = lowpass(7000, rate);
    this.smear = [0.0023, 0.0037, 0.0059, 0.0093].map(s => new AllPass(prime(s * rate)));
    this.smearL = new AllPass(prime(0.0023 * rate)); this.smearR = new AllPass(prime(0.0037 * rate));
    this.fed = new Float64Array(8); this.keep = new Float64Array(8); this.damp = new Float64Array(8); this.state = new Float64Array(8); this.out = new Float64Array(8);
    const at = i => (((i / 6 | 0) * 0.5 + i % 6 + 1) * (Math.sqrt(5) - 1) / 2) % 1 * 0.5 + 0.5; // spread by the golden ratio
    this.tapAt = Array.from({ length: 12 }, (_, i) => at(i));
    this.tapGain = this.tapAt.map((t, i) => ((i / 6 | 0) + i % 6) % 2 ? -1 / t : 1 / t);
    for (const c of [0, 6]) { const e = Math.hypot(...this.tapGain.slice(c, c + 6)); for (let i = c; i < c + 6; i++) this.tapGain[i] /= e; }
    this.taps = null; this.old = null; this.turnover = 1;
    this.fast = pole(0.05 / STEP, rate); this.slow = pole(3 / STEP, rate); this.down = pole(0.02, rate); this.up = pole(0.35, rate);
    this.now = { dry: 1, wet: 0, first: 0 }; this.goal = { ...this.now };
    this.glide = pole(0.007, rate);
    this.amount = 0; this.early = 0;
    this.clear();
  }

  clear() {
    for (const l of [...this.lines, this.pre, this.state]) l.fill(0);
    this.i = 0; this.lp = 0; this.tick = 0; this.power = 0; this.quick = this.usual = 0; this.count = 0; this.duck = this.duckTo = 1; this.phase = this.sway1 = this.sway3 = this.sway5 = this.sway7 = 0;
    this.silent = true;
  }

  set(amount, early) {
    amount = clamp(amount || 0, 0, 1);
    early = clamp(early < 0 || early == null ? amount / 3 : early, 0, 0.5);
    if (amount === this.amount && early === this.early) return;
    this.amount = amount; this.early = early;
    const ratio = amount ? 10 ** (-1.5 * (amount > 0.05 ? 1 - (amount - 0.05) / 0.95 : 1)) : 0; // wet to dry: -15 dB up to equal
    this.goal.dry = 1 / Math.sqrt(1 + ratio);
    if (!amount) { this.goal.wet = 0; return; }
    const { rate, lens } = this, long = 0.4 * 8 ** amount; // seconds until it has died away; the highs go three times as fast
    lens.forEach((n, i) => {
      const g = 10 ** (-3 * n / (rate * long)), hi = 10 ** (-3 * n / (rate * long * 0.3)) / g;
      this.keep[i] = g / Math.sqrt(8); this.damp[i] = (1 - hi) / (1 + hi);
    });
    // Its loudness, worked out over the spectrum, so that every size of room sits equally far behind the music.
    let tail = 0, into = 0;
    for (let k = 0; k <= 30; k++) {
      const w = PI2 * Math.min(20 * 1000 ** (k / 30), rate * 0.45) / rate, c = Math.cos(w);
      const one = d => (1 - d) ** 2 / (1 - 2 * d * c + d * d), p = this.high.power(w) * one(1 - this.lowK);
      let back = 0;
      for (let i = 0; i < 8; i++) back += this.keep[i] ** 2 * 8 * one(this.damp[i]) / 8;
      tail += p / 8 / (1 - back); into += p;
    }
    tail /= 31; into /= 31;
    this.goal.first = Math.sqrt(tail * early / (1 - early) / into);
    this.goal.wet = Math.sqrt(ratio / (tail / (1 - early))) * this.goal.dry * Math.SQRT2;
    const gap = long * 0.02 * rate;
    this.old = this.taps ?? null;
    this.taps = [...this.tapAt.map(t => clamp(Math.round(t * gap), 1, this.pre.length - 1)), clamp(Math.round(gap) - lens[0], 1, this.pre.length - 1)];
    this.turnover = this.old ? 0 : 1;
  }

  run(io, len) {
    const { goal, now, glide, pre, taps, lines, state, out, keep, damp, lens } = this;
    if (!goal.wet && now.wet < 1e-6) { if (!this.silent) { this.clear(); Object.assign(now, goal); } return; }
    this.silent = false;
    const [L, R] = io, mask = this.size - 1, pm = pre.length - 1, sway = this.rate * 0.0003;
    for (let s = 0; s < len; s++) {
      const l = L[s], r = R[s], x = (l + r) / 2;
      now.dry += (goal.dry - now.dry) * glide; now.wet += (goal.wet - now.wet) * glide; now.first += (goal.first - now.first) * glide;
      this.lp += (this.high.run(x) - this.lp) * this.lowK;
      const i = this.i;
      pre[i & pm] = this.lp;

      this.power += x * x;
      if (++this.tick === STEP) {
        const p = this.power / STEP;
        this.tick = this.power = 0;
        this.quick += (p - this.quick) * this.fast;
        this.usual += (p - this.usual) * Math.max(this.slow, 1 / ++this.count);
        const over = clamp((10 * Math.log10((this.quick + 1e-10) / (this.usual + 1e-10)) + 4) / 8, 0, 1);
        this.duckTo = 10 ** (-6 * this.amount * over / 20);
        const t = this.phase += PI2 * STEP / this.rate; // the odd lines sway a little, which hides ringing
        this.sway1 = Math.sin(t * 0.618) * sway; this.sway3 = Math.cos(t * 0.618) * sway; this.sway5 = Math.sin(t * 0.874) * sway; this.sway7 = Math.cos(t * 0.874) * sway;
      }
      this.duck += (this.duckTo - this.duck) * (this.duckTo < this.duck ? this.down : this.up);

      let a = 0, b = 0, d = pre[(i - taps[12]) & pm];
      for (let k = 0; k < 6; k++) { a += this.tapGain[k] * pre[(i - taps[k]) & pm]; b += this.tapGain[k + 6] * pre[(i - taps[k + 6]) & pm]; }
      if (this.turnover < 1) { // a new size fades over to its own echoes
        const m = this.turnover, o = this.old;
        let c = 0, e = 0;
        for (let k = 0; k < 6; k++) { c += this.tapGain[k] * pre[(i - o[k]) & pm]; e += this.tapGain[k + 6] * pre[(i - o[k + 6]) & pm]; }
        a = c + (a - c) * m; b = e + (b - e) * m; d = pre[(i - o[12]) & pm] * (1 - m) + d * m;
        this.turnover = Math.min(1, m + 1 / (this.rate * 0.02));
      }
      a = this.smearL.run(a); b = this.smearR.run(b);
      for (const p of this.smear) d = p.run(d);
      d /= Math.sqrt(8);

      for (let k = 0; k < 8; k++) {
        const line = lines[k];
        if (k & 1) {
          const at = lens[k] + 2 + (k === 1 ? this.sway1 : k === 3 ? this.sway3 : k === 5 ? this.sway5 : this.sway7), w = Math.floor(at), f = at - w;
          out[k] = line[(i - w) & mask] * (1 - f) + line[(i - w - 1) & mask] * f;
        } else out[k] = line[(i - lens[k]) & mask];
        state[k] += (out[k] - state[k]) * (1 - damp[k]);
      }
      // Hadamard: every line feeds all the others equally.
      const h = this.fed;
      for (let k = 0; k < 8; k++) h[k] = state[k] * keep[k];
      for (let half = 1; half < 8; half *= 2) for (let k = 0; k < 8; k++) if (!(k & half)) { const p = h[k], q = h[k + half]; h[k] = p + q; h[k + half] = p - q; }
      for (let k = 0; k < 8; k++) lines[k][i & mask] = h[k] + (k === 1 || k === 4 || k > 5 ? -d : d);

      const tl = (out[0] - out[1] + out[2] - out[3] + out[4] - out[5] + out[6] - out[7]) / Math.sqrt(8);
      const tr = (out[0] + out[1] - out[2] - out[3] + out[4] + out[5] - out[6] - out[7]) / Math.sqrt(8);
      const wet = now.wet * this.duck;
      L[s] = (a * now.first + tl) * wet + l * now.dry;
      R[s] = (b * now.first + tr) * wet + r * now.dry;
      this.i = (i + 1) & 0x3fffffff;
    }
  }
}

const soft = v => { v = clamp(v, -3, 3); return v * (27 + v * v) / (27 + 9 * v * v); };
/** Lo-fi: an old tape that wavers, saturates and hisses, with crackle that follows the music's loudness. */
class Lofi {
  constructor(rate) {
    this.rate = rate; this.mix = new Mix(rate); this.level = new Level(rate, 6);
    this.wow = 0.0025 * rate / Math.PI; this.flutter = 4e-4 * rate / (PI2 * 6.5);
    this.size = 2 ** Math.ceil(Math.log2(2 * (this.wow + this.flutter) + 8));
    this.dull = lowpass(10000, rate); this.noiseTop = lowpass(5000, rate); this.noiseLow = lowpass(300, rate);
    this.base = soft(0.1);
    // Filters and the bias take a little level away; this puts it back.
    const probe = [pass(true, 30, rate), pass(false, 5000, rate)];
    let through = 0, whole = 0;
    for (let k = 0; k < 40; k++) { const f = 40 * 400 ** (k / 39), w = PI2 * f / rate, d = this.dull, weight = 1 / (1 + (f / 1000) ** 1.2); whole += weight; through += weight * probe[0].power(w) * probe[1].power(w) * d * d / (1 - 2 * (1 - d) * Math.cos(w) + (1 - d) ** 2); }
    this.make = Math.sqrt(whole / through / 0.89);
    this.clear();
  }
  clear() {
    this.buf = [new Float32Array(this.size), new Float32Array(this.size)];
    this.i = 0; this.tick = 0; this.turn = 0; this.sign = 1; this.shake = 0; this.at = this.wow + this.flutter + 2; this.move = 0;
    this.wander(); this.lp = [0, 0]; this.nA = [0, 0]; this.nB = [0, 0];
    this.chain = [0, 1].map(() => [pass(true, 30, this.rate), pass(false, 5000, this.rate)]);
    this.crack = 0; this.fade = 0; this.wait = this.rate * 0.1; this.sideL = this.sideR = 1; this.level.reset();
  }
  wander() { this.pace = (0.75 + 0.5 * Math.random()) * Math.PI * STEP / this.rate; this.depth = 0.6 + 0.4 * Math.random(); }
  run(io, len) {
    if (this.mix.idle) return;
    const [L, R] = io, { buf, size } = this, mask = size - 1, rate = this.rate;
    for (let s = 0; s < len; s++) {
      const l = L[s], r = R[s], m = this.mix.next();
      if (!this.tick) {
        this.tick = STEP;
        if ((this.turn += this.pace) >= Math.PI) { this.turn -= Math.PI; this.sign = -this.sign; this.wander(); }
        this.shake = (this.shake + PI2 * 6.5 * STEP / rate) % PI2;
        const to = Math.sin(this.shake) * this.flutter + Math.sin(this.turn) * this.wow * this.depth * this.sign + this.wow + this.flutter + 2;
        this.move = (to - this.at) / STEP;
        const rms = Math.sqrt(this.level.power);
        this.drive = clamp(0.25 / rms, 0.5, 16); this.hiss = rms * 10 ** -2; this.pop = rms * 10 ** -0.7;
      }
      this.tick--; this.at += this.move;
      this.level.add((l * l + r * r) / 2);
      buf[0][this.i] = l; buf[1][this.i] = r;
      const w = Math.floor(this.at), f = this.at - w, p = (this.i - w) & mask, q = (this.i - w - 1) & mask;
      const a = buf[0][p] * (1 - f) + buf[0][q] * f, b = buf[1][p] * (1 - f) + buf[1][q] * f;
      const mid = (a + b) / 2, side = (a - b) * 0.375;
      if (--this.wait <= 0) { // ten pops a second, most of them faint
        this.crack = this.pop * Math.random() ** 4;
        this.fade = Math.exp(-1 / ((1e-4 + 4e-4 * Math.random()) * rate));
        const where = Math.random() * 0.7;
        this.sideL = 1 - where; this.sideR = 0.3 + where;
        this.wait = Math.max(1, -Math.log(1 - Math.random()) * rate / 10);
      }
      const pop = (Math.random() * 2 - 1) * this.crack;
      this.crack *= this.fade;
      for (let c = 0; c < 2; c++) {
        this.lp[c] += ((c ? mid - side : mid + side) - this.lp[c]) * this.dull;
        const v = this.chain[c][1].run(this.chain[c][0].run((soft(this.drive * this.lp[c] + 0.1) - this.base) / this.drive));
        const n = pop * (c ? this.sideR : this.sideL) + (Math.random() * 2 - 1) * this.hiss;
        this.nA[c] += (n - this.nA[c]) * this.noiseTop; this.nB[c] += (this.nA[c] - this.nB[c]) * this.noiseLow;
        const y = v * this.make + this.nA[c] - this.nB[c], d = c ? r : l;
        io[c][s] = d + (y - d) * m;
      }
      this.i = (this.i + 1) & mask;
    }
    if (this.mix.idle) this.clear();
  }
}

/** Keliling: the song walks around the head in twelve seconds. Each ear hears it later, softer and duller when it is
 *  on the far side (a round head, 8.75 cm), and duller again when it passes behind. */
class Orbit {
  constructor(rate) {
    this.rate = rate; this.mix = new Mix(rate); this.size = 2 ** Math.ceil(Math.log2(rate * 6.6e-4 + 8));
    this.behind = lowpass(3000, rate); this.a1 = (7840 - 2 * rate) / (7840 + 2 * rate);
    this.clear();
  }
  clear() {
    this.buf = new Float32Array(this.size); this.i = 0; this.tick = 0; this.angle = 0; this.back = 0;
    this.ears = [-1, 1].map(side => ({ side, now: this.ear(side), step: [0, 0, 0, 0], x: 0, y: 0, lp: 0 }));
  }
  ear(side) {
    const h = Math.sin(this.angle), toward = clamp(h * side, -1, 1), k = 2 * this.rate, far = 10 ** (-9 * Math.abs(h) / 20);
    const bright = 1.05 + 0.95 * Math.cos(Math.acos(toward) / (150 / 180 * Math.PI) * Math.PI);
    return [1 + (toward < 0 ? (Math.asin(-toward) - toward) * 0.0875 / 343 * this.rate : 0), (toward < 0 ? far : 1) * Math.sqrt(2 / (1 + far * far)),
      (7840 + bright * k) / (7840 + k), (7840 - bright * k) / (7840 + k)];
  }
  run(io, len) {
    if (this.mix.idle) return;
    const [L, R] = io, mask = this.size - 1;
    for (let s = 0; s < len; s++) {
      if (!this.tick) {
        this.tick = STEP; this.angle = (this.angle + PI2 * STEP / (12 * this.rate)) % PI2;
        for (const e of this.ears) this.ear(e.side).forEach((v, k) => { e.step[k] = (v - e.now[k]) / STEP; });
        this.toBack = (Math.max(0, -Math.cos(this.angle)) - this.back) / STEP;
      }
      this.tick--; this.back += this.toBack;
      const l = L[s], r = R[s], m = this.mix.next(), side = (l - r) * 0.25;
      this.buf[this.i] = (l + r) / 2;
      for (const e of this.ears) {
        for (let k = 0; k < 4; k++) e.now[k] += e.step[k];
        const w = Math.floor(e.now[0]), f = e.now[0] - w, x = this.buf[(this.i - w) & mask] * (1 - f) + this.buf[(this.i - w - 1) & mask] * f;
        const y = e.now[2] * x + e.now[3] * e.x - this.a1 * e.y;
        e.x = x; e.y = y; e.lp += (y - e.lp) * this.behind;
        const o = (y + (e.lp - y) * this.back * 0.5) * e.now[1] - side * e.side, d = e.side < 0 ? l : r;
        (e.side < 0 ? L : R)[s] = d + (o - d) * m;
      }
      this.i = (this.i + 1) & mask;
    }
    if (this.mix.idle) this.clear();
  }
}

/** Lirih: lifts the quiet parts and eases the loud ones, so everything is heard at a low volume. */
class Hush {
  constructor(rate) { this.mix = new Mix(rate); this.level = new Level(rate, 8); this.follow = pole(0.05, rate); this.down = pole(0.025, rate); this.up = pole(0.4, rate); this.clear(); }
  clear() { this.power = this.level.power; this.gain = this.to = 1; this.tick = 0; }
  run([L, R], len) {
    if (this.mix.idle) return;
    for (let s = 0; s < len; s++) {
      const p = (L[s] * L[s] + R[s] * R[s]) / 2;
      this.level.add(p);
      this.power += (p - this.power) * this.follow;
      if (!this.tick--) {
        this.tick = STEP - 1;
        const over = 10 * Math.log10((this.power + 1e-12) / this.level.power);
        this.to = 10 ** (clamp(-over / 2, -6, 8) * (over < -24 ? Math.max(0, 1 - (-24 - over) / 12) : 1) / 20); // near silence is left alone
      }
      this.gain += (this.to - this.gain) * (this.to < this.gain ? this.down : this.up);
      const g = 1 + (this.gain - 1) * this.mix.next();
      L[s] *= g; R[s] *= g;
    }
    if (this.mix.idle) this.clear();
  }
}

/** Keeps a style as loud as the song itself, within 3 dB, judged the way the ear does (ITU-R BS.1770 weighting). */
class Match {
  constructor(rate) { this.rate = rate; this.on = false; this.glide = pole(0.5, rate); this.reset(); this.gain = this.to = 1; }
  reset() {
    const weigh = () => {
      const k = Math.tan(Math.PI * 1681.97 / this.rate), q = 0.7072, vh = 10 ** (3.99984 / 20), vb = vh ** 0.49967, a0 = 1 + k / q + k * k;
      const j = Math.tan(Math.PI * 38.135 / this.rate), p = 0.5003, c0 = 1 + j / p + j * j;
      return [new Biquad((vh + vb * k / q + k * k) / a0, 2 * (k * k - vh) / a0, (vh - vb * k / q + k * k) / a0, 2 * (k * k - 1) / a0, (1 - k / q + k * k) / a0), new Biquad(1 / c0, -2 / c0, 1 / c0, 2 * (j * j - 1) / c0, (1 - j / p + j * j) / c0)];
    };
    this.w = [weigh(), weigh(), weigh(), weigh()]; this.sum = [0, 0]; this.mean = [0, 0]; this.n = 0; this.blocks = -2;
  }
  hear(which, io, len) {
    if (!this.on) return;
    let sum = 0;
    for (let c = 0; c < 2; c++) { const [a, b] = this.w[which * 2 + c], x = io[c]; for (let s = 0; s < len; s++) { const v = b.run(a.run(x[s])); sum += v * v; } }
    this.sum[which] += sum;
  }
  run([L, R], len) {
    if (!this.on) this.to = 1;
    if (!this.on && this.gain === 1) return;
    for (let s = 0; s < len; s++) { this.gain += (this.to - this.gain) * this.glide; L[s] *= this.gain; R[s] *= this.gain; }
    if (!this.on) { if (Math.abs(this.gain - 1) < 1e-5) this.gain = 1; return; }
    if ((this.n += len) < this.rate * 0.4) return;
    const p = this.sum.map(v => v / this.n / 2);
    this.n = 0; this.sum = [0, 0];
    if (++this.blocks < 1 || p[0] < 1e-7) return; // the first moments still hold the sound from before
    const k = Math.max(1 / this.blocks, 0.03);
    this.mean = this.mean.map((v, i) => v + (p[i] - v) * k);
    if (this.mean[1] > 0) this.to = clamp(Math.sqrt(this.mean[0] / this.mean[1]), 10 ** -0.15, 10 ** 0.15);
  }
}

/** Looks 5 ms ahead and turns down in time, so nothing goes over -1 dB. Untouched sound passes as it is. */
class Limiter {
  constructor(rate) {
    this.len = Math.round(rate * 0.005); this.buf = [new Float32Array(this.len), new Float32Array(this.len)]; this.i = 0; this.now = 0;
    this.at = new Float64Array(this.len + 2); this.high = new Float32Array(this.len + 2); this.head = this.count = 0;
    this.gain = 1; this.down = 1 - Math.exp(-6 / this.len); this.up = pole(0.12, rate); this.on = false;
  }
  run([L, R], len) {
    const top = 10 ** -0.05, knee = 10 ** -0.1, cap = this.at.length;
    for (let s = 0; s < len; s++) {
      const l = Number.isFinite(L[s]) ? L[s] : 0, r = Number.isFinite(R[s]) ? R[s] : 0, p = Math.max(Math.abs(l), Math.abs(r));
      let a = this.buf[0][this.i], b = this.buf[1][this.i];
      this.buf[0][this.i] = l; this.buf[1][this.i] = r;
      // the highest peak on its way out
      while (this.count && this.high[(this.head + this.count - 1) % cap] <= p) this.count--;
      this.high[(this.head + this.count) % cap] = p; this.at[(this.head + this.count++) % cap] = this.now;
      while (this.at[this.head] < this.now - this.len) { this.head = (this.head + 1) % cap; this.count--; }
      const peak = this.high[this.head], to = !this.on || peak <= knee ? 1 : (Math.tanh((peak - knee) / (top - knee)) * (top - knee) + knee) / peak;
      this.gain += (to - this.gain) * (to < this.gain ? this.down : this.up);
      if (to === 1 && this.gain > 0.99999) this.gain = 1;
      if (this.on || this.gain < 1) { a = clamp(a * this.gain, -top, top); b = clamp(b * this.gain, -top, top); }
      L[s] = a; R[s] = b;
      this.i = (this.i + 1) % this.len; this.now++;
    }
  }
}

export class Effects {
  constructor(rate) {
    this.room = new Room(rate); this.lofi = new Lofi(rate); this.orbit = new Orbit(rate); this.hush = new Hush(rate); this.match = new Match(rate); this.limit = new Limiter(rate);
    this.level = this.levelTo = 1; this.glide = pole(0.02, rate);
  }
  /** `level` is applied before the limiter; `match` keeps the loudness of the song itself. */
  set({ room = 0, early = -1, lofi, orbit, hush, level = 1, match, limit }) {
    this.room.set(room, early);
    this.lofi.mix.to = +!!lofi; this.orbit.mix.to = +!!orbit; this.hush.mix.to = +!!hush;
    this.levelTo = level; this.limit.on = !!limit;
    this.match.on = !!match; this.match.reset(); // keeps its gain until it has heard the new sound
  }
  /** Works on `io` ([left, right]) in place; `song` is the same moment before the equalizer. */
  process(io, song) {
    const len = io[0].length, [L, R] = io;
    this.match.hear(0, song, len);
    this.room.run(io, len); this.lofi.run(io, len); this.orbit.run(io, len); this.hush.run(io, len);
    if (this.level !== this.levelTo || this.level !== 1) for (let s = 0; s < len; s++) { this.level += (this.levelTo - this.level) * this.glide; L[s] *= this.level; R[s] *= this.level; }
    if (Math.abs(this.level - this.levelTo) < 1e-5) this.level = this.levelTo;
    this.match.hear(1, io, len);
    this.match.run(io, len);
    this.limit.run(io, len);
  }
}
