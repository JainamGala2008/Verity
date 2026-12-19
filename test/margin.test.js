'use strict';
// The 95% ranges on the Two-Year Card: Wilson score interval on the weighted (effective) sample size.
const test = require('node:test');
const assert = require('node:assert');
const { wilson, effectiveN } = require('../lib/aggregate');

const close = (a, b, eps = 0.001) => assert.ok(Math.abs(a - b) < eps, `${a} is not ≈ ${b}`);

test('Wilson range matches the textbook values', () => {
  // 12 of 15 (80%): the known Wilson 95% interval is about 54.8%–93.0%.
  const r = wilson(12 / 15, 15);
  close(r.low, 0.548);
  close(r.high, 0.930);
});

test('the range stays inside 0–100% and is not zero-width at the extremes', () => {
  const all = wilson(1, 15);
  assert.strictEqual(all.high, 1);
  assert.ok(all.low < 0.9 && all.low > 0.7, `low was ${all.low}`);
  const none = wilson(0, 15);
  assert.strictEqual(none.low, 0);
  assert.ok(none.high > 0.15, `high was ${none.high}`);
});

test('no answers means no range', () => {
  assert.strictEqual(wilson(null, 10), null);
  assert.strictEqual(wilson(0.5, 0), null);
});

test('effective sample size: equal weights count fully, mixed weights count a little less', () => {
  const w = (arr) => arr.map((x) => ({ w: x }));
  close(effectiveN(w([1, 1, 1, 1])), 4);
  close(effectiveN(w([0.5, 0.5, 0.5, 0.5])), 4);
  // 10 verified + 10 unverified: (15)^2 / (10 + 2.5) = 18
  close(effectiveN(w([...Array(10).fill(1), ...Array(10).fill(0.5)])), 18);
  assert.strictEqual(effectiveN([]), 0);
});

test('a mixed sample gives a wider range than its raw count would', () => {
  const nEff = effectiveN([...Array(10).fill({ w: 1 }), ...Array(10).fill({ w: 0.5 })]);
  const mixed = wilson(0.7, nEff);
  const raw = wilson(0.7, 20);
  assert.ok(mixed.high - mixed.low > raw.high - raw.low);
});
