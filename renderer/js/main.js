// Entry point for the main window.
import { state, loadState, saveNow, emit, on, toggleLike } from './state.js';
import { player, toggle, play, pause, next, prev, seek, setVolume, playList, applyVolume, restoreQueue, beforeClose } from './player.js';
import { el, $, icon, toast } from './ui.js';
import { go, route } from './views.js';
import { mountNowPlaying } from './nowplaying.js';
import { pushEngine } from './controls.js';
import { startAutomation } from './automation.js';
import { applyTheme } from './settings.js';
import { startPerf } from './perf-page.js';
import { avatar, profileName } from './profile.js';
import { initGlassTabs } from './glasstabs.js';
import { initPress } from './motion.js';
import './spotify.js'; // registers the Spotify page
import './ytmusic.js'; // registers the YouTube Music page
import './home.js'; // registers the Beranda page and its mood pages
import './search.js'; // registers the Cari page
import './library.js'; // registers the Pustaka page
import { startDownloads } from './downloads.js'; // also registers the Unduhan page
import './playback.js'; // registers Musik pagi, Rutinitas and Jam tidur
import './tone-page.js'; // registers Bentuk suara
import './groups.js'; // registers the song-list pages (PC music, liked, history, all songs) and their groups
import { say, lang } from './i18n.js';

const api = window.api;

// The fixed texts of index.html
document.documentElement.lang = lang;
for (const n of document.querySelectorAll('[data-say]')) n.textContent = say(n.dataset.say);
for (const n of document.querySelectorAll('[aria-label]')) n.setAttribute('aria-label', say(n.getAttribute('aria-label')));

const NAV = [['home', say('Beranda'), 'home'], ['search', say('Cari'), 'search'], ['library', say('Pustaka'), 'library'], ['you', say('Kamu'), 'user']];

/** Opened without internet: try again until YouTube's script arrives. */
function loadYouTube() {
  const s = el('script', { src: 'https://www.youtube.com/iframe_api' });
  s.addEventListener('error', () => { s.remove(); setTimeout(loadYouTube, 5000); });
  document.head.append(s);
}

async function boot() {
  await loadState();
  applyTheme();
  await startPerf();
  await startDownloads(); // before the queue comes back: a downloaded song is loaded from its file
  // The 'Kamu' button shows the profile photo and name once there is one.
  const drawNav = () => $('#nav').replaceChildren(...NAV.map(([k, label, ic]) => el('button.nav-btn' + (k === route()?.name || (k === 'you' && route()?.name === 'settings') ? '.on' : ''), { dataset: { route: k }, on: { click: () => go(k) } },
    k === 'you' && (state.profile.photo || profileName()) ? avatar(22) : icon(ic), el('span', { textContent: k === 'you' ? profileName() || label : label }))));
  drawNav();
  on('profile', drawNav);
  on('saveFailed', () => toast(say('Perubahan terakhir gagal disimpan.')));
  on('route', name => document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('on', b.dataset.route === name || (name === 'settings' && b.dataset.route === 'you'))));

  // The window is about to close: write down what is still waiting to be saved.
  api.app.onClosing(async () => { beforeClose(); await saveNow(); api.app.saved(); });

  mountNowPlaying();
  initPress();
  emit('playlists');
  // After a language change the page has just reloaded: go on where the listener was.
  const changed = JSON.parse(sessionStorage.getItem('langChange') ?? 'null');
  sessionStorage.removeItem('langChange');
  go('home');
  if (changed) { go('settings'); go('settings', { part: 'tampilan' }); }
  initGlassTabs(); // sliding liquid-glass indicator for the sidebar nav + now-playing tabs

  // Load the YouTube player API only now that our handler is in place.
  loadYouTube();

  state.engineOk = await api.engine.get();
  applyVolume();
  pushEngine();
  api.engine.onStatus(ok => { if (ok) pushEngine(); });
  restoreQueue(changed ?? undefined);
  startAutomation();

  // Commands from the tray, phone remote and Windows media controls (media keys, media widgets).
  api.onCommand((cmd, arg) => {
    switch (cmd) {
      case 'toggle': toggle(); break;
      case 'play': play(); break;
      case 'pause': pause(); break;
      case 'next': next(); break;
      case 'prev': prev(); break;
      case 'seek': seek(arg); break;
      case 'volume': setVolume(Number(arg)); break;
      case 'like': if (player.current()) toggleLike(player.current()); break;
      case 'playTrack': if (arg?.id) playList([arg], 0, 'HP'); break;
      case 'open': api.app.focusMain(); break;
    }
  });

  document.addEventListener('keydown', e => {
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('input, textarea, select, [contenteditable]') || document.querySelector('.overlay')) return;
    if (e.code === 'Space') { e.preventDefault(); toggle(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'f') { e.preventDefault(); go('search'); }
    else if (e.ctrlKey && e.key === 'ArrowRight') next();
    else if (e.ctrlKey && e.key === 'ArrowLeft') prev();
    else if (e.key === 'ArrowRight' && player.current()) seek(player.time() + 5);
    else if (e.key === 'ArrowLeft' && player.current()) seek(player.time() - 5);
    else if (e.ctrlKey && e.key.toLowerCase() === 'l' && player.current()) toggleLike(player.current());
  });
}

boot().catch(e => { console.error(e); toast(say('Gagal memulai: ') + e.message); });
