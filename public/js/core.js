'use strict';
// Verity front end: shared state, formatting and escaping helpers, the API client, colour themes.
// The page loads public/js/*.js in order as plain scripts (see index.html); they share one global scope.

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
// ---------- theme (chosen in Settings › Appearance) ----------
// One look: Verity blue, from the stylesheet. Light is the default; dark, or follow the device.
// The browser's own bar colour for each.
const THEME_BAR = { light: '#f3f6f9', dark: '#0b1026' };

const DEVICE_DEFAULTS = { theme: 'light', text: 'm', motion: 'system', start: 'home' };
// The app was renamed Verity with new colours: start everyone once on the new look (light, Verity colours).
if (store.get('pref:brand') !== 'verity') {
  try { localStorage.removeItem('pref:theme'); localStorage.removeItem('pref:palette'); } catch { /* storage unavailable */ }
  store.set('pref:brand', 'verity');
}
// There used to be 14 colour sets to choose from; everyone is on Verity blue now.
try { localStorage.removeItem('pref:palette'); } catch { /* storage unavailable */ }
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
  document.querySelectorAll('meta[name=theme-color]').forEach((m) => { m.content = dark ? THEME_BAR.dark : THEME_BAR.light; });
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
