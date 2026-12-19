// Run with: node --test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { openDb, insertData } = require('../lib/db');
const { importJson } = require('../lib/import-json');
const { seed } = require('../lib/seed');
const { productCard, productSummary, indexDb } = require('../lib/aggregate');
const { meView, notifyState } = require('../lib/owner');
const notify = require('../lib/notify');

const NOW = Date.UTC(2026, 11, 10, 14, 0);
const DAY = 86400000;
const iso = (t) => new Date(t).toISOString();
const emptyData = () => ({ products: [], items: [], checkins: [], breaks: [] });
const tmpFile = () => path.join(require('./tmp').makeTmp('verity-db-'), 'app.db');

test('migrations run once and are recorded', () => {
  const file = tmpFile();
  openDb(file).close();
  const repo = openDb(file);
  const rows = repo.sql.prepare('SELECT version FROM schema_migrations').all();
  assert.deepEqual(rows.map((r) => r.version), [1, 2, 3, 4, 5, 6, 7, 8]);
  repo.close();
});

test('every product card is identical whether computed from the old arrays or from SQLite', () => {
  const data = seed(emptyData(), NOW);
  const repo = openDb(':memory:');
  insertData(repo, data);
  for (const p of data.products) {
    const before = productCard(data, p.id, NOW);
    const after = productCard(repo.cardScope(p.id), p.id, NOW);
    assert.deepStrictEqual(after, before, `card differs for ${p.id}`);
  }
  // The search list (summaries for many products at once) matches too.
  const idxA = indexDb(data);
  const scope = repo.summaryScope(data.products.map((p) => p.id));
  const idxB = indexDb(scope);
  for (const p of data.products) {
    assert.deepStrictEqual(productSummary(scope, p, NOW, idxB), productSummary(data, p, NOW, idxA));
  }
  repo.close();
});

// An old data/db.json with sample data plus one real owner's things.
function legacyJson() {
  const data = seed(emptyData(), NOW);
  const mine = [
    { id: 'm1', userId: 'me', productId: 'sitwell-ergo', pricePaid: 20500, purchasedAt: iso(NOW - 500 * DAY), addedAt: iso(NOW - 10 * DAY), returnWindowDays: 0, warrantyMonths: 24, receiptNote: '', receipt: null, merchant: 'ShopKart.in', source: 'email', timeCapsule: 'Back pain.', prediction: 'yes', status: 'owned', verified: true, verifiedBy: 'email' },
    { id: 'm2', userId: 'me', productId: 'u-kettle', pricePaid: 2500, purchasedAt: iso(NOW - 3 * DAY), addedAt: iso(NOW - 3 * DAY), returnWindowDays: 7, warrantyMonths: 12, receiptNote: '', receipt: null, merchant: null, source: 'manual', timeCapsule: null, prediction: null, status: 'owned', verified: false, verifiedBy: null },
  ];
  data.products.push({ id: 'u-kettle', name: 'Test Kettle', brand: 'Acme', category: 'kitchen', predecessorId: null, demo: false, createdAt: iso(NOW - 3 * DAY) });
  data.items.push(...mine);
  data.checkins.push({ id: 'mc1', itemId: 'm1', productId: 'sitwell-ergo', checkpoint: '1y', usage: 'daily', goneReason: null, problem: 'minor', problemPart: 'Armrest', problemMonth: 14, rebuy: 'yes', valueToday: 18000, categoryAnswer: 'Yes', note: 'Still great.', replacedBy: null, viewsAtAnswer: 3, createdAt: iso(NOW - 9 * DAY) });
  data.breaks.push({ id: 'mb1', itemId: 'm1', productId: 'sitwell-ergo', part: 'Armrest', severity: 'minor', month: 14, note: null, createdAt: iso(NOW - 60 * DAY) });
  return {
    ...data,
    views: { 'sitwell-ergo': 12, 'gone-product': 4 },
    settings: { maxPerWeek: 2, notify: { checkins: false, reminders: true, hour: 18 } },
    pushSubs: [{ endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) }, tzOffset: -330, createdAt: iso(NOW - DAY) }],
    pushLog: [{ key: 'checkin:m1:1y', at: iso(NOW - 9 * DAY) }, { key: 'test:1', at: iso(NOW - DAY), test: true }],
  };
}

test('importing an old db.json keeps everything: owner data, settings, views, notifications', () => {
  const json = legacyJson();
  const repo = openDb(':memory:');
  const counts = importJson(repo, json);
  assert.equal(counts.items, json.items.length);

  const strip = (o) => JSON.parse(JSON.stringify(o));
  // Everything kept as it was, except "verified by email", which is no longer trusted (migration 8).
  const unEmail = (i) => (i.verifiedBy === 'email' ? { ...i, verified: false, verifiedBy: null } : i);
  assert.deepStrictEqual(strip(repo.listItemsForUser('me')), strip(json.items.filter((i) => i.userId === 'me').map((i) => ({ ...unEmail(i), demo: false }))));
  assert.deepStrictEqual(repo.listCheckinsForUser('me'), json.checkins.filter((c) => c.itemId === 'm1'));
  assert.deepStrictEqual(repo.listBreaksForUser('me'), json.breaks.filter((x) => x.itemId === 'm1'));
  assert.deepStrictEqual(repo.getSettings('me'), { ...json.settings, notify: { ...json.settings.notify, until: 21 }, defaults: { returnWindowDays: 7, warrantyMonths: 12 }, privacy: { shareNotes: true, takeQuestions: true } }, 'old settings kept, new ones at their defaults');
  assert.equal(repo.getViewCount('sitwell-ergo'), 12);
  assert.deepStrictEqual(repo.listSubs('me'), json.pushSubs);
  assert.deepStrictEqual(repo.listPushLog('me'), json.pushLog);

  // Cards for the imported data still match the old computation (with email no longer verifying).
  const jsonNow = { ...json, items: json.items.map(unEmail) };
  for (const id of ['sitwell-ergo', 'u-kettle', 'foldone-14-2026']) {
    assert.deepStrictEqual(productCard(repo.cardScope(id), id, NOW), productCard(jsonNow, id, NOW));
  }
  // The owner's Today view works from the database.
  const me = meView(repo, 'me', NOW);
  assert.equal(me.items.length, 2);
  assert.equal(me.impact.readers, 12 - 3);
  assert.equal(me.reminders[0].type, 'return');
  assert.equal(me.week.cap, 2);
  // Sample owners became demo users; the real owner did not.
  assert.equal(repo.sql.prepare("SELECT demo FROM users WHERE id = 'me'").get().demo, 0);
  assert.equal(repo.sql.prepare("SELECT count(*) AS c FROM users WHERE demo = 1").get().c > 50, true);
  repo.close();
});

test('the database itself refuses a second answer for the same checkpoint', () => {
  const repo = openDb(':memory:');
  importJson(repo, legacyJson());
  const again = { ...legacyJson().checkins.find((c) => c.id === 'mc1'), id: 'mc2' };
  assert.throws(() => repo.insertCheckin(again), /UNIQUE constraint failed: checkins/);
  repo.close();
});

test('deleting an item removes its answers and problem reports', () => {
  const repo = openDb(':memory:');
  importJson(repo, legacyJson());
  repo.deleteItem('m1');
  assert.equal(repo.listCheckinsForUser('me').length, 0);
  assert.equal(repo.listBreaksForUser('me').length, 0);
  assert.equal(repo.listItemsForUser('me').length, 1);
  repo.close();
});

test('a failed transaction leaves nothing behind', () => {
  const repo = openDb(':memory:');
  repo.ensureUser('me');
  assert.throws(() => repo.tx(() => {
    repo.insertProduct({ id: 'p1', name: 'Thing', brand: '', category: 'other', createdAt: iso(NOW) });
    throw new Error('boom');
  }), /boom/);
  assert.equal(repo.getProduct('p1'), null);
  repo.close();
});

test('product name matching ignores case; a given brand must match', () => {
  const repo = openDb(':memory:');
  repo.insertProduct({ id: 'p1', name: 'Sitwell Ergo Chair', brand: 'Sitwell', category: 'furniture', createdAt: iso(NOW) });
  assert.equal(repo.findProductByName('sitwell ergo chair', '').id, 'p1');
  assert.equal(repo.findProductByName('SITWELL ERGO CHAIR', 'sitwell').id, 'p1');
  assert.equal(repo.findProductByName('Sitwell Ergo Chair', 'Other brand'), null);
  repo.close();
});

test('notification rules give the same answer from the database', () => {
  const json = legacyJson();
  json.settings.notify.checkins = true;
  json.pushLog = [];
  const repo = openDb(':memory:');
  importJson(repo, json);
  // Arrays version: same data, as the old server held it.
  const arrays = { ...json, items: json.items.filter((i) => i.userId === 'me') };
  const fromDb = notify.plan(notifyState(repo, 'me'), NOW, 'me');
  assert.deepStrictEqual(fromDb, notify.plan(arrays, NOW, 'me'));
  assert.ok(fromDb.message);
  repo.close();
});
