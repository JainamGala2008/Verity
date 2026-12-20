'use strict';
// The fixes for what was still easy to get wrong or to game: monthly prices for memberships and
// apps, one receipt photo verifying several accounts, piles of new accounts from one network, and
// what the figures would be if the owners who went quiet had all given the worst answer.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { start, tmpDir, daysAgo, DAY } = require('./helpers');
const { createAuth } = require('../lib/auth');
const { productCard } = require('../lib/aggregate');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const photo = (extra = '') => `data:image/png;base64,${Buffer.concat([PNG, Buffer.from(extra)]).toString('base64')}`;

test('a monthly membership price is saved as a yearly one', async (t) => {
  const s = await start(tmpDir(), { demo: false });
  t.after(() => s.app.close());
  await s.signIn('gym@example.com');
  const add = (body) => s.post('/items', { newProduct: { name: `Gym ${Math.random()}`, category: 'membership' }, purchasedAt: daysAgo(30), ...body });
  const monthly = await add({ pricePaid: 2000, pricePeriod: 'month' });
  const yearly = await add({ pricePaid: 24000, pricePeriod: 'year' });
  const unsaid = await add({ pricePaid: 24000 });
  const prices = (await s.get('/me')).body.items.map((i) => [i.id, i.pricePaid]);
  const priceOf = (id) => prices.find(([x]) => x === id)[1];
  assert.strictEqual(priceOf(monthly.body.id), 24000);
  assert.strictEqual(priceOf(yearly.body.id), 24000);
  assert.strictEqual(priceOf(unsaid.body.id), 24000, 'with no period given, a membership price is yearly as before');

  // Only memberships and apps have a period: a chair bought for 2000 cost 2000.
  const chair = await s.post('/items', { newProduct: { name: 'Desk chair', category: 'furniture' }, pricePaid: 2000, pricePeriod: 'month', purchasedAt: daysAgo(30) });
  assert.strictEqual((await s.get('/me')).body.items.find((i) => i.id === chair.body.id).pricePaid, 2000);
  assert.strictEqual((await add({ pricePaid: 10, pricePeriod: 'week' })).status, 400);
});

test('a receipt photo proves a purchase on one account only', async (t) => {
  const s = await start(tmpDir(), { demo: false });
  t.after(() => s.app.close());
  const a = s.client();
  const b = s.client();
  await a.signIn('a@example.com');
  await b.signIn('b@example.com');
  const item = (c, receipt) => c.post('/items', { newProduct: { name: 'Blender', category: 'kitchen' }, pricePaid: 3000, purchasedAt: daysAgo(100), receipt });

  const first = await item(a, photo());
  assert.strictEqual(first.status, 201);
  // One order, two things on the same receipt: fine on your own account.
  const second = await item(a, photo());
  assert.strictEqual(second.status, 201);
  // The same photo on someone else's account: refused, and nothing is added.
  const other = await item(b, photo());
  assert.strictEqual(other.status, 400);
  assert.match(other.body.error, /already proves a purchase on another account/);
  assert.strictEqual((await b.get('/me')).body.items.length, 0);
  // Adding it to an existing item later is refused too; a different photo is fine.
  const plain = await item(b, undefined);
  assert.strictEqual((await b.post(`/items/${plain.body.id}/receipt`, { receipt: photo() })).status, 400);
  assert.strictEqual((await b.post(`/items/${plain.body.id}/receipt`, { receipt: photo('b') })).status, 200);

  // Deleting one of a's two things keeps the photo the other still uses.
  const aId = s.app.repo.getUserByEmail('a@example.com').id;
  const dir = path.join(s.dataDir, 'receipts', aId);
  assert.strictEqual(fs.readdirSync(dir).length, 1, 'one file for the shared receipt');
  await a.del(`/items/${first.body.id}`);
  assert.strictEqual(fs.readdirSync(dir).length, 1);
  await a.del(`/items/${second.body.id}`);
  assert.strictEqual(fs.readdirSync(dir).length, 0);
  // Once no account uses it, the photo is free to use again.
  assert.strictEqual((await item(b, photo())).status, 201);
});

test('one network can only create so many new accounts a day; signing in is never limited by it', async () => {
  const users = new Map();
  const repo = {
    getUserByEmail: (e) => users.get(e) || null,
    unclaimedLocalUser: () => null,
    getLoginCode: (e) => ({ id: e, codeHash: 'x', expiresAt: new Date(Date.now() + 60000).toISOString(), attempts: 0 }),
    replaceLoginCode() {}, deleteLoginCodes() {}, bumpLoginAttempts() {}, insertSession() {}, purgeExpired() {},
    ensureUser: (id, { email }) => users.set(email, { id, email }),
    tx: (fn) => fn(),
  };
  const auth = createAuth(repo, { secret: 'x', sendCode: async () => {}, newAccountsPerIp: 3, log: () => {} });
  // Every code is "right" here; this test is about the limit.
  const crypto = require('crypto');
  const hmac = (s) => crypto.createHmac('sha256', 'x').update(s).digest('base64url');
  repo.getLoginCode = (e) => ({ id: e, codeHash: hmac(`${e}:123456`), expiresAt: new Date(Date.now() + 3 * DAY).toISOString(), attempts: 0 });

  const t0 = Date.now();
  for (let i = 0; i < 3; i++) assert.ok(auth.verify(`n${i}@example.com`, '123456', { ip: '1.2.3.4' }, t0).created);
  assert.throws(() => auth.verify('n3@example.com', '123456', { ip: '1.2.3.4' }, t0), /Too many new accounts from this network today/);
  assert.ok(auth.verify('n3@example.com', '123456', { ip: '5.6.7.8' }, t0).created, 'another network is separate');
  assert.ok(!auth.verify('n0@example.com', '123456', { ip: '1.2.3.4' }, t0).created, 'an existing account still signs in');
  assert.ok(auth.verify('n4@example.com', '123456', { ip: '1.2.3.4' }, t0 + DAY + 1000).created, 'the next day it is allowed again');
});

test('the card says what the figures would be if every owner who went quiet had given the worst answer', () => {
  const now = Date.now();
  const iso = (t) => new Date(t).toISOString();
  const product = { id: 'p', name: 'Thing', brand: 'B', category: 'other', demo: false };
  const items = [];
  const checkins = [];
  // 20 owners, all in the app since buying it 2 years ago; 15 answered at 1 year, 5 went quiet.
  for (let i = 0; i < 20; i++) {
    const bought = now - 800 * DAY;
    items.push({ id: `i${i}`, userId: `u${i}`, productId: 'p', pricePaid: 1000, purchasedAt: iso(bought), addedAt: iso(bought), verified: false, status: 'owned' });
    if (i < 15) checkins.push({ id: `c${i}`, itemId: `i${i}`, productId: 'p', checkpoint: '1y', createdAt: iso(bought + 370 * DAY), usage: i < 12 ? 'daily' : 'stopped', problem: 'none', rebuy: i < 9 ? 'yes' : 'no', valueToday: 500 });
  }
  const card = productCard({ products: [product], items, checkins, breaks: [], users: [] }, 'p', now);
  const y1 = card.stats.find((c) => c.id === '1y');
  assert.strictEqual(y1.n, 15);
  assert.strictEqual(y1.silent, 5);
  assert.ok(Math.abs(y1.stillUsing - 12 / 15) < 1e-9);
  assert.ok(Math.abs(y1.ifSilentWorst.stillUsing - 12 / 20) < 1e-9, 'as if the 5 quiet owners had all stopped');
  assert.ok(Math.abs(y1.ifSilentWorst.rebuy - 9 / 20) < 1e-9);
});
