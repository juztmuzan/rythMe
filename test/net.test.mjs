import test from 'node:test';
import assert from 'node:assert/strict';
import { fetch } from '../lib/net.mjs';

test('a request gets an end, unless it brings its own', async t => {
  const seen = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => { seen.push(init); return new Response('ok'); });
  const own = new AbortController().signal;
  assert.equal(await (await fetch('https://example.com', { method: 'POST' })).text(), 'ok');
  await fetch('https://example.com', { signal: own });
  assert.equal(seen[0].method, 'POST');
  assert.ok(seen[0].signal instanceof AbortSignal);
  assert.equal(seen[1].signal, own);
});

test('a silent server is told in words; other errors stay as they are', async t => {
  let error = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
  t.mock.method(globalThis, 'fetch', async () => { throw error; });
  await assert.rejects(fetch('https://example.com'), e => !/aborted/.test(e.message) && e.cause === error);
  error = new TypeError('fetch failed');
  await assert.rejects(fetch('https://example.com'), error);
});
