// Finds the product name on a shop page. Shared by the automatic card and the toolbar popup.
// Reads the page only; sends nothing anywhere.
//
// In automatic mode it only answers when the page clearly is one product's page (structured
// product data, a known shop's title element, or og:type=product). From the popup, where you
// asked, it also falls back to the page's main heading or title.
globalThis.VERITY_extract = function VERITY_extract({ loose = false } = {}) {
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 300);

  // 1. Structured product data (schema.org), which most shops publish for search engines.
  for (const el of document.querySelectorAll('script[type="application/ld+json"]')) {
    let data;
    try { data = JSON.parse(el.textContent); } catch { continue; }
    const stack = [data];
    while (stack.length) {
      const x = stack.pop();
      if (!x || typeof x !== 'object') continue;
      if (Array.isArray(x)) { stack.push(...x); continue; }
      if (x['@graph']) stack.push(x['@graph']);
      const type = [].concat(x['@type'] || []).map(String);
      if (type.includes('Product') && x.name) {
        const brand = typeof x.brand === 'string' ? x.brand : x.brand && x.brand.name;
        const name = clean(x.name);
        return { title: brand && !name.toLowerCase().includes(String(brand).toLowerCase()) ? `${clean(brand)} ${name}` : name, how: 'product data' };
      }
    }
  }

  // 2. Known shops' title elements.
  const known = ['#productTitle', '#title', 'h1.yhB1nd', 'h1 ._6EBuvT', 'span.VU-ZEz', 'h1.pdp-title', 'h1.pdp-name', 'h1[itemprop="name"]', '[data-testid="product-title"]', '[itemtype*="schema.org/Product"] [itemprop="name"]'];
  for (const sel of known) {
    const t = clean(document.querySelector(sel)?.textContent);
    if (t.length > 3) return { title: t, how: 'page title' };
  }

  // 3. Open Graph says it's a product.
  const og = (p) => document.querySelector(`meta[property="${p}"]`)?.getAttribute('content');
  if (/product/i.test(og('og:type') || '') && og('og:title')) return { title: clean(og('og:title')), how: 'page info' };

  if (!loose) return null;
  // 4. You asked from the popup: the main heading, else the tab title.
  const h1 = clean(document.querySelector('h1')?.textContent);
  if (h1.length > 3) return { title: h1, how: 'heading' };
  const t = clean(document.title);
  return t.length > 3 ? { title: t, how: 'tab title' } : null;
};
