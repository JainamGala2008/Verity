'use strict';
// Verity front end: the router, the top bar and bottom nav, and start-up. Loaded last: it runs the app.
// The page loads public/js/*.js in order as plain scripts (see index.html); they share one global scope.

// ---------- router ----------
// [pattern, view, tab, needs sign-in]. Browsing products works signed out; your own things don't.
const routes = [
  [/^#?\/?$/, viewHome, 'home', false],
  [/^#\/shop$/, viewShop, 'shop', false],
  [/^#\/product\/([^/?]+)$/, viewProduct, 'shop', false],
  [/^#\/note\/([^/?]+)$/, viewNote, 'home', false],
  [/^#\/u\/([^/?]+)$/, viewProfile, 'home', false],
  [/^#\/signin$/, viewSignin, 'you', false],
  [/^#\/privacy$/, viewPrivacy, 'you', false],
  [/^#\/delete-account$/, viewDeleteAccount, 'you', true],
  [/^#\/inbox$/, viewInbox, 'inbox', true],
  [/^#\/answer\/([^/]+)\/([^/]+)$/, viewAnswer, 'inbox', true],
  [/^#\/stuff$/, viewStuff, 'you', true],
  [/^#\/add(\?backlog)?$/, viewAdd, 'add', true],
  [/^#\/item\/([^/]+)$/, viewItem, 'you', true],
  [/^#\/checkin\/([^/]+)$/, viewCheckin, 'inbox', true],
  [/^#\/settings$/, viewSettings, 'settings', false],
  [/^#\/import$/, viewImport, 'add', true],
];

async function route() {
  const hash = location.hash || '#/';
  const [re, fn, tab, needsUser] = routes.find(([r]) => r.test(hash)) || routes[0];
  const m = hash.match(re) || [];
  document.querySelector('.sheet-back')?.remove();
  window.scrollTo(0, 0);
  loading();
  try {
    if (!S.meta) S.meta = await api('/meta');
    if (S.user === undefined) await loadUser();
    renderChrome(tab);
    document.body.dataset.view = fn.name;
    if (needsUser && !S.user) return viewSignin(hash);
    await fn(...m.slice(1));
    renderChrome(tab); // again, now that we know whether a check-in is waiting
  } catch (e) {
    if (e instanceof SignInNeeded) { viewSignin(hash); return; }
    $app.innerHTML = `<div class="card warn"><h2>Couldn't load this</h2><p>${esc(e.message)}</p><a class="btn secondary" href="#/">Back home</a></div>`;
  }
  $app.focus({ preventScroll: true });
}
window.addEventListener('hashchange', route);

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action=hide-banner]');
  if (el) { store.set('demoBannerHidden', true); document.getElementById('demo-banner')?.remove(); }
});

// ---------- app chrome: top bar and the bottom nav with its centre add button ----------
function renderChrome(tab) {
  const top = document.getElementById('top-actions');
  const gear = `<a class="icon-btn top-settings" href="#/settings" aria-label="Settings">${icon('settings')}</a>`;
  top.innerHTML = S.user
    ? `<a class="icon-btn" href="#/shop" aria-label="Search">${icon('search')}</a>${gear}<a class="icon-btn" href="#/stuff" aria-label="You">${icon('user')}</a>`
    : `${gear}<a class="btn sm dark" href="#/signin">Sign in</a>`;
  const due = S.me && S.user ? S.me.items.some((i) => i.state.due && i.status !== 'gone') : false;
  const tabs = [['home', '#/', 'home', 'Home'], ['shop', '#/shop', 'search', 'Search'], ['add', '#/add', 'plus', 'Add'], ['inbox', '#/inbox', 'chat', 'Inbox'], ['you', '#/stuff', 'user', 'You']];
  document.querySelector('.tabbar').innerHTML = tabs.map(([id, href, ic, label]) => id === 'add'
    ? `<a href="${href}" class="add" data-action="add-sheet" aria-label="Add"><span class="plus">${icon(ic)}</span><em class="add-lbl">${label}</em></a>`
    : `<a href="${href}" data-tab="${id}" class="${tab === id ? 'active' : ''}" ${tab === id ? 'aria-current="page"' : ''}>${icon(ic)}${id === 'inbox' && due ? '<span class="badge" aria-label="check-in waiting"></span>' : ''}${label}</a>`).join('')
    + `<a href="#/settings" data-tab="settings" class="rail-only ${tab === 'settings' ? 'active' : ''}" ${tab === 'settings' ? 'aria-current="page"' : ''}>${icon('settings')}Settings</a>`;
}

// ---------- boot ----------
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  // Keep the server's copy of this device's time zone current (travel, daylight saving).
  pushStatus().then(async ({ state, sub }) => {
    if (state === 'on' && (S.user !== undefined ? S.user : await loadUser().catch(() => null))) api('/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON(), tzOffset: new Date().getTimezoneOffset() } }).catch(() => {});
  });
}
// Open on the screen chosen in Settings → General, when the app is opened at Home.
{
  const startAt = { shop: '#/shop', inbox: '#/inbox', stuff: '#/stuff' }[devicePref('start')];
  if (startAt && (!location.hash || location.hash === '#/')) history.replaceState(null, '', startAt);
}
route();
