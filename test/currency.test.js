'use strict';
// One currency per site: CURRENCY (default INR) sets how every price is written, the database
// remembers it, and a site can't switch currency by accident and misread its stored prices.

const test = require('node:test');
const assert = require('node:assert');
const { start, tmpDir, daysAgo, DAY } = require('./helpers');
const { createApp } = require('../server');
const { loadConfig, checkConfig } = require('../lib/config');
const { moneyFormat } = require('../lib/money');
const { reminderFor } = require('../lib/reminders');
const E = require('../public/email-import');

test('prices are written the way the currency expects', () => {
  assert.strictEqual(moneyFormat().format(21499.6), '₹21,500');
  assert.strictEqual(moneyFormat({ currency: 'INR' }).format(1234567), '₹12,34,567'); // lakh grouping
  assert.strictEqual(moneyFormat({ currency: 'USD' }).format(1234567), '$1,234,567');
  assert.strictEqual(moneyFormat({ currency: 'GBP' }).format(250), '£250');
  assert.strictEqual(moneyFormat({ currency: 'EUR' }).format(250), '€250');
  assert.strictEqual(moneyFormat({ currency: 'USD', locale: 'en-IN' }).format(1234567), '$12,34,567');
  assert.strictEqual(moneyFormat().format(null), '–');
  assert.strictEqual(moneyFormat({ currency: 'USD' }).symbol, '$');
});

test('CURRENCY and LOCALE are checked before the server starts', () => {
  const live = { BASE_URL: 'https://x.example', VAPID_SUBJECT: 'mailto:a@x.example', EMAIL_PROVIDER: 'resend', EMAIL_API_KEY: 'k', EMAIL_FROM: 'a@x.example' };
  const problems = (env) => checkConfig(loadConfig({ ...live, ...env })).join(' | ');
  assert.strictEqual(loadConfig({}).currency, 'INR', 'rupees by default');
  assert.strictEqual(problems({}), '');
  assert.strictEqual(problems({ CURRENCY: 'usd' }), '', 'lower case is fine');
  assert.strictEqual(loadConfig({ CURRENCY: ' usd ' }).currency, 'USD');
  assert.match(problems({ CURRENCY: 'DOLLARS' }), /CURRENCY must be a currency code/);
  assert.match(problems({ LOCALE: 'not a locale!' }), /LOCALE must be a language tag/);
  // The sample data is priced in rupees.
  assert.match(problems({ CURRENCY: 'USD', DEMO_MODE: '1' }), /sample data is priced in rupees/);
  assert.match(checkConfig(loadConfig({ CURRENCY: 'GBP' })).join(' '), /sample data is priced in rupees/, 'locally, sample data is on by default');
  assert.doesNotMatch(checkConfig(loadConfig({ CURRENCY: 'GBP', DEMO_MODE: '0' })).join(' '), /rupees/);
});

test('a dollar site says so everywhere the app gets its settings', async (t) => {
  const s = await start(tmpDir(), { demo: false, currency: 'USD' });
  t.after(() => s.app.close());
  const meta = (await s.get('/meta')).body;
  assert.strictEqual(meta.currency, 'USD');
  assert.strictEqual(meta.locale, 'en-US');
});

test('a site keeps the currency it started with', async (t) => {
  const dir = tmpDir();
  const s = await start(dir, { demo: false, currency: 'USD' });
  await s.signIn('cur@example.com');
  assert.strictEqual((await s.post('/items', { newProduct: { name: 'Desk lamp', category: 'other' }, pricePaid: 40, purchasedAt: daysAgo(30) })).status, 201);
  s.app.close();

  assert.throws(() => createApp({ dataDir: dir, demo: false, currency: 'EUR', log: () => {} }), /prices are in USD, but CURRENCY is EUR/);
  const again = createApp({ dataDir: dir, demo: false, currency: 'USD', log: () => {} });
  again.close();
});

test('a database from before CURRENCY existed is read as rupees', async () => {
  const dir = tmpDir();
  const s = await start(dir, { demo: false });
  await s.signIn('old@example.com');
  await s.post('/items', { newProduct: { name: 'Old kettle', category: 'other' }, pricePaid: 1800, purchasedAt: daysAgo(30) });
  s.app.repo.setMeta('currency', ''); // as if it had never been recorded
  s.app.close();
  assert.throws(() => createApp({ dataDir: dir, demo: false, currency: 'USD', log: () => {} }), /prices are in INR/);
  createApp({ dataDir: dir, demo: false, currency: 'INR', log: () => {} }).close();
});

test('a new, empty site can start in any currency', () => {
  const app = createApp({ dataDir: tmpDir(), demo: false, currency: 'GBP', log: () => {} });
  assert.strictEqual(app.repo.getMeta('currency'), 'GBP');
  app.close();
});

test('renewal reminders give the cost per visit in the site currency', () => {
  const t = Date.now();
  const item = { id: 'i1', productId: 'p1', pricePaid: 600, purchasedAt: new Date(t - 350 * DAY).toISOString(), returnWindowDays: 0, warrantyMonths: 0, status: 'own' };
  const product = { id: 'p1', name: 'Gym', category: 'membership' };
  const checkins = [{ itemId: 'i1', createdAt: new Date(t - 20 * DAY).toISOString(), categoryAnswer: 5 }];
  const text = (m) => reminderFor(item, product, checkins, t, m).find((r) => r.type === 'renewal').text;
  assert.match(text(moneyFormat({ currency: 'USD' })), /about \$10 per visit/);
  assert.match(text(moneyFormat()), /about ₹10 per visit/);
});

test('an imported email remembers whether its price had a bare "$"', () => {
  const mail = (total) => `Subject: Your order\nDate: Thu, 14 Mar 2024 10:00:00 +0000\nFrom: orders@shop.example\n\nOrder confirmed: Tidewave Pro earbuds\nOrder Total: ${total}\n`;
  const bare = E.parseMessage(mail('$99.00'), { force: true });
  assert.strictEqual(bare.sign, '$');
  assert.strictEqual(bare.price, 99);
  const named = E.parseMessage(mail('USD 99.00'), { force: true });
  assert.strictEqual(named.currency, 'USD');
  assert.strictEqual(named.sign, null);
});
