// Phone remote: a small web page on the local network, opened by scanning a QR code.
// Off by default; every request must carry the random token from the QR code.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import QRCode from 'qrcode';
import { say, lang } from './i18n.mjs';

let server = null;
let token = '';
let onPhones = () => {};
const phones = new Set(); // open connections, one per phone that shows the page
let last = null, queue = null, sent = { rest: '', time: 0, at: 0 };
const BEAT = 5000; // a phone that hears nothing for two of these knows the PC is gone
let beat = null;

function lanAddress() {
  const candidates = [];
  for (const [name, addrs] of Object.entries(networkInterfaces())) {
    for (const a of addrs ?? []) {
      if (a.family === 'IPv4' && !a.internal && !/vethernet|virtual|vmware|vbox|wsl|hyper-v/i.test(name)) candidates.push(a.address);
    }
  }
  return candidates.find(a => /^192\.168\./.test(a)) ?? candidates.find(a => /^10\./.test(a)) ?? candidates[0] ?? null;
}

const tokenOk = given => {
  if (!token) return false;
  const a = Buffer.from(String(given ?? '')); const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
};

/**
 * Start the remote server.
 * @param {object} o
 * @param {string} o.dir  folder of remote.html, its icon and its font
 * @param {object} o.state  current player state; later ones come through `push`
 * @param {object} o.songs  the songs that come next; later ones come through `pushQueue`
 * @param {(cmd: string, arg: any) => Promise<any>|any} o.onCommand
 * @param {(name: string, small: boolean) => Promise<string|null>} o.coverFile  file of a cover on this PC
 * @param {(n: number) => void} o.onCount  how many phones show the page
 */
export async function start({ dir, state, songs = {}, onCommand, coverFile, onCount = () => {}, ip = lanAddress() }) {
  if (server) return info();
  if (!ip) throw new Error(say('Komputer ini tidak terhubung ke jaringan lokal (Wi-Fi/LAN).'));
  token = randomBytes(16).toString('hex');
  onPhones = onCount;
  last = state;
  queue = songs;
  server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    const send = (code, body, type = 'application/json', cache = 'no-store') => res.writeHead(code, { 'Content-Type': type, 'Cache-Control': cache, 'Referrer-Policy': 'no-referrer' }).end(body);
    if (!tokenOk(u.searchParams.get('k') ?? req.headers['x-key'])) { send(403, '{"error":"forbidden"}'); return; }
    try {
      if (u.pathname === '/') {
        const page = await readFile(path.join(dir, 'remote.html'), 'utf8');
        send(200, page.replace('lang="id"', `lang="${lang}"`).replaceAll('%KEY%', token).replace(/\{\{(.+?)\}\}/g, (_, text) => say(text)), 'text/html; charset=utf-8');
        return;
      }
      if (Object.hasOwn(FILES, u.pathname)) { const [file, type] = FILES[u.pathname]; send(200, await readFile(path.join(dir, file)), type, 'max-age=86400'); return; }
      if (u.pathname.startsWith('/covers/')) {
        const file = await coverFile(u.pathname.slice(8), u.searchParams.has('small'));
        if (!file) { send(404, ''); return; }
        send(200, await readFile(file), file.endsWith('.png') ? 'image/png' : 'image/jpeg', 'max-age=86400');
        return;
      }
      if (u.pathname === '/api/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
        res.write(message(last) + queueMessage());
        phones.add(res);
        onPhones(phones.size);
        res.on('close', () => { if (phones.delete(res)) onPhones(phones.size); });
        return;
      }
      if (u.pathname === '/api/cmd' && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) { body += chunk; if (body.length > 10_000) throw new Error('too large'); }
        const { cmd, arg } = JSON.parse(body || '{}');
        send(200, JSON.stringify((await onCommand(String(cmd), arg)) ?? { ok: true }));
        return;
      }
      send(404, '{}');
    } catch (e) {
      send(500, JSON.stringify({ error: e.message }));
    }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, ip, resolve); });
  beat = setInterval(() => { for (const res of phones) res.write(message(last)); }, BEAT);
  return info();
}

const FILES = { '/font': ['fonts/PlusJakartaSans.ttf', 'font/ttf'], '/icon': ['icon.png', 'image/png'] };
const queueMessage = () => `event: queue\n${message(queue)}`;
const message = state => `data: ${JSON.stringify(state ?? {})}\n\n`;

/** The player's state, several times a second. Phones count the time on by themselves, so they only hear what they can't know. */
export function push(state) {
  last = state;
  if (!phones.size) return;
  const { time = 0, ...others } = state, rest = JSON.stringify(others), now = Date.now();
  const expected = sent.time + (state.playing ? (now - sent.at) / 1000 * (state.rate || 1) : 0);
  if (rest === sent.rest && Math.abs(time - expected) < .5) return;
  sent = { rest, time, at: now };
  for (const res of phones) res.write(message(state));
}

/** The songs that come next; sent apart from the state, since the list is long and seldom changes. */
export function pushQueue(songs) {
  queue = songs;
  for (const res of phones) res.write(queueMessage());
}

/** Address and QR code while the remote is on, otherwise null. */
export async function info() {
  if (!server?.listening) return null;
  const { address, port } = server.address();
  const url = `http://${address}:${port}/?k=${token}`;
  return { url, phones: phones.size, qr: await QRCode.toDataURL(url, { margin: 1, width: 480 }) };
}

export function stop() {
  clearInterval(beat);
  if (phones.size) { phones.clear(); onPhones(0); }
  server?.close();
  server?.closeAllConnections(); // the phones' pages keep one open
  server = null;
  token = '';
}
