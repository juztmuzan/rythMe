// "Isi file" in the quality sheet: reads a whole song on this PC and tells what its sound is really like.
import { Worker } from 'node:worker_threads';
import { open, stat } from 'node:fs/promises';
import { ffmpegPath, header } from './decode.mjs';
import { say } from './i18n.mjs';

const KEEP = 8; // latest results, so opening the sheet again is instant
const LOSSLESS = /^(flac|alac|wavpack|ape|tta|tak|shorten|mlp|truehd|wmalossless|als|dsd_\w+|pcm_(?!alaw|mulaw)\w+)$/;

/** What a FLAC file says about itself in its first block: bits, length and the checksum of its sound. */
export async function flacInfo(file) {
  const f = await open(file);
  try {
    const read = async (at, n) => { const b = Buffer.alloc(n); return b.subarray(0, (await f.read(b, 0, n, at)).bytesRead); };
    let at = 0;
    const id3 = await read(0, 10);
    if (id3.toString('latin1', 0, 3) === 'ID3') at = 10 + ((id3[6] & 127) << 21 | (id3[7] & 127) << 14 | (id3[8] & 127) << 7 | id3[9] & 127);
    const b = await read(at, 42);
    if (b.length < 42 || b.toString('latin1', 0, 4) !== 'fLaC') return null;
    const md5 = b.toString('hex', 26, 42);
    return { bits: ((b[20] & 1) << 4 | b[21] >> 4) + 1, total: (b[21] & 15) * 2 ** 32 + b.readUInt32BE(22), md5: /^0+$/.test(md5) ? '' : md5 };
  } finally { await f.close(); }
}

const known = new Map(); // file, size and date -> result
let current = null; // { key, worker, promise }

/** Everything found in `file`. A new request ends the one before. */
export async function inspect(file, onProgress = () => {}) {
  const { size, mtimeMs } = await stat(file), key = `${file}|${size}|${mtimeMs}`;
  if (known.has(key)) return known.get(key);
  if (current?.key === key) return current.promise;
  stopInspect();
  if (!ffmpegPath()) throw new Error(say('ffmpeg tidak ditemukan'));
  const mine = current = { key, worker: null, promise: null };
  mine.promise = look(file, size, onProgress, mine).then(result => {
    known.set(key, result);
    if (known.size > KEEP) known.delete(known.keys().next().value);
    return result;
  }).finally(() => { if (current === mine) current = null; });
  return mine.promise;
}
export function stopInspect() {
  const w = current?.worker;
  if (current) current.stopped = true;
  current = null;
  w?.postMessage('stop');
}

async function look(file, size, onProgress, mine) {
  const h = await header(file), flac = h.codec === 'flac' ? await flacInfo(file) : null;
  if (!h.rate || !h.channels) throw new Error(say('isi suaranya tidak terbaca'));
  const facts = {
    codec: h.codec, rate: h.rate, channels: h.channels, bits: flac?.bits ?? h.bits, float: h.float, lossless: LOSSLESS.test(h.codec),
    total: flac?.total || Math.round(h.duration * h.rate), exact: !!flac?.total, md5: flac?.md5 ?? '', size,
  };
  if (mine.stopped) throw new Error('stopped');
  return new Promise((resolve, reject) => {
    const w = mine.worker = new Worker(new URL('./inspect-worker.mjs', import.meta.url), { workerData: { file, exe: ffmpegPath(), facts } });
    w.on('message', m => { if (mine.stopped) return; if (m.result) resolve(m.result); else onProgress(m.done); });
    w.on('error', e => { console.error('inspect', e.message); reject(new Error(say('isi suaranya tidak terbaca'))); });
    w.on('exit', () => reject(new Error('stopped')));
  });
}
