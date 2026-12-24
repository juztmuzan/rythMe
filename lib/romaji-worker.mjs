// Reads Japanese for romaji.mjs, on a thread of its own: Kuromoji (IPADIC) + Hepburn, particles は→wa へ→e を→o, spaced output.
import { parentPort } from 'node:worker_threads';
import Kuroshiro from 'kuroshiro';
import KuromojiAnalyzer from 'kuroshiro-analyzer-kuromoji';

const kuro = new Kuroshiro.default();
const ready = kuro.init(new KuromojiAnalyzer());
ready.catch(() => {}); // every question answers with it

parentPort.on('message', async ({ id, lines }) => {
  try {
    await ready;
    const romaji = await Promise.all(lines.map(l => (l ? kuro.convert(l, { to: 'romaji', mode: 'spaced', romajiSystem: 'hepburn' }) : '')));
    parentPort.postMessage({ id, romaji });
  } catch (e) {
    parentPort.postMessage({ id, error: String(e?.message ?? e) });
  }
});
