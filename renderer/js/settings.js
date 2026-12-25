// The settings page.
import { state, on, save, saveNow, setSetting, newPlaylist, DEFAULT_SETTINGS } from './state.js';
import { el, icon, segmented, toggle, slider, toast, sheet, fill } from './ui.js';
import { registerPage, head, go, rerender } from './views.js';
import { pushEngine } from './controls.js';
import { group, item, rowEl, linkRow } from './rows.js';
import { resetFolders } from './groups.js';
import { playbackRows } from './playback.js';
import { performanceRows } from './perf-page.js';
import { player, beforeClose } from './player.js';
import { downloadSettings } from './downloads.js';
import { LANGS } from './i18n-core.mjs';
import { say, lang, point } from './i18n.js';

const api = window.api;

export const APP_ICONS = [
  ['default', say('Bawaan')], ['malam', say('Malam')], ['kaca', say('Kaca')], ['emas', say('Emas')], ['hutan', say('Hutan')],
  ['samudra', say('Samudra')], ['senja', say('Senja')], ['permen', say('Permen')], ['neon', 'Neon'], ['gema', say('Gema')],
  ['bintang', say('Bintang')], ['aurora', 'Aurora'], ['mawar', say('Mawar')], ['langit', say('Langit')], ['kopi', say('Kopi')],
  ['lavender', 'Lavender'], ['mint', 'Mint'], ['bara', say('Bara')], ['mono', 'Mono'], ['pelangi', say('Pelangi')],
];
export function applyTheme() {
  const s = state.settings;
  // Over a full-screen video everything is dark glass, whatever the theme.
  const dark = document.body.classList.contains('video-full') || (s.theme === 'auto' ? matchMedia('(prefers-color-scheme: dark)').matches : s.theme !== 'light');
  document.body.classList.toggle('theme-dark', dark);
  document.body.classList.toggle('theme-light', !dark);
  document.body.classList.toggle('glass-on', s.glass);
  api.app.theme(dark ? 'dark' : 'light');
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => state.settings.theme === 'auto' && applyTheme());
on('videoFull', applyTheme);

// ---- Settings --------------------------------------------------------------------------------
/** The settings of each part; the first screen lists the parts and searches across all of them. */
function parts() {
  const s = state.settings;
  const ytLabel = el('span.conn-txt', { textContent: '…' });
  const ytStatus = el('span.conn', {}, el('i.conn-dot'), ytLabel);
  const ytButtons = el('div.row-center');
  const drawYt = async () => {
    const signedIn = await api.account.status();
    ytStatus.classList.toggle('on', signedIn);
    ytLabel.textContent = signedIn ? say('Terhubung') : say('Belum masuk');
    fill(ytButtons, signedIn
      ? el('button.pill', { textContent: say('Ambil pustaka'), on: { click: syncYt } })
      : el('button.pill.primary', { textContent: say('Hubungkan'), on: { click: () => go('ytmusic') } }),
    signedIn ? el('button.pill', { textContent: say('Keluar'), on: { click: async () => { await api.account.logout(); drawYt(); } } }) : null);
  };
  const syncYt = async () => {
    toast(say('Mengambil pustaka YouTube Music…'));
    try {
      const lib = await api.account.library();
      if (lib.expired) { toast(say('Sesi YouTube Music sudah berakhir. Hubungkan lagi.')); go('ytmusic'); return; }
      const have = new Set(state.liked.map(t => t.id));
      state.liked.push(...lib.liked.filter(t => !have.has(t.id))); save('liked');
      let n = 0;
      for (const p of lib.playlists) {
        if (state.playlists.some(x => x.ytId === p.id)) continue;
        try { const full = await api.yt.playlist(p.id); const pl = newPlaylist(p.title, full.tracks, p.thumb); pl.ytId = p.id; n++; } catch { /* skip */ }
      }
      save('playlists');
      toast(say`${lib.liked.length} lagu disukai dan ${n} playlist disinkronkan.`);
    } catch (e) { toast(say('Sinkron gagal: ') + e.message); }
  };

  return {
    tampilan: [say('Tampilan'), () => group(null,
      rowEl('translate', say('Bahasa menu'), say('rythMe dimuat ulang sebentar saat bahasanya diganti.'), segmented(LANGS, lang, changeLang)),
      rowEl('sun', say('Tema'), null, segmented([['dark', say('Gelap')], ['light', say('Terang')], ['auto', say('Ikuti Windows')]], s.theme, v => { setSetting('theme', v); applyTheme(); })),
      rowEl('sparkles', say('Gaya'), say('Kaca memakai efek tembus pandang Liquid Glass'), segmented([['glass', say('Kaca')], ['flat', say('Datar')]], s.glass ? 'glass' : 'flat', v => { setSetting('glass', v === 'glass'); applyTheme(); })),
      rowEl('image', say('Latar pemutar'), say('Kabut: sampul yang diburamkan. Polos: satu warna dari sampul.'), segmented([['smoke', say('Kabut sampul')], ['plain', say('Warna polos')]], s.playerBackdrop, v => setSetting('playerBackdrop', v))),
      linkRow('ambient', say('Mode ambient'), say('Sampul, lirik, latar, dan jam di layar penuh'), async () => { const { ambientOptions } = await import('./ambient.js'); sheet(say('Mode ambient'), el('div.stack', {}, ...ambientOptions())); }),
      el('div.setting-row.set-wide', {},
        el('span', {}, el('strong', { textContent: say('Ikon aplikasi') }), el('small', { textContent: say('Mengganti ikon di taskbar, tray, dan pintasan Desktop/Start.') })),
        iconGrid()))],
    lirik: [say('Lirik'), () => [...group(say('Tampilan lirik'),
      linkRow('lyrics', say('Gaya, font, dan cahaya'), say('Baris, Chat, Dinamis, atau Mesin tik'), async () => (await import('./lyrics.js')).lyricSetup('tampilan')),
      item('more', toggle(say('Titik saat jeda'), s.lyricDots, v => setSetting('lyricDots', v), say('Titik berdenyut muncul di bagian musik tanpa vokal.')))),
    ...group(say('Waktu dan bahasa'),
      item('gauge', slider(say('Jeda audio'), { min: 0, max: 0.6, step: 0.05, value: s.lyricLatency, format: v => say`${v.toFixed(2).replace('.', point)} dtk`, onInput: v => setSetting('lyricLatency', v) })),
      rowEl('translate', say('Terjemahkan ke'), null, el('select.input', { style: 'width:180px', on: { change: e => setSetting('translateTo', e.target.value) } },
        ...[['id', say('Indonesia')], ['en', say('Inggris')], ['jv', say('Jawa')], ['su', say('Sunda')], ['ms', say('Melayu')], ['ja', say('Jepang')], ['ko', say('Korea')], ['zh', say('Mandarin')], ['ar', say('Arab')], ['es', say('Spanyol')]]
          .map(([v, l]) => el('option', { value: v, textContent: l, selected: s.translateTo === v })))),
      item('lock', toggle(say('Lirik di layar kunci'), s.lockLyrics, v => setSetting('lockLyrics', v), say('Baris lirik menggantikan nama artis di kontrol media Windows, widget media, dan layar kunci.'))))]],
    pemutaran: [say('Pemutaran'), playbackRows],
    performa: [say('Performa'), performanceRows],
    ytm: ['YouTube Music', () => { drawYt(); return group(null,
      rowEl('video', 'YouTube Music', say('Bawa lagu disukai dan playlist dari akunmu.'), el('div.conn-ctl', {}, ytStatus, ytButtons)),
      linkRow('library', say('Buka pustaka YouTube Music'), null, () => go('ytmusic'))); }],
    remote: [say('Kontrol dari HP'), () => group(null, remoteBlock())],
    data: ['Data', () => [...downloadSettings(), ...group(say('Pustaka dan preferensi'),
      rowEl('download', say('Cadangkan'), say('Simpan semua pustaka, playlist, dan pengaturan ke satu berkas.'), el('button.pill', { textContent: say('Simpan cadangan'), on: { click: async () => { if (await api.backup.export()) toast(say('Cadangan disimpan.')); } } })),
      rowEl('upload', say('Pulihkan'), say('Ganti data sekarang dengan isi berkas cadangan.'), el('button.pill', { textContent: say('Pulihkan…'), on: { click: restore } })),
      rowEl('trash', say('Hapus riwayat dengar'), say('Riwayat, statistik, dan recap dimulai dari awal.'), el('button.pill', { textContent: say('Hapus'), on: { click: clearHistory } })),
      rowEl('folder', say('Reset folder lagu'), say('Keluarkan semua folder musik kecuali folder unduhan. File lagunya tidak dihapus.'), el('button.pill', { textContent: say('Reset folder'), on: { click: resetFolders } })),
      rowEl('repeat', say('Atur ulang preferensi'), say('Kembalikan tampilan, lirik, suara, dan ikon ke bawaan.'), el('button.pill', { textContent: say('Atur ulang…'), on: { click: resetPrefs } })))]],
  };
}

registerPage('settings', ({ part }) => {
  const all = parts();
  if (part) return [head(all[part][0]), ...all[part][1]()];

  const open = p => () => go('settings', { part: p });
  const yt = linkRow('video', 'YouTube Music', say('Bawa pustaka kamu'), open('ytm'));
  api.account.status().then(on => yt.setValue(on ? say('Tersambung') : say('Masuk')), () => {});
  const spotify = linkRow('music', 'Spotify', say('Playlist, album, dan lagu yang disukai'), () => go('spotify'));
  api.spotify.status().then(st => spotify.setValue(st.connected ? say('Tersambung') : say('Sambungkan')), () => {});
  const menu = [
    ...group(null, linkRow('play', say('Pemutaran'), say('Sambungan lagu, suara, musik pagi, jam tidur'), open('pemutaran')), linkRow('lyrics', say('Lirik'), say('Gaya, terjemahan, layar kunci'), open('lirik'))),
    ...group(null, linkRow('palette', say('Tampilan'), say('Bahasa, tema, pemutar, ikon aplikasi'), open('tampilan')), linkRow('gauge', say('Performa'), say('Animasi dan efek, untuk laptop ringan sampai kuat'), open('performa')), linkRow('phone', say('Kontrol dari HP'), say('Remote lewat kode QR'), open('remote')),
      linkRow('download', 'Data', say('Unduhan, cadangan, riwayat, atur ulang'), open('data'))),
    ...group(say('Asal musik'), yt, spotify,
      linkRow('folder', say('Musik di PC'), state.localFolders.join(' · ') || say('Belum ada folder'), () => go('local')),
      linkRow('link', say('Impor playlist'), say('Tautan Spotify atau Apple Music, berkas CSV atau M3U'), () => import('./imports.js').then(m => m.importSheet()))),
    el('p.faint.set-foot', { textContent: say('rythMe · lagu diputar lewat pemutar resmi YouTube · lirik dari LRCLIB, BetterLyrics, Zarz-LRC, LyricsPlus, BiniLyrics, lrc.red, KuGou, Unison, Paxsenix, dan YouTube Music') }),
  ];

  const body = el('div', {}, menu.filter(Boolean));
  const input = el('input', { type: 'search', placeholder: say('Cari di pengaturan'), autocomplete: 'off', attrs: { 'aria-label': say('Cari di pengaturan') } });
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    if (!q) { fill(body, ...menu); return; }
    // The matching settings themselves, usable right here, under the name of the part they live in.
    const hits = Object.values(parts()).flatMap(([title, build]) => {
      const rows = build().filter(Boolean).flatMap(n => (n.matches('.settings-group') ? [...n.children] : [])).filter(r => `${title} ${r.textContent}`.toLowerCase().includes(q));
      return rows.length ? group(title, ...rows) : [];
    });
    fill(body, ...(hits.length ? hits : [el('p.empty', { textContent: say`Tidak ada yang cocok dengan “${input.value.trim()}”` })]));
  });
  return [head(say('Pengaturan')), el('div.searchbox', { style: 'margin-bottom:18px' }, icon('search'), input), body];
});

function iconGrid() {
  const wrap = el('div.icon-grid');
  const draw = () => wrap.replaceChildren(...APP_ICONS.map(([k, label]) => el('button' + (state.settings.appIcon === k ? '.on' : ''), {
    on: { click: async () => { state.settings.appIcon = k; save('settings'); const n = await api.app.icon(k); toast(n ? say`Ikon diganti. ${n} pintasan diperbarui.` : say('Ikon diganti.')); draw(); } },
  }, el('img', { src: `/icons/${k}.png`, alt: '' }), el('span', { textContent: label }))));
  draw();
  return wrap;
}

let showPhones = () => {}; // set by the page that is open
api.remote.onPhones(n => showPhones(n));
function remoteBlock() {
  const box = el('div.remote');
  const turn = work => async e => { e.currentTarget.disabled = true; try { draw(await work()); } catch (err) { draw(null); toast(err.message); } };
  function draw(info) {
    showPhones = () => {};
    if (!info) {
      fill(box, rowEl('phone', say('Remote lewat kode QR'), say('Kendalikan rythMe dari HP di jaringan yang sama. Windows mungkin meminta izin firewall.'),
        el('button.pill.primary', { textContent: say('Tampilkan kode QR'), on: { click: turn(api.remote.start) } })));
      return;
    }
    const status = el('p.remote-status', { attrs: { role: 'status' } });
    showPhones = n => { status.classList.toggle('on', n > 0); status.textContent = n ? say`${n} HP tersambung` : say('Menunggu HP…'); };
    showPhones(info.phones);
    fill(box, el('div.qr-box', {},
      el('img', { src: info.qr, alt: say('Kode QR untuk kontrol dari HP') }),
      el('div.remote-how', {}, status,
        el('ol', {}, ...[say('Sambungkan HP ke Wi-Fi yang sama dengan PC ini.'), say('Pindai kode ini dengan kamera HP.'), say('Kalau Windows bertanya soal firewall, pilih Izinkan.')].map(t => el('li', {}, el('span', { textContent: t })))),
        el('p.muted', { textContent: say('Siapa pun di jaringan ini yang punya kodenya bisa mengendalikan rythMe. Kodenya baru setiap kali remote dinyalakan.') }),
        el('button.pill', { textContent: say('Matikan'), on: { click: turn(async () => { await api.remote.stop(); return null; }) } }))));
  }
  draw(null);
  api.remote.info().then(info => info && draw(info));
  return box;
}

/** Every text is made when a page is built, so the window starts over in the new language. The music goes on after. */
async function changeLang(to) {
  if (to === lang) return;
  if (state.settings.translateTo === lang) state.settings.translateTo = to;
  setSetting('lang', to);
  sessionStorage.setItem('langChange', JSON.stringify({ playing: player.playing, always: true }));
  beforeClose();
  await saveNow();
  await api.app.setLang(to);
  location.reload();
}

async function restore() {
  try {
    if (!(await api.backup.import())) return;
    toast(say('Cadangan dipulihkan. Memuat ulang…'));
    setTimeout(() => location.reload(), 900);
  } catch (e) { toast(e.message); }
}

function clearHistory() {
  const s = sheet(say('Hapus riwayat dengar?'), el('div.stack', {},
    el('p', { textContent: say('Riwayat, statistik, rangkaian hari, dan recap akan hilang. Lagu disukai dan playlist tetap aman. Tindakan ini tidak bisa dibatalkan.') }),
    el('div.row-center', {},
      el('button.pill', { textContent: say('Batal'), on: { click: () => s.close() } }),
      el('button.pill.primary', { textContent: say('Hapus riwayat'), on: { click: () => { state.plays = []; state.history = []; save('plays'); save('history'); s.close(); toast(say('Riwayat dihapus.')); rerender(); } } }))));
}

function resetPrefs() {
  const s = sheet(say('Atur ulang preferensi?'), el('div.stack', {},
    el('p', { textContent: say('Tema, gaya kaca, ikon aplikasi, pengaturan lirik dan pemutaran, bentuk suara, gaya suara, tempo dan nada kembali ke bawaan.') }),
    el('p.muted', { textContent: say('Lagu disukai, playlist, riwayat, musik di PC, musik pagi, rutinitas, suara tersimpan, profil, akun yang terhubung, dan bahasa menu tetap aman.') }),
    el('div.row-center', {},
      el('button.pill', { textContent: say('Batal'), on: { click: () => s.close() } }),
      el('button.pill.primary', { textContent: say('Atur ulang'), on: { click: async () => {
        const { langStamp } = state.settings, fresh = { ...structuredClone(DEFAULT_SETTINGS), lang, langStamp }; // the menu language stays
        const iconChanged = state.settings.appIcon !== fresh.appIcon;
        try {
          state.settings = fresh; // a pending delayed save now writes the defaults too
          await api.store.set('settings', fresh);
          if (iconChanged) await api.app.icon(fresh.appIcon);
        } catch (e) { toast(say('Gagal mengatur ulang: ') + e.message); return; }
        s.close();
        toast(say('Preferensi dikembalikan ke bawaan. Memuat ulang…'));
        setTimeout(() => location.reload(), 700);
      } } }))));
}

export { pushEngine };
