// Reads Japanese for romaji.mjs, on a thread of its own: Kuromoji cuts it into words (IPADIC), japanese.mjs writes them.
import { parentPort } from 'node:worker_threads';
import { createRequire } from 'node:module';
import path from 'node:path';
import { readJapanese } from './japanese.mjs';

const require = createRequire(import.meta.url), kuromoji = require('kuromoji');
const dicPath = path.join(path.dirname(require.resolve('kuromoji/package.json')), 'dict');
const ready = new Promise((resolve, reject) => kuromoji.builder({ dicPath }).build((e, t) => (e ? reject(e) : resolve(t))));
ready.catch(() => {}); // every question answers with it

parentPort.on('message', async ({ id, lines }) => {
  try {
    const cutter = await ready;
    parentPort.postMessage({ id, romaji: lines.map(l => readJapanese(l, s => cutter.tokenize(s))) });
  } catch (e) {
    parentPort.postMessage({ id, error: String(e?.message ?? e) });
  }
});
