import {
  app, BrowserWindow, ipcMain, shell, session, Tray, Menu,
  dialog, safeStorage, screen, nativeImage, net,
} from 'electron';
import { cpus, totalmem } from 'node:os';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as YT from './lib/youtube.mjs';
import * as Lyrics from './lib/lyrics.mjs';
import { romanize } from './lib/latin.mjs';
import * as Import from './lib/importers.mjs';
import * as Local from './lib/local.mjs';
import * as Remote from './lib/remote.mjs';
import { look, QUALITY } from './lib/yt-frame.mjs';
import { createDownloads } from './lib/downloads.mjs';
import * as Ytdlp from './lib/ytdlp.mjs';
import { findTags, tagFile } from './lib/song-tags.mjs';
import * as SongFile from './lib/song-file.mjs';
import { createStore } from './lib/store.mjs';
import { createImageCache } from './lib/image-cache.mjs';
import { fetch as fetchWithin } from './lib/net.mjs';
import { smallCover, tidyCovers, SMALL } from './lib/covers.mjs';
import { homeFor } from './lib/home.mjs';
import { createFacts } from './lib/facts.mjs';
import { inspect, stopInspect } from './lib/inspect.mjs';
import { createWatch } from './lib/watch.mjs';
import * as AutoEq from './lib/autoeq.mjs';
import { signInToYouTube } from './lib/browser-login.mjs';
import { createSpotify } from './lib/spotify.mjs';
import { createSpotifyAuth } from './lib/spotify-auth.mjs';
import { header } from './lib/decode.mjs';
import { say, lang, setLang, startLang } from './lib/i18n.mjs';

// Renderer assets are served fresh from disk every launch; the HTTP cache only ever makes the
// window show a stale build (it serves an old cached copy without re-fetching, even across
// relaunches), so disable it. Album art still caches in imageCache in the main process.
app.commandLine.appendSwitch('disable-http-cache');

const here = path.dirname(fileURLToPath(import.meta.url));
const rendererDir = path.join(here, 'renderer');
// Windows opens the shortcut icons itself, so the installed app keeps them outside its package (asarUnpack).
const iconsDir = path.join(here, 'assets', 'app-icons').replace('app.asar', 'app.asar.unpacked');
const coverDir = () => path.join(app.getPath('userData'), 'covers');

const APP_NAME = 'rythMe';
// The app used to be called Lumewave, and Senandung before that: its library follows the new name.
// A run from source leaves the folder where it is, for an older version that is still installed.
if (!app.commandLine.hasSwitch('user-data-dir')) {
  const home = homeFor(app.getPath('appData'), APP_NAME, ['Lumewave', 'Senandung'], app.isPackaged);
  if (home !== app.getPath('userData')) app.setPath('userData', home);
}
// Kept from the first release so Windows keeps treating it as the same app (media controls, taskbar).
// Runs from source get their own id: Windows makes an "Electron" shortcut for them, and with a shared id
// the installed app would take over its name and icon.
const APP_ID = app.isPackaged ? 'app.senandung.desktop' : 'app.rythme.source';
app.setAppUserModelId(APP_ID);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// The hidden engine window shares the main window's process instead of having one to itself.
app.commandLine.appendSwitch('process-per-site');
if (!app.requestSingleInstanceLock()) app.quit();

let store;
let mainWin = null;
let engineWin = null;
let tray = null;
let origin = '';
// Exact match: a prefix test would also accept localhost:<port><more digits>.
const isOurs = url => { try { return new URL(url).origin === origin; } catch { return false; } };
let lastState = {}; // latest now-playing state from the main window
let lastQueue = {}; // and the songs after it

// ---- Local web server -------------------------------------------------------
// The YouTube embedded player refuses to play in file:// pages, so the UI is served
// from http://localhost (the server listens on loopback only, random port). Local music and covers too.
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.wasm': 'application/wasm',
  '.tflite': 'application/octet-stream', '.json': 'application/json', '.woff2': 'font/woff2',
};

const makeSmall = async file => (await nativeImage.createThumbnailFromPath(file, { width: SMALL, height: SMALL })).toJPEG(88);

async function serveFile(res, root, rel, keep = 'no-store') {
  const file = path.normalize(path.join(root, rel));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    // Served fresh from disk every load; caching only risks the renderer showing a stale build.
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'Cache-Control': keep }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}

// Cover art is drawn into canvases (shared images, posters); loading it through
// our own origin keeps those canvases exportable. Only known image hosts.
const IMAGE_HOSTS = /(^|\.)(googleusercontent\.com|ytimg\.com|ggpht\.com|scdn\.co|spotifycdn\.com|mzstatic\.com)$/;
const imageCache = createImageCache(16e6); // some 40 large covers, or hundreds of small ones
async function proxyImage(raw, res) {
  let u;
  try { u = new URL(raw); } catch { res.writeHead(400).end(); return; }
  if (u.protocol !== 'https:' || !IMAGE_HOSTS.test(u.hostname)) { res.writeHead(403).end(); return; }
  try {
    let hit = imageCache.get(u.href);
    if (!hit) {
      const r = await fetchWithin(u.href);
      if (!r.ok) throw new Error(String(r.status));
      hit = { type: r.headers.get('content-type') ?? 'image/jpeg', body: Buffer.from(await r.arrayBuffer()) };
      if (!hit.type.startsWith('image/')) throw new Error('not an image');
      imageCache.set(u.href, hit);
    }
    res.writeHead(200, { 'Content-Type': hit.type, 'Cache-Control': 'max-age=86400' }).end(hit.body);
  } catch {
    res.writeHead(502).end();
  }
}

function startServer() {
  const server = createServer(async (req, res) => {
    // Only our own pages: a web page that points its own domain at this PC (DNS rebinding) gets nothing.
    const port = server.address().port;
    if (req.headers.host !== `localhost:${port}` && req.headers.host !== `127.0.0.1:${port}`) { res.writeHead(403).end(); return; }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
    let url, urlPath;
    try { url = new URL(req.url, 'http://x'); urlPath = decodeURIComponent(url.pathname); } catch { res.writeHead(400).end(); return; }
    if (urlPath.startsWith('/local/')) return Local.serve(urlPath.slice(7), req, res, url.searchParams.has('decode') ? path.join(app.getPath('userData'), 'decoded') : null);
    if (urlPath.startsWith('/covers/')) {
      const name = urlPath.slice(8);
      if (!url.searchParams.has('small')) return serveFile(res, coverDir(), name);
      return serveFile(res, coverDir(), path.relative(coverDir(), await smallCover(coverDir(), name, makeSmall)), 'max-age=86400');
    }
    if (urlPath.startsWith('/icons/')) return serveFile(res, iconsDir, urlPath.slice(7));
    if (urlPath === '/img') return proxyImage(url.searchParams.get('u'), res);
    return serveFile(res, rendererDir, urlPath === '/' ? 'index.html' : urlPath);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}

// ---- Windows ----------------------------------------------------------------
const webPreferences = extra => ({
  preload: path.join(here, 'preload.cjs'), contextIsolation: true, sandbox: true, ...extra,
});

function guard(win) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!isOurs(url)) e.preventDefault(); });
}

/** Windows remembers icons by their path: new drawings need a new folder name, or the taskbar keeps the old ones.
 *  An .ico holds a drawing for every size: Windows takes the right one for the taskbar, the tray and shortcuts. */
function iconPath(name) {
  const p = path.join(iconsDir, `${name}.ico`);
  return existsSync(p) ? p : path.join(iconsDir, 'default.ico');
}

function createMain() {
  const settings = store.get('settings') ?? {};
  mainWin = new BrowserWindow({
    width: 1320, height: 860, minWidth: 980, minHeight: 640,
    title: APP_NAME,
    icon: iconPath(settings.appIcon ?? 'default'),
    backgroundColor: '#00000000',
    backgroundMaterial: 'acrylic',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: settings.theme === 'light' ? '#1d1d1f' : '#f5f5f7', height: 44 },
    webPreferences: webPreferences({ backgroundThrottling: false }),
  });
  nameTaskbarButton(settings.appIcon ?? 'default');
  guard(mainWin);
  mainWin.loadURL(origin + '/index.html');
  mainWin.on('close', onClose);
  const seen = () => mainWin?.webContents.send('app:away', !mainWin.isVisible() || mainWin.isMinimized());
  for (const e of ['show', 'hide', 'minimize', 'restore']) mainWin.on(e, seen);
  mainWin.webContents.on('did-finish-load', seen);
  const full = () => mainWin?.webContents.send('app:full', mainWin.isFullScreen());
  for (const e of ['enter-full-screen', 'leave-full-screen']) mainWin.on(e, full);
  mainWin.webContents.on('did-finish-load', full);
  mainWin.webContents.once('did-finish-load', () => YT.warmUp());
  mainWin.webContents.on('render-process-gone', (e, { reason }) => revive(reason));
  mainWin.on('closed', () => { mainWin = null; app.quit(); });
}

/** A page that died leaves an empty window: load it again, with the queue as it was last saved. The engine lives in
 *  the same process. Give up when it keeps dying. */
let deaths = [];
function revive(reason) {
  if (quitting || reason === 'clean-exit') return;
  console.error('page gone:', reason);
  deaths = [...deaths.filter(t => Date.now() - t < 60000), Date.now()];
  if (deaths.length > 3) return;
  engineOk = false;
  mainWin?.webContents.setAudioMuted(false);
  mainWin?.webContents.reload();
  engineWin?.webContents.reload();
}

// ---- Closing ------------------------------------------------------------------
// The window stays behind the tray icon while music plays ("Saat aplikasi ditutup: Tetap putar") or
// while an alarm still has to ring. Otherwise the page saves what it hasn't written yet, then we quit.
let quitting = false, saved = false, sayGoodbye = null;
function onClose(e) {
  if (saved) return;
  e.preventDefault();
  const keep = store.get('settings')?.onClose !== 'stop';
  const waiting = [...(store.get('wakes') ?? []), ...(store.get('routines') ?? []).filter(r => r?.trigger === 'time')].some(x => x?.on);
  if (!quitting && ((keep && lastState.playing) || waiting)) {
    if (!keep) sendCommand('pause');
    mainWin.hide();
    if (!lastState.playing || !keep) tray?.displayBalloon({ title: APP_NAME, content: say('Tetap siaga di tray untuk musik pagi dan rutinitas. Keluar lewat ikon tray.') });
    return;
  }
  if (quitting && sayGoodbye) return; // already saving
  quitting = true;
  mainWin.hide();
  Promise.race([new Promise(done => { sayGoodbye = done; mainWin.webContents.send('app:closing'); }), new Promise(r => setTimeout(r, 2500))])
    .then(() => store.flush()).finally(() => { saved = true; app.quit(); });
}
app.on('before-quit', () => { quitting = true; });

function createEngine() {
  // Hidden window that plays everything you hear: it captures the (muted) main
  // window's audio and runs it through the equalizer and sound effects.
  engineWin = new BrowserWindow({ show: false, webPreferences: webPreferences({ backgroundThrottling: false }) });
  guard(engineWin);
  engineWin.loadURL(origin + '/engine.html');
  engineWin.on('closed', () => { engineWin = null; }); // on quitting it goes first, while the main window still saves
}

function trayMenu() {
  const cmd = c => () => mainWin?.webContents.send('command', c);
  return Menu.buildFromTemplate([
    { label: say('Putar / Jeda'), click: cmd('toggle') },
    { label: say('Berikutnya'), click: cmd('next') },
    { label: say('Sebelumnya'), click: cmd('prev') },
    { type: 'separator' },
    { label: say`Tampilkan ${APP_NAME}`, click: () => { mainWin?.show(); mainWin?.focus(); } },
    { label: say('Keluar##tray'), click: () => app.quit() },
  ]);
}
function createTray() {
  tray = new Tray(iconPath(store.get('settings')?.appIcon ?? 'default'));
  tray.setToolTip(APP_NAME);
  tray.setContextMenu(trayMenu());
  tray.on('click', () => { mainWin?.show(); mainWin?.focus(); });
  tray.on('balloon-click', () => { mainWin?.show(); mainWin?.focus(); });
}

/** Run from source, the program is electron.exe, and the taskbar would show its name and logo (also from the Start menu
 *  shortcut Electron makes for notifications). So the window gets an id, name, icon and start command of its own. */
function nameTaskbarButton(icon) {
  if (app.isPackaged) return;
  mainWin?.setAppDetails({
    appId: APP_ID, appIconPath: iconPath(icon),
    relaunchCommand: `"${process.execPath}" "${here}"`, relaunchDisplayName: APP_NAME,
  });
}

// Desktop / Start menu shortcuts pick up the chosen app icon too.
function applyAppIcon(name) {
  const ico = iconPath(name);
  mainWin?.setIcon(ico);
  nameTaskbarButton(name);
  tray?.setImage(ico);
  const links = [
    path.join(app.getPath('desktop'), `${APP_NAME}.lnk`),
    path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', `${APP_NAME}.lnk`),
  ];
  let updated = 0;
  for (const lnk of links) {
    if (existsSync(lnk)) {
      try { if (shell.writeShortcutLink(lnk, 'update', { icon: ico, iconIndex: 0 })) updated++; } catch { /* not ours */ }
    }
  }
  return updated;
}

// ---- IPC: catalog, lyrics, imports -----------------------------------------
const str = (v, max = 500) => String(v ?? '').slice(0, max);
const trackArg = t => ({ id: str(t?.id, 100), title: str(t?.title), artist: str(t?.artist), album: str(t?.album), duration: Number(t?.duration) || 0 });
// Only our own pages may call in (not a page that some frame navigated to, not the YouTube player frame).
const fromUs = e => isOurs(e.senderFrame?.url ?? '');
const handle = (name, fn) => ipcMain.handle(name, (e, ...args) => {
  if (!fromUs(e)) throw new Error(say('Permintaan ditolak.'));
  return fn(...args);
});
const listen = (name, fn) => ipcMain.on(name, (e, ...args) => { if (fromUs(e)) fn(...args); });

const youtubeFrames = () => mainWin?.webContents.mainFrame.framesInSubtree.filter(f => { try { return /(^|\.)youtube(-nocookie)?\.com$/.test(new URL(f.url).hostname); } catch { return false; } }) ?? [];
// The exact speed of YouTube's video, and whether its pitch stays (its own player rounds, and always keeps the pitch).
handle('yt:speed', async (rate, keep) => {
  rate = Math.min(4, Math.max(0.25, Number(rate) || 1));
  const done = await Promise.all(youtubeFrames().map(f => f.executeJavaScript(`(() => { const v = document.querySelector('video'); if (!v) return false; v.preservesPitch = ${!!keep}; if (v.playbackRate !== ${rate}) v.playbackRate = ${rate}; return true; })()`).catch(() => false)));
  return done.some(Boolean);
});
// Video mode: the qualities YouTube offers for a video, the one in use, and where its picture ends. Asks for `want` when given.
handle('yt:look', async (id, want, light) => {
  const args = [str(id, 100), QUALITY.test(want) ? want : null, !!light].map(v => JSON.stringify(v)).join();
  const seen = await Promise.all(youtubeFrames().map(f => f.executeJavaScript(`(${look})(${args})`).catch(() => null)));
  return seen.find(Boolean) ?? null;
});
handle('yt:search', (q, type) => YT.search(str(q, 200), ['song', 'video', 'album', 'artist', 'playlist', 'podcast'].includes(type) ? type : 'song'));
handle('yt:suggest', q => YT.suggestions(str(q, 100)));
handle('yt:radio', id => YT.radio(str(id, 100)));
handle('yt:alternatives', t => YT.alternatives(trackArg(t)));
handle('yt:album', id => YT.album(str(id, 100)));
handle('yt:playlist', id => YT.playlist(str(id, 100).replace(/^MPSP/, '')));
handle('yt:artist', id => YT.artist(str(id, 100)));
handle('yt:home', () => YT.home());
handle('yt:match', (title, artist, d) => YT.match(str(title), str(artist), Number(d) || 0));
handle('yt:quality', id => YT.quality(str(id, 100)));

// Loudness and silence at both ends of a song: measured for files, told by YouTube for its songs.
let facts;
handle('sound:facts', id => facts.get(str(id, 100)));
handle('sound:inspect', id => {
  const file = Local.fileOf(str(id, 100));
  if (!file) throw new Error(say('File tidak ditemukan.'));
  return inspect(file, done => mainWin?.webContents.send('sound:inspecting', id, done));
});
handle('sound:stopInspect', stopInspect);
// Headphone corrections from the AutoEq project.
handle('eq:index', () => AutoEq.index(app.getPath('userData')));
handle('eq:fetch', dir => AutoEq.fetchEq(str(dir, 300)));

const mutedArg = m => (Array.isArray(m) ? m.slice(0, 20).map(s => str(s, 40)) : []);
/** Lyrics embedded in an indexed local file, as a candidate ("Lirik di file lagu"). */
async function localLyricCandidate(t) {
  const id = typeof t?.id === 'string' ? t.id : '';
  if (!id.startsWith('local:')) return null;
  const fl = await Local.fileLyrics(id).catch(() => null);
  if (!fl?.raw) return null;
  return { key: 'filetag', source: say('Lirik di file lagu'), label: fl.synced ? say('Lirik tersinkron (file)') : say('Lirik di file lagu'), synced: fl.synced, own: true, word: /<\d+:\d/.test(fl.raw), durationDiff: 0, raw: fl.raw };
}
const ownLyrics = async t => [await localLyricCandidate(t)].filter(Boolean);
const allLyricCandidates = async (t, muted) => Lyrics.candidates(trackArg(t), mutedArg(muted), await ownLyrics(t), {});
const lyricCard = ({ raw, own, loose, ...c }) => ({ ...c, preview: raw.slice(0, 400) });
handle('lyrics:candidates', async (t, muted) => (await allLyricCandidates(t, muted)).map(lyricCard));
handle('lyrics:get', async (t, key, muted) => {
  if (key === 'filetag') { const fc = await localLyricCandidate(t); if (fc) return Lyrics.toLyrics(fc); }
  if (key) {
    const picked = await Lyrics.getById(str(key, 80)) ?? Lyrics.toLyrics((await allLyricCandidates(t, muted)).find(c => c.key === key));
    if (picked.key) return picked;
  }
  return Lyrics.toLyrics(await Lyrics.best(trackArg(t), mutedArg(muted), await ownLyrics(t), {}));
});
handle('lyrics:search', async q => (await Lyrics.search(str(q, 120))).map(lyricCard));
handle('lyrics:custom', raw => {
  const text = str(raw, 20000);
  const synced = /\[\d+:\d+/.test(text);
  return Lyrics.toLyrics({ key: 'custom', source: say('Tulisan kamu'), label: say('Tulisan kamu'), synced, raw: text });
});
handle('lyrics:translate', (lines, lang) => Lyrics.translate((Array.isArray(lines) ? lines : []).slice(0, 300).map(l => str(l, 300)), str(lang, 8) || 'id'));
handle('lyrics:romanize', lines => romanize((Array.isArray(lines) ? lines : []).slice(0, 400).map(l => str(l, 300))));

// Songs on this PC that the library refers to (scanned, liked, history, playlists) can be served.
function rememberLocalFiles() {
  const lists = [store.get('localTracks'), store.get('liked'), store.get('history'), ...(store.get('playlists') ?? []).map(p => p?.tracks)];
  for (const list of lists) if (Array.isArray(list)) Local.remember(list);
}

const importProgress = (done, total) => mainWin?.webContents.send('import:progress', { done, total });
async function importAndMatch(source) {
  const res = await Import.matchAll(source.items, importProgress);
  return { title: source.title, thumb: source.thumb ?? '', ...res };
}
handle('import:link', async link => {
  const l = str(link, 400).trim();
  const source = /spotify\.com/.test(l) ? await Import.spotifyLink(l) : /music\.apple\.com/.test(l) ? await Import.appleLink(l) : null;
  if (!source) throw new Error(say('Tempel tautan playlist/album Spotify atau Apple Music.'));
  return importAndMatch(source);
});
// Spotify library (songs themselves play from YouTube Music).
let spotifyAuth = null, spotify = null;
const sp = () => (spotify ??= createSpotify(spotifyAuth));
handle('spotify:connect', async () => { const st = await sp().connect(); mainWin?.focus(); return st; });
handle('spotify:status', () => sp().status());
handle('spotify:disconnect', () => sp().disconnect());
handle('spotify:library', () => sp().library());
handle('spotify:liked', () => sp().liked());
handle('spotify:playlist', id => sp().playlist(str(id, 40)));
handle('spotify:album', id => sp().album(str(id, 40)));
handle('spotify:search', q => sp().search(str(q, 200)));
handle('import:file', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWin, {
    title: say('Impor playlist'), properties: ['openFile'], filters: [{ name: 'Playlist', extensions: ['csv', 'm3u', 'm3u8', 'txt'] }],
  });
  if (canceled || !filePaths[0]) return null;
  const file = filePaths[0];
  const text = (await readFile(file, 'utf8')).replace(/^﻿/, '');
  const name = path.basename(file);
  const parsed = /\.m3u8?$/i.test(file) ? Import.parseM3u(text, name, path.dirname(file)) : Import.parseCsv(text, name);
  // Local files listed in an M3U play directly; everything else is matched online.
  const local = [];
  const online = [];
  for (const it of parsed.items) {
    if (it.path && existsSync(it.path) && Local.AUDIO_EXT.has(path.extname(it.path).toLowerCase())) local.push(await Local.describe(it.path, coverDir()));
    else online.push(it);
  }
  const matched = await Import.matchAll(online, importProgress);
  return { title: parsed.title, thumb: '', tracks: [...local, ...matched.tracks], missing: matched.missing };
});

// ---- IPC: local music ------------------------------------------------------
handle('local:pickFolder', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWin, { title: say('Pilih folder musik'), properties: ['openDirectory', 'multiSelections'] });
  return canceled ? [] : filePaths;
});
handle('local:scan', async folders => {
  const asked = (Array.isArray(folders) ? folders : []).map(f => str(f, 1000)), known = store.get('localTracks') ?? [];
  const tracks = await Local.scan(asked, coverDir(), n => mainWin?.webContents.send('local:progress', n), known,
    new Map((store.get('downloads') ?? []).map(d => [Local.idFor(d.path), d])));
  await store.set('localTracks', tracks);
  return tracks;
});

// ---- IPC: a song's file (on this PC, or downloaded) -------------------------
// The page only names the song; which file that is, is known here.
const songFile = id => Local.fileOf(str(id, 100));
handle('song:info', id => SongFile.info(songFile(id), Local));
/** What the catalogue and the label tell about a song that isn't on this PC, or whose file doesn't say. */
handle('song:lookup', async t => {
  const song = dlTrack(t);
  const description = /^[\w-]{11}$/.test(song.id) ? await YT.description(song.id).catch(() => '') : '';
  return (await findTags(song, { description })).tags;
});
handle('song:show', async id => { const file = songFile(id); await SongFile.check(file); shell.showItemInFolder(file); });

// ---- Language ----------------------------------------------------------------
/** What the installer's language chooser wrote next to the app. The time tells one install from the next. */
function installedLang() {
  const file = path.join(process.resourcesPath, 'language.txt');
  try { return { lang: readFileSync(file, 'utf8').trim() === '1057' ? 'id' : 'en', stamp: statSync(file).mtimeMs }; } catch { return null; }
}
/** Write the language in use into the settings, with the install it already took into account. */
const keepLang = () => store.set('settings', { ...(store.get('settings') ?? {}), lang, langStamp: installedLang()?.stamp ?? 0 });
// The pages ask before their first line runs, so every text is right from the start.
ipcMain.on('app:lang', e => { e.returnValue = lang; });
handle('app:setLang', value => { setLang(value); tray?.setContextMenu(trayMenu()); });

// ---- IPC: storage, backup --------------------------------------------------
handle('store:get', key => store.get(str(key, 40)));
handle('store:set', (key, value) => store.set(str(key, 40), value));
handle('backup:export', async () => {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWin, {
    title: say('Simpan cadangan'), defaultPath: say`rythme-cadangan-${new Date().toLocaleDateString('sv-SE')}.json`, // local date, YYYY-MM-DD
    filters: [{ name: say`Cadangan ${APP_NAME}`, extensions: ['json'] }],
  });
  if (canceled || !filePath) return false;
  await writeFile(filePath, JSON.stringify({ app: 'rythme', version: 2, savedAt: Date.now(), data: store.all() }, null, 1));
  return true;
});
handle('backup:import', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWin, { title: say('Pulihkan cadangan'), properties: ['openFile'], filters: [{ name: say`Cadangan ${APP_NAME}`, extensions: ['json'] }] });
  if (canceled || !filePaths[0]) return false;
  const parsed = JSON.parse(await readFile(filePaths[0], 'utf8'));
  // Backups made under the app's earlier names.
  if (!['rythme', 'lumewave', 'senandung'].includes(parsed?.app) || typeof parsed.data !== 'object') throw new Error(say`Berkas ini bukan cadangan ${APP_NAME}.`);
  await store.replaceAll(parsed.data);
  await keepLang(); // the backup may come from a copy in another language
  rememberLocalFiles();
  return true;
});
const savedFiles = new Set(); // 'Show in folder' only for files the user saved from here
handle('file:save', async (name, bytes, filters) => {
  const safeName = path.basename(str(name, 120)).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') || 'rythme';
  const safeFilters = (Array.isArray(filters) ? filters : []).slice(0, 5)
    .map(f => ({ name: str(f?.name, 60), extensions: (Array.isArray(f?.extensions) ? f.extensions : []).map(x => str(x, 10).replace(/[^a-z0-9]/gi, '')).filter(Boolean) }))
    .filter(f => f.extensions.length);
  const { canceled, filePath } = await dialog.showSaveDialog(mainWin, { defaultPath: path.join(app.getPath('pictures'), safeName), filters: safeFilters });
  if (canceled || !filePath) return null;
  await writeFile(filePath, Buffer.from(bytes));
  savedFiles.add(filePath);
  return filePath;
});
handle('file:show', p => { if (savedFiles.has(p)) shell.showItemInFolder(p); });
handle('open:external', url => { if (/^https:\/\//.test(str(url, 1000))) shell.openExternal(url); });

// ---- IPC: YouTube Music account (you sign in with your own browser) ----------
handle('account:connect', async () => {
  const cookie = await signInToYouTube(path.join(app.getPath('userData'), 'ytmusic-browser'));
  if (!(await YT.cookieWorks(cookie))) throw new Error(say('YouTube menolak sesi itu. Coba hubungkan lagi.'));
  await store.setSecret('ytCookie', cookie);
  YT.setCookie(cookie);
  mainWin?.focus();
});
handle('account:logout', async () => {
  await store.setSecret('ytCookie', '');
  await session.fromPartition('persist:ytmusic').clearStorageData();
  YT.setCookie('');
});
handle('account:status', () => !!store.secret('ytCookie'));
handle('account:library', () => YT.libraryFromAccount());

// ---- IPC: downloads (offline songs) ---------------------------------------
let downloads;
// Cleaned-up track the download service may be told to store. Only song/video/episode
// are accepted (lib/downloads.mjs rejects everything else).
const dlTrack = t => ({
  ...trackArg(t), artistId: str(t?.artistId, 100), albumId: str(t?.albumId, 100),
  kind: ['song', 'video', 'episode'].includes(t?.kind) ? t.kind : 'song',
  thumb: /^https?:\/\//.test(t?.thumb ?? '') || String(t?.thumb ?? '').startsWith('/') ? str(t.thumb, 500) : '',
});
handle('downloads:list', () => downloads.snapshot());
const ids = list => (Array.isArray(list) ? list : []).slice(0, 5000).map(id => str(id, 50));
handle('downloads:add', t => downloads.addMany([dlTrack(t)]));
handle('downloads:addMany', list => downloads.addMany((Array.isArray(list) ? list : []).slice(0, 5000).map(dlTrack)));
handle('downloads:cancel', list => downloads.cancel(ids(list)));
handle('downloads:remove', list => downloads.remove(ids(list)));
handle('downloads:pickDir', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWin, { title: say('Pilih folder unduhan'), defaultPath: downloads.dir(), properties: ['openDirectory', 'createDirectory'] });
  return canceled || !filePaths[0] ? null : downloads.setDir(filePaths[0]);
});
handle('downloads:resetDir', () => downloads.setDir(''));
handle('downloads:openDir', async () => { await mkdir(downloads.dir(), { recursive: true }); await shell.openPath(downloads.dir()); });

// ---- IPC: windows, engine ------------------------------------------
handle('app:icon', name => {
  const safe = str(name, 30).replace(/[^a-z0-9-]/g, '');
  store.set('settings', { ...(store.get('settings') ?? {}), appIcon: safe }).catch(() => {}); // already logged by the store
  return applyAppIcon(safe);
});
handle('app:theme', theme => mainWin?.setTitleBarOverlay({ color: '#00000000', symbolColor: theme === 'light' ? '#1d1d1f' : '#f5f5f7', height: 44 }));
// What this PC can do, for the automatic performance mode.
handle('app:specs', () => ({
  ram: Math.round(totalmem() / 1048576), cores: cpus().length, software: app.getGPUFeatureStatus().gpu_compositing !== 'enabled',
  hz: Math.round((mainWin ? screen.getDisplayMatching(mainWin.getBounds()) : screen.getPrimaryDisplay()).displayFrequency) || 60,
}));
// Any answer will do. The same way out as the YouTube player, so through the same proxy.
handle('app:online', () => net.fetch('https://www.youtube.com/generate_204', { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(6000) }).then(() => true, () => false));
handle('window:focusMain', () => { mainWin?.show(); mainWin?.focus(); });
handle('window:fullscreen', on => mainWin?.setFullScreen(!!on));

listen('app:saved', () => sayGoodbye?.());

// Other apps' sound and full screen, watched only while a setting needs them.
let watch;
listen('watch:set', want => watch.set({ sound: !!want?.sound, screen: !!want?.screen }));

// Main window -> everyone that shows now-playing info.
listen('np', state => {
  lastState = state;
  Remote.push(state);
  engineWin?.webContents.send('np', state);
});
listen('queue', songs => { lastQueue = songs; Remote.pushQueue(songs); });
// Tray, phone remote, engine (Windows media controls) -> main window.
listen('command', (cmd, arg) => sendCommand(cmd, arg));
// Main window -> engine (equalizer, effects, volume).
listen('engine:set', cfg => engineWin?.webContents.send('engine:set', cfg));
// Engine reports whether it is carrying the sound; if not, the main window stays audible.
let engineOk = false;
handle('engine:get', () => engineOk);
listen('engine:status', ok => {
  engineOk = !!ok;
  mainWin?.webContents.setAudioMuted(!!ok);
  mainWin?.webContents.send('engine:status', !!ok);
});
// The engine tells when a song has gone quiet near its end ("Rapat").
listen('engine:quiet', q => mainWin?.webContents.send('engine:quiet', !!q));
// Media keys, media widgets and the lock screen reach rythMe through the
// Windows media session the engine window keeps (see renderer/js/engine.js).

// Commands that may reach the main window, with their argument cleaned up. Anything else is dropped.
const songFromPhone = a => (/^[\w-]{11}$/.test(a?.id ?? '') ? {
  type: 'track', kind: 'song', id: a.id, title: str(a.title, 200), artist: str(a.artist, 200), album: str(a.album, 200),
  duration: Math.max(0, Number(a.duration) || 0), thumb: /^https:\/\//.test(a.thumb ?? '') ? str(a.thumb, 500) : '',
} : null);
const COMMANDS = {
  toggle: () => undefined, play: () => undefined, pause: () => undefined, next: () => undefined, prev: () => undefined,
  open: () => undefined,
  like: id => str(id, 200), // the song that is shown there, in case the PC has moved on
  seek: a => Math.max(0, Number(a) || 0),
  volume: a => Math.min(1, Math.max(0, Number(a) || 0)),
  playTrack: songFromPhone,
  jump: a => ({ at: Math.trunc(Number(a?.at)) || 0, id: str(a?.id, 200) }),
};
function sendCommand(cmd, arg) {
  const clean = Object.hasOwn(COMMANDS, cmd) ? COMMANDS[cmd](arg) : null;
  if (clean === null) return false;
  mainWin?.webContents.send('command', cmd, clean);
  return true;
}

// Phone remote
handle('remote:start', () => Remote.start({
  dir: rendererDir,
  state: lastState,
  songs: lastQueue,
  coverFile: async (name, small) => (!/^[\w-]+\.(jpg|png)$/.test(name) ? null : small ? smallCover(coverDir(), name, makeSmall) : path.join(coverDir(), name)),
  onCount: n => mainWin?.webContents.send('remote:phones', n),
  onCommand: async (cmd, arg) => {
    if (cmd === 'search') return YT.search(str(arg, 200), 'song');
    return { ok: sendCommand(cmd, arg) };
  },
}));
handle('remote:info', () => Remote.info());
handle('remote:stop', () => Remote.stop());

// ---- App --------------------------------------------------------------------
app.on('second-instance', () => { mainWin?.show(); mainWin?.focus(); });

app.whenReady().then(async () => {
  store = createStore(app.getPath('userData'), safeStorage);
  const installed = installedLang();
  setLang(installed?.lang ?? 'en');
  let problem;
  try {
    problem = await store.load();
  } catch (e) {
    // Starting anyway would save an empty library over the one we couldn't read.
    dialog.showErrorBox(say('Pustaka tidak bisa dibuka'), say`${APP_NAME} ditutup supaya datamu tidak tertimpa.\n\n${e.message}`);
    app.quit();
    return;
  }
  const old = store.get('settings');
  setLang(startLang({ saved: old?.lang, stamp: old?.langStamp, installed, hasLibrary: Object.keys(store.all()).length > 0 }));
  if (old?.lang !== lang || (installed && old.langStamp !== installed.stamp)) await keepLang();
  YT.setCookie(store.secret('ytCookie') ?? '');
  spotifyAuth = createSpotifyAuth(app.getPath('userData'), { get: () => store.secret('spotifyCookies'), set: list => store.setSecret('spotifyCookies', list) });
  spotifyAuth.start().catch(e => console.error('Spotify session not restored', e.message));
  rememberLocalFiles();
  Ytdlp.setUserData(app.getPath('userData'));
  downloads = createDownloads({
    work: path.join(app.getPath('userData'), 'downloads'), home: path.join(app.getPath('music'), APP_NAME), yt: Ytdlp, tag: tagFile, store,
    register: Local.register, forget: Local.forget,
    onChange: snap => mainWin?.webContents.send('downloads:snapshot', snap),
  });
  await downloads.init();
  Ytdlp.keepUpdated(store);
  facts = createFacts(app.getPath('userData'), { fileOf: Local.fileOf, online: YT.loudness });
  watch = createWatch({ ownPids: () => app.getAppMetrics().map(m => m.pid), onChange: s => mainWin?.webContents.send('watch', s) });

  // Served as localhost, not 127.0.0.1: YouTube refuses to play most songs in an embedded player
  // on a page from a bare IP address (error 150), but plays them from localhost.
  origin = `http://localhost:${await startServer()}`;

  // Audio capture: windows of this app may capture the main window's sound
  // (the engine plays it; the main window analyses it for chords and records videos).
  session.defaultSession.setDisplayMediaRequestHandler((req, callback) => {
    if (!mainWin || !isOurs(req.securityOrigin)) { callback({}); return; }
    callback({ video: mainWin.webContents.mainFrame, audio: mainWin.webContents.mainFrame });
  });
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb, details) => {
    const ours = isOurs(details.requestingUrl ?? wc.getURL());
    cb(ours && ['display-capture', 'clipboard-sanitized-write', 'fullscreen', 'notifications'].includes(permission));
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission, requestingOrigin) => isOurs(requestingOrigin));

  // Google's image servers refuse some covers when the request names a localhost page as its
  // referrer (they load fine without one). Drop the referrer for cover images only; the YouTube
  // player itself still needs it.
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['https://*.googleusercontent.com/*', 'https://*.ggpht.com/*', 'https://*.ytimg.com/*'] },
    (details, callback) => {
      if (details.resourceType !== 'image') { callback({}); return; }
      const headers = { ...details.requestHeaders };
      for (const k of Object.keys(headers)) if (k.toLowerCase() === 'referer') delete headers[k];
      callback({ requestHeaders: headers });
    });

  createMain();
  createEngine();
  // After a library that couldn't be read, its covers may still be wanted.
  if (!problem && store.get('localTracks')?.length) setTimeout(() => tidyCovers(coverDir(), JSON.stringify(store.all())).catch(e => console.error('covers', e)), 30000);
  createTray();
  if (problem) {
    dialog.showMessageBox(mainWin, {
      type: 'warning', title: APP_NAME,
      message: problem.restored ? say('Berkas pustaka rusak, jadi cadangan otomatis yang dipakai.') : say('Berkas pustaka rusak dan tidak ada cadangan otomatis.'),
      detail: say`${problem.restored ? say('Perubahan sejak app terakhir dibuka mungkin hilang.') : say('Pustaka dimulai dari kosong. Kalau punya berkas cadangan, pulihkan lewat Pengaturan.')}\n\nBerkas yang rusak disimpan di:\n${problem.kept}`,
    });
  }
});

app.on('will-quit', () => { Remote.stop(); watch?.set({}); });
app.on('window-all-closed', () => app.quit());
