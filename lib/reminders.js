// Time-sensitive reminders for one owned item: return window, warranty end, subscription renewal.
const { DAY, ageDays } = require('./checkpoints');
const { getCategory } = require('./categories');
const { moneyFormat } = require('./money');

// money: the site's currency (lib/money.js), for the cost per visit in renewal reminders.
function reminderFor(item, product, checkins, t, money = moneyFormat()) {
  const out = [];
  const bought = Date.parse(item.purchasedAt);
  if (item.returnWindowDays > 0) {
    const end = bought + item.returnWindowDays * DAY;
    const left = Math.ceil((end - t) / DAY);
    if (left >= 0 && left <= 7) out.push({ type: 'return', itemId: item.id, daysLeft: left, cycle: 0, text: `Return window for ${product.name} closes in ${left} day${left === 1 ? '' : 's'}. Still happy with it?` });
  }
  if (item.warrantyMonths > 0) {
    const end = bought + item.warrantyMonths * 30.44 * DAY;
    const left = Math.ceil((end - t) / DAY);
    if (left >= 0 && left <= 30) out.push({ type: 'warranty', itemId: item.id, daysLeft: left, cycle: 0, text: `Warranty on ${product.name} ends in ${left} day${left === 1 ? '' : 's'}. Anything wrong with it? Now is the time to claim.` });
  }
  const cat = getCategory(product.category);
  if (cat.kind === 'subscription' && item.status !== 'gone') {
    const age = ageDays(item, t);
    const toRenewal = 365 - (age % 365);
    if (toRenewal <= 30) {
      const last = checkins.filter((c) => c.itemId === item.id).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
      let extra = '';
      if (last && cat.question && cat.question.type === 'number') {
        const n = Number(last.categoryAnswer) || 0;
        extra = n > 0 ? ` At your last check-in it cost about ${money.format(item.pricePaid / (n * 12))} per ${cat.question.unit}.` : ` At your last check-in you weren't using it.`;
      } else if (last && (last.usage === 'rarely' || last.usage === 'stopped')) {
        extra = ` At your last check-in you said you ${last.usage === 'rarely' ? 'rarely use it' : 'had stopped using it'}.`;
      }
      out.push({ type: 'renewal', itemId: item.id, daysLeft: toRenewal, cycle: Math.floor(age / 365), text: `${product.name} renews in about ${toRenewal} days.${extra}` });
    }
  }
  return out;
}

module.exports = { reminderFor };
