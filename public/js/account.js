'use strict';
// Verity front end: the privacy page and deleting your account.
// The page loads public/js/*.js in order as plain scripts (see index.html); they share one global scope.

// ---------- Privacy ----------
// Keep this in step with what the server actually does (server.js, lib/db.js).
function viewPrivacy() {
  const days = S.meta.backupDays || 14;
  $app.innerHTML = `
    <h1>Privacy, in plain words</h1>
    <p class="muted">This app exists to tell shoppers the truth about things. It should be just as straight with you about your data.</p>

    <div class="card">
      <h3>The short version</h3>
      <ul class="small">
        <li>Shoppers only see totals, like "68% still use it". Never your email, and never your answers one by one.</li>
        <li>No ads, no tracking, no analytics, and nothing loaded from other companies' servers.</li>
        <li>Your data is never sold or shared. Brands get nothing special.</li>
        <li>You can download everything, or delete your account and everything in it, at any time.</li>
      </ul>
    </div>

    <div class="card">
      <h3>What's stored</h3>
      <ul class="small">
        <li><b>Your email address</b>, only to sign you in.</li>
        <li><b>The things you add</b>: name, brand, category, price paid, when and where you bought it, warranty and return window, receipt photos, and your optional note to your future self and 1-year prediction.</li>
        <li><b>Your answers</b> at 3 months, 1 year and 2 years, any problems you report, and your optional one-sentence note for shoppers.</li>
        <li><b>Your settings</b>: how often we may ask, and your notification choices.</li>
        <li><b>Where you're signed in</b>: when you signed in and last used the app, and the description each browser gives of itself (its "user agent"), so you can tell your devices apart in your download.</li>
        <li><b>If you turn on notifications</b>: the address your browser's push service gave this device, and your time zone, so nudges never arrive at night.</li>
        <li><b>Sign-in codes</b> are kept only in scrambled form, for 10 minutes, with the network address that asked for them, to stop abuse.</li>
      </ul>
    </div>

    <div class="card">
      <h3>Who sees what</h3>
      <ul class="small">
        <li><b>Shoppers</b> see totals and percentages for each product, across all owners. Your one-sentence note, if you write one, is shown without your name, with only the checkpoint, whether you'd buy again, and whether your purchase was verified.</li>
        <li><b>New accounts</b> count in those totals after a few days. If you own two of the same thing, only one counts.</li>
        <li><b>The email service</b> that sends your sign-in code sees your email address and the code. Nothing else.</li>
        <li><b>Your browser's push service</b> (from Google, Mozilla or Apple) delivers notifications. Their content is encrypted, so the push service can't read it.</li>
        <li><b>Email import</b> reads your order emails on your own device. Only the purchases you tick are sent here, never the emails.</li>
        <li><b>The browser extension</b> sends only the product's name from the shop page you're on, never the page address, and without cookies or your account. Lookups aren't stored.</li>
      </ul>
    </div>

    <div class="card">
      <h3>Cookies</h3>
      <ul class="small">
        <li><b>verity_session</b> keeps you signed in, for 90 days from when you last used the app.</li>
        <li><b>verity_v</b> is a random id for your browser, only so a refresh isn't counted as another reader of a product. Who viewed what is kept for 2 days, then only the total stays.</li>
      </ul>
    </div>

    <div class="card">
      <h3>Your choices</h3>
      <ul class="small">
        <li><b>Download</b>: everything above, as one file, from Settings.</li>
        <li><b>Delete</b>: your account, things, answers, notes, problem reports, receipt photos, sign-ins and notification set-up are removed immediately, and product totals stop counting you. Daily backups are kept for ${days} days in case something goes wrong, so after ${days} days nothing of yours is left anywhere.</li>
        <li><b>Notifications</b> can be turned off in Settings, or in your browser, at any time.</li>
      </ul>
    </div>
    ${S.meta.demo ? '<p class="small muted">The sample products and owners you see are made up, to show how the app works. They aren\'t real people.</p>' : ''}
    ${S.meta.contact ? `<p class="small">Questions about your data: <a href="mailto:${esc(S.meta.contact)}">${esc(S.meta.contact)}</a></p>` : ''}
    <a class="btn secondary" href="${S.user ? '#/settings' : '#/'}">Back</a>`;
}

// ---------- Delete account ----------
async function viewDeleteAccount() {
  const me = await refreshMe();
  const answers = me.items.reduce((n, i) => n + i.checkins.length, 0);
  const things = me.items.length;
  $app.innerHTML = `
    <a href="#/settings" class="back">${icon('back')}Settings</a>
    <h1>Delete my account</h1>
    <div class="card warn">
      <p>This removes, straight away and for good:</p>
      <ul class="small">
        <li>your account (${esc(S.user.email)})</li>
        <li>${things} thing${things === 1 ? '' : 's'} you've added, with receipt photos</li>
        <li>${esc(answers)} check-in answer${answers === 1 ? '' : 's'}, your notes and problem reports</li>
        <li>your sign-ins on every device, and your notification set-up</li>
      </ul>
      <p class="small mb0">Product totals will stop counting you. This can't be undone. You might want to <a href="/api/export" download>download your data</a> first.</p>
    </div>
    <form class="card" id="f-del" novalidate>
      <label class="field"><span>Type your email to confirm</span>
      <input id="confirm" type="email" autocomplete="off" placeholder="${esc(S.user.email)}"></label>
      <p class="small error" id="err" role="alert"></p>
      <button class="btn danger" type="submit" disabled>Delete my account forever</button>
    </form>`;
  const input = document.getElementById('confirm');
  const btn = document.querySelector('#f-del button');
  input.addEventListener('input', () => { btn.disabled = input.value.trim().toLowerCase() !== S.user.email; });
  document.getElementById('f-del').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      await api('/account/delete', { method: 'POST', body: { confirm: input.value } });
      // Stop this device's notifications too; the server has already forgotten the subscription.
      const { sub } = await pushStatus().catch(() => ({}));
      if (sub) await sub.unsubscribe().catch(() => {});
      S.user = null; S.me = null;
      store.set('lastEmail', '');
      $app.innerHTML = `<div class="card"><h2>Your account is deleted</h2><p class="muted">Everything in it has been removed. Thank you for the answers you gave while you were here.</p><a class="btn" href="#/">Done</a></div>`;
    } catch (err) {
      btn.disabled = false;
      document.getElementById('err').textContent = err.message;
    }
  });
}

// Two steps: email, then the 6-digit code. Afterwards you land back where you were.
function viewSignin(next) {
  const back = next && next !== '#/signin' ? next : (S.signinNext || '#/');
  S.signinNext = back;
  if (S.user) { location.hash = back === '#/signin' ? '#/' : back; return; }
  document.querySelectorAll('.tabbar a').forEach((a) => a.classList.toggle('active', false));
  let email = store.get('lastEmail', '');

  const emailStep = (msg) => {
    $app.innerHTML = `
      <h1>Sign in</h1>
      <p class="muted">${back !== '#/' ? 'Sign in to keep going. ' : ''}We'll email you a 6-digit code. No password to remember, and new accounts are made the same way.</p>
      <form class="card" id="f-email" novalidate>
        <label class="field"><span>Your email</span>
        <input id="email" type="email" autocomplete="email" inputmode="email" required value="${esc(email)}" placeholder="you@example.com"></label>
        <p class="small error" id="err" role="alert">${esc(msg || '')}</p>
        <button class="btn" type="submit">Email me a code</button>
      </form>
      <p class="small muted">Your email is only used to sign you in. Shoppers never see it, and it's never attached to your answers. <a href="#/privacy">Privacy</a></p>`;
    const f = document.getElementById('f-email');
    document.getElementById('email').focus();
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      email = document.getElementById('email').value.trim();
      const btn = f.querySelector('button');
      btn.disabled = true;
      try {
        const r = await api('/auth/start', { method: 'POST', body: { email } });
        store.set('lastEmail', email);
        codeStep('', r.demoCode);
      } catch (err) {
        btn.disabled = false;
        document.getElementById('err').textContent = err.message;
      }
    });
  };

  const codeStep = (msg, demoCode) => {
    $app.innerHTML = `
      <h1>${demoCode ? 'Enter your code' : 'Check your email'}</h1>
      ${demoCode ? `<div class="card demo-code" role="status"><span class="tiny">Demo · email isn't set up, so your code is shown here</span>
        <div class="row"><b class="demo-digits">${esc(demoCode)}</b><button class="btn sm" type="button" id="use-code">Use this code</button></div></div>`
        : `<p class="muted">We sent a 6-digit code to <b>${esc(email)}</b>. It works for 10 minutes.</p>`}
      <form class="card" id="f-code" novalidate>
        <label class="field"><span>Code</span>
        <input id="code" class="code-input" inputmode="numeric" autocomplete="one-time-code" maxlength="7" pattern="[0-9 ]*" placeholder="123456"></label>
        <p class="small error" id="err" role="alert">${esc(msg || '')}</p>
        <button class="btn" type="submit">Sign in</button>
      </form>
      <div class="row">
        <button class="linkbtn small" id="resend">Send a new code</button>
        <button class="linkbtn small" id="other">Use a different email</button>
      </div>`;
    const input = document.getElementById('code');
    input.focus();
    const f = document.getElementById('f-code');
    const submit = async () => {
      const btn = f.querySelector('button');
      btn.disabled = true;
      try {
        const r = await api('/auth/verify', { method: 'POST', body: { email, code: input.value } });
        S.user = r.user;
        S.me = null;
        S.signinNext = null;
        toast(r.created ? 'Welcome. Your account is ready.' : 'Signed in.');
        if (location.hash === back) route(); else location.hash = back;
      } catch (err) {
        btn.disabled = false;
        document.getElementById('err').textContent = err.message;
        if (err.data && err.data.expired) input.value = '';
        input.select();
      }
    };
    f.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
    document.getElementById('use-code')?.addEventListener('click', () => { input.value = demoCode; submit(); });
    // Submit as soon as six digits are typed or pasted.
    input.addEventListener('input', () => { if (input.value.replace(/\D/g, '').length === 6) submit(); });
    document.getElementById('resend').addEventListener('click', async () => {
      try { const r = await api('/auth/start', { method: 'POST', body: { email } }); codeStep('', r.demoCode); toast(r.demoCode ? 'New code made. The old one no longer works.' : 'New code sent. The old one no longer works.'); }
      catch (err) { document.getElementById('err').textContent = err.message; }
    });
    document.getElementById('other').addEventListener('click', () => emailStep());
  };

  emailStep();
}
