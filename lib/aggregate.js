// Turns raw checkpoint answers into the Two-Year Card.
// Principles: show sample sizes, count people who went silent, weight verified purchases higher,
// and say "too new to trust" instead of showing a number built on a handful of answers.

const { CHECKPOINTS, DAY } = require('./checkpoints');
const { getCategory } = require('./categories');

const MIN_SAMPLE = 15;        // below this, a checkpoint is shown as "not enough owners yet"
const SILENT_GRACE_DAYS = 45; // how long after a checkpoint before a non-answer counts as silent
const VERIFIED_WEIGHT = 1;
const UNVERIFIED_WEIGHT = 0.5;
// What each check-in answer means in uses a year. The answers are words, not counts, so each has
// a low and a high reading, and the card shows the cost per use as a range between them.
const USES_PER_YEAR = {
  daily: { low: 180, mid: 270, high: 365 }, // "Most days": more than half the days of the year
  weekly: { low: 40, mid: 75, high: 120 },  // "Every week or so": about once or twice a week
  rarely: { low: 4, mid: 10, high: 20 },    // "Rarely": a few times a year, up to a couple a month
};
const usesPerYear = (usage, reading) => (USES_PER_YEAR[usage] ? USES_PER_YEAR[usage][reading] : 0); // stopped, gone: 0

const median = (arr) => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// Rounds a price to what it's worth saying, in any currency: 7, 45, 270, 1,200, 15,000.
function roundMoney(x) {
  if (x == null || !Number.isFinite(x)) return null;
  if (x < 10) return Math.max(1, Math.round(x));
  const step = 10 ** (Math.floor(Math.log10(x)) - 1); // two significant figures
  return Math.round(x / step) * step;
}

// About how many times one owner has used their thing by checkpoint `cp`, from all of their
// own answers so far. Between two answers, use is assumed to change steadily from one to the
// other (so "most days" at 1 year then "stopped" at 2 years counts half that year as used).
// Before the first answer, the first answer's rate applies. A checkpoint the owner skipped is
// bridged from the answer before it to the answer after it.
function estimatedUses(answersByCheckpoint, cp, reading) {
  let uses = 0, from = 0, prev = null;
  for (const c of CHECKPOINTS) {
    if (c.days > cp.days) break;
    const a = answersByCheckpoint[c.id];
    if (!a) continue;
    const rate = usesPerYear(a.usage, reading);
    uses += (prev == null ? rate : (prev + rate) / 2) * ((c.days - from) / 365);
    from = c.days;
    prev = rate;
  }
  return uses;
}

// The typical cost per use, counting every owner who answered, including those who stopped:
// they paid too, and leaving them out would make the product look cheaper to own than it is.
// Someone with no use to show for it costs "infinitely" much per use; if that's most owners,
// there's no typical figure (mostlyUnused).
function typicalCost(costs) {
  if (!costs.length) return { value: null, mostlyUnused: false };
  const m = median(costs);
  return Number.isFinite(m) ? { value: m, mostlyUnused: false } : { value: null, mostlyUnused: true };
}

function wshare(list, pred) {
  let total = 0, hit = 0;
  for (const a of list) { total += a.w; if (pred(a)) hit += a.w; }
  return total ? hit / total : null;
}

// How many full-weight answers a weighted set is worth (Kish's effective sample size).
// All-verified or all-unverified answers are worth their count; a mix is worth a little less,
// because unequal weights add noise.
function effectiveN(list) {
  let sum = 0, sumSq = 0;
  for (const a of list) { sum += a.w; sumSq += a.w * a.w; }
  return sumSq ? (sum * sum) / sumSq : 0;
}

// 95% range for a proportion (Wilson score interval). Unlike p ± 1.96·√(p(1−p)/n), it stays
// inside 0–100%, isn't too narrow for small samples, and isn't zero-width at 0% or 100%.
const Z = 1.96;
function wilson(p, n) {
  if (p == null || !(n > 0)) return null;
  const z2 = Z * Z;
  const centre = (p + z2 / (2 * n)) / (1 + z2 / n);
  const half = (Z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n);
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

function indexDb(db) {
  const items = new Map(db.items.map((i) => [i.id, i]));
  return { items };
}

function checkpointStats(db, idx, product, cp, now) {
  const category = getCategory(product.category);
  const items = db.items.filter((i) => i.productId === product.id);
  const answers = db.checkins
    .filter((c) => c.productId === product.id && c.checkpoint === cp.id)
    .map((c) => {
      const item = idx.items.get(c.itemId);
      return { ...c, item, w: item && item.verified ? VERIFIED_WEIGHT : UNVERIFIED_WEIGHT };
    })
    .filter((a) => a.item);
  const n = answers.length;
  const nEff = effectiveN(answers);
  const answeredIds = new Set(answers.map((a) => a.itemId));

  // Owners who were in the app when this checkpoint arrived, and never answered.
  const expected = items.filter((i) => {
    const cpAt = Date.parse(i.purchasedAt) + cp.days * DAY;
    return Date.parse(i.addedAt) <= cpAt && now >= cpAt + SILENT_GRACE_DAYS * DAY;
  });
  const silent = expected.filter((i) => !answeredIds.has(i.id)).length;

  const stillUsing = wshare(answers, (a) => a.usage === 'daily' || a.usage === 'weekly');
  const broke = wshare(answers, (a) => a.problem === 'major' || a.problem === 'dead');
  const rebuy = wshare(answers, (a) => a.rebuy === 'yes');
  const rebuyCheaper = wshare(answers, (a) => a.rebuy === 'cheaper');

  const ratios = answers
    .filter((a) => a.valueToday != null && a.item.pricePaid > 0)
    .map((a) => a.valueToday / a.item.pricePaid);

  // Cost per use, over every owner who answered (see typicalCost).
  // Subscriptions: a count the owner gave (visits or days last month), so one figure:
  //   yearly price / (count last month x 12). Owners who didn't go at all count too.
  // Durables: price / estimated uses so far (estimatedUses), worked out with the low and high
  //   reading of the answers, giving a range. A low use estimate means a high cost, so the range's
  //   low end comes from the high reading.
  let costPerUse = null, costPerUseRange = null, costPerUseMostlyUnused = false, costPerUseKind = null;
  const priced = answers.filter((a) => a.item.pricePaid > 0);
  if (category.kind === 'subscription' && category.question && category.question.type === 'number') {
    const counted = priced.filter((a) => a.categoryAnswer != null && a.categoryAnswer !== '' && Number(a.categoryAnswer) >= 0);
    const t = typicalCost(counted.map((a) => a.item.pricePaid / (Number(a.categoryAnswer) * 12)));
    costPerUse = roundMoney(t.value);
    costPerUseMostlyUnused = t.mostlyUnused;
    if (counted.length) costPerUseKind = 'counted';
  } else if (category.kind === 'durable' && priced.length) {
    const mine = new Map(); // itemId -> { checkpointId: answer }, all of this owner's answers
    for (const c of db.checkins) {
      if (c.productId !== product.id) continue;
      if (!mine.has(c.itemId)) mine.set(c.itemId, {});
      mine.get(c.itemId)[c.checkpoint] = c;
    }
    const costAt = (reading) => typicalCost(priced.map((a) => a.item.pricePaid / estimatedUses(mine.get(a.itemId), cp, reading)));
    const mid = costAt('mid'), cheap = costAt('high'), dear = costAt('low');
    costPerUse = roundMoney(mid.value);
    costPerUseMostlyUnused = mid.mostlyUnused;
    if (cheap.value != null && dear.value != null) costPerUseRange = { low: roundMoney(cheap.value), high: roundMoney(dear.value) };
    costPerUseKind = 'estimated';
  }
  const stoppedShare = wshare(answers, (a) => a.usage === 'stopped' || a.usage === 'gone');

  let categoryBreakdown = null;
  if (category.question && category.question.type === 'choice' && n) {
    categoryBreakdown = category.question.options.map((opt) => ({
      option: opt,
      share: wshare(answers, (a) => a.categoryAnswer === opt),
    }));
  }

  return {
    id: cp.id,
    label: cp.label,
    n,
    verified: answers.filter((a) => a.item.verified).length,
    enough: n >= MIN_SAMPLE,
    stillUsing, stillUsingRange: wilson(stillUsing, nEff),
    broke, brokeRange: wilson(broke, nEff),
    rebuy, rebuyRange: wilson(rebuy, nEff),
    rebuyCheaper,
    valueRatio: median(ratios),
    costPerUse,                // the middle estimate, or the counted figure for subscriptions
    costPerUseRange,           // durables: { low, high }, from the high and low reading of the answers
    costPerUseKind,            // 'counted' (subscriptions), 'estimated' (durables) or null
    costPerUseMostlyUnused,    // most owners have no use to show for it, so there's no typical figure
    costPerUseUnit: category.question && category.question.unit ? category.question.unit : 'use',
    stoppedShare,
    silentShare: expected.length ? silent / expected.length : null,
    expected: expected.length,
    silent,
    // Owners who stop answering are often the ones who stopped using it. If every silent owner had
    // given the worst answer, the shares would be these. The truth is between these and the main ones.
    ifSilentWorst: silent && n ? {
      stillUsing: stillUsing == null ? null : (stillUsing * n) / (n + silent),
      rebuy: rebuy == null ? null : (rebuy * n) / (n + silent),
    } : null,
    categoryQuestion: category.question ? category.question.text : null,
    categoryBreakdown,
  };
}

// What breaks, and when. Each owner counts once per part, at the earliest month they reported it.
function failureClock(db, product) {
  const firsts = new Map(); // `${itemId}|${part}` -> month
  const add = (itemId, part, month) => {
    if (!part || month == null) return;
    const key = `${itemId}|${part}`;
    if (!firsts.has(key) || firsts.get(key) > month) firsts.set(key, month);
  };
  const owners = new Set();
  for (const c of db.checkins) {
    if (c.productId !== product.id) continue;
    owners.add(c.itemId);
    if ((c.problem === 'major' || c.problem === 'dead') && c.problemPart) add(c.itemId, c.problemPart, c.problemMonth);
  }
  for (const b of db.breaks) {
    if (b.productId !== product.id) continue;
    owners.add(b.itemId);
    add(b.itemId, b.part, b.month);
  }
  const byPart = new Map();
  for (const [key, month] of firsts) {
    const part = key.split('|')[1];
    if (!byPart.has(part)) byPart.set(part, []);
    byPart.get(part).push(month);
  }
  const base = owners.size;
  const parts = [...byPart.entries()]
    .map(([part, months]) => ({
      part,
      affected: months.length,
      share: base ? months.length / base : 0,
      medianMonth: Math.round(median(months)),
      earliest: Math.min(...months),
      latest: Math.max(...months),
    }))
    .sort((a, b) => b.share - a.share)
    .slice(0, 5);
  return { owners: base, parts };
}

// When people stop using it, what did they move to?
function switching(db, product) {
  const quitters = db.checkins.filter(
    (c) => c.productId === product.id && (c.usage === 'stopped' || c.usage === 'gone') && c.replacedBy
  );
  const counts = new Map();
  for (const c of quitters) {
    const key = c.replacedBy.trim();
    const norm = key.toLowerCase();
    const prev = counts.get(norm) || { name: key, count: 0 };
    prev.count++;
    counts.set(norm, prev);
  }
  const total = quitters.length;
  return {
    total,
    top: [...counts.values()].sort((a, b) => b.count - a.count).slice(0, 4).map((x) => ({ ...x, share: x.count / total })),
  };
}

function headlineOf(stats) {
  const ready = stats.filter((s) => s.enough);
  return ready.length ? ready[ready.length - 1] : null;
}

function productSummary(db, product, now, idx = indexDb(db)) {
  const stats = CHECKPOINTS.map((cp) => checkpointStats(db, idx, product, cp, now));
  const headline = headlineOf(stats);
  const owners = db.items.filter((i) => i.productId === product.id).length;
  return { product, stats, headline, owners };
}

function productCard(db, productId, now) {
  const product = db.products.find((p) => p.id === productId);
  if (!product) return null;
  const idx = indexDb(db);
  const summary = productSummary(db, product, now, idx);
  const { stats, headline } = summary;

  // "Too new to trust": when could the first trustworthy 1-year numbers arrive?
  let firstYearAt = null;
  const oneYear = stats.find((s) => s.id === '1y');
  if (!oneYear.enough) {
    const items = db.items.filter((i) => i.productId === product.id);
    const future = items
      .map((i) => Date.parse(i.purchasedAt) + 365 * DAY)
      .filter((t) => t > now)
      .sort((a, b) => a - b);
    const needed = Math.max(0, MIN_SAMPLE - oneYear.n);
    if (future.length >= needed && needed > 0) firstYearAt = new Date(future[needed - 1]).toISOString();
  }

  // Early vs late: the gap between how owners feel at 3 months and at their latest checkpoint.
  const early = stats.find((s) => s.id === '3m');
  let regret = null;
  if (headline && early.enough && headline.id !== '3m') {
    regret = { from: early.rebuy, to: headline.rebuy, fromLabel: early.label, toLabel: headline.label };
  }

  // Where this product sits among others in its category, compared at the same checkpoint.
  let baseline = null;
  if (headline) {
    const peers = db.products
      .filter((p) => p.category === product.category && p.id !== product.id)
      .map((p) => checkpointStats(db, idx, p, CHECKPOINTS.find((c) => c.id === headline.id), now))
      .filter((s) => s.enough);
    if (peers.length) {
      const worse = peers.filter((s) => s.rebuy < headline.rebuy).length;
      baseline = { peers: peers.length, betterThan: worse / peers.length, checkpoint: headline.label };
    }
  }

  // New models have no long-term data. Borrow the honest next-best thing: the predecessor and the brand.
  let lineage = null;
  if (product.predecessorId) {
    const pred = db.products.find((p) => p.id === product.predecessorId);
    if (pred) {
      const s = productSummary(db, pred, now, idx);
      lineage = { product: { id: pred.id, name: pred.name }, headline: s.headline };
    }
  }
  const brandPeers = db.products
    .filter((p) => p.brand && product.brand && p.brand.toLowerCase() === product.brand.toLowerCase() && p.id !== product.id)
    .map((p) => productSummary(db, p, now, idx))
    .filter((s) => s.headline);
  const brand = brandPeers.length
    ? {
        name: product.brand,
        products: brandPeers.length,
        rebuy: brandPeers.reduce((sum, s) => sum + s.headline.rebuy, 0) / brandPeers.length,
      }
    : null;

  // Owners' notes: identical sentences are grouped, later checkpoints first (they know more).
  const cpRank = Object.fromEntries(CHECKPOINTS.map((cp, i) => [cp.id, i]));
  const grouped = new Map();
  db.checkins
    .filter((c) => c.productId === product.id && c.note)
    .sort((a, b) => cpRank[b.checkpoint] - cpRank[a.checkpoint] || Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .forEach((c) => {
      const key = c.note.trim().toLowerCase();
      if (grouped.has(key)) { grouped.get(key).count++; return; }
      const item = idx.items.get(c.itemId);
      grouped.set(key, {
        text: c.note,
        checkpoint: CHECKPOINTS.find((cp) => cp.id === c.checkpoint).label,
        verified: !!(item && item.verified),
        rebuy: c.rebuy,
        count: 1,
      });
    });
  const notes = [...grouped.values()].slice(0, 6);

  return {
    product,
    category: getCategory(product.category),
    owners: summary.owners,
    stats,
    headline,
    status: headline ? 'ready' : 'too-new',
    firstYearAt,
    regret,
    baseline,
    lineage,
    brand,
    failures: failureClock(db, product),
    switching: switching(db, product),
    notes,
    minSample: MIN_SAMPLE,
  };
}

module.exports = { productCard, productSummary, indexDb, MIN_SAMPLE, wilson, effectiveN, estimatedUses, roundMoney, USES_PER_YEAR };
