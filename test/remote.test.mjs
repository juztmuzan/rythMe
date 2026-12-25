import { readFile } from 'node:fs/promises';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as Remote from '../lib/remote.mjs';

const dir = fileURLToPath(new URL('../renderer', import.meta.url)), icon = path.join(dir, 'icon.png');
const commands = [], counts = [];
const start = (state, songs) => Remote.start({
  dir, state, songs, ip: '127.0.0.1', coverFile: async (name, small) => (name !== 'a.png' ? null : small ? path.join(dir, 'remote.html') : icon), onCount: n => counts.push(n),
  onCommand: (cmd, arg) => { commands.push([cmd, arg]); return { ok: true }; },
});
after(() => Remote.stop());

/** Reads the states a phone is sent. */
async function phone(url) {
  const res = await fetch(url), reader = res.body.getReader();
  let text = '';
  const next = async () => { // [name of the event, what it holds]
    while (!text.includes('\n\n')) text += new TextDecoder().decode((await reader.read()).value);
    const [event, ...rest] = text.split('\n\n');
    text = rest.join('\n\n');
    return [/^event: (.+)$/m.exec(event)?.[1] ?? 'state', JSON.parse(/^data: (.+)$/m.exec(event)[1])];
  };
  return { next, closed: () => reader.read().then(r => r.done, () => true), leave: () => reader.cancel() };
}

test('only the link from the QR code opens anything', async () => {
  const { url } = await start({}), base = new URL(url).origin;
  for (const p of ['/', '/icon', '/api/events', '/covers/a.png']) for (const k of ['', '?k=', '?k=' + '0'.repeat(32)]) assert.equal((await fetch(base + p + k)).status, 403, p + k);
  const page = await (await fetch(url)).text();
  assert.doesNotMatch(page, /%KEY%|\{\{/);
  const key = new URL(url).search;
  assert.equal((await fetch(base + '/covers/a.png' + key)).headers.get('content-type'), 'image/png');
  const sizeOf = async more => (await (await fetch(base + '/covers/a.png' + key + more)).arrayBuffer()).byteLength;
  assert.notEqual(await sizeOf('&small'), await sizeOf('')); // lists get small covers
  assert.equal((await fetch(base + '/covers/..%2Ficon.png' + key)).status, 404);
  assert.equal((await fetch(base + '/js/main.js' + key)).status, 404);
  await fetch(base + '/api/cmd' + key, { method: 'POST', body: '{"cmd":"seek","arg":5}' });
  assert.deepEqual(commands, [['seek', 5]]);
});

test('a phone hears of changes, not of the time going by', async () => {
  const { url } = await Remote.info(), u = new URL(url);
  const song = { track: { id: 'a' }, playing: true, time: 10, rate: 1 };
  Remote.push(song);
  const p = await phone(u.origin + '/api/events' + u.search);
  assert.equal((await p.next())[1].time, 10); // at once
  assert.deepEqual(await p.next(), ['queue', {}]);
  assert.equal((await Remote.info()).phones, 1);
  Remote.push({ ...song, playing: false });
  assert.equal((await p.next())[1].playing, false);
  Remote.push({ ...song, playing: false }); // nothing new
  Remote.push({ ...song, playing: false, time: 90 }); // moved on the PC
  assert.equal((await p.next())[1].time, 90);
  const songs = { first: 1, total: 1, list: [{ id: 'b', title: 'B' }] };
  Remote.pushQueue(songs);
  assert.deepEqual(await p.next(), ['queue', songs]);
  const other = await phone(u.origin + '/api/events' + u.search); // one that comes later gets it too
  await other.next();
  assert.deepEqual(await other.next(), ['queue', songs]);
  await other.leave();
  Remote.stop();
  assert.equal(await p.closed(), true);
  assert.equal(await Remote.info(), null);
  assert.equal(counts.at(-1), 0);
});

test('an old link stops working', async () => {
  const old = new URL((await start({})).url);
  Remote.stop();
  const now = new URL((await start({})).url);
  assert.equal((await fetch(now.origin + '/' + old.search)).status, 403);
});

test('the phone page shows the same drawn name as the app', async () => {
  const drawn = async page => {
    const html = await readFile(new URL(`../renderer/${page}`, import.meta.url), 'utf8');
    return [...html.match(/<svg class="wordmark"[\s\S]*?<\/svg>/)[0].matchAll(/ d="([^"]+)"/g)].map(m => m[1]).join(' ');
  };
  assert.ok(await drawn('index.html'));
  assert.equal(await drawn('remote.html'), await drawn('index.html'));
});
