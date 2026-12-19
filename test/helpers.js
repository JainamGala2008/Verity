// Starts a real server on a random port with a temporary data folder, and gives
// a small client that behaves like the app's own pages (same Origin, keeps its cookie).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../server');

const DAY = 86400000;
const { makeTmp } = require('./tmp');
const tmpDir = () => makeTmp('verity-srv-');
const daysAgo = (d) => new Date(Date.now() - d * DAY).toISOString().slice(0, 10);

async function start(dataDir = tmpDir(), opts = {}) {
  const codes = new Map(); // email -> last code "sent"
  const app = createApp({ dataDir, log: () => {}, sendCode: async (email, code) => { codes.set(email, code); }, ...opts });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${app.server.address().port}`;

  function client({ headers: extra = {} } = {}) {
    const jar = new Map(); // cookie name -> value, like a browser keeps them
    const call = async (method, p, body, headers = {}) => {
      const h = { ...(method === 'GET' ? {} : { 'Content-Type': 'application/json', Origin: origin }), ...(jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}), ...extra, ...headers };
      const res = await fetch(origin + '/api' + p, { method, headers: h, body: method === 'GET' ? undefined : JSON.stringify(body || {}) });
      const sets = res.headers.getSetCookie();
      for (const set of sets) {
        const [k, ...rest] = set.split(';')[0].split('=');
        const v = rest.join('=');
        if (!v || /Max-Age=0/.test(set)) jar.delete(k); else jar.set(k, v);
      }
      return { status: res.status, body: await res.json(), setCookie: sets.join('\n') };
    };
    const c = {
      get: (p, h) => call('GET', p, null, h),
      post: (p, b, h) => call('POST', p, b, h),
      del: (p, h) => call('DELETE', p, null, h),
      jar,
      set cookie(v) { jar.clear(); const [k, ...rest] = v.split('='); jar.set(k, rest.join('=')); },
      async signIn(email) {
        const s = await c.post('/auth/start', { email });
        if (s.status !== 200) throw new Error(`start failed: ${JSON.stringify(s.body)}`);
        const v = await c.post('/auth/verify', { email, code: codes.get(email.toLowerCase()) });
        if (v.status !== 200) throw new Error(`verify failed: ${JSON.stringify(v.body)}`);
        return v.body;
      },
    };
    return c;
  }

  // A signed-in client by default, so existing tests read like before.
  const main = client();
  return { app, dataDir, origin, codes, client, ...main, get: main.get, post: main.post, del: main.del, signIn: main.signIn };
}

module.exports = { start, tmpDir, daysAgo, DAY };
