// Phone remote: a small web page on the local network, opened by scanning a QR code.
// Off by default; every request must carry the random token from the QR code.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import QRCode from 'qrcode';
import { say, lang } from './i18n.mjs';

let server = null;
let token = '';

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
  const a = Buffer.from(String(given ?? '')); const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
};

/**
 * Start the remote server.
 * @param {object} o
 * @param {string} o.pagePath  path of remote.html
 * @param {() => object} o.getState  current player state
 * @param {(cmd: string, arg: any) => Promise<any>|any} o.onCommand
 */
export async function start({ pagePath, getState, onCommand }) {
  if (server) return info();
  const ip = lanAddress();
  if (!ip) throw new Error(say('Komputer ini tidak terhubung ke jaringan lokal (Wi-Fi/LAN).'));
  token = randomBytes(16).toString('hex');
  server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    const send = (code, body, type = 'application/json') => res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(body);
    if (!tokenOk(u.searchParams.get('k') ?? req.headers['x-key'])) { send(403, '{"error":"forbidden"}'); return; }
    try {
      if (u.pathname === '/') { send(200, (await readFile(pagePath, 'utf8')).replace('lang="id"', `lang="${lang}"`).replace(/\{\{(.+?)\}\}/g, (_, text) => say(text)), 'text/html; charset=utf-8'); return; }
      if (u.pathname === '/api/state') { send(200, JSON.stringify(getState())); return; }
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
  return info();
}

async function info() {
  const { address, port } = server.address();
  const url = `http://${address}:${port}/?k=${token}`;
  return { url, qr: await QRCode.toDataURL(url, { margin: 1, width: 320 }) };
}

export function stop() {
  server?.close();
  server = null;
  token = '';
}

export const running = () => !!server;
