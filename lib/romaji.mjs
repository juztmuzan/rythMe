// Japanese lyrics in the Latin alphabet. The dictionary for it takes well over 100 MB, so it lives on a thread
// that ends once nobody has asked for a while, and gives all of that back.
import { Worker } from 'node:worker_threads';

const IDLE = 5000; // songs skipped in quick succession share one dictionary

let worker = null, rest = 0, count = 0;
const waiting = new Map(); // question id -> { resolve, reject }

function start() {
  const w = new Worker(new URL('./romaji-worker.mjs', import.meta.url));
  w.on('message', ({ id, romaji, error }) => {
    const asked = waiting.get(id);
    waiting.delete(id);
    if (error) asked?.reject(new Error(error)); else asked?.resolve(romaji);
    if (!waiting.size) { w.unref(); rest = setTimeout(stop, IDLE); rest.unref(); }
  });
  // It broke down: nobody waits forever, and the next question starts a new one.
  const failed = e => {
    if (w !== worker) return;
    worker = null;
    for (const { reject } of waiting.values()) reject(e);
    waiting.clear();
  };
  w.on('error', failed);
  w.on('exit', () => failed(new Error('romaji thread ended')));
  return w;
}
function stop() { const w = worker; worker = null; w?.terminate(); }

/** Romaji for each line, words apart. */
export function romajiJa(lines) {
  clearTimeout(rest);
  worker ??= start();
  worker.ref();
  const id = ++count;
  return new Promise((resolve, reject) => { waiting.set(id, { resolve, reject }); worker.postMessage({ id, lines }); });
}
/** Whether the dictionary is in memory right now. */
export const romajiLoaded = () => !!worker;
