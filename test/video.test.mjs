import test from 'node:test';
import assert from 'node:assert/strict';
import { Shape, levelFor, levelName } from '../renderer/js/video-shape.mjs';
import { look, QUALITY } from '../lib/yt-frame.mjs';

const film = { ratio: 16 / 9, edge: { x: 0, y: .128 } };
const near = (a, b) => assert.ok(Math.abs(a - b) < .02, `${a} is not near ${b}`);

test('the bars of a film go once they were seen several times', () => {
  const s = new Shape();
  s.add(film); s.add(film);
  near(s.cut.ratio, 16 / 9);
  s.add(film);
  near(s.cut.ratio, 2.39); near(s.cut.y, .128);
});
test('dark scenes and texts on black are no bars', () => {
  const s = new Shape();
  for (const y of [.31, .22, .27, .19, .24]) s.add({ ratio: 16 / 9, edge: { x: 0, y } });
  assert.equal(s.cut.y, 0);
  for (let i = 0; i < 5; i++) s.add({ ratio: 16 / 9, edge: { x: .2, y: .45 } }); // a title
  for (let i = 0; i < 5; i++) s.add({ ratio: 16 / 9, edge: null }); // all black
  assert.equal(s.looks, 5);
});
test('a picture that shows in the bars gets its room back at once', () => {
  const s = new Shape();
  for (let i = 0; i < 6; i++) s.add(film);
  s.add({ ratio: 16 / 9, edge: { x: 0, y: 0 } });
  near(s.cut.ratio, 16 / 9);
});
test('another quality does not move the frame', () => {
  const s = new Shape();
  for (let i = 0; i < 3; i++) s.add(film);
  const before = s.cut.y;
  s.add({ ratio: 1.775, edge: { x: 0, y: .125 } });
  assert.equal(s.cut.y, before);
});
test('an old narrow clip and an upright one keep their own shape', () => {
  const s = new Shape();
  for (let i = 0; i < 3; i++) s.add({ ratio: 16 / 9, edge: { x: .125, y: 0 } });
  near(s.cut.ratio, 4 / 3);
  const up = new Shape(); up.add({ ratio: 9 / 16, edge: { x: 0, y: 0 } });
  near(up.cut.ratio, 9 / 16);
});
test('the wished quality, or the best below it', () => {
  const levels = ['2160p60', '1440p', '1080p', '720p', '144p'].map(label => ({ q: label, label }));
  assert.equal(levelFor(levels, 0), null);
  assert.equal(levelFor(levels, 1080).label, '1080p');
  assert.equal(levelFor(levels.slice(3), 1080).label, '720p');
  assert.equal(levelFor(levels.slice(0, 2), 720).label, '1440p');
  assert.equal(levelFor([], 1080), null);
  assert.equal(levelName('2160p60'), '2160p60 4K'); assert.equal(levelName('1080p'), '1080p HD'); assert.equal(levelName('720p'), '720p');
});
test('only names of qualities get into the frame', () => {
  for (const q of ['auto', 'hd1080', 'tiny', 'highres']) assert.ok(QUALITY.test(q));
  for (const q of ["hd1080');alert(1)//", '', 'null', undefined]) assert.ok(!QUALITY.test(q));
  assert.doesNotThrow(() => new Function(`return (${look})`)); // it travels as text
});
