// Settings: what each one stores, what it refuses, and that it actually changes what happens.
const test = require('node:test');
const assert = require('node:assert');
const { start, daysAgo } = require('./helpers');
const { plan } = require('../lib/notify');

test('settings start at sensible defaults and only accept real choices', async () => {
  const s = await start();
  try {
    await s.signIn('set@example.com');
    const d = (await s.get('/settings')).body;
    assert.deepEqual(d, {
      maxPerWeek: 1,
      notify: { checkins: true, reminders: true, hour: 19, until: 21 },
      defaults: { returnWindowDays: 7, warrantyMonths: 12 },
      privacy: { shareNotes: true, takeQuestions: true },
    });
    const ok = await s.post('/settings', { maxPerWeek: 3, notify: { hour: 9, until: 20 }, defaults: { returnWindowDays: 30, warrantyMonths: 24 }, privacy: { takeQuestions: false } });
    assert.equal(ok.status, 200);
    const now = (await s.get('/settings')).body;
    assert.equal(now.maxPerWeek, 3);
    assert.deepEqual(now.notify, { checkins: true, reminders: true, hour: 9, until: 20 });
    assert.deepEqual(now.defaults, { returnWindowDays: 30, warrantyMonths: 24 });
    assert.deepEqual(now.privacy, { shareNotes: true, takeQuestions: false });

    for (const bad of [{ maxPerWeek: 4 }, { notify: { until: 23 } }, { notify: { hour: 20, until: 19 } }, { defaults: { returnWindowDays: 3 } }, { defaults: { warrantyMonths: 100 } }]) {
      assert.equal((await s.post('/settings', bad)).status, 400, JSON.stringify(bad));
    }
    assert.equal((await s.get('/settings')).body.notify.until, 20, 'a refused change changes nothing');
    assert.equal((await s.client().get('/settings')).status, 401, 'signed out: no settings');
  } finally { s.app.close(); }
});

test('keeping notes private takes them off public pages but the numbers still count', async () => {
  const s = await start(undefined, { newAccountDays: 0 });
  try {
    const c = s.client();
    await c.signIn('quiet@example.com');
    const item = (await c.post('/items', { productId: 'sitwell-ergo', pricePaid: 21000, purchasedAt: daysAgo(400) })).body.id;
    const before = (await c.get('/products/sitwell-ergo')).body;
    assert.equal((await c.post(`/items/${item}/checkins`, { checkpoint: '1y', usage: 'daily', problem: 'none', rebuy: 'yes', valueToday: 15000, note: 'Quiet person note here.' })).status, 201);
    const visible = async () => (await s.client().get('/talk/sitwell-ergo')).body.notes.some((n) => n.text === 'Quiet person note here.');
    assert.ok(await visible());
    const noteId = (await s.client().get('/talk/sitwell-ergo')).body.notes.find((n) => n.text === 'Quiet person note here.').id;

    await c.post('/settings', { privacy: { shareNotes: false } });
    assert.ok(!(await visible()), 'gone from the product page');
    assert.equal((await s.client().get(`/notes/${noteId}`)).status, 404, 'and from its own page');
    const after = (await c.get('/products/sitwell-ergo')).body;
    const n = (card) => card.stats.find((x) => x.id === '1y').n;
    assert.equal(n(after), n(before) + 1, 'the answer still counts');

    await c.post('/settings', { privacy: { shareNotes: true } });
    assert.ok(await visible(), 'back when turned on again');
  } finally { s.app.close(); }
});

test("turning off shoppers' questions empties that part of the inbox", async () => {
  const s = await start(undefined, { newAccountDays: 0 });
  try {
    const owner = s.client();
    await owner.signIn('owner@example.com');
    await owner.post('/items', { productId: 'sitwell-ergo', pricePaid: 21000, purchasedAt: daysAgo(400) });
    const shopper = s.client();
    await shopper.signIn('shopper@example.com');
    const q = (await shopper.post('/talk/sitwell-ergo/questions', { text: 'Does the seat foam flatten after a year?' })).body.id;
    assert.ok((await owner.get('/inbox')).body.toAnswer.some((x) => x.id === q));
    await owner.post('/settings', { privacy: { takeQuestions: false } });
    assert.equal((await owner.get('/inbox')).body.toAnswer.length, 0);
  } finally { s.app.close(); }
});

test('the latest notification time is respected', () => {
  const t = Date.UTC(2026, 5, 1, 15, 30); // 21:00 in India
  const db = { settings: { maxPerWeek: 1, notify: { checkins: true, reminders: true, hour: 9, until: 22 } }, pushSubs: [{ tzOffset: -330 }], pushLog: [], items: [], checkins: [], breaks: [], products: [] };
  assert.notEqual(plan(db, t, 'me').reason, 'outside notification hours', 'allowed until 10pm');
  db.settings.notify.until = 20;
  assert.equal(plan(db, t, 'me').reason, 'outside notification hours');
});

test('signed-in devices: list them, sign one out, or all the others', async () => {
  const s = await start();
  try {
    const phone = s.client({ headers: { 'User-Agent': 'Phone' } });
    const laptop = s.client({ headers: { 'User-Agent': 'Laptop' } });
    const tablet = s.client({ headers: { 'User-Agent': 'Tablet' } });
    for (const c of [phone, laptop, tablet]) await c.signIn('many@example.com');
    const list = (await phone.get('/auth/sessions')).body.sessions;
    assert.equal(list.length, 3);
    assert.deepEqual(list.filter((x) => x.current).map((x) => x.device), ['Phone']);
    assert.ok(list.every((x) => !('tokenHash' in x) && !('token_hash' in x)), 'no secrets in the list');

    const tabletId = list.find((x) => x.device === 'Tablet').id;
    assert.equal((await phone.del(`/auth/sessions/${tabletId}`)).status, 200);
    assert.equal((await tablet.get('/me')).status, 401, 'tablet signed out');
    assert.equal((await phone.del(`/auth/sessions/${list.find((x) => x.current).id}`)).status, 400, "can't remove itself here");

    // Someone else can't sign out your devices.
    const stranger = s.client();
    await stranger.signIn('stranger@example.com');
    const laptopId = list.find((x) => x.device === 'Laptop').id;
    assert.equal((await stranger.del(`/auth/sessions/${laptopId}`)).status, 404);
    assert.equal((await laptop.get('/me')).status, 200);

    assert.equal((await phone.post('/auth/logout-others')).body.signedOut, 1);
    assert.equal((await laptop.get('/me')).status, 401);
    assert.equal((await phone.get('/me')).status, 200, 'this device stays signed in');
  } finally { s.app.close(); }
});

test('changing email needs a code sent to the new address, and never takes over another account', async () => {
  const s = await start();
  try {
    await s.signIn('old@example.com');
    await s.post('/items', { productId: 'sitwell-ergo', pricePaid: 21000, purchasedAt: daysAgo(30) });
    assert.equal((await s.post('/auth/email/start', { email: 'old@example.com' })).status, 400, 'same address');
    assert.equal((await s.post('/auth/email/start', { email: 'new@example.com' })).status, 200);
    assert.equal((await s.post('/auth/email/verify', { email: 'new@example.com', code: '000000' === s.codes.get('new@example.com') ? '111111' : '000000' })).status, 400, 'wrong code');
    const ok = await s.post('/auth/email/verify', { email: 'new@example.com', code: s.codes.get('new@example.com') });
    assert.equal(ok.status, 200);
    assert.equal((await s.get('/auth/me')).body.user.email, 'new@example.com');
    assert.equal((await s.get('/me')).body.items.length, 1, 'same account, same things');

    // Signing in with the new address reaches the same account; the old one starts a new, empty one.
    const again = s.client();
    await again.signIn('new@example.com');
    assert.equal((await again.get('/me')).body.items.length, 1);

    const other = s.client();
    await other.signIn('taken@example.com');
    await s.post('/auth/email/start', { email: 'taken@example.com' });
    assert.equal((await s.post('/auth/email/verify', { email: 'taken@example.com', code: s.codes.get('taken@example.com') })).status, 409);
    assert.equal((await s.get('/auth/me')).body.user.email, 'new@example.com', 'unchanged');
    assert.equal((await s.client().post('/auth/email/start', { email: 'x@example.com' })).status, 401, 'signed out');
  } finally { s.app.close(); }
});
