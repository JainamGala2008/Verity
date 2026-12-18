// Every sample note sits next to labels that agree with it: the problem it describes,
// whether that owner would buy again, whether they still use it, and how long they've had it.
const test = require('node:test');
const assert = require('node:assert');
const { seed, PRODUCTS } = require('../lib/seed');
const REAL = require('../lib/real-products');
const { tagFor } = require('../lib/note-tags');
const { CHECKPOINTS } = require('../lib/checkpoints');

const specs = new Map([...PRODUCTS, ...REAL].map((p) => [p.id, p]));
const months = Object.fromEntries(CHECKPOINTS.map((c) => [c.id, c.months]));

test('every sample note matches its labels', () => {
  const data = seed({ products: [], items: [], checkins: [], breaks: [] }, Date.parse('2026-12-10T12:00:00Z'));
  const withNotes = data.checkins.filter((c) => c.note);
  assert.ok(withNotes.length > 300, `plenty of notes (${withNotes.length})`);
  for (const c of withNotes) {
    const spec = specs.get(c.productId);
    const kind = ['happy', 'failed', 'stopped'].find((k) => (spec.notes[k] || []).includes(c.note));
    const t = tagFor(kind, c.note);
    const where = `${c.productId} ${c.checkpoint}: "${c.note}"`;
    const problem = c.problem === 'major' || c.problem === 'dead' || (c.problem === 'minor' && c.problemPart);
    if (t.part) assert.equal(c.problemPart, t.part, `problem matches: ${where}`);
    else assert.ok(!problem, `no problem label on a note that mentions none: ${where}`);
    if (t.rebuy !== 'any') assert.equal(c.rebuy === 'yes', t.rebuy === 'yes', `buy-again matches (${c.rebuy}): ${where}`);
    if (t.quit) assert.ok(!['daily', 'weekly'].includes(c.usage), `still-using matches (${c.usage}): ${where}`);
    assert.ok(t.minMonths <= months[c.checkpoint], `time owned matches: ${where}`);
  }
  // Every real product still has notes to show.
  for (const p of REAL) assert.ok(withNotes.some((c) => c.productId === p.id), `${p.id} has notes`);
});
