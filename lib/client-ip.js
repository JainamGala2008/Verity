// The visitor's IP address, for rate limits.
//
// Behind a proxy (Fly.io, Railway, Render), the connection comes from the proxy, and the proxy
// adds the address it saw to the END of X-Forwarded-For. Whatever is to the left of that was sent
// by the visitor and can say anything, so we never read it: with N proxies in front of the app,
// the visitor is the Nth address from the right. Reading the first address instead would let
// anyone get a fresh rate limit on every request by sending a made-up X-Forwarded-For.

// TRUST_PROXY: how many proxies sit in front of the app. "1"/"true"/"yes"/"on" mean one;
// empty, "0"/"false"/"no"/"off" mean none (use the connection's own address).
function proxyHops(v) {
  if (v == null || v === '') return 0;
  const s = String(v).trim().toLowerCase();
  if (['true', 'yes', 'on'].includes(s)) return 1;
  if (['false', 'no', 'off'].includes(s)) return 0;
  const n = Number(s);
  return Number.isInteger(n) && n >= 0 ? n : NaN; // NaN: checkConfig reports it
}

function clientIp(req, hops) {
  const direct = (req.socket && req.socket.remoteAddress) || '';
  if (!(hops > 0)) return direct;
  // Node joins repeated X-Forwarded-For headers with ", ", so this also covers several headers.
  const list = String(req.headers['x-forwarded-for'] || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  // Fewer entries than proxies means the request didn't come through all of them: don't trust it.
  return list.length >= hops ? list[list.length - hops] : direct;
}

module.exports = { proxyHops, clientIp };
