// The stretches of time that the Statistics page counts over.

const day = (d, add = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + add);
const START = {
  hari: (now, back) => day(now, -back),
  pekan: (now, back) => day(now, -((now.getDay() + 6) % 7) - 7 * back),
  bulan: (now, back) => new Date(now.getFullYear(), now.getMonth() - back, 1),
  tahun: (now, back) => new Date(now.getFullYear() - back, 0, 1),
};

/**
 * One day, week, month or year, `back` steps ago, and the part of the one before it to compare with:
 * all of it, or while the stretch still runs only as much as has passed, so that a Tuesday isn't held against a whole week.
 */
export function span(grain, back, now = new Date()) {
  const from = START[grain](now, back), to = START[grain](now, back - 1), before = START[grain](now, back + 1);
  return {
    from: +from, to: +to, days: Math.round((to - from) / 864e5), running: now < to,
    prevFrom: +before, prevTo: now < to ? Math.min(+from, +before + (now - from)) : +from,
  };
}

/** The start of the last `n` calendar days, today included. */
export const lastDays = (n, now = new Date()) => +day(now, 1 - n);
