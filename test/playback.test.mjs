import test from 'node:test';
import assert from 'node:assert/strict';
import { smartOrder, withoutWaiting, levelGain, inNight, nextAt, fadeFor, daysText, whenText } from '../renderer/js/timing.js';
import { parseRoutine } from '../renderer/js/routine-text.js';
import { compose, decompose, feelName, headroomDb, parseEq, parseIndex, filterDb, STARTS } from '../renderer/js/tone.js';

const seeded = s => () => (s = (s * 16807) % 2147483647) / 2147483647;

test('smart shuffle keeps every song once, artists apart, and recent songs for later', () => {
  const list = Array.from({ length: 60 }, (_, i) => ({ id: `s${i}`, artist: `Artis ${i % 6}` }));
  const now = Date.now(), last = new Map(list.slice(0, 20).map(t => [t.id, now - 36e5]));
  let near = 0, recentAt = 0;
  for (let s = 1; s <= 20; s++) {
    const out = smartOrder(list, { last, now, random: seeded(s * 77) });
    assert.deepEqual(out.map(t => t.id).sort(), list.map(t => t.id).sort());
    near += out.filter((t, i) => i && t.artist === out[i - 1].artist).length;
    recentAt += out.reduce((a, t, i) => a + (last.has(t.id) ? i : 0), 0) / 20;
  }
  assert.ok(near / 20 < 2, `neighbours by one artist: ${near / 20}`); // a plain shuffle gives about 9
  assert.ok(recentAt / 20 > 38, `recent songs sit at ${recentAt / 20}`); // a plain shuffle gives 29.5
});

test('moving a waiting song leaves the current one alone', () => {
  const q = ['a', 'b', 'c', 'b', 'd'].map(id => ({ id }));
  assert.deepEqual(withoutWaiting(q, 2, [{ id: 'b' }]), { queue: [{ id: 'a' }, { id: 'c' }, { id: 'd' }], index: 1 });
  assert.equal(withoutWaiting(q, 1, [{ id: 'b' }]).queue[1].id, 'b');
});

test('loudness follows the target, at most 3 dB up', () => {
  assert.equal(levelGain(-11.5, -16), -4.5);
  assert.equal(levelGain(-30, -16), 3);
  assert.equal(levelGain(-9, null), 0);
  assert.equal(levelGain(null, -16), 0);
});

test('night hours', () => {
  const at = (day, h, m = 0) => new Date(2026, 11, 20 + day, h, m); // 21 Dec 2026 is a Monday
  const s = { nights: { 1: 1260, 2: 60, 4: 1440 }, morning: 300 };
  assert.ok(inNight(s, at(1, 21)) && inNight(s, at(1, 23, 59)) && inNight(s, at(2, 4, 59)));
  assert.ok(!inNight(s, at(1, 20, 59)) && !inNight(s, at(2, 5)) && !inNight(s, at(2, 23)));
  assert.ok(!inNight(s, at(3, 0, 30)) && inNight(s, at(3, 1))); // Tuesday's night starts at 01.00
  assert.ok(!inNight(s, at(4, 23, 59)) && inNight(s, at(5, 0, 10))); // Thursday's at midnight
});

test('next time an alarm rings', () => {
  const now = new Date(2026, 11, 22, 8, 0); // Tuesday
  assert.equal(whenText(nextAt({ hour: 7, minute: 0, days: [] }, now), now), 'besok pukul 07.00');
  assert.equal(whenText(nextAt({ hour: 9, minute: 5, days: [2] }, now), now), 'hari ini pukul 09.05');
  assert.equal(nextAt({ hour: 8, minute: 0, days: [2] }, now).getDate(), 29);
  assert.deepEqual([daysText([1, 2, 3, 4, 5]), daysText([]), daysText([7]), daysText([1, 3])], ['Hari kerja', 'Sekali', 'Tiap Minggu', 'Sen, Rab']);
  assert.deepEqual([fadeFor(5), fadeFor(20), fadeFor(240)], [60, 120, 300]);
});

test('routines from a sentence', () => {
  const lists = [{ id: 'p1', title: 'Lagu malam' }, { id: 'p2', title: 'Lagu' }];
  const all = [1, 2, 3, 4, 5, 6, 7];
  const cases = {
    'tiap jam 10 malam putar lagu santai, matikan 30 menit': { trigger: 'time', hour: 22, minute: 0, days: all, actions: { music: { from: 'santai' }, sleep: 30 } },
    'setiap senin sampai jumat pukul 06.30 putar playlist Lagu malam acak volume 40%': { trigger: 'time', hour: 6, minute: 30, days: [1, 2, 3, 4, 5], actions: { music: { from: 'playlist', id: 'p1', title: 'Lagu malam' }, volume: 40, shuffle: true } },
    'jam setengah 8 pagi bangunkan dengan lagu favorit': { trigger: 'time', hour: 7, minute: 30, days: [], actions: { music: { from: 'liked' }, alarm: true } },
    'tiap hari kecuali minggu jam 11 malam matikan musik': { trigger: 'time', hour: 23, minute: 0, days: [1, 2, 3, 4, 5, 6], actions: { music: { from: 'stop' } } },
    'kalau headset tersambung lanjutkan lagu terakhir': { trigger: 'headset', days: [], actions: { music: { from: 'resume' } } },
    'saat ngecas nyalakan berbaur dan volume pelan': { trigger: 'charging', days: [], actions: { blend: true, volume: 30, music: undefined } },
    'akhir pekan jam 12 malam timer tidur 1 jam': { trigger: 'time', hour: 0, minute: 0, days: [6, 7], actions: { sleep: 60 } },
    'tiap jam 5 sore putar lagu yang paling sering diputar': { trigger: 'time', hour: 17, minute: 0, days: all, actions: { music: { from: 'top' } } },
  };
  for (const [text, want] of Object.entries(cases)) {
    const got = parseRoutine(text, lists);
    if (want.actions.music === undefined) delete want.actions.music;
    assert.deepEqual(got, want, text);
  }
  for (const text of ['', 'halo apa kabar', 'putar lagu santai', 'jam 10 malam', 'jam 7 putar playlist yang tidak ada']) assert.equal(parseRoutine(text, lists), null, text);
});

test('feel pad: a point survives the trip through the bands', () => {
  const p = decompose(compose({ x: 0.5, y: -0.4, bass: 0.3 }));
  for (const [k, v] of [['x', 0.5], ['y', -0.4], ['bass', 0.3]]) assert.ok(Math.abs(p[k] - v) < 0.06, `${k}: ${p[k]}`);
  assert.equal(feelName(p), 'Terang · Lapang');
  assert.equal(feelName(decompose(Array(10).fill(0))), 'Netral');
  assert.ok(STARTS.every(s => s[3].length === 10));
});

test('headroom and headphone corrections', () => {
  assert.equal(headroomDb(Array(10).fill(0)), 0);
  assert.ok(Math.abs(filterDb({ type: 'peaking', f: 1000, gain: 6, q: 1 }, 1000) - 6) < 0.01);
  assert.ok(Math.abs(filterDb({ type: 'lowshelf', f: 200, gain: 6 }, 20) - 6) < 0.1);
  assert.ok(Math.abs(filterDb({ type: 'highshelf', f: 2000, gain: -6 }, 18000) + 6) < 0.1);
  assert.ok(headroomDb([6, 5, 4, 2, 0, 0, 0, 0, 0, 0]) >= 6);
  const fix = parseEq('Preamp: -6.2 dB\nFilter 1: ON LSC Fc 105 Hz Gain 6.5 dB Q 0.70\nFilter 2: ON PK Fc 2500 Hz Gain -3.1 dB Q 1.41\nFilter 3: OFF PK Fc 10 Hz Gain 1 dB Q 1\n');
  assert.deepEqual(fix.filters, [{ type: 'lowshelf', f: 105, gain: 6.5, q: 0.7 }, { type: 'peaking', f: 2500, gain: -3.1, q: 1.41 }]);
  assert.equal(parseEq('bukan berkas eq'), null);
  assert.deepEqual(parseIndex('# Index\n- [Moondrop Chu](./crinacle/711%20in-ear/Moondrop%20Chu) by crinacle on 711\n- [X (ANC on)](./a/b/X%20(ANC%20on)) by oratory1990\n'),
    [{ name: 'Moondrop Chu', dir: 'crinacle/711 in-ear/Moondrop Chu', by: 'crinacle' }, { name: 'X (ANC on)', dir: 'a/b/X (ANC on)', by: 'oratory1990' }]);
});
