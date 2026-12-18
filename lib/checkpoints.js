// Checkpoint timing. Nothing is asked at purchase; questions unlock at 3 months, 1 year and 2 years.

const DAY = 24 * 60 * 60 * 1000;

const CHECKPOINTS = [
  { id: '3m', days: 91, months: 3, label: '3 months' },
  { id: '1y', days: 365, months: 12, label: '1 year' },
  { id: '2y', days: 730, months: 24, label: '2 years' },
];
const cpById = Object.fromEntries(CHECKPOINTS.map((c) => [c.id, c]));

const ageDays = (item, now) => Math.floor((now - Date.parse(item.purchasedAt)) / DAY);

// Answers are snapshots. Only the most recently reached checkpoint can be answered:
// if you add something you've owned for 14 months, you answer the 1-year questions,
// and the 3-month snapshot is marked as missed (we don't ask you to remember how you felt).
function checkpointState(item, checkins, now) {
  const age = ageDays(item, now);
  const answered = new Set(checkins.filter((c) => c.itemId === item.id).map((c) => c.checkpoint));
  const reached = CHECKPOINTS.filter((cp) => age >= cp.days);
  const latest = reached[reached.length - 1] || null;
  const due = latest && !answered.has(latest.id) ? latest : null;
  const next = CHECKPOINTS.find((cp) => age < cp.days) || null;
  const timeline = CHECKPOINTS.map((cp) => ({
    id: cp.id,
    label: cp.label,
    at: new Date(Date.parse(item.purchasedAt) + cp.days * DAY).toISOString(),
    status: answered.has(cp.id) ? 'answered' : cp === due ? 'due' : age >= cp.days ? 'missed' : 'upcoming',
  }));
  return {
    age,
    due,
    next: next ? { ...next, inDays: next.days - age } : null,
    timeline,
  };
}

module.exports = { DAY, CHECKPOINTS, cpById, ageDays, checkpointState };
