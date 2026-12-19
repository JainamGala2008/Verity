'use strict';
// Verity: front end. Vanilla JS, hash routing, no build step.

const $app = document.getElementById('app');
const S = { meta: null, me: null, user: undefined }; // user: undefined = not checked yet, null = signed out
const DAY = 86400000;

// ---------- utils ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (x) => (x == null ? '–' : `${Math.round(x * 100)}%`);
// A 95% range from the server, e.g. "range 72–91%".
const range = (r) => (r ? `range ${Math.round(r.low * 100)}–${Math.round(r.high * 100)}%` : '');
// Prices, numbers and dates follow the site's one currency and locale (CURRENCY and LOCALE on the
// server, sent in /api/meta). Before that arrives: rupees, written the Indian way.
const LOC = () => (S.meta && S.meta.locale) || 'en-IN';
let moneyNF = null;
const moneyFmt = () => {
  const cur = (S.meta && S.meta.currency) || 'INR';
  if (!moneyNF || moneyNF.cur !== cur || moneyNF.loc !== LOC()) moneyNF = { cur, loc: LOC(), nf: new Intl.NumberFormat(LOC(), { style: 'currency', currency: cur, minimumFractionDigits: 0, maximumFractionDigits: 0 }) };
  return moneyNF;
};
const money = (n) => (n == null || !Number.isFinite(Number(n)) ? '–' : esc(moneyFmt().nf.format(Math.round(n))));
const curSymbol = () => esc((moneyFmt().nf.formatToParts(0).find((x) => x.type === 'currency') || {}).value || moneyFmt().cur);
const num = (n) => esc(Number(n || 0).toLocaleString(LOC()));
// A step of 1, 2 or 5 × 10ⁿ, about x: for sliders that work for ₹20,000 and $200 alike.
const niceStep = (x) => { const p = 10 ** Math.floor(Math.log10(Math.max(1, x))); const m = x / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; };
// Sample products' owners and numbers are made up. Wherever their numbers are shown, a
// "Simulated" tag sits right next to them, so a screenshot or a cropped picture can't pass them
// off as real data, especially for the real products in the demo (MacBook, Sony and so on).
const SIM = '<span class="sim" title="Made-up numbers for the demo, not real owner data">Simulated</span>';
const sim = (product) => (product && product.demo ? SIM : '');

// The card's cost-per-use row. Durables: a range, since "most days" or "weekly" isn't a count.
// Subscriptions: one figure, from the visits or days owners counted. Everyone who answered counts,
// including owners who stopped using it.
function costPerUseFact(s) {
  const unit = esc(s.costPerUseUnit);
  if (s.costPerUseMostlyUnused) {
    return `<div class="fact"><span>Cost per ${unit}</span><span>Most owners barely use it</span></div>`;
  }
  if (s.costPerUseRange) {
    const { low, high } = s.costPerUseRange;
    const value = low === high ? money(low) : `${money(low)}–${money(high)}`;
    return `<div class="fact"><span>Cost per ${unit} so far, estimated from how often owners say they use it (including owners who stopped)</span><span class="nw">${value}</span></div>`;
  }
  if (s.costPerUse != null) {
    return `<div class="fact"><span>Typical cost per ${unit}, from what owners counted last month (including owners who didn't go)</span><span>${money(s.costPerUse)}</span></div>`;
  }
  return '';
}
const fmtDate = (iso) => esc(new Date(iso).toLocaleDateString(LOC(), { day: 'numeric', month: 'short', year: 'numeric' }));
const fmtMonth = (iso) => esc(new Date(iso).toLocaleDateString(LOC(), { month: 'long', year: 'numeric' }));
const today = () => new Date().toISOString().slice(0, 10);

function ownedFor(days) {
  if (days < 31) return `${esc(days)} day${days === 1 ? '' : 's'}`;
  const months = Math.floor(days / 30.44);
  const y = Math.floor(months / 12), m = months % 12;
  if (!y) return `${m} month${m === 1 ? '' : 's'}`;
  return `${y} yr${y > 1 ? 's' : ''}${m ? ` ${m} mo` : ''}`;
}
function oneIn(x) {
  if (!x) return 'none';
  const n = Math.round(1 / x);
  return n <= 1 ? 'most' : `1 in ${n}`;
}

class SignInNeeded extends Error {}

async function api(path, opts = {}) {
  const method = opts.method || 'GET';
  const res = await fetch(`/api${path}`, {
    method,
    // The server only accepts writes sent as JSON from this app's own pages.
    headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(opts.body || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { S.user = null; throw new SignInNeeded(data.error || 'Sign in to continue'); }
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong'), { data });
  return data;
}
async function loadUser() { S.user = (await api('/auth/me')).user; return S.user; }

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};

// This device's preferences (Settings → Appearance, General). Kept in this browser only.
// ---------- colour sets (chosen in Settings › Appearance) ----------
// Each set: main action colour, second colour (good news), text, background,
// lighter versions for dark mode, and the text colour that sits on the main colour.
const PALETTES = [
  { name: 'Verity Navy & Teal', main: '#1c4c88', second: '#0e8a82', ink: '#121a3d', bg: '#f3f6f9', dMain: '#ffc857', dSecond: '#4fd1c5', on: '#ffffff' },
  { name: 'Indigo & Lime', main: '#4f46e5', second: '#65a30d', ink: '#111827', bg: '#f8fafc', dMain: '#8b85ff', dSecond: '#a3e635', on: '#ffffff' },
  { name: 'Forest & Amber', main: '#1f6f50', second: '#e89b2f', ink: '#1b2421', bg: '#f4f1ea', dMain: '#4cc196', dSecond: '#f5b95c', on: '#ffffff' },
  { name: 'Ocean & Coral', main: '#0e6ba8', second: '#ff6b5b', ink: '#0b1f33', bg: '#f3f7fa', dMain: '#4fb0f0', dSecond: '#ff8f82', on: '#ffffff' },
  { name: 'Plum & Peach', main: '#7b2d8e', second: '#f08a5d', ink: '#1e1325', bg: '#fbf6f4', dMain: '#c47ad6', dSecond: '#ffab88', on: '#ffffff' },
  { name: 'Sunshine & Teal', main: '#ffd60a', second: '#0f9d8f', ink: '#1a1a1a', bg: '#fffdf5', dMain: '#ffdc33', dSecond: '#3fd0c0', on: '#1a1a1a', aText: '#6e5200' },
  { name: 'Teal & Tomato', main: '#0f766e', second: '#e63946', ink: '#102a2a', bg: '#f1f7f6', dMain: '#3cc4b8', dSecond: '#ff6b75', on: '#ffffff' },
  { name: 'Midnight & Gold', main: '#b8901f', second: '#3a86ff', ink: '#0d1321', bg: '#f7f5ef', dMain: '#e0b94a', dSecond: '#7aaeff', on: '#ffffff', aText: '#715810' },
  { name: 'Berry & Sky', main: '#d6336c', second: '#339af0', ink: '#1c1a27', bg: '#fff7fa', dMain: '#ff6b9a', dSecond: '#74c0fc', on: '#ffffff' },
  { name: 'Terracotta & Sage', main: '#c2532f', second: '#5e8b63', ink: '#2b2420', bg: '#f7f2ec', dMain: '#e8805c', dSecond: '#8fbf94', on: '#ffffff' },
  { name: 'Royal Blue & Orange', main: '#1d4ed8', second: '#f97316', ink: '#0f172a', bg: '#f8fafc', dMain: '#6b93ff', dSecond: '#ff9a4d', on: '#ffffff' },
  { name: 'Black & Red Pop', main: '#111111', second: '#ff3b30', ink: '#111111', bg: '#ffffff', dMain: '#f2f2f2', dSecond: '#ff6b62', on: '#ffffff' },
  { name: 'Violet & Mint', main: '#7c3aed', second: '#10b981', ink: '#18122b', bg: '#faf8ff', dMain: '#a98bff', dSecond: '#4ade9f', on: '#ffffff' },
  { name: 'Tangerine & Mint', main: '#f0582a', second: '#12a587', ink: '#15192b', bg: '#f5f3ef', dMain: '#ff7a4d', dSecond: '#3fd0b0', on: '#ffffff' },
];
const PALETTE_VARS = ['--accent', '--accent-ink', '--accent-soft', '--accent-text', '--mint', '--mint-soft', '--mint-text', '--good',
  '--bubble-out', '--bubble-out-ink', '--accent-on-hero', '--hero', '--btn-bg', '--hero-btn', '--hero-btn-ink', '--bg', '--surface-2', '--surface-3', '--line', '--ink', '--ink-2', '--ink-3', '--chat-bg'];
function applyPalette(dark) {
  const root = document.documentElement.style;
  PALETTE_VARS.forEach((v) => root.removeProperty(v));
  const i = Number(devicePref('palette')) || 0;
  const p = PALETTES[i];
  if (!p || i === 0) return;                      // set 0 is the stylesheet's own colours
  const mix = (a, pct, b) => `color-mix(in srgb, ${a} ${pct}%, ${b})`;
  const set = (k, v) => root.setProperty(k, v);
  set('--hero', p.ink); set('--btn-bg', 'var(--accent)'); set('--hero-btn', 'var(--accent)'); set('--hero-btn-ink', 'var(--accent-on-hero)');
  if (dark) {
    const darkOn = p.on === '#1a1a1a' || p.dMain === '#f2f2f2' ? '#111111' : '#0d0d12';
    set('--accent', p.dMain); set('--accent-ink', darkOn);
    set('--accent-soft', mix(p.dMain, 18, 'var(--surface)')); set('--accent-text', mix(p.dMain, 70, '#ffffff'));
    set('--mint', p.dSecond); set('--good', p.dSecond);
    set('--mint-soft', mix(p.dSecond, 18, 'var(--surface)')); set('--mint-text', mix(p.dSecond, 70, '#ffffff'));
    set('--bubble-out', mix(p.dMain, 80, '#000000')); set('--bubble-out-ink', p.on === '#1a1a1a' ? '#111111' : '#ffffff');
    set('--accent-on-hero', darkOn);
    return;
  }
  set('--accent', p.main); set('--accent-ink', p.on);
  set('--accent-soft', mix(p.main, 14, '#ffffff')); set('--accent-text', p.aText || mix(p.main, 72, '#000000'));
  set('--mint', p.second); set('--good', p.second);
  set('--mint-soft', mix(p.second, 15, '#ffffff')); set('--mint-text', mix(p.second, 65, '#000000'));
  set('--bubble-out', p.main); set('--bubble-out-ink', p.on); set('--accent-on-hero', p.on);
  set('--ink', p.ink); set('--ink-2', mix(p.ink, 72, p.bg)); set('--ink-3', mix(p.ink, 50, p.bg));
  set('--bg', p.bg); set('--surface-2', mix(p.ink, 5, p.bg)); set('--surface-3', mix(p.ink, 9, p.bg));
  set('--line', mix(p.ink, 11, p.bg)); set('--chat-bg', mix(p.main, 7, p.bg));
}

const DEVICE_DEFAULTS = { theme: 'light', text: 'm', motion: 'system', start: 'home', palette: '0' };
// The app was renamed Verity with new colours: start everyone once on the new look (light, Verity colours).
if (store.get('pref:brand') !== 'verity') {
  try { localStorage.removeItem('pref:theme'); localStorage.removeItem('pref:palette'); } catch { /* storage unavailable */ }
  store.set('pref:brand', 'verity');
}
const devicePref = (k) => store.get(`pref:${k}`, DEVICE_DEFAULTS[k]);
function setDevicePref(k, v) { store.set(`pref:${k}`, v); applyDevicePrefs(); }
function applyDevicePrefs() {
  const root = document.documentElement;
  const theme = devicePref('theme');
  if (theme === 'system') delete root.dataset.theme; else root.dataset.theme = theme;
  const text = devicePref('text');
  if (text === 'm') delete root.dataset.text; else root.dataset.text = text;
  if (devicePref('motion') === 'reduce') root.dataset.motion = 'reduce'; else delete root.dataset.motion;
  // The browser's own bar matches the chosen theme.
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  applyPalette(dark);
  const pal = PALETTES[Number(devicePref('palette')) || 0];
  document.querySelectorAll('meta[name=theme-color]').forEach((m) => { m.content = dark ? '#0b1026' : pal.bg; });
}
applyDevicePrefs();
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyDevicePrefs);

async function refreshMe() { S.me = await api('/me'); return S.me; }
const category = (id) => S.meta.categories.find((c) => c.id === id) || S.meta.categories.find((c) => c.id === 'other');

function demoBanner() {
  if (!S.meta || !S.meta.demo || store.get('demoBannerHidden', false)) return '';
  return `<div class="banner" id="demo-banner"><span>ⓘ</span><span>The products, brands and owner answers you see are <b>sample data</b>, generated to show how the app works. Anything you add is real and stays on this machine.</span><button class="linkbtn small" data-action="hide-banner">Hide</button></div>`;
}

function loading() { $app.innerHTML = '<div class="skeleton"></div><div class="skeleton mt"></div>'; }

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

// ---------- Icons (drawn here: the page may only load its own files) ----------
const ICONS = {
  home: '<path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chat: '<path d="M20 11.5a8 8 0 0 1-11.7 7.1L4 20l1.3-4A8 8 0 1 1 20 11.5z"/><path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
  up: '<path d="M12 4.5 19 12h-4v7.5H9V12H5z"/>',
  msg: '<path d="M4 5.5h16v11H9.5L4 20.5z"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  chev: '<path d="m9 5 7 7-7 7"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  camera: '<path d="M4 8.5h3.2L9 5.5h6l1.8 3H20V19H4z"/><circle cx="12" cy="13.5" r="3.5"/>',
  mail: '<path d="M3.5 6h17v12h-17z"/><path d="m3.5 7 8.5 6 8.5-6"/>',
  alert: '<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4M12 16.8v.2"/>',
  flag: '<path d="M5.5 21V4.5h11l-2 4 2 4h-11"/>',
  send: '<path d="M4.5 12 20 4.5 15 20l-3.5-6.5z"/><path d="m11.5 13.5 4-4"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
  device: '<rect x="6" y="3" width="12" height="18" rx="2.5"/><path d="M11 18h2"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  shield: '<path d="M12 3.5 5 6.5v5.5c0 4.3 2.9 7.3 7 8.5 4.1-1.2 7-4.2 7-8.5V6.5z"/>',
  logout: '<path d="M14 4.5h5v15h-5M10 8l-4 4 4 4M6 12h9"/>',
  trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  verified: '<path d="m12 3 2.3 1.7 2.9-.1.9 2.7 2.3 1.7-.9 2.7.9 2.7-2.3 1.7-.9 2.7-2.9-.1L12 21l-2.3-1.7-2.9.1-.9-2.7-2.3-1.7.9-2.7-.9-2.7 2.3-1.7.9-2.7 2.9.1z"/><path d="m9 12 2 2 4-4"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  question: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.5v.4M12 16.8v.2"/>',
  share: '<path d="M12 4v11M8 8l4-4 4 4M5 13v6.5h14V13"/>',
  download: '<path d="M12 4v11M8 11l4 4 4-4M5 19.5h14"/>',
  undo: '<path d="M9 7 4.5 11.5 9 16"/><path d="M4.5 11.5H15a4.5 4.5 0 0 1 0 9h-2"/>',
  tool: '<path d="M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3l7.5-7.5a4 4 0 0 0-2-2z"/>',
  sparkle: '<path d="M12 4v4M12 16v4M4 12h4M16 12h4M7 7l2 2M15 15l2 2M17 7l-2 2M9 15l-2 2"/>',
  membership: '<path d="M3 12h18M6 8v8M9 6.5v11M15 6.5v11M18 8v8"/>',
  course: '<path d="M3 8.5 12 4l9 4.5-9 4.5z"/><path d="M7 10.5V15c0 1.5 2.5 3 5 3s5-1.5 5-3v-4.5M21 8.5V13"/>',
  app: '<path d="M7.5 3h9a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M11 18h2"/>',
  mattress: '<path d="M3 18.5V6.5M3 14h18v4.5M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="1.8"/>',
  kitchen: '<path d="M5 9.5h14V17a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z"/><path d="M3 9.5h18M9.5 4.5c0 1 1 1.2 1 2.4M13.5 4.5c0 1 1 1.2 1 2.4"/>',
  electronics: '<path d="M5 5.5h14V15H5zM3 18.5h18"/>',
  fitness: '<path d="M3 10v4M6 8v8M18 8v8M21 10v4M6 12h12"/>',
  audio: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><path d="M4 15h3v5H5a1 1 0 0 1-1-1zM20 15h-3v5h2a1 1 0 0 0 1-1z"/>',
  furniture: '<path d="M5.5 11V8a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v3"/><path d="M3 11.5a2 2 0 0 1 4 0V13h10v-1.5a2 2 0 0 1 4 0V17H3zM5 17v2.5M19 17v2.5"/>',
  other: '<path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>',
};
const icon = (name, cls = '') => `<svg class="i ${esc(cls)}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ICONS.other}</svg>`;
const catIcon = (id, cls = '') => icon(ICONS[id] ? id : 'other', cls);

function ago(iso) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  if (s < 60 * 86400) return `${Math.floor(s / (7 * 86400))}w ago`;
  return `on ${fmtDate(iso)}`;
}
const shortName = (name) => name.replace(/\(.*?\)/g, '').split(/[\s,]+/).filter(Boolean).slice(0, 2).join(' ');

// ---------- people: avatars, names, comments ----------
const AV_TONES = ['app', 'course', 'kitchen', 'electronics', 'audio', 'membership', 'home', 'fitness'];
function avatar(who, size = '') {
  if (who && who.handle) {
    let h = 0; for (const ch of who.handle) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const initials = (who.name || who.handle).split(/[\s_.]+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('');
    return `<a class="pav ${esc(size)} t-${AV_TONES[h % AV_TONES.length]}" href="#/u/${encodeURIComponent(who.handle)}" aria-label="${esc(who.name)}">${esc(initials)}</a>`;
  }
  return `<span class="pav ${esc(size)} anon">${who && who.label && who.label.startsWith('Owner') ? icon('verified') : icon('user')}</span>`;
}
const personName = (who) => (who && who.handle
  ? `<a class="pname" href="#/u/${encodeURIComponent(who.handle)}"><b>${esc(who.name)}</b></a> <span class="phandle">@${esc(who.handle)}</span>`
  : `<b>${esc((who && who.name) || 'Someone')}</b>`);
const stanceChip = (s) => (s === 'agree' ? `<span class="chip ok stance">${icon('check')}Agrees</span>` : s === 'disagree' ? '<span class="chip bad stance">Disagrees</span>' : '');

function commentHTML(c, child = false) {
  return `<div class="cmt ${child ? 'child' : ''}" data-cmt="${esc(c.id)}">
    ${avatar(c.who)}
    <div class="cbody">
      <div class="who">${personName(c.who)}${c.who.handle ? ` <span class="phandle">· ${esc(c.who.label)}</span>` : ''}${c.byAuthor ? ' <span class="chip sky tiny-chip">wrote the note</span>' : ''}${c.yours ? ' · you' : ''} · <span class="phandle">${ago(c.createdAt)}</span></div>
      ${stanceChip(c.stance)}
      <p>${esc(c.text)}</p>
      <div class="cacts">
        ${c.yours ? `<span class="cact" title="Likes on yours">${icon('heart')}<span>${esc(c.likes)}</span></span>`
          : `<button class="cact ${c.liked ? 'on' : ''}" data-like="${esc(c.id)}" aria-pressed="${esc(c.liked)}" aria-label="Like">${icon('heart')}<span>${esc(c.likes)}</span></button>`}
        <button class="cact" data-replyto="${esc(child ? c.parentId : c.id)}" data-name="${esc(c.who.handle ? '@' + c.who.handle : c.who.name)}">Reply</button>
        ${c.yours ? `<button class="cact" data-del-reply="${esc(c.id)}">Delete</button>` : `<button class="cact" data-report="reply" data-id="${esc(c.id)}">Report</button>`}
      </div>
    </div>
  </div>`;
}

// Likes on comments work wherever a comment appears.
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-like]');
  if (!b) return;
  if (!S.user) { toast('Sign in to like comments.'); viewSignin(location.hash); return; }
  const on = b.getAttribute('aria-pressed') !== 'true';
  const n = b.querySelector('span');
  b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on);
  n.textContent = String(Number(n.textContent) + (on ? 1 : -1));
  try { const r = await api(`/comments/${encodeURIComponent(b.dataset.like)}/like`, { method: 'POST', body: { on } }); n.textContent = String(r.likes); }
  catch (err) { b.setAttribute('aria-pressed', String(!on)); b.classList.toggle('on', !on); n.textContent = String(Number(n.textContent) + (on ? -1 : 1)); toast(err.message); }
});

// Follow buttons, on profiles and in "reviewers worth following".
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-follow]');
  if (!b) return;
  if (!S.user) { toast('Sign in to follow reviewers.'); viewSignin(location.hash); return; }
  const on = b.getAttribute('aria-pressed') !== 'true';
  b.disabled = true;
  try {
    const r = await api(`/u/${encodeURIComponent(b.dataset.follow)}/follow`, { method: 'POST', body: { on } });
    document.querySelectorAll(`[data-follow="${CSS.escape(b.dataset.follow)}"]`).forEach((x) => {
      x.setAttribute('aria-pressed', String(r.following)); x.classList.toggle('secondary', r.following); x.textContent = r.following ? 'Following' : 'Follow';
    });
    document.querySelectorAll(`[data-followers="${CSS.escape(b.dataset.follow)}"]`).forEach((x) => { x.textContent = String(r.followers); });
    toast(r.following ? `Following @${b.dataset.follow}. Their notes show in your Following feed.` : `Unfollowed @${b.dataset.follow}.`);
  } catch (err) { toast(err.message); }
  b.disabled = false;
});
const followBtn = (handle, following, cls = 'sm') => `<button class="btn ${esc(cls)} ${following ? 'secondary' : ''}" data-follow="${esc(handle)}" aria-pressed="${esc(following)}">${following ? 'Following' : 'Follow'}</button>`;

function reviewersBlock(list) {
  if (!list.length) return '';
  return `<div class="sec"><h2>Reviewers worth following</h2></div>
    <div class="hscroll revs">${list.map((r) => `
      <div class="rev">
        ${avatar({ handle: r.handle, name: r.name }, 'lg')}
        <a href="#/u/${encodeURIComponent(r.handle)}" class="rev-name"><b>${esc(r.name)}</b><span>@${esc(r.handle)}</span></a>
        <p class="tiny">${esc(r.bio)}</p>
        <span class="tiny"><b data-followers="${esc(r.handle)}">${esc(r.followers)}</b> followers</span>
        ${followBtn(r.handle, r.following)}
      </div>`).join('')}</div>`;
}

// ---------- a reviewer's public profile ----------
async function viewProfile(handle) {
  const p = await api(`/u/${encodeURIComponent(decodeURIComponent(handle))}`);
  $app.innerHTML = `
    <a href="#/" class="back">${icon('back')}Home</a>
    <section class="card prof-card">
      <div class="prof-top">
        ${avatar({ handle: p.handle, name: p.name }, 'xl')}
        <div class="prof-id"><h1>${esc(p.name)}</h1><span class="phandle">@${esc(p.handle)}${p.sample ? ' · sample profile' : ''}</span></div>
      </div>
      ${p.bio ? `<p class="prof-bio">${esc(p.bio)}</p>` : ''}
      <div class="prof-stats">
        <div><b>${esc(p.stats.notes)}</b><span>reviews</span></div>
        <div><b>${esc(p.stats.helpful)}</b><span>helpful votes</span></div>
        <div><b data-followers="${esc(p.handle)}">${esc(p.stats.followers)}</b><span>followers</span></div>
        <div><b>${esc(p.stats.following)}</b><span>following</span></div>
      </div>
      ${p.badges.length ? `<div class="verdicts">${p.badges.map((b) => `<span class="chip lilac" title="${esc(b.why)}">${icon('sparkle')}${esc(b.label)}</span>`).join('')}</div>` : ''}
      <div class="row mt">${p.yours ? '<a class="btn sm secondary" href="#/settings">Edit profile</a>' : followBtn(p.handle, p.following, '')}</div>
      <p class="tiny mb0">Joined ${fmtMonth(p.joined)}. Only reviews written after living with something, at 3 months, 1 year and 2 years.</p>
    </section>
    <div class="sec"><h2>Reviews</h2><span class="tiny">${esc(p.stats.notes)}</span></div>
    <div>${p.posts.length ? p.posts.map((x) => postHTML(x)).join('') : '<div class="feed-end"><b>No public reviews yet</b></div>'}</div>`;
}

// ---------- Owners' notes: the feed ----------
function verdictChips(p) {
  const c = [];
  const cpClass = p.checkpoint === '2y' ? 'lilac' : p.checkpoint === '1y' ? 'sky' : '';
  c.push(`<span class="chip ${cpClass}">${icon('clock')}${esc(p.checkpointLabel)} in</span>`);
  if (p.rebuy === 'yes') c.push('<span class="chip ok">Would buy again</span>');
  else if (p.rebuy === 'cheaper') c.push('<span class="chip warn">Only if cheaper</span>');
  else if (p.rebuy === 'no') c.push('<span class="chip bad">Wouldn\'t buy again</span>');
  if (p.problem === 'dead') c.push(`<span class="chip bad">Stopped working${p.problemPart ? `: ${esc(p.problemPart.toLowerCase())}` : ''}</span>`);
  else if (p.problem === 'major') c.push(`<span class="chip bad">Major problem${p.problemPart ? `: ${esc(p.problemPart.toLowerCase())}` : ''}</span>`);
  else if (p.problem === 'minor') c.push(`<span class="chip warn">Minor issue${p.problemPart ? `: ${esc(p.problemPart.toLowerCase())}` : ''}</span>`);
  if (p.verified) c.push(`<span class="chip ok">${icon('verified')}Verified</span>`);
  return c.join('');
}

function postHTML(p, { full = false, showProduct = true } = {}) {
  return `<article class="post" data-post="${esc(p.id)}">
    ${showProduct ? `<div class="meta"><span class="av t-${esc(p.categoryId)}">${catIcon(p.categoryId)}</span>
      <div><a href="#/product/${encodeURIComponent(p.product.id)}"><b>${esc(p.product.name)}</b></a>${p.author ? `by <a class="byline" href="#/u/${encodeURIComponent(p.author.handle)}">@${esc(p.author.handle)}</a> · ` : ''}${esc(p.category)} · ${ago(p.createdAt).replace(/^on /, '')}${p.product.demo ? ' · sample' : ''}${p.yours ? ' · <b style="display:inline;color:var(--accent-text)">you</b>' : ''}</div></div>` : (p.author ? `<div class="meta">${avatar({ handle: p.author.handle, name: p.author.name })}<div>${personName(p.author)}</div></div>` : '')}
    <div class="verdicts">${verdictChips(p)}</div>
    ${p.title ? `<h3 class="post-title">${full ? esc(p.title) : `<a href="#/note/${encodeURIComponent(p.id)}">${esc(p.title)}</a>`}</h3>` : ''}
    <p class="text ${full ? 'big' : ''} ${p.story ? 'lede' : ''}">${esc(p.text)}</p>
    ${p.story ? (full ? `<div class="story">${paras(p.story)}</div>` : `<p class="story-peek">${esc(excerpt(p.story, 240))} <a href="#/note/${encodeURIComponent(p.id)}">Read the full post</a></p>`) : ''}
    ${p.media && p.media.length ? mediaHTML(p.media, full) : ''}
    <div class="actions">
      ${voteBtn('note', p)}
      ${full ? '' : `<a class="act" href="#/note/${encodeURIComponent(p.id)}">${icon('msg')}${p.replies ? `<span>${esc(p.replies)}</span> ${p.replies === 1 ? 'comment' : 'comments'}` : 'Comment'}</a>`}
      <button class="act right" data-share="${esc(p.id)}" aria-label="Share">${icon('share')}</button>
      ${full && !p.yours ? `<button class="act" data-report="note" data-id="${esc(p.id)}" aria-label="Report">${icon('flag')}</button>` : ''}
    </div>
    ${!full && p.topComment ? `<a class="peek" href="#/note/${encodeURIComponent(p.id)}">${avatar(p.topComment.who, 'sm')}<span><b>${esc(p.topComment.who.handle ? '@' + p.topComment.who.handle : p.topComment.who.name)}</b> ${p.topComment.stance === 'agree' ? '<i class="st ok">agrees</i> ' : p.topComment.stance === 'disagree' ? '<i class="st bad">disagrees</i> ' : ''}${esc(p.topComment.text)}</span></a>${p.replies > 1 ? `<a class="peek-all" href="#/note/${encodeURIComponent(p.id)}">View all ${esc(p.replies)} comments</a>` : ''}` : ''}
  </article>`;
}
// A post's photos and video. In the feed: up to 4 tiles, the video first, captions on the post page.
const paras = (t) => String(t).split(/\n\s*\n/).map((x) => `<p>${esc(x.trim()).replace(/\n/g, '<br>')}</p>`).join('');
const excerpt = (t, n) => { const x = String(t).replace(/\s+/g, ' ').trim(); return x.length <= n ? x : x.slice(0, x.lastIndexOf(' ', n)) + '…'; };
function mediaHTML(media, full) {
  const list = [...media].sort((a, b) => (a.kind === b.kind ? a.position - b.position : a.kind === 'video' ? -1 : 1)).slice(0, 5);
  const one = (m, i) => m.kind === 'video'
    ? `<figure class="m vid"><video controls playsinline preload="none" poster="${esc(m.poster || '')}" src="${esc(m.url)}" aria-label="${esc(m.caption || 'Owner video')}"></video>${full && m.caption ? `<figcaption>${esc(m.caption)}</figcaption>` : ''}</figure>`
    : `<figure class="m"><button class="zoom" data-zoom="${esc(m.url)}" data-cap="${esc(m.caption || '')}" aria-label="Open photo${m.caption ? ': ' + esc(m.caption) : ''}"><img src="${esc(m.url)}" alt="${esc(m.caption || 'Owner photo')}" loading="lazy" decoding="async" width="${esc(m.width || 1200)}" height="${esc(m.height || 900)}"></button>${full && m.caption ? `<figcaption>${esc(m.caption)}</figcaption>` : ''}</figure>`;
  return `<div class="media n${Math.min(list.length, 4)} ${list[0].kind === 'video' ? 'hasvid' : ''} ${full ? 'full' : ''}">${list.map(one).join('')}</div>`;
}
// Tap a photo to see it large.
document.addEventListener('click', (e) => {
  const z = e.target.closest('[data-zoom]');
  if (!z) return;
  const box = document.createElement('div');
  box.className = 'lightbox';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Photo');
  box.innerHTML = `<img src="${esc(z.dataset.zoom)}" alt="${esc(z.dataset.cap || 'Owner photo')}">${z.dataset.cap ? `<p>${esc(z.dataset.cap)}</p>` : ''}<button class="close" aria-label="Close">×</button>`;
  const close = () => { box.remove(); document.removeEventListener('keydown', esc_); };
  const esc_ = (k) => { if (k.key === 'Escape') close(); };
  box.addEventListener('click', (ev) => { if (ev.target === box || ev.target.closest('.close')) close(); });
  document.addEventListener('keydown', esc_);
  document.body.appendChild(box);
  box.querySelector('.close').focus();
});
const voteBtn = (type, x) => x.yours
  ? `<span class="act" title="Helpful votes on yours">${icon('up')}<span>${esc(x.helpful)}</span> Helpful</span>`
  : `<button class="act ${x.voted ? 'on' : ''}" data-vote="${esc(type)}" data-id="${esc(x.id)}" aria-pressed="${esc(x.voted)}">${icon('up')}<span>${esc(x.helpful)}</span> Helpful</button>`;

async function mountFeed(el, { category = '', sort = 'top' } = {}) {
  let offset = 0;
  el.innerHTML = '<div class="skeleton"></div>';
  const more = async () => {
    const r = await api(`/feed?sort=${sort}&category=${encodeURIComponent(category)}&offset=${offset}`);
    el.querySelector('.skeleton')?.remove();
    el.querySelector('.more-wrap')?.remove();
    if (!r.posts.length && !offset) {
      el.innerHTML = r.needsSignIn
        ? `<div class="feed-end"><div class="tick">${icon('user')}</div><b>Follow reviewers you trust</b><p class="small">Sign in, then follow people whose reviews help you. Their notes show up here.</p><a class="btn sm" href="#/signin">Sign in</a></div>`
        : sort === 'following' && !r.following
          ? `<div class="feed-end"><div class="tick">${icon('user')}</div><b>You're not following anyone yet</b><p class="small">Tap Follow on a reviewer whose notes you found helpful. Their new notes land here.</p></div>`
          : `<div class="feed-end"><div class="tick">${icon('sparkle')}</div><b>No owner notes here yet</b><p class="small">The first ones arrive when owners reach 3 months.</p></div>`;
      return;
    }
    el.insertAdjacentHTML('beforeend', r.posts.map((p) => postHTML(p)).join(''));
    offset = r.next || 0;
    // The feed ends on purpose. More is a button, never an endless scroll.
    el.insertAdjacentHTML('beforeend', r.end
      ? `<div class="feed-end"><div class="tick">${icon('check')}</div><b>You're all caught up</b><p class="small mb0">That's every owner note${category ? ' in this category' : ''} worth reading today. Come back when you're about to buy something.</p></div>`
      : `<div class="more-wrap center"><button class="btn secondary" id="feed-more">Show more owner notes</button></div>`);
    el.querySelector('#feed-more')?.addEventListener('click', more);
  };
  await more();
}

// Helpful votes, sharing and reporting work the same wherever a post or answer appears.
document.addEventListener('click', async (e) => {
  const v = e.target.closest('[data-vote]');
  if (v) {
    if (!S.user) { toast('Sign in to vote. It takes your email and a code.'); viewSignin(location.hash); return; }
    const on = v.getAttribute('aria-pressed') !== 'true';
    const n = v.querySelector('span');
    v.setAttribute('aria-pressed', String(on));
    v.classList.toggle('on', on);
    v.classList.remove('pop'); void v.offsetWidth; if (on) v.classList.add('pop');
    n.textContent = String(Number(n.textContent) + (on ? 1 : -1));
    try { const r = await api('/vote', { method: 'POST', body: { type: v.dataset.vote, id: v.dataset.id, on } }); n.textContent = String(r.helpful); }
    catch (err) { v.setAttribute('aria-pressed', String(!on)); v.classList.toggle('on', !on); n.textContent = String(Number(n.textContent) + (on ? -1 : 1)); toast(err.message); }
    return;
  }
  const sh = e.target.closest('[data-share]');
  if (sh) {
    const url = `${location.origin}/#/note/${sh.dataset.share}`;
    try {
      if (navigator.share) await navigator.share({ title: 'An owner on Verity', url });
      else { await navigator.clipboard.writeText(url); toast('Link copied'); }
    } catch { /* closed the share sheet */ }
    return;
  }
  const rp = e.target.closest('[data-report]');
  if (rp) {
    if (!S.user) { viewSignin(location.hash); return; }
    try { await api('/report', { method: 'POST', body: { type: rp.dataset.report, id: rp.dataset.id } }); toast('Reported. Three reports from different people hide it.'); rp.remove(); }
    catch (err) { toast(err.message); }
    return;
  }
  const add = e.target.closest('[data-action=add-sheet]');
  if (add) { e.preventDefault(); openAddSheet(); }
});

// ---------- Home ----------
async function viewHome() {
  const me = S.user ? await refreshMe() : null;
  const cat = store.get('feedCat', '');
  const sort = store.get('feedSort', 'top');
  let html = demoBanner();
  html += `<a class="search-pill" href="#/shop">${icon('search')}<span>Search “mattress”, “gym”, “laptop”…</span></a>`;
  // Phones: one column, your things first. Bigger screens: the feed in the middle, your things beside it.
  html += '<div class="home-grid"><aside class="home-side" aria-label="Your things">';
  if (!me) html += welcomeBlock();
  else {
    html += storiesRow(me);
    html += checkinNudge(me);
    const push = await pushStatus();
    if (push.state === 'off' && me.items.length && !store.get('pushPromptDismissed', false)) {
      html += `
        <div class="card" id="push-prompt">
          <h3>Want a nudge when a check-in opens?</h3>
          <p class="small muted">At most ${me.week.cap === 1 ? 'one a week' : `${esc(me.week.cap)} a week`}, from ${hourLabel(me.settings.notify.hour)} (you can change it), never after 9pm. Plus a heads-up before a return window or warranty runs out.</p>
          <div class="row"><button class="btn sm" id="push-yes">Turn on</button><button class="btn sm secondary" id="push-no">No thanks</button></div>
        </div>`;
    }
    if (me.reminders.length) {
      html += `<div class="sec"><h2>Worth a look</h2></div><div class="hscroll">${me.reminders.map((r) => `
        <a class="reminder" href="#/item/${encodeURIComponent(r.itemId)}">
          <span class="chip ${r.type === 'renewal' ? 'warn' : 'ok'}">${icon('clock')}${r.type === 'return' ? 'Return window' : r.type === 'warranty' ? 'Warranty' : 'Renewal'}</span>
          <div class="mt" style="margin-top:8px">${esc(r.text)}</div>
        </a>`).join('')}</div>`;
    }
  }
  const revs = await api('/reviewers').then((r) => r.reviewers).catch(() => []);
  html += reviewersBlock(revs.slice(0, 6));
  html += `</aside><section class="home-main" aria-label="Owners' notes"><div class="sec"><h2>From owners, not launch day</h2>
      <div class="seg" role="group" aria-label="Sort notes">
        <button data-sort="top" aria-pressed="${sort === 'top'}">Most helpful</button><button data-sort="new" aria-pressed="${sort === 'new'}">Newest</button><button data-sort="following" aria-pressed="${sort === 'following'}">Following</button>
      </div></div>
    <div class="catbar" role="group" aria-label="Category">
      <button data-cat="" aria-pressed="${!cat}">${icon('sparkle')}All</button>
      ${S.meta.categories.filter((c) => c.id !== 'other').map((c) => `<button data-cat="${esc(c.id)}" aria-pressed="${cat === c.id}">${catIcon(c.id)}${esc(c.label.split(/ & |,/)[0])}</button>`).join('')}
    </div>
    <div id="feed"></div></section></div>`;
  $app.innerHTML = html;

  const feed = document.getElementById('feed');
  const reload = () => mountFeed(feed, { category: store.get('feedCat', ''), sort: store.get('feedSort', 'top') });
  $app.querySelectorAll('[data-sort]').forEach((b) => b.addEventListener('click', () => {
    store.set('feedSort', b.dataset.sort);
    $app.querySelectorAll('[data-sort]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    reload();
  }));
  $app.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => {
    store.set('feedCat', b.dataset.cat);
    $app.querySelectorAll('[data-cat]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    reload();
  }));
  document.getElementById('push-yes')?.addEventListener('click', async () => {
    try { await enablePush(); toast("Done. We'll nudge you when a check-in opens."); }
    catch (e) { toast(e.message); }
    document.getElementById('push-prompt')?.remove();
  });
  document.getElementById('push-no')?.addEventListener('click', () => {
    store.set('pushPromptDismissed', true);
    document.getElementById('push-prompt')?.remove();
    toast('No problem. You can turn them on later in Settings.');
  });
  await reload();
}

function storiesRow(me) {
  const items = me.items.filter((i) => i.status !== 'gone')
    .sort((a, b) => (b.state.due ? 1 : 0) - (a.state.due ? 1 : 0) || a.state.age - b.state.age).slice(0, 15);
  return `<div class="stories" aria-label="Your things">
    <a class="story add" href="#/add" data-action="add-sheet"><div class="ring"><div class="av">${icon('plus')}</div></div><span class="lbl">Add</span></a>
    ${items.map((i) => `<a class="story ${i.state.due ? 'due' : ''}" href="#/${i.state.due ? 'checkin' : 'item'}/${esc(i.id)}">
      <div class="ring"><div class="av t-${esc(i.category.id)}">${catIcon(i.category.id)}</div></div>
      <span class="lbl">${esc(shortName(i.product.name))}</span>${i.state.due ? `<small>${esc(i.state.due.label)}</small>` : ''}
    </a>`).join('')}
  </div>`;
}

function checkinNudge(me) {
  if (!me.items.length) {
    return `<div class="card accent mt">
      <h2>Start with what you already own</h2>
      <p class="muted">The mattress from 2023, the gym membership, the laptop. Things you've had a year or more give the most useful answers, and you can answer about them today.</p>
      <div class="row"><a class="btn" href="#/import">${icon('mail')}Find them in my email</a><a class="btn secondary" href="#/add?backlog">Add one by hand</a></div>
    </div>`;
  }
  const next = me.items.find((i) => i.id === me.next);
  if (next && !me.week.done) {
    return `<a class="nudge" href="#/checkin/${encodeURIComponent(next.id)}">
      <span class="av t-${esc(next.category.id)}">${catIcon(next.category.id)}</span>
      <span class="body"><b>Your ${esc(shortName(next.product.name))}, ${esc(next.state.due.label)} on</b><span>3 quick questions · about 20 seconds</span></span>
      <span class="go">Reply</span>
    </a>`;
  }
  if (next && me.week.done) {
    return `<div class="card soft mt"><b>That's it for this week.</b> <span class="small muted">You asked for ${esc(me.week.cap)} check-in${me.week.cap > 1 ? 's' : ''} a week. ${me.week.freshAt ? `The next one opens ${fmtDate(me.week.freshAt)}.` : ''} <a href="#/checkin/${encodeURIComponent(next.id)}">Answer another anyway</a> (${esc(me.dueCount)} waiting, no rush)</span></div>`;
  }
  return '';
}

function welcomeBlock() {
  return `<section class="welcome mt">
    <div class="stamp"><span>3 months</span><span>1 year</span><span class="on">2 years</span></div>
    <h1>Reviews from people who've lived with it.</h1>
    <p>No launch-day stars. Owners answer at 3 months, 1 year and 2 years, and you see what actually happened: who still uses it, what broke, who'd buy it again.</p>
    <div class="row"><a class="btn" href="#/signin">Join as an owner</a><a class="btn secondary" href="#/shop">Look something up</a></div>
  </section>`;
}
function viewWelcome() { location.hash = '#/'; }

// ---------- The add sheet (centre button) ----------
function openAddSheet() {
  if (!S.user) { viewSignin('#/add'); return; }
  document.querySelector('.sheet-back')?.remove();
  const el = document.createElement('div');
  el.className = 'sheet-back';
  el.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Add">
    <div class="grab"></div>
    <h2>What would you like to add?</h2>
    <div class="sheet-grid">
      <a href="#/add" class="t-mattress">${icon('camera')}<div><b>Something new</b><span>Snap the receipt if you have it</span></div></a>
      <a href="#/add?backlog" class="t-course">${icon('clock')}<div><b>Owned a while</b><span>Answer about it today</span></div></a>
      <a href="#/import" class="t-app">${icon('mail')}<div><b>From my email</b><span>Find past orders, read on this device</span></div></a>
      <a href="#/stuff" class="t-kitchen">${icon('tool')}<div><b>Something broke</b><span>Log it on the thing</span></div></a>
    </div>
    <button class="btn secondary block mt" data-close>Close</button>
  </div>`;
  const close = () => { el.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-close]') || e.target.closest('a')) close(); });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(el);
  el.querySelector('a').focus();
}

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

// ---------- Before you buy: quick search ----------
async function viewShop() {
  const q = store.get('shopQuery', '');
  const cat = store.get('shopCat', '');
  const cats = S.meta.categories.filter((c) => c.id !== 'other');
  $app.innerHTML = `
    ${demoBanner()}
    <h1 class="mt">Before you buy</h1>
    <label class="search-pill">${icon('search')}<span class="sr-only">Search</span><input type="search" id="q" placeholder="What are you about to buy?" value="${esc(q)}" autocomplete="off"></label>
    <div class="tiles" role="group" aria-label="Categories">
      ${cats.map((c) => `<button class="tile" data-cat="${esc(c.id)}" aria-pressed="${cat === c.id}"><div class="box t-${esc(c.id)}">${catIcon(c.id)}</div>${esc(c.label.split(/ & |,/)[0])}</button>`).join('')}
    </div>
    <div id="results"></div>`;
  const load = async () => {
    const qv = document.getElementById('q').value.trim();
    const cv = store.get('shopCat', '');
    store.set('shopQuery', qv);
    const list = await api(`/products?q=${encodeURIComponent(qv)}&category=${encodeURIComponent(cv)}`);
    const out = document.getElementById('results');
    if (!list.length) {
      out.innerHTML = `<div class="empty"><p>Nothing found. If you own it, <a href="#/add">add it</a> and you'll be its first long-term reviewer.</p></div>`;
      return;
    }
    let html = '';
    const proven = list.filter((x) => x.headline).sort((a, b) => b.headline.rebuy - a.headline.rebuy);
    if (!qv && !cv && proven.length) {
      html += `<div class="sec"><h2>Holding up best</h2><span class="tiny">by owners who'd buy again</span></div>
        <div class="hscroll">${proven.slice(0, 6).map(productCard).join('')}</div>`;
    }
    html += `<div class="sec"><h2>${qv || cv ? `${list.length} result${list.length === 1 ? '' : 's'}` : 'Everything tracked'}</h2>${cv ? '<button class="linkbtn" id="clear-cat">Clear category</button>' : ''}</div>`;
    html += list.map(productRow).join('');
    out.innerHTML = html;
    document.getElementById('clear-cat')?.addEventListener('click', () => pickCat(''));
  };
  const pickCat = (id) => {
    store.set('shopCat', id);
    $app.querySelectorAll('.tile').forEach((t) => t.setAttribute('aria-pressed', String(t.dataset.cat === id)));
    load();
  };
  let t;
  document.getElementById('q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 200); });
  $app.querySelectorAll('.tile').forEach((b) => b.addEventListener('click', () => pickCat(store.get('shopCat', '') === b.dataset.cat ? '' : b.dataset.cat)));
  await load();
}

function productCard({ product, owners, headline }) {
  return `<a class="pcard" href="#/product/${encodeURIComponent(product.id)}">
    <div class="hero t-${esc(product.category)}">${catIcon(product.category)}<span class="chip">${pct(headline.rebuy)} would buy again${sim(product)}</span></div>
    <div class="bd"><b>${esc(product.name)}</b><span class="tiny">${sim(product)} ${pct(headline.stillUsing)} still use it · ${oneIn(headline.broke)} had a major problem · ${esc(owners)} owners at ${esc(headline.label)}</span></div>
  </a>`;
}

function productRow({ product, owners, headline, category: catLabel }) {
  return `<a class="prow" href="#/product/${encodeURIComponent(product.id)}">
    <div class="thumb t-${esc(product.category)}">${catIcon(product.category)}</div>
    <div class="bd"><b>${esc(product.name)}</b><span class="tiny">${esc(catLabel)} · ${esc(owners)} owner${owners === 1 ? '' : 's'}</span>
      ${headline
        ? `<div class="nums">${sim(product)}<span><strong>${pct(headline.stillUsing)}</strong> still use it</span><span><strong>${oneIn(headline.broke)}</strong> major problem</span><span>at ${esc(headline.label)}</span></div>`
        : `<div class="nums"><span class="chip warn">Too new to trust</span></div>`}
    </div>
    ${headline ? `<div class="score"><strong>${pct(headline.rebuy)}</strong><span>would buy again</span>${sim(product)}</div>` : ''}
  </a>`;
}

// ---------- The product page ----------
async function viewProduct(id) {
  const [card, talk] = await Promise.all([api(`/products/${encodeURIComponent(id)}`), api(`/talk/${encodeURIComponent(id)}`)]);
  const { product, headline } = card;
  const enoughStats = card.stats.filter((s) => s.enough);
  let selected = headline ? headline.id : null;

  const render = () => {
    const s = card.stats.find((x) => x.id === selected);
    let html = `
      <a href="#/shop" class="back">${icon('back')}Before you buy</a>
      <div class="pgrid"><div class="pmain">
      <section class="phero t-${esc(product.category)}">
        ${catIcon(product.category, 'big')}
        <h1>${esc(product.name)}</h1>
        <div class="sub">${esc(card.category.label)} · ${esc(card.owners)} owner${card.owners === 1 ? '' : 's'} tracked</div>
        ${product.demo ? `<p class="sim-note">${SIM} These owners and every number on this page are made up for the demo${card.info && card.info.real ? ', for a real product' : ''}. They are not real data.</p>` : ''}
      </section>`;
    if (card.info && card.info.real) {
      html += `
        <details class="card basis" open>
          <summary><span class="chip warn">${icon('info')}Simulated numbers</span> <b>What this demo is based on</b></summary>
          <p class="small"><b>The product is real; its owners and their numbers are not. They are simulated for this demo, so don't use them to decide on a purchase. The problems owners run into follow public reports:</b></p>
          <p class="small">${esc(card.info.basedOn)}</p>
          <ul class="sources">${card.info.sources.map((x) => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.title)}</a></li>`).join('')}</ul>
        </details>`;
    }

    if (!headline) {
      html += `
        <div class="card warn">
          <h2>Too new to trust</h2>
          <p class="mb0">Not enough people have owned this long enough for honest numbers. ${card.firstYearAt ? `The first 1-year answers should be in by <b>${fmtMonth(card.firstYearAt)}</b>.` : 'As more owners reach a year, numbers will appear here.'}</p>
          <p class="small mt mb0">Until then, the safest guide is how the brand's earlier products held up (below).</p>
        </div>`;
    } else {
      html += `
        <div class="card">
          <div class="cp-tabs" role="group" aria-label="Checkpoint">
            ${card.stats.map((x) => `<button data-cp="${esc(x.id)}" aria-pressed="${x.id === selected}" ${x.enough ? '' : 'disabled'} title="${x.enough ? '' : `Only ${esc(x.n)} answers so far`}">${esc(x.label)}</button>`).join('')}
          </div>
          <div class="verdict">
            <div class="stat good">${sim(product)}<div class="num">${pct(s.stillUsing)}</div><div class="lbl">still use it</div><div class="moe" title="95% range">${range(s.stillUsingRange)}</div></div>
            <div class="stat bad">${sim(product)}<div class="num">${oneIn(s.broke)}</div><div class="lbl">had a major problem</div><div class="moe" title="95% range">${pct(s.broke)} · ${range(s.brokeRange)}</div></div>
            <div class="stat">${sim(product)}<div class="num">${pct(s.rebuy)}</div><div class="lbl">would buy it again</div><div class="moe" title="95% range">${range(s.rebuyRange)}</div></div>
          </div>
          <div class="facts">
            ${s.rebuyCheaper ? `<div class="fact"><span>Would only rebuy if it were cheaper</span><span>${pct(s.rebuyCheaper)}</span></div>` : ''}
            ${s.valueRatio != null ? `<div class="fact"><span>What owners say it's worth today, vs what they paid</span><span>${pct(s.valueRatio)}</span></div>` : ''}
            ${costPerUseFact(s)}
            ${s.silentShare != null ? `<div class="fact"><span>Owners who stopped answering by ${esc(s.label)} (not counted above)</span><span>${pct(s.silentShare)}</span></div>` : ''}
          </div>
          <p class="tiny mt mb0">Based on ${esc(s.n)} owners at ${esc(s.label)}, ${esc(s.verified)} with a verified purchase (a receipt photo; their answers count double). Each range is where the real figure most likely sits (95% confidence).</p>
        </div>`;
      if (card.regret) {
        const drop = card.regret.from - card.regret.to;
        html += `<div class="card soft"><h3>Early vs late</h3><p class="mb0">At ${esc(card.regret.fromLabel)}, <b>${pct(card.regret.from)}</b> would buy it again. At ${esc(card.regret.toLabel)}, <b>${pct(card.regret.to)}</b>. ${drop > 0.15 ? 'A big drop: it looks better out of the box than it lives.' : drop > 0.05 ? 'Some of the shine wears off.' : 'It holds up about as well as it first seemed.'}</p></div>`;
      }
      if (enoughStats.length >= 2) html += curveChart(enoughStats);
      if (card.baseline) html += `<p class="small muted">Owners rate it higher than <b>${pct(card.baseline.betterThan)}</b> of the other ${esc(card.baseline.peers)} ${esc(card.category.label.toLowerCase())} tracked here, at ${esc(card.baseline.checkpoint)}.</p>`;
    }

    if (card.lineage || card.brand) {
      html += `<div class="card"><h3>Track record</h3>`;
      if (card.lineage) {
        const h = card.lineage.headline;
        html += `<p class="small">Previous model, <a href="#/product/${encodeURIComponent(card.lineage.product.id)}">${esc(card.lineage.product.name)}</a>: ${h ? `${sim(card.lineage.product)} <b>${pct(h.rebuy)}</b> would rebuy at ${esc(h.label)}, ${pct(h.broke)} had a major problem.` : 'not enough data either.'}</p>`;
      }
      if (card.brand) html += `<p class="small mb0">Across ${esc(card.brand.products)} other ${esc(card.brand.name)} product${card.brand.products > 1 ? 's' : ''}: ${sim(product)} <b>${pct(card.brand.rebuy)}</b> of long-term owners would rebuy.</p>`;
      html += `</div>`;
    }
    if (card.failures.parts.length) {
      html += `<div class="card"><h3>What goes wrong, and when</h3>
        ${card.failures.parts.map((f) => `
          <div class="bar"><div class="bar-head"><span>${esc(f.part)}</span><span><b>${pct(f.share)}</b> of owners · usually around month ${esc(f.medianMonth)}</span></div>
          <div class="track"><div class="fill" style="width:${Math.max(2, Math.round(f.share * 100))}%"></div></div></div>`).join('')}
        <p class="tiny mb0">Out of ${esc(card.failures.owners)} owners who've answered at least once.</p></div>`;
    }
    if (s && s.categoryBreakdown && s.categoryQuestion) {
      html += `<div class="card"><h3>${esc(s.categoryQuestion)}</h3>
        ${s.categoryBreakdown.map((b) => `
          <div class="bar neutral"><div class="bar-head"><span>${esc(b.option)}</span><span>${pct(b.share)}</span></div>
          <div class="track"><div class="fill" style="width:${Math.round((b.share || 0) * 100)}%"></div></div></div>`).join('')}
        <p class="tiny mb0">Answers at ${esc(s.label)}.</p></div>`;
    }
    if (card.switching.total >= 5) {
      html += `<div class="card"><h3>When owners gave up, they moved to…</h3>
        ${card.switching.top.map((x) => `<div class="fact"><span>${esc(x.name)}</span><span>${pct(x.share)}</span></div>`).join('')}
        <p class="tiny mt mb0">From ${esc(card.switching.total)} owners who stopped using it.</p></div>`;
    }

    html += `<details class="card soft mt"><summary>How these numbers work</summary>
        <p class="small">Owners are asked at 3 months, 1 year and 2 years. Answers can't be edited later: each is a snapshot of that moment. Checkpoints with fewer than ${esc(card.minSample)} answers aren't shown. Brands can't post, pay or change rankings. People who stopped answering are shown, not hidden, so you can judge whether only the happy owners are left.</p>
      </details></div><div class="pside">`;

    // Owners talking: their notes (most helpful first), then questions to owners.
    html += `<div class="sec"><h2>Owners' notes</h2><span class="tiny">most helpful first</span></div>`;
    html += talk.notes.length
      ? talk.notes.map((p) => postHTML(p, { showProduct: false })).join('')
      : `<p class="small muted">No notes yet. Owners can add one sentence at each check-in.</p>`;

    html += `<div class="sec" id="ask"><h2>Ask an owner</h2><span class="tiny">answered by people who've had it 3+ months</span></div>`;
    html += talk.questions.map(questionHTML).join('') || `<p class="small muted">No questions yet. Ask the first one.</p>`;
    html += `<form class="composer" id="ask-form"><textarea id="ask-text" rows="1" maxlength="300" placeholder="Ask owners something launch reviews can't tell you"></textarea><button class="send" aria-label="Send question">${icon('send')}</button></form>
      <p class="tiny">No names are shown. No links. Only owners of 3+ months can answer.</p>`;

    html += `
      <div class="sticky-cta">
        <div class="price"><b>${headline ? `${pct(headline.rebuy)} would buy again${sim(product)}` : 'Too new to trust'}</b><span class="tiny">${headline ? `${esc(headline.n)} owners at ${esc(headline.label)}` : `${esc(card.owners)} owners so far`}</span></div>
        <a class="btn sm secondary" href="#ask" id="go-ask">${icon('question')}Ask</a>
        <a class="btn sm" href="#/add">I own this</a>
      </div></div></div>`;
    $app.innerHTML = html;
    $app.querySelectorAll('[data-cp]').forEach((b) => b.addEventListener('click', () => { selected = b.dataset.cp; render(); }));
    document.getElementById('go-ask').addEventListener('click', (e) => { e.preventDefault(); document.getElementById('ask').scrollIntoView({ behavior: 'smooth' }); setTimeout(() => document.getElementById('ask-text').focus(), 300); });
    bindTalk();
  };

  function questionHTML(q) {
    const canAnswer = talk.you.canAnswer && !q.yours && !q.answers.some((a) => a.yours);
    return `<div class="qa" data-q="${esc(q.id)}">
      <div class="q">${icon('question')}<span>${esc(q.text)}</span></div>
      <div class="tiny" style="margin:-2px 0 6px 28px">Asked ${ago(q.createdAt)}${q.yours ? ' · by you' : ''} · ${q.answers.length || 'no'} answer${q.answers.length === 1 ? '' : 's'}</div>
      ${q.answers.map((a) => `<div class="a"><div class="body"><span class="who">${esc(a.who)}${a.yours ? ' · you' : ''}</span><p>${esc(a.text)}</p></div>${voteBtn('answer', a)}</div>`).join('')}
      ${canAnswer ? `<button class="btn sm secondary mt" data-answer="${esc(q.id)}">${icon('msg')}Answer as an owner</button>` : ''}
      ${q.yours ? `<button class="linkbtn tiny mt" data-del-q="${esc(q.id)}">Delete my question</button>` : ''}
    </div>`;
  }

  function bindTalk() {
    document.getElementById('ask-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!S.user) { toast('Sign in to ask. Owners answer without seeing who you are.'); viewSignin(location.hash); return; }
      const text = document.getElementById('ask-text').value;
      try {
        await api(`/talk/${encodeURIComponent(id)}/questions`, { method: 'POST', body: { text } });
        Object.assign(talk, await api(`/talk/${encodeURIComponent(id)}`));
        toast("Sent. Owners who've had it a while will see it in their inbox.");
        render();
        document.getElementById('ask').scrollIntoView();
      } catch (err) { toast(err.message); }
    });
    $app.querySelectorAll('[data-answer]').forEach((b) => b.addEventListener('click', () => {
      const box = document.createElement('form');
      box.className = 'composer';
      box.innerHTML = `<textarea rows="2" maxlength="600" placeholder="What happened with yours?"></textarea><button class="send" aria-label="Send answer">${icon('send')}</button>`;
      b.replaceWith(box);
      box.querySelector('textarea').focus();
      box.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await api(`/questions/${b.dataset.answer}/answers`, { method: 'POST', body: { text: box.querySelector('textarea').value } });
          Object.assign(talk, await api(`/talk/${encodeURIComponent(id)}`));
          toast('Answer posted. Thank you.');
          render();
          document.getElementById('ask').scrollIntoView();
        } catch (err) { toast(err.message); }
      });
    }));
    $app.querySelectorAll('[data-del-q]').forEach((b) => b.addEventListener('click', async () => {
      try { await api(`/questions/${b.dataset.delQ}`, { method: 'DELETE' }); Object.assign(talk, await api(`/talk/${encodeURIComponent(id)}`)); render(); }
      catch (err) { toast(err.message); }
    }));
  }
  render();
}

function curveChart(stats) {
  const W = 320, H = 140, padL = 34, padR = 12, padT = 12, padB = 26;
  const x = (i) => padL + (i * (W - padL - padR)) / (stats.length - 1);
  const y = (v) => padT + (1 - v) * (H - padT - padB);
  const line = (key) => stats.map((s, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(s[key]).toFixed(1)}`).join(' ');
  const dots = (key, color) => stats.map((s, i) => `<circle cx="${x(i)}" cy="${y(s[key])}" r="3.5" fill="${esc(color)}"><title>${esc(s.label)}: ${pct(s[key])}</title></circle>`).join('');
  const grid = [0, 0.5, 1].map((v) => `<line x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${padL - 6}" y="${y(v) + 4}" text-anchor="end" font-size="10" fill="var(--ink-3)">${v * 100}%</text>`).join('');
  const labels = stats.map((s, i) => `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" font-size="10" fill="var(--ink-3)">${esc(s.label)}</text>`).join('');
  return `<div class="card chart"><h3>How it changes with time</h3>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Share still using it and share who would rebuy, by checkpoint">
      ${grid}${labels}
      <path d="${line('stillUsing')}" fill="none" stroke="var(--mint)" stroke-width="2.5"/>
      <path d="${line('rebuy')}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-dasharray="5 4"/>
      ${dots('stillUsing', 'var(--mint)')}${dots('rebuy', 'var(--accent)')}
    </svg>
    <div class="legend"><span><i style="background:var(--mint)"></i>Still use it</span><span><i style="background:var(--accent)"></i>Would rebuy</span></div>
  </div>`;
}

// ---------- You: your profile and your stuff ----------
async function viewStuff() {
  const me = await refreshMe();
  const email = (S.user && S.user.email) || '';
  const live = me.items.filter((i) => i.status !== 'gone');
  let html = `
    <div class="profile">
      <div class="big-av" aria-hidden="true">${esc((email[0] || '?').toUpperCase())}</div>
      <div class="stats">
        <div><b>${me.items.length}</b><span>things</span></div>
        <div><b>${esc(me.impact.answers)}</b><span>answers</span></div>
        <div><b>${num(me.impact.readers)}</b><span>shoppers helped</span></div>
      </div>
    </div>
    <p class="small muted" style="margin-top:-4px">${esc(email)}${me.account && !me.account.countsPublicly ? ` · your answers start counting ${fmtDate(me.account.countsFrom)}` : ''}</p>
    <div class="row"><a class="btn sm" href="#/add" data-action="add-sheet">${icon('plus')}Add</a><a class="btn sm secondary" href="#/import">${icon('mail')}Import from email</a><a class="btn sm secondary" href="#/settings">${icon('settings')}Settings</a></div>`;
  if (me.predictions) {
    html += `<div class="card mint mt"><b>Your predictions:</b> <span class="small">right about ${esc(me.predictions.right)} of ${esc(me.predictions.total)} things you said you would (or wouldn't) still use after a year.</span></div>`;
  }
  html += `<div class="sec"><h2>Your stuff</h2><span class="tiny">receipts, warranties, check-ins</span></div>`;
  if (!me.items.length) {
    html += `<div class="empty"><p>Nothing here yet.</p><div class="row" style="justify-content:center"><a class="btn" href="#/import">Find past purchases in my email</a><a class="btn secondary" href="#/add?backlog">Add one by hand</a></div></div>`;
  } else {
    html += `<div class="grid3t">${me.items.map((i) => `
      <a class="gtile t-${esc(i.category.id)}" href="#/item/${encodeURIComponent(i.id)}" title="${esc(i.product.name)}">
        ${i.state.due ? '<span class="flag" aria-label="Check-in waiting"></span>' : ''}
        ${catIcon(i.category.id, 'big')}
        <div><b>${esc(i.product.name)}</b><small>${i.status === 'gone' ? 'no longer owned' : ownedFor(i.state.age)}${i.breaks.length ? ` · ${i.breaks.length} problem${i.breaks.length > 1 ? 's' : ''}` : ''}</small></div>
      </a>`).join('')}</div>
      <p class="tiny mt">${live.length} you still own. Something broke? Open it and tap “Something broke”. It records the date, which is what shoppers need.</p>`;
  }
  html += `<div class="sec"><h2>Account</h2></div>
    <div class="menu">
      <a href="#/settings">${icon('settings')}Settings and notifications${icon('chev', 'chev')}</a>
      <a href="#/privacy">${icon('shield')}Privacy: what's stored and who sees it${icon('chev', 'chev')}</a>
      <a href="#/inbox">${icon('chat')}Inbox: questions and replies${icon('chev', 'chev')}</a>
    </div>`;
  $app.innerHTML = html;
}

// ---------- The check-in, as a chat ----------
async function viewCheckin(id) {
  const me = await refreshMe();
  const item = me.items.find((x) => x.id === id);
  if (!item || !item.state.due) {
    $app.innerHTML = `<div class="empty"><p>No check-in is open for this right now.</p><a class="btn secondary" href="#/inbox">Back to inbox</a></div>`;
    return;
  }
  const cat = item.category;
  const cp = item.state.due;
  const a = { checkpoint: cp.id, valueToday: Math.round(item.pricePaid * 0.7 / 100) * 100 };
  const said = {}; // what each answer looked like as a chat bubble

  const steps = [
    { id: 'usage', q: `It's been ${cp.label} with your ${shortName(item.product.name)}. Do you still use it?`,
      opts: [['daily', 'Most days'], ['weekly', 'Every week or so'], ['rarely', 'Rarely'], ['stopped', 'I stopped using it'], ['gone', "Don't have it any more"]] },
    { id: 'goneReason', q: 'What happened to it?', when: () => a.usage === 'gone', opts: [['sold', 'Sold it'], ['gave away', 'Gave it away'], ['broke', 'It broke'], ['returned', 'Returned it'], ['other', 'Something else']] },
    { id: 'problem', q: 'Has anything gone wrong?', opts: [['none', 'Nothing'], ['minor', 'Minor annoyance'], ['major', 'A major problem'], ['dead', 'It stopped working']] },
    { id: 'problemPart', q: 'Oh no. What went wrong, and roughly when?', when: () => a.problem && a.problem !== 'none', chips: cat.parts },
    { id: 'rebuy', q: `Would you buy it again at ${money(item.pricePaid)}?`, opts: [['yes', 'Yes'], ['cheaper', 'Only if cheaper'], ['no', 'No']] },
    { id: 'valueToday', q: 'Knowing what you know now, what would you pay for it today?', range: true },
    { id: 'categoryAnswer', q: cat.question && cat.question.text, when: () => !!cat.question, category: true },
    { id: 'replacedBy', q: 'What replaced it?', when: () => a.usage === 'stopped' || a.usage === 'gone', text: 'A different brand, home workouts, nothing…', optional: true },
    { id: 'note', q: 'Last one, optional: one sentence for someone about to buy it?', textarea: true, optional: true },
  ];
  let step = 0;
  const active = () => steps.filter((s) => !s.when || s.when());
  const nowTime = () => esc(new Date().toLocaleTimeString(LOC(), { hour: 'numeric', minute: '2-digit' }));

  $app.innerHTML = `
    <div class="chat-wrap">
      <div class="chat-head">
        <a href="#/inbox" class="icon-btn" aria-label="Later, back to inbox">${icon('back')}</a>
        <span class="av t-${esc(cat.id)}">${catIcon(cat.id)}</span>
        <div class="t"><b>Your ${esc(item.product.name)}</b><span>${esc(cp.label)} check-in · about 20 seconds</span></div>
      </div>
      <div class="chat-log" id="log" aria-live="polite"></div>
      <div class="quick" id="quick"></div>
    </div>`;
  const log = document.getElementById('log');
  const quick = document.getElementById('quick');

  const renderLog = (typing) => {
    const list = active();
    let html = `<span class="day-pill">Owned for ${ownedFor(item.state.age)}</span>`;
    for (let k = 0; k < step; k++) {
      const s = list[k];
      html += `<div class="bubble in">${esc(s.q)}</div><div class="bubble out">${esc(said[s.id] ?? '')}<span class="time">${nowTime()}</span></div>`;
    }
    html += typing ? '<div class="bubble in typing" aria-label="typing"><i></i><i></i><i></i></div>' : `<div class="bubble in">${esc(list[step].q)}</div>`;
    log.innerHTML = html;
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
  };

  const renderQuick = () => {
    const s = active()[step];
    let h = '';
    if (s.opts) {
      h = s.opts.map(([v, l]) => `<button type="button" data-v="${esc(v)}">${esc(l)}</button>`).join('');
    } else if (s.chips) {
      const maxMonth = Math.max(1, Math.round(item.state.age / 30.44));
      h = `<div class="full"><label for="pm">Roughly which month of owning it? (1–${esc(maxMonth)})</label><input type="number" id="pm" min="1" max="${esc(maxMonth)}" value="${esc(a.problemMonth || maxMonth)}" inputmode="numeric" style="width:90px"><span class="tiny">Then tap what went wrong</span></div>`
        + s.chips.map((p) => `<button type="button" data-chip="${esc(p)}">${esc(p)}</button>`).join('');
    } else if (s.range) {
      const step = niceStep((item.pricePaid * 1.5) / 150);
      const max = Math.max(step * 10, Math.ceil((item.pricePaid * 1.5) / step) * step);
      h = `<div class="full"><div class="range-out" id="rv">${money(a.valueToday)}</div>
        <input type="range" id="range" min="0" max="${max}" step="${step}" value="${esc(a.valueToday)}" aria-label="Value today">
        <button class="btn sm" id="send">Send</button>
        <div class="row spread tiny" style="width:100%"><span>${money(0)}</span><span>You paid ${money(item.pricePaid)}</span><span>${money(max)}</span></div></div>`;
    } else if (s.category) {
      const q = cat.question;
      h = q.type === 'choice'
        ? q.options.map((o) => `<button type="button" data-v="${esc(o)}">${esc(o)}</button>`).join('')
        : `<form class="composer" id="cform"><input type="number" id="num" min="0" max="31" inputmode="numeric" placeholder="Number of ${esc(q.unit || 'times')}s" style="border:0;min-height:40px;background:transparent"><button class="send" aria-label="Send">${icon('send')}</button></form>`;
    } else if (s.text || s.textarea) {
      h = `<form class="composer" id="cform"><textarea id="txt" rows="1" maxlength="${s.textarea ? 280 : 80}" placeholder="${esc(s.text || 'Shown to shoppers without your name')}"></textarea><button class="send" aria-label="Send">${icon('send')}</button></form>
        ${s.optional ? '<button type="button" data-skip>Skip</button>' : ''}`;
    }
    if (step > 0) h += `<button type="button" data-undo>${icon('undo')} Undo</button>`;
    quick.innerHTML = h;

    quick.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => {
      a[s.id] = b.dataset.v;
      if (s.id === 'problem' && b.dataset.v === 'none') { a.problemPart = null; a.problemMonth = null; }
      said[s.id] = b.textContent;
      advance();
    }));
    quick.querySelectorAll('[data-chip]').forEach((b) => b.addEventListener('click', () => {
      a.problemPart = b.dataset.chip;
      a.problemMonth = Number(document.getElementById('pm').value) || null;
      said[s.id] = `${b.dataset.chip}${a.problemMonth ? `, around month ${a.problemMonth}` : ''}`;
      advance();
    }));
    const range = document.getElementById('range');
    if (range) {
      range.addEventListener('input', () => { a.valueToday = Number(range.value); document.getElementById('rv').textContent = money(a.valueToday); });
      document.getElementById('send').addEventListener('click', () => { said[s.id] = money(a.valueToday); advance(); });
    }
    document.getElementById('cform')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (s.category) {
        const v = document.getElementById('num').value;
        if (v === '') { toast('Type a number, 0 is fine'); return; }
        a.categoryAnswer = v; said[s.id] = v;
      } else {
        const v = document.getElementById('txt').value.trim();
        if (!v && !s.optional) return;
        if (s.text) a.replacedBy = v; else a.note = v;
        said[s.id] = v || 'Skip';
      }
      advance();
    });
    quick.querySelector('[data-skip]')?.addEventListener('click', () => { if (s.text) a.replacedBy = ''; else a.note = ''; said[s.id] = 'Skip'; advance(); });
    quick.querySelector('[data-undo]')?.addEventListener('click', () => { step--; show(false); });
    quick.querySelector('textarea, input[type=number]:not(#pm)')?.focus({ preventScroll: true });
  };

  const show = (withTyping = true) => {
    if (!withTyping) { renderLog(false); renderQuick(); return; }
    quick.innerHTML = '';
    renderLog(true);
    setTimeout(() => { renderLog(false); renderQuick(); }, 420);
  };

  const advance = async () => {
    if (step < active().length - 1) { step++; show(); return; }
    quick.innerHTML = '';
    renderLog(false);
    log.insertAdjacentHTML('beforeend', `<div class="bubble out">${esc(said.note ?? '')}<span class="time">${nowTime()}</span></div>`);
    try {
      const made = await api(`/items/${item.id}/checkins`, { method: 'POST', body: a });
      await thankYou(item, cp, a.note ? made.id : null);
    } catch (e) { toast(e.message); step = active().length - 1; show(false); }
  };
  show();
}

// ---------- Inbox ----------
async function viewInbox() {
  const [me, box] = await Promise.all([refreshMe(), api('/inbox')]);
  const due = me.items.filter((i) => i.state.due && i.status !== 'gone');
  const answered = box.myQuestions.filter((q) => q.answers.length);
  let html = `<h1 class="mt">Inbox</h1><p class="small muted">Check-ins, questions you can answer, and replies. Nothing here expires, so answer whenever suits you.</p>`;

  html += `<div class="sec"><h2>Check-ins</h2><span class="tiny">${me.week.done ? "this week's is done" : `${esc(me.week.cap)} a week, your setting`}</span></div>`;
  html += due.length
    ? `<div class="chats">${due.map((i) => `<a class="chatrow" href="#/checkin/${encodeURIComponent(i.id)}">
        <span class="av t-${esc(i.category.id)}">${catIcon(i.category.id)}</span>
        <div class="bd"><div class="top"><b>Your ${esc(i.product.name)}</b><time>${esc(i.state.due.label)}</time></div>
        <div class="prev">${esc(i.state.due.label)} on: do you still use it?</div></div>
        <span class="count ${me.week.done ? 'quiet' : ''}">1</span></a>`).join('')}</div>`
    : `<p class="small muted">Nothing to answer right now.</p>`;

  html += `<div class="sec"><h2>Questions you can answer</h2><span class="tiny">things you've owned 3+ months</span></div>`;
  html += box.toAnswer.length
    ? `<div class="chats">${box.toAnswer.map((q) => `<a class="chatrow" href="#/answer/${encodeURIComponent(q.product.id)}/${esc(q.id)}">
        <span class="av t-electronics">${icon('question')}</span>
        <div class="bd"><div class="top"><b>${esc(q.product.name)}</b><time>${ago(q.createdAt).replace(/ ago$|^on /g, "")}</time></div>
        <div class="prev">${esc(q.text)}</div></div>
        <span class="count quiet">${esc(q.answers)}</span></a>`).join('')}</div>`
    : `<p class="small muted">${me.items.length ? 'No open questions about your things. When shoppers ask about something you own, it shows up here.' : 'Add things you own, and questions from shoppers about them will show up here.'}</p>`;

  if (box.myQuestions.length) {
    html += `<div class="sec"><h2>Your questions</h2><span class="tiny">${answered.length} answered</span></div>
      <div class="chats">${box.myQuestions.map((q) => `<a class="chatrow" href="#/product/${encodeURIComponent(q.product.id)}">
        <span class="av t-course">${icon('chat')}</span>
        <div class="bd"><div class="top"><b>${esc(q.text)}</b><time>${ago(q.createdAt).replace(/ ago$|^on /g, "")}</time></div>
        <div class="prev">${q.answers.length ? `${esc(q.answers[q.answers.length - 1].who)}: ${esc(q.answers[q.answers.length - 1].text)}` : `${esc(q.product.name)} · waiting for owners`}</div></div>
        ${q.answers.length ? `<span class="count">${q.answers.length}</span>` : ''}</a>`).join('')}</div>`;
  }
  if (box.replies.length) {
    html += `<div class="sec"><h2>Replies to your notes</h2></div>
      <div class="chats">${box.replies.map((r) => `<a class="chatrow" href="#/note/${encodeURIComponent(r.noteId)}">
        <span class="av t-mattress">${icon('msg')}</span>
        <div class="bd"><div class="top"><b>${esc(r.product)}</b><time>${ago(r.createdAt).replace(/ ago$|^on /g, "")}</time></div>
        <div class="prev">${esc(r.text)}</div></div></a>`).join('')}</div>`;
  }
  $app.innerHTML = html;
}

// ---------- One owner note, with replies ----------
async function viewNote(id) {
  const { post, comments, total, debate } = await api(`/notes/${encodeURIComponent(id)}`);
  let sort = store.get('commentSort', 'top');
  let replyTo = null; // { id, name }
  let stance = null;
  const sides = debate.agree + debate.disagree;
  const agreePct = sides ? Math.round((debate.agree / sides) * 100) : 0;
  const sorted = () => (sort === 'new' ? [...comments].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)) : comments);
  $app.innerHTML = `
    <a href="#/" class="back">${icon('back')}Home</a>
    <div class="note-grid"><div>
    ${postHTML(post, { full: true })}
    ${sides ? `
      <div class="card debate">
        <div class="debate-head"><b>The debate</b><span class="tiny">${esc(sides)} ${sides === 1 ? 'person took' : 'people took'} a side</span></div>
        <div class="debate-bar" role="img" aria-label="${esc(debate.agree)} agree, ${esc(debate.disagree)} disagree">
          <span class="yes" style="width:${agreePct}%"></span><span class="no" style="width:${100 - agreePct}%"></span></div>
        <div class="debate-legend"><span><i class="dot yes"></i>${esc(debate.agree)} agree with this owner</span><span><i class="dot no"></i>${esc(debate.disagree)} disagree</span></div>
      </div>` : ''}
    </div><div>
    <div class="sec"><h2>Comments</h2><span class="tiny">${esc(total)}</span>
      <div class="seg" role="group" aria-label="Sort comments"><button data-csort="top" aria-pressed="${sort === 'top'}">Top</button><button data-csort="new" aria-pressed="${sort === 'new'}">Newest</button></div></div>
    <div class="card thread" id="comments"></div>
    <form class="comment-box" id="reply-form">
      <div class="replying" id="replying" hidden><span></span><button type="button" class="linkbtn" id="cancel-reply" aria-label="Cancel reply">×</button></div>
      <div class="seg stance-pick" id="stance" role="group" aria-label="Your side">
        <button type="button" data-st="agree" aria-pressed="false">Agree</button><button type="button" data-st="disagree" aria-pressed="false">Disagree</button><button type="button" data-st="" aria-pressed="true">Just commenting</button>
      </div>
      <div class="composer"><textarea id="reply-text" rows="1" maxlength="500" placeholder="${S.user ? 'Add a comment…' : 'Sign in to comment'}"></textarea><button class="send" aria-label="Post comment">${icon('send')}</button></div>
    </form>
    <p class="tiny">You appear as your public profile if you have one, otherwise as “Owner, 1 year” or “Shopper”. No links.</p>
    </div></div>`;
  const list = document.getElementById('comments');
  const draw = () => {
    list.innerHTML = comments.length ? sorted().map((c) => commentHTML(c) + (c.replies.length ? `<div class="children">${c.replies.map((r) => commentHTML({ ...r, parentId: c.id }, true)).join('')}</div>` : '')).join('')
      : '<p class="small muted mb0">No comments yet. Do you agree with this owner?</p>';
  };
  draw();
  const setReply = (r) => {
    replyTo = r;
    const box = document.getElementById('replying');
    box.hidden = !r;
    if (r) box.querySelector('span').textContent = `Replying to ${r.name}`;
    document.getElementById('stance').hidden = !!r;
    if (r) document.getElementById('reply-text').focus();
  };
  $app.querySelectorAll('[data-csort]').forEach((b) => b.addEventListener('click', () => {
    sort = b.dataset.csort; store.set('commentSort', sort);
    $app.querySelectorAll('[data-csort]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    draw();
  }));
  $app.querySelectorAll('[data-st]').forEach((b) => b.addEventListener('click', () => {
    stance = b.dataset.st || null;
    $app.querySelectorAll('[data-st]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  }));
  list.addEventListener('click', async (e) => {
    const r = e.target.closest('[data-replyto]');
    if (r) { if (!S.user) { viewSignin(location.hash); return; } setReply({ id: r.dataset.replyto, name: r.dataset.name }); return; }
    const d = e.target.closest('[data-del-reply]');
    if (d) { try { await api(`/replies/${d.dataset.delReply}`, { method: 'DELETE' }); viewNote(id); } catch (err) { toast(err.message); } }
  });
  document.getElementById('cancel-reply').addEventListener('click', () => setReply(null));
  document.getElementById('reply-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!S.user) { viewSignin(location.hash); return; }
    try {
      await api(`/notes/${encodeURIComponent(id)}/replies`, { method: 'POST', body: { text: document.getElementById('reply-text').value, parentId: replyTo ? replyTo.id : null, stance: replyTo ? null : stance } });
      viewNote(id);
    } catch (err) { toast(err.message); }
  });
}

// ---------- Answering a shopper's question ----------
async function viewAnswer(productId, qid) {
  const talk = await api(`/talk/${encodeURIComponent(productId)}`);
  const q = talk.questions.find((x) => x.id === qid);
  if (!q) { $app.innerHTML = `<div class="empty"><p>That question is gone.</p><a class="btn secondary" href="#/inbox">Back to inbox</a></div>`; return; }
  $app.innerHTML = `
    <a href="#/inbox" class="back">${icon('back')}Inbox</a>
    <div class="chat-wrap" style="min-height:auto;border-radius:20px;margin:0 0 14px">
      <div class="chat-log">
        <span class="day-pill">A shopper asked ${ago(q.createdAt)}</span>
        <div class="bubble in">${esc(q.text)}</div>
        ${q.answers.map((a) => `<div class="bubble in" style="opacity:.85"><b class="tiny" style="display:block">${esc(a.who)}</b>${esc(a.text)}</div>`).join('')}
      </div>
    </div>
    ${talk.you.canAnswer
      ? `<form class="composer" id="ans"><textarea id="ans-text" rows="2" maxlength="600" placeholder="What happened with yours?"></textarea><button class="send" aria-label="Send answer">${icon('send')}</button></form>
         <p class="tiny">Shown as “Owner, ${talk.you.ownedDays >= 365 ? `${Math.floor(talk.you.ownedDays / 365)} year${talk.you.ownedDays >= 730 ? 's' : ''}` : `${Math.floor(talk.you.ownedDays / 30.44)} months`}”. Never your name.</p>`
      : `<p class="small muted">Owners can answer after 3 months with it.</p>`}
    <a class="btn secondary block mt" href="#/product/${encodeURIComponent(productId)}">See this product's card</a>`;
  document.getElementById('ans')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api(`/questions/${qid}/answers`, { method: 'POST', body: { text: document.getElementById('ans-text').value } });
      toast('Answer posted. Thank you.');
      location.hash = '#/inbox';
    } catch (err) { toast(err.message); }
  });
}

// ---------- Add a purchase ----------
async function viewAdd(backlog) {
  const isBacklog = !!backlog;
  const yearAgo = new Date(Date.now() - 400 * DAY).toISOString().slice(0, 10);
  const [products, mySettings] = await Promise.all([api('/products'), api('/settings').catch(() => null)]);
  const defs = (mySettings && mySettings.defaults) || { returnWindowDays: 7, warrantyMonths: 12 };
  $app.innerHTML = `
    <a href="#/stuff" class="back">${icon('back')}Your stuff</a>
    <h1 class="mt">${isBacklog ? "Something you've owned a while" : 'Add a purchase'}</h1>
    <p class="muted small">${isBacklog
      ? "If you've had it for over 3 months, you can answer its current check-in right away. We only ask about now, not how you felt back then."
      : "Nothing is asked today. You'll get a few questions at 3 months, 1 year and 2 years."}</p>
    <form id="f" novalidate>
      <label class="field"><span>What is it?</span>
        <input type="text" id="name" list="plist" placeholder="e.g. office chair, yoga course" autocomplete="off" required>
        <datalist id="plist">${products.map((p) => `<option value="${esc(p.product.name)}">`).join('')}</datalist>
      </label>
      <div class="grid2" id="newfields">
        <label class="field"><span>Brand</span><input type="text" id="brand" placeholder="Optional"></label>
        <label class="field"><span>Category</span><select id="category">${S.meta.categories.map((c) => `<option value="${esc(c.id)}">${esc(c.label)}</option>`).join('')}</select></label>
      </div>
      <div class="grid2">
        <label class="field"><span id="pricelbl">Price paid (${curSymbol()})</span><input type="number" id="price" min="1" inputmode="numeric" required></label>
        <label class="field"><span>Bought on (roughly is fine)</span><input type="date" id="date" max="${today()}" value="${isBacklog ? yearAgo : today()}" required></label>
      </div>
      <div class="grid2">
        <label class="field"><span>Return window (days)</span><input type="number" id="ret" min="0" value="${isBacklog ? 0 : esc(defs.returnWindowDays)}" inputmode="numeric"></label>
        <label class="field"><span>Warranty (months)</span><input type="number" id="war" min="0" value="${esc(defs.warrantyMonths)}" inputmode="numeric"></label>
      </div>
      <label class="field"><span>Receipt photo (optional, makes your answers count double)</span><input type="file" id="receipt" accept="image/*"></label>
      <details class="card soft"><summary>Optional extras</summary>
        <label class="field mt"><span>A note to yourself in two years: why are you buying this?</span>
          <textarea id="capsule" maxlength="500" placeholder="Sealed until two years after purchase."></textarea></label>
        <fieldset class="field"><span class="small"><b>Will you still be using it a year from now?</b> We'll show you at the 1-year mark.</span>
          <div class="row mt"><label><input type="radio" name="pred" value="yes"> Yes</label><label><input type="radio" name="pred" value="no"> Probably not</label><label><input type="radio" name="pred" value="" checked> Skip</label></div>
        </fieldset>
      </details>
      <p class="tiny" id="err" role="alert"></p>
      <button class="btn block" type="submit">Save</button>
    </form>`;

  const byName = new Map(products.map((p) => [p.product.name.toLowerCase(), p.product]));
  const $name = document.getElementById('name');
  const sync = () => {
    const match = byName.get($name.value.trim().toLowerCase());
    document.getElementById('newfields').style.display = match ? 'none' : '';
    const catId = match ? match.category : document.getElementById('category').value;
    document.getElementById('pricelbl').textContent = category(catId).kind === 'subscription' ? `Price per year (${curSymbol()})` : `Price paid (${curSymbol()})`;
  };
  $name.addEventListener('input', sync);
  document.getElementById('category').addEventListener('change', sync);

  document.getElementById('f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('err');
    const btn = e.target.querySelector('button[type=submit]');
    err.textContent = '';
    const name = $name.value.trim();
    if (!name) { err.textContent = 'Say what it is.'; return; }
    const match = byName.get(name.toLowerCase());
    const body = {
      pricePaid: document.getElementById('price').value,
      purchasedAt: document.getElementById('date').value,
      returnWindowDays: document.getElementById('ret').value,
      warrantyMonths: document.getElementById('war').value,
      timeCapsule: document.getElementById('capsule').value,
      prediction: (document.querySelector('input[name=pred]:checked') || {}).value || null,
    };
    if (match) body.productId = match.id;
    else body.newProduct = { name, brand: document.getElementById('brand').value, category: document.getElementById('category').value };
    btn.disabled = true;
    try {
      const file = document.getElementById('receipt').files[0];
      if (file) body.receipt = await shrinkImage(file);
      const { id } = await api('/items', { method: 'POST', body });
      const me = await refreshMe();
      const item = me.items.find((i) => i.id === id);
      if (item && item.state.due) {
        toast('Saved. Its check-in is open now.');
        location.hash = `#/checkin/${id}`;
      } else {
        toast(`Saved. First questions in ${item.state.next.inDays} days.`);
        location.hash = `#/item/${id}`;
      }
    } catch (ex) {
      err.textContent = ex.message;
      btn.disabled = false;
    }
  });
}

// Resize receipt photos in the browser so uploads stay small.
function shrinkImage(file, max = 1200) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.75));
    };
    img.onerror = () => reject(new Error("Couldn't read that image"));
    img.src = url;
  });
}

// ---------- One item ----------
const USAGE_LABEL = { daily: 'Use it most days', weekly: 'Use it weekly', rarely: 'Rarely use it', stopped: 'Stopped using it', gone: "Don't have it any more" };
const PROBLEM_LABEL = { none: 'Nothing wrong', minor: 'Minor annoyance', major: 'Major problem', dead: 'Stopped working' };
const REBUY_LABEL = { yes: 'Would buy again', cheaper: 'Only if cheaper', no: 'Would not buy again' };

async function viewItem(id) {
  const me = await refreshMe();
  const i = me.items.find((x) => x.id === id);
  if (!i) { $app.innerHTML = '<div class="empty">Not found. <a href="#/stuff">Back</a></div>'; return; }
  const bought = Date.parse(i.purchasedAt);
  const warrantyEnd = i.warrantyMonths ? new Date(bought + i.warrantyMonths * 30.44 * DAY) : null;
  const returnEnd = i.returnWindowDays ? new Date(bought + i.returnWindowDays * DAY) : null;
  const sub = i.category.kind === 'subscription';

  let html = `
    <a href="#/stuff" class="back">${icon('back')}Your stuff</a>
    <h1 class="mt">${esc(i.product.name)}</h1>
    <p class="muted small">Owned ${ownedFor(i.state.age)} · <a href="#/product/${encodeURIComponent(i.product.id)}">See what other owners say</a></p>
    ${i.state.due ? `<div class="card accent"><h3>Your ${esc(i.state.due.label)} check-in is open</h3><a class="btn" href="#/checkin/${encodeURIComponent(i.id)}">Answer (about 20 seconds)</a></div>` : ''}
    <div class="timeline">${i.state.timeline.map((t) => `<div class="tl ${esc(t.status)}"><b>${esc(t.label)}</b>${t.status === 'answered' ? 'Answered' : t.status === 'due' ? 'Open now' : t.status === 'missed' ? 'Before you joined' : fmtDate(t.at)}</div>`).join('')}</div>`;

  if (i.checkins.length) {
    html += `<div class="card"><h3>Your snapshots</h3>${i.checkins.map((c) => `
      <div class="fact"><span><b>${esc(S.meta.checkpoints.find((x) => x.id === c.checkpoint).label)}</b><br><span class="tiny">${fmtDate(c.createdAt)}</span></span>
      <span class="small">${USAGE_LABEL[c.usage]}<br>${PROBLEM_LABEL[c.problem]}${c.problemPart ? ` (${esc(c.problemPart)})` : ''}<br>${REBUY_LABEL[c.rebuy]}</span></div>
      ${c.note ? `<p class="small muted">“${esc(c.note)}”</p>` : ''}`).join('')}
      <p class="tiny mt mb0">Snapshots can't be edited. That's what makes them trustworthy.${i.counted === false ? " You own more than one of these; only the one you've had longest counts for shoppers." : ''}</p></div>`;
  }

  html += `<div class="card"><h3>Details</h3><div class="facts">
    <div class="fact"><span>Paid</span><span>${money(i.pricePaid)}${sub ? ' per year' : ''}</span></div>
    <div class="fact"><span>Bought</span><span>${fmtDate(i.purchasedAt)}</span></div>
    ${returnEnd ? `<div class="fact"><span>Return window</span><span>${returnEnd > new Date() ? `until ${fmtDate(returnEnd)}` : 'closed'}</span></div>` : ''}
    ${warrantyEnd ? `<div class="fact"><span>Warranty</span><span>${warrantyEnd > new Date() ? `until ${fmtDate(warrantyEnd)}` : `ended ${fmtDate(warrantyEnd)}`}</span></div>` : ''}
    ${i.merchant ? `<div class="fact"><span>Bought from</span><span>${esc(i.merchant)}</span></div>` : ''}
    <div class="fact"><span>Receipt</span><span>${i.receipt ? `<a href="/api/receipts/${encodeURIComponent(i.receipt)}" target="_blank" rel="noopener">View</a>` : `<label class="linkbtn">Add photo<input type="file" id="addreceipt" accept="image/*" hidden></label>`}</span></div>
  </div></div>`;

  if (i.capsule) {
    html += `<div class="card soft"><h3>Time capsule</h3>${i.capsule.sealed
      ? `<p class="muted mb0">Sealed. Opens ${fmtDate(i.capsule.opensAt)}.</p>`
      : `<p class="capsule mb0">“${esc(i.capsule.text)}”</p><p class="tiny mt mb0">What you wrote when you bought it.</p>`}</div>`;
  }
  if (i.predictionReveal) {
    html += `<div class="card soft"><h3>Your prediction</h3><p class="mb0 small">${i.predictionReveal.revealed
      ? `When you bought it you said you would ${i.prediction === 'yes' ? '' : '<b>not</b> '}still be using it after a year.`
      : 'Sealed until the 1-year mark.'}</p></div>`;
  }

  if (i.status !== 'gone') {
    html += `<details class="card" id="brokebox"><summary>Something broke or went wrong?</summary>
      <p class="small muted mt">Log it now so the date is exact. It shows up in the "what goes wrong, and when" chart for shoppers.</p>
      <div class="chips" id="parts">${i.category.parts.map((p) => `<button type="button" class="opt" aria-pressed="false" data-part="${esc(p)}">${esc(p)}</button>`).join('')}</div>
      <div class="grid2 mt">
        <label class="field"><span>How bad?</span><select id="sev"><option value="minor">Minor annoyance</option><option value="major" selected>Major problem</option><option value="dead">Stopped working</option></select></label>
        <label class="field"><span>When?</span><input type="date" id="bdate" value="${today()}" max="${today()}" min="${esc(i.purchasedAt.slice(0, 10))}"></label>
      </div>
      <button class="btn block" id="logbreak" disabled>Log it</button>
    </details>`;
  }
  if (i.breaks.length) {
    html += `<div class="card"><h3>Problems you've logged</h3>${i.breaks.map((b) => `<div class="fact"><span>${esc(b.part)}</span><span class="small">${esc(PROBLEM_LABEL[b.severity])}, month ${esc(b.month)}</span></div>`).join('')}</div>`;
  }
  html += `<button class="btn danger block mt" id="del">Remove from my stuff</button>
    <p class="tiny mt">Removing deletes this item and its answers. Shoppers will no longer see them counted.</p>`;
  $app.innerHTML = html;

  let part = null;
  document.querySelectorAll('#parts .opt').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('#parts .opt').forEach((x) => x.setAttribute('aria-pressed', 'false'));
    b.setAttribute('aria-pressed', 'true');
    part = b.dataset.part;
    document.getElementById('logbreak').disabled = false;
  }));
  document.getElementById('logbreak')?.addEventListener('click', async () => {
    try {
      await api(`/items/${i.id}/breaks`, { method: 'POST', body: { part, severity: document.getElementById('sev').value, date: document.getElementById('bdate').value } });
      toast('Logged. Sorry it happened. Check your warranty above.');
      viewItem(id);
    } catch (e) { toast(e.message); }
  });
  document.getElementById('addreceipt')?.addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { await api(`/items/${i.id}/receipt`, { method: 'POST', body: { receipt: await shrinkImage(f) } }); toast('Receipt saved. Your answers now count double.'); viewItem(id); }
    catch (ex) { toast(ex.message); }
  });
  document.getElementById('del').addEventListener('click', async () => {
    if (!confirm(`Remove ${i.product.name} and its answers? This can't be undone.`)) return;
    await api(`/items/${i.id}`, { method: 'DELETE' });
    toast('Removed.');
    location.hash = '#/stuff';
  });
}


// Honest about when an answer reaches shoppers.
function countingNote(me, item, productName) {
  if (item && item.counted === false) return `Saved. You have more than one of these, and only the one you've had longest counts for shoppers, so each owner has one voice.`;
  if (!me.account.countsPublicly) return `Saved. It starts counting in what shoppers see on ${fmtDate(me.account.countsFrom)}. New accounts wait a few days, which makes it harder for anyone to invent owners.`;
  return `Your answer is now part of what shoppers see for ${esc(productName)}.`;
}

async function thankYou(item, cp, postId = null) {
  const me = await refreshMe();
  const fresh = me.items.find((i) => i.id === item.id);
  const card = await api(`/products/${encodeURIComponent(item.product.id)}?owner=1`);
  const h = card.stats.find((s) => s.id === cp.id);
  let html = `
    <div class="card accent">
      <h2>Thank you. That's done.</h2>
      <p class="muted mb0">${countingNote(me, fresh, item.product.name)}</p>
    </div>`;
  if (h && h.n) {
    html += `<div class="card"><h3>How other owners answered at ${esc(cp.label)}</h3>
      <div class="verdict">
        <div class="stat"><div class="num">${pct(h.stillUsing)}</div><div class="lbl">still use it</div></div>
        <div class="stat bad"><div class="num">${pct(h.broke)}</div><div class="lbl">major problem</div></div>
        <div class="stat"><div class="num">${pct(h.rebuy)}</div><div class="lbl">would rebuy</div></div>
      </div><p class="tiny mb0">${esc(h.n)} owners${h.enough ? '' : `, not enough yet to show shoppers (needs ${esc(card.minSample)})`}.</p></div>`;
  }
  if (fresh && fresh.capsule && !fresh.capsule.sealed) {
    html += `<div class="card soft"><h3>Your time capsule just opened</h3><p class="capsule mb0">“${esc(fresh.capsule.text)}”</p></div>`;
  }
  if (fresh && fresh.predictionReveal && fresh.predictionReveal.revealed && cp.id === '1y') {
    const c = fresh.checkins.find((x) => x.checkpoint === '1y');
    const using = c && (c.usage === 'daily' || c.usage === 'weekly');
    const right = (fresh.prediction === 'yes') === using;
    html += `<div class="card soft"><h3>Your prediction</h3><p class="mb0">A year ago you said you'd ${fresh.prediction === 'yes' ? '' : 'probably not '}still be using it. ${right ? 'You called it.' : "Didn't go as planned, and that's useful to know."}</p></div>`;
  }
  if (postId) html += `<div class="card" id="grow"><h3>Make it a full post</h3>
    <p class="small muted">Shoppers trust posts with detail: what happened, when, and a photo of it. Optional, and you can add to it for 7 days.</p>
    <button class="btn secondary" id="grow-open">${icon('plus')}Add a write-up, photos or a video</button></div>`;
  html += `<div class="row"><a class="btn" href="#/inbox">Back to inbox</a><a class="btn secondary" href="#/product/${encodeURIComponent(item.product.id)}">See the full card</a></div>`;
  $app.innerHTML = html;
  if (postId) document.getElementById('grow-open').addEventListener('click', () => postEditor(document.getElementById('grow'), postId));
}

// Turning a short note into a full post: a title, a write-up, up to 4 photos and one video.
// Files are read in this browser and sent as data; a video also gets a still taken from it.
const MEDIA_MAX = { image: { n: 4, mb: 6 }, video: { n: 1, mb: 25 } };
async function postEditor(box, postId) {
  let media = [];
  box.innerHTML = `<h3>Make it a full post</h3>
    <label class="field"><span>Title</span><input type="text" id="pe-title" maxlength="100" placeholder="e.g. Where my headphones cracked, and why"></label>
    <label class="field"><span>The full story</span><textarea id="pe-story" rows="7" maxlength="4000" placeholder="What happened and when? What did you try? What would you tell someone about to buy it? Leave a blank line between paragraphs."></textarea></label>
    <p class="tiny" id="pe-count">0 / 4000. No links.</p>
    <div class="row"><button class="btn" id="pe-save">Save write-up</button></div>
    <h3 class="mt">Photos and a video</h3>
    <p class="small muted">Up to 4 photos (JPEG, PNG or WebP, 6 MB each) and one video (MP4 or WebM, 25 MB). Show the problem, the part, or the thing in daily use. Avoid faces and addresses.</p>
    <div class="pe-media" id="pe-media"></div>
    <div class="row"><label class="btn secondary">${icon('camera')}Add photos<input type="file" id="pe-img" accept="image/jpeg,image/png,image/webp" multiple hidden></label>
    <label class="btn secondary">${icon('play')}Add a video<input type="file" id="pe-vid" accept="video/mp4,video/webm" hidden></label></div>
    <p class="tiny" id="pe-status" aria-live="polite"></p>
    <a class="btn ghost" href="#/note/${encodeURIComponent(postId)}">See your post</a>`;
  const $ = (id) => box.querySelector('#' + id);
  const status = (t) => { $('pe-status').textContent = t; };
  $('pe-story').addEventListener('input', () => { $('pe-count').textContent = `${$('pe-story').value.length} / 4000. No links.`; });
  $('pe-save').addEventListener('click', async () => {
    try { await api(`/checkins/${postId}/story`, { method: 'POST', body: { title: $('pe-title').value, story: $('pe-story').value } }); toast('Write-up saved'); }
    catch (e) { toast(e.message); }
  });
  const draw = () => {
    $('pe-media').innerHTML = media.map((m) => `<div class="pe-tile">${m.kind === 'video' ? `<img src="${esc(m.poster || '')}" alt=""><span class="badge">${icon('play')}</span>` : `<img src="${esc(m.url)}" alt="">`}
      <button class="linkbtn" data-rm="${esc(m.id)}">Remove</button></div>`).join('');
  };
  $('pe-media').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-rm]'); if (!b) return;
    try { await api(`/media/${b.dataset.rm}`, { method: 'DELETE' }); media = media.filter((m) => m.id !== b.dataset.rm); draw(); }
    catch (err) { toast(err.message); }
  });
  const readAsData = (file) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error("Couldn't read that file")); r.readAsDataURL(file); });
  const videoStill = (file) => new Promise((ok) => {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
    const url = URL.createObjectURL(file); v.src = url;
    const done = (x) => { URL.revokeObjectURL(url); ok(x); };
    v.onloadeddata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 2); };
    v.onseeked = () => { try { const c = document.createElement('canvas'); const k = Math.min(1, 960 / v.videoWidth); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); done({ poster: c.toDataURL('image/jpeg', 0.82), width: v.videoWidth, height: v.videoHeight }); } catch { done({}); } };
    v.onerror = () => done({});
    setTimeout(() => done({}), 8000);
  });
  const imgSize = (data) => new Promise((ok) => { const i = new Image(); i.onload = () => ok({ width: i.naturalWidth, height: i.naturalHeight }); i.onerror = () => ok({}); i.src = data; });
  const upload = async (file, kind) => {
    const lim = MEDIA_MAX[kind];
    if (media.filter((m) => m.kind === kind).length >= lim.n) { toast(kind === 'video' ? 'One video per post.' : 'Up to 4 photos per post.'); return; }
    if (file.size > lim.mb * 1024 * 1024) { toast(`That file is over ${lim.mb} MB.`); return; }
    status(`Uploading ${file.name}…`);
    try {
      const data = await readAsData(file);
      const extra = kind === 'video' ? await videoStill(file) : await imgSize(data);
      const r = await api(`/checkins/${postId}/media`, { method: 'POST', body: { kind, data, ...extra } });
      media.push({ id: r.id, kind, url: kind === 'image' ? data : null, poster: extra.poster || null });
      draw(); status('');
    } catch (e) { status(''); toast(e.message); }
  };
  $('pe-img').addEventListener('change', async (e) => { for (const f of e.target.files) await upload(f, 'image'); e.target.value = ''; });
  $('pe-vid').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) await upload(f, 'video'); e.target.value = ''; });
}

// ---------- Import from email ----------
// Emails are read in this browser by email-import.js. Only rows the person ticks are sent to the server.
async function viewImport() {
  const E = window.VerityEmail;
  const me = await refreshMe();
  const known = await api('/products');

  $app.innerHTML = `
    <a href="#/stuff" class="back">${icon('back')}Your stuff</a>
    <h1 class="mt">Find past purchases in your email</h1>
    <p class="muted">Order confirmations already know what you bought, when, and for how much. Your email is read here, in this browser. Nothing is uploaded except the purchases you tick on the next screen.</p>
    <p class="small muted">Because your emails never leave this device, we can't check them, so imported purchases aren't marked as verified. Add a receipt photo to any of them later to verify it.</p>

    <div class="card">
      <h3>Your whole mailbox (.mbox file)</h3>
      <p class="small muted">Finds everything at once. Works with exports from Gmail (Google Takeout), Apple Mail and Thunderbird. Big files are fine: it reads them in pieces.</p>
      <details class="small"><summary>How to export from Gmail</summary>
        <ol>
          <li>Open <b>takeout.google.com</b> and click <b>Deselect all</b>.</li>
          <li>Scroll to <b>Mail</b> and tick it. To keep the file small, click <b>All Mail data included</b> and pick only labels like Purchases or Inbox.</li>
          <li>Click <b>Next step</b>, then <b>Create export</b>. Google emails you a download link.</li>
          <li>Download the .zip, unzip it, and pick the <b>.mbox</b> file inside (Takeout → Mail).</li>
        </ol>
      </details>
      <label class="btn mt">Choose .mbox file<input type="file" id="mbox" accept=".mbox,.mbx,application/mbox,text/plain" hidden></label>
    </div>

    <div class="card">
      <h3>A few order emails (.eml files)</h3>
      <p class="small muted">In Gmail, open the email, click <b>⋮</b> then <b>Download message</b>. In Outlook or Apple Mail, drag the email onto your desktop.</p>
      <label class="btn secondary">Choose .eml files<input type="file" id="eml" accept=".eml,message/rfc822" multiple hidden></label>
    </div>

    <div class="card">
      <h3>Paste one email</h3>
      <textarea id="paste" placeholder="Paste the subject line, then the email text"></textarea>
      <button class="btn secondary mt" id="parsepaste">Find the purchase</button>
    </div>
    <div id="status" role="status" aria-live="polite"></div>`;

  const status = document.getElementById('status');
  const showReview = (cands, scanned) => renderReview(dedupeAgainstVault(E.dedupe(cands), me.items), scanned, known);

  document.getElementById('mbox').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const found = [];
    let scanned = 0;
    status.innerHTML = `<div class="card soft"><b>Reading ${esc(file.name)}…</b><div class="meter"><i id="bar" style="width:0%"></i></div><div class="tiny" id="sofar">Starting</div></div>`;
    const bar = document.getElementById('bar');
    const sofar = document.getElementById('sofar');
    try {
      await E.scanMbox(file, {
        onMessage: (raw) => {
          scanned++;
          if (!E.looksLikeOrder(raw)) return;
          const c = E.parseMessage(raw);
          if (c) found.push({ ...c, origin: 'email' });
        },
        onProgress: (p) => {
          bar.style.width = `${Math.round(p * 100)}%`;
          sofar.textContent = `${Number(scanned).toLocaleString(LOC())} emails read · ${found.length} possible purchases`;
        },
      });
      showReview(found, scanned);
    } catch (ex) {
      status.innerHTML = `<div class="card warn">Couldn't read that file: ${esc(ex.message)}</div>`;
    }
  });

  document.getElementById('eml').addEventListener('change', async (e) => {
    const files = [...e.target.files];
    if (!files.length) return;
    const found = [];
    for (const f of files) {
      const c = E.parseMessage(await f.text(), { force: true });
      if (c) found.push({ ...c, origin: 'email' });
    }
    showReview(found, files.length);
  });

  document.getElementById('parsepaste').addEventListener('click', () => {
    const text = document.getElementById('paste').value.trim();
    if (!text) { toast('Paste an email first.'); return; }
    const c = E.parseMessage(text, { force: true });
    showReview(c ? [{ ...c, origin: 'paste' }] : [], 1);
  });
}

// Marks rows that are already in My stuff (same name, bought within 3 days).
function dedupeAgainstVault(cands, items) {
  return cands.map((c) => {
    const dup = c.date && items.some((i) => i.product.name.toLowerCase() === c.name.toLowerCase()
      && Math.abs(Date.parse(i.purchasedAt) - Date.parse(c.date)) <= 3 * DAY);
    return { ...c, duplicate: !!dup };
  });
}

// Purchases below this are ticked off by default in an import (₹500, about 10 in most currencies).
const worthTracking = () => ({ INR: 500, JPY: 1000 }[moneyFmt().cur] || 10);

function renderReview(cands, scanned, known) {
  const rows = cands
    .map((c) => {
      // A bare "$" counts as the site's currency where that is written "$" too (USD, CAD, AUD…).
      const same = !c.currency || c.currency === moneyFmt().cur || (c.sign === '$' && curSymbol() === '$');
      const price = same && c.price != null ? Math.round(c.price) : '';
      const checked = !c.duplicate && c.date && price !== '' && price >= worthTracking() && c.confidence >= 1.5;
      return { ...c, price, foreign: !same ? (c.sign ? `${c.sign}${c.price}` : `${c.currency} ${c.price}`) : null, checked };
    })
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  if (!rows.length) {
    $app.innerHTML = `
      <div class="card soft"><h2>No purchases found</h2>
      <p class="muted">Read ${num(scanned)} email${scanned === 1 ? '' : 's'} and didn't find anything that looks like an order confirmation. Try a different file or label, or <a href="#/add?backlog">add things by hand</a>.</p>
      <a class="btn secondary" href="#/import">Try again</a></div>`;
    return;
  }

  const catOptions = (sel) => S.meta.categories.map((c) => `<option value="${esc(c.id)}" ${c.id === sel ? 'selected' : ''}>${esc(c.label)}</option>`).join('');
  $app.innerHTML = `
    <a href="#/import" class="back">${icon('back')}Start over</a>
    <h1 class="mt">Found ${rows.length} possible purchase${rows.length === 1 ? '' : 's'}</h1>
    <p class="muted small">From ${num(scanned)} email${scanned === 1 ? '' : 's'}. Tick the things worth tracking: skip groceries, gifts and one-off small stuff. If a name matches a product other owners have, pick it from the suggestions so your answers count together.</p>
    <div class="row small"><button class="linkbtn" id="all">Tick all</button><button class="linkbtn" id="none">Untick all</button></div>
    <datalist id="known">${known.map((p) => `<option value="${esc(p.product.name)}">`).join('')}</datalist>
    <div id="rows" class="mt">${rows.map((r, i) => `
      <div class="card import-row ${r.checked ? '' : 'off'}" data-i="${i}">
        <div class="head">
          <input type="checkbox" ${r.checked ? 'checked' : ''} aria-label="Import ${esc(r.name)}">
          <input type="text" class="nm" value="${esc(r.name)}" list="known" aria-label="Product name">
        </div>
        <div class="grid3">
          <label><span>Category</span><select class="cat">${catOptions(r.category)}</select></label>
          <label><span>Price paid (${curSymbol()})</span><input type="number" class="pr" min="1" inputmode="numeric" value="${esc(r.price)}"></label>
          <label><span>Bought on</span><input type="date" class="dt" max="${today()}" value="${esc(r.date || '')}"></label>
        </div>
        <div class="row mt tiny">
          ${r.merchant ? `<span>${esc(r.merchant)}</span>` : ''}
          ${r.duplicate ? '<span class="chip">already in My stuff</span>' : ''}
          ${r.foreign ? `<span class="chip warn">was ${esc(r.foreign)}: enter what it cost in ${curSymbol()}</span>` : r.price === '' ? '<span class="chip warn">price not found</span>' : !r.priceSure ? '<span class="chip warn">check the price</span>' : ''}
          ${!r.date ? '<span class="chip warn">date not found</span>' : ''}
          ${r.date && (Date.now() - Date.parse(r.date)) / DAY >= 91 ? '<span class="chip ok">check-in open right away</span>' : ''}
        </div>
        <div class="tiny mt" title="${esc(r.subject)}">“${esc(r.subject.slice(0, 90))}${r.subject.length > 90 ? '…' : ''}”</div>
      </div>`).join('')}</div>
    <div class="sticky-bar"><p class="tiny" id="ierr" role="alert"></p><button class="btn block" id="go"></button></div>`;

  const $rows = [...document.querySelectorAll('.import-row')];
  const count = () => {
    const n = $rows.filter((el) => el.querySelector('input[type=checkbox]').checked).length;
    const go = document.getElementById('go');
    go.textContent = n ? `Add ${n} to My stuff` : 'Tick something to add';
    go.disabled = !n;
  };
  $rows.forEach((el) => el.querySelector('input[type=checkbox]').addEventListener('change', (e) => {
    el.classList.toggle('off', !e.target.checked);
    count();
  }));
  const setAll = (v) => { $rows.forEach((el) => { el.querySelector('input[type=checkbox]').checked = v; el.classList.toggle('off', !v); }); count(); };
  document.getElementById('all').addEventListener('click', () => setAll(true));
  document.getElementById('none').addEventListener('click', () => setAll(false));
  count();

  document.getElementById('go').addEventListener('click', async () => {
    const err = document.getElementById('ierr');
    err.textContent = '';
    const picked = [];
    let invalid = 0;
    for (const el of $rows) {
      if (!el.querySelector('input[type=checkbox]').checked) continue;
      const r = rows[Number(el.dataset.i)];
      const nm = el.querySelector('.nm'), pr = el.querySelector('.pr'), dt = el.querySelector('.dt');
      const ok = { nm: !!nm.value.trim(), pr: Number(pr.value) > 0, dt: !!dt.value && dt.value <= today() };
      nm.classList.toggle('invalid', !ok.nm); pr.classList.toggle('invalid', !ok.pr); dt.classList.toggle('invalid', !ok.dt);
      if (!ok.nm || !ok.pr || !ok.dt) { invalid++; continue; }
      picked.push({
        origin: r.origin,
        row: { name: nm.value.trim(), category: el.querySelector('.cat').value, pricePaid: Number(pr.value), purchasedAt: dt.value, merchant: r.merchant },
      });
    }
    if (invalid) { err.textContent = `${invalid} ticked row${invalid > 1 ? 's need' : ' needs'} a name, price and date (marked in orange).`; return; }
    const go = document.getElementById('go');
    go.disabled = true;
    go.textContent = 'Adding…';
    try {
      let added = 0, dueNow = 0, skipped = [];
      for (const origin of ['email', 'paste']) {
        const items = picked.filter((p) => p.origin === origin).map((p) => p.row);
        if (!items.length) continue;
        const res = await api('/items/bulk', { method: 'POST', body: { source: origin, items } });
        added += res.added; dueNow += res.dueNow; skipped = skipped.concat(res.skipped);
      }
      $app.innerHTML = `
        <div class="card accent">
          <h2>Added ${esc(added)} thing${added === 1 ? '' : 's'} to My stuff</h2>
          <p class="muted mb0">${dueNow ? `${esc(dueNow)} of them ${dueNow === 1 ? 'has' : 'have'} been yours long enough to answer a check-in right away. Answers from long-time owners are the ones shoppers can't find anywhere else.` : "None of them is old enough for a check-in yet. We'll ask when they reach 3 months."}</p>
        </div>
        ${skipped.length ? `<p class="small muted">Skipped ${skipped.length} already in My stuff: ${skipped.map(esc).join(', ')}.</p>` : ''}
        <div class="row">${dueNow ? '<a class="btn" href="#/">Answer the first one</a>' : ''}<a class="btn secondary" href="#/stuff">See My stuff</a></div>`;
    } catch (ex) {
      err.textContent = ex.message;
      go.disabled = false;
      count();
    }
  });
}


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
