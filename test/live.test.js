// Going live: settings checks, real email, sample-data switch, backups, headers.
// Run with: node --test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { loadConfig, checkConfig } = require('../lib/config');
const { apiSender, message } = require('../lib/email');
const { backupIfDue, listBackups } = require('../lib/backup');
const { start, tmpDir, daysAgo, DAY } = require('./helpers');

const LIVE = {
  BASE_URL: 'https://twoyearslater.example', EMAIL_PROVIDER: 'resend', EMAIL_API_KEY: 're_test',
  EMAIL_FROM: 'Two Years Later <codes@twoyearslater.example>', VAPID_SUBJECT: 'mailto:me@twoyearslater.example',
};

test('locally, nothing needs setting: sample data on, codes printed', () => {
  const cfg = loadConfig({});
  assert.equal(cfg.production, false);
  assert.equal(cfg.demo, true);
  assert.equal(cfg.port, 4173);
  assert.deepEqual(checkConfig(cfg), []);
});

test('the live site refuses to start with missing or unsafe settings', () => {
  assert.deepEqual(checkConfig(loadConfig(LIVE)), []);
  assert.equal(loadConfig(LIVE).demo, false, 'sample data off on the live site by default');
  assert.equal(loadConfig({ ...LIVE, DEMO_MODE: '1' }).demo, true);

  const problems = (env) => checkConfig(loadConfig(env)).join('\n');
  assert.match(problems({ ...LIVE, BASE_URL: 'http://twoyearslater.example' }), /https/);
  assert.match(problems({ ...LIVE, BASE_URL: 'https://x.example/app' }), /no path/);
  assert.match(problems({ ...LIVE, VAPID_SUBJECT: '' }), /VAPID_SUBJECT/);
  assert.match(problems({ ...LIVE, EMAIL_PROVIDER: '' }), /nobody could sign in/);
  assert.equal(problems({ ...LIVE, EMAIL_PROVIDER: '', ALLOW_CONSOLE_CODES: '1' }), '');
  assert.match(problems({ ...LIVE, EMAIL_PROVIDER: 'mailchimp' }), /resend or postmark/);
  assert.match(problems({ ...LIVE, EMAIL_API_KEY: '' }), /EMAIL_API_KEY/);
  assert.match(problems({ ...LIVE, EMAIL_FROM: 'nobody' }), /EMAIL_FROM/);
  assert.equal(loadConfig({ ...LIVE, BASE_URL: 'https://x.example/' }).baseUrl, 'https://x.example');
});

test('sign-in codes go out through Resend or Postmark', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, headers: init.headers, body: JSON.parse(init.body) }); return { status: 200 }; };

  await apiSender({ provider: 'resend', apiKey: 're_x', from: 'TYL <c@x.example>' }, { fetchImpl })('ana@example.com', '123456');
  assert.equal(calls[0].url, 'https://api.resend.com/emails');
  assert.equal(calls[0].headers.Authorization, 'Bearer re_x');
  assert.deepEqual(calls[0].body.to, ['ana@example.com']);
  assert.equal(calls[0].body.from, 'TYL <c@x.example>');
  assert.match(calls[0].body.subject, /123456/);
  assert.match(calls[0].body.text, /123456/);

  await apiSender({ provider: 'postmark', apiKey: 'pm_x', from: 'TYL <c@x.example>' }, { fetchImpl })('ana@example.com', '654321');
  assert.equal(calls[1].url, 'https://api.postmarkapp.com/email');
  assert.equal(calls[1].headers['X-Postmark-Server-Token'], 'pm_x');
  assert.equal(calls[1].body.To, 'ana@example.com');
  assert.match(calls[1].body.HtmlBody, /654321/);

  const refused = apiSender({ provider: 'resend', apiKey: 'bad', from: 'a@b.c' }, { fetchImpl: async () => ({ status: 403, text: async () => 'invalid key' }) });
  await assert.rejects(refused('ana@example.com', '111111'), /refused the email \(403\) invalid key/);
  assert.doesNotMatch(message('999999').text, /http/, 'no links in the email: just the code');
});

test("if the email can't be sent, sign-in says so and no code is left waiting", async () => {
  const logs = [];
  const s = await start(undefined, { sendCode: async () => { throw new Error('provider down'); }, log: (m) => logs.push(m) });
  try {
    const r = await s.post('/auth/start', { email: 'ana@example.com' });
    assert.equal(r.status, 502);
    assert.match(r.body.error, /couldn't send the email/);
    assert.equal(s.app.repo.getLoginCode('ana@example.com'), null);
    assert.ok(logs.some((l) => /provider down/.test(l)));
    assert.ok(!logs.some((l) => /\b\d{6}\b/.test(l)), 'the code is never logged');
  } finally {
    await s.app.close();
  }
});

test('with sample data off, a fresh site starts empty', async () => {
  const s = await start(undefined, { demo: false, newAccountDays: 0 });
  try {
    assert.equal((await s.get('/meta')).body.demo, false);
    assert.deepEqual((await s.get('/products')).body, []);
    await s.signIn('ana@example.com');
    await s.post('/items', { newProduct: { name: 'Real Kettle', category: 'kitchen' }, pricePaid: 2000, purchasedAt: daysAgo(10) });
    const list = (await s.get('/products')).body;
    assert.equal(list.length, 1);
    assert.equal(list[0].owners, 1);
  } finally {
    await s.app.close();
  }
});

test('turning sample data off hides it completely, and real numbers never include it', async () => {
  const dir = tmpDir();
  let s = await start(dir, { demo: true });
  await s.app.close();

  s = await start(dir, { demo: false, newAccountDays: 0 });
  try {
    assert.deepEqual((await s.get('/products')).body, []);
    assert.equal((await s.get('/products/sitwell-ergo')).status, 404);
    await s.signIn('ana@example.com');
    const add = await s.post('/items', { productId: 'sitwell-ergo', pricePaid: 21000, purchasedAt: daysAgo(400) });
    assert.equal(add.status, 400, "can't add to a hidden sample product");
    // Same name as a sample product: makes a real product rather than joining the sample one.
    const id = (await s.post('/items', { newProduct: { name: 'Sitwell Ergo Chair', category: 'furniture' }, pricePaid: 21000, purchasedAt: daysAgo(400) })).body.id;
    await s.post(`/items/${id}/checkins`, { checkpoint: '1y', usage: 'daily', problem: 'none', rebuy: 'yes', valueToday: 15000 });
    const list = (await s.get('/products')).body;
    assert.equal(list.length, 1);
    assert.notEqual(list[0].product.id, 'sitwell-ergo');
    const card = (await s.get(`/products/${list[0].product.id}`)).body;
    assert.equal(card.owners, 1);
    assert.equal(card.baseline, null, 'no comparison with sample products');
  } finally {
    await s.app.close();
  }
});

test('a backup is written once a day, is a working database, and old ones are pruned', async () => {
  const s = await start();
  const dir = path.join(s.dataDir, 'backups');
  try {
    const file = await s.app.backupTick();
    assert.ok(file && fs.existsSync(file));
    assert.equal(await s.app.backupTick(), null, 'only one a day');
    const copy = new DatabaseSync(file, { readOnly: true });
    assert.equal(copy.prepare('SELECT count(*) AS c FROM products').get().c, 20);
    copy.close();

    for (let i = 1; i <= 20; i++) fs.writeFileSync(path.join(dir, `app-${new Date(Date.now() - i * DAY).toISOString().slice(0, 10)}.db`), '');
    await backupIfDue(s.app.repo.sql, dir, { keep: 14, now: Date.now() + DAY });
    const left = listBackups(dir);
    assert.equal(left.length, 14);
    assert.equal(left[left.length - 1], `app-${new Date(Date.now() + DAY).toISOString().slice(0, 10)}.db`, 'newest kept');
  } finally {
    await s.app.close();
  }
});

test('every response carries safe headers; /healthz answers', async () => {
  const s = await start(undefined, { baseUrl: '' });
  try {
    const page = await fetch(`${s.origin}/`);
    const csp = page.headers.get('content-security-policy');
    assert.match(csp, /script-src 'self'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(page.headers.get('strict-transport-security'), null, 'no HSTS without HTTPS');
    const h = await fetch(`${s.origin}/healthz`);
    assert.equal(h.status, 200);
    assert.deepEqual(await h.json(), { ok: true });
    // The app's own page has no inline scripts the policy would block.
    assert.doesNotMatch(await page.text(), /<script>(?!<\/script>)|\son[a-z]+="/i);
  } finally {
    await s.app.close();
  }
});

test('over HTTPS: HSTS and Secure cookies', async () => {
  const s = await start(undefined, { baseUrl: 'https://twoyearslater.example' });
  try {
    const r = await fetch(`${s.origin}/healthz`);
    assert.match(r.headers.get('strict-transport-security'), /max-age=31536000/);
    const c = s.client({ headers: { Origin: 'https://twoyearslater.example' } });
    await c.post('/auth/start', { email: 'ana@example.com' });
    const v = await c.post('/auth/verify', { email: 'ana@example.com', code: s.codes.get('ana@example.com') });
    assert.match(v.setCookie, /; Secure/);
  } finally {
    await s.app.close();
  }
});
