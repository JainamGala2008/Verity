'use strict';
// What makes a purchase "verified" (its owner's answers count double). Only a receipt photo.
// Email imports are read in the browser and never reach the server, so "it came from an email
// file" is only the browser's word, and anyone could send it with made-up purchases.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { openDb } = require('../lib/db');
const { start } = require('./helpers');
const { makeTmp } = require('./tmp');

const DAY = 86400000;
const daysAgo = (d) => new Date(Date.now() - d * DAY).toISOString().slice(0, 10);
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test("an import claiming to come from an email file isn't verified; a receipt photo still verifies", async (t) => {
  const s = await start();
  t.after(() => s.app.close());
  await s.signIn('faker@example.com');
  // No email at all: just a request that says source: 'email'.
  const r = await s.post('/items/bulk', { source: 'email', items: [{ name: 'Made Up Laptop', category: 'other', pricePaid: 90000, purchasedAt: daysAgo(800) }] });
  assert.strictEqual(r.status, 201, JSON.stringify(r.body));
  let item = (await s.get('/export')).body.items.find((i) => i.merchant == null && i.pricePaid === 90000);
  assert.ok(item, 'imported item is there');
  assert.strictEqual(item.verified, false);
  assert.strictEqual(item.verifiedBy, null);

  assert.strictEqual((await s.post(`/items/${item.id}/receipt`, { receipt: PNG })).status, 200);
  item = (await s.get('/export')).body.items.find((i) => i.id === item.id);
  assert.strictEqual(item.verified, true);
  assert.strictEqual(item.verifiedBy, 'receipt');
});

test('things already imported as "verified by email" are un-verified; receipts stay verified', () => {
  const file = path.join(makeTmp('verity-verif-'), 'app.db');
  let repo = openDb(file);
  repo.ensureUser('u1');
  const base = { userId: 'u1', productId: 'sitwell-ergo', pricePaid: 20000, purchasedAt: '2025-01-01T00:00:00.000Z', addedAt: '2025-01-02T00:00:00.000Z', source: 'email', status: 'owned' };
  repo.insertProduct({ id: 'sitwell-ergo', name: 'Sitwell Ergo Chair', brand: 'Sitwell', category: 'furniture', predecessorId: null, demo: false, createdAt: '2025-01-01T00:00:00.000Z' });
  repo.insertItem({ ...base, id: 'r1', receipt: 'r1.jpg', verified: true, verifiedBy: 'receipt' });
  repo.insertItem({ ...base, id: 'm1', source: 'manual', verified: false, verifiedBy: null });
  // Write an old-style row directly, as the app did before this change.
  repo.sql.prepare("INSERT INTO items (id, user_id, product_id, price_paid, purchased_at, added_at, source, verified, verified_by, status) VALUES ('e1', 'u1', 'sitwell-ergo', 20000, '2025-01-01', '2025-01-02', 'email', 1, 'email', 'owned')").run();
  // Pretend migration 8 hasn't run yet, then reopen: it runs.
  repo.sql.prepare('DELETE FROM schema_migrations WHERE version = 8').run();
  repo.close();
  repo = openDb(file);
  const byId = Object.fromEntries(repo.listItemsForUser('u1').map((i) => [i.id, i]));
  assert.deepStrictEqual([byId.e1.verified, byId.e1.verifiedBy], [false, null], 'email-verified → unverified');
  assert.deepStrictEqual([byId.r1.verified, byId.r1.verifiedBy], [true, 'receipt'], 'receipt stays verified');
  assert.deepStrictEqual([byId.m1.verified, byId.m1.verifiedBy], [false, null]);
  assert.strictEqual(byId.e1.source, 'email', 'the item itself is kept');
  repo.close();
});

test('"verified by email" is never stored, from any path', () => {
  const repo = openDb(':memory:');
  repo.ensureUser('u1');
  repo.insertProduct({ id: 'p', name: 'P', brand: 'B', category: 'other', predecessorId: null, demo: false, createdAt: '2025-01-01T00:00:00.000Z' });
  repo.insertItem({ id: 'x', userId: 'u1', productId: 'p', pricePaid: 100, purchasedAt: '2025-01-01T00:00:00.000Z', addedAt: '2025-01-01T00:00:00.000Z', source: 'email', status: 'owned', verified: true, verifiedBy: 'email' });
  const [x] = repo.listItemsForUser('u1');
  assert.deepStrictEqual([x.verified, x.verifiedBy], [false, null]);
  repo.close();
});
