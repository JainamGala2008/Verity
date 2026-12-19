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
