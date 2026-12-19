// Demo mode: the sign-in code is shown on screen so people trying the demo can sign in.
const test = require('node:test');
const assert = require('node:assert');
const { start } = require('./helpers');

test('in demo mode the code comes back to the screen and signs you in', async () => {
  const s = await start(undefined, { showCodes: true, demo: true });
  try {
    const st = await s.post('/auth/start', { email: 'Judge@Example.com' });
    assert.equal(st.status, 200);
    assert.match(st.body.demoCode, /^\d{6}$/);
    assert.equal(st.body.demoCode, s.codes.get('judge@example.com'));
    const v = await s.post('/auth/verify', { email: 'judge@example.com', code: st.body.demoCode });
    assert.equal(v.status, 200);
    assert.equal(v.body.user.email, 'judge@example.com');
  } finally {
    await s.app.close();
  }
});

test('with sample data off the code is never shown, even if asked for', async () => {
  const s = await start(undefined, { showCodes: true, demo: false });
  try {
    const st = await s.post('/auth/start', { email: 'ana@example.com' });
    assert.deepEqual(st.body, { sent: true, email: 'ana@example.com' });
  } finally {
    await s.app.close();
  }
});

test('when codes are really delivered, they are not shown', async () => {
  const s = await start(); // a sender is plugged in, as with a real email service
  try {
    const st = await s.post('/auth/start', { email: 'ana@example.com' });
    assert.equal(st.body.demoCode, undefined);
  } finally {
    await s.app.close();
  }
});
