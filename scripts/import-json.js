// Usage: node scripts/import-json.js [path/to/db.json] [path/to/app.db]
// Copies an old JSON store into a new, empty SQLite database. The JSON file is left untouched.
const fs = require('fs');
const path = require('path');
const { openDb } = require('../lib/db');
const { importJson } = require('../lib/import-json');

const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const src = process.argv[2] || path.join(dataDir, 'db.json');
const dest = process.argv[3] || path.join(dataDir, 'app.db');

if (!fs.existsSync(src)) {
  console.error(`No JSON store at ${src}`);
  process.exit(1);
}
fs.mkdirSync(path.dirname(dest), { recursive: true });
const repo = openDb(dest);
if (!repo.isEmpty()) {
  console.error(`${dest} already has data. Import only into a new database.`);
  process.exit(1);
}
const counts = importJson(repo, JSON.parse(fs.readFileSync(src, 'utf8')));
repo.close();
console.log(`Imported ${counts.products} products, ${counts.items} items, ${counts.checkins} check-ins, ${counts.breaks} problem reports into ${dest}`);
