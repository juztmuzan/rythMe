// Drives the real rythMe through Chrome's debugging port, on a profile of its own, with a clock that can run slowly:
// every frame of the app's own animation can then be photographed at leisure and played back at 60 a second.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const PORT = 9347;
const root = path.resolve(import.meta.dirname, '..');
export const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Runs before the page's own code: the time everything in the page sees, `__rate` times as fast as the real one. */
const CLOCK = `(() => {
  const now = performance.now.bind(performance), D = Date, raf = requestAnimationFrame.bind(window), st = setTimeout.bind(window), si = setInterval.bind(window);
  let real = now(), virtual = real, rate = 1; const shift = new D(2026, 11, 24, 19, 41, 8).getTime() - D.now();
  const t = () => virtual + (now() - real) * rate, base = D.now() - now() + shift;
  window.__setRate = r => { virtual = t(); real = now(); rate = r; };
  performance.now = t; Date = class extends D { constructor(...a) { a.length ? super(...a) : super(base + t()); } static now() { return base + t(); } };
  window.requestAnimationFrame = f => raf(() => f(t()));
  window.setTimeout = (f, ms = 0, ...a) => st(f, ms / rate, ...a);
  window.setInterval = (f, ms = 0, ...a) => si(f, Math.max(8, ms / rate), ...a);
})()`;

export async function open(profile) {
  const app = spawn(path.join(root, 'node_modules/electron/dist/electron.exe'),
    [root, `--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`, '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], { stdio: 'ignore' });
  let page;
  for (let i = 0; i < 60 && !page; i++) {
    await sleep(300);
    page = await fetch(`http://127.0.0.1:${PORT}/json`).then(r => r.json()).then(l => l.find(p => p.type === 'page' && p.url.includes('index.html'))).catch(() => null);
  }
  if (!page) { app.kill(); throw new Error('the app did not open'); }
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
  let id = 0; const wait = new Map();
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { wait.get(d.id)?.(d); wait.delete(d.id); } };
  const send = (method, params = {}) => new Promise((ok, no) => {
    const i = ++id; wait.set(i, d => (d.error ? no(new Error(`${method}: ${d.error.message}`)) : ok(d.result))); ws.send(JSON.stringify({ id: i, method, params }));
  });
  const ev = async code => {
    const r = await send('Runtime.evaluate', { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  await send('Page.enable'); await send('Animation.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK });
  const size = (width, height, scale) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
  await size(1600, 900, 2); await send('Page.reload'); await sleep(3500);
  const rate = async r => { await ev(`__setRate(${r})`); await send('Animation.setPlaybackRate', { playbackRate: r }); };
  /** A picture; `alpha` leaves the page's background out, `clip` is a CSS selector or a box. */
  const shot = async (file, { alpha = false, clip, quality = 0, scale = 1 } = {}) => {
    if (typeof clip === 'string') clip = await ev(`const r=document.querySelector(${JSON.stringify(clip)}).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}`);
    if (alpha) await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    const r = await send('Page.captureScreenshot', { format: quality ? 'jpeg' : 'png', ...(quality && { quality }), ...(clip && { clip: { ...clip, scale } }) });
    if (alpha) await send('Emulation.setDefaultBackgroundColorOverride');
    if (file) { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, Buffer.from(r.data, 'base64')); }
    return clip;
  };
  const close = async () => { ws.close(); app.kill(); await sleep(400); };
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });               // so that nothing looks pointed at
  return { send, ev, size, rate, shot, close, sleep, pid: app.pid };
}
