// The Cari page: a search field, your past searches, and places and moods to browse.
// Result filters appear once there is something to filter.
import { state, save } from './state.js';
import { el, icon, iconBtn, debounce, fill } from './ui.js';
import { registerPage, head, section, go, card, trackList } from './views.js';
import { songsOf, matches } from './groups.js';
import { fan } from './library.js';
import { moodTiles } from './home.js';
import { offline, checkNet } from './net.js';
import { slideLens } from './glasstabs.js';
import { moves, GLIDE } from './motion.js';
import { say } from './i18n.js';

const api = window.api;
const FILTERS = [['song', say('Lagu')], ['video', say('Video##many')], ['album', say('Album##many')], ['artist', say('Artis##many')], ['playlist', say('Playlist##many')], ['podcast', say('Podcast##many')]];
let last = { q: '', type: 'song', results: null }; // results: { items, versions } — versions: covers, karaoke and the like

registerPage('search', () => {
  const filters = FILTERS;
  const input = el('input', { type: 'search', placeholder: say('Lagu, artis, album, atau podcast'), value: last.q, attrs: { 'aria-label': say('Cari') }, autocomplete: 'off' });
  const sugg = el('div.suggest.menu-look', { hidden: true });
  const results = el('div');
  const chips = el('div.chips', { style: 'margin-top:14px' });
  const cancel = el('button.link.search-cancel', { textContent: say('Batal'), on: { click: () => { input.value = ''; last = { ...last, q: '', results: null }; token++; showBrowse(); input.blur(); } } });
  let lens = null;
  const btns = filters.map(([k, label], i) => el('button.chip' + (k === last.type ? '.on' : ''), {
    textContent: label, on: { click: () => {
      if (last.type === k) return;
      last.type = k;
      btns.forEach((b, j) => b.classList.toggle('on', j === i));
      lens?.to(btns[i], true);
      run();
    } },
  }));
  chips.append(...btns);
  lens = slideLens(chips, 'x');

  let token = 0;
  const run = async () => {
    const q = input.value.trim();
    sugg.hidden = true;
    if (!q) { showBrowse(); return; }
    last.q = q;
    state.searches = [q, ...state.searches.filter(s => s !== q)].slice(0, 12); save('searches');
    const my = ++token;
    if (offline()) { last.results = null; showResults(songsOf('all').filter(t => matches(t, q.toLowerCase())).slice(0, 100)); return; } // the songs on this PC
    searching(true);
    fill(results, el('div.skeleton', { attrs: { role: 'status', 'aria-label': say('Mencari') } }, ...Array.from({ length: 8 }, () => el('div.sk-row', {}, el('i'), el('span', {}, el('i'), el('i'))))));
    try {
      const found = last.type === 'song' ? await api.yt.songs(q).then(r => ({ items: r.songs, versions: r.versions })) : { items: await api.yt.search(q, last.type), versions: [] };
      if (my !== token) return;
      last.results = found;
      showResults(found.items, found.versions);
    } catch {
      checkNet();
      if (my === token) fill(results, el('p.empty', { textContent: say('Pencarian gagal. Periksa koneksi internet lalu coba lagi.') }));
    }
  };
  const searching = on => { chips.hidden = !on || offline(); cancel.hidden = !on; if (on) requestAnimationFrame(() => lens?.sync(false)); };
  const showResults = (items, versions = []) => {
    searching(true);
    const tracks = items.filter(i => i.type === 'track'), others = items.filter(i => i.type !== 'track');
    fill(results,
      !items.length ? el('p.empty', { textContent: say`Tidak ada hasil untuk "${last.q}". Coba kata lain.` }) : null,
      others.length ? el('div.grid-cards', { style: 'margin-top:18px' }, ...others.map(card)) : null,
      tracks.length ? el('div', { style: 'margin-top:14px' }, trackList(tracks, { source: say`Pencarian "${last.q}"` })) : null,
      versions.length ? section(say('Cover, remix, dan judul yang sama')) : null,
      versions.length ? trackList(versions, { source: say`Pencarian "${last.q}"` }) : null);
    if (moves()) results.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: GLIDE });
  };

  const forget = (pill, s) => {
    state.searches = state.searches.filter(x => x !== s); save('searches');
    const done = () => { if (state.searches.length) pill.remove(); else showBrowse(); };
    if (!moves()) { done(); return; }
    pill.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.8)' }], { duration: 180, easing: 'ease-in', fill: 'forwards' }).finished.then(done);
  };
  const place = (label, color, art, page) => el('button.tile.pic', { style: `--c:${color}`, on: { click: () => go(page) } }, el('strong', { textContent: label }), art);
  const showBrowse = () => {
    searching(false);
    fill(results,
      state.searches.length ? section(say('Pencarian kamu'), null, el('button.link', { textContent: say('Hapus semua'), on: { click: () => { state.searches = []; save('searches'); showBrowse(); } } })) : null,
      state.searches.length ? el('div.past-row', {}, ...state.searches.map(s => {
        const pill = el('span.past-pill', {}, el('button.past-q', { title: s, on: { click: () => { input.value = s; run(); } } }, icon('clock', { size: 16 }), el('span', { textContent: s })),
          iconBtn('x', say`Hapus pencarian ${s}`, () => forget(pill, s), { size: 14 }));
        return pill;
      })) : null,
      section(say('Jelajahi')),
      el('div.tiles.two', {}, place(say('Yang sudah kamu dengar'), '#2a63b8', fan(songsOf('history'), 'clock'), 'history'),
        offline() ? null : place(say('Podcast##many'), '#6d3fc0', fan(state.podcasts, 'podcast'), 'podcasts')),
      offline() ? null : section(say('Suasana dan gaya musik')),
      offline() ? null : moodTiles());
  };

  let sel = -1;
  const suggest = debounce(async () => {
    const q = input.value.trim();
    if (!q || offline() || q === last.q || document.activeElement !== input) { sugg.hidden = true; return; }
    try {
      const list = await api.yt.suggest(q);
      if (input.value.trim() !== q || document.activeElement !== input) return;
      sel = -1;
      sugg.replaceChildren(...list.map(s => el('button', { on: { mousedown: e => { e.preventDefault(); input.value = s; run(); } } }, icon('search', { size: 16 }), s)));
      sugg.hidden = !list.length;
    } catch { sugg.hidden = true; }
  }, 220);
  input.addEventListener('input', () => { if (!input.value.trim()) { token++; last.q = ''; last.results = null; showBrowse(); } suggest(); });
  input.addEventListener('blur', () => setTimeout(() => { sugg.hidden = true; }, 150));
  input.addEventListener('keydown', e => {
    const opts = [...sugg.querySelectorAll('button')];
    if (e.key === 'ArrowDown' && opts.length) { e.preventDefault(); sel = (sel + 1) % opts.length; }
    else if (e.key === 'ArrowUp' && opts.length) { e.preventDefault(); sel = (sel - 1 + opts.length) % opts.length; }
    else if (e.key === 'Enter') { e.preventDefault(); if (sel >= 0 && !sugg.hidden) input.value = opts[sel].textContent; run(); return; }
    else return;
    opts.forEach((b, i) => b.classList.toggle('sel', i === sel));
  });

  if (last.q && offline()) run(); else if (last.results && last.q) showResults(last.results.items, last.results.versions); else if (last.q) run(); else showBrowse();
  setTimeout(() => input.focus({ preventScroll: true }), 30);
  return [head(say('Cari')), el('div.search-top', {}, el('div.searchbox', {}, icon('search'), input), cancel, sugg), chips, results];
});
