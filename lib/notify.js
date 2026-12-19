// Decides which notification (if any) to send right now. The rules keep it reasonable:
// - at most ONE notification a day, never before the owner's chosen hour or after 9pm their time
// - check-in nudges stay within the owner's weekly limit, counting answers they gave on their own
// - each check-in or reminder is pushed once, never repeated
const { checkpointState, DAY } = require('./checkpoints');
const { reminderFor } = require('./reminders');

const QUIET_FROM_HOUR = 21;
const DEFAULT_PREFS = { checkins: true, reminders: true, hour: 19 };

// getTimezoneOffset() is minutes *behind* UTC (India = -330), so local = UTC - offset.
const localDate = (t, tz) => new Date(t - (tz || 0) * 60000);
const localHour = (t, tz) => localDate(t, tz).getUTCHours();
const localDay = (t, tz) => localDate(t, tz).toISOString().slice(0, 10);

function plan(db, now, userId) {
  const prefs = { ...DEFAULT_PREFS, ...(db.settings.notify || {}) };
  const subs = db.pushSubs || [];
  if (!subs.length) return { reason: 'no subscription' };
  const tz = subs[subs.length - 1].tzOffset || 0;
  const hour = localHour(now, tz);
  if (hour < prefs.hour || hour >= (prefs.until || QUIET_FROM_HOUR)) return { reason: 'outside notification hours' };

  const log = db.pushLog || [];
  const today = localDay(now, tz);
  if (log.some((l) => !l.test && localDay(Date.parse(l.at), tz) === today)) return { reason: 'already sent one today' };
  const sentKeys = new Set(log.map((l) => l.key));

  const mine = db.items.filter((i) => i.userId === userId);
  const ids = new Set(mine.map((i) => i.id));
  const checkins = db.checkins.filter((c) => ids.has(c.itemId));
  const productOf = (i) => db.products.find((p) => p.id === i.productId);

  // Reminders that are about to run out (return windows) beat everything else.
  const reminders = prefs.reminders
    ? mine.flatMap((i) => reminderFor(i, productOf(i), checkins, now, db.money).map((r) => ({ ...r, key: `${r.type}:${r.itemId}:${r.cycle || 0}` })))
        .filter((r) => !sentKeys.has(r.key))
        .sort((a, b) => a.daysLeft - b.daysLeft)
    : [];
  const urgent = reminders.find((r) => r.type === 'return');
  if (urgent) return { message: reminderMessage(urgent) };

  if (prefs.checkins) {
    const cap = db.settings.maxPerWeek || 1;
    const weekAgo = now - 7 * DAY;
    const answeredThisWeek = checkins.filter((c) => Date.parse(c.createdAt) >= weekAgo).length;
    const nudgedThisWeek = log.filter((l) => !l.test && l.key.startsWith('checkin:') && Date.parse(l.at) >= weekAgo).length;
    if (answeredThisWeek + nudgedThisWeek < cap) {
      const due = mine
        .map((i) => ({ item: i, state: checkpointState(i, checkins, now) }))
        .filter((x) => x.state.due && !sentKeys.has(`checkin:${x.item.id}:${x.state.due.id}`))
        .sort((a, b) => b.state.age - a.state.age)[0];
      if (due) {
        const p = productOf(due.item);
        return {
          message: {
            key: `checkin:${due.item.id}:${due.state.due.id}`,
            data: {
              title: `Your ${p.name}, ${due.state.due.label} on`,
              body: 'Still using it? Anything broken? Four taps, about 20 seconds.',
              url: `/#/checkin/${due.item.id}`,
              tag: `checkin-${due.item.id}`,
            },
          },
        };
      }
    }
  }

  if (reminders.length) return { message: reminderMessage(reminders[0]) };
  return { reason: 'nothing to send' };
}

function reminderMessage(r) {
  const titles = { return: 'Return window closing', warranty: 'Warranty ending soon', renewal: 'Renewal coming up' };
  return { key: r.key, data: { title: titles[r.type], body: r.text, url: `/#/item/${r.itemId}`, tag: `${r.type}-${r.itemId}` } };
}

// Sends the planned message to every subscribed browser. sendFn(sub, data) -> { ok, gone }
async function run(db, now, userId, sendFn) {
  const p = plan(db, now, userId);
  if (!p.message) return { sent: false, reason: p.reason, removedEndpoints: [], logged: null, failures: [] };
  let delivered = 0;
  const dead = [];
  const failures = []; // { host, status, error } for the log: why a browser didn't get it
  for (const sub of db.pushSubs) {
    let r;
    try { r = await sendFn(sub, p.message.data); } catch (e) { r = { ok: false, error: e.message }; }
    if (r.ok) delivered++;
    if (r.gone) dead.push(sub.endpoint);
    if (!r.ok && !r.gone) failures.push({ host: r.host || '', status: r.status || 0, error: r.error || 'not delivered' });
  }
  db.pushSubs = db.pushSubs.filter((s) => !dead.includes(s.endpoint));
  const logged = delivered ? { key: p.message.key, at: new Date(now).toISOString() } : null;
  if (logged) db.pushLog.push(logged);
  // removedEndpoints and logged let a database-backed caller persist exactly what changed.
  return { sent: delivered > 0, key: p.message.key, delivered, removed: dead.length, removedEndpoints: dead, logged, failures };
}

module.exports = { plan, run, DEFAULT_PREFS, QUIET_FROM_HOUR };
