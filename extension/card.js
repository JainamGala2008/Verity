// The small Two-Year Card shown on shop pages and in the popup. Builds HTML from a lookup result;
// everything from the server is escaped before it goes on the page.
(() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pct = (x) => (x == null ? '–' : `${Math.round(x * 100)}%`);
  const oneIn = (x) => { if (!x) return 'none'; const n = Math.round(1 / x); return n <= 1 ? 'most' : `1 in ${n}`; };
  const productUrl = (appUrl, id) => `${String(appUrl).replace(/\/+$/, '')}/#/product/${encodeURIComponent(id)}`;

  globalThis.VERITY_CARD_CSS = `
    :host, .verity { all: initial; }
    .verity { --bg:#ffffff; --ink:#121a3d; --ink2:#4b5677; --line:#dde4ec; --soft:#f3f6f9; --accent:#1c4c88; --mint:#0a625c; --warn:#b23a12; --sun:#fff3cc; --sunText:#7a5800;
      font: 14px/1.45 -apple-system, "Segoe UI", system-ui, Roboto, Arial, sans-serif; color: var(--ink); display: block; }
    @media (prefers-color-scheme: dark) { .verity { --bg:#131a35; --ink:#eef2fb; --ink2:#b3bbd3; --line:#242e50; --soft:#1b2445; --accent:#ffc857; --mint:#8ee8de; --warn:#ffab8c; --sun:#3a3014; --sunText:#ffe08a; } }
    .verity * { box-sizing: border-box; }
    .box { background: var(--bg); border: 1px solid var(--line); border-radius: 18px; padding: 14px; box-shadow: 0 10px 30px rgb(0 0 0 / .18); width: 300px; }
    .head { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
    .logo { width: 24px; height: 24px; border-radius: 8px; background: linear-gradient(135deg, #1c1a64, #16406f 50%, #0e777b); color: #ffffff; display: grid; place-items: center; font-weight: 800; font-size: 13px; position: relative; flex: none; }
    .logo::after { content: ""; position: absolute; right: -2px; top: -2px; width: 8px; height: 8px; border-radius: 50%; background: #ffc857; }
    .brand { font-weight: 800; font-size: 13px; letter-spacing: -.01em; flex: 1; }
    .x { border: 0; background: transparent; color: var(--ink2); cursor: pointer; font-size: 18px; line-height: 1; padding: 2px 6px; border-radius: 8px; }
    .x:hover { background: var(--soft); }
    .name { font-weight: 700; font-size: 14px; margin: 0 0 8px; }
    .nums { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-bottom: 8px; }
    .n { background: var(--soft); border-radius: 12px; padding: 8px 4px; text-align: center; }
    .n b { display: block; font-size: 19px; font-weight: 800; letter-spacing: -.03em; }
    .n span { font-size: 11px; color: var(--ink2); }
    .good b { color: var(--mint); } .bad b { color: var(--warn); }
    .meta { font-size: 12px; color: var(--ink2); margin: 0 0 10px; }
    .tag { display: inline-block; font-size: 11px; font-weight: 700; padding: 1px 7px; border-radius: 999px; background: var(--sun); color: var(--sunText); margin-left: 4px; }
    .n .tag { display: block; width: fit-content; margin: 4px auto 0; font-size: 10px; color: var(--sunText); text-transform: uppercase; letter-spacing: .04em; }
    .warn { background: var(--sun); color: var(--sunText); border-radius: 12px; padding: 10px; font-size: 13px; margin-bottom: 10px; }
    .go { display: block; text-align: center; background: var(--accent); color: #fff; text-decoration: none; font-weight: 800; border-radius: 12px; padding: 9px; font-size: 13px; }
    .go:hover { filter: brightness(1.05); }
    .muted { color: var(--ink2); font-size: 12px; }
    .pill { display: inline-flex; align-items: center; gap: 8px; background: var(--bg); color: var(--ink); border: 1px solid var(--line); border-radius: 999px; padding: 6px 12px 6px 6px; box-shadow: 0 6px 20px rgb(0 0 0 / .18); cursor: pointer; font: inherit; font-weight: 700; font-size: 13px; }
    .pill:hover { border-color: var(--accent); }
    .pill .score { color: var(--mint); font-weight: 800; }
    .pill .score.new { color: var(--sunText); }
  `;

  // result: the server's { match, others, appUrl }. Returns null when there's nothing worth showing.
  globalThis.VERITY_cardHTML = function cardHTML(result, { closable = true } = {}) {
    const m = result && result.match;
    if (!m) return null;
    const h = m.headline;
    const head = `<div class="head"><span class="logo">V</span><span class="brand">Verity</span>${closable ? '<button class="x" data-close aria-label="Close">×</button>' : ''}</div>`;
    const name = `<p class="name">${esc(m.name)}</p>`;
    // Sample data: made-up numbers, maybe for a real product on a real shop page. Say so beside them.
    const sim = m.sample ? '<span class="tag">Simulated</span>' : '';
    const body = h
      ? `<div class="nums">
          <div class="n good"><b>${pct(h.stillUsing)}</b><span>still use it</span>${sim}</div>
          <div class="n bad"><b>${oneIn(h.broke)}</b><span>major problem</span>${sim}</div>
          <div class="n"><b>${pct(h.rebuy)}</b><span>would buy again</span>${sim}</div>
        </div>
        ${m.sample ? `<p class="meta"><b>Simulated:</b> these owners and numbers are made up for the Verity demo. They are not real data about this product.</p>` : `<p class="meta">From ${esc(h.n)} owners at ${esc(h.label)}. Not launch-week stars.</p>`}`
      : `<div class="warn"><b>Too new to trust.</b> Not enough owners have had it long enough for honest numbers${m.owners ? ` (${esc(m.owners)} so far)` : ''}.</div>`;
    return `${head}${name}${body}<a class="go" href="${esc(productUrl(result.appUrl, m.id))}" target="_blank" rel="noopener">See what owners say</a>`;
  };

  // The small, out-of-the-way version shown first on shop pages.
  globalThis.VERITY_pillHTML = function pillHTML(result) {
    const m = result && result.match;
    if (!m) return null;
    const h = m.headline;
    return `<span class="logo">V</span>${h ? `<span class="score">${pct(h.rebuy)}</span> would buy again after ${esc(h.label)}${m.sample ? ' <span class="tag">Simulated</span>' : ''}` : '<span class="score new">Too new to trust</span>'}`;
  };
})();
