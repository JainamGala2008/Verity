// The toolbar popup: checks the page you're on (only when you click, using activeTab),
// and lets you type a product name to look it up.
const api = globalThis.browser || globalThis.chrome;
const cardEl = document.getElementById('card');
document.head.insertAdjacentHTML('beforeend', `<style>${VERITY_CARD_CSS}</style>`);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function show(result, asked) {
  if (result && result.error) {
    cardEl.innerHTML = `<div class="warn">${esc(result.error)} <a href="#" data-settings>Check the app address in Settings.</a></div>`;
    return;
  }
  const html = VERITY_cardHTML(result, { closable: false });
  if (html) { cardEl.innerHTML = html; return; }
  const others = (result && result.others) || [];
  cardEl.innerHTML = `<p class="muted">${asked ? `Nothing tracked matches <b>${esc(asked)}</b> yet.` : 'This page doesn’t look like a product we track yet.'}</p>${
    others.length ? `<p class="muted">Did you mean: ${others.map((o) => `<a href="#" data-q="${esc(o.name)}">${esc(o.name)}</a>`).join(', ')}?</p>` : ''}`;
}

async function lookup(title) {
  cardEl.innerHTML = '<p class="muted">Looking…</p>';
  show(await api.runtime.sendMessage({ type: 'lookup', title }), title);
}

async function checkThisPage() {
  try {
    const [tab] = await api.tabs.query({ active: true, currentWindow: true });
    if (!tab || !/^https?:/.test(tab.url || '')) { show(null); return; }
    await api.scripting.executeScript({ target: { tabId: tab.id }, files: ['extract.js'] });
    const [{ result: found } = {}] = await api.scripting.executeScript({ target: { tabId: tab.id }, func: () => globalThis.VERITY_extract({ loose: true }) });
    if (!found) { show(null); return; }
    document.getElementById('q').value = found.title.slice(0, 80);
    const result = await api.runtime.sendMessage({ type: 'lookup', title: found.title });
    show(result);
  } catch {
    show(null); // pages the browser doesn't let extensions read (its own pages, the web store)
  }
}

document.getElementById('search').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = document.getElementById('q').value.trim();
  if (q.length >= 3) lookup(q);
});
document.addEventListener('click', async (e) => {
  const q = e.target.closest('[data-q]');
  if (q) { e.preventDefault(); document.getElementById('q').value = q.dataset.q; lookup(q.dataset.q); }
  if (e.target.closest('[data-settings], #settings')) { e.preventDefault(); api.runtime.openOptionsPage(); }
  if (e.target.closest('#open')) {
    e.preventDefault();
    const { appUrl } = await api.storage.sync.get({ appUrl: 'http://localhost:4173' });
    api.tabs.create({ url: appUrl });
  }
});

checkThisPage();
