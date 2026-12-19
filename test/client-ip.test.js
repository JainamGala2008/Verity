'use strict';
// Rate limits key on the visitor's IP. Behind a proxy, that is the address the proxy added to
// X-Forwarded-For, never what the visitor put there themselves.
const test = require('node:test');
const assert = require('node:assert');
const { proxyHops, clientIp } = require('../lib/client-ip');
const { loadConfig, checkConfig } = require('../lib/config');
const { start } = require('./helpers');

const req = (xff, remote = '10.0.0.1') => ({ headers: xff == null ? {} : { 'x-forwarded-for': xff }, socket: { remoteAddress: remote } });

test('TRUST_PROXY is a number of proxies; old yes/no values still work', () => {
  assert.strictEqual(proxyHops(undefined), 0);
  assert.strictEqual(proxyHops(''), 0);
  assert.strictEqual(proxyHops('0'), 0);
  assert.strictEqual(proxyHops('false'), 0);
  assert.strictEqual(proxyHops('1'), 1);
  assert.strictEqual(proxyHops('true'), 1);
  assert.strictEqual(proxyHops('YES'), 1);
  assert.strictEqual(proxyHops('2'), 2);
  assert.ok(Number.isNaN(proxyHops('maybe')));
  assert.ok(Number.isNaN(proxyHops('-1')));
});

test('a TRUST_PROXY the app cannot read stops it from starting', () => {
  const problems = checkConfig(loadConfig({ TRUST_PROXY: 'maybe', ALLOW_CONSOLE_CODES: '1' }));
  assert.ok(problems.some((p) => /TRUST_PROXY/.test(p)), problems.join('; '));
  assert.ok(!checkConfig(loadConfig({ TRUST_PROXY: '1', ALLOW_CONSOLE_CODES: '1' })).some((p) => /TRUST_PROXY/.test(p)));
});

test('with no proxy, X-Forwarded-For is ignored', () => {
  assert.strictEqual(clientIp(req('6.6.6.6'), 0), '10.0.0.1');
});

test("with one proxy, the address it added (the last one) is the visitor's", () => {
  assert.strictEqual(clientIp(req('203.0.113.7'), 1), '203.0.113.7');
  // The visitor sent "X-Forwarded-For: 6.6.6.6"; the proxy appended their real address.
  assert.strictEqual(clientIp(req('6.6.6.6, 203.0.113.7'), 1), '203.0.113.7');
  assert.strictEqual(clientIp(req('1.1.1.1,2.2.2.2 ,  203.0.113.7'), 1), '203.0.113.7');
});

test('with two proxies, the second address from the right', () => {
  assert.strictEqual(clientIp(req('6.6.6.6, 203.0.113.7, 10.1.1.1'), 2), '203.0.113.7');
});

test("a request that didn't come through every proxy falls back to the connection's address", () => {
  assert.strictEqual(clientIp(req(null), 1), '10.0.0.1');
  assert.strictEqual(clientIp(req(''), 1), '10.0.0.1');
  assert.strictEqual(clientIp(req('203.0.113.7'), 2), '10.0.0.1');
});

test('a faked X-Forwarded-For no longer gets round the sign-in limit', async (t) => {
  const s = await start(undefined, { trustProxy: 1 });
  t.after(() => s.app.close());
  const c = s.client();
  // 20 sign-in codes per IP an hour. Each request claims a different address up front,
  // but the proxy's entry (the last one) is the same: they all count against one visitor.
  for (let i = 0; i < 20; i++) {
    const r = await c.post('/auth/start', { email: `x${i}@example.com` }, { 'X-Forwarded-For': `6.6.6.${i}, 203.0.113.7` });
    assert.strictEqual(r.status, 200, `request ${i + 1}: ${JSON.stringify(r.body)}`);
  }
  const blocked = await c.post('/auth/start', { email: 'x20@example.com' }, { 'X-Forwarded-For': '6.6.6.99, 203.0.113.7' });
  assert.strictEqual(blocked.status, 429, JSON.stringify(blocked.body));
  // A different real visitor is not affected.
  const other = await c.post('/auth/start', { email: 'y@example.com' }, { 'X-Forwarded-For': '203.0.113.8' });
  assert.strictEqual(other.status, 200, JSON.stringify(other.body));
});
