// End-to-end: real HTTP server on a random port, temporary data folder.
// Run with: node --test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { start, tmpDir, daysAgo, DAY } = require('./helpers');

test('owner flow works end to end on SQLite', async () => {
  const s = await start(undefined, { newAccountDays: 0 }); // count this brand-new account straight away
  try {
    await s.signIn('owner@example.com');
    const list = await s.get('/products');
    assert.equal(list.status, 200);
    assert.equal(list.body.length, 20);

    const before = (await s.get('/products/sitwell-ergo')).body;
    const add = await s.post('/items', { productId: 'sitwell-ergo', pricePaid: 21000, purchasedAt: daysAgo(400), warrantyMonths: 12 });
    assert.equal(add.status, 201);

    const me = (await s.get('/me')).body;
    assert.equal(me.items.length, 1);
    assert.equal(me.items[0].state.due.id, '1y');
    assert.equal(me.next, add.body.id);

    const answer = { checkpoint: '1y', usage: 'daily', problem: 'major', problemPart: 'Armrest', problemMonth: 10, rebuy: 'yes', valueToday: 15000, categoryAnswer: 'Yes', note: 'Solid.' };
    assert.equal((await s.post(`/items/${add.body.id}/checkins`, answer)).status, 201);
    const again = await s.post(`/items/${add.body.id}/checkins`, answer);
    assert.equal(again.status, 400);
    assert.match(again.body.error, /No check-in is due/);

    const after = (await s.get('/products/sitwell-ergo')).body;
    assert.equal(after.owners, before.owners + 1);
    assert.equal(after.stats.find((x) => x.id === '1y').n, before.stats.find((x) => x.id === '1y').n + 1);
    assert.ok(after.notes.some((n) => n.text === 'Solid.'));

    assert.equal((await s.post(`/items/${add.body.id}/breaks`, { part: 'Gas lift', severity: 'major', date: daysAgo(5) })).status, 201);
    const mine = (await s.get('/me')).body.items[0];
    assert.equal(mine.checkins.length, 1);
    assert.equal(mine.breaks.length, 1);

    // Bulk import: new product created, a repeat of the same purchase skipped.
    const bulk = await s.post('/items/bulk', { source: 'email', items: [
      { name: 'Steam Iron Pro', category: 'kitchen', pricePaid: 2199, purchasedAt: daysAgo(20) },
      { name: 'sitwell ergo chair', category: 'furniture', pricePaid: 21000, purchasedAt: daysAgo(401) },
    ] });
    assert.equal(bulk.status, 201);
    assert.equal(bulk.body.added, 1);
    assert.deepEqual(bulk.body.skipped, ['sitwell ergo chair']);

    // Settings save and come back.
    assert.equal((await s.post('/settings', { maxPerWeek: 3, notify: { hour: 18 } })).body.notify.hour, 18);
    assert.equal((await s.get('/me')).body.settings.maxPerWeek, 3);

    // Export, then delete: answers go with the item.
    const exp = (await s.get('/export')).body;
    assert.equal(exp.items.length, 2);
    assert.equal(exp.checkins.length, 1);
    assert.equal((await s.del(`/items/${add.body.id}`)).status, 200);
    const gone = (await s.get('/export')).body;
    assert.equal(gone.items.length, 1);
    assert.equal(gone.checkins.length, 0);
    assert.equal(gone.problemReports.length, 0);
    assert.equal((await s.get('/products/sitwell-ergo')).body.owners, before.owners);
  } finally {
    await s.app.close();
  }
});

test('data survives a restart', async () => {
  const dir = tmpDir();
  let s = await start(dir);
  await s.signIn('owner@example.com');
  const add = await s.post('/items', { productId: 'kettlewise-af4', pricePaid: 6500, purchasedAt: daysAgo(100) });
  await s.app.close();
  s = await start(dir);
  try {
    await s.signIn('owner@example.com');
    const me = (await s.get('/me')).body;
    assert.equal(me.items.length, 1);
    assert.equal(me.items[0].id, add.body.id);
    assert.equal((await s.get('/products')).body.length, 20, 'sample data is not seeded twice');
  } finally {
    await s.app.close();
  }
});

test('an old data/db.json is moved into SQLite on first start', async () => {
  const dir = tmpDir();
  const legacy = {
    products: [{ id: 'p1', name: 'Old Chair', brand: '', category: 'furniture', predecessorId: null, demo: false, createdAt: new Date().toISOString() }],
    items: [{ id: 'i1', userId: 'me', productId: 'p1', pricePaid: 5000, purchasedAt: new Date(Date.now() - 100 * DAY).toISOString(), addedAt: new Date().toISOString(), returnWindowDays: 0, warrantyMonths: 0, status: 'owned', verified: false }],
    checkins: [], breaks: [], views: { p1: 2 }, settings: { maxPerWeek: 2 },
  };
  fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify(legacy));
  const s = await start(dir);
  try {
    // The first person to sign in takes over what was added before accounts existed.
    await s.signIn('first@example.com');
    const me = (await s.get('/me')).body;
    assert.equal(me.items.length, 1);
    assert.equal(me.items[0].product.name, 'Old Chair');
    assert.equal(me.settings.maxPerWeek, 2);
    assert.ok(fs.existsSync(path.join(dir, 'db.json.imported')));
    assert.ok(!fs.existsSync(path.join(dir, 'db.json')));
    assert.equal((await s.get('/products')).body.length, 1, 'no sample data added on top of real data');
  } finally {
    await s.app.close();
  }
});

test('push scheduler sends through the database and records it', async () => {
  const sent = [];
  const s = await start(tmpDir(), { fetchImpl: async (url) => { sent.push(url); return { status: 201 }; } });
  try {
    await s.signIn('owner@example.com');
    await s.post('/items', { productId: 'foldone-14', pricePaid: 70000, purchasedAt: daysAgo(400) });
    // Pick a time-zone offset that makes it 19:xx for "this device" right now.
    const d = new Date();
    let tz = d.getUTCHours() * 60 + d.getUTCMinutes() - (19 * 60 + d.getUTCMinutes());
    if (tz < -840) tz += 1440;
    if (tz > 840) tz -= 1440;
        const crypto = require('crypto');
    const ua = crypto.createECDH('prime256v1');
    ua.generateKeys();
    const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/test', keys: { p256dh: ua.getPublicKey('base64url'), auth: crypto.randomBytes(16).toString('base64url') } };
    assert.equal((await s.post('/push/subscribe', { subscription: sub, tzOffset: tz })).status, 200);
    assert.match((await s.get('/push/preview')).body.wouldSend.key, /^checkin:/);
    await s.app.pushTick();
    assert.equal(sent.length, 1);
    assert.equal((await s.get('/push/preview')).body.reason, 'already sent one today');
  } finally {
    await s.app.close();
  }
});

test('one unusable push subscription never stops anyone else getting theirs', async () => {
  const crypto = require('crypto');
  const sent = [];
  const logs = [];
  const s = await start(tmpDir(), { log: (m) => logs.push(m), fetchImpl: async (url) => { sent.push(url); return { status: 201 }; } });
  try {
    const d = new Date();
    let tz = d.getUTCHours() * 60 - 19 * 60;
    if (tz < -840) tz += 1440;
    if (tz > 840) tz -= 1440;
    const realSub = (name) => {
      const ua = crypto.createECDH('prime256v1');
      ua.generateKeys();
      return { endpoint: `https://fcm.googleapis.com/fcm/send/${name}`, keys: { p256dh: ua.getPublicKey('base64url'), auth: crypto.randomBytes(16).toString('base64url') } };
    };
    // First owner: a subscription with keys no browser could make, stored directly (as one
    // saved before keys were checked would be).
    await s.signIn('first@example.com');
    await s.post('/items', { productId: 'foldone-14', pricePaid: 70000, purchasedAt: daysAgo(400) });
    const firstId = s.app.repo.getUserByEmail('first@example.com').id;
    const offCurve = Buffer.alloc(65, 7); offCurve[0] = 4;
    s.app.repo.upsertSub(firstId, { endpoint: 'https://fcm.googleapis.com/fcm/send/broken', keys: { p256dh: offCurve.toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') }, tzOffset: tz, createdAt: new Date().toISOString() });

    const second = s.client();
    await second.signIn('second@example.com');
    await second.post('/items', { productId: 'foldone-14', pricePaid: 70000, purchasedAt: daysAgo(400) });
    assert.equal((await second.post('/push/subscribe', { subscription: realSub('working'), tzOffset: tz })).status, 200);

    await s.app.pushTick();
    assert.deepStrictEqual(sent, ['https://fcm.googleapis.com/fcm/send/working']);
    assert.equal(s.app.repo.listSubs(firstId).length, 0, 'the unusable subscription is removed');
    assert.ok(logs.some((m) => /removed 1 subscription/.test(m)), logs.join('\n'));
  } finally {
    await s.app.close();
  }
});
