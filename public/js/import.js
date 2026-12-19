'use strict';
// Verity front end: importing purchases from email.
// The page loads public/js/*.js in order as plain scripts (see index.html); they share one global scope.

// ---------- Import from email ----------
// Emails are read in this browser by email-import.js. Only rows the person ticks are sent to the server.
async function viewImport() {
  const E = window.VerityEmail;
  const me = await refreshMe();
  const known = await api('/products');

  $app.innerHTML = `
    <a href="#/stuff" class="back">${icon('back')}Your stuff</a>
    <h1 class="mt">Find past purchases in your email</h1>
    <p class="muted">Order confirmations already know what you bought, when, and for how much. Your email is read here, in this browser. Nothing is uploaded except the purchases you tick on the next screen.</p>
    <p class="small muted">Because your emails never leave this device, we can't check them, so imported purchases aren't marked as verified. Add a receipt photo to any of them later to verify it.</p>

    <div class="card">
      <h3>Your whole mailbox (.mbox file)</h3>
      <p class="small muted">Finds everything at once. Works with exports from Gmail (Google Takeout), Apple Mail and Thunderbird. Big files are fine: it reads them in pieces.</p>
      <details class="small"><summary>How to export from Gmail</summary>
        <ol>
          <li>Open <b>takeout.google.com</b> and click <b>Deselect all</b>.</li>
          <li>Scroll to <b>Mail</b> and tick it. To keep the file small, click <b>All Mail data included</b> and pick only labels like Purchases or Inbox.</li>
          <li>Click <b>Next step</b>, then <b>Create export</b>. Google emails you a download link.</li>
          <li>Download the .zip, unzip it, and pick the <b>.mbox</b> file inside (Takeout → Mail).</li>
        </ol>
      </details>
      <label class="btn mt">Choose .mbox file<input type="file" id="mbox" accept=".mbox,.mbx,application/mbox,text/plain" hidden></label>
    </div>

    <div class="card">
      <h3>A few order emails (.eml files)</h3>
      <p class="small muted">In Gmail, open the email, click <b>⋮</b> then <b>Download message</b>. In Outlook or Apple Mail, drag the email onto your desktop.</p>
      <label class="btn secondary">Choose .eml files<input type="file" id="eml" accept=".eml,message/rfc822" multiple hidden></label>
    </div>

    <div class="card">
      <h3>Paste one email</h3>
      <textarea id="paste" placeholder="Paste the subject line, then the email text"></textarea>
      <button class="btn secondary mt" id="parsepaste">Find the purchase</button>
    </div>
    <div id="status" role="status" aria-live="polite"></div>`;

  const status = document.getElementById('status');
  const showReview = (cands, scanned) => renderReview(dedupeAgainstVault(E.dedupe(cands), me.items), scanned, known);

  document.getElementById('mbox').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const found = [];
    let scanned = 0;
    status.innerHTML = `<div class="card soft"><b>Reading ${esc(file.name)}…</b><div class="meter"><i id="bar" style="width:0%"></i></div><div class="tiny" id="sofar">Starting</div></div>`;
    const bar = document.getElementById('bar');
    const sofar = document.getElementById('sofar');
    try {
      await E.scanMbox(file, {
        onMessage: (raw) => {
          scanned++;
          if (!E.looksLikeOrder(raw)) return;
          const c = E.parseMessage(raw);
          if (c) found.push({ ...c, origin: 'email' });
        },
        onProgress: (p) => {
          bar.style.width = `${Math.round(p * 100)}%`;
          sofar.textContent = `${Number(scanned).toLocaleString(LOC())} emails read · ${found.length} possible purchases`;
        },
      });
      showReview(found, scanned);
    } catch (ex) {
      status.innerHTML = `<div class="card warn">Couldn't read that file: ${esc(ex.message)}</div>`;
    }
  });

  document.getElementById('eml').addEventListener('change', async (e) => {
    const files = [...e.target.files];
    if (!files.length) return;
    const found = [];
    for (const f of files) {
      const c = E.parseMessage(await f.text(), { force: true });
      if (c) found.push({ ...c, origin: 'email' });
    }
    showReview(found, files.length);
  });

  document.getElementById('parsepaste').addEventListener('click', () => {
    const text = document.getElementById('paste').value.trim();
    if (!text) { toast('Paste an email first.'); return; }
    const c = E.parseMessage(text, { force: true });
    showReview(c ? [{ ...c, origin: 'paste' }] : [], 1);
  });
}

// Marks rows that are already in My stuff (same name, bought within 3 days).
function dedupeAgainstVault(cands, items) {
  return cands.map((c) => {
    const dup = c.date && items.some((i) => i.product.name.toLowerCase() === c.name.toLowerCase()
      && Math.abs(Date.parse(i.purchasedAt) - Date.parse(c.date)) <= 3 * DAY);
    return { ...c, duplicate: !!dup };
  });
}

// Purchases below this are ticked off by default in an import (₹500, about 10 in most currencies).
const worthTracking = () => ({ INR: 500, JPY: 1000 }[moneyFmt().cur] || 10);

function renderReview(cands, scanned, known) {
  const rows = cands
    .map((c) => {
      // A bare "$" counts as the site's currency where that is written "$" too (USD, CAD, AUD…).
      const same = !c.currency || c.currency === moneyFmt().cur || (c.sign === '$' && curSymbol() === '$');
      const price = same && c.price != null ? Math.round(c.price) : '';
      const checked = !c.duplicate && c.date && price !== '' && price >= worthTracking() && c.confidence >= 1.5;
      return { ...c, price, foreign: !same ? (c.sign ? `${c.sign}${c.price}` : `${c.currency} ${c.price}`) : null, checked };
    })
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  if (!rows.length) {
    $app.innerHTML = `
      <div class="card soft"><h2>No purchases found</h2>
      <p class="muted">Read ${num(scanned)} email${scanned === 1 ? '' : 's'} and didn't find anything that looks like an order confirmation. Try a different file or label, or <a href="#/add?backlog">add things by hand</a>.</p>
      <a class="btn secondary" href="#/import">Try again</a></div>`;
    return;
  }

  const catOptions = (sel) => S.meta.categories.map((c) => `<option value="${esc(c.id)}" ${c.id === sel ? 'selected' : ''}>${esc(c.label)}</option>`).join('');
  $app.innerHTML = `
    <a href="#/import" class="back">${icon('back')}Start over</a>
    <h1 class="mt">Found ${rows.length} possible purchase${rows.length === 1 ? '' : 's'}</h1>
    <p class="muted small">From ${num(scanned)} email${scanned === 1 ? '' : 's'}. Tick the things worth tracking: skip groceries, gifts and one-off small stuff. If a name matches a product other owners have, pick it from the suggestions so your answers count together.</p>
    <div class="row small"><button class="linkbtn" id="all">Tick all</button><button class="linkbtn" id="none">Untick all</button></div>
    <datalist id="known">${known.map((p) => `<option value="${esc(p.product.name)}">`).join('')}</datalist>
    <div id="rows" class="mt">${rows.map((r, i) => `
      <div class="card import-row ${r.checked ? '' : 'off'}" data-i="${i}">
        <div class="head">
          <input type="checkbox" ${r.checked ? 'checked' : ''} aria-label="Import ${esc(r.name)}">
          <input type="text" class="nm" value="${esc(r.name)}" list="known" aria-label="Product name">
        </div>
        <div class="grid3">
          <label><span>Category</span><select class="cat">${catOptions(r.category)}</select></label>
          <label><span>Price paid (${curSymbol()})</span><input type="number" class="pr" min="1" inputmode="numeric" value="${esc(r.price)}"></label>
          <label><span>Bought on</span><input type="date" class="dt" max="${today()}" value="${esc(r.date || '')}"></label>
        </div>
        <div class="row mt tiny">
          ${r.merchant ? `<span>${esc(r.merchant)}</span>` : ''}
          ${r.duplicate ? '<span class="chip">already in My stuff</span>' : ''}
          ${r.foreign ? `<span class="chip warn">was ${esc(r.foreign)}: enter what it cost in ${curSymbol()}</span>` : r.price === '' ? '<span class="chip warn">price not found</span>' : !r.priceSure ? '<span class="chip warn">check the price</span>' : ''}
          ${!r.date ? '<span class="chip warn">date not found</span>' : ''}
          ${r.date && (Date.now() - Date.parse(r.date)) / DAY >= 91 ? '<span class="chip ok">check-in open right away</span>' : ''}
        </div>
        <div class="tiny mt" title="${esc(r.subject)}">“${esc(r.subject.slice(0, 90))}${r.subject.length > 90 ? '…' : ''}”</div>
      </div>`).join('')}</div>
    <div class="sticky-bar"><p class="tiny" id="ierr" role="alert"></p><button class="btn block" id="go"></button></div>`;

  const $rows = [...document.querySelectorAll('.import-row')];
  const count = () => {
    const n = $rows.filter((el) => el.querySelector('input[type=checkbox]').checked).length;
    const go = document.getElementById('go');
    go.textContent = n ? `Add ${n} to My stuff` : 'Tick something to add';
    go.disabled = !n;
  };
  $rows.forEach((el) => el.querySelector('input[type=checkbox]').addEventListener('change', (e) => {
    el.classList.toggle('off', !e.target.checked);
    count();
  }));
  const setAll = (v) => { $rows.forEach((el) => { el.querySelector('input[type=checkbox]').checked = v; el.classList.toggle('off', !v); }); count(); };
  document.getElementById('all').addEventListener('click', () => setAll(true));
  document.getElementById('none').addEventListener('click', () => setAll(false));
  count();

  document.getElementById('go').addEventListener('click', async () => {
    const err = document.getElementById('ierr');
    err.textContent = '';
    const picked = [];
    let invalid = 0;
    for (const el of $rows) {
      if (!el.querySelector('input[type=checkbox]').checked) continue;
      const r = rows[Number(el.dataset.i)];
      const nm = el.querySelector('.nm'), pr = el.querySelector('.pr'), dt = el.querySelector('.dt');
      const ok = { nm: !!nm.value.trim(), pr: Number(pr.value) > 0, dt: !!dt.value && dt.value <= today() };
      nm.classList.toggle('invalid', !ok.nm); pr.classList.toggle('invalid', !ok.pr); dt.classList.toggle('invalid', !ok.dt);
      if (!ok.nm || !ok.pr || !ok.dt) { invalid++; continue; }
      picked.push({
        origin: r.origin,
        row: { name: nm.value.trim(), category: el.querySelector('.cat').value, pricePaid: Number(pr.value), purchasedAt: dt.value, merchant: r.merchant },
      });
    }
    if (invalid) { err.textContent = `${invalid} ticked row${invalid > 1 ? 's need' : ' needs'} a name, price and date (marked in orange).`; return; }
    const go = document.getElementById('go');
    go.disabled = true;
    go.textContent = 'Adding…';
    try {
      let added = 0, dueNow = 0, skipped = [];
      for (const origin of ['email', 'paste']) {
        const items = picked.filter((p) => p.origin === origin).map((p) => p.row);
        if (!items.length) continue;
        const res = await api('/items/bulk', { method: 'POST', body: { source: origin, items } });
        added += res.added; dueNow += res.dueNow; skipped = skipped.concat(res.skipped);
      }
      $app.innerHTML = `
        <div class="card accent">
          <h2>Added ${esc(added)} thing${added === 1 ? '' : 's'} to My stuff</h2>
          <p class="muted mb0">${dueNow ? `${esc(dueNow)} of them ${dueNow === 1 ? 'has' : 'have'} been yours long enough to answer a check-in right away. Answers from long-time owners are the ones shoppers can't find anywhere else.` : "None of them is old enough for a check-in yet. We'll ask when they reach 3 months."}</p>
        </div>
        ${skipped.length ? `<p class="small muted">Skipped ${skipped.length} already in My stuff: ${skipped.map(esc).join(', ')}.</p>` : ''}
        <div class="row">${dueNow ? '<a class="btn" href="#/">Answer the first one</a>' : ''}<a class="btn secondary" href="#/stuff">See My stuff</a></div>`;
    } catch (ex) {
      err.textContent = ex.message;
      go.disabled = false;
      count();
    }
  });
}
