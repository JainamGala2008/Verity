// Your data: download everything, delete everything.
// Run with: node --test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { start, daysAgo } = require('./helpers');

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
// Each owner's own receipt photo: the same photo can't verify purchases on two accounts.
const receiptOf = (email) => `data:image/png;base64,${Buffer.concat([Buffer.from(PNG.split(',')[1], 'base64'), Buffer.from(email)]).toString('base64')}`;
const answer = { checkpoint: '1y', usage: 'daily', problem: 'minor', problemPart: 'Armrest', problemMonth: 8, rebuy: 'yes', valueToday: 15000, note: 'Holding up well.' };

function subscription() {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  return { endpoint: `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`, keys: { p256dh: ecdh.getPublicKey('base64url'), auth: crypto.randomBytes(16).toString('base64url') } };
}

// One owner with a bit of everything.
async function fullOwner(c, email) {
  await c.signIn(email);
  const chair = (await c.post('/items', { productId: 'sitwell-ergo', pricePaid: 21000, purchasedAt: daysAgo(400), receipt: receiptOf(email), timeCapsule: 'Back pain.' })).body.id;
  await c.post(`/items/${chair}/checkins`, answer);
  await c.post(`/items/${chair}/breaks`, { part: 'Armrest', severity: 'minor', date: daysAgo(150) });
  const own = (await c.post('/items', { newProduct: { name: `Only Mine ${email.split('@')[0]}`, category: 'other' }, pricePaid: 999, purchasedAt: daysAgo(20) })).body.id;
  await c.post('/settings', { maxPerWeek: 2, notify: { hour: 18 } });
  await c.post('/push/subscribe', { subscription: subscription(), tzOffset: -330 });
  await c.get('/products/kettlewise-af4'); // a counted view
  return { chair, own };
}

test('download my data has everything about the account, and only that account', async () => {
  const s = await start();
  const a = s.client();
  const b = s.client();
  try {
    await fullOwner(a, 'a@example.com');
    await fullOwner(b, 'b@example.com');
    const res = await fetch(`${s.origin}/api/export`, { headers: { Cookie: [...a.jar].map(([k, v]) => `${k}=${v}`).join('; ') } });
    assert.match(res.headers.get('content-disposition'), /attachment; filename="verity-\d{4}-\d{2}-\d{2}\.json"/);
    const x = await res.json();
    assert.equal(x.account.email, 'a@example.com');
    assert.equal(x.settings.maxPerWeek, 2);
    assert.equal(x.items.length, 2);
    const chair = x.items.find((i) => i.product.name === 'Sitwell Ergo Chair');
    assert.match(chair.receiptImage, /^data:image\/png;base64,/);
    assert.equal(chair.timeCapsule, 'Back pain.');
    assert.equal(x.checkins.length, 1);
    assert.equal(x.checkins[0].note, 'Holding up well.');
    assert.equal(x.problemReports.length, 1);
    assert.equal(x.signedInDevices.length, 1);
    assert.equal(x.notifications.devices[0].service, 'fcm.googleapis.com');
    assert.equal(x.notifications.devices[0].timeZoneOffsetMinutes, -330);
    const text = JSON.stringify(x);
    assert.ok(!text.includes('b@example.com'), "nothing of the other account");
    assert.ok(!/token|code_hash|p256dh/.test(text), 'no secrets in the file');
  } finally {
    await s.app.close();
  }
});

test('deleting an account removes everything in it, at once', async () => {
  const s = await start(undefined, { newAccountDays: 0 });
  const a = s.client();
  const b = s.client();
  const sql = s.app.repo.sql;
  const count = (q, ...p) => sql.prepare(q).get(...p).c;
  try {
    const cardBefore = (await s.get('/products/sitwell-ergo')).body;
    const { chair } = await fullOwner(a, 'a@example.com');
    await fullOwner(b, 'b@example.com');
    const aId = s.app.repo.getUserByEmail('a@example.com').id;
    assert.equal((await s.get('/products/sitwell-ergo')).body.owners, cardBefore.owners + 2);
    assert.ok(fs.existsSync(path.join(s.dataDir, 'receipts', aId)));

    const wrong = await a.post('/account/delete', { confirm: 'someone@else.com' });
    assert.equal(wrong.status, 400);
    assert.equal(count('SELECT count(*) AS c FROM users WHERE id = ?', aId), 1, 'nothing deleted without the right confirmation');

    const del = await a.post('/account/delete', { confirm: '  A@example.com ' });
    assert.equal(del.status, 200);
    assert.deepEqual(del.body.removed, { items: 2, checkins: 1, breaks: 1, products: 1 });
    assert.match(del.setCookie, /verity_session=;.*Max-Age=0/);

    for (const [table, q] of [
      ['users', 'SELECT count(*) AS c FROM users WHERE id = ?'],
      ['items', 'SELECT count(*) AS c FROM items WHERE user_id = ?'],
      ['sessions', 'SELECT count(*) AS c FROM sessions WHERE user_id = ?'],
      ['push_subscriptions', 'SELECT count(*) AS c FROM push_subscriptions WHERE user_id = ?'],
      ['push_log', 'SELECT count(*) AS c FROM push_log WHERE user_id = ?'],
      ['product_views', "SELECT count(*) AS c FROM product_views WHERE viewer_key = 'u:' || ?"],
    ]) assert.equal(count(q, aId), 0, table);
    assert.equal(count('SELECT count(*) AS c FROM checkins WHERE item_id = ?', chair), 0);
    assert.equal(count('SELECT count(*) AS c FROM breaks WHERE item_id = ?', chair), 0);
    assert.equal(count("SELECT count(*) AS c FROM products WHERE name = 'Only Mine a'"), 0, 'a product only they had is gone');
    assert.equal(count("SELECT count(*) AS c FROM products WHERE name = 'Only Mine b'"), 1);
    assert.ok(!fs.existsSync(path.join(s.dataDir, 'receipts', aId)), 'receipt photos deleted');

    // Product totals stop counting them straight away; the other owner is untouched.
    const after = (await s.get('/products/sitwell-ergo')).body;
    assert.equal(after.owners, cardBefore.owners + 1);
    assert.ok(!after.notes.some((n) => n.text === 'Holding up well.' && n.count > 1));
    assert.equal((await b.get('/me')).body.items.length, 2);

    // The old sign-in no longer works; the same email can start again from nothing.
    assert.equal((await a.get('/me')).status, 401);
    await a.signIn('a@example.com');
    assert.equal((await a.get('/me')).body.items.length, 0);
    assert.notEqual(s.app.repo.getUserByEmail('a@example.com').id, aId);
  } finally {
    await s.app.close();
  }
});

test('products other people own, or that newer models point to, are kept', async () => {
  const s = await start();
  const a = s.client();
  const b = s.client();
  try {
    await a.signIn('a@example.com');
    await b.signIn('b@example.com');
    await a.post('/items', { newProduct: { name: 'Shared Lamp', category: 'other' }, pricePaid: 900, purchasedAt: daysAgo(30) });
    await b.post('/items', { newProduct: { name: 'Shared Lamp', category: 'other' }, pricePaid: 950, purchasedAt: daysAgo(40) });
    const r = await a.post('/account/delete', { confirm: 'a@example.com' });
    assert.equal(r.body.removed.products, 0);
    assert.equal(s.app.repo.findProductByName('Shared Lamp', '').name, 'Shared Lamp');
  } finally {
    await s.app.close();
  }
});

test('deleting needs you to be signed in and to come from the app itself', async () => {
  const s = await start();
  try {
    assert.equal((await s.client().post('/account/delete', { confirm: 'x@example.com' })).status, 401);
    await s.signIn('ana@example.com');
    assert.equal((await s.post('/account/delete', { confirm: 'ana@example.com' }, { Origin: 'https://evil.example' })).status, 403);
    assert.equal((await s.get('/me')).status, 200);
  } finally {
    await s.app.close();
  }
});
