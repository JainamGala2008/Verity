// Minimal Web Push sender with no dependencies.
// VAPID (RFC 8292) for identifying this server, aes128gcm payload encryption (RFC 8188 / RFC 8291).
// test/push.test.js checks encrypt() against the worked example in RFC 8291, byte for byte.
// send() never throws: every failure comes back as { ok: false, error } so one bad subscription
// can't stop notifications for anyone else, and the scheduler can log why.
const crypto = require('crypto');
const fs = require('fs');

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const fromB64u = (s) => Buffer.from(String(s || ''), 'base64url');
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();

// Only real browser push services. The server POSTs to whatever endpoint a browser gives it,
// so an allow-list stops it being pointed at arbitrary hosts.
const PUSH_HOSTS = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'web.push.apple.com',
  'push.apple.com',
  'notify.windows.com',
];
function isAllowedEndpoint(endpoint) {
  try {
    const u = new URL(endpoint);
    if (u.protocol !== 'https:') return false;
    return PUSH_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));
  } catch { return false; }
}

// The browser's public key must be a real point on the P-256 curve (RFC 8291, section 7), or
// encrypting for it fails. Checked when a browser subscribes, so a bad key never gets stored.
function onCurve(point) {
  try { const e = crypto.createECDH('prime256v1'); e.generateKeys(); e.computeSecret(point); return true; } catch { return false; }
}

function validSubscription(sub) {
  if (!sub || typeof sub.endpoint !== 'string' || sub.endpoint.length > 2000) return false;
  const p = fromB64u(sub.keys && sub.keys.p256dh);
  const a = fromB64u(sub.keys && sub.keys.auth);
  return p.length === 65 && p[0] === 4 && a.length >= 16 && onCurve(p);
}

// What a refusal from the push service most likely means, for the log.
const HINTS = {
  400: 'the push service could not read the request',
  401: "the push service rejected this server's VAPID signature: check VAPID_SUBJECT, and that data/vapid.json hasn't changed since browsers subscribed",
  403: "the push service rejected this server's VAPID key: if data/vapid.json was replaced, browsers must turn notifications off and on again",
  413: 'the message is too large',
  429: 'too many messages: the push service is rate limiting this server',
};

// VAPID keys are created once and kept next to the database.
function loadOrCreateVapid(file) {
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = privateKey.export({ format: 'jwk' });
  const keys = { jwk, publicKey: b64u(Buffer.concat([Buffer.from([4]), fromB64u(jwk.x), fromB64u(jwk.y)])) };
  fs.writeFileSync(file, JSON.stringify(keys), { mode: 0o600 });
  return keys;
}

function vapidAuthorization(endpoint, vapid, subject, now = Date.now()) {
  const header = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const claims = b64u(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject }));
  const key = crypto.createPrivateKey({ key: vapid.jwk, format: 'jwk' });
  const sig = crypto.sign('sha256', Buffer.from(`${header}.${claims}`), { key, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${header}.${claims}.${b64u(sig)}, k=${vapid.publicKey}`;
}

// Encrypts a payload for one browser subscription (single aes128gcm record).
function encrypt(payload, sub, { salt = crypto.randomBytes(16), senderKeys } = {}) {
  const uaPublic = fromB64u(sub.keys.p256dh);
  const authSecret = fromB64u(sub.keys.auth);
  const sender = senderKeys || crypto.createECDH('prime256v1');
  if (!senderKeys) sender.generateKeys();
  const asPublic = sender.getPublicKey();
  const shared = sender.computeSecret(uaPublic);

  const prkKey = hmac(authSecret, shared);
  const ikm = hmac(prkKey, Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12);

  const plain = Buffer.concat([Buffer.from(payload, 'utf8'), Buffer.from([2])]); // 0x02 = last record
  if (plain.length > 3800) throw new Error('Push payload too large');
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const body = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, body]);
}

// Sends one notification. Returns { ok, status, gone } where gone means the subscription is dead.
// Also host: the push service's name, safe to log (the endpoint itself identifies the browser).
async function send(sub, data, { vapid, subject, ttl = 24 * 3600, urgency = 'normal', fetchImpl = fetch, allowAnyHost = false } = {}) {
  let host = '';
  try { host = new URL(sub.endpoint).hostname; } catch { /* reported below */ }
  if (!allowAnyHost && !isAllowedEndpoint(sub.endpoint)) return { ok: false, status: 0, gone: true, host, error: 'Endpoint is not a known push service' };
  let body;
  try {
    body = encrypt(JSON.stringify(data), sub);
  } catch (e) {
    // Keys no browser could have made (stored before keys were checked): the subscription is unusable.
    const tooLarge = /too large/.test(e.message);
    return { ok: false, status: 0, gone: !tooLarge, host, error: tooLarge ? e.message : `Unusable subscription keys (${e.message})` };
  }
  try {
    const res = await fetchImpl(sub.endpoint, {
      method: 'POST',
      headers: {
        Authorization: vapidAuthorization(sub.endpoint, vapid, subject),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(ttl),
        Urgency: urgency,
      },
      body,
    });
    const ok = res.status >= 200 && res.status < 300;
    const gone = res.status === 404 || res.status === 410;
    if (ok || gone) return { ok, status: res.status, gone, host };
    let said = '';
    try { said = typeof res.text === 'function' ? String(await res.text()).replace(/\s+/g, ' ').trim().slice(0, 200) : ''; } catch { /* no body */ }
    return { ok: false, status: res.status, gone: false, host, error: [HINTS[res.status] || `HTTP ${res.status}`, said].filter(Boolean).join(': ') };
  } catch (e) {
    return { ok: false, status: 0, gone: false, host, error: `could not reach the push service (${e.message})` };
  }
}

module.exports = { loadOrCreateVapid, vapidAuthorization, encrypt, send, isAllowedEndpoint, validSubscription, b64u, fromB64u };
