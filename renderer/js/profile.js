// "Kamu": who you are as a listener. Name and photo (kept on this PC only), your character, streak, week, artists and songs.
import { state, save, emit, streak } from './state.js';
import { playTrack } from './player.js';
import { el, icon, iconBtn, sheet, toast, cover } from './ui.js';
import { registerPage, go, rerender } from './views.js';
import { openStreak } from './streak.js';
import { flame, FLAME_COLORS } from './flame.js';
import { say, locale, point } from './i18n.js';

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
const dateOf = ts => { const d = new Date(ts); return `${d.getDate()} ${MON3[d.getMonth()]} ${d.getFullYear()}`; };

/** Seconds of music per day of this week, Monday first. */
function thisWeek() {
  const now = new Date(), day = i => +new Date(now.getFullYear(), now.getMonth(), now.getDate() - (now.getDay() + 6) % 7 + i), at = (now.getDay() + 6) % 7;
  const sec = new Array(7).fill(0);
  for (const p of state.plays) if (p.ts >= day(0)) sec[Math.max(0, sec.findLastIndex((_, i) => p.ts >= day(i)))] += p.sec;
  return { sec, at };
}

// ---- Page -------------------------------------------------------------------------------------
const title = text => el('span.you-title', {}, el('strong', { textContent: text }), icon('chevron-right', { size: 18, cls: 'go' }));
const mine = t => state.localTracks.find(l => l.id === t.id) ?? { id: t.id, title: t.title, artist: t.artist, thumb: t.thumb };

function weekCard() {
  const { sec, at } = thisWeek(), most = Math.max(1, ...sec), total = sec.reduce((a, b) => a + b, 0);
  return el('button.surface.you-week', { on: { click: () => import('./statistik.js').then(m => m.openStatistik()) } }, title(say('Pekan ini')),
    el('span.you-sum', {}, el('b', { textContent: hours(total) }), el('small', { textContent: say`${hours(sec[at])} hari ini` })),
    el('span.you-days', {}, ...sec.map((v, i) => el('span' + (i === at ? '.now' : i > at ? '.future' : ''), { title: hours(v) }, el('i', { style: `--h:${v ? Math.max(12, v / most * 100) : 0}%` }), say('SSRKJSM')[i]))));
}

function streakCard() {
  const st = streak(), lit = st.today ? st.level : 0;
  return el('button.surface.you-streak', { style: `--c:${FLAME_COLORS[lit].glow}`, on: { click: openStreak } }, flame(lit, 66),
    el('span.you-count', {}, el('b', { textContent: st.days.toLocaleString(locale) }), el('strong', { textContent: say('hari beruntun') }),
      el('small', { textContent: st.today ? say`Terbaik ${st.best} hari` : say`${st.todayMin}/${st.goal} menit hari ini` })),
    icon('chevron-right', { size: 18, cls: 'go' }));
}

registerPage('you', async () => {
  const [{ stats, characterFor, emblem, picture, minutesOf, openKilas }, { openPageOf }] = await Promise.all([import('./recap.js'), import('./song.js')]);
  const p = state.profile ?? {}, name = profileName(), s = stats(0, Infinity), c = characterFor({ from: 0, to: Infinity });
  const artists = s.topArtists.filter(a => a.name).slice(0, 5), songs = s.topSongs.slice(0, 5), best = c.traits[0];
  const number = (big, label) => el('div', {}, el('b', { textContent: big }), el('small', { textContent: label }));

  return [
    el('header.you-hero', { style: `--pic:${picture(songs[0]?.thumb)}` },
      avatar(108),
      el('div.you-name', {}, el('h1', { textContent: name || say('Pendengar RythMe'), title: name }), p.bio ? el('p', { textContent: p.bio }) : null,
        s.plays.length ? el('small', { textContent: say`Mendengarkan sejak ${dateOf(s.plays[0].ts)}` }) : null),
      el('div.you-tools', {}, iconBtn('edit', name ? say('Edit profil') : say('Buat profil'), editProfile), iconBtn('settings', say('Pengaturan'), () => go('settings'))),
      el('div.you-numbers', {}, number(hours(s.plays.reduce((a, x) => a + x.sec, 0)), say('Waktu mendengarkan')), number(s.plays.length.toLocaleString(locale), say('Lagu diputar')),
        number(s.topArtists.length.toLocaleString(locale), say('Artis diputar')), number(state.liked.length.toLocaleString(locale), say('Disukai')))),

    el('div.you-grid', {},
      el('button.surface.you-char', { style: `--c:${c.color}`, on: { click: () => openKilas('semua') } }, title(say('Karakter kamu')), emblem(s, c, 150),
        el('strong', { textContent: c.name }), el('span', { textContent: c.desc }), best ? el('small', { textContent: best.why(best) }) : null),
      streakCard(), weekCard()),

    artists.length ? el('section', {}, el('div.sec-head', {}, el('h2', { textContent: say('Artis andalan##many') })),
      el('div.surface.you-artists', {}, ...artists.map(a => {
        const song = s.topSongs.find(t => t.artist === a.name);
        return el('button', { title: a.name, on: { click: () => openPageOf(mine(song), 'artist') } }, cover(a.thumb, '', { full: true }), el('strong', { textContent: a.name }), el('small', { textContent: minutesOf(a.sec) }));
      }))) : null,

    songs.length ? el('section', {}, el('div.sec-head', {}, el('h2', { textContent: say('Lagu andalan##many') })),
      el('div.surface.st-card', {}, el('ol.st-list', {}, ...songs.map((t, i) => el('li', {}, el('button.st-row', { style: `--w:${t.count / songs[0].count * 100}%`, on: { click: () => playTrack(mine(t), say('Lagu andalan##many')) } },
        el('span.st-rank', { textContent: String(i + 1) }), cover(t.thumb), el('span.st-who', {}, el('strong', { textContent: t.title }), el('small', { textContent: t.artist })), el('span.st-time', { textContent: `${t.count}×` }))))))) : null,
  ].filter(Boolean);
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

