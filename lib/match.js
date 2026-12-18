// Matches a product name as a shop page shows it ("Sitwell Ergo Chair, Mesh, Black | Free delivery")
// to a product tracked here. Used by the browser extension.
//
// Careful rather than clever: a wrong match is worse than none, because the extension would show
// another product's numbers. So a match needs the brand, and most of the model name.

const NOISE = new Set(`
  a an and the with for of in on by to from at or new latest best buy online price offer offers sale deal deals
  free delivery shipping india official store shop original genuine pack set combo edition version model
  black white grey gray silver blue red green gold pink beige brown navy colour color size
  amazon amazonin flipkart croma myntra tatacliq com in www
`.split(/\s+/).filter(Boolean));

// Words that describe the kind of thing rather than the model. Matching on them alone would make
// "Dormer Foam Mattress" match any foam mattress, so they don't count towards the model name.
const GENERIC = new Set(`
  laptop notebook phone smartphone earbuds earphones headphones wireless bluetooth mattress queen king single double
  chair office ergonomic gym membership annual yearly plan subscription course app meditation fryer air kettle
`.split(/\s+/).filter(Boolean));

function tokens(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/(\d+)\s*(l|litre|liter|gb|tb|inch|in|cm|mm)\b/g, '$1$2') // "4 L" → "4l"
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((t) => t && !NOISE.has(t));
}

function score(product, titleTokens) {
  const title = new Set(titleTokens);
  const joined = ` ${titleTokens.join(' ')} `;
  const brand = tokens(product.brand);
  // The brand must appear, either as words or run together ("Fold One" / "FoldOne").
  const brandHit = brand.length > 0 && (brand.every((t) => title.has(t)) || joined.includes(` ${brand.join('')} `));
  if (!brandHit) return 0;
  const name = tokens(product.name).filter((t) => !brand.includes(t) && t !== brand.join(''));
  const model = name.filter((t) => !GENERIC.has(t));
  const generic = name.filter((t) => GENERIC.has(t));
  const modelHits = model.filter((t) => title.has(t)).length;
  const genericHits = generic.filter((t) => title.has(t)).length;
  // A product named only by brand + generic words (e.g. "Calmly Meditation, yearly plan")
  // needs most of those words instead.
  const coverage = model.length ? modelHits / model.length : (generic.length ? genericHits / generic.length : 1);
  if (coverage < (model.length ? 0.67 : 0.5)) return 0;
  // Every model word must be there when there are only one or two (e.g. "14", "AF4").
  if (model.length && model.length <= 2 && modelHits < model.length) return 0;
  return coverage + 0.1 * modelHits + 0.02 * genericHits;
}

// Returns { product, confidence } or null, plus the next-best for "did you mean".
function findMatch(products, title) {
  const tt = tokens(title).slice(0, 40);
  if (!tt.length) return { match: null, others: [] };
  const ranked = products.map((p) => ({ p, s: score(p, tt) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  if (!ranked.length) return { match: null, others: [] };
  const [best, second] = ranked;
  // Two products scoring the same means we can't tell which one this page is about.
  if (second && Math.abs(best.s - second.s) < 0.001) return { match: null, others: ranked.slice(0, 3).map((x) => x.p) };
  return { match: best.p, confidence: best.s >= 1 ? 'high' : 'medium', others: ranked.slice(1, 3).map((x) => x.p) };
}

module.exports = { findMatch, tokens, score };
