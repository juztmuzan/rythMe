import test from 'node:test';
import assert from 'node:assert/strict';
import { createWatch } from '../lib/watch.mjs';

test('another app counts as sounding only once it lasts, and never when it is rythMe itself', () => {
  let now = 1e6; const told = [];
  const w = createWatch({ ownPids: () => [10, 11], onChange: s => told.push(s), now: () => now });
  // The helper itself is not started here: only what it prints is fed in.
  Object.defineProperty(process, 'platform', { value: 'test' });
  w.set({ sound: true, screen: true });
  const feed = (text, times) => { for (let i = 0; i < times; i++) { w.line(text); now += 500; } };
  feed('10 1 0:0.9 11:0.8', 6);
  assert.deepEqual(told, []);
  feed('20 0 20:0.5', 2);
  feed('20 0 20:0.0', 2);
  assert.deepEqual(told, []);
  feed('20 0 20:0.5', 4);
  assert.deepEqual(told, [{ sound: true, screen: false }]);
  feed('20 0 20:0.0', 4);
  assert.equal(told.length, 1);
  feed('20 1 20:0.0', 6);
  assert.deepEqual(told.slice(1), [{ sound: true, screen: true }, { sound: false, screen: true }]);
  w.set({});
  assert.deepEqual(told.at(-1), { sound: false, screen: false });
});
