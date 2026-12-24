// Now-playing panel, player bar, artwork background, queue and video mode.
import { state, on, emit, isLiked, toggleLike, setSetting } from './state.js';
import { player, toggle, next, prev, seek, setVolume, toggleShuffle, cycleRepeat, jump, removeAt, move } from './player.js';
import { lyr, mountLyrics, moveLyrics, render as renderLyrics, syncLyrics, loadLyrics, lyricOptions, reffs, hasReff, jumpToReff } from './lyrics.js';
import { chordsEnabled, chordBadge, chordStrip } from './chords.js';
import { el, $, icon, iconBtn, fmt, artColors, cover, proxied, toast, fill, restClass, playIcon, setPlayIcon } from './ui.js';
import { go, trackMenu } from './views.js';
import { fitLens } from './liquid.js';
import { GLIDE, moves } from './motion.js';
import { fx } from './perf.mjs';
import { say } from './i18n.js';

const api = window.api;
let tab = 'song';

export function mountNowPlaying() {
  mountLyrics($('#lyrics'));
  buildBar();
  buildTabs();
  const lens = fitLens($('#bar'), () => (fx.lens ? { bezel: 24, bend: 30, split: .1, blur: 5 } : null));
  on('perf', lens.fit);
  $('#npNext').addEventListener('click', () => setTab('queue'));
  $('#media').classList.add('empty');
  $('#videoHead').append(
    iconBtn('chevron-down', say('Kecilkan video'), () => setVideoMode(false), { cls: 'amb-round' }),
    el('div.vh-text', {}, el('small.eyebrow'), el('strong')),
    iconBtn('full', say('Layar penuh'), () => setVideoFull(!videoFull()), { cls: 'amb-round vh-full' }));
  // Clicking the video toggles play/pause (and the guard blocks YouTube's own chrome underneath).
  $('#videoGuardPlay').append(icon('play', { size: 34 }));
  $('#videoGuard').addEventListener('click', () => toggle());
  $('#videoGuard').addEventListener('dblclick', () => setVideoFull(!videoFull()));
  on('playing', v => {
    document.body.classList.toggle('paused-video', !v);
    document.body.classList.toggle('is-playing', v);
  });
  $('#npArtist').addEventListener('click', () => { const t = player.current(); if (t?.artistId) go('artist', { item: { type: 'artist', id: t.artistId, title: t.artist } }); });
  glassPointer();
  trackCoverClicks();
  let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (curTitle) marquee($('#npTitle'), curTitle); }, 200); });
  requestAnimationFrame(frame);
}

// Interactive specular highlight that follows the cursor across each glass panel
function glassPointer() {
  for (const gp of document.querySelectorAll('.glass')) {
    gp.addEventListener('pointermove', e => {
      const r = gp.getBoundingClientRect();
      gp.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100) + '%');
      gp.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100) + '%');
      gp.style.setProperty('--mo', '1');
    });
    gp.addEventListener('pointerleave', () => gp.style.setProperty('--mo', '0'));
  }
}

// ---- Track change -------------------------------------------------------------------
on('track', async t => {
  const media = $('#media');
  media.classList.remove('empty');
  media.classList.toggle('local', player.isLocal());
  // The cover art stands in front of the video; the video itself only shows in video mode.
  const art = t.thumb || 'icon.png';
  $('#art .art-main').src = art;
  morphArt();
  marquee($('#npTitle'), t.title);
  $('#npFrom').textContent = t.album || player.source || 'rythMe';
  drawNext();
  $('#barTitle').textContent = $('#videoHead strong').textContent = t.title;
  $('#npArtist').textContent = $('#barArtist').textContent = $('#videoHead small').textContent = t.artist;
  $('#barCover').replaceChildren(t.thumb ? el('img', { src: t.thumb, alt: '' }) : icon('disc'));
  document.title = `${t.title} · ${t.artist} — rythMe`;
  document.body.classList.add('has-track'); // lights the player bar's flowing art-colour glow
  updateLike();
  loadLyrics(t);
  setBackground(t.thumb);
  if (tab === 'queue') renderQueue();
  const colors = await artColors(t.thumb);
  if (colors && player.current() === t) {
    const R = document.documentElement.style;
    R.setProperty('--accent', colors.accent);
    R.setProperty('--accent-2', colors.second);
    // Drive the liquid-glass tint + glow from the artwork.
    R.setProperty('--art-tint', `color-mix(in srgb, ${colors.avg} 30%, #0d0f12)`);
    R.setProperty('--art-glow', colors.accent);
    R.setProperty('--art-base', colors.avg); // the now-playing panel is filled with the cover's own colour
    state.colors = colors;
    if (state.settings.playerBackdrop === 'plain') setBackground(t.thumb);
  }
});

let bgFlip = 0;
function setBackground(url) {
  const layers = document.querySelectorAll('.bg-art');
  const nextLayer = layers[bgFlip ^ 1];
  if (!url) { layers.forEach(l => l.classList.remove('show')); return; }
  const show = () => { nextLayer.classList.add('show'); layers[bgFlip].classList.remove('show'); bgFlip ^= 1; };
  // "Warna polos": one colour from the cover instead of the blurred image.
  if (state.settings.playerBackdrop === 'plain') {
    const c = state.colors?.avg || 'var(--art-tint)';
    nextLayer.classList.add('plain');
    nextLayer.style.backgroundImage = `linear-gradient(160deg, ${c}, #0b0d10)`;
    show();
    return;
  }
  const img = new Image();
  img.onload = () => {
    nextLayer.classList.remove('plain');
    nextLayer.style.backgroundImage = `url("${proxied(url)}")`;
    show();
  };
  img.src = proxied(url);
}
// Re-apply when the user switches player backdrop.
on('settings', k => { if (k === 'playerBackdrop') setBackground(player.current()?.thumb); });

// A long now-playing title scrolls only when it overflows; the span + CSS vars drive the keyframes.
let curTitle = '';
function marquee(elm, text) {
  curTitle = text;
  elm.classList.remove('marquee');
  elm.textContent = '';
  const span = document.createElement('span');
  span.className = 'mq';
  span.textContent = text;
  elm.appendChild(span);
  requestAnimationFrame(() => {
    const over = span.scrollWidth - elm.clientWidth;
    if (over > 6) {
      elm.style.setProperty('--mq', (-over - 12) + 'px');
      elm.style.setProperty('--mq-dur', Math.min(20, Math.max(8, (over * 2 + elm.clientWidth) / 45)) + 's');
      elm.classList.add('marquee');
    } else {
      elm.style.removeProperty('--mq');
    }
  });
}

// The last cover thumbnail the user pressed, so a track change can fly it into the now-playing art.
let lastCoverClick = null;
function trackCoverClicks() {
  document.addEventListener('pointerdown', e => {
    const img = e.target.closest?.('.trow, .srow, .card, .qrow, #barCover')?.querySelector('img');
    if (!img || !img.src) return;
    const r = img.getBoundingClientRect();
    if (r.width) lastCoverClick = { rect: r, src: img.currentSrc || img.src, time: performance.now() };
  }, true);
}

// Hero flight: the pressed cover flies + grows into the now-playing art.
// Returns true when a flight starts, so the plain pop is skipped. Falls back when the art isn't on screen.
function heroFlight(main) {
  const c = lastCoverClick;
  lastCoverClick = null;
  if (!main || !c || performance.now() - c.time > 700) return false;
  const d = main.getBoundingClientRect();
  if (!d.width || !d.height) return false;
  const clone = document.createElement('img');
  clone.src = c.src;
  Object.assign(clone.style, {
    position: 'fixed', left: c.rect.left + 'px', top: c.rect.top + 'px', width: c.rect.width + 'px', height: c.rect.height + 'px',
    objectFit: 'cover', zIndex: '200', margin: '0', pointerEvents: 'none', boxShadow: '0 24px 60px rgba(0,0,0,.55)',
  });
  document.body.appendChild(clone);
  main.style.opacity = '0';
  const a = clone.animate([
    { left: c.rect.left + 'px', top: c.rect.top + 'px', width: c.rect.width + 'px', height: c.rect.height + 'px', borderRadius: '12px' },
    { left: d.left + 'px', top: d.top + 'px', width: d.width + 'px', height: d.height + 'px', borderRadius: '22px' },
  ], { duration: 460, easing: 'cubic-bezier(.4,0,.2,1)' });
  const done = () => { clone.remove(); main.style.opacity = ''; };
  a.onfinish = done; a.oncancel = done;
  return true;
}

// On each track change the now-playing cover comes alive: it
// either flies in from the pressed thumbnail (hero) or springs in with a scale + blur→sharp pop.
function morphArt() {
  const main = $('#art .art-main');
  if (!main || videoOn() || heroFlight(main)) return;
  main.animate([
    { transform: 'scale(.9)', opacity: 0, filter: 'blur(8px)' },
    { transform: 'scale(1.02)', opacity: 1, filter: 'blur(0)', offset: .72 },
    { transform: 'scale(1)', opacity: 1, filter: 'blur(0)' },
  ], { duration: 560, easing: 'cubic-bezier(.22,1,.36,1)' });
}

function updateLike() {
  const t = player.current();
  const liked = !!t && isLiked(t.id);
  const make = () => iconBtn('heart', liked ? say('Hapus dari Disukai') : say('Suka'), () => t && toggleLike(t), { cls: liked ? 'liked' : '', fill: liked });
  $('#barLike').replaceChildren(make());
  $('#npActions').replaceChildren(make());
}
on('liked', updateLike);

// ---- Player bar ----------------------------------------------------------------------
/** Next song; held down, it jumps to the reff instead. */
export function nextBtn(size) {
  let timer = 0, held = false;
  const b = iconBtn('next', say('Berikutnya'), () => { if (!held) next(); }, { size });
  const label = () => { b.title = hasReff() ? say('Berikutnya (tahan: ke Reff)') : say('Berikutnya'); };
  b.addEventListener('pointerdown', e => {
    held = false;
    clearTimeout(timer);
    if (e.button === 0 && hasReff()) timer = setTimeout(() => { held = true; jumpToReff(); }, 450);
  });
  // The click comes right after the release: only that one belongs to the hold.
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => { clearTimeout(timer); setTimeout(() => { held = false; }); });
  b.addEventListener('pointerenter', label);
  b.addEventListener('focus', label);
  return b;
}

/** Wires a seek bar with its two times. The reff is a brighter stretch of the bar itself. */
export function seekBar(pos, cur, left) {
  let dragging = false, drawn = '', d = 0;
  pos.addEventListener('input', () => { dragging = true; cur.textContent = fmt(pos.value); paintRange(pos); });
  pos.addEventListener('change', () => { dragging = false; seek(Number(pos.value)); });
  pos.addEventListener('pointermove', e => {
    const r = pos.getBoundingClientRect(), t = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * d;
    pos.title = (state.settings.reffMarks && reffs().some(s => t >= s.start && t <= s.end) ? say('Reff') + ' · ' : '') + fmt(t);
  });
  return (t, duration) => {
    d = duration;
    left.textContent = d ? '-' + fmt(d - t) : fmt(0);
    pos.max = d || 0;
    const at = s => (Math.min(1, s / d) * 100).toFixed(2) + '%';
    const spans = d && state.settings.reffMarks ? reffs().filter(s => s.start < d) : [];
    const reff = spans.length ? `linear-gradient(90deg, ${spans.map(s => `transparent ${at(s.start)}, var(--reff-ink) ${at(s.start)} ${at(s.end)}, transparent ${at(s.end)}`).join(', ')})` : 'none';
    if (reff !== drawn) pos.style.setProperty('--reff', drawn = reff);
    if (!dragging) { pos.value = t; cur.textContent = fmt(t); paintRange(pos); }
  };
}
// Landed on the reff: the bar lights up for a moment.
on('reff', () => { if (moves()) document.querySelectorAll('.pos').forEach(p => p.animate([{ filter: 'brightness(1.5) drop-shadow(0 0 6px var(--art-glow))' }, { filter: 'none' }], { duration: 700, easing: 'ease-out' })); });

function buildBar() {
  const shuffle = iconBtn('shuffle', say('Acak'), toggleShuffle);
  const repeat = iconBtn('repeat', say('Ulangi'), cycleRepeat);
  const play = iconBtn('play', say('Putar'), toggle, { cls: 'play' });
  const playIc = playIcon(player.playing, 36);
  play.replaceChildren(playIc);
  $('#controls').replaceChildren(shuffle, iconBtn('prev', say('Sebelumnya'), prev, { size: 28 }), play, nextBtn(28), repeat);
  const updateModes = () => {
    shuffle.classList.toggle('on', player.shuffle);
    repeat.classList.toggle('on', player.repeat !== 'off');
    repeat.classList.toggle('mode-one', player.repeat === 'one');
    repeat.title = { off: say('Ulangi: mati'), all: say('Ulangi semua'), one: say('Ulangi satu lagu') }[player.repeat];
  };
  on('modes', updateModes);
  updateModes();
  on('playing', p => {
    setPlayIcon(playIc, p);
    play.title = p ? say('Jeda') : say('Putar');
    play.setAttribute('aria-label', play.title);
  });

  const drawSeek = seekBar($('#pos'), $('#cur'), $('#dur'));
  setInterval(() => {
    if (!player.current()) return;
    const d = player.duration(), t = player.time();
    drawSeek(t, d);
    broadcast(t, d);
  }, 250);

  const vol = el('input.vol', { type: 'range', min: 0, max: 1, step: 0.01, value: state.volume, attrs: { 'aria-label': 'Volume' }, on: { input: e => { setVolume(Number(e.target.value)); paintRange(e.target); } } });
  paintRange(vol);
  const volIcon = iconBtn(state.volume ? 'volume' : 'mute', say('Bisukan'), () => { const v = state.volume ? 0 : (lastVol || 0.8); if (state.volume) lastVol = state.volume; setVolume(v); vol.value = v; paintRange(vol); });
  let lastVol = state.volume;
  on('volume', v => { volIcon.replaceChildren(icon(v ? 'volume' : 'mute')); });
  $('#barRight').replaceChildren(
    // Only while the song panel is away: its own tabs and heart do this otherwise.
    iconBtn('lyrics', say('Lirik'), () => { toggleNp(true); setTab('lyrics'); }, { cls: 'np-twin' }),
    iconBtn('queue', say('Antrean'), () => { toggleNp(true); setTab('queue'); }, { cls: 'np-twin' }),
    iconBtn('sliders', say('Panel kontrol'), e => { const b = e.currentTarget; import('./controls.js').then(m => m.controlPanel(b)); }, { cls: 'cp-open' }),
    iconBtn('expand', say('Mode ambient'), () => import('./ambient.js').then(m => m.ambient(true))),
    volIcon, vol);
  $('#barCover').addEventListener('click', () => toggleNp());
}

export function paintRange(r) {
  const max = Number(r.max) || 1;
  r.style.setProperty('--v', `${((Number(r.value) - Number(r.min || 0)) / (max - Number(r.min || 0))) * 100}%`);
}

function toggleNp(force) {
  if (videoFull()) { setVideoFull(false); force = true; } // the panel stands beside the video, not over it
  const hidden = force === undefined ? !document.body.classList.contains('np-hidden') : !force;
  document.body.classList.toggle('np-hidden', hidden);
}

// ---- Tabs: cover / lyrics / queue --------------------------------------------------------
function buildTabs() {
  const tabs = [['song', say('Sampul'), 'disc'], ['lyrics', say('Lirik'), 'lyrics'], ['queue', say('Antrean'), 'queue']];
  $('#npTabs').replaceChildren(...tabs.map(([k, label, ic]) => el('button', { dataset: { tab: k }, attrs: { role: 'tab' }, on: { click: () => { if (k === 'song' && videoOn()) { fromCover = true; setVideoMode(false); } else setTab(k); } } }, icon(ic, { size: 16 }), label)));
  setTab(state.settings.npTab);
}
function setTab(k) {
  const media = $('#media'), before = media.getBoundingClientRect(), moved = k !== tab;
  tab = k;
  if (state.settings.npTab !== k && !videoOn()) setSetting('npTab', k);
  // The big cover makes way for the lyrics or the queue and waits beside the title.
  document.body.classList.toggle('np-song', k === 'song');
  document.querySelectorAll('#npTabs button').forEach(b => { b.classList.toggle('on', b.dataset.tab === k); b.setAttribute('aria-selected', String(b.dataset.tab === k)); });
  $('#lyrics').hidden = k !== 'lyrics';
  $('#queueView').hidden = k !== 'queue';
  renderTools();
  if (k === 'queue') renderQueue();
  if (k === 'lyrics') lyr.active = -1; // hidden lyrics could not scroll: find the current line again
  if (!moved || !moves() || videoOn()) return;
  glideMedia(before);
  for (const n of k === 'song' ? [$('#npLine'), $('#npNext')] : [$('#npPanel')]) {
    n.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 340, easing: GLIDE });
  }
}

/** The cover, or the video, glides to its new place from where it was. */
function glideMedia(before) {
  const media = $('#media'), now = media.getBoundingClientRect();
  if (!now.width || !before.width || now.width === before.width) return;
  media.animate([{ transformOrigin: '0 0', transform: `translate(${before.left - now.left}px, ${before.top - now.top}px) scale(${before.width / now.width}, ${before.height / now.height})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: 460, easing: GLIDE });
}

/** "Setelah ini": the next song, under the cover. */
function drawNext() {
  const t = player.queue[player.index + 1], b = $('#npNext');
  b.hidden = !t;
  if (t) b.replaceChildren(cover(t.thumb), el('span.lib-text', {}, el('small', { textContent: say('Setelah ini') }), el('strong', { textContent: t.title })), icon('queue', { size: 18 }));
}
for (const ev of ['queue', 'modes']) on(ev, drawNext);

// The line being sung, under the cover ("Kata di sampul").
let line = '';
function drawLine() {
  if (tab !== 'song' || lyr.currentText === line) return;
  line = lyr.currentText;
  const box = $('#npLine');
  box.textContent = line;
  if (moves()) box.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: GLIDE });
}

let badge = null;
let strip = null;
function renderTools() {
  const tools = $('#npTools');
  // Chords on: the settings pill and the chord strip sit above the lyrics.
  $('#chordBar')?.remove();
  badge = strip = null;
  if (tab === 'lyrics' && chordsEnabled()) {
    badge = chordBadge();
    strip = chordStrip();
    $('#npPanel').before(el('div#chordBar.chord-bar', {}, badge.badge, strip.box));
  }
  fill(tools,
    tab === 'lyrics' ? iconBtn('text', say('Opsi lirik'), lyricOptions) : null,
    tab === 'queue' ? iconBtn('trash', say('Kosongkan antrean berikutnya'), () => { player.queue.splice(player.index + 1); emit('queue'); })
      : iconBtn('share', say('Bagikan lirik'), () => import('./share.js').then(m => m.openShare())),
    iconBtn('more', say('Pilihan lain'), e => player.current() && trackMenu(e.currentTarget, player.current())));
}
on('chordView', renderTools);
on('chord', () => badge?.update());
on('chords', () => badge?.update());
on('chordStatus', () => badge?.update());
on('settings', k => { if (k?.startsWith?.('chord')) badge?.update(); if (k === 'lyricMode' || k === 'lyricSize') renderLyrics(); });
on('queue', () => { if (tab === 'queue') renderQueue(); });

function renderQueue() {
  const box = $('#queueView');
  const q = player.queue;
  const rowFor = (t, i) => {
    const r = el('div.qrow' + (i === player.index ? '.cur' : ''), {
      draggable: true,
      on: {
        dblclick: () => jump(i),
        dragstart: e => { e.dataTransfer.setData('text/plain', String(i)); },
        dragover: e => { e.preventDefault(); r.classList.add('drop'); },
        dragleave: () => r.classList.remove('drop'),
        drop: e => { e.preventDefault(); r.classList.remove('drop'); const from = Number(e.dataTransfer.getData('text/plain')); if (from !== i) move(from, i); },
      },
    }, cover(t.thumb), el('div', { style: 'min-width:0;cursor:pointer', on: { click: () => jump(i) } }, el('div.tt', { textContent: t.title }), el('div.ta', { textContent: t.artist })),
    i === player.index ? icon('wave', { size: 16, cls: 'on' }) : iconBtn('x', say('Hapus dari antrean'), () => removeAt(i), { size: 16 }));
    return r;
  };
  const upcoming = q.slice(player.index + 1);
  fill(box, 
    q[player.index] ? rowFor(q[player.index], player.index) : el('p.lyr-empty', { textContent: say('Antrean kosong.') }),
    upcoming.length ? el('div.q-head', { textContent: say`Berikutnya · ${upcoming.length} lagu` }) : null,
    ...upcoming.slice(0, 200).map((t, k) => rowFor(t, player.index + 1 + k)),
    !upcoming.length && q.length && state.settings.autoRadio ? el('p.lyr-empty', { textContent: say('Setelah ini, radio lagu serupa diputar otomatis.') }) : null);
}

// ---- Frame loop: lyrics sync -------------------------------------------------------------
// While paused, or with the window out of sight, a few looks a second are enough.
let drawn = 0, away = false, resting = 0;
const wake = () => { if (resting) { clearTimeout(resting); resting = 0; requestAnimationFrame(frame); } };
on('playing', wake);
on('track', wake);
api.app.onAway(v => { away = v; document.body.classList.toggle('away', v); wake(); });
function frame(now) {
  if (away || !player.playing) resting = setTimeout(() => { resting = 0; frame(performance.now()); }, away ? 250 : 80);
  else requestAnimationFrame(frame);
  if (!fx.highRefresh && now - drawn < 1000 / 60 - 3) return; // on a fast screen, every other frame will do
  drawn = now;
  syncLyrics();
  drawLine();
  strip?.update();
}

// ---- State broadcast (phone remote, Windows media controls) -------
let lastSent = 0;
function broadcast(t, d) {
  const now = performance.now();
  if (now - lastSent < 240) return;
  lastSent = now;
  const tr = player.current();
  api.sendState({
    track: tr ? { id: tr.id, title: tr.title, artist: tr.artist, album: tr.album, thumb: tr.thumb, kind: tr.kind } : null,
    playing: player.playing, time: t, duration: d, volume: state.volume,
    lyric: lyr.currentText, nextLyric: lyr.data.synced[lyr.active + 1]?.text ?? '',
    lockLyrics: state.settings.lockLyrics,
    accent: state.colors?.accent ?? null,
    upNext: player.queue.slice(player.index + 1, player.index + 4).map(q => ({ title: q.title, artist: q.artist, thumb: q.thumb })),
  });
}

// ---- Video mode ------------------------------------------------------------------------
// "Video musik": Mati leaves videos out, Langsung opens one as soon as a video from the search starts.
on('track', (t, { restored } = {}) => {
  if (t.kind === 'video' && !restored && state.settings.videoFrom === 'auto') setVideoMode(true);
});
const videoOn = () => document.body.classList.contains('video-mode');
const videoFull = () => document.body.classList.contains('video-full');
let fromCover = false; // the panel showed the cover, which is the video now: it comes back afterwards
/** The video takes the place of the page, with the song panel (lyrics or queue) beside it. */
export function setVideoMode(on) {
  if (on && (!player.current() || player.isLocal())) { toast(say('Mode video hanya untuk lagu dari YouTube Music.')); return; }
  if (on === videoOn()) return;
  setVideoFull(false);
  const body = document.body.classList, before = $('#media').getBoundingClientRect();
  if (on) {
    body.add('video-mode');
    body.toggle('paused-video', !player.playing);
    fromCover = tab === 'song';
    if (fromCover) setTab('lyrics');
  } else {
    unsettle();
    if (fromCover) setTab('song');
    body.remove('video-mode');
    if (state.settings.npTab !== tab) setSetting('npTab', tab);
  }
  $('#videoHead').hidden = !on;
  if (!moves()) return;
  glideMedia(before);
  for (const n of on ? [$('#videoHead')] : [$('#side'), $('#view')]) n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 340, easing: 'ease-out' });
}

/** Only the video, on the whole screen; the header and the player bar leave while nobody moves. */
let unrest = null;
export function setVideoFull(on) {
  if (on === videoFull() || (on && !videoOn())) return;
  document.body.classList.toggle('video-full', on);
  emit('videoFull', on);
  const b = $('.vh-full'), label = on ? say('Keluar dari layar penuh') : say('Layar penuh');
  b.replaceChildren(icon(on ? 'unfull' : 'full'));
  b.title = label;
  b.setAttribute('aria-label', label);
  unrest?.();
  unrest = on ? restClass(document.body, 'video-idle', () => !player.playing || document.querySelector('body > .popover, body > .menu, .overlay, #bar:hover, #videoHead :focus-visible, #bar :focus-visible')) : null;
  api.app.fullscreen(on);
}
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !videoOn() || document.querySelector('body > .popover:not([inert]), body > .menu, .overlay, #ambient, .recap')) return;
  if (videoFull()) setVideoFull(false); else setVideoMode(false);
});
// A page was opened: it needs the place the video is in.
on('go', () => setVideoMode(false));
// A song from the PC has no video: leave video mode when one starts.
on('track', () => { if (player.isLocal()) setVideoMode(false); });
// The cover, out of focus, stands in while a new video loads and YouTube still shows its own buttons over it.
let settling = 0;
function unsettle() { clearInterval(settling); document.body.classList.remove('video-settling'); }
on('track', () => {
  if (!videoOn()) return;
  unsettle();
  document.body.classList.add('video-settling');
  const from = player.time(), t0 = performance.now();
  settling = setInterval(() => { if (player.time() > from + 2.8 || performance.now() - t0 > 12000) unsettle(); }, 200);
});

/** Ambient mode borrows the lyrics; this puts them back into the panel. */
export function lyricsHome() {
  moveLyrics($('#npPanel'));
  $('#npPanel').prepend($('#lyrics'));
  $('#lyrics').hidden = tab !== 'lyrics';
}
