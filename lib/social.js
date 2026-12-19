// Owners talking to shoppers and to each other: the feed of owners' notes, helpful votes,
// replies, "Ask an owner" questions and answers, and reports.
//
// Ground rules, all enforced here or in the database:
// - Nobody's name is ever shown. People appear as "Owner, 1 year" or "Shopper".
// - Only people who've owned something for 3 months or more can answer questions about it.
// - You can't vote on your own writing, and each person has one vote per thing.
// - No links, so nobody can advertise. Reported by 3 different people → hidden.
// - The feed ends. It's ordered by what helped people, not by what keeps them scrolling.

const crypto = require('node:crypto');
const { getCategory } = require('./categories');
const { CHECKPOINTS } = require('./checkpoints');

const DAY = 24 * 60 * 60 * 1000;
const RESERVED = new Set(['admin', 'support', 'help', 'verity', 'verity_app', 'twoyearslater', 'two_years_later', 'moderator', 'official', 'settings', 'me', 'you']);
const MIN_ANSWER_DAYS = 91; // 3 months of owning it before you can answer questions about it
const FEED_PAGE = 15;
const FEED_MAX = 60; // the feed stops here: "You're all caught up"
const cpLabel = Object.fromEntries(CHECKPOINTS.map((c) => [c.id, c.label]));

class SocialError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, msg) => { throw new SocialError(status, msg); };

// Plain text only: trimmed, no control characters, no links, within limits.
function cleanText(raw, { min = 2, max = 500, what = 'Your message' } = {}) {
  const text = String(raw ?? '').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').replace(/\n{3,}/g, '\n\n').trim();
  if (text.length < min) fail(400, `${what} is too short`);
  if (text.length > max) fail(400, `${what} is too long (${max} characters at most)`);
  if (/(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|in|net|org|io|co|shop|store|ly)\b)/i.test(text)) {
    fail(400, "Links aren't allowed here, so nobody can advertise. Describe it in words instead.");
  }
  return text;
}

function ownedLabel(days) {
  if (days == null) return null;
  if (days >= 730) return '2+ years';
  if (days >= 365) return `${Math.floor(days / 365)} year${days >= 730 ? 's' : ''}`;
  if (days >= 60) return `${Math.floor(days / 30.44)} months`;
  return 'under 2 months';
}

// What the client gets for a photo or video: sample files are static, uploads go through /api/media.
const mediaOut = (m) => {
  const up = (src, sub) => (src && src.startsWith('upload:') ? `/api/media/${m.id}${sub}` : src || null);
  return { id: m.id, kind: m.kind, url: up(m.src, ''), poster: up(m.poster, '/poster'), caption: m.caption, width: m.width, height: m.height };
};

function createSocial(repo, { now = () => Date.now(), pub }) {
  const daysOwned = (userId, productId) => {
    const at = userId && repo.firstPurchase(userId, productId);
    return at ? Math.max(0, Math.floor((now() - Date.parse(at)) / DAY)) : null;
  };

  // How a person appears: their public profile if they turned one on, otherwise only how long they've owned it.
  function personFor(userId, productId, authors) {
    const a = authors[userId];
    const d = daysOwned(userId, productId);
    const owned = d == null ? 'Shopper' : `Owner, ${ownedLabel(d)}`;
    return a ? { handle: a.handle, name: a.name, label: owned } : { handle: null, name: owned, label: owned };
  }

  function toPosts(rows, viewerId, { withTop = false } = {}) {
    const idsList = rows.map((r) => r.id);
    const votes = repo.voteCounts('note', idsList);
    const mine = repo.myVotes('note', idsList, viewerId);
    const replies = repo.replyCounts(idsList);
    const tops = withTop ? repo.topReplies(idsList) : {};
    const media = repo.mediaFor(idsList);
    const authors = repo.publicAuthors([...rows.map((r) => r.user_id), ...Object.values(tops).map((t) => t.userId)]);
    return rows.map((r) => ({
      author: authors[r.user_id] ? { handle: authors[r.user_id].handle, name: authors[r.user_id].name } : null,
      topComment: tops[r.id] ? { text: tops[r.id].body, stance: tops[r.id].stance, likes: tops[r.id].likes, who: personFor(tops[r.id].userId, r.product_id, authors) } : null,
      id: r.id,
      product: { id: r.product_id, name: r.product_name, demo: !!r.product_demo },
      category: getCategory(r.category).label,
      categoryId: r.category,
      checkpoint: r.checkpoint,
      checkpointLabel: cpLabel[r.checkpoint] || r.checkpoint,
      text: r.note,
      title: r.title || null,
      story: r.story || null,
      media: (media[r.id] || []).map(mediaOut),
      rebuy: r.rebuy,
      problem: r.problem,
      problemPart: r.problem_part,
      verified: !!r.verified,
      helpful: votes[r.id] || 0,
      voted: mine.has(r.id),
      replies: replies[r.id] || 0,
      yours: !!viewerId && r.user_id === viewerId,
      createdAt: r.created_at,
    }));
  }

  // Top: most helpful first, later checkpoints break ties (they know more), then newest.
  const cpRank = { '2y': 3, '1y': 2, '3m': 1 };
  const byTop = (a, b) => b.helpful - a.helpful || (cpRank[b.checkpoint] || 0) - (cpRank[a.checkpoint] || 0) || (a.createdAt < b.createdAt ? 1 : -1);
  const byNew = (a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0);

  return {
    feed({ category = null, sort = 'top', offset = 0, viewerId = null } = {}) {
      // "Following": only notes from reviewers you follow, newest first.
      const following = sort === 'following';
      if (following && !viewerId) return { posts: [], next: null, end: true, total: 0, needsSignIn: true };
      const authorIds = following ? repo.followingIds(viewerId) : null;
      const rows = repo.noteRows({ ...pub(), category: category || null, authorIds });
      if (following) sort = 'new';
      // Same sentence from many owners is shown once (the most helpful copy).
      const seen = new Set();
      const posts = toPosts(rows, viewerId, { withTop: true }).sort(sort === 'new' ? byNew : byTop).filter((p) => {
        const k = `${p.product.id}|${p.text.toLowerCase()}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      const total = Math.min(posts.length, FEED_MAX);
      const start = Math.max(0, Math.min(Number(offset) || 0, total));
      const page = posts.slice(start, Math.min(start + FEED_PAGE, total));
      const next = start + page.length < total ? start + page.length : null;
      return { posts: page, next, end: next == null, total, following: following ? authorIds.length : undefined };
    },

    note(id, viewerId) {
      const row = repo.getNote(id);
      if (!row) fail(404, 'That post is gone');
      const [post] = toPosts([row], viewerId);
      const list = repo.listReplies(id);
      const likeIds = list.map((r) => r.id);
      const likes = repo.replyLikeCounts(likeIds);
      const liked = repo.myReplyLikes(likeIds, viewerId);
      const authors = repo.publicAuthors(list.map((r) => r.userId));
      const toComment = (r) => ({
        id: r.id, text: r.body, stance: r.stance || null, who: personFor(r.userId, row.product_id, authors),
        likes: likes[r.id] || 0, liked: liked.has(r.id), yours: !!viewerId && r.userId === viewerId,
        byAuthor: r.userId === row.user_id, createdAt: r.createdAt,
      });
      const top = list.filter((r) => !r.parentId).map((r) => ({
        ...toComment(r),
        replies: list.filter((c) => c.parentId === r.id).map(toComment),
      })).sort((a, b) => b.likes - a.likes || (a.createdAt < b.createdAt ? -1 : 1));
      const agree = top.filter((c) => c.stance === 'agree').length;
      const disagree = top.filter((c) => c.stance === 'disagree').length;
      return { post, comments: top, total: list.length, debate: { agree, disagree } };
    },

    talk(productId, viewerId) {
      const rows = repo.noteRows({ ...pub(), productId });
      const seen = new Set();
      const notes = toPosts(rows, viewerId).sort(byTop).filter((p) => {
        const k = p.text.toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      }).slice(0, 8);
      const qs = repo.listQuestions(productId);
      const answers = repo.listAnswers(qs.map((q) => q.id));
      const aVotes = repo.voteCounts('answer', answers.map((a) => a.id));
      const aMine = repo.myVotes('answer', answers.map((a) => a.id), viewerId);
      const questions = qs.map((q) => ({
        id: q.id, text: q.body, createdAt: q.createdAt, yours: !!viewerId && q.userId === viewerId,
        answers: answers.filter((a) => a.questionId === q.id).map((a) => ({
          id: a.id, text: a.body, who: `Owner, ${ownedLabel(a.ownedDays)}`, helpful: aVotes[a.id] || 0, voted: aMine.has(a.id),
          yours: !!viewerId && a.userId === viewerId, createdAt: a.createdAt,
        })).sort((a, b) => b.helpful - a.helpful),
      })).sort((a, b) => b.answers.length - a.answers.length || (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 12);
      const owned = viewerId ? daysOwned(viewerId, productId) : null;
      return {
        notes, questions,
        you: { owns: owned != null, ownedDays: owned, canAnswer: owned != null && owned >= MIN_ANSWER_DAYS, answerAfterDays: MIN_ANSWER_DAYS },
      };
    },

    vote(userId, type, id, on) {
      if (!['note', 'answer'].includes(type)) fail(400, 'Unknown kind of vote');
      if (type === 'note') {
        const n = repo.getNote(id);
        if (!n) fail(404, 'That post is gone');
        if (n.user_id === userId) fail(400, "You can't vote on your own note");
      } else {
        const a = repo.getAnswer(id);
        if (!a) fail(404, 'That answer is gone');
        if (a.user_id === userId) fail(400, "You can't vote on your own answer");
      }
      repo.setVote(type, id, userId, !!on);
      const n = repo.voteCounts(type, [id])[id] || 0;
      return { helpful: n, voted: !!on };
    },

    // A comment on a note, or a reply to a comment. Replies stay one level deep, like most apps:
    // replying to a reply puts it under the same comment. Only top-level comments take a side.
    reply(userId, noteId, body, { parentId = null, stance = null } = {}) {
      if (!repo.getNote(noteId)) fail(404, 'That post is gone');
      const text = cleanText(body, { min: 2, max: 500, what: 'Your comment' });
      let parent = null;
      if (parentId) {
        parent = repo.getReply(String(parentId));
        if (!parent || parent.checkin_id !== noteId) fail(404, "That comment is gone");
        if (parent.parent_id) parent = repo.getReply(parent.parent_id) || parent;
      }
      const side = !parent && ['agree', 'disagree'].includes(stance) ? stance : null;
      const r = { id: crypto.randomUUID(), checkinId: noteId, userId, body: text, parentId: parent ? parent.id : null, stance: side, createdAt: new Date(now()).toISOString() };
      repo.insertReply(r);
      return { id: r.id };
    },

    likeComment(userId, id, on) {
      const c = repo.getReply(String(id));
      if (!c) fail(404, 'That comment is gone');
      if (c.user_id === userId) fail(400, "You can't like your own comment");
      repo.setReplyLike(c.id, userId, !!on);
      return { likes: repo.replyLikeCounts([c.id])[c.id] || 0, liked: !!on };
    },

    // ----- public reviewer profiles -----
    profile(handle, viewerId) {
      const p = repo.getPublicProfileByHandle(String(handle || ''));
      if (!p) fail(404, "That profile doesn't exist or isn't public");
      const rows = repo.noteRows({ ...pub(), authorIds: [p.userId] });
      const posts = toPosts(rows, viewerId, { withTop: true }).sort(byNew);
      const counts = repo.followCounts(p.userId);
      const helpful = repo.helpfulReceived(p.userId);
      const longest = posts.filter((x) => x.checkpoint === '2y').length;
      const badges = [];
      if (longest >= 2) badges.push({ id: 'long', label: 'Two-year reviewer', why: `${longest} notes written at the two-year mark` });
      if (helpful >= 100) badges.push({ id: 'helpful', label: 'Trusted voice', why: `${helpful} helpful votes from other people` });
      if (posts.some((x) => x.problem === 'major' || x.problem === 'dead')) badges.push({ id: 'honest', label: 'Reports problems', why: 'Has written about things that broke' });
      return {
        handle: p.handle, name: p.name, bio: p.bio || '', joined: p.createdAt, sample: p.demo,
        stats: { notes: posts.length, helpful, followers: counts.followers, following: counts.following },
        badges, yours: viewerId === p.userId, following: !!viewerId && viewerId !== p.userId && repo.isFollowing(viewerId, p.userId),
        posts: posts.slice(0, 30),
      };
    },

    follow(userId, handle, on) {
      const p = repo.getPublicProfileByHandle(String(handle || ''));
      if (!p) fail(404, "That profile doesn't exist or isn't public");
      if (p.userId === userId) fail(400, "You can't follow yourself");
      repo.setFollow(userId, p.userId, !!on);
      return { following: !!on, followers: repo.followCounts(p.userId).followers };
    },

    reviewers(viewerId, limit = 8) {
      return repo.publicProfiles(limit + 1).filter((r) => r.id !== viewerId).slice(0, limit).map((r) => ({
        handle: r.handle, name: r.display_name || r.handle, bio: r.bio || '', followers: r.followers,
        following: !!viewerId && repo.isFollowing(viewerId, r.id),
      }));
    },

    myProfile(userId) {
      const p = repo.getProfile(userId) || {};
      return { handle: p.handle || '', name: p.name || '', bio: p.bio || '', public: !!p.public, ...repo.followCounts(userId), followingList: repo.followingList(userId).map((r) => ({ handle: r.handle, name: r.display_name || r.handle })) };
    },

    updateProfile(userId, body = {}) {
      const isPublic = !!body.public;
      let handle = String(body.handle ?? '').trim().replace(/^@/, '');
      const name = String(body.name ?? '').replace(/\s+/g, ' ').trim();
      const bio = String(body.bio ?? '').trim();
      if (handle && !/^[a-zA-Z0-9_]{3,20}$/.test(handle)) fail(400, 'Usernames are 3 to 20 letters, numbers or underscores');
      if (handle && RESERVED.has(handle.toLowerCase())) fail(400, 'That username is reserved. Try another.');
      if (isPublic && !handle) fail(400, 'Pick a username to make your profile public');
      if (name.length > 40) fail(400, 'Names are 40 characters at most');
      const cleanBio = bio ? cleanText(bio, { min: 1, max: 160, what: 'Your bio' }) : '';
      if (name && /(https?:\/\/|www\.)/i.test(name)) fail(400, "Links aren't allowed here");
      if (handle) {
        const owner = repo.handleOwner(handle);
        if (owner && owner !== userId) fail(409, 'That username is taken');
      }
      repo.setProfile(userId, { handle: handle || null, name: name || null, bio: cleanBio || null, isPublic });
      return this.myProfile(userId);
    },

    ask(userId, productId, body) {
      if (!repo.getProduct(productId)) fail(404, 'Product not found');
      const text = cleanText(body, { min: 10, max: 300, what: 'Your question' });
      const q = { id: crypto.randomUUID(), productId, userId, body: text, createdAt: new Date(now()).toISOString() };
      repo.insertQuestion(q);
      return { id: q.id };
    },

    answer(userId, questionId, body) {
      const q = repo.getQuestion(questionId);
      if (!q) fail(404, 'That question is gone');
      if (q.userId === userId) fail(400, "You can't answer your own question");
      const days = daysOwned(userId, q.productId);
      if (days == null) fail(403, 'Only owners can answer. Add it to your stuff if you own it.');
      if (days < MIN_ANSWER_DAYS) fail(403, `Owners can answer after 3 months with it. Yours: ${days} days so far.`);
      const text = cleanText(body, { min: 2, max: 600, what: 'Your answer' });
      const a = { id: crypto.randomUUID(), questionId, userId, body: text, ownedDays: days, createdAt: new Date(now()).toISOString() };
      try { repo.insertAnswer(a); } catch (e) {
        if (/UNIQUE/.test(e.message)) fail(409, "You've already answered this one");
        throw e;
      }
      return { id: a.id };
    },

    // What's waiting for this person: questions they can answer, answers to their questions,
    // and replies to their notes. Nothing here nags; it's a list, not a red badge.
    inbox(userId) {
      const t = now();
      const since = new Date(t - 90 * DAY).toISOString();
      const canAnswer = repo.productsOwnedSince(userId, new Date(t - MIN_ANSWER_DAYS * DAY).toISOString());
      const owned = new Map(canAnswer.map((r) => [r.product_id, Math.floor((t - Date.parse(r.at)) / DAY)]));
      // People who turned off "let shoppers' questions reach me" get none.
      const takes = (repo.getSettings(userId) || { privacy: { takeQuestions: true } }).privacy.takeQuestions;
      const open = takes ? repo.questionsForProducts([...owned.keys()], since).filter((q) => q.user_id !== userId) : [];
      const answered = new Set(repo.myAnswersWritten(userId).map((a) => a.question_id));
      const allAnswers = repo.listAnswers(open.map((q) => q.id));
      const toAnswer = open.filter((q) => !answered.has(q.id)).map((q) => ({
        id: q.id, text: q.body, product: { id: q.product_id, name: q.product_name }, createdAt: q.created_at,
        youOwnedFor: ownedLabel(owned.get(q.product_id)), answers: allAnswers.filter((a) => a.questionId === q.id).length,
      }));
      const mineQ = repo.myQuestions(userId);
      const mineA = repo.listAnswers(mineQ.map((q) => q.id));
      const myQuestions = mineQ.map((q) => ({
        id: q.id, text: q.body, product: { id: q.product_id, name: q.product_name }, createdAt: q.created_at,
        answers: mineA.filter((a) => a.questionId === q.id).map((a) => ({ id: a.id, text: a.body, who: `Owner, ${ownedLabel(a.ownedDays)}`, createdAt: a.createdAt })),
      }));
      const replies = repo.repliesToMyNotes(userId).map((r) => ({
        id: r.id, noteId: r.checkin_id, note: r.note, text: r.body, product: r.product_name, createdAt: r.created_at,
      }));
      return { toAnswer, myQuestions, replies };
    },

    report(userId, type, id, reason) {
      if (!['note', 'reply', 'question', 'answer'].includes(type)) fail(400, 'Unknown kind of report');
      const exists = type === 'note' ? repo.getNote(id) : type === 'reply' ? repo.getReply(id) : type === 'question' ? repo.getQuestion(id) : repo.getAnswer(id);
      if (!exists) fail(404, 'Already gone');
      repo.report(type, id, userId, reason ? String(reason).slice(0, 200) : null);
      return { ok: true };
    },

    remove(userId, type, id) {
      const n = type === 'reply' ? repo.deleteReply(id, userId) : type === 'question' ? repo.deleteQuestion(id, userId) : type === 'answer' ? repo.deleteAnswer(id, userId) : 0;
      if (!n) fail(404, 'Not found');
      return { ok: true };
    },
  };
}

// ---------- sample conversations for the demo ----------
// Clearly sample data, like the rest of the demo: made-up owners asking and answering.
const SAMPLE_QA = {
  'ironhouse-annual': [
    ['Is it packed at 7pm on weekdays?', ['Very. Squat racks have a queue 6–8pm. Early mornings are empty.', 'Crowded until about 8:30. I switched to lunchtimes.']],
    ['Did they let you freeze the membership when you travelled?', ['Yes, up to 30 days a year, but you have to ask at the desk, not the app.']],
  ],
  'brightpath-ds': [
    ['Did it actually help you get a job or a raise?', ['It helped me move teams internally. The portfolio project mattered more than the certificate.', 'Not directly. Good basics, but interviews wanted more SQL than it teaches.']],
  ],
  'calmly-yearly': [['Do you still open it after the first month?', ['Maybe twice a week now. The sleep stories are what kept me.']]],
  'northloom-hybrid': [
    ['Does it sleep hot in summer?', ['Warmer than my old spring mattress but fine with a fan.', 'Hot for the first year, better once I added a cotton protector.']],
    ['How bad is the sagging, really?', ['About 2 cm on my side at 18 months. Noticeable, not under warranty.']],
  ],
  'dormer-foam': [['Did the smell go away?', ['After about 4 days with the window open.']]],
  'kettlewise-af4': [
    ['Is the basket coating still okay after a year?', ['Small peeling spots at month 11. I stopped using metal tongs too late.', 'Mine is fine at 14 months, I only use the silicone liner.']],
  ],
  'foldone-14': [
    ['How is the battery after two years?', ['Down from 9 hours to about 6. Still a full workday on light use.', 'About 5 hours now. Fine for me, I am always near a socket.']],
    ['Does the hinge get loose?', ['Slightly wobbly at month 20 but it still holds any angle.']],
  ],
  'foldone-14-2026': [['Has anyone had the trackpad issue the old model had?', []]],
  'tidewave-pro': [['How long do the earbuds last on one charge now?', ['From 7 hours new to about 4.5 at one year. The left one fades first.']]],
  'macbook-air-m1': [['Is 8 GB of memory enough if I keep it five years?', ['For office work and browsing, yes. For video or lots of apps at once, get 16 GB.', 'Mine is 8 GB and it is fine for school work at year four.']]],
  'sony-wh-1000xm4': [['Does the headband crack if you fold them every day?', ['Mine cracked at two years, folded daily.', 'Three years, folded daily, no crack. Luck plays a part.']]],
  'nintendo-switch': [['Is drift fixable at home?', ['Replacement sticks are cheap and there are guides, but it is fiddly.', 'I cleaned mine with contact cleaner and it helped for a few months.']]],
  'dyson-v11': [['Is a new battery worth it at year three?', ['It fixed my short runtime. It did not fix pulsing.']]],
  'peloton-bike': [['Is it worth it without the monthly membership?', ['Not really. The screen is the point and it needs the membership.', 'I use free apps on a tablet instead. Works fine.']]],
  'herman-miller-aeron': [['Is a used one a good idea?', ['Yes, check the mesh for sagging and the gas lift. Mine was half price.']]],
  'sitwell-ergo': [
    ['Does the gas lift sink over time?', ['Mine sank at month 9. Replaced free in a week.', 'No problems at 2 years.']],
    ['Is the mesh comfortable for long days?', ['Yes, 9-hour days without back pain. The armrest pads wear thin.']],
  ],
};

function seedSocial(repo, { now = Date.now(), rand = Math.random, force = false } = {}) {
  if (!force && !repo.socialIsEmpty()) return null;
  const { DEBATES, GENERIC, PROFILES } = require('./sample-talk');
  const REAL = require('./real-products');
  const sql = repo.sql;
  const demoUsers = sql.prepare("SELECT id FROM users WHERE demo = 1 AND id LIKE 'demo-%'").all().map((r) => r.id);
  if (!demoUsers.length) return null;
  const notes = repo.noteRows({ includeDemo: true });
  const pick = () => demoUsers[Math.floor(rand() * demoUsers.length)];
  const iso = (msAgo) => new Date(now - msAgo).toISOString();
  const between = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
  let votes = 0, comments = 0, likes = 0, questions = 0, answers = 0, follows = 0;
  const helpful = new Map();

  // Public profiles go to sample owners who wrote several notes, so their pages have something on them.
  const notesBy = new Map();
  for (const n of notes) notesBy.set(n.user_id, (notesBy.get(n.user_id) || 0) + 1);
  const writers = [...notesBy.entries()].filter(([, c]) => c >= 3).sort((x, y) => y[1] - x[1]).map(([id]) => id);
  const profileIds = [];

  const addComment = (noteId, userId, body, { parentId = null, stance = null, at, likeRange = [0, 8] }) => {
    const id = crypto.randomUUID();
    repo.insertReply({ id, checkinId: noteId, userId, body, parentId, stance, createdAt: iso(at) });
    comments++;
    const k = between(...likeRange);
    for (let i = 0; i < k; i++) { const u = pick(); if (u !== userId) { repo.setReplyLike(id, u, true); likes++; } }
    return id;
  };
  const thread = (note, [stance, text, replies], voices) => {
    const speaker = () => {
      const u = rand() < 0.45 && voices.length ? voices[Math.floor(rand() * voices.length)] : pick();
      return u === note.user_id ? pick() : u;
    };
    const start = (2 + rand() * 25) * DAY;
    const c = addComment(note.id, speaker(), text, { stance, at: start, likeRange: [4, 70] });
    replies.forEach((r, i) => {
      // Sometimes the note's own author answers, which the app marks.
      const u = i === 0 && rand() < 0.3 ? note.user_id : speaker();
      addComment(note.id, u, r, { parentId: c, at: start - (i + 1) * (0.2 + rand()) * DAY, likeRange: [0, 18] });
    });
  };

  repo.tx(() => {
    PROFILES.forEach(([handle, name, bio], i) => {
      const id = writers[i];
      if (!id || repo.handleOwner(handle)) return;
      repo.setProfile(id, { handle, name, bio, isPublic: true });
      sql.prepare('UPDATE users SET created_at = ? WHERE id = ?').run(iso((400 + rand() * 1400) * DAY), id);
      profileIds.push(id);
    });

    for (const n of notes) {
      // Longer, later notes tend to be more helpful; most notes get a few votes. Public reviewers a few more.
      const weight = (n.checkpoint === '2y' ? 2 : n.checkpoint === '1y' ? 1.4 : 0.8) * Math.min(2, n.note.length / 60) * (profileIds.includes(n.user_id) ? 1.6 : 1);
      const k = Math.floor(rand() * rand() * 40 * weight);
      const voters = new Set();
      for (let i = 0; i < k; i++) { const u = pick(); if (u !== n.user_id) voters.add(u); }
      for (const u of voters) { repo.setVote('note', n.id, u, true); votes++; }
      helpful.set(n.id, voters.size);
      if (!DEBATES[n.product_id] && rand() < 0.12) thread(n, GENERIC[Math.floor(rand() * GENERIC.length)], profileIds);
    }

    // Debates under the most helpful note of each kind for the real products.
    for (const [productId, kinds] of Object.entries(DEBATES)) {
      const spec = REAL.find((x) => x.id === productId);
      const mine = notes.filter((n) => n.product_id === productId).sort((x, y) => (helpful.get(y.id) || 0) - (helpful.get(x.id) || 0));
      for (const [kind, threads] of Object.entries(kinds)) {
        if (!threads.length) continue;
        const pool = new Set(spec ? spec.notes[kind] || [] : []);
        const target = mine.find((n) => pool.has(n.note));
        if (target) for (const t of threads) thread(target, t, profileIds);
      }
      // A couple of quieter notes get a short exchange too.
      for (const n of mine.slice(2, 5)) if (rand() < 0.5) thread(n, GENERIC[Math.floor(rand() * GENERIC.length)], profileIds);
    }

    // Followers: popular reviewers have more; reviewers follow some of each other.
    profileIds.forEach((id, i) => {
      const k = Math.round((180 - i * 15) * (0.6 + rand() * 0.6));
      const fans = new Set();
      for (let j = 0; j < k; j++) { const u = pick(); if (u !== id) fans.add(u); }
      for (const other of profileIds) if (other !== id && rand() < 0.35) fans.add(other);
      for (const u of fans) { repo.setFollow(u, id, true); follows++; }
    });

    for (const [productId, qs] of Object.entries(SAMPLE_QA)) {
      if (!repo.getProduct(productId)) continue;
      const owners = sql.prepare('SELECT user_id, min(purchased_at) AS at FROM items WHERE product_id = ? GROUP BY user_id').all(productId)
        .map((r) => ({ id: r.user_id, days: Math.floor((now - Date.parse(r.at)) / DAY) })).filter((o) => o.days >= MIN_ANSWER_DAYS);
      for (const [text, ans] of qs) {
        const asker = pick();
        const q = { id: crypto.randomUUID(), productId, userId: asker, body: text, createdAt: iso((3 + rand() * 40) * DAY) };
        repo.insertQuestion(q); questions++;
        const used = new Set([asker]);
        for (const body of ans) {
          const o = owners.find((x) => !used.has(x.id) && rand() < 0.3) || owners.find((x) => !used.has(x.id));
          if (!o) break;
          used.add(o.id);
          const a = { id: crypto.randomUUID(), questionId: q.id, userId: o.id, body, ownedDays: o.days, createdAt: iso(rand() * 3 * DAY) };
          repo.insertAnswer(a); answers++;
          const k = Math.floor(rand() * 25);
          for (let i = 0; i < k; i++) { const u = pick(); if (u !== o.id) repo.setVote('answer', a.id, u, true); }
        }
      }
    }
  });
  return { votes, comments, likes, questions, answers, profiles: profileIds.length, follows };
}

module.exports = { createSocial, seedSocial, cleanText, ownedLabel, SocialError, MIN_ANSWER_DAYS, FEED_MAX, FEED_PAGE };
