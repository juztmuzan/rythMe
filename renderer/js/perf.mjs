// Performance: which effects are on. A mode picks them, or the listener does (Custom). Pure logic; perf-page.js applies it.

/** The effects, in the order the page lists them. */
export const EFFECTS = ['frost', 'lens', 'lyricBlur', 'moving', 'motion', 'highRefresh', 'pictures', 'video'];
export const LEVELS = ['auto', 'saver', 'balanced', 'max', 'custom'];

const all = on => Object.fromEntries(EFFECTS.map(k => [k, on]));
const PRESETS = { saver: all(false), balanced: { ...all(true), lens: false, highRefresh: false }, max: all(true) };

/** What is on right now. Everything that draws asks this. */
export const fx = all(true);

/** The mode that suits a PC. specs: { ram (MB), cores (threads), hz, software (no graphics card helps) }; tested: what the smoothness test
 *  found, which knows better than the numbers. */
export function autoLevel({ ram, cores, software }, lowBattery = false, tested = null) {
  if (lowBattery || software || ram < 5500 || cores < 4) return 'saver';
  if (tested in PRESETS) return tested;
  return ram >= 11000 && cores >= 8 ? 'max' : 'balanced';
}

/** Takes out what can't work here: the lens needs frosted glass, that needs the glass style, and a 60 Hz screen has no more to give. */
function possible(e, { hz, glass }) {
  const frost = e.frost && glass;
  return { ...e, frost, lens: e.lens && frost, highRefresh: e.highRefresh && hz > 61 };
}

/** { level: the mode in use (auto already decided), effects } */
export function decide({ level, custom, specs, glass = true, lowBattery = false, tested = null }) {
  const used = level === 'auto' || !LEVELS.includes(level) ? autoLevel(specs, lowBattery, tested) : level;
  return { level: used, effects: possible(used === 'custom' ? { ...all(true), ...custom } : PRESETS[used], { hz: specs.hz, glass }) };
}

/** The result of the smoothness test, from the time each frame took (ms) with every effect on. */
export function judge(frames, hz) {
  const total = frames.reduce((a, b) => a + b, 0);
  if (!total) return { fps: 0, slow: 0, pick: 'saver' };
  const fps = frames.length * 1000 / total, slow = frames.filter(f => f > 1500 / hz).length / frames.length;
  return { fps: Math.round(fps), slow, pick: fps >= hz * .85 && slow <= .1 ? 'max' : fps >= 40 ? 'balanced' : 'saver' };
}
