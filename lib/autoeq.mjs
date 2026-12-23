// Headphone corrections measured by the AutoEq project (MIT licence), read from its public repository.
import { readFile, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { say } from './i18n.mjs';

const ROOT = 'https://raw.githubusercontent.com/jaakkopasanen/AutoEq/HEAD/results/';
const WEEK = 7 * 864e5;

async function read(rel, limit) {
  const r = await fetch(ROOT + rel.split('/').map(encodeURIComponent).join('/'), { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`AutoEq ${r.status}`);
  const text = await r.text();
  if (text.length > limit) throw new Error(say('Berkas AutoEq terlalu besar.'));
  return text;
}

/** The list of every measured model, as Markdown. Kept for a week; an old copy is better than none. */
export async function index(dir) {
  const file = path.join(dir, 'autoeq-index.md');
  const age = await stat(file).then(s => Date.now() - s.mtimeMs, () => Infinity);
  if (age < WEEK) return readFile(file, 'utf8');
  try {
    const text = await read('INDEX.md', 8e6);
    await writeFile(file, text);
    return text;
  } catch (e) {
    if (age < Infinity) return readFile(file, 'utf8');
    throw e;
  }
}
/** The parametric EQ of one model: `dir` is its folder in the list, e.g. "crinacle/711 in-ear/Moondrop Chu". */
export async function fetchEq(dir) {
  if (!dir || dir.split('/').some(p => !p || p === '..' || p === '.')) throw new Error(say('Model tidak dikenal.'));
  return read(`${dir}/${dir.split('/').at(-1)} ParametricEQ.txt`, 262144);
}
