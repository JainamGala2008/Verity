// Run with: node --test
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const os = require('os');
const path = require('path');
const fs = require('fs');
const wp = require('../lib/webpush');
const notify = require('../lib/notify');

const DAY = 86400000;
const hmac = (k, d) => crypto.createHmac('sha256', k).update(d).digest();

// A browser-side subscription: its own P-256 key pair and auth secret.
function fakeBrowser(endpoint = 'https://fcm.googleapis.com/fcm/send/abc') {
  const ua = crypto.createECDH('prime256v1');
  ua.generateKeys();
  const auth = crypto.randomBytes(16);
  return { ua, auth, sub: { endpoint, keys: { p256dh: wp.b64u(ua.getPublicKey()), auth: wp.b64u(auth) } } };
}

// Decrypts the way a browser does (RFC 8291, receiver side), written separately from the sender.
function browserDecrypt(body, ua, auth) {
  const salt = body.subarray(0, 16);
  const rs = body.readUInt32BE(16);
  const idlen = body[20];
  const asPublic = body.subarray(21, 21 + idlen);
  const ct = body.subarray(21 + idlen);
  assert.equal(rs, 4096);
  const shared = ua.computeSecret(asPublic);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info', 'ascii'), Buffer.from([0]), ua.getPublicKey(), asPublic]);
  const ikm = crypto.hkdfSync('sha256', shared, auth, keyInfo, 32);
  const cek = crypto.hkdfSync('sha256', Buffer.from(ikm), salt, Buffer.concat([Buffer.from('Content-Encoding: aes128gcm', 'ascii'), Buffer.from([0])]), 16);
  const nonce = crypto.hkdfSync('sha256', Buffer.from(ikm), salt, Buffer.concat([Buffer.from('Content-Encoding: nonce', 'ascii'), Buffer.from([0])]), 12);
  const d = crypto.createDecipheriv('aes-128-gcm', Buffer.from(cek), Buffer.from(nonce));
  d.setAuthTag(ct.subarray(ct.length - 16));
  const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  assert.equal(plain[plain.length - 1], 2, 'last-record delimiter');
  return plain.subarray(0, plain.length - 1).toString('utf8');
}

test('payload encryption decrypts with standard HKDF on the browser side', () => {
  const { ua, auth, sub } = fakeBrowser();
  const msg = JSON.stringify({ title: 'Your laptop, 1 year on', body: 'Four taps ✓' });
  assert.equal(browserDecrypt(wp.encrypt(msg, sub), ua, auth), msg);
});

test('VAPID header: valid ES256 signature, audience is the push service origin', () => {
  const file = path.join(require('./tmp').makeTmp('verity-'), 'vapid.json');
  const vapid = wp.loadOrCreateVapid(file);
  assert.deepEqual(wp.loadOrCreateVapid(file), vapid, 'keys are reused, not regenerated');
  const h = wp.vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', vapid, 'mailto:x@example.com');
  const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(h);
  assert.equal(k, vapid.publicKey);
  const [hd, cl, sig] = jwt.split('.');
  const claims = JSON.parse(wp.fromB64u(cl));
  assert.equal(claims.aud, 'https://fcm.googleapis.com');
  assert.equal(claims.sub, 'mailto:x@example.com');
  assert.ok(claims.exp > Date.now() / 1000 && claims.exp <= Date.now() / 1000 + 24 * 3600);
  const raw = wp.fromB64u(k);
  const pub = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: wp.b64u(raw.subarray(1, 33)), y: wp.b64u(raw.subarray(33)) }, format: 'jwk' });
  assert.ok(crypto.verify('sha256', Buffer.from(`${hd}.${cl}`), { key: pub, dsaEncoding: 'ieee-p1363' }, wp.fromB64u(sig)));
});

test('only real push services are allowed as endpoints', () => {
  assert.ok(wp.isAllowedEndpoint('https://fcm.googleapis.com/fcm/send/x'));
  assert.ok(wp.isAllowedEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x'));
  assert.ok(wp.isAllowedEndpoint('https://web.push.apple.com/x'));
  assert.ok(wp.isAllowedEndpoint('https://wns2-par02p.notify.windows.com/w/?token=x'));
  assert.ok(!wp.isAllowedEndpoint('http://fcm.googleapis.com/x'));
  assert.ok(!wp.isAllowedEndpoint('https://evil.example/fcm.googleapis.com'));
  assert.ok(!wp.isAllowedEndpoint('https://fcm.googleapis.com.evil.example/x'));
  assert.ok(!wp.isAllowedEndpoint('https://localhost:4173/api/items'));
});

// ---------- scheduling rules ----------
// 14:00 UTC = 19:30 in India (getTimezoneOffset() = -330).
const NOW = Date.UTC(2026, 11, 10, 14, 0);
const iso = (t) => new Date(t).toISOString();

function makeDb({ items = [], checkins = [], log = [], cap = 1, prefs = {} } = {}) {
  return {
    products: [
      { id: 'p-laptop', name: 'Fold One 14 laptop', category: 'electronics' },
      { id: 'p-kettle', name: 'Kettle', category: 'kitchen' },
    ],
    items,
    checkins,
    breaks: [],
    settings: { maxPerWeek: cap, notify: { ...notify.DEFAULT_PREFS, ...prefs } },
    pushSubs: [{ ...fakeBrowser().sub, tzOffset: -330 }],
    pushLog: log,
  };
}
const laptop = { id: 'i1', userId: 'me', productId: 'p-laptop', pricePaid: 70000, purchasedAt: iso(NOW - 400 * DAY), addedAt: iso(NOW - 400 * DAY), returnWindowDays: 0, warrantyMonths: 0 };
const kettle = { id: 'i2', userId: 'me', productId: 'p-kettle', pricePaid: 2500, purchasedAt: iso(NOW - 5 * DAY), addedAt: iso(NOW - 5 * DAY), returnWindowDays: 7, warrantyMonths: 0 };

test('sends the due check-in in the evening, linking straight to it', () => {
  const p = notify.plan(makeDb({ items: [laptop] }), NOW, 'me');
  assert.equal(p.message.key, 'checkin:i1:1y');
  assert.equal(p.message.data.url, '/#/checkin/i1');
  assert.match(p.message.data.title, /Fold One 14 laptop, 1 year on/);
});

test('respects the chosen hour and quiet hours after 9pm (local time)', () => {
  const db = makeDb({ items: [laptop] });
  assert.equal(notify.plan(db, Date.UTC(2026, 11, 10, 8, 0), 'me').reason, 'outside notification hours'); // 13:30 local
  assert.equal(notify.plan(db, Date.UTC(2026, 11, 10, 16, 0), 'me').reason, 'outside notification hours'); // 21:30 local
  db.settings.notify.hour = 9;
  assert.ok(notify.plan(db, Date.UTC(2026, 11, 10, 4, 0), 'me').message); // 09:30 local
});

test('never repeats a nudge, and sends at most one a day', () => {
  const sent = makeDb({ items: [laptop], log: [{ key: 'checkin:i1:1y', at: iso(NOW - 3 * DAY) }] });
  assert.equal(notify.plan(sent, NOW, 'me').reason, 'nothing to send');
  const today = makeDb({ items: [laptop], log: [{ key: 'warranty:x:0', at: iso(NOW - 2 * 3600000) }] });
  assert.equal(notify.plan(today, NOW, 'me').reason, 'already sent one today');
  const testOnly = makeDb({ items: [laptop], log: [{ key: 'test:1', at: iso(NOW - 3600000), test: true }] });
  assert.ok(notify.plan(testOnly, NOW, 'me').message, 'test notifications do not count');
});

test('check-in nudges stay within the weekly limit, counting answers given on your own', () => {
  const other = { ...laptop, id: 'i3' };
  const answered = [{ itemId: 'i3', productId: 'p-laptop', checkpoint: '1y', createdAt: iso(NOW - 2 * DAY) }];
  assert.equal(notify.plan(makeDb({ items: [laptop, other], checkins: answered }), NOW, 'me').reason, 'nothing to send');
  assert.ok(notify.plan(makeDb({ items: [laptop, other], checkins: answered, cap: 2 }), NOW, 'me').message);
  const nudged = makeDb({ items: [laptop], log: [{ key: 'checkin:zz:3m', at: iso(NOW - 2 * DAY) }] });
  assert.equal(notify.plan(nudged, NOW, 'me').reason, 'nothing to send');
});

test('a closing return window goes first; turning a type off is respected', () => {
  const both = makeDb({ items: [laptop, kettle] });
  assert.equal(notify.plan(both, NOW, 'me').message.key, 'return:i2:0');
  assert.equal(notify.plan(makeDb({ items: [laptop, kettle], prefs: { reminders: false } }), NOW, 'me').message.key, 'checkin:i1:1y');
  assert.equal(notify.plan(makeDb({ items: [laptop], prefs: { checkins: false } }), NOW, 'me').reason, 'nothing to send');
});

test('run() logs what was delivered and drops subscriptions the push service says are gone', async () => {
  const db = makeDb({ items: [laptop] });
  db.pushSubs.push({ ...fakeBrowser('https://fcm.googleapis.com/fcm/send/dead').sub, tzOffset: -330 });
  const r = await notify.run(db, NOW, 'me', async (sub) => (sub.endpoint.endsWith('dead') ? { ok: false, gone: true } : { ok: true }));
  assert.equal(r.sent, true);
  assert.equal(r.removed, 1);
  assert.equal(db.pushSubs.length, 1);
  assert.equal(db.pushLog[0].key, 'checkin:i1:1y');
  assert.equal((await notify.run(db, NOW + 60000, 'me', async () => ({ ok: true }))).reason, 'already sent one today');
});

test('send() posts an encrypted body with the right headers', async () => {
  const { ua, auth, sub } = fakeBrowser();
  const file = path.join(require('./tmp').makeTmp('verity-'), 'vapid.json');
  let captured;
  const r = await wp.send(sub, { title: 'Hi' }, {
    vapid: wp.loadOrCreateVapid(file), subject: 'mailto:x@example.com',
    fetchImpl: async (url, init) => { captured = { url, init }; return { status: 201 }; },
  });
  assert.equal(r.ok, true);
  assert.equal(captured.init.headers['Content-Encoding'], 'aes128gcm');
  assert.ok(Number(captured.init.headers.TTL) > 0);
  assert.equal(JSON.parse(browserDecrypt(captured.init.body, ua, auth)).title, 'Hi');
  const blocked = await wp.send({ ...sub, endpoint: 'https://evil.example/x' }, {}, { vapid: wp.loadOrCreateVapid(file), subject: 's' });
  assert.equal(blocked.ok, false);
});

// The worked example in RFC 8291 (section 5 and appendix A): fixed keys, salt and message, one
// correct output. Matching it byte for byte means the encryption follows the standard exactly,
// not just that it agrees with our own decrypt above.
test('encryption matches the RFC 8291 example byte for byte', () => {
  const B = (s) => Buffer.from(s.replace(/\s+/g, ''), 'base64url');
  const sender = crypto.createECDH('prime256v1');
  sender.setPrivateKey(B('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'));
  assert.ok(sender.getPublicKey().equals(B('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8')));
  const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/rfc', keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } };
  const out = wp.encrypt('When I grow up, I want to be a watermelon', sub, { salt: B('DGv6ra1nlYgDCS1FRnbzlw'), senderKeys: sender });
  const expected = B(`DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_y
    l95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN`);
  assert.strictEqual(out.toString('base64url'), expected.toString('base64url'));
});

test('a browser key that is not on the curve is refused when subscribing', () => {
  const { sub } = fakeBrowser();
  assert.ok(wp.validSubscription(sub));
  const offCurve = Buffer.alloc(65, 7); offCurve[0] = 4; // right length and prefix, not a real point
  assert.equal(wp.validSubscription({ ...sub, keys: { ...sub.keys, p256dh: wp.b64u(offCurve) } }), false);
});

test('send() never throws, and says why a message was not delivered', async () => {
  const file = path.join(require('./tmp').makeTmp('verity-'), 'vapid.json');
  const opts = (fetchImpl) => ({ vapid: wp.loadOrCreateVapid(file), subject: 'mailto:x@example.com', fetchImpl });
  const { sub } = fakeBrowser();
  const offCurve = Buffer.alloc(65, 7); offCurve[0] = 4;

  // Bad keys (stored before keys were checked): reported and marked gone, so they're removed.
  const bad = await wp.send({ ...sub, keys: { ...sub.keys, p256dh: wp.b64u(offCurve) } }, { title: 'x' }, opts(async () => ({ status: 201 })));
  assert.deepStrictEqual([bad.ok, bad.gone], [false, true]);
  assert.match(bad.error, /Unusable subscription keys/);

  // The push service refuses the VAPID key: a hint, plus what the service said.
  const refused = await wp.send(sub, { title: 'x' }, opts(async () => ({ status: 403, text: async () => 'the key in the authorization header does not match' })));
  assert.deepStrictEqual([refused.ok, refused.gone, refused.status, refused.host], [false, false, 403, 'fcm.googleapis.com']);
  assert.match(refused.error, /VAPID key.*does not match/);

  // No network.
  const offline = await wp.send(sub, { title: 'x' }, opts(async () => { throw new Error('getaddrinfo ENOTFOUND'); }));
  assert.equal(offline.ok, false);
  assert.match(offline.error, /could not reach the push service.*ENOTFOUND/);

  // A message too large to send isn't the subscription's fault: it is kept.
  const big = await wp.send(sub, { body: 'x'.repeat(5000) }, opts(async () => ({ status: 201 })));
  assert.deepStrictEqual([big.ok, big.gone], [false, false]);
});

test('run() carries on past a browser that fails, and reports why', async () => {
  const db = makeDb({ items: [laptop] });
  db.pushSubs.push({ ...fakeBrowser('https://fcm.googleapis.com/fcm/send/broken').sub, tzOffset: -330 });
  const r = await notify.run(db, NOW, 'me', async (sub) => {
    if (sub.endpoint.endsWith('broken')) throw new Error('boom');
    return { ok: true };
  });
  assert.equal(r.delivered, 1, 'the other browser still got it');
  assert.equal(r.failures.length, 1);
  assert.match(r.failures[0].error, /boom/);
});
