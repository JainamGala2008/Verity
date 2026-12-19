// Run with: node --test
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { openDb } = require('../lib/db');
const { createAuth, normalizeEmail, rateLimiter, MAX_ATTEMPTS, CODE_TTL_MS, SESSION_TTL_MS } = require('../lib/auth');
const { start, daysAgo } = require('./helpers');

const T0 = Date.UTC(2026, 11, 10, 12, 0);

function setup(opts = {}) {
  const repo = openDb(':memory:');
  const sent = [];
  const auth = createAuth(repo, { secret: crypto.randomBytes(32), sendCode: async (email, code) => sent.push({ email, code }), ...opts });
  const lastCode = () => sent[sent.length - 1].code;
  const req = (setCookie) => ({ headers: { cookie: setCookie ? setCookie.split(';')[0] : '' } });
  return { repo, auth, sent, lastCode, req };
}
const wrong = (code) => String((Number(code) + 1) % 1e6).padStart(6, '0');

test('emails are normalised and checked', () => {
  assert.equal(normalizeEmail('  Ana@Example.COM '), 'ana@example.com');
  assert.equal(normalizeEmail('not-an-email'), null);
  assert.equal(normalizeEmail(''), null);
  assert.equal(normalizeEmail(`${'a'.repeat(250)}@x.io`), null);
});

test('a correct code signs you in once; the code cannot be reused', async () => {
  const { auth, lastCode, req } = setup();
  await auth.start('ana@example.com', '1.1.1.1', T0);
  const code = lastCode();
  assert.match(code, /^\d{6}$/);
  const r = auth.verify('ANA@example.com', code, { ip: '1.1.1.1' }, T0 + 1000);
  assert.equal(r.user.email, 'ana@example.com');
  assert.equal(r.created, true);
  assert.match(r.setCookie, /HttpOnly/);
  assert.match(r.setCookie, /SameSite=Lax/);
  assert.equal(auth.userFor(req(r.setCookie), T0 + 2000).user.email, 'ana@example.com');
  assert.throws(() => auth.verify('ana@example.com', code, { ip: '1.1.1.1' }, T0 + 3000), /expired or was used up/);
});

test('signing in again finds the same account', async () => {
  const { auth, lastCode } = setup();
  await auth.start('ana@example.com', 'ip', T0);
  const a = auth.verify('ana@example.com', lastCode(), { ip: 'ip' }, T0);
  await auth.start('ana@example.com', 'ip', T0 + 1000);
  const b = auth.verify('ana@example.com', lastCode(), { ip: 'ip' }, T0 + 2000);
  assert.equal(a.user.id, b.user.id);
  assert.equal(b.created, false);
});

test('codes expire after 10 minutes', async () => {
  const { auth, lastCode } = setup();
  await auth.start('ana@example.com', 'ip', T0);
  assert.throws(() => auth.verify('ana@example.com', lastCode(), { ip: 'ip' }, T0 + CODE_TTL_MS + 1), /expired/);
});

test('five wrong tries use the code up, even if the right one comes next', async () => {
  const { auth, lastCode } = setup();
  await auth.start('ana@example.com', 'ip', T0);
  const code = lastCode();
  for (let i = 1; i < MAX_ATTEMPTS; i++) {
    assert.throws(() => auth.verify('ana@example.com', wrong(code), { ip: 'ip' }, T0), new RegExp(`${MAX_ATTEMPTS - i} tr(y|ies) left`));
  }
  assert.throws(() => auth.verify('ana@example.com', wrong(code), { ip: 'ip' }, T0), /last try/);
  assert.throws(() => auth.verify('ana@example.com', code, { ip: 'ip' }, T0), /expired or was used up/);
});

test('asking for a new code cancels the old one', async () => {
  const { auth, sent } = setup();
  await auth.start('ana@example.com', 'ip', T0);
  await auth.start('ana@example.com', 'ip', T0 + 1000);
  assert.throws(() => auth.verify('ana@example.com', sent[0].code === sent[1].code ? wrong(sent[0].code) : sent[0].code, { ip: 'ip' }, T0 + 2000));
  assert.ok(auth.verify('ana@example.com', sent[1].code, { ip: 'ip' }, T0 + 2000).user);
});

test('code requests are rate-limited per email and per IP', async () => {
  const { auth } = setup();
  for (let i = 0; i < 3; i++) await auth.start('ana@example.com', 'ip-a', T0 + i);
  await assert.rejects(auth.start('ana@example.com', 'ip-b', T0 + 10), /Too many codes.*15 minutes/);
  await auth.start('ana@example.com', 'ip-b', T0 + 15 * 60000 + 10); // window passed
  const many = setup().auth;
  for (let i = 0; i < 20; i++) await many.start(`p${i}@example.com`, 'same-ip', T0);
  await assert.rejects(many.start('another@example.com', 'same-ip', T0), /Too many codes/);
});

test('rate limiter counts within its window only', () => {
  const l = rateLimiter();
  assert.equal(l.take('k', 2, 1000, 0), 0);
  assert.equal(l.take('k', 2, 1000, 10), 0);
  assert.equal(l.take('k', 2, 1000, 20), 980);
  assert.equal(l.take('k', 2, 1000, 1001), 0);
});

test('sessions last 90 days, are extended when used, and end at sign-out', async () => {
  const { auth, lastCode, req } = setup();
  await auth.start('ana@example.com', 'ip', T0);
  const { setCookie } = auth.verify('ana@example.com', lastCode(), { ip: 'ip' }, T0);
  assert.equal(auth.userFor(req(setCookie), T0 + SESSION_TTL_MS + 1), null, 'unused for 90 days: gone');

  await auth.start('ana@example.com', 'ip', T0 + 1);
  const s2 = auth.verify('ana@example.com', lastCode(), { ip: 'ip' }, T0 + 1);
  const used = auth.userFor(req(s2.setCookie), T0 + 60 * 86400000);
  assert.ok(used.setCookie, 'using it renews the cookie');
  assert.ok(auth.userFor(req(s2.setCookie), T0 + 120 * 86400000), 'still valid 60 days after last use');

  auth.logout(req(s2.setCookie));
  assert.equal(auth.userFor(req(s2.setCookie), T0 + 120 * 86400000), null);
});

test('the database never holds a usable code or session token', async () => {
  const { repo, auth, lastCode } = setup();
  await auth.start('ana@example.com', 'ip', T0);
  const code = lastCode();
  const row = repo.sql.prepare('SELECT code_hash FROM login_codes').get();
  assert.ok(!row.code_hash.includes(code));
  const { setCookie } = auth.verify('ana@example.com', code, { ip: 'ip' }, T0);
  const token = setCookie.split(';')[0].split('=')[1];
  const s = repo.sql.prepare('SELECT token_hash FROM sessions').get();
  assert.notEqual(s.token_hash, token);
  assert.equal(token.length, 43); // 32 random bytes
});

test('secure cookies when served over HTTPS', async () => {
  const { auth, lastCode } = setup({ secureCookies: true });
  await auth.start('ana@example.com', 'ip', T0);
  assert.match(auth.verify('ana@example.com', lastCode(), { ip: 'ip' }, T0).setCookie, /; Secure/);
});

// ---------- over HTTP ----------

test('browsing works signed out; your own things need sign-in', async () => {
  const s = await start();
  const anon = s.client();
  try {
    assert.equal((await anon.get('/products')).status, 200);
    assert.equal((await anon.get('/products/sitwell-ergo')).status, 200);
    assert.deepEqual((await anon.get('/auth/me')).body, { user: null });
    for (const [m, p] of [['get', '/me'], ['get', '/export'], ['post', '/items'], ['post', '/settings'], ['get', '/push/key'], ['del', '/items/x']]) {
      const r = await anon[m](p);
      assert.equal(r.status, 401, `${m} ${p}`);
    }
  } finally {
    await s.app.close();
  }
});

test('sign in, use the app, sign out, over HTTP', async () => {
  const s = await start();
  try {
    const st = await s.post('/auth/start', { email: 'Ana@Example.com' });
    assert.deepEqual(st.body, { sent: true, email: 'ana@example.com' });
    const bad = await s.post('/auth/verify', { email: 'ana@example.com', code: wrong(s.codes.get('ana@example.com')) });
    assert.equal(bad.status, 400);
    assert.match(bad.body.error, /4 tries left/);
    const ok = await s.post('/auth/verify', { email: 'ana@example.com', code: s.codes.get('ana@example.com') });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.created, true);
    assert.deepEqual((await s.get('/auth/me')).body, { user: { email: 'ana@example.com' } });
    assert.equal((await s.post('/items', { productId: 'sitwell-ergo', pricePaid: 21000, purchasedAt: daysAgo(30) })).status, 201);

    const out = await s.post('/auth/logout');
    assert.match(out.setCookie, /Max-Age=0/);
    assert.equal((await s.get('/me')).status, 401);

    // Back in: same account, same things.
    await s.signIn('ana@example.com');
    assert.equal((await s.get('/me')).body.items.length, 1);
  } finally {
    await s.app.close();
  }
});

test('two people each see only their own things', async () => {
  const s = await start();
  const a = s.client();
  const b = s.client();
  try {
    await a.signIn('a@example.com');
    await b.signIn('b@example.com');
    const item = (await a.post('/items', { productId: 'sitwell-ergo', pricePaid: 21000, purchasedAt: daysAgo(400) })).body.id;
    assert.equal((await b.get('/me')).body.items.length, 0);
    assert.equal((await b.get('/export')).body.items.length, 0);
    assert.equal((await b.del(`/items/${item}`)).status, 404);
    assert.equal((await b.post(`/items/${item}/checkins`, { checkpoint: '1y', usage: 'daily', problem: 'none', rebuy: 'yes', valueToday: 1 })).status, 404);
    assert.equal((await a.get('/me')).body.items.length, 1);
  } finally {
    await s.app.close();
  }
});

test('requests from another site, or not sent as JSON, are refused', async () => {
  const s = await start();
  try {
    await s.signIn('ana@example.com');
    const evil = await s.post('/items', { productId: 'sitwell-ergo', pricePaid: 1, purchasedAt: daysAgo(1) }, { Origin: 'https://evil.example' });
    assert.equal(evil.status, 403);
    const noOrigin = await s.post('/settings', { maxPerWeek: 2 }, { Origin: '' });
    assert.equal(noOrigin.status, 403);
    const form = await s.post('/settings', { maxPerWeek: 2 }, { 'Content-Type': 'text/plain' });
    assert.equal(form.status, 415);
    // Sign-in itself is protected the same way, so another site can't spam codes or sign you in.
    assert.equal((await s.client().post('/auth/start', { email: 'x@example.com' }, { Origin: 'https://evil.example' })).status, 403);
    assert.equal((await s.get('/me')).body.settings.maxPerWeek, 1, 'nothing changed');
  } finally {
    await s.app.close();
  }
});

test('a made-up or tampered cookie is just "signed out"', async () => {
  const s = await start();
  const c = s.client();
  try {
    c.cookie = 'verity_session=' + 'A'.repeat(43);
    assert.equal((await c.get('/me')).status, 401);
    c.cookie = 'verity_session=' + 'A'.repeat(500);
    assert.equal((await c.get('/me')).status, 401);
  } finally {
    await s.app.close();
  }
});
