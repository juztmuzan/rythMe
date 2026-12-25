// One clock for every small thing that moves without end: the flame, the light around the player bar and the bars beside the song that plays.
// 20 pictures a second, all at the same moment. Every picture makes the whole window redraw, and an endless CSS animation, even one with
// steps(), wakes the page at every frame of the screen.
const FRAME = 1000 / 20, LATER = 300;
const movers = new Set();
let timer = 0;

function tick() {
  timer = 0;
  const now = performance.now();
  let next = 0;
  for (const move of movers) {
    const drew = move(now);
    if (drew) next = FRAME; else if (drew === false) next ||= LATER;
  }
  if (next) timer = setTimeout(tick, next);
}
/** Starts the clock again after a rest. */
export const wake = () => { if (!timer) tick(); };
/** move(now) draws one picture and says true; false: out of sight for now, ask again soon; nothing: at rest until wake(). */
export const onBeat = move => { movers.add(move); };
