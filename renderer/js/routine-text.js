// "Buat dari kalimat": turns "tiap jam 10 malam putar lagu santai, matikan 30 menit" into a routine.
const WORDS = {
  headset: 'headset headphone headphones earphone earphones earbud earbuds buds tws airpods bluetooth handsfree',
  charge: 'ngecas dicas cas casan charge charging charger dicharge',
  play: 'putar puter putarkan puterin putarin setel nyetel mainkan mainin play dengarkan dengerin nyalakan nyalain',
  resume: 'lanjutkan lanjutin lanjut teruskan terusin resume continue',
  stop: 'matikan matiin mati stop berhenti berhentiin hentikan jeda pause off',
  on: 'nyalakan nyalain hidupkan aktifkan on', timer: 'timer sleep', wake: 'bangunkan bangunin alarm weker wake',
  minute: 'menit mnt minute minutes', clock: 'jam pukul pkl at', volume: 'volume vol suara', percent: '% persen percent',
  blend: 'berbaur crossfade blend blending', shuffle: 'acak diacak shuffle shuffled random', playlist: 'playlist',
  liked: 'disukai favorit kesukaan liked favourite favourites favorite favorites', top: 'sering teratas top', local: 'unduhan diunduh offline pc komputer laptop lokal computer downloaded',
  every: 'tiap setiap every each', daily: 'everyday harian daily', workdays: 'weekday weekdays', weekend: 'weekend weekends',
  except: 'kecuali selain except', range: 'sampai sampe hingga to through thru until till', half: 'setengah', past: 'lewat lebih', less: 'kurang',
  morning: 'pagi subuh morning am', noon: 'siang noon', afternoon: 'sore petang afternoon evening', night: 'malam malem night tonight', pm: 'pm',
  day1: 'senin monday mondays mon', day2: 'selasa tuesday tuesdays tue', day3: 'rabu wednesday wednesdays wed', day4: 'kamis thursday thursdays thu',
  day5: 'jumat friday fridays fri', day6: 'sabtu saturday saturdays sat', day7: 'minggu ahad sunday sundays sun',
  santai: 'santai chill tenang kalem rileks relax adem lofi akustik fokus belajar calm calming relaxing relaxed acoustic focus study', galau: 'galau sedih mellow baper patah sad heartbreak',
  semangat: 'semangat energik enerjik upbeat olahraga gym lari pesta ceria energetic workout party happy exercise',
  and: 'dan lalu terus kemudian then and dengan selama setelah saat ketika kalau pas', not: 'jangan tanpa tidak no not without don\'t',
};
const TAG = new Map();
for (const [tag, words] of Object.entries(WORDS)) for (const w of words.split(' ')) TAG.set(w, [...(TAG.get(w) ?? []), tag]);
const NUMBERS = ['nol', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];
const ENGLISH = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const LEVELS = { pelan: 30, kecil: 30, sedang: 50, setengah: 50, keras: 80, kencang: 80, besar: 80, penuh: 100, maksimal: 100,
  quiet: 30, low: 30, soft: 30, medium: 50, half: 50, loud: 80, high: 80, full: 100, max: 100, maximum: 100 };
const ALL = [1, 2, 3, 4, 5, 6, 7];

/** English ways to say a time or length, in the words the rest of this file reads. */
const plainEnglish = text => text.replace(/\b([ap])\.m\b\.?/g, '$1m')
  .replace(/\bfifteen\b/g, '15').replace(/\btwenty\b/g, '20').replace(/\bthirty\b/g, '30').replace(/\bforty\b/g, '40')
  .replace(new RegExp(`\\b(${ENGLISH.join('|')})\\b`, 'g'), w => ENGLISH.indexOf(w))
  .replace(/\b(?:a )?(half|quarter) (past|to) (\d+)\b/g, (_, part, side, h) => { const m = h * 60 + (part === 'half' ? 30 : 15) * (side === 'to' ? -1 : 1); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; })
  .replace(/\bhalf (?:an )?hour\b/g, '30 minutes').replace(/\ban hour\b/g, '60 minutes').replace(/(\d+) ?hours?\b/g, (_, n) => `${n * 60} minutes`)
  .replace(/(?<![:\d])(\d{1,2}) ?(am|pm|o'clock)\b/g, (_, h, part) => `${h}:00 ${part}`)
  .replace(/\b(?:at )?midnight\b/g, 'at 0:00').replace(/\bat (?:noon|midday)\b/g, 'at 12:00')
  .replace(/\b(?:turn|switch) off\b/g, 'off').replace(/\b(?:turn|switch) on\b/g, 'on').replace(/\bmost played\b/g, 'top').replace(/\bsongs i like\b/g, 'liked')
  .replace(/([a-z])[-–]([a-z])/g, (all, a, b, i, s) => (/\b(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*$/.test(s.slice(0, i + 1)) ? `${a} to ${b}` : all));

function tokens(text) {
  const words = plainEnglish(text.toLowerCase().replace(/(\d)[.:](\d\d)(?!\d)/g, '$1:$2')).replace(/(\d)[.:](\d\d)(?!\d)/g, '$1:$2').replace(/(\d)([a-z%])/g, '$1 $2').replace(/\b([a-z]+)(\d)/g, '$1 $2')
    .replace(/\bdua belas\b/g, '12').replace(/\bdua puluh\b/g, '20').replace(/\btiga puluh\b/g, '30').replace(/\bempat puluh\b/g, '40').replace(/\blima belas\b/g, '15')
    .replace(/\bhari kerja\b/g, 'weekdays').replace(/\bakhir pekan\b/g, 'weekend').replace(/\bpaling sering\b/g, 'sering').replace(/\bpatah hati\b/g, 'patah')
    .replace(/\b(?:mengisi|isi|diisi) daya\b/g, 'charge').match(/\d+:\d\d|\d+|%|[\p{L}\d'-]+/gu) ?? [];
  return words.map(w => {
    const spelled = NUMBERS.indexOf(w), time = /^(\d+)(?::(\d\d))?$/.exec(spelled >= 0 ? String(spelled) : w);
    return { w, tags: TAG.get(w) ?? [], n: time ? Number(time[1]) : null, mm: time?.[2] ? Number(time[2]) : null };
  });
}
const is = (t, ...tags) => !!t && tags.some(x => t.tags.includes(x));

/** Clock hour for a part of the day: "10 malam" is 22, "1 malam" is 1, "12 malam" is 0. */
function hourOf(h, part) {
  if (h > 12) return h % 24;
  if (part === 'pm') return h % 12 + 12;
  if (part === 'morning') return h % 12;
  if (part === 'noon') return h >= 1 && h <= 5 ? h + 12 : h;
  if (part === 'afternoon') return h < 12 ? h + 12 : h;
  if (part === 'night') return h === 12 ? 0 : h >= 6 ? h + 12 : h;
  return h % 24;
}

/** Reads the sentence. `playlists`: [{ id, title }]. Returns { trigger, hour, minute, days, actions } or null.
 *  No days means it runs once, the next time that hour comes round. */
export function parseRoutine(text, playlists = []) {
  const t = tokens(String(text ?? '').slice(0, 300)), used = new Set();
  const has = (...tags) => t.some((x, i) => !used.has(i) && is(x, ...tags));
  const out = { trigger: 'time', hour: null, minute: 0, days: [], actions: {} }, act = out.actions;

  // A playlist's title may hold any word ("Lagu malam"), so it is taken out first.
  const at = t.findIndex(x => is(x, 'playlist'));
  if (at >= 0) {
    // "playlist Gym" or "my Gym playlist"
    const said = t.slice(at + 1).map(x => x.w), before = t.slice(0, at).map(x => x.w);
    const words = title => (title.toLowerCase().match(/[\p{L}\d'-]+/gu) ?? []);
    const hit = playlists.map(p => ({ p, w: words(p.title) })).map(x => ({ ...x, after: x.w.every((w, i) => said[i] === w) }))
      .filter(x => x.w.length && (x.after || x.w.join(' ') === before.slice(-x.w.length).join(' '))).sort((a, b) => b.w.length - a.w.length)[0];
    if (!hit) return null;
    act.music = { from: 'playlist', id: hit.p.id, title: hit.p.title };
    for (let i = hit.after ? at : at - hit.w.length; i <= (hit.after ? at + hit.w.length : at); i++) used.add(i);
  }

  // Lengths ("30 menit", "1 jam", "setengah jam") and percentages, before clock times: both use numbers.
  let length = 0;
  t.forEach((x, i) => {
    if (used.has(i)) return;
    const next = t[i + 1], after = t[i + 2];
    if (x.n != null && x.mm == null && is(next, 'percent')) { act.volume = Math.min(100, x.n); used.add(i); used.add(i + 1); }
    else if (x.n != null && x.mm == null && is(next, 'minute') && !is(t[i - 1], 'past', 'less')) { length += x.n; used.add(i); used.add(i + 1); }
    else if ((x.n != null || is(x, 'half')) && x.mm == null && next?.w === 'jam' && after?.n == null && !is(t[i - 1], 'clock')) { length += is(x, 'half') ? 30 : x.n * 60; used.add(i); used.add(i + 1); }
  });

  // Clock: "jam 10 malam", "pukul 22:30", "jam setengah 8", "jam 7 lewat 15".
  for (let i = 0; i < t.length && out.hour == null; i++) {
    if (used.has(i) || !(is(t[i], 'clock') || t[i].mm != null)) continue;
    let k = is(t[i], 'clock') ? i + 1 : i;
    const halfway = is(t[k], 'half');
    if (halfway) k++;
    if (t[k]?.n == null || used.has(k) || t[k].n > 24) continue;
    let h = t[k].n, m = t[k].mm ?? 0;
    for (let j = i; j <= k; j++) used.add(j);
    if (is(t[k + 1], 'past', 'less') && t[k + 2]?.n < 60) { m = is(t[k + 1], 'past') ? t[k + 2].n : -t[k + 2].n; used.add(k + 1); used.add(k + 2); k += 2; if (is(t[k + 1], 'minute')) used.add(++k); }
    if (halfway) m -= 30;
    const part = ['pm', 'morning', 'noon', 'afternoon', 'night'].find(p => t.slice(Math.max(0, i - 2), k + 3).some(x => is(x, p)));
    const total = ((h * 60 + m) + 1440) % 1440;
    h = Math.floor(total / 60); m = total % 60;
    out.hour = hourOf(h === 0 && part ? 12 : h, part); out.minute = m;
  }

  // Days: names, "senin sampai jumat", "hari kerja", "kecuali minggu".
  const days = new Set(), not = new Set();
  let skip = false, from = 0;
  t.forEach((x, i) => {
    if (used.has(i)) return;
    if (is(x, 'except')) skip = true;
    const d = ALL.find(n => is(x, `day${n}`));
    if (is(x, 'workdays')) [1, 2, 3, 4, 5].forEach(n => (skip ? not : days).add(n));
    if (is(x, 'weekend')) [6, 7].forEach(n => (skip ? not : days).add(n));
    if (!d) return;
    if (from && is(t[i - 1], 'range')) for (let n = from; n !== d; n = n % 7 + 1) (skip ? not : days).add(n);
    (skip ? not : days).add(d);
    from = d;
  });
  if (!days.size && (not.size || has('every', 'daily'))) ALL.forEach(n => days.add(n));
  out.days = [...days].filter(n => !not.has(n)).sort();

  if (out.hour == null) {
    if (has('headset')) out.trigger = 'headset';
    else if (has('charge')) out.trigger = 'charging';
    else return null;
    out.days = [];
    delete out.hour; delete out.minute;
  }

  // What to do.
  const blend = t.findIndex(x => is(x, 'blend'));
  if (blend >= 0) {
    act.blend = !t.slice(Math.max(0, blend - 2), blend).some(x => is(x, 'stop', 'not'));
    for (let i = Math.max(0, blend - 2); i <= blend; i++) if (is(t[i], 'stop', 'on', 'not', 'blend')) used.add(i);
  }
  const vol = t.findIndex((x, i) => !used.has(i) && is(x, 'volume'));
  if (vol >= 0 && act.volume == null) {
    const next = t.slice(vol + 1, vol + 3).find(x => x.n != null || LEVELS[x.w]);
    const level = next?.n ?? LEVELS[next?.w] ?? LEVELS[t[vol - 1]?.w]; // "volume 40", "volume low", "low volume"
    if (level != null) act.volume = Math.min(100, level);
  }
  if (length) act.sleep = Math.min(1440, length);
  else if (has('timer')) act.sleep = 0; // the last length used
  if (!act.music) {
    const mood = ['santai', 'galau', 'semangat'].find(m => has(m));
    const from = mood ?? (has('liked') ? 'liked' : has('top') ? 'top' : has('local') ? 'local' : has('resume', 'play', 'wake') ? 'resume' : has('stop') && act.sleep == null ? 'stop' : null);
    if (from) act.music = { from };
  }
  const mix = t.findIndex((x, i) => !used.has(i) && is(x, 'shuffle'));
  if (mix >= 0 && !is(t[mix - 1], 'not')) act.shuffle = true;
  if (has('wake')) act.alarm = true;
  return Object.keys(act).length ? out : null;
}
