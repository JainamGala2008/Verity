// Settings: which Two Years Later server to ask, and whether to show the card automatically.
const api = globalThis.browser || globalThis.chrome;
const DEFAULT_APP = 'http://localhost:4173';
const $ = (id) => document.getElementById(id);

api.storage.sync.get({ appUrl: DEFAULT_APP, auto: true }).then(({ appUrl, auto }) => {
  $('appUrl').value = appUrl;
  $('auto').checked = auto;
});

$('f').addEventListener('submit', async (e) => {
  e.preventDefault();
  let url;
  try { url = new URL($('appUrl').value.trim()); } catch { $('msg').textContent = 'That isn’t a web address.'; return; }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) { $('msg').textContent = 'Use https:// (http:// is only allowed for localhost).'; return; }
  const appUrl = url.origin;
  // The extension may only talk to the server you chose, so ask the browser for that one address.
  const granted = await api.permissions.request({ origins: [`${appUrl}/*`] }).catch(() => false);
  if (!granted) { $('msg').textContent = 'The browser needs your OK to reach that address.'; return; }
  await api.storage.sync.set({ appUrl, auto: $('auto').checked });
  await api.runtime.sendMessage({ type: 'clear-cache' }).catch(() => {});
  $('msg').textContent = 'Saved.';
});
