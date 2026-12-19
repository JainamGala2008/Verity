'use strict';
// Sample products' numbers are made up, and some sample products are real (Sony WH-1000XM4…).
// Wherever the browser extension shows those numbers, on real shop pages, it says "Simulated".
const test = require('node:test');
const assert = require('node:assert');
const { start } = require('./helpers');
require('../extension/card.js'); // defines globalThis.VERITY_cardHTML and VERITY_pillHTML

const headline = { id: '2y', label: '2 years', n: 119, stillUsing: 0.76, broke: 0.07, rebuy: 0.55 };
const result = (sample) => ({ appUrl: 'http://localhost:4173', match: { id: 'sony-wh-1000xm4', name: 'Sony WH-1000XM4', sample, owners: 150, headline } });

test('the extension marks sample numbers as simulated, beside each number and in the pill', () => {
  const card = globalThis.VERITY_cardHTML(result(true));
  assert.strictEqual((card.match(/>Simulated</g) || []).length, 3, 'one tag in each of the three number boxes');
  assert.match(card, /made up for the Verity demo/);
  assert.doesNotMatch(card, /Not launch-week stars/, 'no "real owners" wording for made-up numbers');
  assert.match(globalThis.VERITY_pillHTML(result(true)), /55%<\/span> would buy again after 2 years <span class="tag">Simulated<\/span>/);
});

test('real owner data carries no simulated tag', () => {
  const card = globalThis.VERITY_cardHTML(result(false));
  assert.doesNotMatch(card, /Simulated/);
  assert.match(card, /From 119 owners at 2 years/);
  assert.doesNotMatch(globalThis.VERITY_pillHTML(result(false)), /Simulated/);
});

test("a real product's shop page matches its sample entry, flagged as sample data", async (t) => {
  const s = await start();
  t.after(() => s.app.close());
  const r = await s.get('/lookup?title=' + encodeURIComponent('Sony WH-1000XM4 Wireless Noise Cancelling Headphones, Black'));
  assert.strictEqual(r.status, 200);
  assert.ok(r.body.match, 'matched');
  assert.strictEqual(r.body.match.id, 'sony-wh-1000xm4');
  assert.strictEqual(r.body.match.sample, true);
  // And the product page's data says it's sample data too (the app tags every number from this).
  const card = await s.get('/products/sony-wh-1000xm4');
  assert.strictEqual(card.body.product.demo, true);
  assert.strictEqual(card.body.info.real, true);
});
