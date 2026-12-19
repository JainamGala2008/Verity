'use strict';
// Cost per use on the Two-Year Card: counts every owner (including those who stopped), uses each
// owner's own answers over time, and is a range when it rests on "most days"/"weekly" words.
const test = require('node:test');
const assert = require('node:assert');
const { productCard, estimatedUses, roundRupees, USES_PER_YEAR } = require('../lib/aggregate');

const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 10);
const iso = (t) => new Date(t).toISOString();
const close = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${a} is not ≈ ${b}`);
const ans = (usage, extra = {}) => ({ usage, ...extra });

test('uses build up from each of the owner\'s own answers, not just the latest', () => {
  const daily = USES_PER_YEAR.daily.mid, weekly = USES_PER_YEAR.weekly.mid;
  const twoYears = { id: '2y', days: 730 };
  // Most days all along: about two years of daily use.
  close(estimatedUses({ '3m': ans('daily'), '1y': ans('daily'), '2y': ans('daily') }, twoYears, 'mid'), daily * 2);
  // Most days for a year, then stopped by year 2: the second year counts half (use tapered off).
  close(estimatedUses({ '3m': ans('daily'), '1y': ans('daily'), '2y': ans('stopped') }, twoYears, 'mid'), daily * 1 + daily / 2);
  // The old way multiplied the latest answer over the whole time: "stopped" gave zero uses here.
  // Weekly early on, most days now: in between.
  const mixed = estimatedUses({ '3m': ans('weekly'), '1y': ans('daily'), '2y': ans('daily') }, twoYears, 'mid');
  assert.ok(mixed > weekly * 2 && mixed < daily * 2, String(mixed));
});

test('a skipped or not-yet-joined checkpoint is bridged, and later answers are ignored', () => {
  const daily = USES_PER_YEAR.daily.mid;
  // Joined after year 1: only a 2-year answer. Its rate covers the whole two years.
  close(estimatedUses({ '2y': ans('daily') }, { id: '2y', days: 730 }, 'mid'), daily * 2);
  // Skipped year 1: 3 months → 2 years is bridged from the 3-month answer to the 2-year one.
  close(estimatedUses({ '3m': ans('daily'), '2y': ans('daily') }, { id: '2y', days: 730 }, 'mid'), daily * 2);
  // At the 1-year checkpoint, the 2-year answer doesn't count yet.
  close(estimatedUses({ '3m': ans('daily'), '1y': ans('daily'), '2y': ans('stopped') }, { id: '1y', days: 365 }, 'mid'), daily);
});

test('rupee figures are rounded to what is worth saying', () => {
  assert.deepStrictEqual([7.4, 45.2, 268, 1234, 15420].map(roundRupees), [7, 45, 270, 1200, 15000]);
  assert.strictEqual(roundRupees(0.3), 1);
  assert.strictEqual(roundRupees(Infinity), null);
  assert.strictEqual(roundRupees(null), null);
});

// A product with owners who answered at 1 year. Each `usages` entry is one owner's answers.
function world(category, owners) {
  const db = { products: [{ id: 'p', name: 'Thing', brand: 'B', category, predecessorId: null, demo: false, createdAt: iso(NOW - 800 * DAY) }], items: [], checkins: [], breaks: [] };
  owners.forEach((o, i) => {
    const purchased = NOW - 400 * DAY;
    db.items.push({ id: `i${i}`, userId: `u${i}`, productId: 'p', pricePaid: o.price, purchasedAt: iso(purchased), addedAt: iso(purchased), verified: false, status: 'owned' });
    for (const [cp, a] of Object.entries(o.answers)) {
      db.checkins.push({ id: `c${i}${cp}`, itemId: `i${i}`, productId: 'p', checkpoint: cp, problem: 'none', rebuy: 'yes', valueToday: 1, createdAt: iso(NOW), ...a });
    }
  });
  return db;
}
const at1y = (card) => card.stats.find((s) => s.id === '1y');

test('owners who stopped count, so the product doesn\'t look cheaper to own than it is', () => {
  // 3 owners still using it most days, 2 who stopped by year 1 (used it weekly at first).
  const owners = [
    ...Array(3).fill({ price: 27000, answers: { '3m': ans('daily'), '1y': ans('daily') } }),
    ...Array(2).fill({ price: 27000, answers: { '3m': ans('weekly'), '1y': ans('stopped') } }),
  ];
  const s = at1y(productCard(world('furniture', owners), 'p', NOW));
  assert.strictEqual(s.costPerUseKind, 'estimated');
  // Still-using owners alone: ₹27,000 / 270 uses = ₹100. Counting everyone, the middle owner is a
  // daily user, so the typical figure stays ₹100, but it's no longer only the happy owners.
  assert.strictEqual(s.costPerUse, 100);
  assert.ok(s.costPerUseRange.low < s.costPerUse && s.costPerUse < s.costPerUseRange.high, JSON.stringify(s.costPerUseRange));
  // "Most days" read as every day (365) vs just over half (180): ₹74 to ₹150.
  assert.deepStrictEqual(s.costPerUseRange, { low: roundRupees(27000 / 365), high: roundRupees(27000 / 180) });

  // If most owners stopped, the typical owner's cost per use is set by them.
  const mostlyQuit = [
    ...Array(2).fill({ price: 27000, answers: { '3m': ans('daily'), '1y': ans('daily') } }),
    ...Array(3).fill({ price: 27000, answers: { '3m': ans('weekly'), '1y': ans('stopped') } }),
  ];
  const q = at1y(productCard(world('furniture', mostlyQuit), 'p', NOW));
  assert.ok(q.costPerUse > 100, `quitters raise it: ${q.costPerUse}`);
});

test('if most owners never really used it, there is no typical figure', () => {
  const owners = [
    { price: 5000, answers: { '1y': ans('daily') } },
    ...Array(2).fill({ price: 5000, answers: { '3m': ans('stopped'), '1y': ans('gone') } }),
  ];
  const s = at1y(productCard(world('furniture', owners), 'p', NOW));
  assert.strictEqual(s.costPerUse, null);
  assert.strictEqual(s.costPerUseMostlyUnused, true);
  assert.strictEqual(s.costPerUseRange, null);
});

test('memberships use the counted visits, and members who never went count too', () => {
  // ₹12,000 a year. Visits last month: 10, 10, 0 → per visit ₹100, ₹100, never.
  const owners = [
    { price: 12000, answers: { '1y': ans('weekly', { categoryAnswer: '10' }) } },
    { price: 12000, answers: { '1y': ans('weekly', { categoryAnswer: '10' }) } },
    { price: 12000, answers: { '1y': ans('stopped', { categoryAnswer: '0' }) } },
  ];
  const s = at1y(productCard(world('membership', owners), 'p', NOW));
  assert.strictEqual(s.costPerUseKind, 'counted');
  assert.strictEqual(s.costPerUse, 100);
  assert.strictEqual(s.costPerUseRange, null, 'a counted figure, not a range');
  assert.strictEqual(s.costPerUseUnit, 'visit');

  // Two of three members didn't go: most got nothing for it.
  owners[1] = { price: 12000, answers: { '1y': ans('stopped', { categoryAnswer: '0' }) } };
  const t = at1y(productCard(world('membership', owners), 'p', NOW));
  assert.strictEqual(t.costPerUse, null);
  assert.strictEqual(t.costPerUseMostlyUnused, true);
});
