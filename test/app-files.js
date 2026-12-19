'use strict';
// The app's scripts, as public/index.html loads them (a helper for the tests, not a test itself).
const fs = require('node:fs');
const path = require('node:path');

const PUBLIC = path.join(__dirname, '..', 'public');
const appScripts = () => [...fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8').matchAll(/<script src="(\/js\/[^"]+)"><\/script>/g)].map((m) => m[1]);

module.exports = { appScripts, PUBLIC };
