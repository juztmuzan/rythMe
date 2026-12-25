// What a song's menu opens: its details, its cover, and the pages of its album and artist.
import { offline } from './net.js';
import { state } from './state.js';
import { el, cover, fmt, icon, iconBtn, original, proxied, savedToast, sheet, toast } from './ui.js';
import { findSpotifySong, unmatched } from './player.js';
import { go } from './views.js';
import { libraryGroup } from './groups.js';
import { mb } from './download-ui.js';
import { codecName, kHz, ytCodec } from './quality.js';
import { say } from './i18n.js';

const api = window.api;
const pathOf = t => (t.kind === 'local' ? t.path : state.downloads.get(t.id)?.path) ?? '';

// ---- Lihat info --------------------------------------------------------------------------
const names = v => String(v ?? '').replace(/;\s*/g, ', ');
const isrc = v => names(v).replace(/\b([A-Z]{2})-?([A-Z0-9]{3})-?(\d{2})-?(\d{5})\b/g, '$1-$2-$3-$4');
/** `f`: what is known about the song, `file`: where it lies, if it is on this PC. */
function rows(t, f, file, plays) {
  const a = f.audio ?? {};
  return [
    [say('Judul##lagu'), t.title], [say('Artis'), t.artist], [say('Album'), t.album || f.album], [say('Artis album'), f.album_artist],
    [say('Genre'), names(f.genre)], [say('Komposer'), names(f.composer)], [say('Tanggal'), f.date],
    [say('Trek #'), f.track], [say('Disk #'), f.disc], ['ISRC', isrc(f.isrc)], [say('Label'), names(f.label)], [say('Hak cipta'), f.copyright],
    [say('Format'), file ? file.split('.').pop().toUpperCase() : a.format], [say('Codec'), a.codec && codecName(a)],
    [say('Sample rate'), a.sampleRate && kHz(a.sampleRate)], [say('Bit depth'), a.bitsPerSample && `${a.bitsPerSample}-bit`],
    null,
    [say('Durasi'), (t.duration || f.duration) && fmt(t.duration || f.duration)], [say('Ukuran file'), f.bytes && mb(f.bytes)],
    [say('Diputar'), plays ? say`${plays} kali` : say('Belum pernah')], [say('Lokasi file'), file],
  ].filter(r => !r || r[1]);
}

export async function openInfo(t) {
  const file = pathOf(t), plays = state.plays.filter(p => p.id === t.id).length;
  const facts = el('dl.song-facts'), note = el('p.song-note', { attrs: { role: 'status' } });
  const folder = file && el('button.pill', { textContent: say('Tampilkan di folder'), on: { click: () => api.song.show(t.id).catch(e => toast(e.message)) } });
  let open = true, f = {};
  const s = sheet(say('Detail'), el('div.song-info', {},
    el('div.song-card', {}, cover(t.thumb), el('div.lib-text', {}, el('strong', { textContent: t.title }), el('small', { textContent: t.artist }))),
    el('div.song-scroll', {}, facts, note), el('div.song-end', {}, folder, el('button.pill.primary', { textContent: say('Selesai'), on: { click: () => s.close() } }))),
  { cls: 'sheet-info', onClose: () => { open = false; } });
  // What the file says counts; the rest is filled in around it.
  const learn = more => {
    f = { ...more, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) };
    facts.replaceChildren(...rows(t, f, file, plays).flatMap(r => (r ? [el('dt', { textContent: r[0] }), el('dd', { textContent: String(r[1]) })] : el('hr'))));
  };
  learn({});
  if (file) await api.song.info(t.id).then(learn, e => { note.textContent = e.message; folder.remove(); });
  // A song that is only a file on this PC is what its file says. One from YouTube can be looked up.
  if (!open || t.kind === 'local' || (f.composer && f.copyright && f.isrc)) return;
  const before = note.textContent;
  note.textContent = say('Mencari data lagu…');
  const song = unmatched(t) ? await findSpotifySong(t).catch(() => null) ?? t : t;
  const stream = !file && !unmatched(song) && api.yt.quality(song.id).then(q => q && learn({ audio: { codec: ytCodec(q.codec), sampleRate: q.sampleRate, format: /audio\/(\w+)/.exec(q.codec)?.[1].replace('mp4', 'm4a').toUpperCase() } }));
  await Promise.allSettled([api.song.lookup(song).then(learn), stream]);
  note.textContent = before;
}

// ---- Lihat sampul --------------------------------------------------------------------------
const EXT = { 'image/png': 'png', 'image/webp': 'webp' };
/** The cover alone on black, as large as the window and the picture allow. */
export function openCover(t) {
  const img = el('img', { alt: t.album || t.title, src: proxied(t.thumb), on: { load: () => img.style.setProperty('--ratio', img.naturalWidth / img.naturalHeight) } });
  let shown = '';
  // At first the picture the app already has; the original takes its place when it is here.
  const best = (async () => {
    for (const url of new Set([original(t.thumb), t.thumb])) {
      const r = await fetch(proxied(url)).catch(() => null);
      if (r?.ok) return r.blob();
    }
    throw new Error(say('Gambar tidak bisa dimuat.'));
  })();
  best.then(blob => {
    if (!open) return;
    const next = new Image();
    next.src = shown = URL.createObjectURL(blob);
    return next.decode().then(() => { img.src = shown; });
  }).catch(e => console.warn('cover', e.message));
  const save = el('button.pill.primary', { attrs: { 'aria-label': say('Simpan sampul') }, on: { click: async () => {
    save.disabled = true; // one window that asks where
    try {
      const blob = await best, ext = EXT[blob.type] ?? 'jpg', name = [t.artist, t.album || t.title].filter(Boolean).join(' - ').replace(/[\\/]/g, '_').slice(0, 100);
      savedToast(await api.file.save(`${name}.${ext}`, await blob.arrayBuffer(), [{ name: say('Gambar'), extensions: [ext] }]), say('Sampul disimpan.'));
    } catch (e) { toast(e.message); }
    save.disabled = false;
  } } }, icon('save', { size: 18 }), say('Simpan'));
  const about = el('div.cover-about', {}, el('span.cover-names', {}, el('strong', { textContent: t.title }), t.artist ? el('small', { textContent: t.artist }) : null), save);
  let open = true;
  const s = sheet(say('Sampul'), [img, iconBtn('x', say('Tutup'), () => s.close()), about], { bare: true, cls: 'cover-view', onClose: () => {
    open = false;
    setTimeout(() => URL.revokeObjectURL(shown), 400); // faded out by then
    api.app.theme(document.body.classList.contains('theme-dark') ? 'dark' : 'light');
  } });
  s.panel.addEventListener('click', e => { if (e.target === s.panel) s.close(); });
  api.app.theme('dark'); // the window's own buttons are light on black
}

// ---- Ke album, Ke artis ----------------------------------------------------------------------
/** `kind`: artist | album. The page on YouTube Music, or the songs in the library when the song is a file on this PC. */
export async function openPageOf(t, kind) {
  const key = `${kind}Id`;
  let from = t;
  // Some lists only keep a song's names (downloads, Spotify): look the song up.
  if (t.kind !== 'local' && !t[key] && !offline()) from = await (unmatched(t) ? findSpotifySong(t) : api.yt.match(t.title, t.artist, t.duration)).catch(() => null) ?? t;
  if (t.kind !== 'local' && from[key] && !offline()) { go(kind === 'artist' ? 'artist' : 'collection', { item: { type: kind, id: from[key], title: from[kind] } }); return; }
  const group = libraryGroup(state.localTracks.find(x => x.id === t.id) ?? t, kind);
  if (group) go('group', group);
  else toast(kind === 'artist' ? say('Halaman artisnya tidak ditemukan.') : say('Albumnya tidak ditemukan.'));
}
