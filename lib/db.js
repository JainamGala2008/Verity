// All database access lives here. SQLite through Node's built-in node:sqlite (no dependencies).
// Everything else works with plain JS objects in the same shape the app has always used,
// so the card maths (aggregate.js) and notification rules (notify.js) don't know about SQL.
const { DatabaseSync } = require('node:sqlite');

// Something reported by this many different people stops being shown.
const REPORTS_TO_HIDE = 3;

// ---------- schema (numbered migrations; never edit one that has shipped, add a new one) ----------
const MIGRATIONS = [
  `
  CREATE TABLE users (
    id               TEXT PRIMARY KEY,
    email            TEXT UNIQUE,
    demo             INTEGER NOT NULL DEFAULT 0,
    max_per_week     INTEGER NOT NULL DEFAULT 1,
    notify_checkins  INTEGER NOT NULL DEFAULT 1,
    notify_reminders INTEGER NOT NULL DEFAULT 1,
    notify_hour      INTEGER NOT NULL DEFAULT 19,
    created_at       TEXT NOT NULL
  );

  CREATE TABLE products (
    id             TEXT PRIMARY KEY,
    name           TEXT NOT NULL,
    name_key       TEXT NOT NULL,            -- lower-cased name, for matching
    brand          TEXT NOT NULL DEFAULT '',
    brand_key      TEXT NOT NULL DEFAULT '',
    category       TEXT NOT NULL,
    predecessor_id TEXT REFERENCES products(id),
    demo           INTEGER NOT NULL DEFAULT 0,
    created_at     TEXT NOT NULL
  );
  CREATE INDEX products_name_key ON products(name_key);
  CREATE INDEX products_brand_key ON products(brand_key);
  CREATE INDEX products_category ON products(category);

  CREATE TABLE items (
    id                 TEXT PRIMARY KEY,
    user_id            TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id         TEXT NOT NULL REFERENCES products(id),
    price_paid         INTEGER NOT NULL,
    purchased_at       TEXT NOT NULL,
    added_at           TEXT NOT NULL,
    return_window_days INTEGER NOT NULL DEFAULT 0,
    warranty_months    INTEGER NOT NULL DEFAULT 0,
    receipt_note       TEXT,
    receipt_file       TEXT,
    merchant           TEXT,
    source             TEXT,
    verified           INTEGER NOT NULL DEFAULT 0,
    verified_by        TEXT,
    time_capsule       TEXT,
    prediction         TEXT,
    status             TEXT NOT NULL DEFAULT 'owned',
    demo               INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX items_user ON items(user_id);
  CREATE INDEX items_product ON items(product_id);

  -- One answer per item per checkpoint, enforced by the database: snapshots can't be redone.
  CREATE TABLE checkins (
    id              TEXT PRIMARY KEY,
    item_id         TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    product_id      TEXT NOT NULL REFERENCES products(id),
    checkpoint      TEXT NOT NULL CHECK (checkpoint IN ('3m', '1y', '2y')),
    usage           TEXT NOT NULL,
    gone_reason     TEXT,
    problem         TEXT NOT NULL,
    problem_part    TEXT,
    problem_month   INTEGER,
    rebuy           TEXT NOT NULL,
    value_today     INTEGER,
    category_answer,                          -- no type: keeps numbers as numbers, text as text
    note            TEXT,
    replaced_by     TEXT,
    views_at_answer INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL,
    UNIQUE (item_id, checkpoint)
  );
  CREATE INDEX checkins_product ON checkins(product_id, checkpoint);

  CREATE TABLE breaks (
    id         TEXT PRIMARY KEY,
    item_id    TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL REFERENCES products(id),
    part       TEXT NOT NULL,
    severity   TEXT NOT NULL,
    month      INTEGER NOT NULL,
    note       TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX breaks_product ON breaks(product_id);
  CREATE INDEX breaks_item ON breaks(item_id);

  CREATE TABLE product_view_counts (
    product_id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
    views      INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE push_subscriptions (
    endpoint   TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    p256dh     TEXT NOT NULL,
    auth       TEXT NOT NULL,
    tz_offset  INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE INDEX push_subscriptions_user ON push_subscriptions(user_id);

  CREATE TABLE push_log (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    msg_key TEXT NOT NULL,
    at      TEXT NOT NULL,
    test    INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX push_log_user ON push_log(user_id, at);
  `,
  // 2: sign-in. Codes and session tokens are stored only as keyed hashes.
  `
  CREATE TABLE login_codes (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    email      TEXT NOT NULL,
    code_hash  TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    attempts   INTEGER NOT NULL DEFAULT 0,
    ip         TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX login_codes_email ON login_codes(email);

  CREATE TABLE sessions (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash   TEXT NOT NULL UNIQUE,
    created_at   TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    expires_at   TEXT NOT NULL,
    user_agent   TEXT
  );
  CREATE INDEX sessions_user ON sessions(user_id);
  `,
  // 3: one view per person per product per day.
  `
  CREATE TABLE product_views (
    product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    day        TEXT NOT NULL,
    viewer_key TEXT NOT NULL,
    PRIMARY KEY (product_id, day, viewer_key)
  ) WITHOUT ROWID;
  CREATE INDEX product_views_day ON product_views(day);
  CREATE INDEX items_user_product ON items(user_id, product_id);
  `,
  // 4: talking to each other. Helpful votes on owners' notes and answers, replies under notes,
  // questions to long-term owners and their answers, and reports (3 reports hide something).
  `
  CREATE TABLE votes (
    target_type TEXT NOT NULL CHECK (target_type IN ('note', 'answer')),
    target_id   TEXT NOT NULL,
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  TEXT NOT NULL,
    PRIMARY KEY (target_type, target_id, user_id)
  ) WITHOUT ROWID;

  CREATE TABLE replies (
    id         TEXT PRIMARY KEY,
    checkin_id TEXT NOT NULL REFERENCES checkins(id) ON DELETE CASCADE,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body       TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX replies_checkin ON replies(checkin_id, created_at);
  CREATE INDEX replies_user ON replies(user_id, created_at);

  CREATE TABLE questions (
    id         TEXT PRIMARY KEY,
    product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body       TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX questions_product ON questions(product_id, created_at);
  CREATE INDEX questions_user ON questions(user_id, created_at);

  CREATE TABLE answers (
    id          TEXT PRIMARY KEY,
    question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body        TEXT NOT NULL,
    owned_days  INTEGER NOT NULL,
    created_at  TEXT NOT NULL,
    UNIQUE (question_id, user_id)
  );
  CREATE INDEX answers_user ON answers(user_id, created_at);

  CREATE TABLE reports (
    target_type TEXT NOT NULL CHECK (target_type IN ('note', 'reply', 'question', 'answer')),
    target_id   TEXT NOT NULL,
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason      TEXT,
    created_at  TEXT NOT NULL,
    PRIMARY KEY (target_type, target_id, user_id)
  ) WITHOUT ROWID;
  `,
  // 5: more settings (latest notification hour, defaults for new purchases, privacy choices), as JSON.
  `
  ALTER TABLE users ADD COLUMN prefs TEXT NOT NULL DEFAULT '{}';
  `,
  // 6: a real comment section (one level of replies under a comment, agree/disagree, likes),
  // optional public reviewer profiles with followers, and notes about what sample products are based on.
  `
  ALTER TABLE replies ADD COLUMN parent_id TEXT REFERENCES replies(id) ON DELETE CASCADE;
  ALTER TABLE replies ADD COLUMN stance TEXT;
  CREATE INDEX replies_parent ON replies(parent_id);
  CREATE TABLE reply_likes (
    reply_id   TEXT NOT NULL REFERENCES replies(id) ON DELETE CASCADE,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (reply_id, user_id)
  ) WITHOUT ROWID;
  CREATE INDEX reply_likes_user ON reply_likes(user_id);

  ALTER TABLE users ADD COLUMN handle TEXT;
  ALTER TABLE users ADD COLUMN handle_key TEXT;
  ALTER TABLE users ADD COLUMN display_name TEXT;
  ALTER TABLE users ADD COLUMN bio TEXT;
  ALTER TABLE users ADD COLUMN profile_public INTEGER NOT NULL DEFAULT 0;
  CREATE UNIQUE INDEX users_handle_key ON users(handle_key);
  CREATE TABLE follows (
    follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    followee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  TEXT NOT NULL,
    PRIMARY KEY (follower_id, followee_id),
    CHECK (follower_id != followee_id)
  ) WITHOUT ROWID;
  CREATE INDEX follows_followee ON follows(followee_id);

  ALTER TABLE products ADD COLUMN info TEXT;
  CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT);
  `,
  // 7: longer posts. A check-in note can carry a title, a longer write-up, and photos or a video.
  // Media is either a shipped sample file (src '/samples/...') or an owner's upload (src 'upload:<file>').
  `
  ALTER TABLE checkins ADD COLUMN title TEXT;
  ALTER TABLE checkins ADD COLUMN story TEXT;
  CREATE TABLE post_media (
    id         TEXT PRIMARY KEY,
    checkin_id TEXT NOT NULL REFERENCES checkins(id) ON DELETE CASCADE,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind       TEXT NOT NULL CHECK (kind IN ('image', 'video')),
    src        TEXT NOT NULL,
    poster     TEXT,
    caption    TEXT,
    width      INTEGER,
    height     INTEGER,
    position   INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE INDEX post_media_checkin ON post_media(checkin_id, position);
  CREATE INDEX post_media_user ON post_media(user_id);
  `,
  // 8: email imports no longer count as verified. The server never sees the email, so it was only
  // the browser's word. Things imported that way stay; they count like any unverified purchase.
  // (Adding a receipt photo still verifies them.)
  `
  UPDATE items SET verified = 0, verified_by = NULL WHERE verified_by = 'email' AND receipt_file IS NULL;
  `,
];

// Settings beyond the original columns. Anything missing from a user's stored JSON takes these.
const DEFAULT_PREFS = {
  notifyUntil: 21,
  defaults: { returnWindowDays: 7, warrantyMonths: 12 },
  privacy: { shareNotes: true, takeQuestions: true },
};
function parsePrefs(json) {
  let p = {};
  try { p = JSON.parse(json || '{}') || {}; } catch { /* stored value unreadable: use defaults */ }
  return {
    notifyUntil: Number.isInteger(p.notifyUntil) ? p.notifyUntil : DEFAULT_PREFS.notifyUntil,
    defaults: { ...DEFAULT_PREFS.defaults, ...(p.defaults || {}) },
    privacy: { ...DEFAULT_PREFS.privacy, ...(p.privacy || {}) },
  };
}

const toMedia = (r) => ({ id: r.id, checkinId: r.checkin_id, userId: r.user_id, kind: r.kind, src: r.src, poster: r.poster,
  caption: r.caption, width: r.width, height: r.height, position: r.position, createdAt: r.created_at });

function migrate(sql) {
  sql.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)');
  const done = new Set(sql.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version));
  MIGRATIONS.forEach((ddl, i) => {
    const version = i + 1;
    if (done.has(version)) return;
    sql.exec('BEGIN IMMEDIATE');
    try {
      sql.exec(ddl);
      sql.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(version, new Date().toISOString());
      sql.exec('COMMIT');
    } catch (e) {
      sql.exec('ROLLBACK');
      throw e;
    }
  });
}

// ---------- row <-> object ----------
const b = (v) => (v ? 1 : 0);
const n = (v) => (v === undefined ? null : v);
const lower = (s) => String(s || '').toLowerCase();

const toProduct = (r) => r && {
  id: r.id, name: r.name, brand: r.brand, category: r.category,
  predecessorId: r.predecessor_id, demo: !!r.demo, createdAt: r.created_at,
  ...(r.info ? { info: JSON.parse(r.info) } : {}),
};
const toItem = (r) => r && {
  id: r.id, userId: r.user_id, productId: r.product_id, pricePaid: r.price_paid,
  purchasedAt: r.purchased_at, addedAt: r.added_at,
  returnWindowDays: r.return_window_days, warrantyMonths: r.warranty_months,
  receiptNote: r.receipt_note, receipt: r.receipt_file, merchant: r.merchant, source: r.source,
  verified: !!r.verified, verifiedBy: r.verified_by, timeCapsule: r.time_capsule,
  prediction: r.prediction, status: r.status, demo: !!r.demo,
};
const toCheckin = (r) => r && {
  id: r.id, itemId: r.item_id, productId: r.product_id, checkpoint: r.checkpoint,
  usage: r.usage, goneReason: r.gone_reason, problem: r.problem, problemPart: r.problem_part,
  problemMonth: r.problem_month, rebuy: r.rebuy, valueToday: r.value_today,
  categoryAnswer: r.category_answer, note: r.note, replacedBy: r.replaced_by,
  viewsAtAnswer: r.views_at_answer, createdAt: r.created_at,
};
const toBreak = (r) => r && {
  id: r.id, itemId: r.item_id, productId: r.product_id, part: r.part, severity: r.severity,
  month: r.month, note: r.note, createdAt: r.created_at,
};
const toSub = (r) => r && {
  endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth }, tzOffset: r.tz_offset, createdAt: r.created_at,
};
const toSettings = (r) => {
  if (!r) return r;
  const p = parsePrefs(r.prefs);
  return {
    maxPerWeek: r.max_per_week,
    notify: { checkins: !!r.notify_checkins, reminders: !!r.notify_reminders, hour: r.notify_hour, until: p.notifyUntil },
    defaults: p.defaults,
    privacy: p.privacy,
  };
};

// ---------- the repository ----------
function openDb(file) {
  const sql = new DatabaseSync(file);
  sql.exec('PRAGMA foreign_keys = ON');
  sql.exec('PRAGMA busy_timeout = 5000');
  if (file !== ':memory:') {
    sql.exec('PRAGMA journal_mode = WAL');
    sql.exec('PRAGMA synchronous = NORMAL');
  }
  migrate(sql);

  const cache = new Map();
  const st = (q) => {
    let s = cache.get(q);
    if (!s) { s = sql.prepare(q); cache.set(q, s); }
    return s;
  };
  const all = (q, ...p) => st(q).all(...p);
  const get = (q, ...p) => st(q).get(...p);
  const run = (q, ...p) => st(q).run(...p);
  const ids = (list) => JSON.stringify([...new Set(list)]);
  const IN = 'IN (SELECT value FROM json_each(?))';

  let depth = 0;
  // Runs fn in one transaction (nested calls join the outer one). Throwing rolls everything back.
  function tx(fn) {
    if (depth) return fn();
    depth++;
    sql.exec('BEGIN IMMEDIATE');
    try {
      const r = fn();
      sql.exec('COMMIT');
      return r;
    } catch (e) {
      sql.exec('ROLLBACK');
      throw e;
    } finally {
      depth--;
    }
  }

  // Which items count in public numbers:
  //  - one voice per owner: if someone has the same product more than once, only their
  //    longest-owned one counts (it carries the long-term history, failures included);
  //  - accounts younger than a few days don't count yet (slows down fake owners).
  //    Sample owners are exempt from the age rule.
  // Same rule without the product list: params are (publicSince, includeDemo).
  // People can keep their one-sentence notes off public pages (Settings → Privacy). Their numbers still count.
const SHARES_NOTES = "COALESCE(json_extract(u.prefs, '$.privacy.shareNotes'), 1) = 1";
const COUNTED_ANY = `
    (u.demo = 1 OR u.created_at <= ?)
    AND (? OR (u.demo = 0 AND i.demo = 0))
    AND NOT EXISTS (
      SELECT 1 FROM items j WHERE j.user_id = i.user_id AND j.product_id = i.product_id
        AND (j.purchased_at < i.purchased_at OR (j.purchased_at = i.purchased_at AND j.rowid < i.rowid))
    )`;
  const HIDDEN = (type) => `(SELECT target_id FROM reports WHERE target_type = '${type}' GROUP BY target_id HAVING count(*) >= ${REPORTS_TO_HIDE})`;

  const COUNTED = `
    i.product_id ${IN}
    AND (u.demo = 1 OR u.created_at <= ?)
    AND (? OR (u.demo = 0 AND i.demo = 0))
    AND NOT EXISTS (
      SELECT 1 FROM items j WHERE j.user_id = i.user_id AND j.product_id = i.product_id
        AND (j.purchased_at < i.purchased_at OR (j.purchased_at = i.purchased_at AND j.rowid < i.rowid))
    )`;

  // Rows for card maths, in insertion order (rowid), which keeps tie-breaking identical
  // to the old in-memory arrays. publicSince: accounts created after this don't count yet.
  // includeDemo: whether sample products and owners take part (off on the live site).
  function scopeFor(productIds, { publicSince = '9999', includeDemo = true } = {}) {
    const pid = ids(productIds);
    const d = b(includeDemo);
    return {
      products: all(`SELECT * FROM products WHERE id ${IN} AND (? OR demo = 0) ORDER BY rowid`, pid, d).map(toProduct),
      items: all(`SELECT i.* FROM items i JOIN users u ON u.id = i.user_id WHERE ${COUNTED} ORDER BY i.rowid`, pid, publicSince, d).map(toItem),
      checkins: all(`SELECT c.* FROM checkins c JOIN items i ON i.id = c.item_id JOIN users u ON u.id = i.user_id
                      WHERE ${COUNTED} ORDER BY c.rowid`, pid, publicSince, d).map(toCheckin),
      breaks: all(`SELECT b.* FROM breaks b JOIN items i ON i.id = b.item_id JOIN users u ON u.id = i.user_id
                    WHERE ${COUNTED} ORDER BY b.rowid`, pid, publicSince, d).map(toBreak),
    };
  }

  const repo = {
    sql,
    tx,
    close: () => sql.close(),
    isEmpty: () => !get('SELECT 1 AS x FROM products LIMIT 1'),
    hasDemo: () => !!get('SELECT 1 AS x FROM products WHERE demo = 1 LIMIT 1'),
    hasPricedItems: () => !!get('SELECT 1 AS x FROM items WHERE price_paid > 0 LIMIT 1'),
    counts: () => ({
      products: get('SELECT count(*) AS c FROM products').c,
      items: get('SELECT count(*) AS c FROM items').c,
      checkins: get('SELECT count(*) AS c FROM checkins').c,
    }),

    // ----- users & settings -----
    ensureUser(id, { demo = false, email = null } = {}) {
      run('INSERT OR IGNORE INTO users (id, email, demo, created_at) VALUES (?, ?, ?, ?)', id, email, b(demo), new Date().toISOString());
    },
    getUser: (id) => {
      const r = get('SELECT id, email, created_at FROM users WHERE id = ?', id);
      return r ? { id: r.id, email: r.email, createdAt: r.created_at } : null;
    },
    getUserByEmail: (email) => {
      const r = get('SELECT id, email, created_at FROM users WHERE email = ?', email);
      return r ? { id: r.id, email: r.email, createdAt: r.created_at } : null;
    },
    // The person who used the app before accounts existed: no email yet, not sample data.
    unclaimedLocalUser: (id) => get('SELECT id FROM users WHERE id = ? AND email IS NULL AND demo = 0', id) || null,
    setUserEmail: (id, email) => run('UPDATE users SET email = ? WHERE id = ?', email, id),

    // ----- sign-in codes -----
    replaceLoginCode(email, codeHash, expiresAt, ip) {
      run('DELETE FROM login_codes WHERE email = ?', email); // a new code cancels older ones
      run('INSERT INTO login_codes (email, code_hash, expires_at, ip, created_at) VALUES (?, ?, ?, ?, ?)',
        email, codeHash, expiresAt, ip || null, new Date().toISOString());
    },
    getLoginCode(email) {
      const r = get('SELECT * FROM login_codes WHERE email = ? ORDER BY id DESC LIMIT 1', email);
      return r ? { id: r.id, email: r.email, codeHash: r.code_hash, expiresAt: r.expires_at, attempts: r.attempts } : null;
    },
    bumpLoginAttempts: (id) => run('UPDATE login_codes SET attempts = attempts + 1 WHERE id = ?', id),
    deleteLoginCodes: (email) => run('DELETE FROM login_codes WHERE email = ?', email),

    // ----- sessions -----
    insertSession(s) {
      run('INSERT INTO sessions (user_id, token_hash, created_at, last_seen_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?, ?)',
        s.userId, s.tokenHash, s.createdAt, s.createdAt, s.expiresAt, n(s.userAgent));
    },
    getSession(tokenHash) {
      const r = get('SELECT * FROM sessions WHERE token_hash = ?', tokenHash);
      return r ? { id: r.id, userId: r.user_id, lastSeenAt: r.last_seen_at, expiresAt: r.expires_at } : null;
    },
    touchSession: (id, lastSeenAt, expiresAt) => run('UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?', lastSeenAt, expiresAt, id),
    deleteSession: (tokenHash) => run('DELETE FROM sessions WHERE token_hash = ?', tokenHash),
    listSessions: (userId) => all('SELECT id, created_at, last_seen_at, expires_at, user_agent FROM sessions WHERE user_id = ? ORDER BY id', userId)
      .map((r) => ({ id: r.id, createdAt: r.created_at, lastSeenAt: r.last_seen_at, expiresAt: r.expires_at, device: r.user_agent })),
    deleteSessionById: (userId, id) => run('DELETE FROM sessions WHERE user_id = ? AND id = ?', userId, id).changes > 0,
    deleteOtherSessions: (userId, keepId) => run('DELETE FROM sessions WHERE user_id = ? AND id != ?', userId, keepId).changes,

    // Removes an account and everything that belongs to it. Items, answers, problem reports,
    // sessions, notification subscriptions and the notification log go by cascade. Products only
    // this person had added (and nobody else owns) go too. Returns what was removed.
    deleteUser(userId) {
      return tx(() => {
        const user = get('SELECT id, email FROM users WHERE id = ?', userId);
        if (!user) return null;
        const counts = {
          items: get('SELECT count(*) AS c FROM items WHERE user_id = ?', userId).c,
          checkins: get('SELECT count(*) AS c FROM checkins c JOIN items i ON i.id = c.item_id WHERE i.user_id = ?', userId).c,
          breaks: get('SELECT count(*) AS c FROM breaks b JOIN items i ON i.id = b.item_id WHERE i.user_id = ?', userId).c,
        };
        const productIds = all('SELECT DISTINCT product_id FROM items WHERE user_id = ?', userId).map((r) => r.product_id);
        // Votes and reports point at things by id, so clear the ones about this person's writing first.
        const mine = `
          (target_type = 'note' AND target_id IN (SELECT c.id FROM checkins c JOIN items i ON i.id = c.item_id WHERE i.user_id = ?1))
          OR (target_type = 'answer' AND target_id IN (SELECT id FROM answers WHERE user_id = ?1))`;
        run(`DELETE FROM votes WHERE ${mine}`, userId);
        run(`DELETE FROM reports WHERE ${mine}
          OR (target_type = 'reply' AND target_id IN (SELECT id FROM replies WHERE user_id = ?1))
          OR (target_type = 'question' AND target_id IN (SELECT id FROM questions WHERE user_id = ?1))`, userId);
        run('DELETE FROM users WHERE id = ?', userId);
        run('DELETE FROM product_views WHERE viewer_key = ?', `u:${userId}`);
        if (user.email) run('DELETE FROM login_codes WHERE email = ?', user.email);
        counts.products = run(`DELETE FROM products WHERE id ${IN} AND demo = 0
          AND NOT EXISTS (SELECT 1 FROM items WHERE product_id = products.id)
          AND NOT EXISTS (SELECT 1 FROM products p2 WHERE p2.predecessor_id = products.id)
          AND NOT EXISTS (SELECT 1 FROM questions WHERE product_id = products.id)`, ids(productIds)).changes;
        return counts;
      });
    },

    // ----- talking to each other -----
    // Owners' notes that count publicly (same rules as the numbers), newest rows last.
    noteRows({ publicSince = '9999', includeDemo = true, productId = null, category = null, authorIds = null } = {}) {
      if (authorIds && !authorIds.length) return [];
      return all(`SELECT c.id, c.item_id, c.product_id, c.checkpoint, c.note, c.title, c.story, c.rebuy, c.problem, c.problem_part,
                         c.created_at, i.verified, i.user_id, p.name AS product_name, p.category, p.demo AS product_demo
                  FROM checkins c JOIN items i ON i.id = c.item_id JOIN users u ON u.id = i.user_id JOIN products p ON p.id = c.product_id
                  WHERE c.note IS NOT NULL AND c.note != '' AND ${COUNTED_ANY} AND ${SHARES_NOTES}
                    AND (? IS NULL OR c.product_id = ?) AND (? IS NULL OR p.category = ?)
                    AND (? OR p.demo = 0)
                    AND c.id NOT IN ${HIDDEN('note')}
                    ${authorIds ? `AND i.user_id ${IN}` : ''}
                  ORDER BY c.rowid`, publicSince, b(includeDemo), productId, productId, category, category, b(includeDemo), ...(authorIds ? [ids(authorIds)] : []));
    },
    getNote(id) {
      return get(`SELECT c.id, c.product_id, c.checkpoint, c.note, c.title, c.story, c.rebuy, c.problem, c.problem_part, c.created_at,
                         i.verified, i.user_id, p.name AS product_name, p.category, p.demo AS product_demo
                  FROM checkins c JOIN items i ON i.id = c.item_id JOIN users u ON u.id = i.user_id JOIN products p ON p.id = c.product_id
                  WHERE c.id = ? AND c.note IS NOT NULL AND c.note != '' AND ${SHARES_NOTES} AND c.id NOT IN ${HIDDEN('note')}`, id) || null;
    },
    mediaFor(checkinIds) {
      const out = {};
      if (!checkinIds.length) return out;
      for (const r of all(`SELECT * FROM post_media WHERE checkin_id ${IN} ORDER BY position, created_at`, ids(checkinIds))) {
        (out[r.checkin_id] ||= []).push(toMedia(r));
      }
      return out;
    },
    getMedia: (id) => { const r = get('SELECT * FROM post_media WHERE id = ?', id); return r ? toMedia(r) : null; },
    insertMedia(m) {
      run(`INSERT INTO post_media (id, checkin_id, user_id, kind, src, poster, caption, width, height, position, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, m.id, m.checkinId, m.userId, m.kind, m.src, n(m.poster), n(m.caption),
        n(m.width), n(m.height), m.position || 0, m.createdAt);
    },
    deleteMedia: (id, userId) => run('DELETE FROM post_media WHERE id = ? AND user_id = ?', id, userId).changes,
    countMedia: (checkinId, kind) => get('SELECT count(*) AS c FROM post_media WHERE checkin_id = ? AND kind = ?', checkinId, kind).c,
    mediaOfUser: (userId) => all('SELECT * FROM post_media WHERE user_id = ? ORDER BY created_at', userId).map(toMedia),
    mediaOfItem: (itemId) => all('SELECT m.* FROM post_media m JOIN checkins c ON c.id = m.checkin_id WHERE c.item_id = ?', itemId).map(toMedia),
    getCheckin: (id) => get('SELECT c.id, c.item_id, c.created_at, c.note, i.user_id FROM checkins c JOIN items i ON i.id = c.item_id WHERE c.id = ?', id) || null,
    setStory: (id, title, story) => run('UPDATE checkins SET title = ?, story = ? WHERE id = ?', n(title), n(story), id),
    voteCounts(type, targetIds) {
      const out = {};
      for (const r of all(`SELECT target_id, count(*) AS n FROM votes WHERE target_type = ? AND target_id ${IN} GROUP BY target_id`, type, ids(targetIds))) out[r.target_id] = r.n;
      return out;
    },
    myVotes(type, targetIds, userId) {
      if (!userId) return new Set();
      return new Set(all(`SELECT target_id FROM votes WHERE target_type = ? AND user_id = ? AND target_id ${IN}`, type, userId, ids(targetIds)).map((r) => r.target_id));
    },
    setVote(type, targetId, userId, on) {
      if (on) run('INSERT OR IGNORE INTO votes (target_type, target_id, user_id, created_at) VALUES (?, ?, ?, ?)', type, targetId, userId, new Date().toISOString());
      else run('DELETE FROM votes WHERE target_type = ? AND target_id = ? AND user_id = ?', type, targetId, userId);
    },
    replyCounts(checkinIds) {
      const out = {};
      for (const r of all(`SELECT checkin_id, count(*) AS n FROM replies WHERE checkin_id ${IN} AND id NOT IN ${HIDDEN('reply')} GROUP BY checkin_id`, ids(checkinIds))) out[r.checkin_id] = r.n;
      return out;
    },
    // Comments on a note. A reply to a comment is hidden along with the comment it answers.
    listReplies: (checkinId) => all(`SELECT * FROM replies WHERE checkin_id = ? AND id NOT IN ${HIDDEN('reply')}
        AND (parent_id IS NULL OR parent_id NOT IN ${HIDDEN('reply')}) ORDER BY created_at, rowid`, checkinId)
      .map((r) => ({ id: r.id, checkinId: r.checkin_id, parentId: r.parent_id, stance: r.stance, userId: r.user_id, body: r.body, createdAt: r.created_at })),
    insertReply: (r) => run('INSERT INTO replies (id, checkin_id, user_id, body, created_at, parent_id, stance) VALUES (?, ?, ?, ?, ?, ?, ?)',
      r.id, r.checkinId, r.userId, r.body, r.createdAt, n(r.parentId), n(r.stance)),
    // The most-liked top-level comment under each note, for the preview in the feed.
    topReplies(checkinIds) {
      const out = {};
      for (const r of all(`SELECT r.*, (SELECT count(*) FROM reply_likes l WHERE l.reply_id = r.id) AS likes FROM replies r
          WHERE r.checkin_id ${IN} AND r.parent_id IS NULL AND r.id NOT IN ${HIDDEN('reply')} ORDER BY likes DESC, r.created_at`, ids(checkinIds))) {
        if (!out[r.checkin_id]) out[r.checkin_id] = { id: r.id, userId: r.user_id, body: r.body, stance: r.stance, likes: r.likes };
      }
      return out;
    },
    replyLikeCounts(replyIds) {
      const out = {};
      for (const r of all(`SELECT reply_id, count(*) AS n FROM reply_likes WHERE reply_id ${IN} GROUP BY reply_id`, ids(replyIds))) out[r.reply_id] = r.n;
      return out;
    },
    myReplyLikes(replyIds, userId) {
      if (!userId) return new Set();
      return new Set(all(`SELECT reply_id FROM reply_likes WHERE user_id = ? AND reply_id ${IN}`, userId, ids(replyIds)).map((r) => r.reply_id));
    },
    setReplyLike(replyId, userId, on) {
      if (on) run('INSERT OR IGNORE INTO reply_likes (reply_id, user_id, created_at) VALUES (?, ?, ?)', replyId, userId, new Date().toISOString());
      else run('DELETE FROM reply_likes WHERE reply_id = ? AND user_id = ?', replyId, userId);
    },

    // ----- public reviewer profiles and followers -----
    // Only people who turned their profile on are ever shown by name; everyone else stays "Owner, 1 year".
    publicAuthors(userIds) {
      const out = {};
      for (const r of all(`SELECT id, handle, display_name FROM users WHERE profile_public = 1 AND handle IS NOT NULL AND id ${IN}`, ids(userIds))) {
        out[r.id] = { handle: r.handle, name: r.display_name || r.handle };
      }
      return out;
    },
    getProfile(userId) {
      const r = get('SELECT id, handle, display_name, bio, profile_public, created_at FROM users WHERE id = ?', userId);
      return r ? { userId: r.id, handle: r.handle, name: r.display_name, bio: r.bio, public: !!r.profile_public, createdAt: r.created_at } : null;
    },
    getPublicProfileByHandle(handle) {
      const r = get('SELECT id, handle, display_name, bio, created_at, demo FROM users WHERE handle_key = ? AND profile_public = 1', lower(handle));
      return r ? { userId: r.id, handle: r.handle, name: r.display_name || r.handle, bio: r.bio, createdAt: r.created_at, demo: !!r.demo } : null;
    },
    handleOwner: (handle) => (get('SELECT id FROM users WHERE handle_key = ?', lower(handle)) || {}).id || null,
    setProfile(userId, { handle, name, bio, isPublic }) {
      run('UPDATE users SET handle = ?, handle_key = ?, display_name = ?, bio = ?, profile_public = ? WHERE id = ?',
        n(handle), handle ? lower(handle) : null, n(name), n(bio), b(isPublic), userId);
    },
    setFollow(followerId, followeeId, on) {
      if (on) run('INSERT OR IGNORE INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)', followerId, followeeId, new Date().toISOString());
      else run('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?', followerId, followeeId);
    },
    isFollowing: (followerId, followeeId) => !!get('SELECT 1 AS x FROM follows WHERE follower_id = ? AND followee_id = ?', followerId, followeeId),
    followCounts: (userId) => ({
      followers: get('SELECT count(*) AS c FROM follows f JOIN users u ON u.id = f.follower_id WHERE f.followee_id = ?', userId).c,
      following: get('SELECT count(*) AS c FROM follows f JOIN users u ON u.id = f.followee_id WHERE f.follower_id = ? AND u.profile_public = 1', userId).c,
    }),
    followingIds: (userId) => all('SELECT f.followee_id AS id FROM follows f JOIN users u ON u.id = f.followee_id WHERE f.follower_id = ? AND u.profile_public = 1', userId).map((r) => r.id),
    followingList: (userId) => all(`SELECT u.handle, u.display_name, f.created_at FROM follows f JOIN users u ON u.id = f.followee_id
        WHERE f.follower_id = ? AND u.profile_public = 1 ORDER BY f.created_at DESC`, userId),
    // Helpful votes other people gave this person's notes and answers.
    helpfulReceived: (userId) => get(`SELECT
        (SELECT count(*) FROM votes v JOIN checkins c ON v.target_type = 'note' AND v.target_id = c.id JOIN items i ON i.id = c.item_id WHERE i.user_id = ?1)
      + (SELECT count(*) FROM votes v JOIN answers a ON v.target_type = 'answer' AND v.target_id = a.id WHERE a.user_id = ?1) AS c`, userId).c,
    // Public profiles, most-helpful first, for "reviewers worth following".
    publicProfiles: (limit = 12) => all(`SELECT u.id, u.handle, u.display_name, u.bio,
        (SELECT count(*) FROM follows f WHERE f.followee_id = u.id) AS followers
      FROM users u WHERE u.profile_public = 1 AND u.handle IS NOT NULL ORDER BY followers DESC LIMIT ?`, limit),
    countFollowsSince: (userId, sinceIso) => get('SELECT count(*) AS c FROM follows WHERE follower_id = ? AND created_at >= ?', userId, sinceIso).c,
    myFollows: (userId) => all('SELECT u.handle, f.created_at FROM follows f JOIN users u ON u.id = f.followee_id WHERE f.follower_id = ? ORDER BY f.created_at', userId),
    myReplyLikesCast: (userId) => all('SELECT reply_id, created_at FROM reply_likes WHERE user_id = ? ORDER BY created_at', userId),

    // ----- which version of the sample data is loaded -----
    getMeta: (key) => (get('SELECT value FROM app_meta WHERE key = ?', key) || {}).value ?? null,
    setMeta: (key, value) => run('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, String(value)),
    // Removes the sample owners and everything they wrote, and sample products nobody real owns.
    wipeDemo() {
      return tx(() => {
        run("DELETE FROM users WHERE demo = 1 AND id LIKE 'demo-%'");
        run(`DELETE FROM products WHERE demo = 1 AND NOT EXISTS (SELECT 1 FROM items WHERE product_id = products.id)
            AND NOT EXISTS (SELECT 1 FROM products p2 WHERE p2.predecessor_id = products.id AND p2.demo = 0)`);
        run("UPDATE products SET predecessor_id = NULL WHERE predecessor_id IS NOT NULL AND predecessor_id NOT IN (SELECT id FROM products)");
        // Votes and reports point at things by id: drop the ones whose target went with the sample owners.
        for (const t of ['votes', 'reports']) {
          run(`DELETE FROM ${t} WHERE (target_type = 'note' AND target_id NOT IN (SELECT id FROM checkins))
            OR (target_type = 'answer' AND target_id NOT IN (SELECT id FROM answers))`);
        }
        run("DELETE FROM reports WHERE (target_type = 'reply' AND target_id NOT IN (SELECT id FROM replies)) OR (target_type = 'question' AND target_id NOT IN (SELECT id FROM questions))");
      });
    },
    deleteReply: (id, userId) => run('DELETE FROM replies WHERE id = ? AND user_id = ?', id, userId).changes,

    listQuestions: (productId) => all(`SELECT * FROM questions WHERE product_id = ? AND id NOT IN ${HIDDEN('question')} ORDER BY created_at DESC, rowid DESC`, productId)
      .map((r) => ({ id: r.id, productId: r.product_id, userId: r.user_id, body: r.body, createdAt: r.created_at })),
    getQuestion(id) {
      const r = get(`SELECT * FROM questions WHERE id = ? AND id NOT IN ${HIDDEN('question')}`, id);
      return r ? { id: r.id, productId: r.product_id, userId: r.user_id, body: r.body, createdAt: r.created_at } : null;
    },
    insertQuestion: (q) => run('INSERT INTO questions (id, product_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)', q.id, q.productId, q.userId, q.body, q.createdAt),
    deleteQuestion: (id, userId) => run('DELETE FROM questions WHERE id = ? AND user_id = ?', id, userId).changes,
    listAnswers: (questionIds) => all(`SELECT * FROM answers WHERE question_id ${IN} AND id NOT IN ${HIDDEN('answer')} ORDER BY created_at, rowid`, ids(questionIds))
      .map((r) => ({ id: r.id, questionId: r.question_id, userId: r.user_id, body: r.body, ownedDays: r.owned_days, createdAt: r.created_at })),
    insertAnswer: (a) => run('INSERT INTO answers (id, question_id, user_id, body, owned_days, created_at) VALUES (?, ?, ?, ?, ?, ?)', a.id, a.questionId, a.userId, a.body, a.ownedDays, a.createdAt),
    deleteAnswer: (id, userId) => run('DELETE FROM answers WHERE id = ? AND user_id = ?', id, userId).changes,
    getAnswer: (id) => get('SELECT id, user_id FROM answers WHERE id = ?', id) || null,
    getReply: (id) => get('SELECT id, user_id, checkin_id, parent_id FROM replies WHERE id = ?', id) || null,

    // When this person first bought this product (their longest-owned one), or null.
    firstPurchase: (userId, productId) => (get('SELECT min(purchased_at) AS at FROM items WHERE user_id = ? AND product_id = ?', userId, productId) || {}).at || null,
    // Products this person has owned since before a date, for "questions you can answer".
    productsOwnedSince: (userId, beforeIso) => all('SELECT product_id, min(purchased_at) AS at FROM items WHERE user_id = ? GROUP BY product_id HAVING min(purchased_at) <= ?', userId, beforeIso),
    questionsForProducts: (productIds, sinceIso) => all(`SELECT q.*, p.name AS product_name FROM questions q JOIN products p ON p.id = q.product_id
        WHERE q.product_id ${IN} AND q.created_at >= ? AND q.id NOT IN ${HIDDEN('question')} ORDER BY q.created_at DESC LIMIT 50`, ids(productIds), sinceIso),
    myQuestions: (userId) => all('SELECT q.*, p.name AS product_name FROM questions q JOIN products p ON p.id = q.product_id WHERE q.user_id = ? ORDER BY q.created_at DESC LIMIT 30', userId),
    repliesToMyNotes: (userId) => all(`SELECT r.*, c.note, p.name AS product_name FROM replies r
        JOIN checkins c ON c.id = r.checkin_id JOIN items i ON i.id = c.item_id JOIN products p ON p.id = c.product_id
        WHERE i.user_id = ? AND r.user_id != ? AND r.id NOT IN ${HIDDEN('reply')} ORDER BY r.created_at DESC LIMIT 30`, userId, userId),
    myVotesCast: (userId) => all('SELECT target_type, target_id, created_at FROM votes WHERE user_id = ? ORDER BY created_at', userId),
    myRepliesWritten: (userId) => all('SELECT id, checkin_id, parent_id, stance, body, created_at FROM replies WHERE user_id = ? ORDER BY created_at', userId),
    myAnswersWritten: (userId) => all('SELECT id, question_id, body, created_at FROM answers WHERE user_id = ? ORDER BY created_at', userId),

    report: (type, id, userId, reason) => run('INSERT OR IGNORE INTO reports (target_type, target_id, user_id, reason, created_at) VALUES (?, ?, ?, ?, ?)', type, id, userId, reason || null, new Date().toISOString()).changes,
    socialIsEmpty: () => !get('SELECT 1 AS x FROM votes LIMIT 1') && !get('SELECT 1 AS x FROM questions LIMIT 1'),

    purgeExpired(nowIso) {
      run('DELETE FROM sessions WHERE expires_at < ?', nowIso);
      run('DELETE FROM login_codes WHERE expires_at < ?', nowIso);
    },
    getSettings: (userId) => toSettings(get('SELECT * FROM users WHERE id = ?', userId)),
    updateSettings(userId, s) {
      const prefs = JSON.stringify({ notifyUntil: s.notify.until, defaults: s.defaults, privacy: s.privacy });
      run('UPDATE users SET max_per_week = ?, notify_checkins = ?, notify_reminders = ?, notify_hour = ?, prefs = ? WHERE id = ?',
        s.maxPerWeek, b(s.notify.checkins), b(s.notify.reminders), s.notify.hour, prefs, userId);
    },

    // ----- products -----
    getProduct: (id) => toProduct(get('SELECT * FROM products WHERE id = ?', id)),
    getProductsByIds: (list) => all(`SELECT * FROM products WHERE id ${IN} ORDER BY rowid`, ids(list)).map(toProduct),
    allProducts: ({ includeDemo = true } = {}) => all('SELECT * FROM products WHERE (? OR demo = 0) ORDER BY rowid', b(includeDemo)).map(toProduct),
    // Same rule as before: names match ignoring case; a brand, when given, must match too.
    findProductByName(name, brand, { includeDemo = true } = {}) {
      return all('SELECT * FROM products WHERE name_key = ? AND (? OR demo = 0) ORDER BY rowid', lower(name), b(includeDemo))
        .map(toProduct)
        .find((p) => !brand || lower(p.brand) === lower(brand)) || null;
    },
    insertProduct(p) {
      run(`INSERT INTO products (id, name, name_key, brand, brand_key, category, predecessor_id, demo, created_at, info)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        p.id, p.name, lower(p.name), p.brand || '', lower(p.brand), p.category, n(p.predecessorId), b(p.demo), p.createdAt,
        p.info ? JSON.stringify(p.info) : null);
    },

    // Everything a product card needs: the product, its category peers, its brand, its predecessor.
    cardScope(productId, opts = {}) {
      const p = get('SELECT * FROM products WHERE id = ?', productId);
      if (!p || (p.demo && opts.includeDemo === false)) return null;
      const related = all(
        'SELECT id FROM products WHERE id = ? OR category = ? OR (brand_key != \'\' AND brand_key = ?) OR id = ?',
        p.id, p.category, p.brand_key, p.predecessor_id || ''
      ).map((r) => r.id);
      return scopeFor(related, opts);
    },
    summaryScope: (productIds, opts) => scopeFor(productIds, opts),
    // Of this owner's items, the ones that don't count publicly because they own the product twice.
    duplicateItemIds(userId) {
      return new Set(all(`SELECT i.id FROM items i WHERE i.user_id = ? AND EXISTS (
        SELECT 1 FROM items j WHERE j.user_id = i.user_id AND j.product_id = i.product_id
          AND (j.purchased_at < i.purchased_at OR (j.purchased_at = i.purchased_at AND j.rowid < i.rowid)))`, userId).map((r) => r.id));
    },
    // How many things this owner created since a time (for daily limits).
    countSince(userId, kind, sinceIso) {
      const q = {
        items: 'SELECT count(*) AS c FROM items WHERE user_id = ? AND added_at >= ?',
        checkins: 'SELECT count(*) AS c FROM checkins c JOIN items i ON i.id = c.item_id WHERE i.user_id = ? AND c.created_at >= ?',
        replies: 'SELECT count(*) AS c FROM replies WHERE user_id = ? AND created_at >= ?',
        questions: 'SELECT count(*) AS c FROM questions WHERE user_id = ? AND created_at >= ?',
        answers: 'SELECT count(*) AS c FROM answers WHERE user_id = ? AND created_at >= ?',
        follows: 'SELECT count(*) AS c FROM follows WHERE follower_id = ? AND created_at >= ?',
      }[kind];
      return get(q, userId, sinceIso).c;
    },

    // ----- items -----
    listItemsForUser: (userId) => all('SELECT * FROM items WHERE user_id = ? ORDER BY rowid', userId).map(toItem),
    getItemForUser: (id, userId) => toItem(get('SELECT * FROM items WHERE id = ? AND user_id = ?', id, userId)),
    itemsWithReceipts: () => all('SELECT * FROM items WHERE receipt_file IS NOT NULL').map(toItem),
    // The other accounts with an item using this receipt file (receipt files are named by their content).
    receiptOtherOwners: (userId, file) => all('SELECT DISTINCT user_id AS u FROM items WHERE receipt_file = ? AND user_id <> ?', file, userId).map((r) => r.u),
    receiptInUse: (userId, file) => !!get('SELECT 1 AS x FROM items WHERE user_id = ? AND receipt_file = ? LIMIT 1', userId, file),
    getItemByReceipt: (userId, file) => toItem(get('SELECT * FROM items WHERE user_id = ? AND receipt_file = ?', userId, file)),
    findDuplicateItem(userId, productId, purchasedAtMs, windowMs) {
      return all('SELECT * FROM items WHERE user_id = ? AND product_id = ?', userId, productId)
        .map(toItem)
        .find((x) => Math.abs(Date.parse(x.purchasedAt) - purchasedAtMs) <= windowMs) || null;
    },
    insertItem(i) {
      // "Verified by email" was only ever the browser's word (see migration 8): never store it,
      // including from an old db.json.
      if (i.verifiedBy === 'email' && !i.receipt) i = { ...i, verified: false, verifiedBy: null };
      run(`INSERT INTO items (id, user_id, product_id, price_paid, purchased_at, added_at, return_window_days,
             warranty_months, receipt_note, receipt_file, merchant, source, verified, verified_by, time_capsule,
             prediction, status, demo)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        i.id, i.userId, i.productId, i.pricePaid, i.purchasedAt, i.addedAt, i.returnWindowDays || 0,
        i.warrantyMonths || 0, n(i.receiptNote), n(i.receipt), n(i.merchant), n(i.source), b(i.verified),
        n(i.verifiedBy), n(i.timeCapsule), n(i.prediction), i.status || 'owned', b(i.demo));
    },
    setItemReceipt(id, file) {
      run("UPDATE items SET receipt_file = ?, verified = 1, verified_by = 'receipt' WHERE id = ?", file, id);
    },
    setItemStatus: (id, status) => run('UPDATE items SET status = ? WHERE id = ?', status, id),
    deleteItem: (id) => run('DELETE FROM items WHERE id = ?', id), // check-ins and breaks cascade

    // ----- check-ins & breaks -----
    listCheckinsForUser: (userId) => all(
      'SELECT c.* FROM checkins c JOIN items i ON i.id = c.item_id WHERE i.user_id = ? ORDER BY c.rowid', userId
    ).map(toCheckin),
    listCheckinsForItem: (itemId) => all('SELECT * FROM checkins WHERE item_id = ? ORDER BY rowid', itemId).map(toCheckin),
    insertCheckin(c) {
      run(`INSERT INTO checkins (id, item_id, product_id, checkpoint, usage, gone_reason, problem, problem_part,
             problem_month, rebuy, value_today, category_answer, note, replaced_by, views_at_answer, created_at, title, story)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        c.id, c.itemId, c.productId, c.checkpoint, c.usage, n(c.goneReason), c.problem, n(c.problemPart),
        n(c.problemMonth), c.rebuy, n(c.valueToday), n(c.categoryAnswer), n(c.note), n(c.replacedBy),
        c.viewsAtAnswer || 0, c.createdAt, n(c.title), n(c.story));
    },
    countBreaksForItem: (itemId) => get('SELECT count(*) AS c FROM breaks WHERE item_id = ?', itemId).c,
    listBreaksForUser: (userId) => all(
      'SELECT b.* FROM breaks b JOIN items i ON i.id = b.item_id WHERE i.user_id = ? ORDER BY b.rowid', userId
    ).map(toBreak),
    insertBreak(x) {
      run('INSERT INTO breaks (id, item_id, product_id, part, severity, month, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        x.id, x.itemId, x.productId, x.part, x.severity, x.month, n(x.note), x.createdAt);
    },

    // ----- views -----
    incrementView(productId) {
      run(`INSERT INTO product_view_counts (product_id, views) VALUES (?, 1)
           ON CONFLICT(product_id) DO UPDATE SET views = views + 1`, productId);
    },
    // Counts a view only the first time this viewer opens this product on this day.
    recordView(productId, day, viewerKey) {
      const r = run('INSERT OR IGNORE INTO product_views (product_id, day, viewer_key) VALUES (?, ?, ?)', productId, day, viewerKey);
      if (r.changes) repo.incrementView(productId);
      return r.changes > 0;
    },
    purgeViewsBefore: (day) => run('DELETE FROM product_views WHERE day < ?', day),
    setViews: (productId, views) => run(
      `INSERT INTO product_view_counts (product_id, views) VALUES (?, ?)
       ON CONFLICT(product_id) DO UPDATE SET views = excluded.views`, productId, views),
    getViewCount: (productId) => (get('SELECT views FROM product_view_counts WHERE product_id = ?', productId) || { views: 0 }).views,
    getViewCounts(productIds) {
      const out = {};
      for (const r of all(`SELECT product_id, views FROM product_view_counts WHERE product_id ${IN}`, ids(productIds))) out[r.product_id] = r.views;
      return out;
    },

    // ----- push -----
    listSubs: (userId) => all('SELECT * FROM push_subscriptions WHERE user_id = ? ORDER BY rowid', userId).map(toSub),
    usersWithSubs: () => all('SELECT DISTINCT user_id FROM push_subscriptions').map((r) => r.user_id),
    upsertSub(userId, s) {
      // Delete then insert so a re-subscribed device moves to the end (it holds the latest time zone).
      run('DELETE FROM push_subscriptions WHERE endpoint = ?', s.endpoint);
      run('INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, tz_offset, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        s.endpoint, userId, s.keys.p256dh, s.keys.auth, s.tzOffset || 0, s.createdAt);
    },
    deleteSub: (userId, endpoint) => run('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?', userId, endpoint),
    listPushLog: (userId) => all('SELECT msg_key, at, test FROM push_log WHERE user_id = ? ORDER BY id', userId)
      .map((r) => ({ key: r.msg_key, at: r.at, ...(r.test ? { test: true } : {}) })),
    insertPushLog(userId, entry) {
      run('INSERT INTO push_log (user_id, msg_key, at, test) VALUES (?, ?, ?, ?)', userId, entry.key, entry.at, b(entry.test));
    },
  };
  return repo;
}

// Writes generated sample data (lib/seed.js output) in one transaction.
function insertData(repo, data) {
  repo.tx(() => {
    // Predecessors may come after the products that point at them, so link them afterwards.
    for (const p of data.products) if (!repo.getProduct(p.id)) repo.insertProduct({ ...p, predecessorId: null });
    for (const p of data.products) {
      if (p.predecessorId) repo.sql.prepare('UPDATE products SET predecessor_id = ? WHERE id = ?').run(p.predecessorId, p.id);
    }
    for (const uid of new Set(data.items.map((i) => i.userId))) {
      repo.ensureUser(uid, { demo: uid.startsWith('demo-') });
    }
    for (const i of data.items) repo.insertItem(i);
    for (const c of data.checkins) repo.insertCheckin(c);
    for (const x of data.breaks) repo.insertBreak(x);
  });
}

module.exports = {
  DEFAULT_PREFS, openDb, insertData, MIGRATIONS, REPORTS_TO_HIDE };
