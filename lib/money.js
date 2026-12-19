// The site's one currency. Every price on the site is in it: what owners paid, what they'd pay
// today, cost per use. Set with CURRENCY (and optionally LOCALE) before the site has any prices;
// the database remembers it, and the server won't start if it later changes (lib/db.js would
// otherwise read every stored price in the new currency).

// How numbers and dates are written for each currency, unless LOCALE says otherwise.
const LOCALES = {
  INR: 'en-IN', USD: 'en-US', GBP: 'en-GB', EUR: 'en-IE', CAD: 'en-CA', AUD: 'en-AU', NZD: 'en-NZ',
  SGD: 'en-SG', AED: 'en-AE', ZAR: 'en-ZA', JPY: 'ja-JP', CHF: 'de-CH', SEK: 'sv-SE', BRL: 'pt-BR', MXN: 'es-MX',
};

const isCurrency = (c) => typeof c === 'string' && Intl.supportedValuesOf('currency').includes(c);
const isLocale = (l) => { try { return Intl.NumberFormat.supportedLocalesOf([l]).length > 0; } catch { return false; } };

// { currency, locale, symbol, format(n) }: format(21000) → "₹21,000", "$21,000", "€21,000".
function moneyFormat({ currency = 'INR', locale } = {}) {
  const loc = locale || LOCALES[currency] || 'en';
  const nf = new Intl.NumberFormat(loc, { style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 0 });
  const symbol = (nf.formatToParts(0).find((p) => p.type === 'currency') || {}).value || currency;
  return { currency, locale: loc, symbol, format: (n) => (n == null || !Number.isFinite(Number(n)) ? '–' : nf.format(Math.round(Number(n)))) };
}

module.exports = { moneyFormat, isCurrency, isLocale, LOCALES };
