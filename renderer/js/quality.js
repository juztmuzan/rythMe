// "Kualitas lagu ini": honest audio-quality facts read from the file's own header,
// plus an output-device picker.
import { state, setSetting } from './state.js';
import { el, icon, sheet, toast } from './ui.js';
import { player, applyOutput } from './player.js';
import { say, point } from './i18n.js';

const api = window.api;

const kHz = hz => { const v = hz / 1000; return (Number.isInteger(v) ? String(v) : v.toFixed(1).replace('.', point)) + ' kHz'; };
const kbps = bps => Math.round(bps / 1000) + ' kbps';
const channelsLabel = n => ({ 1: 'Mono', 2: 'Stereo', 6: '5.1', 8: '7.1' })[n] ?? say`${n} kanal`;

// Codec names as the tag reader or ffmpeg spells them, most specific first.
const CODECS = [[/e-?ac-?3/, 'Dolby Digital Plus (E-AC-3)'], [/\bac-?3/, 'Dolby Digital (AC-3)'], [/truehd|mlp/, 'Dolby TrueHD'], [/dts|dca/, 'DTS'],
  [/alac/, 'ALAC'], [/dsd|dsf|dsdiff/, 'DSD'], [/monkey|\bape/, "Monkey's Audio"], [/wavpack/, 'WavPack'], [/musepack|mpc/, 'Musepack'],
  [/windows media|wma/, 'WMA'], [/\btta/, 'True Audio'], [/\btak/, 'TAK'], [/speex/, 'Speex'], [/amr/, 'AMR'], [/atrac/, 'ATRAC'], [/layer 2|mp2/, 'MP2']];

function codecName(a) {
  const c = (a.codec || '').toLowerCase(), ct = (a.container || '').toLowerCase();
  const known = CODECS.find(([re]) => re.test(c) || (!c && re.test(ct)));
  if (known) return known[1];
  if (c.includes('layer 3') || ct.includes('mpeg')) return 'MP3';
  if (c.includes('aac') || ct.includes('mp4') || ct.includes('m4a')) return 'AAC';
  if (c.includes('flac') || ct.includes('flac')) return 'FLAC';
  if (c.includes('opus')) return 'Opus';
  if (c.includes('vorbis') || ct.includes('ogg')) return 'OGG Vorbis';
  if (c.includes('pcm') || ct.includes('wav')) return 'WAV (PCM)';
  return a.codec || a.container || '—';
}

// YouTube reports a MIME like 'audio/webm; codecs="opus"' — name the codec from it.
function ytCodec(mime) {
  const m = (mime || '').toLowerCase();
  if (m.includes('opus')) return 'Opus';
  if (m.includes('mp4a') || m.includes('aac')) return 'AAC';
  if (m.includes('vorbis')) return 'OGG Vorbis';
  const cm = (mime || '').match(/audio\/(\w+)/i);
  return cm ? cm[1].toUpperCase() : (mime || '—');
}

function row(label, value, sub) {
  return el('div.q-row', {},
    el('span.q-label', { textContent: label }),
    el('div.q-val', {}, el('span', { textContent: value }), sub ? el('small', { textContent: sub }) : null));
}

async function audioOutputs() {
  try { return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audiooutput'); }
  catch { return []; }
}
const deviceName = (d, cur) => d.label || (d.deviceId === 'default' ? say('Perangkat sistem') : say('Perangkat keluaran'));

/** The "Keluaran" sheet: pick which audio device the sound comes out of. */
export async function openOutput() {
  const list = el('div.stack');
  sheet(say('Keluaran'), list, { cls: 'sheet-output' });
  const render = async () => {
    const devs = await audioOutputs();
    const cur = state.settings.outputSinkId || '';
    if (!devs.length) { list.replaceChildren(el('p.muted', { textContent: say('Tidak ada perangkat keluaran yang terbaca.') })); return; }
    list.replaceChildren(...devs.map(d => {
      const chosen = d.deviceId === (cur || 'default');
      return el('button.choice', { on: { click: () => {
        setSetting('outputSinkId', d.deviceId === 'default' ? '' : d.deviceId);
        applyOutput();
        render();
        toast(say('Keluaran dialihkan.'));
      } } }, el('div.choice-main', {}, el('strong', { textContent: deviceName(d, cur) })), chosen ? icon('check', { size: 18 }) : null);
    }));
  };
  await render();
}

/** Open the "Kualitas lagu ini" sheet for a track (defaults to the one playing). */
export function openQuality(t = player.current()) {
  if (!t) { toast(say('Belum ada lagu yang diputar.')); return; }
  const body = el('div.quality-sheet');
  sheet(say('Kualitas lagu ini'), body, { cls: 'sheet-quality' });
  fill(body, t);
}

async function fill(body, t) {
  const a = t.audio;
  const srcName = t.kind === 'spotify' ? 'Spotify → YouTube Music' : 'YouTube Music';
  let kids;
  if (t.kind === 'local' && a) {
    kids = [
      row(say('Format berkas'), codecName(a)),
      a.sampleRate && row(say('Sampel per detik'), kHz(a.sampleRate)),
      a.bitsPerSample && row(say('Bit per sampel'), a.bitsPerSample + ' bit'),
      a.channels && row(say('Kanal suara'), channelsLabel(a.channels), a.channels > 2 ? say('Diputar dalam stereo') : ''),
      a.bitrate && row(say('Data per detik'), kbps(a.bitrate), a.lossless ? say('Tertulis di file') : say('Rata-rata dari ukuran file')),
      row(say('Kompresi'), a.lossless ? 'Lossless' : 'Lossy'),
      row(say('Sumber'), say('File di PC')),
      el('p.q-hint', { textContent: a.lossless ? say('File lossless. Tidak ada data suara yang dibuang.') : say('Kualitas tertinggi dari sumber ini.') }),
    ];
  } else if (t.kind === 'local') {
    kids = [
      row(say('Sumber'), say('File di PC')),
      row(say('Format berkas'), say('Diketahui setelah diputar')),
      el('p.q-hint', { textContent: say('Pindai ulang folder musik di Pengaturan untuk membaca detail berkas lagu ini.') }),
    ];
  } else {
    // Streamed: read YouTube's own adaptive-format facts ("Menurut YouTube").
    body.replaceChildren(row(say('Sumber'), srcName), el('p.q-hint', { textContent: say('Membaca kualitas dari YouTube…') }));
    const vid = t.kind === 'spotify' ? null : t.id;
    let q = null;
    if (vid) { try { q = await api.yt.quality(vid); } catch {} }
    kids = q ? [
      row(say('Format berkas'), ytCodec(q.codec)),
      q.sampleRate && row(say('Sampel per detik'), kHz(q.sampleRate)),
      q.channels && row(say('Kanal suara'), channelsLabel(q.channels)),
      q.bitrate && row(say('Data per detik'), kbps(q.bitrate), say('Menurut YouTube')),
      row(say('Kompresi'), 'Lossy'),
      row(say('Sumber'), srcName),
      el('p.q-hint', { textContent: say('Kualitas audio tertinggi yang disediakan YouTube untuk lagu ini.') }),
    ] : [
      row(say('Sumber'), srcName),
      row(say('Format berkas'), say('Diketahui setelah diputar')),
      el('p.q-hint', { textContent: say('Detail stream tidak terbaca sekarang. Coba lagi setelah lagu diputar.') }),
    ];
  }
  body.replaceChildren(...kids.filter(Boolean));
}
