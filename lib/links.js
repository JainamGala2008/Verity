// Spotting links in what people write, so nobody can advertise.
//
// What counts as a link:
// - anything with "://" (https://, ftp://, the "hxxp://" trick), or a web address like
//   mystore.xyz, bit.ly/abc, t.me/channel, deals@mystore.com
// - the same thing disguised: "mystore dot com", "mystore[.]com", "mystore (dot) com",
//   "mystore . com", full-width dots, or invisible characters between the letters
//
// What doesn't: saying where you bought something. A big shop's bare name, like "amazon.in" or
// "flipkart.com", is allowed, because it tells shoppers something and advertises nobody. With
// anything after it ("amazon.in/dp/…", "flipkart.com?affid=…") it's a link again, since that's
// where affiliate codes go. Things that only look like addresses ("node.js", "3.5mm", "e.g.",
// "Rs.500", "Mr.Smith") are fine, because those endings aren't web address endings.

// Big shops and brands people buy from, allowed as a bare name only.
const SHOPS = new Set([
  'amazon.in', 'amazon.com', 'flipkart.com', 'myntra.com', 'ajio.com', 'nykaa.com', 'meesho.com',
  'snapdeal.com', 'tatacliq.com', 'croma.com', 'reliancedigital.in', 'vijaysales.com', 'jiomart.com',
  'bigbasket.com', 'blinkit.com', 'swiggy.com', 'decathlon.in', 'ikea.com', 'pepperfry.com',
  'urbanladder.com', 'lenskart.com', 'firstcry.com', 'apple.com', 'samsung.com', 'mi.com',
  'oneplus.in', 'bestbuy.com', 'walmart.com', 'target.com', 'ebay.com',
]);

// Web address endings that spam uses. Short ones that are also English words ("in", "me", "to",
// "it", "co") only count when written as an address with no spaces ("mystore.in").
const TLDS = [
  'com', 'net', 'org', 'in', 'io', 'co', 'ly', 'me', 'us', 'uk', 'to', 'it', 'be', 'gl', 'gg', 'tv',
  'ai', 'app', 'dev', 'xyz', 'info', 'biz', 'shop', 'store', 'online', 'site', 'website', 'link',
  'click', 'top', 'club', 'live', 'tech', 'space', 'fun', 'buzz', 'icu', 'vip', 'win', 'pro',
  'tk', 'ml', 'ga', 'cf', 'gq', 'ru', 'cn', 'de', 'fr', 'au', 'ca', 'eu', 'asia', 'sbs', 'cfd', 'cyou',
];
// Endings safe to look for in the spelled-out and spaced forms ("mystore dot com", "mystore . com"):
// none of them is an ordinary word, so "it. In fact" or "a polka dot in it" aren't mistaken for links.
const SPELLED_TLDS = ['com', 'net', 'org', 'io', 'ly', 'xyz', 'info', 'biz', 'icu', 'tk', 'ru', 'cn'];

const tldAlt = TLDS.join('|');
const spelledAlt = SPELLED_TLDS.join('|');

// A host name ending in one of the endings above, plus whatever directly follows it.
const HOST = new RegExp(`(?<![a-z0-9-])((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+(?:${tldAlt}))(?![a-z0-9-])(\\S*)`, 'gi');

// Puts disguised dots back, so the check above sees the address underneath.
function undisguise(text) {
  return String(text ?? '')
    .normalize('NFKC') // full-width letters and dots → plain ones
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '') // invisible characters
    .replace(/[\u3002\uFF61\u2024\u2027\u00B7\u2219]/g, '.') // other dot-like characters
    // mystore[.]com, mystore (dot) com, mystore {.} com, mystore<dot>com
    .replace(/\s*[[({<]\s*(?:\.|dot)\s*[\])}>]\s*/gi, '.')
    // mystore dot com, mystore . com, mystore .com, mystore. com
    .replace(new RegExp(`([a-z0-9])\\s*(?:\\s+dot\\s+|\\s+\\.\\s*|\\.\\s+)(?=(?:${spelledAlt})(?![a-z0-9]))`, 'gi'), '$1.');
}

// True if the text contains a link (see the top of this file for what counts).
function hasLink(text) {
  const t = undisguise(text);
  if (/:\/\/|\bhxxps?\b/i.test(t)) return true;
  for (const m of t.matchAll(HOST)) {
    // Only the shop's bare name passes: not "www.amazon.in", not "amazon.in/…" or "amazon.in?…".
    const bareShop = SHOPS.has(m[1].toLowerCase()) && !/^[/?#:]/.test(m[2] || '');
    if (!bareShop) return true;
  }
  return false;
}

const LINK_MESSAGE = "Links aren't allowed here, so nobody can advertise. Describe it in words instead (naming the shop is fine, like amazon.in).";

module.exports = { hasLink, undisguise, LINK_MESSAGE, SHOPS };
