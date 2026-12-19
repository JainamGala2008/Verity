'use strict';
// Every value the app puts into HTML must be escaped. The app builds screens as HTML strings and
// puts them on the page with innerHTML, so one forgotten esc() would let an owner's note, a
// product name or an imported email add their own markup to someone else's screen. The page's
// Content-Security-Policy already stops injected scripts from running; this keeps the markup out.
//
// scripts/check-html.js reads the code (it doesn't run it) and lists any value it can't show is
// safe. When this test fails, wrap the value it names in esc(), or encodeURIComponent() inside a
// #/link, and run the tests again.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const SCAN = path.join(ROOT, 'scripts', 'check-html.js');
// The parser the scan uses is built into Node but only reachable with this flag.
const run = (args, input) => JSON.parse(execFileSync(process.execPath, ['--expose-internals', SCAN, ...args], { cwd: ROOT, input, encoding: 'utf8' }));
const check = (src) => run(['--stdin'], src).problems;
const show = (problems) => problems.map((p) => `\n  ${p.file || ''}:${p.line}  ${p.why ? `(${p.why}) ` : ''}${p.code}`).join('');

// The app's own scripts, in the order the page loads them.
const APP = require('./app-files').appScripts().map((f) => `public${f}`);

// Scripts that run on the same page are read together, since they share helpers.
const PAGES = [
  ['the app', APP],
  ['the email importer', ['public/email-import.js']],
  ['the extension on shop pages', ['extension/card.js', 'extension/content.js']],
  ['the extension popup', ['extension/card.js', 'extension/popup.js']],
  ['the extension settings', ['extension/options.js']],
  ['the sign-in email', ['lib/email.js']],
];

for (const [name, files] of PAGES) {
  test(`${name}: every value put into HTML is escaped`, () => {
    const r = run(files);
    assert.deepStrictEqual(r.problems, [], `Not escaped:${show(r.problems)}`);
  });
}

test('the scan is really reading the app (not passing because it found nothing)', () => {
  const r = run(APP);
  assert.ok(r.templates > 200, `only ${r.templates} HTML templates found`);
  assert.ok(r.values > 600, `only ${r.values} values found`);
  assert.ok(r.sinks > 40, `only ${r.sinks} innerHTML uses found`);
});

test('the scan catches unescaped values, however they are written', () => {
  const caught = {
    'a field in a template': 'el.innerHTML = `<b>${user.name}</b>`;',
    'a parameter of a helper': 'const b = (n) => `<i>${n}</i>`; el.innerHTML = b(1);',
    'string concatenation': "el.innerHTML = '<b>' + user.name + '</b>';",
    'insertAdjacentHTML': "el.insertAdjacentHTML('beforeend', user.bio);",
    'a variable built up with +=': "let h = ''; h += user.bio; el.innerHTML = `<div>${h}</div>`;",
    'String() is not escaping': 'el.innerHTML = `<p>${String(user.bio)}</p>`;',
    'toLocaleString() keeps a string as it is': 'el.innerHTML = `<p>${user.count.toLocaleString()}</p>`;',
    'a loop variable': 'for (const x of list) el.innerHTML += `<li>${x}</li>`;',
    'text passed where HTML goes': 'const row = (labelHtml) => `<b>${labelHtml}</b>`; el.innerHTML = row(user.name);',
    'an unquoted attribute, even escaped': 'const esc = (s) => s; el.innerHTML = `<a href=${esc(u)}>x</a>`;',
    'a value from a table the server sent': 'el.innerHTML = `<p>${S.meta.labels[k]}</p>`;',
  };
  for (const [what, src] of Object.entries(caught)) assert.ok(check(src).length > 0, `not caught: ${what}`);
});

test("the scan doesn't flag safe code", () => {
  const fine = {
    'escaped': 'const esc = (s) => s; el.innerHTML = `<b>${esc(user.name)}</b>`;',
    'a table written in the code': "const T = { a: '<i>a</i>' }; el.innerHTML = `<p>${T[k] || T.a}</p>`;",
    'a list with its index': 'const esc = (s) => s; el.innerHTML = list.map((x, i) => `<li data-i="${i}">${esc(x)}</li>`).join(\'\');',
    'numbers by construction': 'el.innerHTML = `<p>${xs.length} items, ${Math.round(y * 100)}%</p>`;',
    'a helper that escapes': 'const esc = (s) => s; const chip = (t) => `<i>${esc(t)}</i>`; el.innerHTML = `<p>${chip(user.tag)}</p>`;',
    'HTML passed where HTML goes': "const row = (labelHtml) => `<b>${labelHtml}</b>`; el.innerHTML = row('<i>Hi</i>');",
  };
  for (const [what, src] of Object.entries(fine)) assert.deepStrictEqual(check(src), [], `wrongly flagged: ${what}`);
});

test('taking one esc() out of the real app is caught', () => {
  const fs = require('node:fs');
  const src = APP.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
  const needle = '${esc(p.text)}';
  assert.ok(src.includes(needle), 'the owner-note line moved; pick another esc() for this test');
  const problems = check(src.replace(needle, '${p.text}'));
  assert.ok(problems.some((p) => p.code === 'p.text'), `removing esc from an owner's note wasn't caught:${show(problems)}`);
});
