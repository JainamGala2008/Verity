// Puts the detailed sample posts (lib/sample-stories.js) into the sample data: each grows from a
// sample check-in that already has its short note, gets its title, write-up, photos and video,
// and some helpful votes and a comment thread. Runs after seedSocial, so reviewers have profiles.
const crypto = require('crypto');
const { STORIES } = require('./sample-stories');
const { tagFor } = require('./note-tags');
const { CHECKPOINTS } = require('./checkpoints');
const { PRODUCTS } = require('./seed');
const REAL = require('./real-products');

const DAY = 24 * 60 * 60 * 1000;
const SIZE = { image: [1200, 900], video: [960, 540] };

function seedStories(repo, { now = Date.now(), rand = Math.random } = {}) {
  const sql = repo.sql;
  const demoUsers = sql.prepare("SELECT id FROM users WHERE demo = 1 AND id LIKE 'demo-%'").all().map((r) => r.id);
  if (!demoUsers.length) return null;
  const pick = (not) => { let u; do u = demoUsers[Math.floor(rand() * demoUsers.length)]; while (u === not); return u; };
  const iso = (msAgo) => new Date(now - msAgo).toISOString();
  const withNote = sql.prepare(`SELECT c.id, c.item_id, i.user_id FROM checkins c JOIN items i ON i.id = c.item_id
                                WHERE c.product_id = ? AND c.note = ? AND i.user_id LIKE 'demo-%' ORDER BY c.rowid`);
  const moveItem = sql.prepare('UPDATE items SET user_id = ? WHERE id = ?');
  const itemsOf = sql.prepare('SELECT id FROM items WHERE user_id = ? AND product_id = ?');
  // When no sample owner happened to get the exact note, one whose answers fit it gets it instead:
  // same problem, same buy-again, stopped using it if the note says so, and owned long enough.
  const MONTHS = Object.fromEntries(CHECKPOINTS.map((c) => [c.id, c.months]));
  const specs = new Map([...PRODUCTS, ...REAL].map((p) => [p.id, p]));
  const candidates = sql.prepare(`SELECT c.id, c.item_id, i.user_id, c.checkpoint, c.rebuy, c.usage, c.problem, c.problem_part
    FROM checkins c JOIN items i ON i.id = c.item_id WHERE c.product_id = ? AND i.user_id LIKE 'demo-%' ORDER BY c.rowid`);
  const setNote = sql.prepare('UPDATE checkins SET note = ? WHERE id = ?');
  const fitting = (s) => {
    const spec = specs.get(s.product);
    const kind = spec && ['happy', 'failed', 'stopped'].find((k) => (spec.notes[k] || []).includes(s.note));
    if (!kind) return [];
    const t = tagFor(kind, s.note);
    return candidates.all(s.product).filter((c) => {
      const problem = c.problem === 'major' || c.problem === 'dead' || (c.problem === 'minor' && c.problem_part);
      if (t.part ? c.problem_part !== t.part : problem) return false;
      if (t.rebuy !== 'any' && (c.rebuy === 'yes') !== (t.rebuy === 'yes')) return false;
      if (t.quit && ['daily', 'weekly'].includes(c.usage)) return false;
      return t.minMonths <= MONTHS[c.checkpoint];
    }).slice(0, 1).map((c) => { setNote.run(s.note, c.id); return c; });
  };
  let posts = 0, media = 0, comments = 0, votes = 0, missing = [];

  for (const s of STORIES) {
    let rows = withNote.all(s.product, s.note);
    if (!rows.length) rows = fitting(s);
    if (!rows.length) { missing.push(s.product); continue; }
    // The post belongs to its sample reviewer: their own check-in if they have one. Otherwise the
    // reviewer and that sample owner swap their items of this product, so each still owns one.
    const author = s.by ? repo.handleOwner(s.by) : null;
    let row = author ? rows.find((r) => r.user_id === author) : null;
    if (!row && author) {
      row = rows[0];
      const theirs = itemsOf.all(author, s.product).map((r) => r.id);
      moveItem.run(author, row.item_id);
      for (const id of theirs) moveItem.run(row.user_id, id);
      row.user_id = author;
    }
    row ||= rows[0];

    repo.setStory(row.id, s.title, s.story);
    s.media.forEach((m, i) => {
      repo.insertMedia({
        id: crypto.randomUUID(), checkinId: row.id, userId: row.user_id, kind: m.kind,
        src: `/samples/${m.file}`, poster: m.poster ? `/samples/${m.poster}` : null, caption: m.caption || null,
        width: SIZE[m.kind][0], height: SIZE[m.kind][1], position: i, createdAt: iso(30 * DAY),
      });
      media++;
    });
    for (let k = 0; k < (s.votes || 0); k++) repo.setVote('note', row.id, pick(row.user_id), true);
    votes += s.votes || 0;

    const add = (userId, body, { parentId = null, stance = null, at, likes = 0 }) => {
      const id = crypto.randomUUID();
      repo.insertReply({ id, checkinId: row.id, userId, body, parentId, stance, createdAt: iso(at) });
      for (let k = 0; k < likes; k++) { const u = pick(userId); repo.setReplyLike(id, u, true); }
      comments++;
      return id;
    };
    (s.comments || []).forEach(([stance, text, replies], ci) => {
      const by = pick(row.user_id);
      const at = (20 - ci * 4 + rand() * 3) * DAY;
      const top = add(by, text, { stance, at, likes: 6 + Math.floor(rand() * 40) });
      (replies || []).forEach((r, ri) => {
        const who = r[0] === '^' ? row.user_id : r[0] === '<' ? by : pick(row.user_id);
        add(who, r.replace(/^[\^<]/, ''), { parentId: top, at: at - (ri + 1) * 0.4 * DAY, likes: Math.floor(rand() * 12) });
      });
    });
    posts++;
  }
  return { posts, media, comments, votes, missing };
}

module.exports = { seedStories };
