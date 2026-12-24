// One look through a whole file for inspect.mjs, on a thread of its own: ffmpeg decodes it, sound-check.mjs does the sums.
import { parentPort, workerData } from 'node:worker_threads';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createCheck, judge } from '../renderer/js/sound-check.mjs';

const { file, exe, facts } = workerData;
const { rate, channels, total } = facts;
const hash = facts.md5 ? createHash('md5') : null;
const check = createCheck({ rate, channels, bits: facts.float || !facts.lossless ? 0 : facts.bits, total, hash });
const child = spawn(exe, ['-nostdin', '-hide_banner', '-nostats', '-v', 'level+info', '-protocol_whitelist', 'file,pipe', '-i', file,
  '-map', '0:a:0', '-c:a', 'pcm_s32le', '-f', 's32le', 'pipe:1',
  '-map', '0:a:0', '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
parentPort.on('message', () => { child.kill(); process.exit(); }); // nobody is waiting any more: half a song says nothing

const frame = channels * 4;
let log = '', rest = Buffer.alloc(0), frames = 0, told = 0;
child.stderr.on('data', d => { if (log.length < 1e6) log += d; });
child.stdout.on('data', d => {
  const all = rest.length ? Buffer.concat([rest, d]) : d, whole = all.length - all.length % frame;
  rest = all.subarray(whole);
  const at = all.byteOffset, x = at % 4 ? new Int32Array(new Uint8Array(all.subarray(0, whole)).buffer) : new Int32Array(all.buffer, at, whole / 4);
  check.feed(x);
  frames += whole / frame;
  const done = total ? Math.min(.95, frames / total) : 0;
  if (done > told + .04) { told = done; parentPort.postMessage({ done }); }
});
child.on('error', e => { throw e; });
child.on('close', (code, signal) => {
  const num = re => { const m = [...log.matchAll(re)].at(-1); return m ? Number(m[1]) : null; }, lufs = num(/\bI:\s+(-?[\d.]+) LUFS/g);
  // ffmpeg sums up the loudness last. Without that it was ended early, which says nothing about the file.
  if (!frames || signal || lufs == null) throw new Error(`decoding ended early (${signal ?? code})`);
  const got = check.finish({ trace: facts.lossless });
  const f = {
    ...facts, ...got, total: total || got.frames,
    whole: !hash || ![8, 16, 24, 32].includes(facts.bits) ? 'unknown' : facts.md5 === hash.digest('hex') ? 'same' : 'differs',
    // The length in a header is exact for FLAC, else only near.
    short: total > 0 && got.frames < total - (facts.exact ? 0 : Math.max(rate, total * .02)),
    errors: log.split('\n').filter(l => /\[(error|fatal)\]/.test(l)).length,
    lufs, spread: num(/\bLRA:\s+(-?[\d.]+) LU/g), truePeak: num(/Peak:\s+(-?[\d.]+) dBFS/g),
  };
  parentPort.postMessage({ result: { ...f, ...judge(f) } });
  parentPort.close();
});
