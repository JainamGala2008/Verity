// One owner's view of their own things: Today, My stuff, reminders, impact.
// Reads through the repository (lib/db.js); the logic is unchanged from the single-file version.
const { DAY, checkpointState } = require('./checkpoints');
const { getCategory } = require('./categories');
const { reminderFor } = require('./reminders');

function meView(repo, userId, t, { newAccountDays = 0, money } = {}) {
  const settings = repo.getSettings(userId);
  const user = repo.getUser(userId);
  const duplicates = repo.duplicateItemIds(userId);
  // When this owner's answers start counting in public numbers (new accounts wait a few days).
  const countsFrom = user ? Date.parse(user.createdAt) + newAccountDays * DAY : t;
  const mine = repo.listItemsForUser(userId);
  const myCheckins = repo.listCheckinsForUser(userId);
  const myBreaks = repo.listBreaksForUser(userId);
  const products = new Map(repo.getProductsByIds(mine.map((i) => i.productId)).map((p) => [p.id, p]));

  const items = mine
    .map((item) => {
      const product = products.get(item.productId);
      const state = checkpointState(item, myCheckins, t);
      const age = state.age;
      return {
        ...item,
        product,
        category: getCategory(product.category),
        state,
        checkins: myCheckins.filter((c) => c.itemId === item.id).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)),
        breaks: myBreaks.filter((x) => x.itemId === item.id),
        capsule: item.timeCapsule ? { sealed: age < 730, text: age >= 730 ? item.timeCapsule : null, opensAt: new Date(Date.parse(item.purchasedAt) + 730 * DAY).toISOString() } : null,
        predictionReveal: item.prediction ? { prediction: item.prediction, revealed: age >= 365 } : null,
        reminders: reminderFor(item, product, myCheckins, t, money),
        // false when the owner has the same product more than once: only the longest-owned one counts.
        counted: !duplicates.has(item.id),
      };
    })
    .sort((a, b) => Date.parse(b.purchasedAt) - Date.parse(a.purchasedAt));

  const due = items.filter((i) => i.state.due).sort((a, b) => b.state.age - a.state.age);
  const weekAgo = t - 7 * DAY;
  const answeredThisWeek = myCheckins.filter((c) => Date.parse(c.createdAt) >= weekAgo).length;
  const cap = settings.maxPerWeek;
  const oldestThisWeek = myCheckins.filter((c) => Date.parse(c.createdAt) >= weekAgo).map((c) => Date.parse(c.createdAt)).sort()[0];

  // Impact: how many shoppers have opened the cards of products you've answered about, since you answered.
  const firstViews = new Map();
  for (const c of myCheckins) {
    const v = c.viewsAtAnswer || 0;
    if (!firstViews.has(c.productId) || firstViews.get(c.productId) > v) firstViews.set(c.productId, v);
  }
  const viewCounts = repo.getViewCounts([...firstViews.keys()]);
  let readers = 0;
  for (const [pid, v] of firstViews) readers += Math.max(0, (viewCounts[pid] || 0) - v);

  // Prediction calibration: of revealed predictions, how many came true?
  const revealed = items.filter((i) => i.predictionReveal && i.predictionReveal.revealed);
  let predictions = null;
  if (revealed.length) {
    const right = revealed.filter((i) => {
      const c = i.checkins.find((x) => x.checkpoint === '1y') || i.checkins[i.checkins.length - 1];
      if (!c) return false;
      const using = c.usage === 'daily' || c.usage === 'weekly';
      return (i.prediction === 'yes') === using;
    }).length;
    predictions = { total: revealed.length, right };
  }

  return {
    settings,
    account: { countsPublicly: countsFrom <= t, countsFrom: new Date(countsFrom).toISOString() },
    week: {
      answered: answeredThisWeek,
      cap,
      done: answeredThisWeek >= cap,
      freshAt: oldestThisWeek ? new Date(oldestThisWeek + 7 * DAY).toISOString() : null,
    },
    next: due[0] ? due[0].id : null,
    dueCount: due.length,
    items,
    reminders: items.flatMap((i) => i.reminders).sort((a, b) => a.daysLeft - b.daysLeft),
    impact: { readers, products: firstViews.size, answers: myCheckins.length },
    predictions,
  };
}

// The slice of data the notification rules (lib/notify.js) need for one owner.
function notifyState(repo, userId, money) {
  const items = repo.listItemsForUser(userId);
  return {
    settings: repo.getSettings(userId),
    pushSubs: repo.listSubs(userId),
    pushLog: repo.listPushLog(userId),
    items,
    checkins: repo.listCheckinsForUser(userId),
    breaks: repo.listBreaksForUser(userId),
    products: repo.getProductsByIds(items.map((i) => i.productId)),
    money, // the site's currency, for prices in reminders
  };
}

module.exports = { meView, notifyState };
