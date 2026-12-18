// The browser extension's lookup: shop-page names to products here, carefully.
const test = require('node:test');
const assert = require('node:assert');
const { start } = require('./helpers');
const { findMatch, tokens } = require('../lib/match');

const P = [
  { id: 'chair', name: 'Sitwell Ergo Chair', brand: 'Sitwell' },
  { id: 'lap14', name: 'Fold One 14 laptop', brand: 'Fold One' },
  { id: 'lap14-26', name: 'Fold One 14 (2026) laptop', brand: 'Fold One' },
  { id: 'buds', name: 'Tidewave Pro earbuds', brand: 'Tidewave' },
  { id: 'hybrid', name: 'Northloom Hybrid Mattress (Queen)', brand: 'Northloom' },
  { id: 'fryer', name: 'Kettlewise Air Fryer 4L', brand: 'Kettlewise' },
  { id: 'app', name: 'Calmly Meditation, yearly plan', brand: 'Calmly' },
];
const m = (t) => (findMatch(P, t).match || {}).id || null;

test('matches the names shops actually use', () => {
  assert.equal(m('Sitwell Ergo Chair - Ergonomic Office Chair, Mesh, Black | Free Delivery'), 'chair');
  assert.equal(m('FoldOne 14 Laptop (16GB RAM, 512GB SSD) Silver'), 'lap14');
  assert.equal(m('Fold One 14 (2026) Laptop, 16GB'), 'lap14-26', 'the newer model when the page says so');
  assert.equal(m('Kettlewise Air Fryer 4 L with Rapid Air - Amazon.in'), 'fryer');
  assert.equal(m('Calmly meditation app, yearly subscription'), 'app');
});

test("doesn't match a different model, a different brand or a generic name", () => {
  assert.equal(m('Tidewave Lite earbuds'), null, 'Lite is not Pro');
  assert.equal(m('Fold One 16 laptop'), null);
  assert.equal(m('Kettlewise Air Fryer 6L'), null);
  assert.equal(m('Northloom Foam Mattress Queen'), null);
  assert.equal(m('Ergonomic office chair mesh'), null, 'no brand, no match');
  assert.equal(m('Sony WH-1000XM5 headphones'), null);
  assert.equal(m(''), null);
});

test('words are normalised', () => {
  assert.deepEqual(tokens('Café 4 L — Pro!'), ['cafe', '4l', 'pro']);
});

test('the lookup endpoint: public, no cookies, numbers included, readable by the extension', async () => {
  const s = await start();
  try {
    const anon = s.client();
    const r = await anon.get(`/lookup?title=${encodeURIComponent('Sitwell Ergo Chair, Mesh, Black')}`);
    assert.equal(r.status, 200);
    assert.equal(r.body.match.id, 'sitwell-ergo');
    assert.ok(r.body.match.headline && r.body.match.headline.rebuy > 0);
    assert.ok(r.body.match.owners > 0);
    assert.ok(r.body.appUrl.startsWith('http'));
    assert.equal(r.setCookie, '', 'no cookie for lookups');
    const raw = await fetch(`${s.origin}/api/lookup?title=Sitwell%20Ergo%20Chair`);
    assert.equal(raw.headers.get('access-control-allow-origin'), '*');
    assert.equal((await anon.get('/lookup?title=Nothing%20Like%20It%20Here')).body.match, null);
    assert.equal((await anon.get('/lookup?title=x')).status, 400);
  } finally { s.app.close(); }
});

test('sample products are not matched on the live site', async () => {
  const s = await start(undefined, { demo: false });
  try {
    assert.equal((await s.client().get('/lookup?title=Sitwell%20Ergo%20Chair')).body.match, null);
  } finally { s.app.close(); }
});
