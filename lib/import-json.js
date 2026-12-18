// Moves data from the old single-file store (data/db.json) into SQLite, all in one transaction.
const { insertData } = require('./db');
const { DEFAULT_PREFS } = require('./notify');

function importJson(repo, json, { userId = 'me' } = {}) {
  const data = {
    products: json.products || [],
    items: json.items || [],
    checkins: json.checkins || [],
    breaks: json.breaks || [],
  };
  repo.tx(() => {
    repo.ensureUser(userId);
    insertData(repo, data);

    const s = json.settings || {};
    repo.updateSettings(userId, {
      maxPerWeek: [1, 2, 3, 5].includes(s.maxPerWeek) ? s.maxPerWeek : 1,
      notify: { ...DEFAULT_PREFS, ...(s.notify || {}) },
    });
    const known = new Set(data.products.map((p) => p.id));
    for (const [pid, views] of Object.entries(json.views || {})) {
      if (known.has(pid)) repo.setViews(pid, Number(views) || 0);
    }
    for (const sub of json.pushSubs || []) repo.upsertSub(userId, sub);
    for (const entry of json.pushLog || []) repo.insertPushLog(userId, entry);
  });
  return {
    products: data.products.length,
    items: data.items.length,
    checkins: data.checkins.length,
    breaks: data.breaks.length,
  };
}

module.exports = { importJson };
