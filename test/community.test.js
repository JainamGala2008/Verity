// The comment section (threads, sides, likes), public reviewer profiles and followers,
// and the real products in the sample data.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { start, daysAgo } = require('./helpers');

const answer = { checkpoint: '1y', usage: 'daily', problem: 'none', rebuy: 'yes', valueToday: 15000 };
async function owner(s, email, days = 400) {
  const c = s.client();
  await c.signIn(email);
  const item = (await c.post('/items', { productId: 'sitwell-ergo', pricePaid: 21000, purchasedAt: daysAgo(days) })).body.id;
  await c.post(`/items/${item}/checkins`, { ...answer, note: `Comfortable all year (${email.split('@')[0]})` });
  return c;
}
const myNote = async (c, email) => (await c.get('/talk/sitwell-ergo')).body.notes.find((n) => n.text.includes(`(${email.split('@')[0]})`));

test('comments: one level of replies, a side only on top-level comments, likes but not your own', async () => {
  const s = await start(undefined, { newAccountDays: 0 });
  try {
    const writer = await owner(s, 'cw@example.com');
    const note = await myNote(writer, 'cw@example.com');
    const a = s.client(); await a.signIn('a@example.com');
    const b = s.client(); await b.signIn('b@example.com');

    const top = (await a.post(`/notes/${note.id}/replies`, { text: 'Mine wobbles a bit.', stance: 'disagree' })).body.id;
    const r1 = (await b.post(`/notes/${note.id}/replies`, { text: 'Tighten the base screws.', parentId: top, stance: 'agree' })).body.id;
    // Replying to a reply lands under the same top-level comment.
    await writer.post(`/notes/${note.id}/replies`, { text: 'Thanks, will try.', parentId: r1 });
    await b.post(`/notes/${note.id}/replies`, { text: 'Agree with the note.', stance: 'agree' });

    const t = (await s.client().get(`/notes/${note.id}`)).body;
    assert.equal(t.total, 4);
    assert.equal(t.comments.length, 2);
    const first = t.comments.find((c) => c.id === top);
    assert.equal(first.stance, 'disagree');
    assert.deepEqual(first.replies.map((r) => r.text), ['Tighten the base screws.', 'Thanks, will try.']);
    assert.equal(first.replies[0].stance, null, 'replies do not take a side');
    assert.equal(first.replies[1].byAuthor, true);
    assert.deepEqual(t.debate, { agree: 1, disagree: 1 });

    // A comment from another note can't be the parent.
    const other = await owner(s, 'cw2@example.com');
    const note2 = await myNote(other, 'cw2@example.com');
    assert.equal((await a.post(`/notes/${note2.id}/replies`, { text: 'Hello there', parentId: top })).status, 404);

    // Likes: signed in, once per person, never your own.
    assert.equal((await s.client().post(`/comments/${top}/like`, { on: true })).status, 401);
    assert.equal((await a.post(`/comments/${top}/like`, { on: true })).status, 400);
    assert.equal((await b.post(`/comments/${top}/like`, { on: true })).body.likes, 1);
    assert.equal((await b.post(`/comments/${top}/like`, { on: true })).body.likes, 1);
    const seen = (await b.get(`/notes/${note.id}`)).body.comments.find((c) => c.id === top);
    assert.equal(seen.liked, true);
    assert.equal(seen.likes, 1);
    // The feed shows the most-liked comment as a preview.
    const feed = (await s.client().get('/feed?sort=new')).body.posts.find((p) => p.id === note.id);
    assert.equal(feed.topComment.text, 'Mine wobbles a bit.');
    // Deleting a comment takes its replies with it.
    assert.equal((await a.del(`/replies/${top}`)).status, 200);
    assert.equal((await s.client().get(`/notes/${note.id}`)).body.total, 1);
  } finally { s.app.close(); }
});

test('profiles are off by default; turned on they show a name, can be followed, and fill a Following feed', async () => {
  const s = await start(undefined, { newAccountDays: 0 });
  try {
    const writer = await owner(s, 'pw@example.com');
    const note = await myNote(writer, 'pw@example.com');
    assert.equal(note.author, null, 'anonymous until they choose otherwise');

    // Usernames are checked.
    assert.equal((await writer.post('/profile', { public: true })).status, 400);
    assert.equal((await writer.post('/profile', { public: true, handle: 'a b' })).status, 400);
    assert.equal((await writer.post('/profile', { public: true, handle: 'admin' })).status, 400);
    assert.equal((await writer.post('/profile', { public: true, handle: 'chair_fan', bio: 'see www.shop.com' })).status, 400);
    const ok = await writer.post('/profile', { public: true, handle: 'Chair_Fan', name: 'Asha', bio: 'Chairs, mostly.' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.handle, 'Chair_Fan');
    const rival = s.client(); await rival.signIn('rival@example.com');
    assert.equal((await rival.post('/profile', { public: true, handle: 'chair_fan' })).status, 409, 'usernames are unique, any case');

    const prof = (await s.client().get('/u/chair_fan')).body;
    assert.equal(prof.name, 'Asha');
    assert.equal(prof.stats.notes, 1);
    assert.ok(!JSON.stringify(prof).includes('@example.com'), 'no emails');
    assert.equal((await s.client().get('/talk/sitwell-ergo')).body.notes.find((n) => n.id === note.id).author.handle, 'Chair_Fan');

    // Following.
    const fan = s.client(); await fan.signIn('fan@example.com');
    assert.equal((await fan.get('/feed?sort=following')).body.posts.length, 0);
    assert.equal((await s.client().get('/feed?sort=following')).body.needsSignIn, true);
    assert.equal((await writer.post('/u/chair_fan/follow', { on: true })).status, 400, "can't follow yourself");
    assert.equal((await fan.post('/u/chair_fan/follow', { on: true })).body.followers, 1);
    assert.equal((await fan.post('/u/chair_fan/follow', { on: true })).body.followers, 1, 'once per person');
    const following = (await fan.get('/feed?sort=following')).body.posts;
    assert.ok(following.length >= 1 && following.every((p) => p.author && p.author.handle === 'Chair_Fan'));
    assert.equal((await fan.get('/u/chair_fan')).body.following, true);

    // Going anonymous again: the profile disappears and notes lose the name.
    await writer.post('/profile', { public: false, handle: 'Chair_Fan' });
    assert.equal((await s.client().get('/u/chair_fan')).status, 404);
    assert.equal((await s.client().get('/talk/sitwell-ergo')).body.notes.find((n) => n.id === note.id).author, null);
    assert.equal((await fan.get('/feed?sort=following')).body.posts.length, 0);

    // Deleting the account removes the follow too, and it's in the download before that.
    await writer.post('/profile', { public: true, handle: 'Chair_Fan' });
    const ex = (await fan.get('/export')).body;
    assert.deepEqual(ex.follows.map((f) => f.handle), ['Chair_Fan']);
    assert.equal((await fan.post('/account/delete', { confirm: 'fan@example.com' })).status, 200);
    assert.equal((await s.client().get('/u/chair_fan')).body.stats.followers, 0);
  } finally { s.app.close(); }
});

test('sample data: real products carry their sources, sample reviewers and debates exist', async () => {
  const s = await start(undefined, { newAccountDays: 0 });
  try {
    const anon = s.client();
    const card = (await anon.get('/products/macbook-pro-13-2019')).body;
    assert.equal(card.info.real, true);
    assert.ok(card.info.sources.length >= 2 && card.info.sources.every((x) => x.url.startsWith('https://')));
    assert.match(card.info.illustrative, /simulated/);
    assert.equal((await anon.get('/products/sitwell-ergo')).body.info, null, 'invented products have no sources');
    const reviewers = (await anon.get('/reviewers')).body.reviewers;
    assert.ok(reviewers.length >= 5);
    assert.ok(reviewers[0].followers >= reviewers[reviewers.length - 1].followers);
    const notes = (await anon.get('/talk/macbook-pro-13-2019')).body.notes;
    const threads = await Promise.all(notes.map((n) => anon.get(`/notes/${n.id}`)));
    assert.ok(threads.some((t) => t.body.debate.agree > 0 && t.body.debate.disagree > 0), 'a real debate');
  } finally { s.app.close(); }
});

test('changing the sample data replaces only the sample, never real accounts', async () => {
  const s = await start(undefined, { newAccountDays: 0 });
  const dir = s.dataDir;
  const me = await owner(s, 'keep@example.com');
  const before = (await me.get('/me')).body.items.length;
  s.app.repo.setMeta('demoVersion', 'old');
  await s.app.close();
  const again = await start(dir, { newAccountDays: 0 });
  try {
    const c = again.client(); await c.signIn('keep@example.com');
    assert.equal((await c.get('/me')).body.items.length, before);
    assert.equal((await c.get('/products')).body.length, 20, 'no duplicates');
    assert.ok((await c.get('/reviewers')).body.reviewers.length >= 5);
    assert.ok(fs.existsSync(path.join(dir, 'app.db')));
  } finally { again.app.close(); }
});
