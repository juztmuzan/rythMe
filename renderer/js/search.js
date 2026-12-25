// The Cari page: a search field, colour tiles to browse, and your past searches.
// Result filters appear once there is something to filter.
import { state, save } from './state.js';
import { el, icon, iconBtn, debounce, fill } from './ui.js';
import { registerPage, head, section, go, card, trackList } from './views.js';
import { songsOf, matches } from './groups.js';
import { offline, checkNet } from './net.js';
import { slideLens } from './glasstabs.js';
import { moves, GLIDE } from './motion.js';
import { say } from './i18n.js';

const api = window.api;
const FILTERS = [['song', say('Lagu')], ['video', say('Video##many')], ['album', say('Album##many')], ['artist', say('Artis##many')], ['playlist', say('Playlist##many')], ['podcast', say('Podcast##many')]];
const BROWSE = [ // label, colour, icon, where to, from the internet
  [say('Suasana dan gaya musik'), '#2f7d4f', 'palette', () => go('moods'), true],
  [say('Podcast##many'), '#6d3fc0', 'podcast', () => go('podcasts'), true],
  [say('Yang sudah kamu dengar'), '#2a63b8', 'clock', () => go('history')],
];
let last = { q: '', type: 'song', results: null };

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
      const items = await api.yt.search(q, last.type);
      if (my !== token) return;
      last.results = items;
      showResults(items);
    } catch {
      checkNet();
      if (my === token) fill(results, el('p.empty', { textContent: say('Pencarian gagal. Periksa koneksi internet lalu coba lagi.') }));
    }
  };
  const searching = on => { chips.hidden = !on || offline(); cancel.hidden = !on; if (on) requestAnimationFrame(() => lens?.sync(false)); };
  const showResults = items => {
    searching(true);
    const tracks = items.filter(i => i.type === 'track'), others = items.filter(i => i.type !== 'track');
    fill(results,
      !items.length ? el('p.empty', { textContent: say`Tidak ada hasil untuk "${last.q}". Coba kata lain.` }) : null,
      others.length ? el('div.grid-cards', { style: 'margin-top:18px' }, ...others.map(card)) : null,
      tracks.length ? el('div', { style: 'margin-top:14px' }, trackList(tracks, { source: say`Pencarian "${last.q}"` })) : null);
    if (moves()) results.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: GLIDE });
  };

  const forget = (row, s) => {
    state.searches = state.searches.filter(x => x !== s); save('searches');
    const done = () => { if (state.searches.length) row.remove(); else showBrowse(); };
    if (!moves()) { done(); return; }
    row.style.overflow = 'hidden';
    row.animate([{ height: `${row.offsetHeight}px`, opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(-60px)', offset: .55 }, { height: '0px', opacity: 0, transform: 'translateX(-60px)' }], { duration: 300, easing: 'ease-in-out', fill: 'forwards' }).finished.then(done);
  };
  const showBrowse = () => {
    searching(false);
    fill(results,
      section(say('Jelajahi')),
      el('div.tiles.three', {}, ...BROWSE.filter(b => !b[4] || !offline()).map(([label, color, ic, go]) => el('button.tile', { style: `--c:${color}`, on: { click: go } }, el('strong', { textContent: label }), icon(ic, { size: 74 })))),
      state.searches.length ? section(say('Pencarian kamu'), null, el('button.link', { textContent: say('Hapus semua'), on: { click: () => { state.searches = []; save('searches'); showBrowse(); } } })) : null,
      state.searches.length ? el('div.surface.rows', {}, ...state.searches.map(s => {
        const row = el('div.past-row', {}, el('button.past-q', { on: { click: () => { input.value = s; run(); } } }, icon('clock', { size: 18 }), el('span', { textContent: s })),
          iconBtn('x', say`Hapus pencarian ${s}`, () => forget(row, s), { size: 16 }));
        return row;
      })) : null);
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

  if (last.q && offline()) run(); else if (last.results && last.q) showResults(last.results); else if (last.q) run(); else showBrowse();
  setTimeout(() => input.focus({ preventScroll: true }), 30);
  return [head(say('Cari')), el('div.search-top', {}, el('div.searchbox', {}, icon('search'), input), cancel, sugg), chips, results];
});
