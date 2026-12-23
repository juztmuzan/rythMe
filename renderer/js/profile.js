// "Kamu": the user's rythMe profile (name + photo, kept on this PC only) and their listening stats.
import { state, save, emit, streak } from './state.js';
import { playList } from './player.js';
import { el, icon, iconBtn, sheet, toast, cover, artColors } from './ui.js';
import { registerPage, go, rerender } from './views.js';
import { openStreak } from './streak.js';
import { countUp } from './motion.js';
import { shapeName } from './tone-page.js';
import { say, locale, point, colon } from './i18n.js';

const DAY = 864e5;
const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'].map(m => say(m));

export const profileName = () => state.profile?.name?.trim() || '';

/** Round photo, or the first letter of the name on a gradient. */
export function avatar(size = 40) {
  const p = state.profile ?? {};
  const box = el('div.avatar', { style: `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.42)}px` });
  if (p.photo) box.append(el('img', { src: p.photo, alt: '' }));
  else box.append(profileName() ? profileName()[0].toUpperCase() : icon('user', { size: Math.round(size * 0.5) }));
  return box;
}

// ---- Numbers --------------------------------------------------------------------------
const hours = sec => {
  const h = sec / 3600;
  if (h < 1) return say`${Math.round(sec / 60)} menit`;
  return say`${h < 10 ? h.toFixed(1).replace('.', point) : Math.round(h)} jam`;
};
const dayKey = ts => { const d = new Date(ts); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };

const midnight = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Everything the page shows, from the plays kept on this PC. */
function stats() {
  const plays = state.plays, now = new Date(), today = +midnight();
  const sum = list => list.reduce((s, p) => s + p.sec, 0);
  const todays = plays.filter(p => p.ts >= today);

  // This week, Monday first.
  const monday = new Date(today); monday.setDate(monday.getDate() - (now.getDay() + 6) % 7);
  const week = Array.from({ length: 7 }, (_, i) => {
    const a = new Date(monday); a.setDate(a.getDate() + i);
    const b = new Date(a); b.setDate(b.getDate() + 1);
    return { sec: sum(plays.filter(p => p.ts >= +a && p.ts < +b)), future: +a > today };
  });

  // The last 28 days: the song heard on most days, and when you listen.
  const last28 = plays.filter(p => p.ts >= today - 27 * DAY);
  const songs = new Map(), hourly = new Array(24).fill(0);
  for (const p of last28) {
    const s = songs.get(p.id) ?? { ...p, count: 0, days: new Set() };
    s.count++; s.days.add(dayKey(p.ts)); songs.set(p.id, s);
    hourly[new Date(p.ts).getHours()] += p.sec;
  }
  const song = [...songs.values()].sort((a, b) => b.days.size - a.days.size || b.count - a.count)[0];
  const span = h => hourly[h] + hourly[(h + 1) % 24] + hourly[(h + 2) % 24];
  const peak = hourly.reduce((best, _, h) => (span(h) > span(best) ? h : best), 0);

  // This quarter's song, for the Kilas balik card.
  const q = Math.floor(now.getMonth() / 3) * 3, from = +new Date(now.getFullYear(), q, 1), counts = new Map();
  for (const p of plays) if (p.ts >= from) { const c = counts.get(p.id) ?? { ...p, count: 0, first: p.ts }; c.count++; counts.set(p.id, c); }
  const recap = { label: `${MON3[q]}–${MON3[q + 2]} ${now.getFullYear()}`, year: now.getFullYear(), song: [...counts.values()].sort((a, b) => b.count - a.count)[0] };

  return {
    today: { min: Math.round(sum(todays) / 60), thumbs: [...new Set(todays.map(p => p.thumb).filter(Boolean))].slice(-7).reverse() },
    week, song, hourly, peak, share: last28.length ? Math.round(span(peak) / sum(last28) * 100) : 0, recap,
    total: sum(plays), plays: plays.length, artists: new Set(plays.map(p => p.artist)).size, days: new Set(plays.map(p => dayKey(p.ts))).size,
    st: streak(),
  };
}

// ---- Page -------------------------------------------------------------------------------------
const tile = (big, label) => el('div.ptile', {}, el('strong', { textContent: big }), el('span', { textContent: label }));
const hh = h => `${String(h % 24).padStart(2, '0')}${colon}00`;
const chevron = () => icon('chevron-right', { size: 18, cls: 'go' });
/** A card with one line of text and an icon tile that opens something. */
const linkCard = (ic, title, sub, run) => el('button.surface.you-link', { on: { click: run } }, el('span.lib-text', {}, el('strong', { textContent: title }), el('small', { textContent: sub })), el('span.set-ic', {}, icon(ic, { size: 19 })));

registerPage('you', async () => {
  const s = stats(), p = state.profile ?? {}, name = profileName();
  const [{ styleLabel }, ytOn] = await Promise.all([import('./controls.js'), window.api.account.status().catch(() => false)]);
  const statistik = () => import('./statistik.js').then(m => m.openStatistik());
  const minutes = el('b');
  countUp(minutes, s.today.min);

  const recap = el('button.surface.you-recap', { on: { click: () => import('./recap.js').then(m => m.openKilas()) } },
    el('span.kicker', { textContent: say`KILAS BALIK · ${s.recap.label.toUpperCase()}` }),
    el('strong', { textContent: s.recap.song?.title ?? say('Momen kamu') }),
    el('span', { textContent: s.recap.song ? say`Pertama diputar ${new Date(s.recap.song.first).getDate()} ${MON3[new Date(s.recap.song.first).getMonth()]}, lalu total ${s.recap.song.count} kali` : say('Momen muncul setelah kamu memutar beberapa lagu.') }),
    el('span.you-recap-foot', {}, el('span', { textContent: say`Tahun ${s.recap.year}` }), el('span.round-play', {}, icon('chevron-right', { size: 20 }))));
  artColors(s.recap.song?.thumb).then(c => { if (c) recap.style.setProperty('--c', c.accent); });

  const top = Math.max(1, ...s.hourly);
  return [
    el('header.you-head', {}, avatar(76),
      el('div.you-name', {}, el('h1', { textContent: name || say('Pendengar rythMe') }), p.bio ? el('div.muted', { textContent: p.bio }) : null),
      iconBtn('edit', name ? say('Edit profil') : say('Buat profil'), editProfile, { cls: 'round' }), iconBtn('settings', say('Pengaturan'), () => go('settings'), { cls: 'round' })),

    el('div.you-grid', {},
      el('section.surface.you-today', {},
        el('span.kicker', { textContent: new Date().toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'short' }).toUpperCase() }),
        el('button.you-flame', { title: say('Lihat streak'), on: { click: openStreak } }, icon('flame', { size: 15, fill: true }), say`${s.st.days} hari`),
        el('div.you-min', {}, minutes, el('span', { textContent: say('menit hari ini') })),
        s.today.thumbs.length ? el('div.you-covers', {}, ...s.today.thumbs.map(t => cover(t))) : el('p.muted', { textContent: say('Belum ada lagu hari ini. Putar satu untuk mulai.') })),

      el('button.surface.you-week', { on: { click: statistik } },
        el('span.you-title', {}, el('strong', { textContent: say('Pekan ini') }), chevron()),
        el('small', { textContent: s.week.some(d => d.sec) ? hours(s.week.reduce((a, d) => a + d.sec, 0)) : say('Belum ada musik pekan ini') }),
        el('span.you-days', {}, ...s.week.map((d, i) => el('span' + (d.sec ? '.on' : d.future ? '.future' : ''), { title: hours(d.sec) }, el('i'), say('SSRKJSM')[i])))),

      recap,

      el('section.surface.you-pola', {},
        el('button.you-title', { on: { click: statistik } }, el('strong', { textContent: say('Pola dengar') }), chevron()),
        s.song ? el('button.srow', { on: { click: () => playList([state.localTracks.find(t => t.id === s.song.id) ?? { id: s.song.id, title: s.song.title, artist: s.song.artist, thumb: s.song.thumb }], 0, say('Pola dengar')) } },
          cover(s.song.thumb), el('span.lib-text', {}, el('small', { textContent: say('Paling sering diputar') }), el('strong', { textContent: s.song.title }), el('small', { textContent: say`${s.song.days.size} dari 28 hari` }))) : el('p.muted', { textContent: say('Muncul setelah kamu memutar beberapa lagu.') }),
        s.song ? el('div.you-hours', {}, el('small', { textContent: say('Jam dengar kamu') }),
          el('div', {}, el('strong', { textContent: `${hh(s.peak)}–${hh(s.peak + 3)}` }), el('small', { textContent: say`${s.share}% dari waktu dengar kamu` })),
          el('div.you-bars', { attrs: { 'aria-hidden': 'true' } }, ...s.hourly.map((v, h) => el('i' + ((h - s.peak + 24) % 24 < 3 ? '.on' : ''), { style: `height:${Math.max(6, v / top * 100)}%` })))) : null),

      el('div.you-links', {}, linkCard('sliders', say('Bentuk suara'), say`Gaya ${styleLabel()} · ${shapeName()}`, () => go('tone')),
      linkCard('video', 'YouTube Music', ytOn ? say('Sudah masuk') : say('Bawa pustaka kamu'), () => go('ytmusic')))),

    el('section.surface.you-all', {}, el('strong', { textContent: say('Sepanjang waktu') }),
      el('div.ptiles', {},
        tile(hours(s.total), say('Waktu mendengarkan')), tile(s.plays.toLocaleString(locale), say('Lagu diputar')), tile(String(s.artists), say('Artis diputar')),
        tile(say`${s.days} hari`, say('Hari mendengarkan')), tile(say`${s.st.best} hari`, say('Runtutan terbaik')), tile(state.localTracks.length.toLocaleString(locale), say('Lagu di PC')),
        tile(String(state.liked.length), say('Disukai')), tile(String(state.playlists.length), say('Playlist##many')), tile(String(state.podcasts.length), say('Podcast##many')))),
  ];
});

// ---- Edit -----------------------------------------------------------------------------------------
/** Square, centre-cropped JPEG data URL (small enough to keep in the library file). */
async function squarePhoto(file) {
  if (!file.type.startsWith('image/')) throw new Error(say('Pilih file gambar.'));
  if (file.size > 25e6) throw new Error(say('Gambar terlalu besar (maks. 25 MB).'));
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const c = new OffscreenCanvas(320, 320);
  c.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 320, 320);
  bmp.close();
  const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.86 });
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
}

export function editProfile() {
  const p = { name: '', bio: '', photo: '', ...(state.profile ?? {}) };
  let photo = p.photo;
  let picking = Promise.resolve(); // Save waits for a photo that is still being prepared
  const preview = el('div.pedit-photo');
  const drawPhoto = () => preview.replaceChildren(photo ? el('img', { src: photo, alt: say('Foto profil') }) : icon('user', { size: 48 }));
  drawPhoto();
  const file = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true, on: { change: async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    picking = squarePhoto(f).then(url => { photo = url; drawPhoto(); removeBtn.hidden = false; }, err => toast(err.message || say('Gambar tidak bisa dibuka.')));
  } } });
  const removeBtn = el('button.link', { textContent: say('Hapus foto'), hidden: !photo, on: { click: () => { photo = ''; drawPhoto(); removeBtn.hidden = true; } } });
  const nameIn = el('input.input', { value: p.name, maxLength: 32, placeholder: say('Nama kamu'), attrs: { 'aria-label': say('Nama') } });
  const bioIn = el('input.input', { value: p.bio, maxLength: 80, placeholder: say('Tentang kamu (opsional)'), attrs: { 'aria-label': say('Tentang kamu') } });
  const body = el('div.stack.pedit', {},
    el('button.pedit-pick', { title: say('Ganti foto'), on: { click: () => file.click() } }, preview, el('span', {}, icon('image', { size: 16 }), say('Ganti foto'))),
    removeBtn, file,
    el('label.pedit-label', { textContent: say('Nama') }), nameIn,
    el('label.pedit-label', { textContent: say('Tentang kamu') }), bioIn,
    el('p.muted', { textContent: say('Profil hanya disimpan di PC ini. Tidak ada akun online.') }),
    el('button.pill.primary', { textContent: say('Simpan'), on: { click: async () => {
      await picking;
      state.profile = { name: nameIn.value.trim().slice(0, 32), bio: bioIn.value.trim().slice(0, 80), photo };
      save('profile', 0);
      emit('profile');
      s.close();
      rerender();
    } } }));
  const s = sheet(say('Profil'), body);
  setTimeout(() => nameIn.focus());
}

