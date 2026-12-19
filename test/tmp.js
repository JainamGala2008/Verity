// Temporary folders for tests, removed when the test file finishes so runs don't fill the disk.
const fs = require('fs');
const os = require('os');
const path = require('path');

const made = [];
process.on('exit', () => {
  for (const d of made) { try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* still open: the OS cleans temp */ } }
});
function makeTmp(prefix = 'verity-') {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  made.push(d);
  return d;
}
module.exports = { makeTmp };
