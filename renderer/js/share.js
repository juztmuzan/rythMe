// Lyric studio ("Bagikan lirik"): pick lines, choose a look, and send them as an image or
// as a video in which the words light up with the song. The drawing is in lyriccard.js.
import { state } from './state.js';
import { player, seek, play, pause } from './player.js';
import { lyr } from './lyrics.js';
import { el, icon, iconBtn, segmented, slider, toggle, toast, clamp, playIcon, setPlayIcon } from './ui.js';
import { SHAPES, lyricPainter, groundColors, inkColors } from './lyriccard.js';
import { studio, group, tiles, swatches, shapePic, fontPicker, fontOf, loadFont, loadArt, palette, newCanvas, savePng, copyPng, recordVideo, slug, clock } from './studio.js';
import { say } from './i18n.js';

const MAX_LINES = 8, MAX_SECONDS = 30;
const DEFAULTS = { look: 'sorot', shape: 'story', ground: 'kabut', base: null, font: 'Plus Jakarta Sans', weight: 700, align: 'left', ink: null, fill: 1, cardVolume: true, volume: 1 };
const LOOKS = [['sorot', say('Sorot')], ['kutipan', say('Kutipan')], ['selotip', say('Selotip')], ['pemutar', say('Pemutar')]];
const GROUNDS = [['kabut', say('Kabut')], ['sampul', say('Sampul')], ['bening', say('Bening')], ['warna', say('Warna')], ['dua', say('Dua warna')]];
const SHAPE_NAMES = [['story', say('Status')], ['feed', say('Postingan')], ['square', say('Kotak')], ['wide', say('Mendatar')]];
let kept = { ...DEFAULTS }; // the last look, for the next song

export async function openShare() {
  const t = player.current();
  if (!t) { toast(say('Putar lagu dulu.')); return; }
  const synced = lyr.data.synced.filter(l => l.text?.trim());
  const lines = synced.length ? synced : lyr.data.plain.split('\n').map(s => s.trim()).filter(Boolean).map(text => ({ text }));
  if (!lines.length) { toast(say('Lagu ini belum punya lirik untuk dibagikan.')); return; }

  const now0 = Math.max(0, lines.findIndex(l => l.text === lyr.currentText));
  const o = { ...kept };
  let picked = [now0, now0 + 1].filter(i => i < lines.length);
  let focus = 0, from = null, long = null; // null: follows the chosen lines
  const art = await loadArt(t.thumb), pal = palette(art);
  await Promise.all([loadFont('Plus Jakarta Sans'), loadFont(o.font), document.fonts.load("650 40px 'Plus Jakarta Sans'")]);

  const offset = () => state.lyricOffset[t.id] ?? 0;
  /** The part of the song a video shows, in the time of the lyrics. */
  const clip = () => {
    const a = lines[picked[0]], b = lines[picked.at(-1)];
    const start = from ?? Math.max(0, (a?.time ?? 0) - .8);
    const own = Math.max(3, (b?.end ?? (b?.time ?? 0) + 4) + .6 - start);
    return { start, seconds: Math.min(MAX_SECONDS, long ?? own) };
  };

  // ---- Preview
  const canvas = el('canvas.ed-canvas', { attrs: { role: 'img', 'aria-label': say('Pratinjau') } }), g = canvas.getContext('2d');
  let painter = null, at = null, playing = false, recording = false, frame = 0; // at: moment shown, null for the still
  const make = (more = {}, scale = 1) => lyricPainter({ o: { ...o, ...more, focus }, t, lines, picked, art, pal, scale, seconds: clip().seconds });
  const paint = () => { frame = 0; if (!painter) { painter = make(); if (canvas.width !== painter.W || canvas.height !== painter.H) { canvas.width = painter.W; canvas.height = painter.H; } } painter.draw(g, at); };
  const redraw = () => { painter = null; if (!recording && !frame) frame = requestAnimationFrame(paint); };

  const pp = playIcon(false, 18), playBtn = el('button.ibtn.round', { attrs: { 'aria-label': say('Putar pratinjau') }, title: say('Putar pratinjau'), on: { click: () => (playing ? stop() : start()) } }, pp);
  const seekBar = el('input', { type: 'range', min: 0, max: 1000, step: 1, value: 0, attrs: { 'aria-label': say('Waktu') }, on: { input: e => { stop(); const c = clip(); at = c.start + c.seconds * e.target.value / 1000; showTime(); if (!frame) frame = requestAnimationFrame(paint); } } });
  const timeText = el('span.ed-time');
  const stillBtn = el('button.pill.ed-still', { on: { click: () => { stop(); at = null; showTime(); redraw(); } } }, icon('image', { size: 15 }), say('Gambar diam'));
  const showTime = () => {
    const c = clip(), p = at == null ? 0 : clamp((at - c.start) / c.seconds, 0, 1);
    seekBar.value = p * 1000; seekBar.style.setProperty('--v', p * 100 + '%');
    timeText.textContent = `${clock(at == null ? 0 : at - c.start)} / ${clock(c.seconds)}`;
    stillBtn.classList.toggle('on', at == null);
  };
  function start() {
    if (recording) return;
    if (player.current() !== t) { toast(say('Lagunya sudah berganti. Buka lagi dari lagu yang ingin dibagikan.')); return; }
    const c = clip();
    seek(Math.max(0, (at != null && at < c.start + c.seconds - .3 ? at : c.start) - offset())); play();
    playing = true; setPlayIcon(pp, true);
    const t0 = performance.now();
    const loop = () => {
      if (!playing || !canvas.isConnected) return;
      if (player.current() !== t) { stop(); return; }
      const c = clip(), now = player.time() + offset();
      if (now >= c.start + c.seconds) { at = c.start + c.seconds; stop(); return; }
      if (performance.now() - t0 > 250 || Math.abs(now - c.start) < 1) { at = Math.max(c.start, now); showTime(); paint(); } // the player needs a moment to jump
      requestAnimationFrame(loop);
    };
    loop();
  }
  function stop() { if (!playing) return; playing = false; setPlayIcon(pp, false); pause(); showTime(); }

  // ---- Tools
  const change = (more, again = false) => { Object.assign(o, more); kept = { ...o }; redraw(); if (again) s.refresh(); };
  /** A small live drawing of the card with one thing changed. */
  const mini = more => { const p = make(more, .17), c = newCanvas(p.W, p.H); p.draw(c.getContext('2d'), null); return c; };

  const tools = {
    baris() {
      const list = el('div.ed-lines', { attrs: { role: 'listbox', 'aria-multiselectable': 'true', 'aria-label': say('Baris lirik') } });
      const count = el('span.ed-count');
      const focusBox = el('div');
      const sync = () => {
        [...list.children].forEach((b, i) => { const n = picked.indexOf(i); b.classList.toggle('on', n >= 0); b.setAttribute('aria-selected', String(n >= 0)); });
        count.textContent = say`${picked.length} dari ${MAX_LINES} baris`;
        focusBox.replaceChildren(...(picked.length > 1 && (o.look === 'sorot' || o.look === 'pemutar')
          ? [group(say('Baris yang menyala di gambar'), segmented(picked.map((_, i) => [i, String(i + 1)]), focus, v => { focus = v; redraw(); }))] : []));
      };
      list.append(...lines.map((l, i) => el('button.ed-line', { attrs: { role: 'option' }, on: { click: () => {
        if (picked.includes(i)) { if (picked.length === 1) return; picked = picked.filter(x => x !== i); }
        else if (picked.length >= MAX_LINES) { toast(say('Paling banyak 8 baris.')); return; }
        else picked = [...picked, i].sort((a, b) => a - b);
        focus = Math.min(focus, picked.length - 1); from = long = null; at = null; stop(); sync(); showTime(); redraw();
      } } }, el('span.ed-dot', {}, icon('check', { size: 12 })), el('span', { textContent: l.text }), l.time != null ? el('small', { textContent: clock(l.time) }) : null)));
      sync();
      requestAnimationFrame(() => { const on = list.querySelector('.on'); if (on) list.scrollTop = on.offsetTop - list.clientHeight / 3; });
      return [el('div.ed-row', {}, el('p.ed-hint', { textContent: say('Pilih baris yang mau dibagikan.') }), count), list, focusBox];
    },
    tampilan: () => [
      tiles(LOOKS.map(([v, n]) => [v, n, mini({ look: v })]), o.look, v => change({ look: v }, true), { cls: 'two', label: say('Tampilan') }),
      o.look === 'pemutar' ? toggle(say('Bilah volume'), o.cardVolume, v => change({ cardVolume: v })) : null,
    ],
    bentuk: () => [tiles(SHAPE_NAMES.map(([v, n]) => [v, `${n} · ${{ story: '9:16', feed: '4:5', square: '1:1', wide: '16:9' }[v]}`, shapePic(...SHAPES[v])]), o.shape, v => change({ shape: v }), { cls: 'plain', label: say('Bentuk') })],
    warna: () => [
      group(say('Latar'), tiles(GROUNDS.map(([v, n]) => [v, n, mini({ ground: v })]), o.ground, v => change({ ground: v }, true), { cls: 'three', label: say('Latar') })),
      o.ground === 'warna' || o.ground === 'dua' ? group(say('Warna latar'), swatches(groundColors(pal), o.base, v => change({ base: v }), { auto: say('Sampul') })) : null,
      group(say('Warna tulisan'), swatches(inkColors(pal), o.ink, v => change({ ink: v }), { auto: say('Otomatis') })),
    ],
    teks: () => {
      const f = fontOf(o.font);
      return [
        group(say('Letak'), segmented([['left', say('Awal')], ['center', say('Tengah')], ['right', say('Akhir')]], o.align, v => change({ align: v }))),
        f.min < f.max ? slider(say('Ketebalan'), { min: f.min, max: f.max, step: 50, value: clamp(o.weight, f.min, f.max), onInput: v => change({ weight: v }) }) : null,
        o.look !== 'selotip' ? slider(say('Kata menyala'), { min: 0, max: 1, step: .01, value: o.fill, format: v => `${Math.round(v * 100)}%`, onInput: v => change({ fill: v }) }) : null,
        ...fontPicker(o.font, v => change({ font: v }, true)),
      ];
    },
    potongan: () => {
      const c = clip(), end = Math.max(c.start + 3, (t.duration || (lines.at(-1).end ?? lines.at(-1).time + 5)) - 3);
      return [
        el('p.ed-hint', { textContent: say('Bagian lagu yang masuk ke video.') }),
        slider(say('Mulai'), { min: 0, max: Math.floor(end), step: .1, value: c.start, format: clock, onInput: v => { from = v; long ??= c.seconds; at = v; stop(); showTime(); redraw(); } }),
        slider(say('Panjang'), { min: 3, max: MAX_SECONDS, step: .5, value: c.seconds, format: v => say`${Math.round(v)} dtk`, onInput: v => { from ??= c.start; long = v; stop(); showTime(); redraw(); } }),
        slider(say('Volume'), { min: 0, max: 1, step: .01, value: o.volume, format: v => `${Math.round(v * 100)}%`, onInput: v => change({ volume: v }) }),
        from != null || long != null ? el('button.pill', { textContent: say('Ikuti baris yang dipilih'), on: { click: () => { from = long = at = null; showTime(); redraw(); s.refresh(); } } }) : null,
      ];
    },
  };

  const text = () => `${picked.map(i => lines[i].text).join('\n')}\n\n${t.title} · ${t.artist}`;
  const saveImage = () => { stop(); paint(); return savePng(canvas, say`lirik-${slug(t.title)}`); };
  async function saveVideo() {
    if (recording) return;
    if (player.current() !== t) { toast(say('Lagunya sudah berganti. Buka lagi dari lagu yang ingin dibagikan.')); return; }
    stop(); recording = true; canvas.closest('.ed').classList.add('recording');
    const c = clip(), before = at;
    painter = make(); canvas.width = painter.W; canvas.height = painter.H; painter.draw(g, c.start);
    try {
      await recordVideo({
        canvas, seconds: c.seconds + 2, volume: o.volume, name: say`lirik-${slug(t.title)}`, message: say('Video disimpan. Siap dikirim ke Status WA atau Instagram Story.'),
        prepare: async () => { seek(Math.max(0, c.start - offset())); play(); await new Promise(r => setTimeout(r, 700)); },
        draw: () => { const now = player.time() + offset(); if (now >= c.start + c.seconds || player.current() !== t) return false; at = now; showTime(); painter.draw(g, now); },
        onProgress: (p, label, cancel) => s.busy(p == null ? null : p * (c.seconds + 2) / c.seconds, label, cancel),
      });
    } catch (e) { s.busy(null); toast(say('Video gagal dibuat: ') + e.message); }
    recording = false; at = before; canvas.closest('.ed')?.classList.remove('recording'); showTime(); redraw();
  }

  const s = studio(say('Bagikan lirik'), {
    stage: el('div.ed-frame', {}, canvas),
    bar: synced.length ? [playBtn, seekBar, timeText, stillBtn] : [],
    tools: [['baris', 'lyrics', say('Baris'), tools.baris], ['tampilan', 'sparkles', say('Tampilan##kartu'), tools.tampilan], ['bentuk', 'resize', say('Bentuk'), tools.bentuk],
      ['warna', 'palette', say('Warna'), tools.warna], ['teks', 'text', say('Teks'), tools.teks], ...(synced.length ? [['potongan', 'crop', say('Potongan'), tools.potongan]] : [])],
    actions: [
      iconBtn('undo', say('Kembalikan tampilan awal'), () => { Object.assign(o, DEFAULTS); from = long = at = null; change({}, true); showTime(); }, { cls: 'round' }),
      iconBtn('copy', say('Salin gambar'), () => { stop(); paint(); copyPng(canvas); }, { cls: 'round' }),
      iconBtn('text', say('Salin sebagai teks'), async () => { await navigator.clipboard.writeText(text()); toast(say('Lirik disalin.')); }, { cls: 'round' }),
      el('button.pill', { on: { click: saveImage } }, icon('image', { size: 17 }), say('Simpan gambar')),
      synced.length ? el('button.pill.primary', { on: { click: saveVideo } }, icon('video', { size: 17 }), say('Buat video')) : null,
    ],
    onClose: () => { if (playing) { playing = false; } },
  });
  showTime(); redraw();
}
