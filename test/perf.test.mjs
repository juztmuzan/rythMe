import test from 'node:test';
import assert from 'node:assert/strict';
import { autoLevel, decide, judge, EFFECTS } from '../renderer/js/perf.mjs';

const strong = { ram: 14000, cores: 16, hz: 144, software: false }, office = { ram: 8000, cores: 8, hz: 60, software: false }, old = { ram: 3900, cores: 4, hz: 60, software: false };
const count = e => EFFECTS.filter(k => e[k]).length;

test('the automatic mode follows the PC and the battery', () => {
  assert.deepEqual([strong, office, old].map(s => autoLevel(s)), ['max', 'balanced', 'saver']);
  assert.equal(autoLevel({ ...strong, software: true }), 'saver');
  assert.equal(autoLevel(strong, true), 'saver');
  assert.deepEqual([autoLevel(strong, false, 'balanced'), autoLevel(office, false, 'max'), autoLevel(strong, true, 'max')], ['balanced', 'max', 'saver']); // a test knows better
  assert.equal(decide({ level: 'max', specs: strong, lowBattery: true }).level, 'max'); // a mode picked by hand stays
});

test('modes switch their effects, and only what can work here counts', () => {
  assert.equal(count(decide({ level: 'max', specs: strong }).effects), EFFECTS.length);
  assert.equal(count(decide({ level: 'saver', specs: strong }).effects), 0);
  assert.equal(decide({ level: 'max', specs: office }).effects.highRefresh, false);
  const flat = decide({ level: 'max', specs: strong, glass: false }).effects;
  assert.deepEqual([flat.frost, flat.lens], [false, false]);
  const own = decide({ level: 'custom', custom: { frost: false }, specs: strong }).effects;
  assert.deepEqual([own.frost, own.lens, own.motion], [false, false, true]);
  assert.equal(decide({ level: 'nonsense', specs: office }).level, 'balanced');
});

test('the test judges smoothness against the screen', () => {
  const run = (ms, n = 300) => Array(n).fill(ms);
  assert.deepEqual([judge(run(6.94), 144).pick, judge(run(16.7), 60).pick], ['max', 'max']);
  assert.equal(judge(run(14), 144).pick, 'balanced');
  assert.equal(judge(run(40), 60).pick, 'saver');
  assert.equal(judge([...run(16.7, 80), ...run(33.4, 20)], 60).pick, 'balanced');
  assert.equal(judge([], 60).pick, 'saver');
});
