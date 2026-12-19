// Every setting the server reads, in one place. All come from environment variables
// (see .env.example). Setting BASE_URL means "this is the live site", which turns on
// the stricter checks below.
const path = require('path');
const { proxyHops } = require('./client-ip');
const { isCurrency, isLocale } = require('./money');

const flag = (v, dflt) => (v == null || v === '' ? dflt : ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase()));
const num = (v, dflt) => (v == null || v === '' || Number.isNaN(Number(v)) ? dflt : Number(v));

function loadConfig(env = process.env) {
  const baseUrl = String(env.BASE_URL || '').replace(/\/+$/, '');
  const production = !!baseUrl;
  const cfg = {
    production,
    port: num(env.PORT, 4173),
    baseUrl,
    dataDir: env.DATA_DIR || path.join(__dirname, '..', 'data'),
    // Sample products and owners: on for local use, off on the live site unless asked for.
    demo: flag(env.DEMO_MODE, !production),
    vapidSubject: env.VAPID_SUBJECT || (production ? '' : 'mailto:push@verity.example'),
    email: {
      provider: String(env.EMAIL_PROVIDER || '').toLowerCase(), // resend | postmark | (empty = print codes)
      apiKey: env.EMAIL_API_KEY || '',
      from: env.EMAIL_FROM || '',
    },
    newAccountDays: num(env.NEW_ACCOUNT_DAYS, 3),
    // Shown on the privacy page as the address for privacy questions.
    contactEmail: env.CONTACT_EMAIL || '',
    // The one currency every price on the site is in (ISO code), and how numbers and dates are
    // written (LOCALE; by default the usual one for the currency, e.g. en-IN for INR).
    currency: String(env.CURRENCY || 'INR').trim().toUpperCase(),
    locale: String(env.LOCALE || '').trim(),
    // How many proxies sit in front of the app (1 on Fly.io, Railway, Render). 0 = none.
    trustProxy: proxyHops(env.TRUST_PROXY),
    pushEveryMin: Math.max(1, num(env.PUSH_EVERY_MIN, 15)),
    backupDir: env.BACKUP_DIR || '',
    backupKeep: Math.max(1, num(env.BACKUP_KEEP, 14)),
    allowConsoleCodes: flag(env.ALLOW_CONSOLE_CODES, !production),
    // Demo only: with sample data on and no email service, the sign-in screen shows the code itself,
    // so anyone trying the demo (judges on their own phones) can sign in. Never for a real site.
    showCodes: flag(env.SHOW_CODES_ON_SCREEN, flag(env.DEMO_MODE, !production) && !env.EMAIL_PROVIDER),
  };
  if (!cfg.backupDir) cfg.backupDir = path.join(cfg.dataDir, 'backups');
  return cfg;
}

// Problems that would make the live site broken or unsafe. The server refuses to start with any.
function checkConfig(cfg) {
  const problems = [];
  if (cfg.baseUrl) {
    let u;
    try { u = new URL(cfg.baseUrl); } catch { problems.push('BASE_URL is not a valid address (e.g. https://yourdomain.com)'); }
    if (u && u.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(u.hostname)) {
      problems.push('BASE_URL must start with https:// (sign-in cookies and notifications need HTTPS)');
    }
    if (u && u.pathname !== '/') problems.push('BASE_URL must be just the site address, with no path');
  }
  if (cfg.production && !/^(mailto:|https:\/\/)/.test(cfg.vapidSubject)) {
    problems.push('VAPID_SUBJECT must be set to a contact you own, e.g. mailto:you@yourdomain (push services use it)');
  }
  if (Number.isNaN(cfg.trustProxy)) problems.push('TRUST_PROXY must be how many proxies sit in front of the app: 0, 1, 2… (1 on Fly.io, Railway and Render)');
  const { provider, apiKey, from } = cfg.email;
  if (provider && !['resend', 'postmark'].includes(provider)) problems.push('EMAIL_PROVIDER must be resend or postmark');
  if (provider && !apiKey) problems.push('EMAIL_API_KEY is missing');
  if (provider && !/@/.test(from)) problems.push('EMAIL_FROM is missing (e.g. "Verity <codes@yourdomain>")');
  if (!provider && !cfg.allowConsoleCodes) {
    problems.push('No email service set: nobody could sign in. Set EMAIL_PROVIDER, EMAIL_API_KEY and EMAIL_FROM (or ALLOW_CONSOLE_CODES=1 to print codes in the log while testing)');
  }
  if (!(cfg.newAccountDays >= 0)) problems.push('NEW_ACCOUNT_DAYS must be 0 or more');
  if (!isCurrency(cfg.currency)) problems.push(`CURRENCY must be a currency code such as INR, USD, GBP or EUR (got "${cfg.currency}")`);
  if (cfg.locale && !isLocale(cfg.locale)) problems.push(`LOCALE must be a language tag such as en-IN or en-US (got "${cfg.locale}")`);
  if (cfg.demo && cfg.currency !== 'INR') problems.push('The sample data is priced in rupees, so it only works with CURRENCY=INR. Set DEMO_MODE=0 to use another currency');
  return problems;
}

module.exports = { loadConfig, checkConfig };
