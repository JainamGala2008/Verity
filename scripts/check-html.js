'use strict';
// Finds values put into HTML that aren't known to be safe.
//
// The app builds its screens as HTML strings (`<b>${value}</b>`) and puts them on the page with
// innerHTML. That is only safe if every value is escaped. This reads the code, finds every
// template literal that holds HTML, and checks that each `${...}` in it is one of:
//   - escaped: esc(x) or encodeURIComponent(x)
//   - text written in the code itself: "text", 12, a constant table such as ICONS[name]
//   - a number by construction: x.length, Math.round(...), a * b, a comparison
//   - a call to a function in the same file whose every return value passes these same rules
//     (worked out by the scan, so helpers like chip() or voteBtn() are checked, not trusted)
//   - a local variable whose every assigned value passes these rules
//   - inside TABLE.map((row) => …), where TABLE is written in the code, the row's values
//   - a ternary, && or || of the above; another template whose values pass; xs.map(f).join('')
//     where f passes
// A function's parameters and data from the server are not safe until escaped. The one exception
// is a parameter whose name ends in Html (like setRow's controlHtml): it is meant to receive HTML,
// so the scan checks what every call passes in that position instead. Anything else is reported
// with its line, as is a value placed in an unquoted attribute, and anything given to innerHTML,
// outerHTML or insertAdjacentHTML that doesn't pass the same rules.
//
// Run by test/html-safety.test.js. Uses Node's built-in JavaScript parser (acorn), which is only
// reachable with --expose-internals, so the test starts this file that way:
//   node --expose-internals scripts/check-html.js public/js/core.js public/js/ui.js …   (the app: every file in public/js, in index.html order)

const fs = require('fs');
const acorn = require('internal/deps/acorn/acorn/dist/acorn');
const walk = require('internal/deps/acorn/acorn-walk/dist/walk');

const ESCAPERS = new Set(['esc', 'encodeURIComponent']);
const NUMERIC_CALLS = new Set(['Number', 'parseInt', 'parseFloat', 'Math.round', 'Math.max', 'Math.min', 'Math.floor', 'Math.ceil', 'Math.abs', 'Date.now']);
// Methods that keep a safe string safe (given safe arguments), or give a number.
const KEEPS_SAFE = new Set(['trim', 'slice', 'toUpperCase', 'toLowerCase', 'replace', 'padStart', 'toFixed', 'toLocaleString', 'toLocaleDateString', 'toLocaleTimeString', 'toISOString', 'toString']);
const FUNC = /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/;

// globalThis.NAME = value → 'NAME'
const globalName = (n) => (n.type === 'AssignmentExpression' && n.operator === '=' && n.left.type === 'MemberExpression' && !n.left.computed
  && n.left.object.type === 'Identifier' && n.left.object.name === 'globalThis' ? n.left.property.name : null);

const hasTags = (t) => t.quasis.some((q) => /<[a-z/!]/i.test(q.value.cooked ?? q.value.raw));

// Children of a node, for hand-written walks.
function children(n) {
  const out = [];
  for (const k of Object.keys(n)) {
    if (k === 'loc') continue;
    const v = n[k];
    if (Array.isArray(v)) v.forEach((x) => x && typeof x.type === 'string' && out.push(x));
    else if (v && typeof v.type === 'string') out.push(v);
  }
  return out;
}

function analyse(src) {
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script', locations: true });
  const parent = new Map();
  walk.fullAncestor(ast, (node, _s, anc) => { if (anc.length > 1) parent.set(node, anc[anc.length - 2]); });

  // Every named function in the file, by name. A name used twice is safe only if all are.
  const fns = new Map();
  const addFn = (name, fn) => { if (!fns.has(name)) fns.set(name, []); fns.get(name).push(fn); };
  walk.full(ast, (n) => {
    if (n.type === 'FunctionDeclaration' && n.id) addFn(n.id.name, n);
    if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && n.init && FUNC.test(n.init.type)) addFn(n.id.name, n.init);
    if (globalName(n) && FUNC.test(n.right.type)) addFn(globalName(n), n.right);
  });
  // Values shared between scripts as globalThis.NAME = …, like the extension's card helpers.
  const globals = new Map();
  walk.full(ast, (n) => { const g = globalName(n); if (g) { if (!globals.has(g)) globals.set(g, []); globals.get(g).push(n.right); } });

  const names = (pattern, out = []) => {
    if (!pattern) return out;
    if (pattern.type === 'Identifier') out.push(pattern.name);
    else if (pattern.type === 'AssignmentPattern') names(pattern.left, out);
    else if (pattern.type === 'RestElement') names(pattern.argument, out);
    else if (pattern.type === 'ObjectPattern') pattern.properties.forEach((p) => names(p.type === 'RestElement' ? p : p.value, out));
    else if (pattern.type === 'ArrayPattern') pattern.elements.forEach((e) => names(e, out));
    return out;
  };

  // Visit the nodes of a scope, without going into functions nested in it.
  const ownNodes = (scope, visit) => {
    const body = scope.type === 'Program' ? scope : scope.body;
    const stack = [body];
    while (stack.length) {
      const n = stack.pop();
      if (n !== body && FUNC.test(n.type)) { if (n.type === 'FunctionDeclaration') visit(n); continue; }
      visit(n);
      stack.push(...children(n));
    }
  };

  // Where is `name` defined, seen from `node`? { kind: 'param' } for parameters, loop and
  // destructured variables; { kind: 'var', values } for variables; null for globals.
  const scopeCache = new Map();
  function binding(name, node) {
    for (let s = parent.get(node); s; s = parent.get(s)) {
      if (s.type === 'CatchClause') { if (names(s.param).includes(name)) return { kind: 'param' }; continue; }
      if (/^For(Of|In)?Statement$/.test(s.type)) {
        const decl = s.type === 'ForStatement' ? s.init : s.left;
        if (decl && decl.type === 'VariableDeclaration' && decl.declarations.some((d) => names(d.id).includes(name))) return { kind: 'param' };
        continue;
      }
      if (!(FUNC.test(s.type) || s.type === 'Program')) continue;
      if (FUNC.test(s.type) && s.params[1] && s.params[1].type === 'Identifier' && s.params[1].name === name && isIndexParam(s)) return { kind: 'var', values: [] };
      if (FUNC.test(s.type) && s.params.some((p) => names(p).includes(name))) return { kind: 'param', html: /Html$/.test(name), fn: s };
      if (!scopeCache.has(s)) {
        const found = new Map();
        const get = (nm) => { if (!found.has(nm)) found.set(nm, { declared: false, unknown: false, values: [] }); return found.get(nm); };
        ownNodes(s, (n) => {
          if (n.type === 'VariableDeclarator') {
            if (n.id.type === 'Identifier') { const f = get(n.id.name); f.declared = true; f.values.push(n.init || null); }
            else names(n.id).forEach((nm) => { const f = get(nm); f.declared = true; f.unknown = true; });
          }
          if (n.type === 'FunctionDeclaration' && n.id) { const f = get(n.id.name); f.declared = true; f.values.push(n); }
          if (n.type === 'AssignmentExpression' && n.left.type === 'Identifier') {
            const f = get(n.left.name);
            if (n.operator === '=' || n.operator === '+=') f.values.push(n.right); else if (!/^[-*/%]=$/.test(n.operator)) f.unknown = true;
          }
        });
        scopeCache.set(s, found);
      }
      const f = scopeCache.get(s).get(name);
      if (f && f.declared) return f.unknown ? { kind: 'param' } : { kind: 'var', values: f.values };
    }
    return globals.has(name) ? { kind: 'var', values: globals.get(name) } : null;
  }

  // The second parameter of xs.map((x, i) => …) and friends is a number.
  const isIndexParam = (fn) => {
    const call = parent.get(fn);
    return !!call && call.type === 'CallExpression' && call.arguments[0] === fn && call.callee.type === 'MemberExpression'
      && ['map', 'forEach', 'flatMap', 'filter', 'some', 'every', 'findIndex'].includes(call.callee.property.name);
  };
  const safeFns = new Set();
  const tableFns = new Set(); // callbacks of TABLE.map(...), where TABLE is written in the code
  const inProgress = new Set();

  // A constant table written in the code, like ICONS = { cart: '<svg…>' }.
  function constTable(id) {
    const b = binding(id.name, id);
    if (!b || b.kind !== 'var' || b.values.length !== 1) return false;
    const v = b.values[0];
    if (!v) return false;
    if (v.type === 'ObjectExpression') return v.properties.every((p) => p.type === 'Property' && isSafe(p.value));
    if (v.type === 'ArrayExpression') return v.elements.every((e) => e && isSafe(e));
    if (v.type === 'CallExpression' && v.callee.type === 'MemberExpression' && v.callee.object.type === 'Identifier' && v.callee.object.name === 'Object' && v.callee.property.name === 'freeze') return v.arguments[0] && v.arguments[0].type === 'ObjectExpression' && v.arguments[0].properties.every((p) => p.type === 'Property' && isSafe(p.value));
    return false;
  }

  const callName = (c) => (c.type === 'Identifier' ? c.name : c.type === 'MemberExpression' && !c.computed && c.object.type === 'Identifier' ? `${c.object.name}.${c.property.name}` : null);

  function fnSafe(fn) {
    if (fn.body.type !== 'BlockStatement') return isSafe(fn.body);
    const stack = [fn.body];
    while (stack.length) {
      const n = stack.pop();
      if (FUNC.test(n.type)) continue;
      if (n.type === 'ReturnStatement' && n.argument && !isSafe(n.argument)) return false;
      stack.push(...children(n));
    }
    return true;
  }

  function isSafe(node) {
    if (!node) return true;
    switch (node.type) {
      case 'Literal': return true; // written in the code
      case 'TemplateLiteral': return node.expressions.every(isSafe);
      case 'ConditionalExpression': return isSafe(node.consequent) && isSafe(node.alternate);
      case 'LogicalExpression': return isSafe(node.left) && isSafe(node.right);
      case 'BinaryExpression': return node.operator === '+' ? isSafe(node.left) && isSafe(node.right) : true; // arithmetic and comparisons give numbers or booleans
      case 'UnaryExpression': case 'UpdateExpression': return true;
      case 'ArrayExpression': return node.elements.every(isSafe);
      case 'ObjectExpression': return node.properties.every((p) => p.type === 'Property' && isSafe(p.value)); // e.g. date format options
      case 'ArrowFunctionExpression': case 'FunctionExpression': return true; // judged when called
      case 'SequenceExpression': return isSafe(node.expressions[node.expressions.length - 1]);
      case 'Identifier': {
        if (node.name === 'undefined') return true;
        const b = binding(node.name, node);
        if (b && b.kind === 'param' && (b.html || tableFns.has(b.fn))) return true; // checked at every call / a table written in the code
        if (!b || b.kind === 'param') return false;
        const key = b.values;
        if (inProgress.has(key)) return true; // a loop like `s = s + …`: judged by its other values
        inProgress.add(key);
        try { return b.values.every((v) => v === null || FUNC.test(v.type) || isSafe(v)); } finally { inProgress.delete(key); }
      }
      case 'MemberExpression': {
        if (!node.computed && node.property.name === 'length') return true;
        let base = node.object;
        while (base.type === 'MemberExpression') base = base.object;
        return base.type === 'Identifier' && constTable(base);
      }
      case 'CallExpression': {
        const c = node.callee;
        const name = callName(c);
        if (name && (ESCAPERS.has(name) || NUMERIC_CALLS.has(name))) return true;
        if (c.type === 'Identifier' && safeFns.has(c.name)) return true;
        if (c.type === 'MemberExpression' && !c.computed) {
          const m = c.property.name;
          if (m === 'join') {
            const inner = c.object;
            if (inner.type === 'CallExpression' && inner.callee.type === 'MemberExpression' && ['map', 'flatMap'].includes(inner.callee.property.name)) {
              const f = inner.arguments[0];
              const list = inner.callee.object;
              if (f && FUNC.test(f.type) && list.type === 'Identifier' && constTable(list)) tableFns.add(f);
              if (f && f.type === 'Identifier') return ESCAPERS.has(f.name) || safeFns.has(f.name);
              return !!f && FUNC.test(f.type) && fnSafe(f);
            }
            return isSafe(inner);
          }
          if (KEEPS_SAFE.has(m)) return isSafe(c.object) && node.arguments.every(isSafe);
        }
        return false;
      }
      case 'NewExpression': return node.callee.type === 'Identifier' && node.callee.name === 'Date'; // a date only ever prints as a date
      default: return false;
    }
  }

  walk.full(ast, (n) => {
    if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && ['map', 'flatMap'].includes(n.callee.property.name)
      && n.callee.object.type === 'Identifier' && n.arguments[0] && FUNC.test(n.arguments[0].type) && constTable(n.callee.object)) tableFns.add(n.arguments[0]);
  });

  // Work out which local functions are safe: start by assuming all are, and drop any whose
  // returns aren't, until nothing changes.
  for (const name of fns.keys()) safeFns.add(name);
  for (let changed = true; changed;) {
    changed = false;
    for (const [name, list] of fns) if (safeFns.has(name) && !list.every(fnSafe)) { safeFns.delete(name); changed = true; }
  }

  const problems = [];
  // Whatever is passed to an ...Html parameter must itself be safe.
  const paramName = (p) => (p.type === 'AssignmentPattern' ? p.left : p).name;
  walk.full(ast, (n) => {
    if (n.type !== 'CallExpression' || n.callee.type !== 'Identifier' || !fns.has(n.callee.name)) return;
    for (const fn of fns.get(n.callee.name)) {
      fn.params.forEach((p, i) => {
        const pn = paramName(p);
        if (pn && /Html$/.test(pn) && n.arguments[i] && !isSafe(n.arguments[i])) {
          problems.push({ line: n.arguments[i].loc.start.line, code: src.slice(n.arguments[i].start, n.arguments[i].end).replace(/\s+/g, ' ').slice(0, 140), why: `passed to ${n.callee.name}(${pn})` });
        }
      });
    }
  });
  // Everything handed to the page as HTML must be safe too, however it was built ('<b>' + x, a
  // variable, a function's result), not only values inside templates.
  const sink = (node, what) => { if (!isSafe(node)) problems.push({ line: node.loc.start.line, code: src.slice(node.start, node.end).replace(/\s+/g, ' ').slice(0, 140), why: what }); };
  let sinks = 0;
  walk.full(ast, (n) => {
    if (n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression' && !n.left.computed && ['innerHTML', 'outerHTML'].includes(n.left.property.name)) { sinks++; sink(n.right, n.left.property.name); }
    if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && !n.callee.computed && n.callee.property.name === 'insertAdjacentHTML' && n.arguments[1]) { sinks++; sink(n.arguments[1], 'insertAdjacentHTML'); }
  });
  let templates = 0, values = 0;
  walk.full(ast, (n) => {
    if (n.type !== 'TemplateLiteral' || !hasTags(n)) return;
    templates++;
    values += n.expressions.length;
    n.expressions.forEach((e, i) => {
      const before = n.quasis[i].value.cooked ?? '';
      const code = src.slice(e.start, e.end).replace(/\s+/g, ' ').slice(0, 140);
      // An attribute value must be quoted, or escaping can't keep it inside the attribute.
      if (/<[a-z][^>]*=\s*$/i.test(before)) problems.push({ line: e.loc.start.line, code, why: 'unquoted attribute' });
      else if (!isSafe(e)) problems.push({ line: e.loc.start.line, code });
    });
  });
  const unsafeFunctions = [];
  for (const [name, list] of fns) if (!safeFns.has(name)) {
    for (const fn of list) {
      const bad = [];
      if (fn.body.type !== 'BlockStatement') { if (!isSafe(fn.body)) bad.push(fn.body); }
      else { const st = [fn.body]; while (st.length) { const n = st.pop(); if (FUNC.test(n.type)) continue; if (n.type === 'ReturnStatement' && n.argument && !isSafe(n.argument)) bad.push(n.argument); st.push(...children(n)); } }
      bad.forEach((b) => unsafeFunctions.push({ name, line: b.loc.start.line, code: src.slice(b.start, b.end).replace(/\s+/g, ' ').slice(0, 120) }));
    }
  }
  return { problems, templates, values, sinks, unsafeFunctions };
}

// Scripts loaded on the same page share globals, so they are read together. Each problem says
// which file and line it is in.
function scan(...files) {
  const parts = files.map((f) => ({ f, src: fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n') }));
  let line = 1;
  const starts = parts.map((x) => { const s0 = line; line += x.src.split('\n').length; return s0; });
  const r = analyse(parts.map((x) => x.src).join('\n'));
  const where = (ln) => { let i = starts.length - 1; while (i > 0 && starts[i] > ln) i--; return { file: parts[i].f, line: ln - starts[i] + 1 }; };
  r.problems = r.problems.map((p) => ({ ...p, ...where(p.line) }));
  r.unsafeFunctions = r.unsafeFunctions.map((p) => ({ ...p, ...where(p.line) }));
  return r;
}

if (require.main === module) {
  // node --expose-internals scripts/check-html.js a.js b.js   reads a.js and b.js together
  // node --expose-internals scripts/check-html.js --stdin      reads code from standard input (used by the tests)
  if (process.argv[2] === '--stdin') {
    let src = '';
    process.stdin.setEncoding('utf8').on('data', (c) => { src += c; }).on('end', () => process.stdout.write(JSON.stringify(analyse(src))));
  } else process.stdout.write(JSON.stringify(scan(...process.argv.slice(2))));
}

module.exports = { scan, analyse };
