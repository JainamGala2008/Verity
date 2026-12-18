// Daily database backups using SQLite's online backup (safe while the app is running).
// Files: <backupDir>/app-YYYY-MM-DD.db, keeping the newest `keep` of them.
const fs = require('fs');
const path = require('path');
const sqlite = require('node:sqlite');

const NAME = /^app-(\d{4}-\d{2}-\d{2})\.db$/;

function listBackups(dir) {
  try { return fs.readdirSync(dir).filter((f) => NAME.test(f)).sort(); } catch { return []; }
}

// Makes today's backup if there isn't one yet. Returns the file written, or null.
async function backupIfDue(db, dir, { keep = 14, now = Date.now(), force = false } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const day = new Date(now).toISOString().slice(0, 10);
  const file = path.join(dir, `app-${day}.db`);
  if (fs.existsSync(file) && !force) return null;
  const tmp = `${file}.partial`;
  fs.rmSync(tmp, { force: true });
  await sqlite.backup(db, tmp);
  fs.renameSync(tmp, file);
  for (const old of listBackups(dir).slice(0, -keep)) fs.rmSync(path.join(dir, old), { force: true });
  return file;
}

module.exports = { backupIfDue, listBackups };
