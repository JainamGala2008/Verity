// Sends sign-in codes. Resend or Postmark through their HTTP APIs (no libraries).
// With no provider set, codes are printed in the server console (local use only).

function consoleSender(log = console.log) {
  return async (email, code) => {
    log(`\n  Sign-in code for ${email}: ${code}  (expires in 10 minutes; email sending isn't set up yet)\n`);
  };
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function message(code) {
  const subject = `${code} is your Verity code`;
  const text = [
    `Your sign-in code is ${code}`,
    '',
    'It works for 10 minutes. If you didn\'t ask for it, you can ignore this email: nobody can sign in without the code.',
    '',
    'Verity',
  ].join('\n');
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;color:#1d1b16;line-height:1.5">
<p>Your sign-in code is</p>
<p style="font-size:28px;font-weight:700;letter-spacing:4px;margin:8px 0 16px">${esc(code)}</p>
<p style="color:#6b6458">It works for 10 minutes. If you didn't ask for it, you can ignore this email: nobody can sign in without the code.</p>
<p style="color:#6b6458">Verity</p>
</body></html>`;
  return { subject, text, html };
}

const PROVIDERS = {
  resend: ({ apiKey, from }, to, m) => ({
    url: 'https://api.resend.com/emails',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: { from, to: [to], subject: m.subject, text: m.text, html: m.html },
  }),
  postmark: ({ apiKey, from }, to, m) => ({
    url: 'https://api.postmarkapp.com/email',
    headers: { 'X-Postmark-Server-Token': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: { From: from, To: to, Subject: m.subject, TextBody: m.text, HtmlBody: m.html, MessageStream: 'outbound' },
  }),
};

function apiSender(emailCfg, { fetchImpl = fetch } = {}) {
  const build = PROVIDERS[emailCfg.provider];
  if (!build) throw new Error(`Unknown email provider: ${emailCfg.provider}`);
  return async (to, code) => {
    const req = build(emailCfg, to, message(code));
    const res = await fetchImpl(req.url, {
      method: 'POST',
      headers: req.headers,
      body: JSON.stringify(req.body),
      signal: AbortSignal.timeout(10000),
    });
    if (res.status < 200 || res.status >= 300) {
      let detail = '';
      try { detail = (await res.text()).slice(0, 200); } catch { /* ignore */ }
      throw new Error(`${emailCfg.provider} refused the email (${res.status}) ${detail}`);
    }
  };
}

function createSender(emailCfg, { log = console.log, fetchImpl } = {}) {
  return emailCfg && emailCfg.provider ? apiSender(emailCfg, { fetchImpl }) : consoleSender(log);
}

module.exports = { createSender, consoleSender, apiSender, message };
