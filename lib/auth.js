// Email one-time-code sign-in and cookie sessions. No passwords.
const crypto = require('crypto');
const fs = require('fs');

const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const SESSION_TTL_MS = 90 * 86400000;
const TOUCH_EVERY_MS = 86400000; // extend a session at most once a day, not on every request
const COOKIE = 'verity_session';
// The cookie's name from when the app was called Two Years Later. Still accepted, so nobody is
// signed out by the rename: on their next visit it's swapped for the new one.
const OLD_COOKIE = 'tyl_session';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

class AuthError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; Object.assign(this, extra); }
}

// A secret kept next to the database: codes and tokens are stored as HMACs with it,
// so a copy of the database alone can't be used to sign in or to brute-force a code.
function loadOrCreateSecret(file) {
  try { return Buffer.from(fs.readFileSync(file, 'utf8').trim(), 'base64url'); }
  catch {
    const s = crypto.randomBytes(32);
    fs.writeFileSync(file, s.toString('base64url'), { mode: 0o600 });
    return s;
  }
}

function normalizeEmail(raw) {
  const e = String(raw || '').trim().toLowerCase();
  return e.length <= 254 && EMAIL_RE.test(e) ? e : null;
}

// Fixed-window counters kept in memory. Enough for one server process.
function rateLimiter() {
  const hits = new Map();
  return {
    // Returns 0 if allowed (and counts it), otherwise the ms until it would be allowed.
    take(key, limit, windowMs, now = Date.now()) {
      const list = (hits.get(key) || []).filter((t) => t > now - windowMs);
      if (list.length >= limit) { hits.set(key, list); return list[0] + windowMs - now; }
      list.push(now);
      hits.set(key, list);
      return 0;
    },
    sweep(now = Date.now(), maxWindowMs = 24 * 3600000) {
      for (const [k, list] of hits) if (!list.some((t) => t > now - maxWindowMs)) hits.delete(k);
    },
  };
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

// newAccountsPerIp: how many new accounts one network address may create in a day. Signing in to
// an existing account is never limited by it. It makes a pile of throwaway accounts (to tilt a
// product's numbers) slower to build; it can't stop someone with many networks.
function createAuth(repo, { secret, sendCode, log = console.log, secureCookies = false, localUserId = null, showCodes = false, newAccountsPerIp = 10 }) {
  const hmac = (s) => crypto.createHmac('sha256', secret).update(s).digest('base64url');
  const limits = rateLimiter();
  const minutes = (ms) => Math.max(1, Math.ceil(ms / 60000));

  function cookie(token, maxAgeMs, name = COOKIE) {
    return [
      `${name}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${Math.floor(maxAgeMs / 1000)}`,
      ...(secureCookies ? ['Secure'] : []),
    ].join('; ');
  }
  const forgetOld = () => cookie('', 0, OLD_COOKIE);
  // The session token from either cookie name, and whether it came from the old one.
  function tokenOf(req) {
    const jar = parseCookies(req.headers.cookie);
    if (jar[COOKIE]) return { token: jar[COOKIE], old: false };
    return { token: jar[OLD_COOKIE], old: !!jar[OLD_COOKIE] };
  }

  async function start(rawEmail, ip, now = Date.now()) {
    const email = normalizeEmail(rawEmail);
    if (!email) throw new AuthError(400, 'Enter a valid email address');
    const wait = limits.take(`ip:${ip}`, 20, 3600000, now) || limits.take(`email:${email}`, 3, 15 * 60000, now);
    if (wait) throw new AuthError(429, `Too many codes asked for. Try again in ${minutes(wait)} minute${minutes(wait) > 1 ? 's' : ''}.`);
    const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
    repo.replaceLoginCode(email, hmac(`${email}:${code}`), new Date(now + CODE_TTL_MS).toISOString(), ip);
    try {
      await sendCode(email, code);
    } catch (e) {
      repo.deleteLoginCodes(email);
      log(`Couldn't send a sign-in code: ${e.message}`); // never logs the code itself
      throw new AuthError(502, "We couldn't send the email just now. Try again in a minute.");
    }
    // Same answer whether or not the email has an account. In demo mode the code comes back to show on screen.
    return showCodes ? { sent: true, email, demoCode: code } : { sent: true, email };
  }

  // Checks a code sent to an email address. Throws if it's wrong, expired or used up.
  function checkCode(rawEmail, rawCode, ip, now) {
    const email = normalizeEmail(rawEmail);
    const code = String(rawCode || '').replace(/\D/g, '');
    if (!email || code.length !== 6) throw new AuthError(400, 'Enter the 6-digit code from the email');
    const wait = limits.take(`verify-ip:${ip}`, 60, 3600000, now);
    if (wait) throw new AuthError(429, `Too many tries. Try again in ${minutes(wait)} minutes.`);

    const row = repo.getLoginCode(email);
    if (!row || Date.parse(row.expiresAt) < now || row.attempts >= MAX_ATTEMPTS) {
      throw new AuthError(400, 'That code has expired or was used up. Ask for a new one.', { expired: true });
    }
    const ok = crypto.timingSafeEqual(Buffer.from(hmac(`${email}:${code}`)), Buffer.from(row.codeHash));
    if (!ok) {
      repo.bumpLoginAttempts(row.id);
      const left = MAX_ATTEMPTS - row.attempts - 1;
      if (left <= 0) throw new AuthError(400, 'That code is wrong, and it was the last try. Ask for a new one.', { expired: true });
      throw new AuthError(400, `That code isn't right. ${left} ${left === 1 ? 'try' : 'tries'} left.`);
    }
    return email;
  }

  function verify(rawEmail, rawCode, { ip, userAgent } = {}, now = Date.now()) {
    const email = checkCode(rawEmail, rawCode, ip, now);
    const isNew = !repo.getUserByEmail(email) && !(localUserId && repo.unclaimedLocalUser(localUserId));
    if (isNew && newAccountsPerIp > 0) {
      const wait = limits.take(`new-account-ip:${ip}`, newAccountsPerIp, 24 * 3600000, now);
      if (wait) throw new AuthError(429, `Too many new accounts from this network today. Try again in ${Math.ceil(wait / 3600000)} hour${Math.ceil(wait / 3600000) > 1 ? 's' : ''}, or sign in to an account you already have.`);
    }

    return repo.tx(() => {
      repo.deleteLoginCodes(email); // single use
      let user = repo.getUserByEmail(email);
      let created = false;
      if (!user) {
        // The first person to sign in on an install that was used before accounts existed
        // takes over that data, so nothing added earlier is lost.
        const local = localUserId && repo.unclaimedLocalUser(localUserId);
        if (local) repo.setUserEmail(local.id, email);
        else { repo.ensureUser(crypto.randomUUID(), { email }); created = true; }
        user = repo.getUserByEmail(email);
      }
      const token = crypto.randomBytes(32).toString('base64url');
      repo.insertSession({
        userId: user.id,
        tokenHash: hmac(token),
        createdAt: new Date(now).toISOString(),
        expiresAt: new Date(now + SESSION_TTL_MS).toISOString(),
        userAgent: String(userAgent || '').slice(0, 200),
      });
      return { user, created, setCookie: cookie(token, SESSION_TTL_MS) }; // the new name wins over any old cookie
    });
  }

  // Returns the signed-in user for a request, or null.
  function userFor(req, now = Date.now()) {
    const { token, old } = tokenOf(req);
    if (!token || token.length > 100) return null;
    const s = repo.getSession(hmac(token));
    if (!s) return null;
    if (Date.parse(s.expiresAt) < now) { repo.deleteSession(hmac(token)); return null; }
    let setCookie = null;
    if (now - Date.parse(s.lastSeenAt) > TOUCH_EVERY_MS) {
      repo.touchSession(s.id, new Date(now).toISOString(), new Date(now + SESSION_TTL_MS).toISOString());
      setCookie = cookie(token, SESSION_TTL_MS);
    }
    if (old) setCookie = [cookie(token, SESSION_TTL_MS), forgetOld()]; // move to the new name
    const user = repo.getUser(s.userId);
    return user ? { user, setCookie, sessionId: s.id } : null;
  }

  function logout(req) {
    const jar = parseCookies(req.headers.cookie);
    for (const token of new Set([jar[COOKIE], jar[OLD_COOKIE]])) if (token) repo.deleteSession(hmac(token));
    return [cookie('', 0), forgetOld()];
  }

  // Moves an account to a new email address, once a code sent to that address has been entered.
  function changeEmail(userId, rawEmail, rawCode, ip, now = Date.now()) {
    const email = checkCode(rawEmail, rawCode, ip, now);
    return repo.tx(() => {
      repo.deleteLoginCodes(email);
      const other = repo.getUserByEmail(email);
      if (other && other.id !== userId) throw new AuthError(409, 'That email already has its own account. Delete that account first, or use another address.');
      repo.setUserEmail(userId, email);
      return { email };
    });
  }

  return { start, verify, changeEmail, userFor, logout, sweep: (now) => { limits.sweep(now); repo.purgeExpired(new Date(now || Date.now()).toISOString()); } };
}

module.exports = { createAuth, loadOrCreateSecret, normalizeEmail, parseCookies, rateLimiter, AuthError, COOKIE, OLD_COOKIE, MAX_ATTEMPTS, CODE_TTL_MS, SESSION_TTL_MS };
