'use strict';
// The cookies were renamed from tyl_* (the app's old name, Two Years Later) to verity_*.
// Nobody is signed out by it, and a browser keeps its reader id: the old cookie is swapped for
// the new one on the next visit.
const test = require('node:test');
const assert = require('node:assert');
const { start } = require('./helpers');

test('someone signed in under the old cookie stays signed in and moves to the new name', async (t) => {
  const s = await start();
  t.after(() => s.app.close());
  const c = s.client();
  await c.signIn('old@example.com');
  const token = c.jar.get('verity_session');
  assert.ok(token, 'new sign-ins get verity_session');

  // A browser from before the rename: same session, under the old name.
  c.jar.clear();
  c.jar.set('tyl_session', token);
  const me = await c.get('/auth/me');
  assert.strictEqual(me.status, 200);
  assert.strictEqual(me.body.user && me.body.user.email, 'old@example.com', 'still signed in');
  assert.strictEqual(c.jar.get('verity_session'), token, 'moved to the new name');
  assert.ok(!c.jar.has('tyl_session'), 'old cookie removed');

  // Signing out clears both names and ends the session.
  c.jar.set('tyl_session', token);
  const out = await c.post('/auth/logout', {});
  assert.strictEqual(out.status, 200);
  assert.match(out.setCookie, /verity_session=;.*Max-Age=0/);
  assert.match(out.setCookie, /tyl_session=;.*Max-Age=0/);
  c.jar.set('verity_session', token);
  assert.strictEqual((await c.get('/auth/me')).body.user, null, 'session is over');
});

test("a browser's reader id carries over from tyl_v to verity_v", async (t) => {
  const s = await start();
  t.after(() => s.app.close());
  const anon = s.client();
  const id = 'abcdefghijklmnop1234';
  anon.jar.set('tyl_v', id);
  await anon.get('/products/sitwell-ergo');
  assert.strictEqual(anon.jar.get('verity_v'), id, 'same id, new name');
  assert.ok(!anon.jar.has('tyl_v'));
});
