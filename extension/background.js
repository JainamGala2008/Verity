// Does the lookups for the card and the popup, so shop pages never talk to our server directly.
// Sends only the product name. Results are kept for 10 minutes so flicking between tabs is instant.
const api = globalThis.browser || globalThis.chrome;
const DEFAULT_APP = 'http://localhost:4173';
const cache = new Map();
const TTL = 10 * 60 * 1000;

async function appUrl() {
  const { appUrl: u } = await api.storage.sync.get({ appUrl: DEFAULT_APP });
  return String(u || DEFAULT_APP).replace(/\/+$/, '');
}

async function lookup(title) {
  const base = await appUrl();
  const key = `${base}|${title.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(`${base}/api/lookup?title=${encodeURIComponent(title)}`, { signal: ctrl.signal, credentials: 'omit' });
    const value = await res.json();
    if (!res.ok) return { error: value.error || `The app answered ${res.status}` };
    value.appUrl = base; // links go to the address you set, whatever the server calls itself
    cache.set(key, { at: Date.now(), value });
    if (cache.size > 300) cache.delete(cache.keys().next().value);
    return value;
  } catch (e) {
    return { error: e.name === 'AbortError' ? "Two Years Later didn't answer in time." : `Couldn't reach Two Years Later at ${base}.` };
  } finally { clearTimeout(timer); }
}

api.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg && msg.type === 'lookup' && typeof msg.title === 'string') {
    lookup(msg.title.slice(0, 300)).then(reply);
    return true; // answering later
  }
  if (msg && msg.type === 'clear-cache') { cache.clear(); reply({ ok: true }); }
  return false;
});
