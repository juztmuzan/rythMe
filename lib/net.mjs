// fetch with an end: a server that takes the call and then stays silent would keep a page loading forever.
import { say } from './i18n.mjs';

const LIMIT = 30e3;

export async function fetch(input, init) {
  try {
    return await globalThis.fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(LIMIT) });
  } catch (e) {
    if (e?.name === 'TimeoutError') throw new Error(say('Server tidak menjawab. Coba lagi nanti.'), { cause: e });
    throw e;
  }
}
