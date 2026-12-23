// Renders the film without showing it.
//   npx electron promo/render.cjs stills <folder> 0.5,2,6.4 [width] [samples]
//   npx electron promo/render.cjs film <file> <from> <to> [width] [samples] [fps]
const { app, BrowserWindow, ipcMain } = require('electron'), path = require('path'), fs = require('fs');
const [kind, out, a, b, ...rest] = process.argv.slice(2), [w, s, fps] = kind === 'stills' ? [b, rest[0]] : rest, width = +(w ?? 1920);
const job = { width, height: width * 9 / 16, samples: +(s ?? 24), fps: +(fps ?? 60), out: path.resolve(out), ffmpeg: path.join(__dirname, '../build/ffmpeg/ffmpeg.exe'), encode: ['-c:v', 'libx264', '-preset', 'medium', '-crf', '12', '-pix_fmt', 'yuv420p', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'] };
if (kind === 'stills') { job.stills = a.split(',').map(Number); fs.mkdirSync(job.out, { recursive: true }); } else Object.assign(job, { from: +a, to: +b });
process.env.RYTHME_FILM = JSON.stringify(job);
app.commandLine.appendSwitch('force_high_performance_gpu'); app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.setPath('userData', path.join(app.getPath('temp'), 'rythme-film-' + process.pid));
ipcMain.on('say', (_, m) => console.log(m)); ipcMain.on('end', (_, code) => app.exit(code));
app.whenReady().then(() => { const win = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false, backgroundThrottling: false } });
  win.webContents.on('render-process-gone', (_, d) => { console.log('gone', d.reason); app.exit(1); }); win.loadFile(path.join(__dirname, 'film/index.html')); });
