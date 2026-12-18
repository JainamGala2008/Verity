// In a GitHub Codespace the app is reached through GitHub's forwarded address; writes from it work,
// and writes from any other site are still refused.
const test = require('node:test');
const assert = require('node:assert');
const { start } = require('./helpers');

test('a Codespace accepts its own forwarded address and nothing else', async () => {
  process.env.CODESPACE_NAME = 'demo-space';
  process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN = 'app.github.dev';
  const s = await start();
  try {
    const port = s.app.server.address().port;
    const post = (origin) => fetch(`${s.origin}/api/auth/start`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify({ email: 'cs@example.com' }) });
    assert.equal((await post(`https://demo-space-${port}.app.github.dev`)).status, 200);
    assert.equal((await post(`https://other-space-${port}.app.github.dev`)).status, 403);
    assert.equal((await post('https://evil.example')).status, 403);
  } finally {
    s.app.close();
    delete process.env.CODESPACE_NAME;
    delete process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN;
  }
});
