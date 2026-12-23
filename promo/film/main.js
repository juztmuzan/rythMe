// The page that renders: asked by render.cjs for stills or for a stretch of film.
const { ipcRenderer } = require('electron'), { spawn } = require('child_process'), fs = require('fs');
const job = JSON.parse(process.env.RYTHME_FILM), say = s => ipcRenderer.send('say', s);
(async () => {
  await Promise.all([500, 600, 700, 800].map(w => document.fonts.load(`${w} 40px Jakarta`)));
  const { Film } = require('./engine.js'), { scene } = require('./scenes.js');
  const f = new Film(document.querySelector('#c'), job.width, job.height), g = f.gl, info = g.getExtension('WEBGL_debug_renderer_info'); say(g.getParameter(info.UNMASKED_RENDERER_WEBGL));
  const pixels = new Uint8Array(job.width * job.height * 4), read = () => { g.bindFramebuffer(g.FRAMEBUFFER, null); g.readPixels(0, 0, job.width, job.height, g.RGBA, g.UNSIGNED_BYTE, pixels); return pixels; };
  if (job.stills) for (const t of job.stills) {
    await f.frame(scene, t, { samples: job.samples }); const c = new OffscreenCanvas(job.width, job.height); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(read()), job.width, job.height), 0, 0);
    fs.writeFileSync(`${job.out}/${t.toFixed(2).padStart(5, '0')}.jpg`, Buffer.from(await (await c.convertToBlob({ type: 'image/jpeg', quality: .9 })).arrayBuffer()));
  } else {
    const ff = spawn(job.ffmpeg, ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${job.width}x${job.height}`, '-r', job.fps, '-i', '-', ...job.encode, job.out], { stdio: ['pipe', 'inherit', 'inherit'] });
    const n = Math.round((job.to - job.from) * job.fps), began = Date.now();
    for (let i = 0; i < n; i++) {
      await f.frame(scene, job.from + (i + .5) / job.fps, { samples: job.samples, fps: job.fps });
      if (!ff.stdin.write(Buffer.from(read()))) await new Promise(r => ff.stdin.once('drain', r));
      if (i % 120 === 119) say(`${i + 1}/${n}  ${((i + 1) / (Date.now() - began) * 1000).toFixed(1)} frames a second`);
    }
    ff.stdin.end(); await new Promise(r => ff.on('close', r));
  }
  const e = g.getError(); say(e ? 'WebGL error ' + e : 'done'); ipcRenderer.send('end', 0);
})().catch(e => { say(e.stack); ipcRenderer.send('end', 1); });
