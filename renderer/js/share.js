// Lyric studio ("Bagikan lirik"): pick lines, choose a look, and send them as an image or
// as a video in which the words light up with the song. The drawing is in lyriccard.js.
import { state } from './state.js';
import { player, seek, play, pause } from './player.js';
import { lyr } from './lyrics.js';
import { reffSpans } from './reff.mjs';
import { el, icon, iconBtn, segmented, slider, toggle, toast, clamp, loadImage, playIcon, setPlayIcon } from './ui.js';
import { SHAPES, lyricPainter, groundColors, inkColors } from './lyriccard.js';
import { studio, history, group, tiles, FONT_GROUPS, swatches, shapePic, fontPicker, fontOf, loadFont, loadArt, palette, newCanvas, hex, savePng, copyPng, recordVideo, slug, clock } from './studio.js';
import { say } from './i18n.js';

const MAX_LINES = 8, MAX_SECONDS = 30;
const DEFAULTS = { look: 'sorot', shape: 'story', ground: 'kabut', base: null, font: 'Plus Jakarta Sans', weight: 700, size: 1, align: 'left', ink: null, fill: 1, cardVolume: true, volume: 1, pill: true, brand: false, latin: false, translate: false, dim: .4, blur: 0, x: 0, y: 0 };
const LOOKS = [['sorot', say('Sorot')], ['kutipan', say('Kutipan')], ['selotip', say('Selotip')], ['pemutar', say('Pemutar')], ['piringan', say('Piringan')], ['kata', say('Kata besar')]];
const GROUNDS = [['kabut', say('Kabut')], ['sampul', say('Sampul')], ['bening', say('Bening')], ['warna', say('Warna')], ['dua', say('Dua warna')], ['foto', say('Foto sendiri')]];
const SHAPE_NAMES = [['story', say('Status')], ['feed', say('Postingan')], ['square', say('Kotak')], ['wide', say('Mendatar')]];
let kept = { ...DEFAULTS }, photo = null; // the last look, for the next song; photo: the user's own background
const any = list => list[Math.floor(Math.random() * list.length)];

export async function openShare() {
  const t = player.current();
  if (!t) { toast(say('Putar lagu dulu.')); return; }
  const synced = lyr.data.synced.filter(l => l.text?.trim());
  const lines = synced.length ? synced : lyr.data.plain.split('\n').map(s => s.trim()).filter(Boolean).map(text => ({ text }));
  if (!lines.length) { toast(say('Lagu ini belum punya lirik untuk dibagikan.')); return; }

  const now0 = Math.max(0, lines.findIndex(l => l.text === lyr.currentText));
  const o = { ...kept };
  if (o.ground === 'foto' && !photo) o.ground = 'kabut';
  let picked = [now0, now0 + 1].filter(i => i < lines.length);
  let focus = 0, from = null, long = null; // null: follows the chosen lines
  const art = await loadArt(t.thumb), pal = palette(art), small = { latin: null, translate: null }; // small: the texts under the lines, once they are asked for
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
  const make = (more = {}, scale = 1) => {
    const under = ['latin', 'translate'].filter(k => o[k] && small[k]);
    const own = under.length ? lines.map((l, i) => { const sub = under.map(k => small[k][i]?.trim()).filter(s => s && s !== l.text.trim()); return sub.length ? { ...l, sub } : l; }) : lines;
    return lyricPainter({ o: { ...o, ...more, focus }, t, lines: own, picked, art, photo, pal, scale, seconds: clip().seconds });
  };
  const paint = () => { frame = 0; if (!painter) { painter = make(); if (canvas.width !== painter.W || canvas.height !== painter.H) { canvas.width = painter.W; canvas.height = painter.H; } } painter.draw(g, at); };
  const redraw = () => { painter = null; if (!recording && !frame) frame = requestAnimationFrame(paint); steps?.step(); };
  let steps = null;

  const pp = playIcon(false, 18), playBtn = el('button.ibtn.round', { attrs: { 'aria-label': say('Putar pratinjau') }, title: say('Putar pratinjau'), on: { click: () => (playing ? stop() : start()) } }, pp);
  const timeBox = el('div.ed-timebox');
  const seekBar = el('input', { type: 'range', min: 0, max: 1000, step: 1, value: 0, attrs: { 'aria-label': say('Waktu') }, on: { input: e => { stop(); const c = clip(); at = c.start + c.seconds * e.target.value / 1000; showTime(); if (!frame) frame = requestAnimationFrame(paint); } } });
  const timeText = el('span.ed-time');
  // What is on the stage: the picture, or the video with its time.
  const asStill = () => { stop(); at = null; showTime(); if (!frame) frame = requestAnimationFrame(paint); };
  const modeBar = segmented([['gambar', say('Gambar')], ['video', 'Video']], 'gambar', v => { if (v === 'gambar') asStill(); else { at = clip().start; showTime(); start(); } });
  const showTime = () => {
    const c = clip(), p = at == null ? 0 : clamp((at - c.start) / c.seconds, 0, 1);
    seekBar.value = p * 1000; seekBar.style.setProperty('--v', p * 100 + '%');
    timeText.textContent = `${clock(at == null ? 0 : at - c.start)} / ${clock(c.seconds)}`;
    modeBar.show(at == null ? 'gambar' : 'video');
    timeBox.classList.toggle('off', at == null); timeBox.inert = at == null;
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

  timeBox.append(playBtn, seekBar, timeText);

  // ---- Tools
  /** Readings and translations come when they are asked for, for all lines at once. */
  async function fetchSmall(k) {
    if (small[k]) return true;
    try {
      const texts = lines.map(l => l.text);
      small[k] = k === 'latin' ? await window.api.lyrics.romanize(texts) : await window.api.lyrics.translate(texts, state.settings.translateTo);
      return true;
    } catch { toast(k === 'latin' ? say('Huruf Latin tidak tersedia saat ini.') : say('Terjemahan tidak tersedia saat ini.')); return false; }
  }
  if (o.latin || o.translate) Promise.all(['latin', 'translate'].filter(k => o[k]).map(fetchSmall)).then(redraw);
  const under = k => async v => { change({ [k]: v }); if (v && !await fetchSmall(k)) { change({ [k]: false }, true); return; } redraw(); };
  const choose = list => { picked = list.slice(0, MAX_LINES); focus = 0; from = long = null; asStill(); redraw(); s.refresh(); };
  const reffLines = () => { const r = synced.length ? reffSpans(synced)[0] : null; return r ? lines.map((l, i) => i).filter(i => lines[i].time >= r.start - .05 && lines[i].time < r.end - .05) : []; };
  // The user's own photo as the background: it can be dragged on the card.
  const photoInput = el('input', { type: 'file', accept: 'image/*', hidden: true, on: { change: async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { photo = await loadImage(URL.createObjectURL(f)); } catch { toast(say('Berkas itu tidak bisa dibuka.')); return; }
    change({ ground: 'foto', x: 0, y: 0 }, true);
  } } });
  canvas.addEventListener('pointerdown', e => {
    if (o.ground !== 'foto' || !photo || recording || e.button) return;
    e.preventDefault();
    const k = Math.max(canvas.width / photo.width, canvas.height / photo.height), r = canvas.getBoundingClientRect(), to = canvas.width / r.width, was = { x: o.x, y: o.y, X: e.clientX, Y: e.clientY };
    const room = [(photo.width * k - canvas.width) / 2, (photo.height * k - canvas.height) / 2];
    const go = ev => change({ x: room[0] > 1 ? clamp(was.x + (ev.clientX - was.X) * to / room[0], -1, 1) : 0, y: room[1] > 1 ? clamp(was.y + (ev.clientY - was.Y) * to / room[1], -1, 1) : 0 });
    const end = () => { removeEventListener('pointermove', go); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); };
    addEventListener('pointermove', go); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  });
  const change = (more, again = false) => { Object.assign(o, more); kept = { ...o }; redraw(); if (again) s.refresh(); };
  /** A small live drawing of the card with one thing changed. */
  let lastLine = null; // for Shift+click
  const mini = more => { const p = make(more, .17), c = newCanvas(p.W, p.H); p.draw(c.getContext('2d'), null); return c; };

  const tools = {
    baris() {
      const list = el('div.ed-lines', { attrs: { role: 'listbox', 'aria-multiselectable': 'true', 'aria-label': say('Baris lirik') } });
      const count = el('span.ed-count');
      const focusBox = el('div');
      const sync = () => {
        [...list.children].forEach((b, i) => { const n = picked.indexOf(i); b.classList.toggle('on', n >= 0); b.setAttribute('aria-selected', String(n >= 0)); });
        count.textContent = say`${picked.length} dari ${MAX_LINES} baris`;
        focusBox.replaceChildren(...(picked.length > 1 && ['sorot', 'pemutar', 'piringan', 'kata'].includes(o.look)
          ? [group(o.look === 'kata' ? say('Baris di gambar') : say('Baris yang menyala di gambar'), segmented(picked.map((_, i) => [i, String(i + 1)]), focus, v => { focus = v; redraw(); }))] : []));
      };
      list.append(...lines.map((l, i) => el('button.ed-line', { attrs: { role: 'option' }, on: { click: e => {
        const reach = e.shiftKey && lastLine != null ? lines.map((_, k) => k).slice(Math.min(i, lastLine), Math.max(i, lastLine) + 1) : null;
        lastLine = i;
        if (reach) { if (reach.length > MAX_LINES) toast(say('Paling banyak 8 baris.')); picked = reach.slice(0, MAX_LINES); }
        else if (picked.includes(i)) { if (picked.length === 1) return; picked = picked.filter(x => x !== i); }
        else if (picked.length >= MAX_LINES) { toast(say('Paling banyak 8 baris.')); return; }
        else picked = [...picked, i].sort((a, b) => a - b);
        focus = Math.min(focus, picked.length - 1); from = long = null; asStill(); sync(); redraw();
      } } }, el('span.ed-dot', {}, icon('check', { size: 12 })), el('span', { textContent: l.text }), l.time != null ? el('small', { textContent: clock(l.time) }) : null)));
      sync();
      requestAnimationFrame(() => { const on = list.querySelector('.on'); if (on) list.scrollTop = on.offsetTop - list.clientHeight / 3; });
      const reff = reffLines(), quick = (ic, label, run) => el('button.pill.small', { on: { click: run } }, icon(ic, { size: 14 }), label);
      return [
        el('div.ed-row', {}, el('div.ed-buttons', {},
          synced.length ? quick('wave', say('Yang dinyanyikan'), () => { const i = Math.max(0, lines.findLastIndex(l => l.time <= player.time() + offset())); choose([i, i + 1].filter(i => i < lines.length)); }) : null,
          reff.length ? quick('sparkles', 'Reff', () => choose(reff)) : null), count),
        list, focusBox,
        group(say('Di bawah tiap baris'), toggle(say('Huruf Latin'), o.latin, under('latin')), toggle(say('Terjemahan'), o.translate, under('translate'))),
      ];
    },
    tampilan: () => [
      el('button.pill.full', { on: { click: async () => {
        const font = any(FONT_GROUPS.flatMap(([, list]) => list)).name, ground = any(GROUNDS.slice(0, 5))[0];
        await loadFont(font);
        change({ look: any(LOOKS.filter(l => l[0] !== o.look))[0], ground, base: ground === 'warna' || ground === 'dua' ? any([null, ...groundColors(pal).map(hex)]) : null, ink: null, font, weight: any([500, 600, 700, 800]), align: any(['left', 'left', 'center', 'right']) }, true);
      } } }, icon('shuffle', { size: 17 }), say('Acak desain')),
      tiles(LOOKS.map(([v, n]) => [v, n, mini({ look: v })]), o.look, v => change({ look: v }, true), { cls: 'three', label: say('Tampilan') }),
      group(say('Di kartu'),
        o.look === 'pemutar' ? toggle(say('Bilah volume'), o.cardVolume, v => change({ cardVolume: v })) : toggle(say('Judul dan artis'), o.pill, v => change({ pill: v })),
        toggle(say('Nama rythMe'), o.brand, v => change({ brand: v }))),
      el('button.link.reset-look', { textContent: say('Kembalikan tampilan awal'), on: { click: () => { from = long = null; asStill(); change({ ...DEFAULTS }, true); } } }),
    ],
    bentuk: () => [tiles(SHAPE_NAMES.map(([v, n]) => [v, `${n} · ${{ story: '9:16', feed: '4:5', square: '1:1', wide: '16:9' }[v]}`, shapePic(...SHAPES[v])]), o.shape, v => change({ shape: v }), { cls: 'plain', label: say('Bentuk') })],
    warna: () => [
      group(say('Latar'), tiles(GROUNDS.map(([v, n]) => [v, n, v === 'foto' && !photo ? el('span.ed-add', {}, icon('image', { size: 24 })) : mini({ ground: v })]), o.ground, v => (v === 'foto' && !photo ? (photoInput.click(), s.refresh()) : change({ ground: v }, true)), { cls: 'three', label: say('Latar') })),
      o.ground === 'foto' ? group(say('Foto sendiri'),
        slider(say('Redupkan'), { min: 0, max: 1, step: .01, value: o.dim, format: v => `${Math.round(v * 100)}%`, onInput: v => change({ dim: v }) }), slider(say('Kabur'), { min: 0, max: 1, step: .01, value: o.blur, format: v => `${Math.round(v * 100)}%`, onInput: v => change({ blur: v }) }),
        el('button.pill', { on: { click: () => photoInput.click() } }, icon('image', { size: 16 }), say('Ganti foto')), el('p.ed-hint', { textContent: say('Tarik gambar untuk menggeser fotonya.') })) : null,
      o.ground === 'warna' || o.ground === 'dua' ? group(say('Warna latar'), swatches(groundColors(pal), o.base, v => change({ base: v }), { auto: say('Sampul') })) : null,
      group(say('Warna tulisan'), swatches(inkColors(pal), o.ink, v => change({ ink: v }), { auto: say('Otomatis') })),
    ],
    teks: () => {
      const f = fontOf(o.font);
      return [
        group(say('Letak'), segmented([['left', say('Awal')], ['center', say('Tengah')], ['right', say('Akhir')]], o.align, v => change({ align: v }))),
        group('', o.look !== 'pemutar' ? slider(say('Ukuran'), { min: .6, max: 1.4, step: .05, value: o.size, format: v => `${Math.round(v * 100)}%`, onInput: v => change({ size: v }) }) : null,
        f.min < f.max ? slider(say('Ketebalan'), { min: f.min, max: f.max, step: 50, value: clamp(o.weight, f.min, f.max), onInput: v => change({ weight: v }) }) : null,
        o.look !== 'selotip' ? slider(say('Kata menyala'), { min: 0, max: 1, step: .01, value: o.fill, format: v => `${Math.round(v * 100)}%`, onInput: v => change({ fill: v }) }) : null),
        ...fontPicker(o.font, v => change({ font: v }, true)),
      ];
    },
    potongan: () => {
      const c = clip(), end = Math.max(c.start + 3, (t.duration || (lines.at(-1).end ?? lines.at(-1).time + 5)) - 3);
      return [
        el('p.ed-hint', { textContent: say('Bagian lagu yang masuk ke video.') }),
        group('', slider(say('Mulai'), { min: 0, max: Math.floor(end), step: .1, value: c.start, format: clock, onInput: v => { from = v; long ??= c.seconds; at = v; stop(); showTime(); redraw(); } }),
        slider(say('Panjang'), { min: 3, max: MAX_SECONDS, step: .5, value: c.seconds, format: v => say`${Math.round(v)} dtk`, onInput: v => { from ??= c.start; long = v; stop(); showTime(); redraw(); } }),
        slider(say('Volume'), { min: 0, max: 1, step: .01, value: o.volume, format: v => `${Math.round(v * 100)}%`, onInput: v => change({ volume: v }) })),
        from != null || long != null ? el('button.pill', { textContent: say('Ikuti baris yang dipilih'), on: { click: () => { from = long = null; asStill(); redraw(); s.refresh(); } } }) : null,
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

  steps = history(() => JSON.stringify({ o, picked, focus, from, long }), async text => {
    const was = JSON.parse(text); Object.assign(o, was.o); kept = { ...o }; ({ picked, focus, from, long } = was);
    await loadFont(o.font); asStill(); redraw(); s.refresh();
  });
  const s = studio(say('Bagikan lirik'), {
    stage: el('div.ed-frame', {}, canvas), art: t.thumb, steps,
    bar: [synced.length ? modeBar : null, synced.length ? timeBox : el('span.ed-note'), photoInput],
    tools: [['baris', 'lyrics', say('Baris'), tools.baris], ['tampilan', 'sparkles', say('Tampilan##kartu'), tools.tampilan], ['bentuk', 'resize', say('Bentuk'), tools.bentuk],
      ['warna', 'palette', say('Warna'), tools.warna], ['teks', 'text', say('Teks'), tools.teks], ...(synced.length ? [['potongan', 'crop', say('Potongan'), tools.potongan]] : [])],
    actions: [
      iconBtn('copy', say('Salin gambar'), () => { stop(); paint(); copyPng(canvas); }, { cls: 'round' }),
      iconBtn('text', say('Salin sebagai teks'), async () => { await navigator.clipboard.writeText(text()); toast(say('Lirik disalin.')); }, { cls: 'round' }),
      el('button.pill', { on: { click: saveImage } }, icon('image', { size: 17 }), say('Simpan gambar')),
      synced.length ? el('button.pill.primary', { on: { click: saveVideo } }, icon('video', { size: 17 }), say('Simpan video')) : null,
    ],
    onClose: () => { if (playing) { playing = false; } },
  });
  showTime(); redraw();
}
