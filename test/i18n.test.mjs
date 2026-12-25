import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { EN } from '../renderer/js/en.mjs';
import { translator } from '../renderer/js/i18n-core.mjs';
import { startLang } from '../lib/i18n.mjs';
import { parseRoutine } from '../renderer/js/routine-text.js';

const root = new URL('../', import.meta.url);
const read = f => readFileSync(new URL(f, root), 'utf8');
const files = ['main.mjs', ...readdirSync(new URL('lib', root)).filter(f => f.endsWith('.mjs')).map(f => 'lib/' + f),
  ...readdirSync(new URL('renderer/js', root)).filter(f => f.endsWith('.js')).map(f => 'renderer/js/' + f)];

const plain = s => s.replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\n/g, '\n').replace(/\\(.)/g, '$1');
/** The key of a say`...` that starts at `i`, just past the backtick. */
function templateKey(src, i) {
  let key = '', n = 0;
  for (; src[i] !== '`'; i++) {
    if (src[i] === '\\') { key += src[i] + src[++i]; continue; }
    if (src[i] !== '$' || src[i + 1] !== '{') { key += src[i]; continue; }
    key += `{${n++}}`;
    for (let depth = 1, k = i + 2, inner = 0; ; k++) { // skip the expression, templates inside it included
      if (src[k] === '`') inner ^= 1;
      if (!inner && src[k] === '{') depth++;
      if (!inner && src[k] === '}' && --depth === 0) { i = k; break; }
    }
  }
  return plain(key);
}

test('every text has an English one', () => {
  const missing = [];
  for (const f of files) {
    const src = read(f);
    for (const m of src.matchAll(/\bsay\('((?:[^'\\]|\\.)*)'/g)) if (!(plain(m[1]) in EN)) missing.push(`${f}: ${m[1]}`);
    for (const m of src.matchAll(/\bsay`/g)) { const key = templateKey(src, m.index + 4); if (!(key in EN)) missing.push(`${f}: ${key}`); }
  }
  const html = read('renderer/index.html') + read('renderer/remote.html');
  for (const m of html.matchAll(/data-say="([^"]+)"|\{\{(.+?)\}\}/g)) if (!((m[1] ?? m[2]) in EN)) missing.push(m[1] ?? m[2]);
  assert.deepEqual(missing, []);
});

test('no text has two English ones', () => { // the later one would win everywhere: "Month" once became "Moon"
  const seen = new Map(), twice = [];
  for (const [, id, en] of read('renderer/js/en.mjs').matchAll(/(?<=[{,\n ])('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"):\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/g)) {
    if (seen.has(id) && seen.get(id) !== en) twice.push(`${id}: ${seen.get(id)} / ${en}`);
    seen.set(id, en);
  }
  assert.ok(seen.size > 1500);
  assert.deepEqual(twice, []);
});

test('English texts keep the same values, and fit where they are put', () => {
  const holes = s => [...new Set(s.match(/\{\d\}/g) ?? [])].sort().join();
  for (const [id, en] of Object.entries(EN)) for (const form of en.split('|')) assert.equal(holes(form), holes(id), id);
  for (const m of read('renderer/remote.html').matchAll(/\{\{(.+?)\}\}/g)) assert.doesNotMatch(EN[m[1]], /['"<>&]/, m[1]); // it lands inside quotes there
});

test('picking the text', () => {
  const en = translator('en'), id = translator('id'), n = 1;
  assert.deepEqual([en`${n} lagu`, en`${2} lagu`, en('{0} lagu', '1.046'), id`${n} lagu`], ['1 song', '2 songs', '1.046 songs', '1 lagu']);
  assert.deepEqual([en('Keluar'), en('Keluar##tray'), id('Keluar##tray')], ['Sign out', 'Quit', 'Keluar']);
  assert.equal(en`Hapus "${'{1} $& `'}"`, 'Delete "{1} $& `"'); // titles are put in as they are
});

test('the language the app starts in', () => {
  const id = { lang: 'id', stamp: 5 };
  assert.equal(startLang({ hasLibrary: false }), 'en');
  assert.equal(startLang({ hasLibrary: true }), 'id'); // from before there was a choice
  assert.equal(startLang({ hasLibrary: false, installed: id }), 'id');
  assert.equal(startLang({ saved: 'en', stamp: 5, hasLibrary: true, installed: id }), 'en'); // changed in the app since
  assert.equal(startLang({ saved: 'en', stamp: 4, hasLibrary: true, installed: id }), 'id'); // installed again
});

test('routines from an English sentence', () => {
  const lists = [{ id: 'g', title: 'Gym' }, { id: 'n', title: 'Late night' }], all = [1, 2, 3, 4, 5, 6, 7];
  const time = (hour, minute, days, actions) => ({ trigger: 'time', hour, minute, days, actions });
  const cases = {
    'every day at 10 pm play calm songs, stop after 30 minutes': time(22, 0, all, { sleep: 30, music: { from: 'santai' } }),
    'monday to friday at 6:30 am play playlist Gym shuffled at volume 40': time(6, 30, [1, 2, 3, 4, 5], { music: { from: 'playlist', id: 'g', title: 'Gym' }, volume: 40, shuffle: true }),
    'every weekday at 7am wake me up with my favourite songs': time(7, 0, [1, 2, 3, 4, 5], { music: { from: 'liked' }, alarm: true }),
    'play my Late night playlist at 9.15 p.m.': time(21, 15, [], { music: { from: 'playlist', id: 'n', title: 'Late night' } }),
    'every day except sunday at 11 pm turn off the music': time(23, 0, [1, 2, 3, 4, 5, 6], { music: { from: 'stop' } }),
    'weekends at midnight sleep timer 1 hour': time(0, 0, [6, 7], { sleep: 60 }),
    'mon-fri 3pm play most played': time(15, 0, [1, 2, 3, 4, 5], { music: { from: 'top' } }),
    'at quarter to 8 play workout music for an hour': time(7, 45, [], { sleep: 60, music: { from: 'semangat' } }),
    'when headphones connect, continue the last song': { trigger: 'headset', days: [], actions: { music: { from: 'resume' } } },
    'when charging turn on blend and low volume': { trigger: 'charging', days: [], actions: { blend: true, volume: 30 } },
  };
  for (const [text, want] of Object.entries(cases)) assert.deepEqual(parseRoutine(text, lists), want, text);
  for (const text of ['hello how are you', 'play calm songs', 'at 10 pm']) assert.equal(parseRoutine(text, lists), null, text);
});
