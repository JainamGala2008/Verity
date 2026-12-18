// Usage: node scripts/backup.js
// Writes a backup of the database now (safe while the app is running), into BACKUP_DIR
// (default: <DATA_DIR>/backups), replacing today's if there is one.
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { loadConfig } = require('../lib/config');
const { backupIfDue } = require('../lib/backup');

const cfg = loadConfig();
const db = new DatabaseSync(path.join(cfg.dataDir, 'app.db'), { readOnly: true });
backupIfDue(db, cfg.backupDir, { keep: cfg.backupKeep, force: true })
  .then((file) => { console.log(`Backup written: ${file}`); db.close(); })
  .catch((e) => { console.error(`Backup failed: ${e.message}`); process.exit(1); });
