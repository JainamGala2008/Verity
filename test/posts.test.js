// Longer posts: a title and write-up on a check-in note, photos and a video, who can add them,
// who can see them, and the detailed sample posts with their drawn photos and recorded clips.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { start, daysAgo } = require('./helpers');

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const VIDEO = `data:video/webm;base64,${Buffer.from('fake webm bytes for the test').toString('base64')}`;
const answer = { checkpoint: '1y', usage: 'daily', problem: 'none', rebuy: 'yes', valueToday: 15000 };

async function ownerWithCheckin(s, email, extra = {}) {
  const c = s.client();
  await c.signIn(email);
  const item = (await c.post('/items', { productId: 'sitwell-ergo', pricePaid: 21000, purchasedAt: daysAgo(400) })).body.id;
  const r = await c.post(`/items/${item}/checkins`, { ...answer, note: `Solid chair (${email.split('@')[0]})`, ...extra });
  return { c, item, checkin: r.body.id, status: r.status };
}

test('an owner turns a note into a full post with a title, write-up, photos and a video', async () => {
  const s = await start(undefined, { newAccountDays: 0 });
  try {
    const story = 'Two years of nine-hour days.\n\nThe mesh still looks new and the tilt works.';
    const { c, checkin, status } = await ownerWithCheckin(s, 'p1@example.com', { title: 'Two years in my chair', story });
    assert.equal(status, 201);

    const img = await c.post(`/checkins/${checkin}/media`, { kind: 'image', data: PNG, caption: 'At my desk', width: 1, height: 1 });
    assert.equal(img.status, 201);
    const vid = await c.post(`/checkins/${checkin}/media`, { kind: 'video', data: VIDEO, poster: PNG });
    assert.equal(vid.status, 201);
    assert.equal((await c.post(`/checkins/${checkin}/media`, { kind: 'video', data: VIDEO })).status, 400, 'one video per post');
    for (let i = 0; i < 3; i++) await c.post(`/checkins/${checkin}/media`, { kind: 'image', data: PNG });
    assert.match((await c.post(`/checkins/${checkin}/media`, { kind: 'image', data: PNG })).body.error, /4 photos/);
    assert.equal((await c.post(`/checkins/${checkin}/media`, { kind: 'image', data: 'data:image/gif;base64,R0lGOD' })).status, 400, 'only JPEG, PNG or WebP');

    const anon = s.client();
    const post = (await anon.get('/talk/sitwell-ergo')).body.notes.find((n) => n.id === checkin);
    assert.equal(post.title, 'Two years in my chair');
    assert.equal(post.story, story, 'paragraphs kept');
    assert.equal(post.media.length, 5);
    assert.equal(post.media[0].caption, 'At my desk');
    const video = post.media.find((m) => m.kind === 'video');
    assert.match(video.url, /^\/api\/media\//);
    assert.match(video.poster, /\/poster$/);

    // Visible to anyone the post is visible to; videos can seek.
    const base = `http://127.0.0.1:${s.app.server.address().port}`;
    const got = await fetch(base + video.url, { headers: { Range: 'bytes=0-3' } });
    assert.equal(got.status, 206);
    assert.equal(got.headers.get('content-type'), 'video/webm');
    assert.equal((await got.arrayBuffer()).byteLength, 4);
    assert.equal((await fetch(base + video.poster)).headers.get('content-type'), 'image/png');

    // Turning notes off hides the media too.
    await c.post('/settings', { privacy: { shareNotes: false } });
    assert.equal((await fetch(base + video.url)).status, 404);
    const cookie = [...c.jar].map(([k, v]) => `${k}=${v}`).join('; ');
    assert.equal((await fetch(base + video.url, { headers: { Cookie: cookie } })).status, 200, 'the owner still sees it');
    await c.post('/settings', { privacy: { shareNotes: true } });

    // Edit the write-up; links are refused.
    assert.equal((await c.post(`/checkins/${checkin}/story`, { title: 'New title', story: 'Long enough to count as a post here.' })).status, 200);
    assert.equal((await c.post(`/checkins/${checkin}/story`, { story: 'Buy it cheaper at bestchairs.com instead of here.' })).status, 400);

    // Only the owner can add to or delete from a post.
    const other = s.client(); await other.signIn('p2@example.com');
    assert.equal((await other.post(`/checkins/${checkin}/media`, { kind: 'image', data: PNG })).status, 404);
    assert.equal((await other.del(`/media/${img.body.id}`)).status, 404);
    assert.equal((await c.del(`/media/${img.body.id}`)).status, 200);
    assert.equal((await fetch(base + `/api/media/${img.body.id}`)).status, 404);

    // The download includes the post's media; deleting the account removes the files.
    const exp = (await c.get('/export')).body;
    assert.equal(exp.postMedia.length, 4);
    assert.ok(exp.postMedia.every((m) => m.data && m.data.startsWith('data:')));
    const dir = path.join(s.dataDir, 'media');
    const before = fs.readdirSync(dir).length;
    await c.post('/account/delete', { confirm: 'p1@example.com' });
    assert.equal(fs.readdirSync(dir).length, before - 1);
  } finally { s.app.close(); }
});

test('posts need a note, and only grow for a week after answering', async () => {
  const s = await start(undefined, { newAccountDays: 0 });
  try {
    const c = s.client(); await c.signIn('p3@example.com');
    const item = (await c.post('/items', { productId: 'sitwell-ergo', pricePaid: 21000, purchasedAt: daysAgo(400) })).body.id;
    const id = (await c.post(`/items/${item}/checkins`, { ...answer, title: 'Ignored without a note', story: 'Also ignored because there is no note.' })).body.id;
    assert.match((await c.post(`/checkins/${id}/media`, { kind: 'image', data: PNG })).body.error, /short note/);
    s.app.repo.sql.prepare('UPDATE checkins SET note = ?, created_at = ? WHERE id = ?').run('Fine', new Date(Date.now() - 8 * 864e5).toISOString(), id);
    assert.match((await c.post(`/checkins/${id}/media`, { kind: 'image', data: PNG })).body.error, /7 days/);
  } finally { s.app.close(); }
});

test('sample data: detailed posts by sample reviewers, with drawn photos and recorded videos', async () => {
  const s = await start(undefined, { newAccountDays: 0 });
  try {
    const anon = s.client();
    const feed = (await anon.get('/feed?sort=top')).body.posts;
    const rich = feed.filter((p) => p.title && p.story && p.media.length);
    assert.ok(rich.length >= 8, `the top of the feed is mostly detailed posts (${rich.length})`);
    const all = s.app.repo.sql.prepare('SELECT count(*) n FROM checkins WHERE story IS NOT NULL').get().n;
    assert.equal(all, require('../lib/sample-stories').STORIES.length, 'every sample post made it in');
    assert.ok(rich.every((p) => p.author && p.author.handle), 'written by public sample reviewers');
    assert.ok(rich.every((p) => p.story.length > 500));
    const files = new Set();
    for (const p of rich) for (const m of p.media) { files.add(m.url); if (m.poster) files.add(m.poster); }
    assert.ok([...files].some((f) => f.endsWith('.webm')), 'videos are included');
    const base = `http://127.0.0.1:${s.app.server.address().port}`;
    for (const f of files) {
      assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', f)), `${f} ships with the app`);
      const r = await fetch(base + f, { headers: { Range: 'bytes=0-9' } });
      assert.equal(r.status, 206, f);
    }
    const thread = (await anon.get(`/notes/${rich[0].id}`)).body;
    assert.ok(thread.comments.length >= 2);
    assert.ok(thread.comments.some((cm) => cm.replies.some((r) => r.byAuthor)), 'the author answers in the comments');
  } finally { s.app.close(); }
});
