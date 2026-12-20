'use strict';
// No links anywhere other people read, so nobody can advertise. But saying where you bought
// something ("got it on amazon.in") is useful, and ordinary text that happens to contain a dot is fine.
const test = require('node:test');
const assert = require('node:assert');
const { hasLink } = require('../lib/links');
const { start } = require('./helpers');

const DAY = 86400000;
const daysAgo = (d) => new Date(Date.now() - d * DAY).toISOString().slice(0, 10);
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('real links are caught', () => {
  for (const t of [
    'see https://x.y', 'http://cheapdeals.example', 'ftp://files.host', 'hxxps://mystore.xyz', 'go to www.shop',
    'try mystore.in now', 'cheaper at bestchairs.com', 'mystore.xyz', 'my blog: lena.dev', 'grab it at deals.shop',
    'bit.ly/abc123', 'join t.me/dealsgroup', 'amzn.to/3xYz', 'email deals@mystore.com', 'sub.domain.co.uk',
    'MYSTORE.COM', 'store.online!', 'goo.gl/xyz',
  ]) assert.ok(hasLink(t), `should be caught: ${t}`);
});

test('disguised links are caught too', () => {
  for (const t of [
    'mystore dot com', 'mystore DOT com', 'mystore[.]com', 'mystore (dot) com', 'mystore{.}xyz', 'mystore<dot>net',
    'mystore . com', 'mystore .com', 'mystore. com', 'mystore\u3002com', 'mystore\uFF0Ecom', 'ｍｙｓｔｏｒｅ.ｃｏｍ',
    'my\u200Bstore.\u200Bcom', 'cheap dot ly slash abc',
  ]) assert.ok(hasLink(t), `should be caught: ${JSON.stringify(t)}`);
});

test("naming a big shop is fine; a link into it isn't", () => {
  for (const t of [
    'Bought it on amazon.in during the sale.', 'flipkart.com had it for less', 'Got mine from croma.com, Amazon.in and apple.com.',
    'From amazon.in, then returned it.',
  ]) assert.ok(!hasLink(t), `should be allowed: ${t}`);
  for (const t of ['amazon.in/dp/B0ABC', 'flipkart.com?affid=me', 'www.amazon.in', 'amazon.in#deal', 'shop.amazon.in', 'amazon.in:8080']) {
    assert.ok(hasLink(t), `should be caught: ${t}`);
  }
});

test("ordinary writing isn't mistaken for a link", () => {
  for (const t of [
    'It lasted 2.5 years, then the motor died.', 'Built with node.js, apparently.', 'The 3.5mm jack is loose.',
    'Good for travel, e.g. flights. Also i.e. trains.', 'Paid Rs.500 extra.', 'Mr.Smith at the store helped.',
    'I gave up on it. In fact I sold it.', 'There is a polka dot in the pattern.', 'Love it. Me and my kids use it daily.',
    'Works fine. To be honest, better than expected.', 'Version 2.0.1 fixed it.', 'No.1 complaint: battery.',
    'The U.S. version has a different plug.', 'Rated IPX4.Good enough for rain.', 'Fold One 14 (2026) laptop',
  ]) assert.ok(!hasLink(t), `should be allowed: ${t}`);
});

test('every public text field refuses links; naming the shop still works', async (t) => {
  const s = await start();
  t.after(() => s.app.close());
  await s.signIn('linker@example.com');

  // New product names and brands are public.
  const badName = await s.post('/items', { newProduct: { name: 'Chair from cheapchairs.xyz', category: 'furniture' }, pricePaid: 5000, purchasedAt: daysAgo(400) });
  assert.strictEqual(badName.status, 400);
  assert.match(badName.body.error, /Links/);
  const badBrand = await s.post('/items', { newProduct: { name: 'Desk lamp', brand: 'lamps dot com', category: 'other' }, pricePaid: 900, purchasedAt: daysAgo(400) });
  assert.strictEqual(badBrand.status, 400);
  // In a bulk import, the bad row is named and nothing is added.
  const bulk = await s.post('/items/bulk', { source: 'email', items: [
    { name: 'Steam Iron', category: 'kitchen', pricePaid: 2199, purchasedAt: daysAgo(20) },
    { name: 'Kettle via bit.ly/kettle', category: 'kitchen', pricePaid: 999, purchasedAt: daysAgo(20) },
  ] });
  assert.strictEqual(bulk.status, 400);
  assert.deepStrictEqual(bulk.body.errors.map((e) => e.index), [1]);

  const item = (await s.post('/items', { productId: 'sitwell-ergo', pricePaid: 21000, purchasedAt: daysAgo(400) })).body.id;
  const answer = { checkpoint: '1y', usage: 'daily', problem: 'none', rebuy: 'yes', valueToday: 15000 };

  // The one-sentence note shoppers read on the product page.
  const badNote = await s.post(`/items/${item}/checkins`, { ...answer, note: 'Way cheaper at mystore[.]com, trust me' });
  assert.strictEqual(badNote.status, 400);
  assert.match(badNote.body.error, /Links/);
  const ok = await s.post(`/items/${item}/checkins`, { ...answer, note: 'Bought it on amazon.in and it still holds up.', title: 'A year in', story: 'Long enough to count as a post here, no links.' });
  assert.strictEqual(ok.status, 201, JSON.stringify(ok.body));

  // Photo captions on posts: refused before the file is saved.
  const badCap = await s.post(`/checkins/${ok.body.id}/media`, { kind: 'image', data: PNG, caption: 'more at t.me/chairdeals' });
  assert.strictEqual(badCap.status, 400);
  const goodCap = await s.post(`/checkins/${ok.body.id}/media`, { kind: 'image', data: PNG, caption: 'The armrest after a year' });
  assert.strictEqual(goodCap.status, 201);

  // Profile names.
  const badProfile = await s.post('/profile', { public: true, handle: 'linker_1', name: 'Deals at mystore.xyz' });
  assert.strictEqual(badProfile.status, 400);
});

test('"what replaced it" refuses links too', async (t) => {
  const s = await start();
  t.after(() => s.app.close());
  await s.signIn('quitter@example.com');
  const item = (await s.post('/items', { productId: 'sitwell-ergo', pricePaid: 21000, purchasedAt: daysAgo(400) })).body.id;
  const r = await s.post(`/items/${item}/checkins`, { checkpoint: '1y', usage: 'stopped', problem: 'none', rebuy: 'no', valueToday: 5000, replacedBy: 'the one at chairs dot com' });
  assert.strictEqual(r.status, 400);
  assert.match(r.body.error, /Links/);
});

test('phone numbers and "message me" requests are caught too', () => {
  const { promoProblem, CONTACT_MESSAGE, LINK_MESSAGE } = require('../lib/links');
  for (const t of [
    'WhatsApp me for a discount', 'DM me for the link', 'message me on telegram', 'reach us on whatsapp',
    'telegram @dealsguy', 'whatsapp: 9876543210', 'contact me at 98765 43210', 'Call +91 98765-43210 now',
    'my number is 9876543210',
  ]) assert.strictEqual(promoProblem(t), CONTACT_MESSAGE, `should be caught: ${t}`);
  // Spelled-out short endings, at the end of a sentence or the text.
  for (const t of ['mystore dot in', 'Get it at mystore dot in!', 'mystore dot co.']) assert.strictEqual(promoProblem(t), LINK_MESSAGE, `should be caught: ${t}`);
});

test("talking about phones, prices, years and the dot-com era isn't mistaken for either", () => {
  const { promoProblem } = require('../lib/links');
  for (const t of [
    'the dot com bubble burst', 'a dot com company', 'A polka dot in the pattern', 'I put a dot in the margin',
    'Paid ₹1,20,000 in 2023', 'Rs 21000, bought 2023', 'Owned it 2023 2024 2025', 'The WH-1000XM4 is great',
    'The WhatsApp app drains the battery', 'I had to call the shop twice', 'text was blurry on the screen',
    'battery went from 100% to 80%', 'model 55UQ7500PSF from 2022', 'I message my family on it',
  ]) assert.strictEqual(promoProblem(t), null, `should be allowed: ${t}`);
});
