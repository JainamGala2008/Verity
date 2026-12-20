// Verity: no-dependency Node server. Run `node server.js`, open http://localhost:4173
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { openDb, insertData } = require('./lib/db');
const { createSocial, seedSocial, cleanText: cleanPost } = require('./lib/social');
const { seedStories } = require('./lib/seed-stories');
const { importJson } = require('./lib/import-json');
const { seed, DEMO_VERSION } = require('./lib/seed');
const { clientIp } = require('./lib/client-ip');
const { promoProblem } = require('./lib/links');
const { CATEGORIES, getCategory } = require('./lib/categories');
const { DAY, CHECKPOINTS, checkpointState } = require('./lib/checkpoints');
const { productCard, productSummary, indexDb } = require('./lib/aggregate');
const { meView, notifyState } = require('./lib/owner');
const webpush = require('./lib/webpush');
const notify = require('./lib/notify');
const { createAuth, loadOrCreateSecret, rateLimiter } = require('./lib/auth');
const { findMatch } = require('./lib/match');
const APP_VERSION = require('./package.json').version;
const { createSender } = require('./lib/email');
const { loadConfig, checkConfig } = require('./lib/config');
const { moneyFormat } = require('./lib/money');
const { backupIfDue } = require('./lib/backup');

const PUBLIC_DIR = path.join(__dirname, 'public');
// Data added before accounts existed belongs to this user; the first person to sign in takes it over.
const LOCAL_USER = 'me';

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (msg) => { throw new HttpError(400, msg); };
const now = () => Date.now();
const newId = () => crypto.randomUUID();
const cleanText = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
// Text other people will see: the same, but links are refused (see lib/links.js).
const publicText = (v, max) => { const t = cleanText(v, max); const promo = t && promoProblem(t); if (promo) bad(promo); return t; };
const oneOf = (v, list, name) => { if (!list.includes(v)) bad(`Invalid ${name}`); return v; };

function readBody(req, limit = 3 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new HttpError(413, 'Request too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new HttpError(400, 'Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

// Opens (or creates) the database. On first start it moves an old data/db.json across,
// or fills in sample data so every screen has something to show.
function openStore(dataDir, { seedDemo = true, log = console.log } = {}) {
  fs.mkdirSync(path.join(dataDir, 'receipts'), { recursive: true });
  const repo = openDb(path.join(dataDir, 'app.db'));
  let fresh = false;
  if (repo.isEmpty()) {
    const legacy = path.join(dataDir, 'db.json');
    if (fs.existsSync(legacy)) {
      const c = importJson(repo, JSON.parse(fs.readFileSync(legacy, 'utf8')), { userId: LOCAL_USER });
      fs.renameSync(legacy, `${legacy}.imported`);
      log(`Moved data/db.json into SQLite: ${c.products} products, ${c.items} items, ${c.checkins} check-ins (old file kept as db.json.imported)`);
    } else fresh = true;
  }
  // Sample data: loaded on first start, and swapped for the new set when it changes (DEMO_VERSION).
  // Only the sample owners and what they wrote are replaced; real accounts and their things stay.
  // A database that started from real data (an old db.json) never gets sample data added on top.
  if (seedDemo && (fresh || repo.hasDemo()) && repo.getMeta('demoVersion') !== DEMO_VERSION) {
    const had = !fresh;
    if (had) repo.wipeDemo();
    const data = seed({ products: [], items: [], checkins: [], breaks: [] });
    insertData(repo, data);
    log(`${had ? 'Refreshed' : 'Seeded'} demo data: ${data.products.length} products, ${data.items.length} owners, ${data.checkins.length} check-ins`);
    const c = seedSocial(repo, { force: true });
    if (c) log(`Seeded sample conversations: ${c.votes} helpful votes, ${c.comments} comments, ${c.likes} comment likes, ${c.questions} questions, ${c.answers} answers, ${c.profiles} public profiles, ${c.follows} follows`);
    const st = seedStories(repo);
    if (st) log(`Added sample posts with photos and videos: ${st.posts} posts, ${st.media} photos and videos${st.missing.length ? ` (no matching note for ${st.missing.join(', ')})` : ''}`);
    repo.setMeta('demoVersion', DEMO_VERSION);
  }
  return repo;
}

// Options override the settings read from the environment (lib/config.js); tests use them.
function createApp(options = {}) {
  const cfg = loadConfig();
  const {
    dataDir = cfg.dataDir,
    demo = cfg.demo, // sample products and owners: seeded and shown only when on
    log = console.log,
    fetchImpl,
    sendCode, // (email, code) => Promise; defaults to the configured email service
    baseUrl = cfg.baseUrl, // e.g. https://yourdomain.com; when set, only that origin may write
    newAccountDays = cfg.newAccountDays, // new accounts count in public numbers after this many days
    limits = {}, // daily caps per account; see LIMITS below
    vapidSubject = cfg.vapidSubject,
    trustProxy = cfg.trustProxy,
    backupDir: backupDirOption,
    backupKeep = cfg.backupKeep,
    contactEmail = cfg.contactEmail,
    currency = cfg.currency, // every price on the site is in this currency (lib/money.js)
    locale = cfg.locale,
    // Shows sign-in codes on screen (demo only). Off when sample data is off or codes are really delivered.
    showCodes = cfg.showCodes && demo && !sendCode,
  } = options;
  // Backups sit next to the data unless BACKUP_DIR says otherwise.
  const backupDir = backupDirOption || (options.dataDir ? path.join(dataDir, 'backups') : cfg.backupDir);
  const RECEIPT_DIR = path.join(dataDir, 'receipts');
  const repo = openStore(dataDir, { seedDemo: demo, log });
  const money = moneyFormat({ currency, locale: locale || undefined });
  // The database remembers its currency. Changing it later would quietly read every stored price
  // in the new currency, so the server refuses to start instead. A database from before this
  // setting existed is in rupees.
  const storedCurrency = repo.getMeta('currency') || (repo.hasPricedItems() ? 'INR' : currency);
  if (storedCurrency !== currency) {
    repo.close();
    throw new Error(`This site's prices are in ${storedCurrency}, but CURRENCY is ${currency}. Every stored price would be read in the wrong currency. Set CURRENCY=${storedCurrency}, or start a new database for a new currency.`);
  }
  repo.setMeta('currency', currency);
  const pub = () => ({ publicSince: publicSince(), includeDemo: demo });
  const LIMITS = { itemsPerDay: 300, checkinsPerDay: 30, breaksPerItem: 20, repliesPerDay: 30, questionsPerDay: 5, answersPerDay: 30, followsPerDay: 200, ...limits };
  const secret = loadOrCreateSecret(path.join(dataDir, 'auth-secret'));
  const keyed = (s) => crypto.createHmac('sha256', secret).update(s).digest('base64url').slice(0, 22);
  const publicSince = () => new Date(now() - newAccountDays * DAY).toISOString();
  const social = createSocial(repo, { now, pub: () => pub() });
  const lookupLimit = rateLimiter();

  // Receipts live in a folder per owner: receipts/<userId>/<file>. Move any older flat ones.
  const receiptPath = (userId, file) => path.join(RECEIPT_DIR, userId, path.basename(file));
  for (const it of repo.itemsWithReceipts()) {
    const flat = path.join(RECEIPT_DIR, path.basename(it.receipt));
    if (fs.existsSync(flat)) {
      fs.mkdirSync(path.join(RECEIPT_DIR, it.userId), { recursive: true });
      fs.renameSync(flat, receiptPath(it.userId, it.receipt));
    }
  }

  // Product cards are worked out from thousands of rows, so keep them for a few minutes.
  // Any new owner data clears them; the time limit covers the parts that change with the date.
  const CARD_TTL_MS = 5 * 60 * 1000;
  let dataVersion = 0;
  const cardCache = new Map();
  const changed = () => { dataVersion++; cardCache.clear(); };
  function cached(key, build) {
    const hit = cardCache.get(key);
    if (hit && hit.version === dataVersion && now() - hit.at < CARD_TTL_MS) return hit.value;
    const value = build();
    if (cardCache.size > 2000) cardCache.clear();
    cardCache.set(key, { value, version: dataVersion, at: now() });
    return value;
  }
  // Too many of something in the last 24 hours stops a single account from flooding the numbers.
  function underLimit(userId, kind, adding, limit, what) {
    if (repo.countSince(userId, kind, new Date(now() - DAY).toISOString()) + adding > limit) {
      throw new HttpError(429, `That's more ${what} than one account can add in a day. Try again tomorrow.`);
    }
  }

  const auth = createAuth(repo, {
    secret,
    sendCode: sendCode || createSender(cfg.email, { log, fetchImpl }),
    log,
    secureCookies: baseUrl.startsWith('https://'),
    localUserId: LOCAL_USER,
    showCodes: showCodes && demo, // never without sample data on
  });
  // trustProxy: how many proxies sit in front of the app (true counts as one). See lib/client-ip.js.
  const hops = trustProxy === true ? 1 : Number(trustProxy) || 0;
  const ipOf = (req) => clientIp(req, hops);

  // Writes must come from this app's own pages: a JSON request whose Origin is our own address.
  // Browsers won't let another site send that, so it can't make you add, answer or delete anything.
  function checkWriteRequest(req) {
    const expected = baseUrl ? new URL(baseUrl).origin : `http://${req.headers.host}`;
    const allowed = new Set([expected, expected.replace(/^http:/, 'https:')]);
    // In a GitHub Codespace the app is opened through GitHub's forwarded address, not localhost.
    if (!baseUrl && process.env.CODESPACE_NAME && process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN) {
      const port = String(req.headers.host || '').split(':')[1] || '80';
      allowed.add(`https://${process.env.CODESPACE_NAME}-${port}.${process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}`);
    }
    if (!allowed.has(req.headers.origin)) throw new HttpError(403, 'This request came from somewhere else and was refused');
    const type = String(req.headers['content-type'] || '').split(';')[0].trim();
    if (type !== 'application/json') throw new HttpError(415, 'Send JSON');
  }
  const vapid = webpush.loadOrCreateVapid(path.join(dataDir, 'vapid.json'));

  function sendPush(sub, data) {
    return webpush.send(sub, data, { vapid, subject: vapidSubject, ...(fetchImpl ? { fetchImpl } : {}) });
  }

  // Receipt files are named by their content, so the same photo always gets the same name. One
  // receipt can cover several things you bought together, but a photo already proving someone
  // else's purchase is refused: passing one receipt around a set of accounts doesn't verify them.
  // (Only the exact same file is caught; an edited or re-photographed receipt isn't.)
  function saveReceipt(userId, dataUrl) {
    const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
    if (!m) bad('Receipt must be a JPEG, PNG or WebP image');
    const bytes = Buffer.from(m[2], 'base64');
    const file = `r-${crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 32)}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
    if (repo.receiptOtherOwners(userId, file).length) bad('This receipt photo already proves a purchase on another account, so it can\'t verify this one.');
    fs.mkdirSync(path.join(RECEIPT_DIR, userId), { recursive: true });
    fs.writeFileSync(receiptPath(userId, file), bytes);
    return file;
  }
  // Removes a receipt file once none of this owner's things use it any more.
  const removeReceipt = (userId, file) => { if (file && !repo.receiptInUse(userId, file)) fs.rmSync(receiptPath(userId, file), { force: true }); };

  // Photos and videos owners add to their posts: media/<userId>/<file>. Sample media ships in public/samples.
  const MEDIA_DIR = path.join(dataDir, 'media');
  const MEDIA_LIMITS = { image: { max: 4, bytes: 6 * 1024 * 1024, types: ['jpeg', 'png', 'webp'] }, video: { max: 1, bytes: 25 * 1024 * 1024, types: ['mp4', 'webm'] } };
  const MEDIA_EDIT_DAYS = 7; // photos, a video and a longer write-up can be added for a week after answering
  const mediaPath = (userId, file) => path.join(MEDIA_DIR, path.basename(userId), path.basename(file));
  const MEDIA_TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm' };
  function saveMediaFile(userId, dataUrl, kind) {
    const lim = MEDIA_LIMITS[kind];
    const m = /^data:(image|video)\/([a-z0-9]+)(?:;codecs=[^;,]*)?;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
    if (!m || m[1] !== kind || !lim.types.includes(m[2])) bad(kind === 'image' ? 'Photos must be JPEG, PNG or WebP' : 'Videos must be MP4 or WebM');
    const buf = Buffer.from(m[3], 'base64');
    if (buf.length > lim.bytes) bad(`That ${kind === 'image' ? 'photo' : 'video'} is too large (${Math.round(lim.bytes / 1048576)} MB at most)`);
    const file = `${newId()}.${m[2] === 'jpeg' ? 'jpg' : m[2]}`;
    fs.mkdirSync(path.join(MEDIA_DIR, path.basename(userId)), { recursive: true });
    fs.writeFileSync(mediaPath(userId, file), buf);
    return file;
  }
  const uploadFile = (src) => (src && src.startsWith('upload:') ? src.slice(7) : null);
  const removeMediaFiles = (list) => {
    for (const m of list) for (const src of [m.src, m.poster]) { const f = uploadFile(src); if (f) fs.rmSync(mediaPath(m.userId, f), { force: true }); }
  };
  // Streams a file, honouring Range requests so videos can seek.
  function streamFile(req, res, file, type, extra = {}) {
    const size = fs.statSync(file).size;
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (range && (range[1] || range[2])) {
      let start = range[1] ? Number(range[1]) : size - Number(range[2]);
      let end = range[1] && range[2] ? Number(range[2]) : size - 1;
      start = Math.max(0, start); end = Math.min(end, size - 1);
      if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
      res.writeHead(206, { 'Content-Type': type, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', ...extra });
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes', ...extra });
    return fs.createReadStream(file).pipe(res);
  }

  function findOrCreateProduct(body) {
    if (body.productId) {
      const p = repo.getProduct(body.productId);
      if (!p || (p.demo && !demo)) bad('Unknown product');
      return p;
    }
    const np = body.newProduct || {};
    const name = publicText(np.name, 120);
    const brand = publicText(np.brand, 60);
    if (!name) bad('Product name is required');
    // With no brand given (e.g. imported from email), the name alone is enough to match a known product.
    const existing = repo.findProductByName(name, brand, { includeDemo: demo });
    if (existing) return existing;
    const p = { id: newId(), name, brand, category: getCategory(np.category).id, predecessorId: null, demo: false, createdAt: new Date().toISOString() };
    repo.insertProduct(p);
    return p;
  }

  // Validates and builds a new owned item. With dryRun, no product or receipt is created.
  // Verification: only a receipt photo counts as proof of purchase. Email imports don't: the email
  // is read in the browser and never sent here, so the server can't check it, and `source` is
  // just what the browser says (anyone could send source: 'email' with made-up purchases).
  function buildItem(userId, body, source, { dryRun = false } = {}) {
    const pricePaid = Number(body.pricePaid);
    if (!(pricePaid > 0) || pricePaid > 1e8) bad('Enter the price you paid');
    const purchased = Date.parse(body.purchasedAt);
    if (Number.isNaN(purchased)) bad('Enter when you bought it');
    if (purchased > now() + DAY) bad('Purchase date is in the future');
    if (purchased < now() - 15 * 365 * DAY) bad('Purchase date is too far back');
    if (dryRun && !publicText((body.newProduct || {}).name, 120)) bad('Product name is required');
    if (dryRun) publicText((body.newProduct || {}).brand, 60);
    if (body.pricePeriod != null && body.pricePeriod !== 'month' && body.pricePeriod !== 'year') bad('Price period must be month or year');
    const product = dryRun ? null : findOrCreateProduct(body);
    // Memberships and apps are stored as a yearly price; a monthly price is turned into one.
    const yearly = body.pricePeriod === 'month' && product && getCategory(product.category).kind === 'subscription' ? 12 : 1;
    const receipt = !dryRun && body.receipt ? saveReceipt(userId, body.receipt) : null;
    return {
      id: newId(),
      userId,
      productId: product ? product.id : null,
      pricePaid: Math.round(pricePaid * yearly),
      purchasedAt: new Date(purchased).toISOString(),
      addedAt: new Date().toISOString(),
      returnWindowDays: Math.max(0, Math.min(365, Number(body.returnWindowDays) || 0)),
      warrantyMonths: Math.max(0, Math.min(240, Number(body.warrantyMonths) || 0)),
      receiptNote: cleanText(body.receiptNote, 200),
      receipt,
      merchant: cleanText(body.merchant, 80) || null,
      source,
      timeCapsule: cleanText(body.timeCapsule, 500) || null,
      prediction: body.prediction === 'yes' || body.prediction === 'no' ? body.prediction : null,
      status: 'owned',
      verified: !!receipt,
      verifiedBy: receipt ? 'receipt' : null,
    };
  }

  // ---------- routes ----------
  async function api(req, res, url) {
    const parts = url.pathname.split('/').filter(Boolean).slice(1); // drop "api"
    const method = req.method;
    if (method !== 'GET' && method !== 'HEAD') checkWriteRequest(req);
    const session = auth.userFor(req);
    // A random id for this browser, only used so a refresh isn't counted as another reader.
    // Set on the first API call (the app makes several on load), long before any product is opened.
    // verity_v: was tyl_v (the app's old name). An old one keeps its id and moves to the new name.
    const idIn = (name) => (new RegExp(`(?:^|;\\s*)${name}=([A-Za-z0-9_-]{16,40})(?:;|$)`).exec(req.headers.cookie || '') || [])[1];
    const currentId = idIn('verity_v'), oldId = idIn('tyl_v');
    const browserId = currentId || oldId;
    const idCookie = (v, age) => `${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${baseUrl.startsWith('https://') ? '; Secure' : ''}`;
    if (!currentId && oldId) res.appendHeader('Set-Cookie', [idCookie(`verity_v=${oldId}`, 400 * 86400), idCookie('tyl_v=', 0)]);
    if (!browserId && !session && parts[0] !== 'lookup') { // extension lookups get no cookie
      res.appendHeader('Set-Cookie', idCookie(`verity_v=${crypto.randomBytes(16).toString('base64url')}`, 400 * 86400));
    }
    if (session && session.setCookie) res.appendHeader('Set-Cookie', session.setCookie);

    // ---------- sign-in ----------
    if (parts[0] === 'auth') {
      if (method === 'GET' && parts[1] === 'me') {
        return send(res, 200, { user: session ? { email: session.user.email } : null });
      }
      if (method === 'POST' && parts[1] === 'start') {
        const body = await readBody(req, 4096);
        return send(res, 200, await auth.start(body.email, ipOf(req)));
      }
      if (method === 'POST' && parts[1] === 'verify') {
        const body = await readBody(req, 4096);
        const r = auth.verify(body.email, body.code, { ip: ipOf(req), userAgent: req.headers['user-agent'] });
        res.appendHeader('Set-Cookie', r.setCookie);
        return send(res, 200, { user: { email: r.user.email }, created: r.created });
      }
      if (method === 'POST' && parts[1] === 'logout') {
        res.appendHeader('Set-Cookie', auth.logout(req));
        return send(res, 200, { ok: true });
      }
      // ----- account settings (signed in) -----
      if (parts[1] === 'sessions' || parts[1] === 'email' || parts[1] === 'logout-others') {
        if (!session) throw new HttpError(401, 'Sign in first', { signin: true });
        const uid = session.user.id;
        // The devices signed in to this account.
        if (method === 'GET' && parts[1] === 'sessions') {
          return send(res, 200, { sessions: repo.listSessions(uid).map((s) => ({ ...s, current: s.id === session.sessionId })) });
        }
        if (method === 'DELETE' && parts[1] === 'sessions' && parts[2]) {
          const id = Number(parts[2]);
          if (id === session.sessionId) bad('Use Sign out for this device');
          if (!repo.deleteSessionById(uid, id)) throw new HttpError(404, 'Not found');
          return send(res, 200, { ok: true });
        }
        if (method === 'POST' && parts[1] === 'logout-others') {
          return send(res, 200, { signedOut: repo.deleteOtherSessions(uid, session.sessionId) });
        }
        // Changing email: a code goes to the new address, then it's entered here.
        if (method === 'POST' && parts[1] === 'email' && parts[2] === 'start') {
          const body = await readBody(req, 4096);
          const r = await auth.start(body.email, ipOf(req));
          if (r.email === session.user.email) bad("That's already your email");
          return send(res, 200, r);
        }
        if (method === 'POST' && parts[1] === 'email' && parts[2] === 'verify') {
          const body = await readBody(req, 4096);
          return send(res, 200, auth.changeEmail(uid, body.email, body.code, ipOf(req)));
        }
      }
      throw new HttpError(404, 'Not found');
    }

    if (method === 'GET' && parts[0] === 'meta') {
      return send(res, 200, { categories: CATEGORIES, checkpoints: CHECKPOINTS, demo, contact: contactEmail || null, backupDays: backupKeep, version: APP_VERSION, currency: money.currency, locale: money.locale });
    }

    if (method === 'GET' && parts[0] === 'products' && !parts[1]) {
      const q = (url.searchParams.get('q') || '').toLowerCase().trim();
      const cat = url.searchParams.get('category') || '';
      const t = now();
      const matches = repo.allProducts({ includeDemo: demo })
        .filter((p) => (!q || `${p.name} ${p.brand}`.toLowerCase().includes(q)) && (!cat || p.category === cat));
      const list = cached(`list:${q}|${cat}`, () => {
        const scope = repo.summaryScope(matches.map((p) => p.id), pub());
        const idx = indexDb(scope);
        return matches
          .map((p) => {
            const s = productSummary(scope, p, t, idx);
            return { product: p, owners: s.owners, headline: s.headline, category: getCategory(p.category).label };
          })
          .sort((a, b) => (b.headline ? 1 : 0) - (a.headline ? 1 : 0) || b.owners - a.owners);
      });
      return send(res, 200, list);
    }

    if (method === 'GET' && parts[0] === 'products' && parts[1]) {
      const card = cached(`card:${parts[1]}`, () => {
        const scope = repo.cardScope(parts[1], pub());
        if (!scope) return null;
        // What a sample product's story is based on (real products in the demo), with sources.
        return { ...productCard(scope, parts[1], now()), info: (repo.getProduct(parts[1]) || {}).info || null };
      });
      if (!card) throw new HttpError(404, 'Product not found');
      if (url.searchParams.get('owner') !== '1') {
        // One view per person per product per day: the account if signed in, otherwise this
        // browser (a random id in a cookie), or its network address if cookies are off.
        const viewer = session ? `u:${session.user.id}` : browserId ? `b:${browserId}` : `ip:${keyed(ipOf(req))}`;
        repo.recordView(parts[1], new Date(now()).toISOString().slice(0, 10), viewer);
      }
      return send(res, 200, card);
    }

    // ---------- the browser extension ----------
    // Given a product name as a shop page shows it, the matching product here and its headline numbers.
    // Public data only, so any page may read it (the extension asks from the shop's page).
    // Only the name is sent: never the page address, and no cookies are needed or read.
    if (method === 'GET' && parts[0] === 'lookup') {
      res.setHeader('Access-Control-Allow-Origin', '*');
      const title = String(url.searchParams.get('title') || '').slice(0, 300);
      if (title.trim().length < 3) bad('Send the product name as ?title=');
      if (lookupLimit.take(`ip:${keyed(ipOf(req))}`, 120, 60000, now())) throw new HttpError(429, 'Too many lookups. Try again in a minute.');
      const r = cached(`lookup:${title.toLowerCase()}`, () => {
        const products = repo.allProducts({ includeDemo: demo });
        const { match, confidence, others } = findMatch(products, title);
        const summarise = (p) => {
          const scope = repo.summaryScope([p.id], pub());
          const sm = productSummary(scope, p, now(), indexDb(scope));
          return { id: p.id, name: p.name, brand: p.brand, category: getCategory(p.category).label, categoryId: p.category, sample: !!p.demo, owners: sm.owners, headline: sm.headline };
        };
        return { match: match ? { ...summarise(match), confidence } : null, others: others.map((p) => ({ id: p.id, name: p.name })) };
      });
      return send(res, 200, { ...r, appUrl: baseUrl || `http://${req.headers.host}` });
    }

    // ---------- owners talking (reading is open to everyone) ----------
    const viewerId = session ? session.user.id : null;
    if (method === 'GET' && parts[0] === 'feed') {
      return send(res, 200, social.feed({
        category: url.searchParams.get('category') || null,
        sort: ['new', 'following'].includes(url.searchParams.get('sort')) ? url.searchParams.get('sort') : 'top',
        offset: Number(url.searchParams.get('offset')) || 0,
        viewerId,
      }));
    }
    if (method === 'GET' && parts[0] === 'notes' && parts[1] && !parts[2]) return send(res, 200, social.note(parts[1], viewerId));
    // An owner's uploaded photo or video: visible wherever its post is visible, and always to its owner.
    if (method === 'GET' && parts[0] === 'media' && parts[1] && (!parts[2] || parts[2] === 'poster')) {
      const m = repo.getMedia(parts[1]);
      const file = m && uploadFile(parts[2] ? m.poster : m.src);
      if (!file || (m.userId !== viewerId && !repo.getNote(m.checkinId))) throw new HttpError(404, 'Not found');
      const p = mediaPath(m.userId, file);
      if (!fs.existsSync(p)) throw new HttpError(404, 'Not found');
      return streamFile(req, res, p, MEDIA_TYPES[path.extname(file).slice(1)] || 'application/octet-stream', { 'Cache-Control': 'private, max-age=3600' });
    }
    if (method === 'GET' && parts[0] === 'talk' && parts[1]) return send(res, 200, social.talk(parts[1], viewerId));
    if (method === 'GET' && parts[0] === 'u' && parts[1] && !parts[2]) return send(res, 200, social.profile(decodeURIComponent(parts[1]), viewerId));
    if (method === 'GET' && parts[0] === 'reviewers') return send(res, 200, { reviewers: social.reviewers(viewerId) });

    // Everything below is about your own things, so it needs you to be signed in.
    if (!session) throw new HttpError(401, 'Sign in to continue');
    const ME = session.user.id;

    // ---------- owners talking (writing needs an account) ----------
    if (method === 'POST' && parts[0] === 'vote') {
      const body = await readBody(req, 4096);
      return send(res, 200, social.vote(ME, body.type, String(body.id || ''), body.on !== false));
    }
    if (method === 'POST' && parts[0] === 'notes' && parts[2] === 'replies') {
      const body = await readBody(req, 8192);
      underLimit(ME, 'replies', 1, LIMITS.repliesPerDay, 'replies');
      const r = social.reply(ME, parts[1], body.text, { parentId: body.parentId || null, stance: body.stance || null });
      return send(res, 201, r);
    }
    if (method === 'POST' && parts[0] === 'comments' && parts[1] && parts[2] === 'like') {
      const body = await readBody(req, 1024);
      return send(res, 200, social.likeComment(ME, parts[1], body.on !== false));
    }
    if (method === 'POST' && parts[0] === 'u' && parts[1] && parts[2] === 'follow') {
      const body = await readBody(req, 1024);
      if (body.on !== false) underLimit(ME, 'follows', 1, LIMITS.followsPerDay, 'follows');
      return send(res, 200, social.follow(ME, decodeURIComponent(parts[1]), body.on !== false));
    }
    if (method === 'GET' && parts[0] === 'profile') return send(res, 200, social.myProfile(ME));
    if (method === 'POST' && parts[0] === 'profile') {
      const body = await readBody(req, 4096);
      const r = social.updateProfile(ME, body);
      changed();
      return send(res, 200, r);
    }
    if (method === 'POST' && parts[0] === 'talk' && parts[1] && parts[2] === 'questions') {
      const body = await readBody(req, 8192);
      underLimit(ME, 'questions', 1, LIMITS.questionsPerDay, 'questions');
      return send(res, 201, social.ask(ME, parts[1], body.text));
    }
    if (method === 'POST' && parts[0] === 'questions' && parts[2] === 'answers') {
      const body = await readBody(req, 8192);
      underLimit(ME, 'answers', 1, LIMITS.answersPerDay, 'answers');
      return send(res, 201, social.answer(ME, parts[1], body.text));
    }
    if (method === 'DELETE' && ['replies', 'questions', 'answers'].includes(parts[0]) && parts[1]) {
      return send(res, 200, social.remove(ME, parts[0].slice(0, -1).replace(/ie$/, 'y'), parts[1]));
    }
    if (method === 'POST' && parts[0] === 'report') {
      const body = await readBody(req, 4096);
      return send(res, 200, social.report(ME, body.type, String(body.id || ''), body.reason));
    }
    if (method === 'GET' && parts[0] === 'inbox') return send(res, 200, social.inbox(ME));

    if (method === 'GET' && parts[0] === 'me') return send(res, 200, meView(repo, ME, now(), { newAccountDays, money }));

    if (method === 'POST' && parts[0] === 'items' && !parts[1]) {
      const body = await readBody(req);
      underLimit(ME, 'items', 1, LIMITS.itemsPerDay, 'things');
      const item = repo.tx(() => {
        const it = buildItem(ME, body, 'manual');
        repo.insertItem(it);
        return it;
      });
      changed();
      return send(res, 201, { id: item.id });
    }

    // Purchases found in email. The email itself never reaches the server: only the
    // fields the person reviewed and ticked (name, category, price, date, shop).
    if (method === 'POST' && parts[0] === 'items' && parts[1] === 'bulk') {
      const body = await readBody(req, 512 * 1024);
      const source = body.source === 'email' ? 'email' : 'paste';
      if (!Array.isArray(body.items) || !body.items.length) bad('Nothing to import');
      if (body.items.length > 300) bad('Import at most 300 at a time');
      underLimit(ME, 'items', body.items.length, LIMITS.itemsPerDay, 'things');
      const errors = [];
      // Validate everything first so a bad row doesn't leave a half-finished import.
      const built = body.items.map((row, i) => {
        try {
          return buildItem(ME, {
            newProduct: { name: row.name, brand: row.brand, category: row.category },
            pricePaid: row.pricePaid,
            purchasedAt: row.purchasedAt,
            warrantyMonths: row.warrantyMonths,
            merchant: row.merchant,
          }, source, { dryRun: true });
        } catch (e) {
          errors.push({ index: i, name: String((row && row.name) || '').slice(0, 100), error: e.message });
          return null;
        }
      });
      if (errors.length) return send(res, 400, { error: `${errors.length} row${errors.length > 1 ? 's need' : ' needs'} fixing`, errors });
      const added = [], skipped = [];
      repo.tx(() => {
        body.items.forEach((row, i) => {
          const draft = built[i];
          const product = findOrCreateProduct({ newProduct: { name: row.name, brand: row.brand, category: row.category } });
          if (repo.findDuplicateItem(ME, product.id, Date.parse(draft.purchasedAt), 3 * DAY)) { skipped.push(row.name); return; }
          draft.productId = product.id;
          repo.insertItem(draft);
          added.push(draft);
        });
      });
      changed();
      const dueNow = added.filter((x) => checkpointState(x, [], now()).due).length;
      return send(res, 201, { added: added.length, skipped, dueNow });
    }

    const myItem = () => {
      const item = repo.getItemForUser(parts[1], ME);
      if (!item) throw new HttpError(404, 'Item not found');
      return item;
    };

    if (method === 'DELETE' && parts[0] === 'items' && parts[1] && !parts[2]) {
      const item = myItem();
      const media = repo.mediaOfItem(item.id);
      repo.deleteItem(item.id); // its check-ins, problem reports and post media go with it
      removeMediaFiles(media);
      removeReceipt(ME, item.receipt);
      changed();
      return send(res, 200, { ok: true });
    }

    if (method === 'POST' && parts[0] === 'items' && parts[2] === 'receipt') {
      const item = myItem();
      const body = await readBody(req);
      const file = saveReceipt(ME, body.receipt);
      repo.setItemReceipt(item.id, file);
      removeReceipt(ME, item.receipt);
      changed(); // answers without a receipt count half
      return send(res, 200, { ok: true });
    }

    if (method === 'POST' && parts[0] === 'items' && parts[2] === 'checkins') {
      const item = myItem();
      const body = await readBody(req);
      const state = checkpointState(item, repo.listCheckinsForItem(item.id), now());
      if (!state.due) bad('No check-in is due for this item');
      underLimit(ME, 'checkins', 1, LIMITS.checkinsPerDay, 'check-ins');
      if (body.checkpoint !== state.due.id) bad('That check-in is not open');
      const cat = getCategory(repo.getProduct(item.productId).category);

      const usage = oneOf(body.usage, ['daily', 'weekly', 'rarely', 'stopped', 'gone'], 'usage');
      const problem = oneOf(body.problem, ['none', 'minor', 'major', 'dead'], 'problem');
      const rebuy = oneOf(body.rebuy, ['yes', 'cheaper', 'no'], 'answer');
      const valueToday = Number(body.valueToday);
      if (!(valueToday >= 0) || valueToday > item.pricePaid * 3) bad('Invalid value');

      let problemPart = null, problemMonth = null;
      if (problem !== 'none') {
        problemPart = cleanText(body.problemPart, 60) || null;
        const m = Number(body.problemMonth);
        problemMonth = m >= 0 && m <= Math.ceil(state.age / 30) ? Math.round(m) : Math.max(1, Math.round(state.age / 30));
      }
      let categoryAnswer = null;
      if (cat.question && body.categoryAnswer != null && body.categoryAnswer !== '') {
        if (cat.question.type === 'number') {
          const num = Number(body.categoryAnswer);
          if (!(num >= 0 && num <= 31)) bad('Invalid number');
          categoryAnswer = Math.round(num);
        } else categoryAnswer = oneOf(body.categoryAnswer, cat.question.options, 'answer');
      }
      const checkin = {
        id: newId(),
        itemId: item.id,
        productId: item.productId,
        checkpoint: state.due.id,
        usage,
        goneReason: usage === 'gone' ? oneOf(body.goneReason || 'other', ['sold', 'gave away', 'broke', 'returned', 'other'], 'reason') : null,
        problem, problemPart, problemMonth,
        rebuy,
        valueToday: Math.round(valueToday),
        categoryAnswer,
        note: publicText(body.note, 280) || null,
        title: body.title && cleanText(body.note, 280) ? cleanPost(body.title, { min: 3, max: 100, what: 'Your title' }) : null,
        story: body.story && cleanText(body.note, 280) ? cleanPost(body.story, { min: 20, max: 4000, what: 'Your post' }) : null,
        replacedBy: usage === 'stopped' || usage === 'gone' ? publicText(body.replacedBy, 80) || null : null,
        viewsAtAnswer: repo.getViewCount(item.productId),
        createdAt: new Date().toISOString(),
      };
      repo.tx(() => {
        repo.insertCheckin(checkin);
        if (usage === 'gone') repo.setItemStatus(item.id, 'gone');
      });
      changed();
      return send(res, 201, { id: checkin.id });
    }

    // Turning a check-in note into a full post: a title, a longer write-up, photos, a video.
    // Only the owner, only for a week after answering, and only for check-ins that have a note.
    const myPost = () => {
      const c = repo.getCheckin(parts[1]);
      if (!c || c.user_id !== ME) throw new HttpError(404, 'Post not found');
      if (!c.note) bad('Write a short note in the check-in first; the post grows from it');
      if (now() - Date.parse(c.created_at) > MEDIA_EDIT_DAYS * DAY) bad(`Posts can be added to for ${MEDIA_EDIT_DAYS} days after answering`);
      return c;
    };
    if (method === 'POST' && parts[0] === 'checkins' && parts[2] === 'story') {
      const c = myPost();
      const body = await readBody(req, 16 * 1024);
      const story = body.story ? cleanPost(body.story, { min: 20, max: 4000, what: 'Your post' }) : null;
      const title = body.title ? cleanPost(body.title, { min: 3, max: 100, what: 'Your title' }) : null;
      repo.setStory(c.id, title, story);
      changed();
      return send(res, 200, { ok: true });
    }
    if (method === 'POST' && parts[0] === 'checkins' && parts[2] === 'media') {
      const c = myPost();
      const body = await readBody(req, 36 * 1024 * 1024);
      const kind = oneOf(body.kind, ['image', 'video'], 'kind');
      if (repo.countMedia(c.id, kind) >= MEDIA_LIMITS[kind].max) bad(kind === 'image' ? 'Up to 4 photos per post' : 'One video per post');
      const caption = publicText(body.caption, 140) || null; // checked before any file is saved
      const src = `upload:${saveMediaFile(ME, body.data, kind)}`;
      const poster = kind === 'video' && body.poster ? `upload:${saveMediaFile(ME, body.poster, 'image')}` : null;
      const n = (v) => (Number.isInteger(v) && v > 0 && v < 20000 ? v : null);
      const m = { id: newId(), checkinId: c.id, userId: ME, kind, src, poster, caption,
        width: n(body.width), height: n(body.height), position: repo.countMedia(c.id, 'image') + repo.countMedia(c.id, 'video'), createdAt: new Date().toISOString() };
      repo.insertMedia(m);
      changed();
      return send(res, 201, { id: m.id });
    }
    if (method === 'DELETE' && parts[0] === 'media' && parts[1]) {
      const m = repo.getMedia(parts[1]);
      if (!m || m.userId !== ME) throw new HttpError(404, 'Not found');
      repo.deleteMedia(m.id, ME);
      removeMediaFiles([m]);
      changed();
      return send(res, 200, { ok: true });
    }

    if (method === 'POST' && parts[0] === 'items' && parts[2] === 'breaks') {
      const item = myItem();
      const body = await readBody(req);
      const part = cleanText(body.part, 60);
      if (!part) bad('Pick what went wrong');
      if (repo.countBreaksForItem(item.id) >= LIMITS.breaksPerItem) bad('This item already has as many problem reports as it can take');
      const when = body.date ? Date.parse(body.date) : now();
      if (Number.isNaN(when) || when > now() + DAY || when < Date.parse(item.purchasedAt)) bad('Invalid date');
      const severity = oneOf(body.severity || 'major', ['minor', 'major', 'dead'], 'severity');
      repo.insertBreak({
        id: newId(), itemId: item.id, productId: item.productId, part, severity,
        month: Math.max(0, Math.round((when - Date.parse(item.purchasedAt)) / (30.44 * DAY))),
        note: cleanText(body.note, 200) || null,
        createdAt: new Date(when).toISOString(),
      });
      changed();
      return send(res, 201, { ok: true });
    }

    if (method === 'GET' && parts[0] === 'receipts' && parts[1]) {
      const item = repo.getItemByReceipt(ME, parts[1]);
      if (!item) throw new HttpError(404, 'Not found');
      const ext = path.extname(item.receipt).slice(1);
      res.writeHead(200, { 'Content-Type': ext === 'jpg' ? 'image/jpeg' : `image/${ext}` });
      return fs.createReadStream(receiptPath(ME, item.receipt)).pipe(res);
    }

    if (method === 'GET' && parts[0] === 'settings') return send(res, 200, repo.getSettings(ME));
    if (method === 'POST' && parts[0] === 'settings') {
      const body = await readBody(req);
      const settings = repo.getSettings(ME);
      if ('maxPerWeek' in body) {
        const cap = Number(body.maxPerWeek);
        if (![1, 2, 3, 5].includes(cap)) bad('Choose 1, 2, 3 or 5');
        settings.maxPerWeek = cap;
      }
      if (body.notify) {
        const nb = body.notify;
        if ('checkins' in nb) settings.notify.checkins = !!nb.checkins;
        if ('reminders' in nb) settings.notify.reminders = !!nb.reminders;
        if ('hour' in nb) {
          const h = Number(nb.hour);
          if (!Number.isInteger(h) || h < 7 || h > 20) bad('Pick an hour between 7am and 8pm');
          settings.notify.hour = h;
        }
        if ('until' in nb) {
          const h = Number(nb.until);
          if (!Number.isInteger(h) || h < 18 || h > 22) bad('Pick a time between 6pm and 10pm');
          settings.notify.until = h;
        }
        if (settings.notify.until <= settings.notify.hour) bad('The latest time has to be after the earliest time');
      }
      if (body.defaults) {
        const d = body.defaults;
        if ('returnWindowDays' in d) {
          const v = Number(d.returnWindowDays);
          if (![0, 7, 10, 15, 30].includes(v)) bad('Choose 0, 7, 10, 15 or 30 days');
          settings.defaults.returnWindowDays = v;
        }
        if ('warrantyMonths' in d) {
          const v = Number(d.warrantyMonths);
          if (![0, 6, 12, 24, 36].includes(v)) bad('Choose 0, 6, 12, 24 or 36 months');
          settings.defaults.warrantyMonths = v;
        }
      }
      if (body.privacy) {
        if ('shareNotes' in body.privacy) settings.privacy.shareNotes = !!body.privacy.shareNotes;
        if ('takeQuestions' in body.privacy) settings.privacy.takeQuestions = !!body.privacy.takeQuestions;
      }
      repo.updateSettings(ME, settings);
      if (body.privacy) changed(); // notes may appear or disappear on public pages
      return send(res, 200, settings);
    }

    // ---------- push notifications ----------
    if (method === 'GET' && parts[0] === 'push' && parts[1] === 'key') {
      return send(res, 200, { publicKey: vapid.publicKey, subscribed: repo.listSubs(ME).length });
    }

    if (method === 'POST' && parts[0] === 'push' && parts[1] === 'subscribe') {
      const body = await readBody(req, 16 * 1024);
      const s = body.subscription;
      if (!webpush.validSubscription(s)) bad('Invalid subscription');
      if (!webpush.isAllowedEndpoint(s.endpoint)) bad('This browser uses a push service we do not recognise');
      const tz = Number(body.tzOffset);
      repo.upsertSub(ME, {
        endpoint: s.endpoint,
        keys: { p256dh: s.keys.p256dh, auth: s.keys.auth },
        tzOffset: Number.isFinite(tz) && Math.abs(tz) <= 14 * 60 ? tz : 0,
        createdAt: new Date().toISOString(),
      });
      return send(res, 200, { ok: true });
    }

    if (method === 'POST' && parts[0] === 'push' && parts[1] === 'unsubscribe') {
      const body = await readBody(req, 16 * 1024);
      repo.deleteSub(ME, String(body.endpoint || ''));
      return send(res, 200, { ok: true });
    }

    // Sends a test notification right away (ignores the hour and daily limit; not counted).
    if (method === 'POST' && parts[0] === 'push' && parts[1] === 'test') {
      const subs = repo.listSubs(ME);
      if (!subs.length) bad('Notifications are not turned on');
      const results = await Promise.all(subs.map((s) => sendPush(s, {
        title: 'Notifications are on',
        body: "This is what a check-in nudge looks like. You'll get at most one a day, never after 9pm.",
        url: '/#/settings',
        tag: 'test',
      })));
      repo.tx(() => {
        subs.forEach((s, i) => { if (results[i].gone) repo.deleteSub(ME, s.endpoint); });
        repo.insertPushLog(ME, { key: `test:${Date.now()}`, at: new Date().toISOString(), test: true });
      });
      const delivered = results.filter((r) => r.ok).length;
      if (!delivered) bad(`The push service didn't accept it: ${[...new Set(results.map((r) => r.error || `HTTP ${r.status}`))].join('; ')}`);
      return send(res, 200, { delivered });
    }

    // What the scheduler would do right now, without sending (useful for checking the rules).
    if (method === 'GET' && parts[0] === 'push' && parts[1] === 'preview') {
      const p = notify.plan(notifyState(repo, ME, money), now(), ME);
      return send(res, 200, p.message ? { wouldSend: p.message } : { wouldSend: null, reason: p.reason });
    }

    // Everything stored about you, as one file: account, settings, things, answers, problem
    // reports, receipt photos (embedded), devices signed in, notification set-up and history.
    if (method === 'GET' && parts[0] === 'export') {
      const items = repo.listItemsForUser(ME);
      const products = new Map(repo.getProductsByIds(items.map((i) => i.productId)).map((p) => [p.id, p]));
      const receipt = (file) => {
        try {
          const ext = path.extname(file).slice(1);
          return `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${fs.readFileSync(receiptPath(ME, file)).toString('base64')}`;
        } catch { return null; }
      };
      res.setHeader('Content-Disposition', `attachment; filename="verity-${new Date().toISOString().slice(0, 10)}.json"`);
      return send(res, 200, {
        about: 'Everything Verity stores about your account.',
        exportedAt: new Date().toISOString(),
        account: { email: session.user.email, createdAt: session.user.createdAt },
        settings: repo.getSettings(ME),
        items: items.map((i) => {
          const p = products.get(i.productId);
          return { ...i, userId: undefined, product: p && { name: p.name, brand: p.brand, category: p.category }, receiptImage: i.receipt ? receipt(i.receipt) : null };
        }),
        checkins: repo.listCheckinsForUser(ME),
        problemReports: repo.listBreaksForUser(ME),
        helpfulVotes: repo.myVotesCast(ME),
        replies: repo.myRepliesWritten(ME),
        publicProfile: social.myProfile(ME),
        postMedia: repo.mediaOfUser(ME).map((m) => {
          const f = uploadFile(m.src);
          const p = f && mediaPath(ME, f);
          return { kind: m.kind, caption: m.caption, checkinId: m.checkinId, createdAt: m.createdAt,
            data: p && fs.existsSync(p) ? `data:${MEDIA_TYPES[path.extname(f).slice(1)]};base64,${fs.readFileSync(p).toString('base64')}` : null };
        }),
        follows: repo.myFollows(ME),
        commentLikes: repo.myReplyLikesCast(ME),
        questions: repo.myQuestions(ME).map((q) => ({ id: q.id, product: q.product_name, text: q.body, createdAt: q.created_at })),
        answers: repo.myAnswersWritten(ME),
        signedInDevices: repo.listSessions(ME),
        notifications: {
          devices: repo.listSubs(ME).map((x) => ({ service: new URL(x.endpoint).host, timeZoneOffsetMinutes: x.tzOffset, since: x.createdAt })),
          sent: repo.listPushLog(ME),
        },
      });
    }

    // Deletes the account and everything in it, straight away. The person types their email to confirm.
    if (method === 'POST' && parts[0] === 'account' && parts[1] === 'delete') {
      const body = await readBody(req, 4096);
      if (String(body.confirm || '').trim().toLowerCase() !== session.user.email) bad('Type your email address exactly to confirm');
      const removed = repo.deleteUser(ME);
      fs.rmSync(path.join(RECEIPT_DIR, path.basename(ME)), { recursive: true, force: true });
      fs.rmSync(path.join(MEDIA_DIR, path.basename(ME)), { recursive: true, force: true });
      changed();
      res.appendHeader('Set-Cookie', auth.logout(req));
      log(`Account deleted (${removed.items} items, ${removed.checkins} check-ins)`);
      return send(res, 200, { deleted: true, removed });
    }

    throw new HttpError(404, 'Not found');
  }

  // ---------- static files ----------
  const TYPES = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png',
    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.webm': 'video/webm', '.mp4': 'video/mp4',
  };
  function serveStatic(req, res, url) {
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/') rel = '/index.html';
    const file = path.normalize(path.join(PUBLIC_DIR, rel));
    if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
    fs.stat(file, (err, st) => {
      const target = !err && st.isFile() ? file : path.join(PUBLIC_DIR, 'index.html');
      const type = TYPES[path.extname(target)] || 'application/octet-stream';
      if (/^(image|video)\//.test(type) && target.includes(`${path.sep}samples${path.sep}`)) return streamFile(req, res, target, type, { 'Cache-Control': 'public, max-age=86400' });
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
      fs.createReadStream(target).pipe(res);
    });
  }

  // Safe defaults for every response. The page loads only its own scripts (no inline ones),
  // can't be framed by other sites, and doesn't leak its address to links it opens.
  const SECURITY_HEADERS = {
    'Content-Security-Policy': [
      "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "media-src 'self' blob:",
      "connect-src 'self'", "worker-src 'self'", "manifest-src 'self'", "base-uri 'none'", "form-action 'self'",
      "frame-ancestors 'none'", "object-src 'none'",
    ].join('; '),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
    ...(baseUrl.startsWith('https://') ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}),
  };

  const server = http.createServer(async (req, res) => {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    // For the host's health checks: is the app up and can it read its database?
    if (url.pathname === '/healthz') {
      try { repo.isEmpty(); send(res, 200, { ok: true }); } catch { send(res, 503, { ok: false }); }
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      try { await api(req, res, url); }
      catch (e) {
        let status = e.status || 500;
        let message = e.message;
        // Two answers for the same checkpoint at once: the database's UNIQUE rule catches the second.
        if (!e.status && /UNIQUE constraint failed: checkins/.test(e.message)) { status = 409; message = 'That check-in was already answered'; }
        if (status === 500) console.error(e);
        send(res, status, { error: status === 500 ? 'Something went wrong' : message, ...(e.expired ? { expired: true } : {}) });
      }
      return;
    }
    serveStatic(req, res, url);
  });

  // ---------- push scheduler ----------
  let pushRunning = false;
  async function pushTick() {
    if (pushRunning) return;
    auth.sweep();
    repo.purgeViewsBefore(new Date(now() - 2 * DAY).toISOString().slice(0, 10));
    pushRunning = true;
    try {
      // Each owner on their own: a problem with one never stops notifications for the rest.
      for (const userId of repo.usersWithSubs()) {
        try {
          const r = await notify.run(notifyState(repo, userId, money), now(), userId, sendPush);
          repo.tx(() => {
            for (const ep of r.removedEndpoints) repo.deleteSub(userId, ep);
            if (r.logged) repo.insertPushLog(userId, r.logged);
          });
          if (r.sent) log(`Push sent: ${r.key}`);
          if (r.removed) log(`Push: removed ${r.removed} subscription${r.removed === 1 ? '' : 's'} the push service says no longer exist`);
          for (const f of r.failures) log(`Push not delivered${f.host ? ` via ${f.host}` : ''}${f.status ? ` (${f.status})` : ''}: ${f.error}`);
        } catch (e) {
          log(`Push failed for one account: ${e.message}`);
        }
      }
    } catch (e) {
      log(`Push failed: ${e.message}`);
    } finally {
      pushRunning = false;
    }
  }

  // ---------- daily backup ----------
  let backingUp = null;
  function backupTick(opts) {
    if (backingUp) return backingUp;
    backingUp = backupIfDue(repo.sql, backupDir, { keep: backupKeep, ...opts })
      .then((file) => { if (file) log(`Backup written: ${file}`); return file; })
      .catch((e) => { console.error('Backup failed:', e.message); return null; })
      .finally(() => { backingUp = null; });
    return backingUp;
  }

  const timers = [];
  function startScheduler(everyMin = cfg.pushEveryMin) {
    timers.push(
      setInterval(pushTick, everyMin * 60 * 1000), setTimeout(pushTick, 5000),
      setInterval(backupTick, 60 * 60 * 1000), setTimeout(backupTick, 10000),
    );
    timers.forEach((t) => t.unref());
  }

  let closing = null;
  function close() {
    if (closing) return closing;
    timers.forEach((t) => clearInterval(t));
    closing = new Promise((resolve) => {
      server.close(async () => {
        if (backingUp) await backingUp;
        repo.close();
        resolve();
      });
      server.closeAllConnections();
    });
    return closing;
  }

  return { server, repo, pushTick, backupTick, startScheduler, close, clearCache: changed, demo, showCodes: showCodes && demo };
}

module.exports = { createApp };

if (require.main === module) {
  const cfg = loadConfig();
  const problems = checkConfig(cfg);
  if (problems.length) {
    console.error(`Not starting: the settings need fixing first.\n${problems.map((p) => `  - ${p}`).join('\n')}\nSee .env.example and docs/deploy.md.`);
    process.exit(1);
  }
  const app = createApp();
  app.startScheduler();
  app.server.listen(cfg.port, () => {
    console.log(`Verity running at ${cfg.baseUrl || `http://localhost:${cfg.port}`}`);
    console.log(`  sample data: ${app.demo ? 'on' : 'off'} · sign-in codes: ${cfg.email.provider || 'printed here'}${app.showCodes ? ' and shown on screen (demo)' : ''} · data: ${cfg.dataDir}`);
  });
  // Hosts stop the app with SIGTERM when deploying: finish requests, then close the database cleanly.
  for (const sig of ['SIGTERM', 'SIGINT']) {
    process.once(sig, () => {
      console.log(`${sig}: shutting down`);
      setTimeout(() => process.exit(1), 10000).unref();
      app.close().then(() => process.exit(0));
    });
  }
}
