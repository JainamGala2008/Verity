// Owners talking: the feed, helpful votes, replies, "Ask an owner", reports, and that all of it
// follows the account rules (download, delete).
const test = require('node:test');
const assert = require('node:assert');
const { start, daysAgo } = require('./helpers');
const { FEED_MAX, cleanText } = require('../lib/social');

const answer = { checkpoint: '1y', usage: 'daily', problem: 'none', rebuy: 'yes', valueToday: 15000, note: 'Two weeks in a row of long days and my back is fine.' };

// A signed-in owner of the chair (bought `days` ago) who answered the 1-year check-in with a note.
async function owner(s, email, days = 400) {
  const c = s.client();
  await c.signIn(email);
  const item = (await c.post('/items', { productId: 'sitwell-ergo', pricePaid: 21000, purchasedAt: daysAgo(days) })).body.id;
  if (days >= 365) assert.equal((await c.post(`/items/${item}/checkins`, { ...answer, checkpoint: days >= 730 ? '2y' : '1y', note: `${answer.note} (${email.split("@")[0]})` })).status, 201);
  return c;
}
const myNote = async (c, email) => (await c.get('/talk/sitwell-ergo')).body.notes.find((n) => n.text.includes(`(${email.split("@")[0]})`));

test('the feed is open to everyone, ordered by helpful votes, and it ends', async () => {
  const s = await start(undefined, { newAccountDays: 0 });
  try {
    const anon = s.client();
    const first = await anon.get('/feed');
    assert.equal(first.status, 200);
    assert.ok(first.body.posts.length > 0);
    for (let k = 1; k < first.body.posts.length; k++) assert.ok(first.body.posts[k - 1].helpful >= first.body.posts[k].helpful, 'most helpful first');
    // Walk to the end: it stops, at FEED_MAX at most, with no repeats.
    const seen = new Set();
    let offset = 0, end = false, pages = 0;
    while (!end && pages++ < 20) {
      const r = (await anon.get(`/feed?offset=${offset}`)).body;
      for (const p of r.posts) { assert.ok(!seen.has(p.id)); seen.add(p.id); }
      end = r.end; offset = r.next;
    }
    assert.ok(end);
    assert.ok(seen.size <= FEED_MAX);
    // Category filter and newest-first both work.
    const beds = (await anon.get('/feed?category=mattress')).body.posts;
    assert.ok(beds.length && beds.every((p) => p.categoryId === 'mattress'));
    const fresh = (await anon.get('/feed?sort=new')).body.posts;
    for (let k = 1; k < fresh.length; k++) assert.ok(fresh[k - 1].createdAt >= fresh[k].createdAt);
  } finally { s.app.close(); }
});

test('helpful votes: sign in first, one per person, never on your own note', async () => {
  const s = await start(undefined, { newAccountDays: 0 });
  try {
    const writer = await owner(s, 'writer@example.com');
    const note = await myNote(writer, 'writer@example.com');
    assert.ok(note, 'the note is public');
    assert.equal(note.helpful, 0);

    assert.equal((await s.client().post('/vote', { type: 'note', id: note.id })).status, 401);
    assert.equal((await writer.post('/vote', { type: 'note', id: note.id })).status, 400);

    const reader = s.client();
    await reader.signIn('reader@example.com');
    assert.equal((await reader.post('/vote', { type: 'note', id: note.id, on: true })).body.helpful, 1);
    assert.equal((await reader.post('/vote', { type: 'note', id: note.id, on: true })).body.helpful, 1, 'voting twice still counts once');
    assert.equal((await reader.get(`/notes/${note.id}`)).body.post.voted, true);
    assert.equal((await reader.post('/vote', { type: 'note', id: note.id, on: false })).body.helpful, 0);
  } finally { s.app.close(); }
});

test('replies show owner or shopper, never a name, refuse links, and can be deleted by their writer', async () => {
  const s = await start(undefined, { newAccountDays: 0 });
  try {
    const writer = await owner(s, 'w2@example.com');
    const note = await myNote(writer, 'w2@example.com');
    const shopper = s.client();
    await shopper.signIn('shopper@example.com');
    const other = await owner(s, 'o2@example.com', 800);

    assert.equal((await shopper.post(`/notes/${note.id}/replies`, { text: 'Did it squeak?' })).status, 201);
    assert.equal((await other.post(`/notes/${note.id}/replies`, { text: 'Mine is the same at 2 years.' })).status, 201);
    assert.equal((await writer.post(`/notes/${note.id}/replies`, { text: 'No squeak so far.' })).status, 201);
    const bad = await shopper.post(`/notes/${note.id}/replies`, { text: 'Cheaper at www.example-shop.com' });
    assert.equal(bad.status, 400);
    assert.match(bad.body.error, /Links/);

    const thread = (await s.client().get(`/notes/${note.id}`)).body;
    assert.deepEqual(thread.comments.map((r) => r.who.name), ['Shopper', 'Owner, 2+ years', 'Owner, 1 year']);
    assert.equal(thread.comments[2].byAuthor, true);
    assert.ok(!JSON.stringify(thread).includes('@example.com'), 'no emails anywhere');
    assert.equal(thread.post.replies, 3);

    // Only the writer can delete a reply.
    const mine = (await shopper.get(`/notes/${note.id}`)).body.comments.find((r) => r.yours);
    assert.equal((await other.del(`/replies/${mine.id}`)).status, 404);
    assert.equal((await shopper.del(`/replies/${mine.id}`)).status, 200);
    assert.equal((await s.client().get(`/notes/${note.id}`)).body.comments.length, 2);

    // The writer sees replies in their inbox (not their own).
    const inbox = (await writer.get('/inbox')).body;
    assert.deepEqual(inbox.replies.map((r) => r.text), ['Mine is the same at 2 years.']);
  } finally { s.app.close(); }
});

test('ask an owner: only people who have owned it 3+ months can answer, once each', async () => {
  const s = await start(undefined, { newAccountDays: 0 });
  try {
    const asker = s.client();
    await asker.signIn('asker@example.com');
    assert.equal((await asker.post('/talk/sitwell-ergo/questions', { text: 'short' })).status, 400);
    const q = (await asker.post('/talk/sitwell-ergo/questions', { text: 'Does the seat foam flatten after a year?' })).body.id;

    const shopper = s.client();
    await shopper.signIn('nonowner@example.com');
    assert.equal((await shopper.post(`/questions/${q}/answers`, { text: 'No idea' })).status, 403);
    const newOwner = await owner(s, 'new@example.com', 30);
    const r = await newOwner.post(`/questions/${q}/answers`, { text: 'Seems fine' });
    assert.equal(r.status, 403);
    assert.match(r.body.error, /3 months/);
    assert.equal((await asker.post(`/questions/${q}/answers`, { text: 'answering myself' })).status, 400);

    const old = await owner(s, 'old@example.com', 500);
    // It waits in the owner's inbox…
    assert.ok((await old.get('/inbox')).body.toAnswer.some((x) => x.id === q));
    assert.equal((await old.post(`/questions/${q}/answers`, { text: 'A little, around month 10. Still comfortable.' })).status, 201);
    assert.equal((await old.post(`/questions/${q}/answers`, { text: 'again' })).status, 409);
    // …and leaves it once answered.
    assert.ok(!(await old.get('/inbox')).body.toAnswer.some((x) => x.id === q));

    const talk = (await s.client().get('/talk/sitwell-ergo')).body;
    const shown = talk.questions.find((x) => x.id === q);
    assert.equal(shown.answers.length, 1);
    assert.equal(shown.answers[0].who, 'Owner, 1 year');
    // The asker sees the answer.
    const mine = (await asker.get('/inbox')).body.myQuestions.find((x) => x.id === q);
    assert.equal(mine.answers[0].text, 'A little, around month 10. Still comfortable.');
    // Votes on answers: one per person, not your own.
    const aId = shown.answers[0].id;
    assert.equal((await old.post('/vote', { type: 'answer', id: aId })).status, 400);
    assert.equal((await asker.post('/vote', { type: 'answer', id: aId })).body.helpful, 1);
  } finally { s.app.close(); }
});

test('three reports from different people hide something; the same person counts once', async () => {
  const s = await start(undefined, { newAccountDays: 0 });
  try {
    const writer = await owner(s, 'r@example.com');
    const note = await myNote(writer, 'r@example.com');
    const troll = s.client();
    await troll.signIn('troll@example.com');
    await troll.post(`/notes/${note.id}/replies`, { text: 'Buy the other one instead, trust me' });
    const reply = (await s.client().get(`/notes/${note.id}`)).body.comments[0];
    const reporters = [];
    for (const e of ['a@example.com', 'b@example.com', 'c@example.com']) { const c = s.client(); await c.signIn(e); reporters.push(c); }
    await reporters[0].post('/report', { type: 'reply', id: reply.id });
    await reporters[0].post('/report', { type: 'reply', id: reply.id });
    await reporters[1].post('/report', { type: 'reply', id: reply.id });
    assert.equal((await s.client().get(`/notes/${note.id}`)).body.comments.length, 1, 'two people: still shown');
    await reporters[2].post('/report', { type: 'reply', id: reply.id });
    assert.equal((await s.client().get(`/notes/${note.id}`)).body.comments.length, 0, 'three people: hidden');
  } finally { s.app.close(); }
});

test('your votes, replies, questions and answers are in your download and go when you delete the account', async () => {
  const s = await start(undefined, { newAccountDays: 0 });
  try {
    const writer = await owner(s, 'keep@example.com', 600);
    const note = await myNote(writer, 'keep@example.com');
    const me = await owner(s, 'leaver@example.com', 500);
    await me.post('/vote', { type: 'note', id: note.id });
    await me.post(`/notes/${note.id}/replies`, { text: 'Same experience here.' });
    const q = (await me.post('/talk/sitwell-ergo/questions', { text: 'How long did the warranty claim take?' })).body.id;
    await writer.post(`/questions/${q}/answers`, { text: 'About a week.' });
    const otherQ = (await writer.post('/talk/sitwell-ergo/questions', { text: 'Anyone replaced the armrest pads?' })).body.id;
    await me.post(`/questions/${otherQ}/answers`, { text: 'Yes, the brand sells them.' });
    const myNoteId = (await myNote(me, 'leaver@example.com')).id;
    await writer.post('/vote', { type: 'note', id: myNoteId });

    const ex = (await me.get('/export')).body;
    assert.equal(ex.helpfulVotes.length, 1);
    assert.equal(ex.replies[0].body, 'Same experience here.');
    assert.equal(ex.questions[0].text, 'How long did the warranty claim take?');
    assert.equal(ex.answers[0].body, 'Yes, the brand sells them.');

    assert.equal((await me.post('/account/delete', { confirm: 'leaver@example.com' })).status, 200);
    const anon = s.client();
    assert.equal((await anon.get(`/notes/${note.id}`)).body.post.helpful, 0);
    assert.equal((await anon.get(`/notes/${note.id}`)).body.comments.length, 0);
    const talk = (await anon.get('/talk/sitwell-ergo')).body;
    assert.ok(!talk.questions.some((x) => x.id === q), 'their question is gone (with its answers)');
    assert.equal(talk.questions.find((x) => x.id === otherQ).answers.length, 0, 'their answer is gone');
    const left = s.app.repo.sql.prepare("SELECT (SELECT count(*) FROM votes WHERE target_id = ?) AS v, (SELECT count(*) FROM reports) AS r").get(myNoteId);
    assert.equal(left.v, 0, 'votes on their deleted note are gone too');
  } finally { s.app.close(); }
});

test('text rules: trimmed, limited, and no links', () => {
  assert.equal(cleanText('  hello there \u0007 '), 'hello there');
  assert.throws(() => cleanText('a'), /too short/);
  assert.throws(() => cleanText('x'.repeat(501)), /too long/);
  for (const t of ['see https://x.y', 'go to www.shop', 'try mystore.in now']) assert.throws(() => cleanText(t), /Links/);
  assert.equal(cleanText('It lasted 2.5 years, then the motor died.'), 'It lasted 2.5 years, then the motor died.');
});
