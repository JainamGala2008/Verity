'use strict';
// The app is split into plain scripts in public/js/, loaded in order by index.html and cached for
// offline use by sw.js. A file left out of either, or listed but missing, breaks the app; and a
// missing file is answered with index.html, so it fails as a confusing syntax error. These
// checks catch that before anyone opens the app.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { appScripts, PUBLIC } = require('./app-files');

const scripts = appScripts();
const read = (f) => fs.readFileSync(path.join(PUBLIC, f), 'utf8');

test('index.html loads every file in public/js, each once, with main.js last', () => {
  const onDisk = fs.readdirSync(path.join(PUBLIC, 'js')).filter((f) => f.endsWith('.js')).map((f) => `/js/${f}`).sort();
  assert.deepStrictEqual([...scripts].sort(), onDisk);
  assert.strictEqual(new Set(scripts).size, scripts.length, 'a file is loaded twice');
  assert.strictEqual(scripts[0], '/js/core.js', 'core.js holds the helpers every other file uses');
  assert.strictEqual(scripts[scripts.length - 1], '/js/main.js', 'main.js starts the app, so it must load last');
});

test('the offline cache holds the same files in the same order', () => {
  const m = /const APP = \[([^\]]*)\]/.exec(read('sw.js'));
  assert.ok(m, 'sw.js lists the app files as const APP = [...]');
  assert.deepStrictEqual(m[1].split(',').map((x) => x.trim().replace(/^'|'$/g, '')), scripts);
});

test('each file is valid on its own, and none is too big to read comfortably', () => {
  for (const f of scripts) {
    const src = read(f);
    assert.doesNotThrow(() => new vm.Script(src, { filename: f }), `${f} does not parse`);
    assert.match(src, /^'use strict';/, `${f} starts with 'use strict'`);
    assert.ok(src.length < 40 * 1024, `${f} is ${Math.round(src.length / 1024)} KB: split it further`);
  }
});

// Plain scripts share one global scope, but a function is only defined once its file has loaded.
// Code that runs while the files load may only use what is defined in its own file or earlier ones.
test('the files load in a browser-like page without errors, and the app starts', async () => {
  const el = () => ({ innerHTML: '', dataset: {}, style: { setProperty() {}, removeProperty() {} }, focus() {}, remove() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], classList: { add() {}, remove() {}, toggle() {} } });
  const calls = [];
  const store = new Map();
  const ctx = {
    console,
    document: { documentElement: el(), getElementById: () => el(), querySelector: () => el(), querySelectorAll: () => [], addEventListener() {}, body: el() },
    location: { hash: '#/', protocol: 'http:', origin: 'http://localhost' },
    history: { replaceState() {} },
    navigator: {},
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    addEventListener() {},
    scrollTo() {},
    fetch: async (url) => { calls.push(String(url)); return { ok: true, status: 200, json: async () => ({}) }; },
    setTimeout, clearTimeout, Intl, URL, URLSearchParams, Promise,
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of ['/email-import.js', ...scripts]) {
    assert.doesNotThrow(() => vm.runInContext(read(f), ctx, { filename: f }), `${f} failed while loading`);
  }
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(calls.some((u) => u.includes('/api/meta')), 'main.js started the app (it asked the server for its settings)');
});

test('one look: Verity blue, with light (the default), dark and system', () => {
  const core = read('/js/core.js');
  const settings = read('/js/settings.js');
  assert.match(core, /DEVICE_DEFAULTS = \{ theme: 'light'/, 'light is the default theme');
  assert.doesNotMatch(core + settings, /PALETTES|applyPalette|p-pal/, 'no colour sets to choose from');
  const themes = /setSeg\('p-theme', (\[\[.*?\]\]),/.exec(settings);
  assert.ok(themes, 'Settings has a theme choice');
  assert.deepStrictEqual([...themes[1].matchAll(/\['(\w+)'/g)].map((m) => m[1]), ['light', 'dark', 'system']);
});
