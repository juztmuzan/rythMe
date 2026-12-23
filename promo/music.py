"""The promo's song, made from nothing but numpy and the spoken words of voice.ps1.

    python promo/music.py <folder with the word WAVs> <out.wav>

120 BPM, 45 s, B minor resolving to D. The words are sung by a vocoder: the spectral shape of the spoken word on a
carrier that plays the melody of score.json, so the voice lands on the same beats as the lyrics in the picture.
"""
import json, sys, wave
from pathlib import Path
import numpy as np

SR, BEAT = 44100, .5
SCORE = json.loads((Path(__file__).parent / 'score.json').read_text('utf8'))
N = int(SCORE['length'] * SR)
rng = np.random.default_rng(12)
VOICE, OUT = Path(sys.argv[1]), Path(sys.argv[2])
hz = lambda m: 440 * 2 ** ((np.asarray(m, float) - 69) / 12)
secs = lambda b: b * BEAT
time = lambda d: np.arange(int(d * SR)) / SR


class Bus:
    def __init__(self): self.a = np.zeros((N, 2))
    def add(self, sig, at, gain=1., pan=0.):
        """`at` in seconds; `pan` -1..1, a number or a curve; a stereo signal is only scaled."""
        i = int(round(at * SR)); s = sig[:max(0, N - i)]
        if i < 0: s, i = s[-i:], 0
        if s.ndim == 1:
            p = (np.clip(pan, -1, 1) + 1) * np.pi / 4
            p = p[:len(s)] if np.ndim(p) else p
            s = np.stack([s * np.cos(p), s * np.sin(p)], 1) * 1.2
        self.a[i:i + len(s)] += s * gain


def convolve(x, ir):
    n = 1 << int(np.ceil(np.log2(len(x) + len(ir))))
    return np.fft.irfft(np.fft.rfft(x, n, axis=0) * np.fft.rfft(ir, n, axis=0), n, axis=0)[:len(x)]


def band(x, lo=0, hi=0, order=2):
    """Zero-phase filter by frequency; for whole sounds, not for changes over time."""
    f = np.fft.rfftfreq(len(x), 1 / SR); g = np.ones_like(f)
    if lo: g *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1e-3)) ** (2 * order))
    if hi: g *= 1 / np.sqrt(1 + (f / hi) ** (2 * order))
    return np.fft.irfft(np.fft.rfft(x, axis=0) * (g[:, None] if x.ndim > 1 else g), len(x), axis=0)


def room(seconds, bright=6000, early=.012):
    t = time(seconds * 1.4); n = rng.standard_normal((len(t), 2))
    lowpassed = band(n, 180, bright * .35); n = band(n, 220, bright)
    k = np.exp(-t / seconds * 9)[:, None]
    ir = (n * k + lowpassed * (1 - k) * 1.6) * np.exp(-6.9 * t / seconds)[:, None]
    ir *= np.minimum(1, t / early)[:, None]
    return ir / np.sqrt((ir ** 2).sum(0))


# ---- Oscillators: one cycle per brightness, so the filter costs a table lookup ---------------------------------
SIZE = 2048
CUTS = np.geomspace(1, 512, 40)                       # cutoff as a multiple of the note
_h = np.arange(1, 513)
_ph = 2 * np.pi * np.outer(_h, np.arange(SIZE) / SIZE)
TABLE = np.array([(np.sin(_ph) * ((1 / _h) / (1 + (_h / c) ** 5))[:, None] * (_h < 900)[:, None]).sum(0) for c in CUTS])


def saw(freq, cutoff, n, phase=0.):
    f = np.broadcast_to(np.asarray(freq, float), n)
    p = (phase + np.cumsum(f) / SR) % 1 * SIZE
    c = np.interp(np.log(np.clip(np.minimum(np.broadcast_to(cutoff, n), 17000) / f, 1, 511)), np.log(CUTS), np.arange(len(CUTS)))
    i, j = p.astype(int) % SIZE, np.minimum(c.astype(int), len(CUTS) - 2); w, v = p - p.astype(int), c - j
    a = TABLE[j, i] * (1 - w) + TABLE[j, (i + 1) % SIZE] * w
    b = TABLE[j + 1, i] * (1 - w) + TABLE[j + 1, (i + 1) % SIZE] * w
    return a * (1 - v) + b * v


def env(n, a, d, s, r):
    """Attack, decay to `s`, release over the last `r` seconds."""
    t = np.arange(n) / SR; e = np.minimum(1, t / a) * (s + (1 - s) * np.exp(-np.maximum(0, t - a) / d))
    return e * np.clip((n / SR - t) / r, 0, 1)


def wide(note, dur, cutoff, voices=7, spread=.13):
    n = int(dur * SR); out = np.zeros((n, 2)); f = hz(note)
    for i, d in enumerate(np.linspace(-1, 1, voices)):
        s = saw(f * 2 ** (d * spread / 12), cutoff, n, rng.random()); p = (d * .85 + 1) * np.pi / 4
        out += np.stack([s * np.cos(p), s * np.sin(p)], 1)
    return out / voices ** .5


# ---- Drums and noises ----------------------------------------------------------------------------------------
def kick(d=.42, deep=46):
    t = time(d); f = deep + 150 * np.exp(-t / .018) + 40 * np.exp(-t / .06)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / .16) + .25 * band(rng.standard_normal(len(t)), 1500, 9000) * np.exp(-t / .004)
    return np.tanh(1.9 * s) * np.clip((d - t) / .05, 0, 1)


def clap():
    t = time(.35); n = band(rng.standard_normal((len(t), 2)), 900, 8500)
    e = sum(np.where(t >= o, np.exp(-(t - o) / .006), 0) for o in (0, .011, .022)) * .55 + np.where(t >= .03, np.exp(-(t - .03) / .085), 0)
    return n * e[:, None] * .55


def hat(d=.05):
    t = time(d * 5); return band(rng.standard_normal(len(t)), 7500, 16000) * np.exp(-t / d) * .5


def bell(note, d=2.6, bright=1.):
    t = time(d); f = hz(note); i = 3.2 * bright * np.exp(-t / .35)
    s = np.sin(2 * np.pi * f * t + i * np.sin(2 * np.pi * f * 3.5 * t)) * np.exp(-t / .9) + .4 * np.sin(4 * np.pi * f * t) * np.exp(-t / .4)
    return s * np.minimum(1, t / .002)


def pluck(note, bright=1.):
    n = int(.42 * SR); t = np.arange(n) / SR
    return saw(hz(note), 500 + 5200 * bright * np.exp(-t / .06), n, .2) * np.exp(-t / .14) * np.minimum(1, t / .002)


def whoosh(d, peak=.7, lo=300, hi=9000):
    """Noise that rises, passes at `peak` of its length and falls away, moving from one side to the other."""
    n = int(d * SR); t = np.arange(n) / n; e = np.where(t < peak, (t / peak) ** 3, ((1 - t) / (1 - peak)) ** 2)
    x = rng.standard_normal(n); a, b, c = band(x, lo, lo * 3), band(x, lo * 3, hi * .4), band(x, hi * .4, hi)
    p = (np.linspace(-.7, .7, n) + 1) * np.pi / 4
    s = (a + b * e * 1.4 + c * e ** 2 * 1.6) * e
    return np.stack([s * np.cos(p), s * np.sin(p)], 1)


def riser(d):
    n = int(d * SR); t = np.arange(n) / n
    noise = band(rng.standard_normal((n, 2)), 1200, 12000) * (t ** 2.6)[:, None]
    tone = saw(hz(57 + 24 * t ** 2), 400 + 7000 * t ** 2, n) * t ** 2.2
    return noise * .5 + tone[:, None] * .22


def impact():
    t = time(3.2); s = np.sin(2 * np.pi * np.cumsum(30 + 60 * np.exp(-t / .12)) / SR) * np.exp(-t / .7)
    n = band(rng.standard_normal((len(t), 2)), 60, 2600) * np.exp(-t / .35)[:, None]
    return np.tanh(1.6 * s)[:, None] * .9 + n * .5


def click(f=1900):
    t = time(.05); return (np.sin(2 * np.pi * f * t) * np.exp(-t / .004) + band(rng.standard_normal(len(t)), 2500, 9000) * np.exp(-t / .0025)) * .7


# ---- The sung words ------------------------------------------------------------------------------------------
WIN, HOP = 1024, 220
_win = np.hanning(WIN + 1)[:-1]


def frames(x):
    x = np.pad(x, (WIN // 2, WIN)); i = np.arange(0, len(x) - WIN, HOP)
    return np.fft.rfft(x[i[:, None] + np.arange(WIN)] * _win, axis=1)


def spoken(text):
    with wave.open(str(VOICE / f"{text.strip(',').lower()}.wav")) as w:
        x = np.frombuffer(w.readframes(w.getnframes()), np.int16) / 32768
    loud = np.convolve(np.abs(x), np.ones(441) / 441, 'same'); on = np.where(loud > loud.max() * .035)[0]
    x = x[max(0, on[0] - 300):on[-1] + 600]
    return x / np.abs(x).max()


def sing(word):
    """One word: its envelope, with only the vowel stretched, on a carrier that glides between its notes."""
    x = spoken(word['text']); d = secs(word['beats']); n = int((d + .1) * SR); t = np.arange(n) / SR
    S = np.abs(frames(x)); L = np.log(S + 1e-5)
    cep = np.fft.irfft(L, axis=1); q = np.zeros(WIN); q[:52] = 1; q[-51:] = 1
    shape = np.exp(np.fft.rfft(cep * q, axis=1).real)
    hf = np.fft.rfftfreq(WIN, 1 / SR); e = S ** 2
    airy = np.clip((e[:, hf > 3800].sum(1) / (e.sum(1) + 1e-9) - .22) / .35, 0, 1)      # s, t, k: noise, not a note
    # Consonants keep their pace; the loudest stretch, the vowel, is held.
    m, src = int(np.ceil(n / HOP)) + 1, len(S); power = np.convolve(e.sum(1), np.ones(9) / 9, 'same')
    head, tail = min(.42, 26 / src) * src, min(.34, 22 / src) * src
    if m > src: at = np.interp(np.arange(m), [0, head, m - tail, m], [0, head, src - tail, src - 1])
    else: at = np.linspace(0, src - 1, m)
    i = np.minimum(at.astype(int), src - 2); w = (at - i)[:, None]
    shape = shape[i] * (1 - w) + shape[i + 1] * w; airy = airy[i]
    level = np.sqrt(np.interp(at, np.arange(src), power)); level /= level.max() + 1e-9
    shape /= np.sqrt((shape ** 2).mean(1, keepdims=True)) + 1e-9
    notes = word['notes']; steps = np.array(notes, float)[np.minimum((t / d * len(notes)).astype(int), len(notes) - 1)]
    k = np.exp(-np.arange(2200) / 500); steps = np.convolve(np.pad(steps, (2199, 0), 'edge'), k / k.sum(), 'valid')[:n]
    steps = steps - .9 * np.exp(-t / .035) + .16 * np.clip((t - .28) / .3, 0, 1) * np.sin(2 * np.pi * 5.4 * t)
    def buzz(shift, detune): return saw(hz(steps + shift + detune), 16000, n, rng.random())
    def through(carrier, air):
        C = frames(np.concatenate([carrier[:1], np.diff(carrier)]) * 9)[:m]; A = frames(rng.standard_normal(n) * .5)[:m]
        k = min(len(C), len(shape)); a = (airy[:k] * air)[:, None]
        Y = (C[:k] * (1 - airy[:k])[:, None] + A[:k] * a * 1.3) * shape[:k] * level[:k, None]
        y = np.zeros(k * HOP + WIN); g = np.zeros_like(y)
        for j, f in enumerate(np.fft.irfft(Y, WIN, axis=1) * _win): y[j * HOP:j * HOP + WIN] += f; g[j * HOP:j * HOP + WIN] += _win ** 2
        return (y / np.maximum(g, .2))[WIN // 2:][:n]
    lead = through(buzz(0, .0) + .7 * buzz(0, .07) + .7 * buzz(0, -.07), 1)
    left, right = through(buzz(0, .16) + .55 * buzz(-5, .05), .35), through(buzz(0, -.16) + .55 * buzz(-12, -.05), .35)
    s = np.stack([lead + .5 * left, lead + .5 * right], 1)
    fade = np.clip((n / SR - t) / .09, 0, 1) * np.minimum(1, t / .004)
    return s / np.sqrt((lead ** 2).mean() + 1e-12) * .1 * fade[:, None]


# ---- The arrangement -----------------------------------------------------------------------------------------
G, A, Bm, Fs, Em, D = [43, 59, 62, 66, 69], [45, 57, 61, 64, 71], [47, 59, 62, 66, 69], [42, 57, 61, 64, 68], [40, 59, 62, 64, 67], [38, 57, 61, 66, 69]
BARS = [Bm, G, A, G, A, Bm, Fs, G, G, A, Bm, Em, Em, A, G, A, Bm, G, A, D, D, D]
FULL = [3, 4, 5, 6, 7, 8, 9, 10, 14, 15, 16, 17, 18]         # bars with the whole band
drums, bass, music, vocal, fx = Bus(), Bus(), Bus(), Bus(), Bus()
duck = np.ones(N)                                             # everything breathes around the kick


def hit(beat, gain=1.):
    drums.add(kick(), secs(beat), .95 * gain); i = int(secs(beat) * SR); t = time(.42)[:max(0, N - i)]
    duck[i:i + len(t)] = np.minimum(duck[i:i + len(t)], 1 - .72 * gain * np.exp(-(t / .15) ** 2))


for bar, chord in enumerate(BARS):
    b0, root, top = bar * 4, chord[0], chord[1:]
    full = bar in FULL
    if bar < 19:
        n = int(2.02 * SR); t = np.arange(n) / SR
        lift = {0: 260, 1: 420, 2: 700, 11: 900, 12: 520, 13: 700}.get(bar, 2600 + 900 * (bar >= 14))
        cut = lift * (1 + (1.8 if bar in (2, 13) else .25) * t / 2)
        if bar == 11: cut = 500 + 5200 * np.sin(np.pi * np.clip(t, 0, 1)) ** 2       # "Bend it": the filter bends
        for note in top: music.add(wide(note, 2.02, cut) * env(n, .03 if full else .5, 1.5, .75, .06)[:, None], secs(b0), .042 if full else .034)
    if full:
        for b in range(4): hit(b0 + b)
        for b in (1, 3): drums.add(clap(), secs(b0 + b), .5)
        for e in range(16):
            if e % 4 == 2: drums.add(hat(.07), secs(b0 + e / 4), .3, .25)
            else: drums.add(hat(.022), secs(b0 + e / 4 + (.02 if e % 2 else 0)), .1 + .05 * (e % 3 == 0), -.3)
        for e, (gap, up) in enumerate([(0, 0), (.75, 0), (1.5, 12), (2, 0), (2.75, 0), (3.5, 7)]):
            m = int(.34 * SR); t = np.arange(m) / SR; f = hz(root - 12 + up)
            s = np.sin(2 * np.pi * f * t) * .8 + saw(f, 170 + 1300 * np.exp(-t / .07), m) * .42
            bass.add(np.tanh(1.5 * s) * env(m, .004, .3, .6, .04), secs(b0 + gap), .34)
    if full or bar in (11, 13):
        order = [0, 2, 1, 3, 2, 4, 3, 5]; pool = top + [top[0] + 12, top[1] + 12]
        for e in range(16):
            if bar == 11 and e >= 8: break
            music.add(pluck(pool[order[e % 8]] + 12, .35 + .5 * (full) + .25 * np.sin(e)), secs(b0 + e / 4), .062 * (1.25 if e % 4 == 0 else .8), .75 * np.sin(e * 1.9))

# Opening: a heartbeat, three rings that light up one after the other, the press.
for b, g in ((0, .5), (4, .85), (6, .5), (8, .6), (9, .6), (10, .7), (10.5, .7), (11, .8)): drums.add(kick(.5, 40), secs(b), g * .8)
fx.add(bell(78, 3), secs(0), .10, 0); fx.add(bell(66, 3, .5), secs(0), .10, 0)
fx.add(click(1500), secs(3.94), .5); fx.add(click(900), secs(4.08), .3); fx.add(impact(), secs(4), .34)
fx.add(bell(74, 3), secs(5), .13, -.6); fx.add(bell(81, 3), secs(6), .13, .6)
for q, note in enumerate([62, 66, 69, 74, 78, 81, 86, 90]): fx.add(bell(note, 1.4, .6), secs(8 + q / 2), .05 + .008 * q, np.sin(q * 2) * .7)
fx.add(riser(2), 4, .55)
for q in range(12): drums.add(clap(), secs(10 + q / 6 if q < 6 else 11 + (q - 6) / 8), .06 + .022 * q)
# "Bend it, slow it, make it mine".
hit(44); hit(45); hit(46); drums.add(clap(), secs(45), .45)
for b in (48, 51, 52, 54): hit(b)
for b in (50, 54): drums.add(clap(), secs(b), .6)
for b, r, l in ((44, 40, 1.8), (48, 40, 2.4), (51, 40, .9), (52, 33, 3.6)):
    m = int(secs(l) * SR); t = np.arange(m) / SR; bass.add(np.tanh(1.8 * np.sin(2 * np.pi * np.cumsum(hz(r - 0) * (1 + .5 * np.exp(-t / .03))) / SR)) * env(m, .005, 1.2, .5, .08), secs(b), .36)
for q in range(14): drums.add(clap(), secs(54 + (q / 4 if q < 4 else 1 + (q - 4) / 10)), .05 + .025 * q)
fx.add(riser(2.4), 25.6, .6)
# Drops, passes and landings; the picture cuts on these.
for b, g in ((12, .75), (32, .5), (56, .75), (68, .45), (76, .6)): fx.add(impact(), secs(b), g)
for b, d, g in ((12, 1.6, .5), (20, 1.4, .45), (28, .7, .4), (32, 1.4, .5), (44, 1.1, .4), (56, 1.6, .55), (68, 1.2, .5), (76, 2.2, .55)): fx.add(whoosh(d), secs(b) - d * .7, g)
for q, b in enumerate((28, 29, 30, 31)): fx.add(whoosh(.36, .5, 700, 12000), secs(b) - .18, .3); fx.add(click(1300 + 200 * q), secs(b), .22)
for q, b in enumerate((34, 36, 38, 40)): fx.add(bell([74, 78, 81, 86][q], 2.2), secs(b), .10, [-.5, .5, -.3, .3][q])
for q in range(14): fx.add(bell([81, 86, 90, 93, 86, 90, 98][q % 7], 1.2, .4), secs(12.5 + q / 4), .032, np.sin(q * 2.4) * .9)
# The hook over the open bars, and the last chord: home at last.
hook = [(0, 78), (.75, 76), (1.5, 74), (2.5, 71), (3, 74), (4, 76), (4.75, 74), (5.5, 73), (6.5, 69), (7, 73)]
for start in (12, 68):
    for b, m in hook:
        n = int(.55 * SR); t = np.arange(n) / SR
        music.add(wide(m, .55, 1200 + 5200 * np.exp(-t / .16), 5, .1) * env(n, .004, .22, .35, .12)[:, None], secs(start + b), .15)
        if start == 68: music.add(wide(m + 12, .55, 5000, 3, .1) * env(n, .004, .15, .2, .12)[:, None], secs(start + b), .05)
n = int(7 * SR); t = np.arange(n) / SR
for note in D[1:] + [50, 74, 76]: music.add(wide(note, 7, 380 + 3400 * np.exp(-t / 1.1)) * (env(n, .02, 2.2, .3, 3.5))[:, None], secs(76), .05)
bass.add(np.sin(2 * np.pi * hz(26 + 12) * t) * env(n, .01, 1.6, .2, 3), secs(76), .42); drums.add(kick(.6, 38), secs(76), 1)
for q, note in enumerate([86, 81, 78]): fx.add(bell(note, 4), secs(77 + q), .10, (-.6, 0, .6)[q])
for q, note in enumerate([74, 78, 81, 85, 90]): fx.add(bell(note, 3, .5), secs(80 + q / 4), .05, q / 2.5 - 1)

sung = {}
for w in SCORE['words']:
    s = sung[w['beat']] = sing(w); vocal.add(s, secs(w['beat']) - .035, {1: 1.05, 4: 1.1}.get(w['line'], 1.15))
chop = sing({'text': 'time', 'beats': .55, 'notes': [71]})                    # four looks, four pitches
for q, m in enumerate((71, 74, 78, 81)): vocal.add(sing({'text': 'time', 'beats': .6, 'notes': [m]}), secs(28 + q) - .03, .85)
for w in SCORE['words'][-6:]: vocal.add(sing({**w, 'notes': [m + (3 if m == 71 else 4 if m == 69 else 5) for m in w['notes']]}), secs(w['beat']) - .03, .42)

# ---- Mix -----------------------------------------------------------------------------------------------------
for bus, gain in ((drums, .64), (bass, .92), (music, 2.5), (vocal, 1.5), (fx, .62)): bus.a *= gain
hall, plate = room(3.4, 5200), room(1.6, 8000)
# "make it mine": the arpeggio and voice circle the listener, as the 8D style does.
def circle(x, a, b):
    i, j = int(secs(a) * SR), int(secs(b) * SR); t = np.arange(j - i) / SR; k = np.minimum(1, np.minimum(t, t[-1] - t) / .3)
    p = .85 * np.sin(2 * np.pi * t / 2.) * k; m = x[i:j].mean(1); side = np.stack([np.sqrt((1 - p) / 2), np.sqrt((1 + p) / 2)], 1) * 1.414
    x[i:j] = x[i:j] * (1 - k)[:, None] + (m[:, None] * side + .15 * x[i:j]) * k[:, None]
circle(music.a, 49, 56); circle(vocal.a, 49, 54)
sing_level = np.convolve(np.abs(vocal.a).mean(1), np.ones(4410) / 4410, 'same'); tuck = 1 - .3 * np.clip(sing_level / .09, 0, 1)
dry = music.a * duck[:, None] * tuck[:, None]
echo = np.zeros_like(vocal.a)
for k, g in ((1, .30), (2, .16), (3, .08)): d = int(k * .375 * SR); echo[d:] += np.roll(vocal.a, k % 2, 1)[:-d] * g
voice = band(vocal.a, 130, 0) + band(vocal.a, 3500, 0) * .5
wet = convolve(voice * .20 + echo * .35 + fx.a * .5 + music.a * .20, hall) + convolve(voice * .16 + drums.a * .05 + music.a * .1, plate)
mix = band(drums.a, 28, 0) * .92 + band(bass.a, 30, 0) * duck[:, None] + band(dry, 130, 0) + voice * 1.05 + echo * .35 + fx.a + wet * (.35 + .65 * duck)[:, None]

# "slow it": the finished sound itself is slowed like a tape, then the grid picks up again.
i, j = int(secs(46.5) * SR), int(secs(48) * SR); u = np.linspace(0, 1, j - i); at = i + np.cumsum(1 - .72 * u ** 1.2)
src = np.stack([np.interp(at, np.arange(N), mix[:, c]) for c in (0, 1)], 1); mix[i:j] = src * np.clip((1 - u) / .06, 0, 1)[:, None]
for a, b in ((55.8, 56), (11.86, 12)):                                       # a breath before each drop
    i, j = int(secs(a) * SR), int(secs(b) * SR); mix[i:j] *= np.linspace(1, .0, j - i)[:, None] ** 2

mid = mix.mean(1, keepdims=True); mix = mid + (mix - mid) * 1.12
mix += band(mix, 5000, 0) * .22
peak = np.maximum.reduceat(np.abs(mix).max(1), np.arange(0, N, 441)); print('peak before limiting %.2f' % peak.max())
drive = .74 / np.percentile(np.abs(mix[int(6 * SR):int(38 * SR)]).max(1), 99)
mix = np.tanh(mix * drive) * .97
t = np.arange(N) / SR; mix *= np.interp(t, [0, 4, 5.8, 6], [.62, .7, .9, 1])[:, None]
mix *= (np.clip((SCORE['length'] - t) / 1.6, 0, 1) ** 1.5 * np.minimum(1, t / .01))[:, None]
OUT.parent.mkdir(parents=True, exist_ok=True)
with wave.open(str(OUT), 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((np.clip(mix + (rng.random((N, 2)) - rng.random((N, 2))) / 32768, -1, 1) * 32767).astype('<i2').tobytes())
def share(a): return np.sqrt((a[int(6 * SR):int(38 * SR)] ** 2).mean())
print({k: round(float(20 * np.log10(share(v))), 1) for k, v in dict(drums=drums.a, bass=bass.a, music=dry, voice=voice, fx=fx.a, wet=wet).items()})
