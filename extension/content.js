// On supported shops: if the page is one product's page and we track that product, show a small
// pill in the corner. Tap it for the card. Nothing shows when we have no match, so it stays quiet.
(() => {
  if (window.top !== window || globalThis.__tylLoaded) return; // once per page, never inside frames
  globalThis.__tylLoaded = true;
  const api = globalThis.browser || globalThis.chrome;
  let host = null;
  let lastTitle = null;
  let dismissedFor = null;

  function remove() { host?.remove(); host = null; }

  function render(result, expanded) {
    remove();
    const pill = TYL_pillHTML(result);
    if (!pill) return;
    host = document.createElement('div');
    host.setAttribute('data-two-years-later', '');
    host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483646;';
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `<style>${TYL_CARD_CSS}</style><div class="tyl">${expanded
      ? `<div class="box" role="dialog" aria-label="Two Years Later">${TYL_cardHTML(result)}</div>`
      : `<button class="pill" aria-label="Two Years Later: how this holds up">${pill}</button>`}</div>`;
    root.querySelector('.pill')?.addEventListener('click', () => render(result, true));
    root.querySelector('[data-close]')?.addEventListener('click', () => { dismissedFor = lastTitle; remove(); });
    document.documentElement.appendChild(host);
  }

  async function check() {
    const settings = await api.storage.sync.get({ auto: true }).catch(() => ({ auto: true }));
    if (!settings.auto) { remove(); return; }
    const found = TYL_extract({ loose: false });
    if (!found) { lastTitle = null; remove(); return; }
    if (found.title === lastTitle) return;
    lastTitle = found.title;
    if (dismissedFor === found.title) return;
    try {
      const result = await api.runtime.sendMessage({ type: 'lookup', title: found.title });
      if (result && !result.error && found.title === lastTitle) render(result, false);
      else remove();
    } catch { remove(); }
  }

  check();
  // Some shops change product without reloading the page; look again when the address changes.
  let href = location.href;
  setInterval(() => { if (location.href !== href) { href = location.href; lastTitle = null; setTimeout(check, 800); } }, 1000);
  api.storage.onChanged?.addListener(() => { lastTitle = null; check(); });
})();
