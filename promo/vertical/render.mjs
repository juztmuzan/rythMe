/* Turn the page into pictures or into a silent video. Adapted from the renderer in Barty-Bart/motion-graphics (MIT).
     node promo/vertical/render.mjs stills <sheet.png> 0.5,1.2,3
     node promo/vertical/render.mjs film <out.mp4> [frames a second, 60] [samples per frame, 8] [workers, 6] [from] [to]
   Playwright and its browser live in dist/promo/tools; see promo/README.md. */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), tools = path.join(root, 'dist/promo/tools');
process.env.PLAYWRIGHT_BROWSERS_PATH ??= path.join(tools, 'browsers');
const { chromium } = createRequire(path.join(tools, 'package.json'))('playwright'), ffmpeg = path.join(root, 'build/ffmpeg/ffmpeg.exe');
const [, , mode, out, ...rest] = process.argv;
if (!['stills', 'film'].includes(mode) || !out) { console.log('usage: see the top of this file'); process.exit(1); }

const errors = [], browser = await chromium.launch();
async function open() {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } }); page.on('pageerror', e => errors.push(e.message));
  await page.goto(pathToFileURL(path.join(root, 'dist/promo/vertical.html')).href + '?render'); await page.waitForFunction(() => window.FILM_READY, null, { timeout: 30000 }); return page;
}
const shot = async (page, t, samples = 1, fps = 60) => { await page.evaluate(a => window.blend(...a), [t, samples, fps]); return page.screenshot({ type: 'jpeg', quality: 96 }); };
const encoder = args => { const p = spawn(ffmpeg, ['-v', 'error', '-y', ...args], { stdio: ['pipe', 'inherit', 'inherit'] }), end = new Promise((ok, no) => p.on('close', c => c ? no(new Error('ffmpeg ' + c)) : ok())); p.stdin.on('error', () => {});
  return { put: b => p.stdin.write(b) || new Promise(r => p.stdin.once('drain', r)), done: () => { p.stdin.end(); return end; } }; };

if (mode === 'stills') {
  const page = await open(), times = rest[0].split(',').map(Number), cols = Math.min(5, times.length);
  const ff = encoder(['-f', 'image2pipe', '-framerate', '1', '-c:v', 'mjpeg', '-i', '-', '-vf', `scale=${rest[1] ?? 432}:-1,tile=${cols}x${Math.ceil(times.length / cols)}:padding=6:color=gray`, '-frames:v', '1', out]);
  for (const t of times) await ff.put(await shot(page, t)); await ff.done();
} else {
  const [fps, samples, workers, from, to] = [60, 8, 6, 0, 19.8].map((d, i) => +(rest[i] ?? d)), first = Math.round(from * fps), n = Math.round((to - from) * fps), each = Math.ceil(n / workers), parts = [], began = Date.now(); let done = 0;
  await Promise.all(Array.from({ length: workers }, async (_, w) => {
    const a = w * each, b = Math.min(n, a + each); if (a >= b) return; const page = await open(); parts[w] = `${out}.part${w}.mp4`;
    const ff = encoder(['-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '15', '-preset', 'medium', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', parts[w]]);
    for (let f = a; f < b; f++) { await ff.put(await shot(page, (first + f) / fps, samples, fps)); if (++done % 60 === 0) console.log(`${done}/${n} ${Math.round((Date.now() - began) / 1000)}s`); }
    await ff.done(); await page.close();
  }));
  const list = out + '.txt'; writeFileSync(list, parts.filter(Boolean).map(p => `file '${path.resolve(p).replaceAll('\\', '/')}'`).join('\n'));
  const join = encoder(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', out]); await join.done(); parts.filter(Boolean).forEach(p => rmSync(p)); rmSync(list); console.log(`${out}: ${n} frames, ${Math.round((Date.now() - began) / 1000)}s`);
}
await browser.close(); if (errors.length) { console.error([...new Set(errors)].join('\n')); process.exit(1); }
