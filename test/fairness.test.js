// Public numbers with many users: who counts, how often, and how much one account can add.
// Run with: node --test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { start, daysAgo, DAY } = require('./helpers');

const answer = { checkpoint: '1y', usage: 'daily', problem: 'dead', problemPart: 'Gas lift', problemMonth: 9, rebuy: 'no', valueToday: 0 };
const stat1y = (card) => card.stats.find((s) => s.id === '1y');
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('a new account only counts in public numbers after 3 days', async () => {
  const s = await start();
  try {
    const before = (await s.get('/products/sitwell-ergo')).body;
    await s.signIn('new@example.com');
    const id = (await s.post('/items', { productId: 'sitwell-ergo', pricePaid: 21000, purchasedAt: daysAgo(400) })).body.id;
    assert.equal((await s.post(`/items/${id}/checkins`, answer)).status, 201);

    const me = (await s.get('/me')).body;
    assert.equal(me.account.countsPublicly, false);
    assert.ok(Math.abs(Date.parse(me.account.countsFrom) - (Date.now() + 3 * DAY)) < 60000);
    assert.deepStrictEqual((await s.get('/products/sitwell-ergo')).body.stats, before.stats, 'not counted yet');

    // Three days later (simulated by ageing the account):
    s.app.repo.sql.prepare('UPDATE users SET created_at = ? WHERE email = ?').run(new Date(Date.now() - 3 * DAY - 1000).toISOString(), 'new@example.com');
    s.app.clearCache();
    const after = (await s.get('/products/sitwell-ergo')).body;
    assert.equal(after.owners, before.owners + 1);
    assert.equal(stat1y(after).n, stat1y(before).n + 1);
    assert.equal((await s.get('/me')).body.account.countsPublicly, true);
  } finally {
    await s.app.close();
  }
});

test('owning the same thing twice still counts as one owner: the longest-owned one', async () => {
  const s = await start(undefined, { newAccountDays: 0 });
  try {
    const before = (await s.get('/products/sitwell-ergo')).body;
    await s.signIn('twice@example.com');
    const older = (await s.post('/items', { productId: 'sitwell-ergo', pricePaid: 21000, purchasedAt: daysAgo(420) })).body.id;
    const newer = (await s.post('/items', { productId: 'sitwell-ergo', pricePaid: 21000, purchasedAt: daysAgo(380) })).body.id;
    await s.post(`/items/${older}/checkins`, answer);
    await s.post(`/items/${newer}/checkins`, { ...answer, problem: 'none', rebuy: 'yes', valueToday: 20000 });

    const after = (await s.get('/products/sitwell-ergo')).body;
    assert.equal(after.owners, before.owners + 1);
    assert.equal(stat1y(after).n, stat1y(before).n + 1);
    const me = (await s.get('/me')).body;
    assert.equal(me.items.find((i) => i.id === older).counted, true);
    assert.equal(me.items.find((i) => i.id === newer).counted, false);

    // Remove the older one and the other takes its place.
    await s.del(`/items/${older}`);
    const swapped = (await s.get('/products/sitwell-ergo')).body;
    assert.equal(swapped.owners, before.owners + 1);
    assert.equal((await s.get('/me')).body.items[0].counted, true);
  } finally {
    await s.app.close();
  }
});

test('a reader is counted once per product per day, however often they refresh', async () => {
  const s = await start();
  const views = () => s.app.repo.getViewCount('kettlewise-af4');
  try {
    const anon = s.client();
    await anon.get('/auth/me'); // what the app does on load: the browser gets its id here
    assert.ok(anon.jar.get('verity_v'), 'browser id set on first visit');
    for (let i = 0; i < 4; i++) await anon.get('/products/kettlewise-af4');
    assert.equal(views(), 1);

    const other = s.client();
    await other.get('/auth/me');
    await other.get('/products/kettlewise-af4');
    assert.equal(views(), 2, 'a different browser is a different reader');

    await s.signIn('reader@example.com');
    await s.get('/products/kettlewise-af4');
    await s.get('/products/kettlewise-af4');
    assert.equal(views(), 3);

    // Without cookies, the network address stands in (so scripts can't inflate it either).
    const bot = s.client();
    for (let i = 0; i < 5; i++) { bot.jar.clear(); await bot.get('/products/kettlewise-af4'); }
    assert.equal(views(), 4);

    // Owners checking their own product's card don't count as readers.
    await s.get('/products/kettlewise-af4?owner=1');
    assert.equal(views(), 4);
  } finally {
    await s.app.close();
  }
});

test('one account can only add so much in a day', async () => {
  const s = await start(undefined, { limits: { itemsPerDay: 2, checkinsPerDay: 1, breaksPerItem: 1 } });
  try {
    await s.signIn('busy@example.com');
    const a = (await s.post('/items', { productId: 'sitwell-ergo', pricePaid: 21000, purchasedAt: daysAgo(400) })).body.id;
    const b = (await s.post('/items', { productId: 'foldone-14', pricePaid: 70000, purchasedAt: daysAgo(400) })).body.id;
    const third = await s.post('/items', { productId: 'kettlewise-af4', pricePaid: 6500, purchasedAt: daysAgo(10) });
    assert.equal(third.status, 429);
    assert.match(third.body.error, /in a day/);
    const bulk = await s.post('/items/bulk', { source: 'email', items: [{ name: 'Lamp', category: 'other', pricePaid: 900, purchasedAt: daysAgo(30) }] });
    assert.equal(bulk.status, 429);

    assert.equal((await s.post(`/items/${a}/checkins`, answer)).status, 201);
    assert.equal((await s.post(`/items/${b}/checkins`, answer)).status, 429);

    assert.equal((await s.post(`/items/${a}/breaks`, { part: 'Armrest' })).status, 201);
    assert.equal((await s.post(`/items/${a}/breaks`, { part: 'Wheel' })).status, 400);
  } finally {
    await s.app.close();
  }
});

test("receipts are kept per owner and nobody else can open them", async () => {
  const s = await start();
  const a = s.client();
  const b = s.client();
  try {
    await a.signIn('a@example.com');
    await b.signIn('b@example.com');
    const id = (await a.post('/items', { productId: 'sitwell-ergo', pricePaid: 21000, purchasedAt: daysAgo(100), receipt: PNG })).body.id;
    const item = (await a.get('/me')).body.items.find((i) => i.id === id);
    const userId = s.app.repo.getUserByEmail('a@example.com').id;
    assert.ok(fs.existsSync(path.join(s.dataDir, 'receipts', userId, item.receipt)));

    const res = (c) => fetch(`${s.origin}/api/receipts/${item.receipt}`, { headers: { Cookie: [...c.jar].map(([k, v]) => `${k}=${v}`).join('; ') } });
    assert.equal((await res(a)).status, 200);
    assert.equal((await res(b)).status, 404);

    await a.del(`/items/${id}`);
    assert.ok(!fs.existsSync(path.join(s.dataDir, 'receipts', userId, item.receipt)), 'deleted with the item');
  } finally {
    await s.app.close();
  }
});

test('receipts saved before per-owner folders are moved into them on start', async () => {
  const s = await start();
  const dir = s.dataDir;
  await s.signIn('old@example.com');
  const userId = s.app.repo.getUserByEmail('old@example.com').id;
  const id = (await s.post('/items', { productId: 'sitwell-ergo', pricePaid: 21000, purchasedAt: daysAgo(100), receipt: PNG })).body.id;
  const file = (await s.get('/me')).body.items.find((i) => i.id === id).receipt;
  await s.app.close();
  // Put it back where the old version kept it.
  fs.renameSync(path.join(dir, 'receipts', userId, file), path.join(dir, 'receipts', file));

  const again = await start(dir);
  try {
    assert.ok(fs.existsSync(path.join(dir, 'receipts', userId, file)));
    assert.ok(!fs.existsSync(path.join(dir, 'receipts', file)));
  } finally {
    await again.app.close();
  }
});
