import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { candidates, fileIn, load, ownVersion, setUserData, update, updateIfDue } from '../lib/yt-module.mjs';

const DAY = 864e5, NOW = Date.now();
const entry = (name, body) => {
  const head = Buffer.alloc(512), data = Buffer.from(body);
  head.write(name, 0); head.write(data.length.toString(8).padStart(11, '0'), 124);
  return Buffer.concat([head, data, Buffer.alloc((512 - data.length % 512) % 512)]);
};
const pack = files => gzipSync(Buffer.concat([...Object.entries(files).map(([n, b]) => entry(n, b)), Buffer.alloc(1024)]));
const good = v => `export const version = '${v}', Innertube = {}, Parser = {};`;
const tgzOf = v => pack({ 'package/package.json': '{}', 'package/bundle/cf-worker.js': good(v), 'package/README.md': 'x'.repeat(600) });
const release = (version, age = 30, more = {}) => ({ age, version, repository: { url: 'git+https://github.com/LuanRT/YouTube.js.git' }, ...more,
  dist: { tarball: `https://registry.npmjs.org/youtubei.js/-/youtubei.js-${version}.tgz`, integrity: 'sha512-' + createHash('sha512').update(tgzOf(version)).digest('base64'),
    attestations: { provenance: { predicateType: 'https://slsa.dev/provenance/v1' } }, ...more.dist } });
const listing = (...list) => ({ versions: Object.fromEntries(list.map(r => [r.version, r])), time: Object.fromEntries(list.map(r => [r.version, new Date(NOW - r.age * DAY).toISOString()])) });
const picked = (...list) => candidates(listing(...list), '18.3.0', NOW).map(r => r.version);
const file = (v, shipped = '18.3.0') => `youtubei-${v}-over-${shipped}.mjs`;

/** A folder of the app's own and an npm that offers `list`. */
async function setup(t, ...list) {
  const root = await mkdtemp(path.join(tmpdir(), 'rythme-ytm-')), dir = path.join(root, 'youtubei');
  t.after(() => rm(root, { recursive: true, force: true }));
  t.mock.method(console, 'log', () => {}); t.mock.method(console, 'warn', () => {});
  setUserData(root);
  const asked = [];
  t.mock.method(globalThis, 'fetch', async url => {
    asked.push(url);
    const v = /-(\d+\.\d+\.\d+)\.tgz$/.exec(url)?.[1];
    return new Response(v ? tgzOf(v) : JSON.stringify(listing(...list)));
  });
  const keep = v => { mkdirSync(dir, { recursive: true }); writeFileSync(path.join(dir, file(v)), good(v)); };
  // What the version in use can do (`again`: when asked a second time), and each new one: by its version, or all alike.
  const go = ({ before = ['search', 'radio'], after = before, again = before } = {}, asks = 0) => update({ shipped: '18.3.0', run: async m => {
    if (!m.includes('trial.mjs')) return asks++ ? again : before;
    return Array.isArray(after) ? after : after[/'(.+?)'/.exec(readFileSync(new URL(m), 'utf8'))[1]];
  } });
  const fetched = () => asked.splice(0).filter(u => u.endsWith('.tgz')).map(u => /-([\d.]+)\.tgz$/.exec(u)[1]);
  return { dir, asked, keep, go, fetched };
}

test('only a release that is newer, has aged and comes from the project itself is taken', () => {
  assert.deepEqual(picked(release('18.3.0'), release('18.4.0'), release('18.10.1'), release('18.9.2')), ['18.10.1']);
  assert.deepEqual(picked(release('18.4.0'), release('18.5.0', 6)), ['18.4.0'], 'younger than a week');
  assert.deepEqual(picked(release('17.9.0'), release('18.2.9'), release('19.0.0-beta.1')), []);
  assert.deepEqual(picked(release('18.4.0', 30, { deprecated: 'broken' })), []);
  assert.deepEqual(picked(release('18.4.0', 30, { repository: { url: 'git+https://github.com/someone/YouTube.js.git' } })), []);
  assert.deepEqual(picked(release('18.4.0', 30, { dist: { attestations: undefined } })), [], 'nobody vouches for where it was built');
  assert.deepEqual(picked(release('18.4.0', 30, { dist: { tarball: 'https://example.com/x.tgz' } })), []);
  assert.deepEqual(candidates({}, '18.3.0'), []);
});

test('the newest of every major version gets its turn, newest first', () => {
  assert.deepEqual(picked(release('18.4.0'), release('19.0.0'), release('20.0.0', 2), release('19.2.0'), release('18.5.0'), release('21.1.0')), ['21.1.0', '19.2.0', '18.5.0']);
});

test('a file is read out of a package', () => {
  assert.equal(String(fileIn(tgzOf('18.4.0'), 'package/bundle/cf-worker.js')), good('18.4.0'));
  assert.equal(fileIn(tgzOf('18.4.0'), 'package/nothing.js'), null);
});

test('a version that passes the trial is used from the next start, and replaces the one before', async t => {
  const { dir, keep, go } = await setup(t, release('18.4.0'), release('18.5.0'));
  keep('18.4.0');
  await go();
  assert.deepEqual(readdirSync(dir), [file('18.5.0')]);
  assert.equal((await load('18.3.0')).version, '18.5.0');
  assert.equal(ownVersion('18.5.0'), null, 'a new RythMe ships the same version');
  assert.equal(ownVersion('18.4.0'), null, 'or another one than it was tried beside');
});

test('a new major version is taken when it passes, and does not stand in the way when it fails', async t => {
  const { dir, go, fetched } = await setup(t, release('18.4.0'), release('19.1.0'));
  assert.match(await go({ after: { '19.1.0': ['search'], '18.4.0': ['search', 'radio'] } }), /18\.4\.0 is used/);
  assert.deepEqual(fetched(), ['19.1.0', '18.4.0']);
  assert.match(await go(), /19\.1\.0 is used/);
  assert.deepEqual(readdirSync(dir), [file('19.1.0')]);
  assert.equal((await load('18.3.0')).version, '19.1.0');
});

test('a version that can do less than the one in use is not taken', async t => {
  const { dir, go } = await setup(t, release('18.4.0'));
  assert.match(await go({ after: ['search'] }), /failed at: radio/);
  assert.deepEqual(readdirSync(dir), ['refused.json']);
});

test('without a working search nothing is taken, and one that has it is when YouTube has broken the old one', async t => {
  const { go } = await setup(t, release('18.4.0'));
  assert.match(await go({ before: [], after: ['radio'] }), /failed at: search/);
  assert.match(await go({ before: [], after: ['search'] }), /18\.4\.0 is used/);
});

test('YouTube out of reach for a moment lets nothing worse through, and is not held against a new version', async t => {
  const { dir, go } = await setup(t, release('19.0.0'));
  assert.match(await go({ before: [], after: ['search'], again: ['search', 'radio'] }), /failed at: radio/);
  await rm(dir, { recursive: true });
  assert.match(await go({ before: [], after: [] }), /failed at: search/);
  assert.match(await go(), /19\.0\.0 is used/, 'tried again the next day');
});

test('one that failed is not fetched every day: after a week, or once the one in use fails at the same', async t => {
  const { dir, go, fetched } = await setup(t, release('19.0.0')), list = path.join(dir, 'refused.json');
  const poor = { before: ['search', 'radio', 'home'], after: ['search', 'home'] };
  await go(poor);
  assert.deepEqual(fetched(), ['19.0.0']);
  assert.match(await go(poor), /failed a few days ago/);
  assert.deepEqual(fetched(), []);
  const old = JSON.parse(readFileSync(list, 'utf8'));
  old['19.0.0'].at -= 8 * DAY;
  writeFileSync(list, JSON.stringify(old));
  await go(poor);
  assert.deepEqual(fetched(), ['19.0.0'], 'a week later');
  assert.match(await go({ before: ['search', 'home'], after: ['search', 'home'] }), /19\.0\.0 is used/, 'the radio of the old one has stopped too');
  assert.deepEqual(readdirSync(dir), [file('19.0.0')]);
});

test('a damaged list of failures does no harm', async t => {
  const { dir, go } = await setup(t, release('18.4.0'));
  for (const text of ['{ "18.4', 'null', '[]', '{"18.4.0":null}', '{"18.4.0":{"at":1}}', `{"18.4.0":{"at":${Date.now()}}}`]) {
    await rm(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'refused.json'), text);
    assert.match(await go(), /18\.4\.0 is used/, text);
  }
});

test('a package with another checksum never runs', async t => {
  const { dir, go } = await setup(t, release('18.4.0', 30, { dist: { integrity: 'sha512-AAAA' } }));
  assert.match(await go({ after: ['search', 'radio'] }), /another checksum/);
  assert.equal(existsSync(path.join(dir, file('18.4.0'))), false);
});

test('a copy that does not open makes way for the shipped one', async t => {
  const { dir, keep } = await setup(t);
  keep('18.4.0');
  writeFileSync(path.join(dir, file('18.4.0')), 'export const half = ');
  assert.equal(typeof (await load('18.3.0')).Innertube.create, 'function');
  assert.deepEqual(readdirSync(dir), []);
  writeFileSync(path.join(dir, file('18.4.1')), 'export const Innertube = {};');
  assert.equal(typeof (await load('18.3.0')).Parser.parseItem, 'function');
});

test('npm is asked once a day, and again soon when it could not be reached', async t => {
  const { asked } = await setup(t), data = {}, store = { get: k => data[k], set: async (k, v) => { data[k] = v; } };
  await updateIfDue(store, { shipped: '18.3.0' }); await updateIfDue(store, { shipped: '18.3.0' });
  assert.equal(asked.length, 1);
  data.ytModuleLastCheck -= 25 * 3600e3;
  const before = data.ytModuleLastCheck;
  globalThis.fetch.mock.mockImplementation(async () => { throw new Error('offline'); });
  await updateIfDue(store, { shipped: '18.3.0' });
  assert.equal(data.ytModuleLastCheck, before);
});
