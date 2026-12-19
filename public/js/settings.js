'use strict';
// Verity front end: Settings, and turning push notifications on and off.
// The page loads public/js/*.js in order as plain scripts (see index.html); they share one global scope.

// ---------- push notifications (browser side) ----------
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

// state: unsupported | blocked | off | on
async function pushStatus() {
  if (!pushSupported()) return { state: 'unsupported' };
  if (Notification.permission === 'denied') return { state: 'blocked' };
  try {
    // serviceWorker.ready never settles if registration failed, so don't wait forever.
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 3000))]);
    const sub = await reg.pushManager.getSubscription();
    return { state: sub && Notification.permission === 'granted' ? 'on' : 'off', sub, reg };
  } catch { return { state: 'off' }; }
}

function b64ToBytes(b64) {
  const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

async function enablePush() {
  if (!pushSupported()) throw new Error("This browser can't receive notifications.");
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Notifications are blocked for this site in your browser settings.' : 'Notifications were not turned on.');
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('The app is still installing. Try again in a moment.')), 5000))]);
  const { publicKey } = await api('/push/key');
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    try { sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) }); }
    catch (e) { throw new Error(`Your browser couldn't set up notifications (${e.message}).`); }
  }
  await api('/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON(), tzOffset: new Date().getTimezoneOffset() } });
}

async function disablePush() {
  const { sub } = await pushStatus();
  if (!sub) return;
  await api('/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }).catch(() => {});
  await sub.unsubscribe();
}

// ---------- Settings ----------
// Two kinds: this device's (look, text size, start screen; kept in this browser, work signed out)
// and your account's (check-ins, notifications, privacy, devices; kept on the server).

const SET_SECTIONS = [
  ['account', 'user', 'Account'], ['profile', 'sparkle', 'Profile'], ['appearance', 'sun', 'Appearance'], ['general', 'home', 'General'],
  ['checkins', 'clock', 'Check-ins'], ['notifications', 'bell', 'Notifications'], ['privacy', 'shield', 'Privacy'],
  ['data', 'download', 'Your data'], ['about', 'info', 'About'],
];
const hourLabel = (h) => esc(new Date(2000, 0, 1, h).toLocaleTimeString(LOC(), { hour: 'numeric' }));

// A readable name for a signed-in device, from what its browser reports.
function deviceName(ua) {
  const s = String(ua || '');
  const browser = /Edg\//.test(s) ? 'Edge' : /OPR\//.test(s) ? 'Opera' : /Firefox\//.test(s) ? 'Firefox' : /SamsungBrowser/.test(s) ? 'Samsung Internet'
    : /Chrome\//.test(s) ? 'Chrome' : /Safari\//.test(s) ? 'Safari' : '';
  const os = /iPhone/.test(s) ? 'iPhone' : /iPad/.test(s) ? 'iPad' : /Android/.test(s) ? 'Android' : /Windows/.test(s) ? 'Windows'
    : /Mac OS X|Macintosh/.test(s) ? 'Mac' : /CrOS/.test(s) ? 'Chromebook' : /Linux/.test(s) ? 'Linux' : '';
  if (browser && os) return `${browser} on ${os}`;
  return browser || os || 'A browser';
}

// The ...Html arguments take HTML: pass text through esc() first (test/html-safety.test.js checks every call).
const setRow = (labelHtml, helpHtml, controlHtml, extraHtml = '') => `<div class="set-row" ${extraHtml}><div class="set-txt"><b>${labelHtml}</b>${helpHtml ? `<span>${helpHtml}</span>` : ''}</div><div class="set-ctl">${controlHtml}</div></div>`;
const setSwitch = (id, on, label) => `<label class="switch"><input type="checkbox" role="switch" id="${esc(id)}" ${on ? 'checked' : ''} aria-label="${esc(label)}"><span aria-hidden="true"></span></label>`;
const setSeg = (id, options, value, label) => `<div class="seg" id="${esc(id)}" role="group" aria-label="${esc(label)}">${options.map(([v, t, name]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${String(v) === String(value)}"${name ? ` aria-label="${esc(name)}"` : ''}>${esc(t)}</button>`).join('')}</div>`;
const setSelect = (id, options, value, label) => `<select class="set-select" id="${esc(id)}" aria-label="${esc(label)}">${options.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
const setGroup = (id, title, bodyHtml, noteHtml = '') => {
  const [, ic] = SET_SECTIONS.find(([s]) => s === id) || [];
  return `<section class="set-group" id="set-${esc(id)}" aria-labelledby="set-${esc(id)}-h"><h2 class="set-h" id="set-${esc(id)}-h">${icon(ic || 'settings')}${esc(title)}</h2><div class="set-card">${bodyHtml}</div>${noteHtml ? `<p class="set-note">${noteHtml}</p>` : ''}</section>`;
};

async function viewSettings() {
  const signedIn = !!S.user;
  const settings = signedIn ? await api('/settings') : null;
  const prof = signedIn ? await api('/profile') : null;
  const sections = SET_SECTIONS.filter(([id]) => signedIn || ['appearance', 'general', 'about'].includes(id));

  const account = signedIn ? setGroup('account', 'Account', `
      <div id="email-row">${setRow('Email', 'Only used to sign you in. Never shown to anyone.', `<span class="set-val">${esc(S.user.email)}</span><button class="btn sm secondary" id="email-change">Change</button>`)}</div>
      <div class="set-row col" id="devices">${'<div class="set-txt"><b>Signed-in devices</b><span>Loading…</span></div>'}</div>
      ${setRow('Sign out', 'On this device only.', '<button class="btn sm secondary" id="signout">Sign out</button>')}`) : '';

  const profile = signedIn ? setGroup('profile', 'Public profile', `
      ${setRow('Make my profile public', 'Off: you appear as “Owner, 1 year” and nobody can follow you. On: your notes and comments show your name, and people can follow you.', setSwitch('pr-public', prof.public, 'Make my profile public'))}
      <div class="set-row col"><label class="set-txt" for="pr-handle"><b>Username</b><span>3 to 20 letters, numbers or underscores.</span></label>
        <div class="set-inline"><span class="at">@</span><input type="text" id="pr-handle" maxlength="20" autocomplete="off" spellcheck="false" value="${esc(prof.handle)}" placeholder="your_name"></div></div>
      <div class="set-row col"><label class="set-txt" for="pr-name"><b>Name shown</b><span>Optional. A first name is plenty.</span></label><input type="text" id="pr-name" maxlength="40" value="${esc(prof.name)}"></div>
      <div class="set-row col"><label class="set-txt" for="pr-bio"><b>Bio</b><span>What do you review? 160 characters, no links.</span></label><textarea id="pr-bio" rows="2" maxlength="160" style="min-height:64px">${esc(prof.bio)}</textarea></div>
      ${setRow(`<span id="pr-counts">${esc(prof.followers)} followers · ${esc(prof.following)} following</span>`, '', `${prof.public && prof.handle ? `<a class="btn sm secondary" href="#/u/${encodeURIComponent(prof.handle)}">View</a>` : ''}<button class="btn sm" id="pr-save">Save</button>`)}`,
    'Your email is never shown. You can switch back to anonymous at any time.') : '';

  const appearance = setGroup('appearance', 'Appearance', `
      ${setRow('Theme', 'Light is the default. System follows your device’s light or dark mode.', setSeg('p-theme', [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']], devicePref('theme'), 'Theme'))}
      <div class="set-row col"><div class="set-txt"><b>Colours</b><span id="p-pal-name">${esc(PALETTES[Number(devicePref('palette')) || 0].name)}</span></div>
        <div class="pal-grid set-pal" id="p-pal" role="group" aria-label="Colours">${PALETTES.map((pl, i) => `<button type="button" class="pal-opt" data-v="${i}" aria-pressed="${i === (Number(devicePref('palette')) || 0)}" aria-label="${esc(pl.name)}" title="${esc(pl.name)}"><span class="pal-sw" data-i="${i}"><i></i><i></i><i></i><i></i></span><span class="pal-num">${esc(pl.name.split(' & ')[0])}</span></button>`).join('')}</div></div>
      ${setRow('Text size', '', setSeg('p-text', [['s', 'A', 'Small'], ['m', 'A', 'Medium'], ['l', 'A', 'Large'], ['xl', 'A', 'Extra large']], devicePref('text'), 'Text size'))}
      ${setRow('Reduce motion', 'Turns off animations and sliding.', setSwitch('p-motion', devicePref('motion') === 'reduce', 'Reduce motion'))}`,
    'Appearance and General are saved on this device.');

  const general = setGroup('general', 'General', `
      ${setRow('Open the app on', '', setSelect('p-start', [['home', 'Home'], ['shop', 'Search'], ['inbox', 'Inbox'], ['stuff', 'Your stuff']], devicePref('start'), 'Open the app on'))}
      ${setRow('Owners’ notes order', 'How the feed on Home is sorted at first.', setSeg('p-sort', [['top', 'Most helpful'], ['new', 'Newest']], store.get('feedSort', 'top'), 'Notes order'))}
      ${S.meta.demo ? setRow('Sample-data notice', 'The banner explaining the made-up products.', setSwitch('p-banner', !store.get('demoBannerHidden', false), 'Show sample-data notice')) : ''}`);

  const checkins = signedIn ? setGroup('checkins', 'Check-ins', `
      ${setRow('How often we may ask', 'The most check-ins we’ll put in front of you in a week. You can always answer more yourself.', setSeg('s-cap', [[1, '1'], [2, '2'], [3, '3'], [5, '5']], settings.maxPerWeek, 'Check-ins a week') + '<span class="set-unit">a week</span>')}
      ${setRow('Return window', 'Filled in when you add something new.', setSelect('s-ret', [[0, 'None'], [7, '7 days'], [10, '10 days'], [15, '15 days'], [30, '30 days']], settings.defaults.returnWindowDays, 'Default return window'))}
      ${setRow('Warranty', 'Filled in when you add something new.', setSelect('s-war', [[0, 'None'], [6, '6 months'], [12, '1 year'], [24, '2 years'], [36, '3 years']], settings.defaults.warrantyMonths, 'Default warranty'))}`) : '';

  const notifications = signedIn ? setGroup('notifications', 'Notifications', '<div id="notif"><div class="set-row"><div class="set-txt"><span>Checking…</span></div></div></div>',
    'At most one notification a day, and check-in nudges stay within your weekly limit.') : '';

  const privacy = signedIn ? setGroup('privacy', 'Privacy', `
      ${setRow('Show my notes to shoppers', 'Your one-sentence notes appear on product pages without your name. Off: only your numbers count.', setSwitch('s-share', settings.privacy.shareNotes, 'Show my notes to shoppers'))}
      ${setRow('Let shoppers’ questions reach me', 'Questions about things you’ve owned 3+ months show in your Inbox.', setSwitch('s-questions', settings.privacy.takeQuestions, 'Let shoppers’ questions reach me'))}
      <a class="set-row link" href="#/privacy"><div class="set-txt"><b>How your data is handled</b></div>${icon('chev', 'chev')}</a>`) : '';

  const data = signedIn ? setGroup('data', 'Your data', `
      <a class="set-row link" href="/api/export" download><div class="set-txt"><b>Download my data</b><span>Everything about your account, as one file.</span></div>${icon('download', 'chev')}</a>
      <a class="set-row link" href="#/import"><div class="set-txt"><b>Import purchases from email</b><span>Order emails are read on this device.</span></div>${icon('chev', 'chev')}</a>
      ${setRow('Reset this device', 'Clears this device’s settings and saved files. Your account isn’t touched.', '<button class="btn sm secondary" id="reset-device">Reset</button>')}
      <a class="set-row link danger" href="#/delete-account"><div class="set-txt"><b>Delete my account</b><span>Removes everything, for good.</span></div>${icon('chev', 'chev')}</a>`) : '';

  const about = setGroup('about', 'About', `
      ${setRow('Version', '', `<span class="set-val">${esc(S.meta.version || '')}</span>`)}
      <details class="set-row col"><summary class="set-txt"><b>The promise</b><span>What this app will and won’t do.</span></summary>
        <ul class="small">
          <li>Nothing is asked when you buy something.</li>
          <li>A few questions at 3 months, 1 year and 2 years. About 20 seconds each.</li>
          <li>No streaks, no guilt, no fake urgency.</li>
          <li>Brands can’t post reviews, pay for placement or change the numbers.</li>
          <li>People who stop answering are counted, not hidden.</li>
        </ul></details>
      ${setRow('Browser extension', 'Shows these numbers on shop pages. For Chrome, Edge and Firefox; not in their stores yet.', '')}
      ${!signedIn ? '<a class="set-row link" href="#/privacy"><div class="set-txt"><b>Privacy</b></div>' + icon('chev', 'chev') + '</a>' : ''}
      ${S.meta.contact ? `<a class="set-row link" href="mailto:${esc(S.meta.contact)}"><div class="set-txt"><b>Contact</b><span>${esc(S.meta.contact)}</span></div>${icon('chev', 'chev')}</a>` : ''}`);

  $app.innerHTML = `
    <h1>Settings</h1>
    <nav class="set-jump" aria-label="Settings sections">${sections.map(([id, ic, t]) => `<button type="button" data-jump="${esc(id)}">${icon(ic)}${esc(t)}</button>`).join('')}</nav>
    ${signedIn ? '' : '<div class="card soft"><b>Signed out.</b> <span class="small">Sign in to see your account, check-in, notification and privacy settings.</span> <a class="btn sm" href="#/signin">Sign in</a></div>'}
    ${account}${profile}${appearance}${general}${checkins}${notifications}${privacy}${data}${about}`;

  // ----- this device -----
  const seg = (id, fn) => $app.querySelectorAll(`#${id} button`).forEach((b) => b.addEventListener('click', async () => {
    const box = document.getElementById(id);
    const prev = box.querySelector('[aria-pressed=true]');
    box.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    try { await fn(b.dataset.v); } catch (e) { toast(e.message); box.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === prev))); }
  }));
  seg('p-theme', (v) => { setDevicePref('theme', v); toast('Saved on this device.'); });
  $app.querySelectorAll('#p-pal .pal-sw').forEach((sw) => {
    const pl = PALETTES[Number(sw.dataset.i)];
    [pl.main, pl.second, pl.ink, pl.bg].forEach((c, k) => { sw.children[k].style.background = c; });
  });
  $app.querySelectorAll('#p-pal button').forEach((b) => b.addEventListener('click', () => {
    $app.querySelectorAll('#p-pal button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    setDevicePref('palette', b.dataset.v);
    document.getElementById('p-pal-name').textContent = PALETTES[Number(b.dataset.v)].name;
    toast('Saved on this device.');
  }));
  seg('p-text', (v) => { setDevicePref('text', v); toast('Saved on this device.'); });
  seg('p-sort', (v) => { store.set('feedSort', v); toast('Saved on this device.'); });
  document.getElementById('p-motion').addEventListener('change', (e) => { setDevicePref('motion', e.target.checked ? 'reduce' : 'system'); toast('Saved on this device.'); });
  document.getElementById('p-start').addEventListener('change', (e) => { setDevicePref('start', e.target.value); toast('Saved on this device.'); });
  document.getElementById('p-banner')?.addEventListener('change', (e) => { store.set('demoBannerHidden', !e.target.checked); toast('Saved on this device.'); });
  $app.querySelectorAll('[data-jump]').forEach((b) => b.addEventListener('click', () => {
    document.getElementById(`set-${b.dataset.jump}`)?.scrollIntoView({ behavior: devicePref('motion') === 'reduce' ? 'auto' : 'smooth', block: 'start' });
  }));

  if (!signedIn) return;

  document.getElementById('pr-save').addEventListener('click', async () => {
    try {
      const r = await api('/profile', { method: 'POST', body: {
        public: document.getElementById('pr-public').checked, handle: document.getElementById('pr-handle').value,
        name: document.getElementById('pr-name').value, bio: document.getElementById('pr-bio').value,
      } });
      toast(r.public ? `Saved. You're @${r.handle} on your notes and comments.` : 'Saved. You stay anonymous.');
      viewSettings();
    } catch (e) { toast(e.message); }
  });

  // ----- account -----
  const saveSetting = async (patch) => {
    const s = await api('/settings', { method: 'POST', body: patch });
    Object.assign(settings, s);
    if (S.me) S.me.settings = s;
    toast('Saved.');
    return s;
  };
  seg('s-cap', (v) => saveSetting({ maxPerWeek: Number(v) }));
  const onChange = (id, fn) => document.getElementById(id).addEventListener('change', async (e) => {
    const el = e.target;
    const before = el.type === 'checkbox' ? !el.checked : el.dataset.was ?? el.defaultValue;
    try { await fn(el.type === 'checkbox' ? el.checked : Number(el.value)); el.dataset.was = el.value; }
    catch (err) { toast(err.message); if (el.type === 'checkbox') el.checked = before; }
  });
  onChange('s-ret', (v) => saveSetting({ defaults: { returnWindowDays: v } }));
  onChange('s-war', (v) => saveSetting({ defaults: { warrantyMonths: v } }));
  onChange('s-share', (v) => saveSetting({ privacy: { shareNotes: v } }));
  onChange('s-questions', (v) => saveSetting({ privacy: { takeQuestions: v } }));

  document.getElementById('signout').addEventListener('click', async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    S.user = null; S.me = null;
    toast('Signed out.');
    location.hash = '#/';
    route();
  });

  let resetArmed = false;
  document.getElementById('reset-device').addEventListener('click', async (e) => {
    if (!resetArmed) { resetArmed = true; e.target.textContent = 'Tap again to reset'; setTimeout(() => { resetArmed = false; e.target.textContent = 'Reset'; }, 4000); return; }
    try { localStorage.clear(); } catch { /* storage unavailable */ }
    if (window.caches) for (const k of await caches.keys()) await caches.delete(k);
    applyDevicePrefs();
    toast('This device is reset.');
    viewSettings();
  });

  bindEmailChange();
  renderDevices();
  renderNotifCard(settings);
}

function bindEmailChange() {
  document.getElementById('email-change').addEventListener('click', () => {
    const row = document.getElementById('email-row');
    row.innerHTML = `<form class="set-row col" id="email-form">
        <div class="set-txt"><b>Change email</b><span>We’ll send a code to the new address. Until you enter it, nothing changes.</span></div>
        <div class="set-inline"><input type="email" id="new-email" required autocomplete="email" placeholder="new@example.com" aria-label="New email">
          <button class="btn sm" type="submit">Send code</button><button class="btn sm secondary" type="button" id="email-cancel">Cancel</button></div>
      </form>`;
    document.getElementById('email-cancel').addEventListener('click', viewSettings);
    document.getElementById('new-email').focus();
    document.getElementById('email-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('new-email').value.trim();
      let started;
      try { started = await api('/auth/email/start', { method: 'POST', body: { email } }); }
      catch (err) { toast(err.message); return; }
      row.innerHTML = `<form class="set-row col" id="code-form">
          <div class="set-txt"><b>Enter the code</b><span>${started.demoCode ? `Demo · email isn't set up, so here it is: <b>${esc(started.demoCode)}</b>` : `Sent to ${esc(email)}. It works for 10 minutes.`}</span></div>
          <div class="set-inline"><input id="email-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6-digit code" aria-label="Code">
            <button class="btn sm" type="submit">Confirm</button><button class="btn sm secondary" type="button" id="code-cancel">Cancel</button></div>
        </form>`;
      document.getElementById('code-cancel').addEventListener('click', viewSettings);
      document.getElementById('email-code').focus();
      document.getElementById('code-form').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        try {
          const r = await api('/auth/email/verify', { method: 'POST', body: { email, code: document.getElementById('email-code').value } });
          S.user = { ...S.user, email: r.email };
          toast('Email changed.');
          viewSettings();
        } catch (err) { toast(err.message); }
      });
    });
  });
}

async function renderDevices() {
  const box = document.getElementById('devices');
  if (!box) return;
  let list;
  try { list = (await api('/auth/sessions')).sessions; } catch { box.innerHTML = '<div class="set-txt"><b>Signed-in devices</b><span>Couldn’t load the list.</span></div>'; return; }
  list.sort((a, b) => (b.current - a.current) || (Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt)));
  const others = list.filter((s) => !s.current).length;
  box.innerHTML = `<div class="set-txt"><b>Signed-in devices</b><span>${list.length === 1 ? 'Only this one.' : `${list.length} devices. Sign out any you don’t recognise.`}</span></div>
    <ul class="devices">${list.map((s) => `<li>${icon('device')}<div><b>${esc(deviceName(s.device))}</b><span>${s.current ? 'Active now' : `Active ${ago(s.lastSeenAt)}`}</span></div>
      ${s.current ? '<span class="pill-tag">This device</span>' : `<button class="btn sm secondary" data-end="${esc(s.id)}">Sign out</button>`}</li>`).join('')}</ul>
    ${others > 1 ? '<button class="btn sm danger" id="end-others">Sign out all other devices</button>' : ''}`;
  box.querySelectorAll('[data-end]').forEach((b) => b.addEventListener('click', async () => {
    try { await api(`/auth/sessions/${b.dataset.end}`, { method: 'DELETE' }); toast('Signed out that device.'); renderDevices(); } catch (e) { toast(e.message); }
  }));
  document.getElementById('end-others')?.addEventListener('click', async () => {
    try { const r = await api('/auth/logout-others', { method: 'POST' }); toast(`Signed out ${r.signedOut} device${r.signedOut === 1 ? '' : 's'}.`); renderDevices(); } catch (e) { toast(e.message); }
  });
}

async function renderNotifCard(settings) {
  const box = document.getElementById('notif');
  if (!box) return;
  const n = settings.notify;
  const { state } = await pushStatus();
  let html;
  if (state === 'unsupported') {
    html = setRow('Notifications', 'This browser can’t receive them. On iPhone, add the app to your Home Screen first (Share → Add to Home Screen), then open it from there.', '');
  } else if (state === 'blocked') {
    html = setRow('Notifications', 'Blocked for this site. Allow them in your browser’s site settings, then come back here.', '');
  } else if (state === 'off') {
    html = setRow('Notifications on this device', 'A nudge when a check-in opens, and a heads-up before a return window or warranty runs out.', '<button class="btn sm" id="n-on">Turn on</button>');
  } else {
    html = `${setRow('Notifications on this device', 'On.', '<button class="btn sm secondary" id="n-test">Send a test</button><button class="btn sm danger" id="n-off">Turn off</button>')}`;
  }
  // What to be told about, and when, applies to every device you turn notifications on.
  {
    html += `${setRow('When a check-in opens', '', setSwitch('n-checkins', n.checkins, 'When a check-in opens'))}
      ${setRow('Return windows, warranties, renewals', '', setSwitch('n-reminders', n.reminders, 'Return windows, warranties and renewals'))}
      ${setRow('Not before', '', setSelect('n-hour', [7, 8, 9, 10, 12, 14, 16, 17].map((h) => [h, hourLabel(h)]), n.hour, 'Not before'))}
      ${setRow('Not after', '', setSelect('n-until', [18, 19, 20, 21, 22].map((h) => [h, hourLabel(h)]), n.until, 'Not after'))}`;
  }
  box.innerHTML = html;

  const save = async (patch, el, undo) => {
    try { const s = await api('/settings', { method: 'POST', body: { notify: patch } }); settings.notify = s.notify; toast('Saved.'); }
    catch (e) { toast(e.message); undo?.(); }
  };
  document.getElementById('n-on')?.addEventListener('click', async () => {
    try { await enablePush(); toast('Notifications are on.'); } catch (e) { toast(e.message); }
    renderNotifCard(settings);
  });
  document.getElementById('n-off')?.addEventListener('click', async () => {
    await disablePush();
    toast('Notifications are off.');
    renderNotifCard(settings);
  });
  document.getElementById('n-test')?.addEventListener('click', async () => {
    try { await api('/push/test', { method: 'POST' }); toast('Sent. It should appear in a few seconds.'); }
    catch (e) { toast(e.message); }
  });
  document.getElementById('n-checkins')?.addEventListener('change', (e) => save({ checkins: e.target.checked }, e.target, () => { e.target.checked = !e.target.checked; }));
  document.getElementById('n-reminders')?.addEventListener('change', (e) => save({ reminders: e.target.checked }, e.target, () => { e.target.checked = !e.target.checked; }));
  document.getElementById('n-hour')?.addEventListener('change', (e) => save({ hour: Number(e.target.value) }, e.target, () => { e.target.value = settings.notify.hour; }));
  document.getElementById('n-until')?.addEventListener('change', (e) => save({ until: Number(e.target.value) }, e.target, () => { e.target.value = settings.notify.until; }));
}
