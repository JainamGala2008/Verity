'use strict';
// Verity front end: adding a purchase and the page for one of your things.
// The page loads public/js/*.js in order as plain scripts (see index.html); they share one global scope.

// ---------- Add a purchase ----------
async function viewAdd(backlog) {
  const isBacklog = !!backlog;
  const yearAgo = new Date(Date.now() - 400 * DAY).toISOString().slice(0, 10);
  const [products, mySettings] = await Promise.all([api('/products'), api('/settings').catch(() => null)]);
  const defs = (mySettings && mySettings.defaults) || { returnWindowDays: 7, warrantyMonths: 12 };
  $app.innerHTML = `
    <a href="#/stuff" class="back">${icon('back')}Your stuff</a>
    <h1 class="mt">${isBacklog ? "Something you've owned a while" : 'Add a purchase'}</h1>
    <p class="muted small">${isBacklog
      ? "If you've had it for over 3 months, you can answer its current check-in right away. We only ask about now, not how you felt back then."
      : "Nothing is asked today. You'll get a few questions at 3 months, 1 year and 2 years."}</p>
    <form id="f" novalidate>
      <label class="field"><span>What is it?</span>
        <input type="text" id="name" list="plist" placeholder="e.g. office chair, yoga course" autocomplete="off" required>
        <datalist id="plist">${products.map((p) => `<option value="${esc(p.product.name)}">`).join('')}</datalist>
      </label>
      <div class="grid2" id="newfields">
        <label class="field"><span>Brand</span><input type="text" id="brand" placeholder="Optional"></label>
        <label class="field"><span>Category</span><select id="category">${S.meta.categories.map((c) => `<option value="${esc(c.id)}">${esc(c.label)}</option>`).join('')}</select></label>
      </div>
      <div class="grid2">
        <div class="field"><span id="pricelbl">Price paid (${curSymbol()})</span>
          <div class="row nowrap"><input type="number" id="price" min="1" inputmode="numeric" aria-labelledby="pricelbl" required>
            <select id="period" aria-label="How often you pay" hidden><option value="month">a month</option><option value="year" selected>a year</option></select></div>
          <p class="tiny muted mb0" id="periodhint" hidden></p></div>
        <label class="field"><span>Bought on (roughly is fine)</span><input type="date" id="date" max="${today()}" value="${isBacklog ? yearAgo : today()}" required></label>
      </div>
      <div class="grid2">
        <label class="field"><span>Return window (days)</span><input type="number" id="ret" min="0" value="${isBacklog ? 0 : esc(defs.returnWindowDays)}" inputmode="numeric"></label>
        <label class="field"><span>Warranty (months)</span><input type="number" id="war" min="0" value="${esc(defs.warrantyMonths)}" inputmode="numeric"></label>
      </div>
      <label class="field"><span>Receipt photo (optional; answers without one count half as much)</span><input type="file" id="receipt" accept="image/*"></label>
      <details class="card soft"><summary>Optional extras</summary>
        <label class="field mt"><span>A note to yourself in two years: why are you buying this?</span>
          <textarea id="capsule" maxlength="500" placeholder="Sealed until two years after purchase."></textarea></label>
        <fieldset class="field"><span class="small"><b>Will you still be using it a year from now?</b> We'll show you at the 1-year mark.</span>
          <div class="row mt"><label><input type="radio" name="pred" value="yes"> Yes</label><label><input type="radio" name="pred" value="no"> Probably not</label><label><input type="radio" name="pred" value="" checked> Skip</label></div>
        </fieldset>
      </details>
      <p class="tiny" id="err" role="alert"></p>
      <button class="btn block" type="submit">Save</button>
    </form>`;

  const byName = new Map(products.map((p) => [p.product.name.toLowerCase(), p.product]));
  const $name = document.getElementById('name');
  const sync = () => {
    const match = byName.get($name.value.trim().toLowerCase());
    document.getElementById('newfields').style.display = match ? 'none' : '';
    const catId = match ? match.category : document.getElementById('category').value;
    const sub = category(catId).kind === 'subscription';
    document.getElementById('pricelbl').textContent = sub ? `Price (${curSymbol()})` : `Price paid (${curSymbol()})`;
    document.getElementById('period').hidden = !sub;
    // A monthly price is saved as a yearly one; show what that comes to.
    const hint = document.getElementById('periodhint');
    const monthly = sub && document.getElementById('period').value === 'month' && Number(document.getElementById('price').value) > 0;
    hint.hidden = !monthly;
    if (monthly) hint.textContent = `Saved as ${moneyFmt().nf.format(Math.round(Number(document.getElementById('price').value) * 12))} a year.`;
  };
  $name.addEventListener('input', sync);
  document.getElementById('category').addEventListener('change', sync);
  document.getElementById('period').addEventListener('change', sync);
  document.getElementById('price').addEventListener('input', sync);

  document.getElementById('f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('err');
    const btn = e.target.querySelector('button[type=submit]');
    err.textContent = '';
    const name = $name.value.trim();
    if (!name) { err.textContent = 'Say what it is.'; return; }
    const match = byName.get(name.toLowerCase());
    const body = {
      pricePaid: document.getElementById('price').value,
      pricePeriod: document.getElementById('period').hidden ? undefined : document.getElementById('period').value,
      purchasedAt: document.getElementById('date').value,
      returnWindowDays: document.getElementById('ret').value,
      warrantyMonths: document.getElementById('war').value,
      timeCapsule: document.getElementById('capsule').value,
      prediction: (document.querySelector('input[name=pred]:checked') || {}).value || null,
    };
    if (match) body.productId = match.id;
    else body.newProduct = { name, brand: document.getElementById('brand').value, category: document.getElementById('category').value };
    btn.disabled = true;
    try {
      const file = document.getElementById('receipt').files[0];
      if (file) body.receipt = await shrinkImage(file);
      const { id } = await api('/items', { method: 'POST', body });
      const me = await refreshMe();
      const item = me.items.find((i) => i.id === id);
      if (item && item.state.due) {
        toast('Saved. Its check-in is open now.');
        location.hash = `#/checkin/${id}`;
      } else {
        toast(`Saved. First questions in ${item.state.next.inDays} days.`);
        location.hash = `#/item/${id}`;
      }
    } catch (ex) {
      err.textContent = ex.message;
      btn.disabled = false;
    }
  });
}

// Resize receipt photos in the browser so uploads stay small.
function shrinkImage(file, max = 1200) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.75));
    };
    img.onerror = () => reject(new Error("Couldn't read that image"));
    img.src = url;
  });
}

// ---------- One item ----------
const USAGE_LABEL = { daily: 'Use it most days', weekly: 'Use it weekly', rarely: 'Rarely use it', stopped: 'Stopped using it', gone: "Don't have it any more" };
const PROBLEM_LABEL = { none: 'Nothing wrong', minor: 'Minor annoyance', major: 'Major problem', dead: 'Stopped working' };
const REBUY_LABEL = { yes: 'Would buy again', cheaper: 'Only if cheaper', no: 'Would not buy again' };

async function viewItem(id) {
  const me = await refreshMe();
  const i = me.items.find((x) => x.id === id);
  if (!i) { $app.innerHTML = '<div class="empty">Not found. <a href="#/stuff">Back</a></div>'; return; }
  const bought = Date.parse(i.purchasedAt);
  const warrantyEnd = i.warrantyMonths ? new Date(bought + i.warrantyMonths * 30.44 * DAY) : null;
  const returnEnd = i.returnWindowDays ? new Date(bought + i.returnWindowDays * DAY) : null;
  const sub = i.category.kind === 'subscription';

  let html = `
    <a href="#/stuff" class="back">${icon('back')}Your stuff</a>
    <h1 class="mt">${esc(i.product.name)}</h1>
    <p class="muted small">Owned ${ownedFor(i.state.age)} · <a href="#/product/${encodeURIComponent(i.product.id)}">See what other owners say</a></p>
    ${i.state.due ? `<div class="card accent"><h3>Your ${esc(i.state.due.label)} check-in is open</h3><a class="btn" href="#/checkin/${encodeURIComponent(i.id)}">Answer (about 20 seconds)</a></div>` : ''}
    <div class="timeline">${i.state.timeline.map((t) => `<div class="tl ${esc(t.status)}"><b>${esc(t.label)}</b>${t.status === 'answered' ? 'Answered' : t.status === 'due' ? 'Open now' : t.status === 'missed' ? 'Before you joined' : fmtDate(t.at)}</div>`).join('')}</div>`;

  if (i.checkins.length) {
    html += `<div class="card"><h3>Your snapshots</h3>${i.checkins.map((c) => `
      <div class="fact"><span><b>${esc(S.meta.checkpoints.find((x) => x.id === c.checkpoint).label)}</b><br><span class="tiny">${fmtDate(c.createdAt)}</span></span>
      <span class="small">${USAGE_LABEL[c.usage]}<br>${PROBLEM_LABEL[c.problem]}${c.problemPart ? ` (${esc(c.problemPart)})` : ''}<br>${REBUY_LABEL[c.rebuy]}</span></div>
      ${c.note ? `<p class="small muted">“${esc(c.note)}”</p>` : ''}`).join('')}
      <p class="tiny mt mb0">Snapshots can't be edited. That's what makes them trustworthy.${i.counted === false ? " You own more than one of these; only the one you've had longest counts for shoppers." : ''}</p></div>`;
  }

  html += `<div class="card"><h3>Details</h3><div class="facts">
    <div class="fact"><span>Paid</span><span>${money(i.pricePaid)}${sub ? ' per year' : ''}</span></div>
    <div class="fact"><span>Bought</span><span>${fmtDate(i.purchasedAt)}</span></div>
    ${returnEnd ? `<div class="fact"><span>Return window</span><span>${returnEnd > new Date() ? `until ${fmtDate(returnEnd)}` : 'closed'}</span></div>` : ''}
    ${warrantyEnd ? `<div class="fact"><span>Warranty</span><span>${warrantyEnd > new Date() ? `until ${fmtDate(warrantyEnd)}` : `ended ${fmtDate(warrantyEnd)}`}</span></div>` : ''}
    ${i.merchant ? `<div class="fact"><span>Bought from</span><span>${esc(i.merchant)}</span></div>` : ''}
    <div class="fact"><span>Receipt</span><span>${i.receipt ? `<a href="/api/receipts/${encodeURIComponent(i.receipt)}" target="_blank" rel="noopener">View</a>` : `<label class="linkbtn">Add photo<input type="file" id="addreceipt" accept="image/*" hidden></label>`}</span></div>
  </div></div>`;

  if (i.capsule) {
    html += `<div class="card soft"><h3>Time capsule</h3>${i.capsule.sealed
      ? `<p class="muted mb0">Sealed. Opens ${fmtDate(i.capsule.opensAt)}.</p>`
      : `<p class="capsule mb0">“${esc(i.capsule.text)}”</p><p class="tiny mt mb0">What you wrote when you bought it.</p>`}</div>`;
  }
  if (i.predictionReveal) {
    html += `<div class="card soft"><h3>Your prediction</h3><p class="mb0 small">${i.predictionReveal.revealed
      ? `When you bought it you said you would ${i.prediction === 'yes' ? '' : '<b>not</b> '}still be using it after a year.`
      : 'Sealed until the 1-year mark.'}</p></div>`;
  }

  if (i.status !== 'gone') {
    html += `<details class="card" id="brokebox"><summary>Something broke or went wrong?</summary>
      <p class="small muted mt">Log it now so the date is exact. It shows up in the "what goes wrong, and when" chart for shoppers.</p>
      <div class="chips" id="parts">${i.category.parts.map((p) => `<button type="button" class="opt" aria-pressed="false" data-part="${esc(p)}">${esc(p)}</button>`).join('')}</div>
      <div class="grid2 mt">
        <label class="field"><span>How bad?</span><select id="sev"><option value="minor">Minor annoyance</option><option value="major" selected>Major problem</option><option value="dead">Stopped working</option></select></label>
        <label class="field"><span>When?</span><input type="date" id="bdate" value="${today()}" max="${today()}" min="${esc(i.purchasedAt.slice(0, 10))}"></label>
      </div>
      <button class="btn block" id="logbreak" disabled>Log it</button>
    </details>`;
  }
  if (i.breaks.length) {
    html += `<div class="card"><h3>Problems you've logged</h3>${i.breaks.map((b) => `<div class="fact"><span>${esc(b.part)}</span><span class="small">${esc(PROBLEM_LABEL[b.severity])}, month ${esc(b.month)}</span></div>`).join('')}</div>`;
  }
  html += `<button class="btn danger block mt" id="del">Remove from my stuff</button>
    <p class="tiny mt">Removing deletes this item and its answers. Shoppers will no longer see them counted.</p>`;
  $app.innerHTML = html;

  let part = null;
  document.querySelectorAll('#parts .opt').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('#parts .opt').forEach((x) => x.setAttribute('aria-pressed', 'false'));
    b.setAttribute('aria-pressed', 'true');
    part = b.dataset.part;
    document.getElementById('logbreak').disabled = false;
  }));
  document.getElementById('logbreak')?.addEventListener('click', async () => {
    try {
      await api(`/items/${i.id}/breaks`, { method: 'POST', body: { part, severity: document.getElementById('sev').value, date: document.getElementById('bdate').value } });
      toast('Logged. Sorry it happened. Check your warranty above.');
      viewItem(id);
    } catch (e) { toast(e.message); }
  });
  document.getElementById('addreceipt')?.addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { await api(`/items/${i.id}/receipt`, { method: 'POST', body: { receipt: await shrinkImage(f) } }); toast('Receipt saved. Your answers now count in full.'); viewItem(id); }
    catch (ex) { toast(ex.message); }
  });
  document.getElementById('del').addEventListener('click', async () => {
    if (!confirm(`Remove ${i.product.name} and its answers? This can't be undone.`)) return;
    await api(`/items/${i.id}`, { method: 'DELETE' });
    toast('Removed.');
    location.hash = '#/stuff';
  });
}


// Honest about when an answer reaches shoppers.
function countingNote(me, item, productName) {
  if (item && item.counted === false) return `Saved. You have more than one of these, and only the one you've had longest counts for shoppers, so each owner has one voice.`;
  if (!me.account.countsPublicly) return `Saved. It starts counting in what shoppers see on ${fmtDate(me.account.countsFrom)}. New accounts wait a few days, which makes it harder for anyone to invent owners.`;
  return `Your answer is now part of what shoppers see for ${esc(productName)}.`;
}

async function thankYou(item, cp, postId = null) {
  const me = await refreshMe();
  const fresh = me.items.find((i) => i.id === item.id);
  const card = await api(`/products/${encodeURIComponent(item.product.id)}?owner=1`);
  const h = card.stats.find((s) => s.id === cp.id);
  let html = `
    <div class="card accent">
      <h2>Thank you. That's done.</h2>
      <p class="muted mb0">${countingNote(me, fresh, item.product.name)}</p>
    </div>`;
  if (h && h.n) {
    html += `<div class="card"><h3>How other owners answered at ${esc(cp.label)}</h3>
      <div class="verdict">
        <div class="stat"><div class="num">${pct(h.stillUsing)}</div><div class="lbl">still use it</div></div>
        <div class="stat bad"><div class="num">${pct(h.broke)}</div><div class="lbl">major problem</div></div>
        <div class="stat"><div class="num">${pct(h.rebuy)}</div><div class="lbl">would rebuy</div></div>
      </div><p class="tiny mb0">${esc(h.n)} owners${h.enough ? '' : `, not enough yet to show shoppers (needs ${esc(card.minSample)})`}.</p></div>`;
  }
  if (fresh && fresh.capsule && !fresh.capsule.sealed) {
    html += `<div class="card soft"><h3>Your time capsule just opened</h3><p class="capsule mb0">“${esc(fresh.capsule.text)}”</p></div>`;
  }
  if (fresh && fresh.predictionReveal && fresh.predictionReveal.revealed && cp.id === '1y') {
    const c = fresh.checkins.find((x) => x.checkpoint === '1y');
    const using = c && (c.usage === 'daily' || c.usage === 'weekly');
    const right = (fresh.prediction === 'yes') === using;
    html += `<div class="card soft"><h3>Your prediction</h3><p class="mb0">A year ago you said you'd ${fresh.prediction === 'yes' ? '' : 'probably not '}still be using it. ${right ? 'You called it.' : "Didn't go as planned, and that's useful to know."}</p></div>`;
  }
  if (postId) html += `<div class="card" id="grow"><h3>Make it a full post</h3>
    <p class="small muted">Shoppers trust posts with detail: what happened, when, and a photo of it. Optional, and you can add to it for 7 days.</p>
    <button class="btn secondary" id="grow-open">${icon('plus')}Add a write-up, photos or a video</button></div>`;
  html += `<div class="row"><a class="btn" href="#/inbox">Back to inbox</a><a class="btn secondary" href="#/product/${encodeURIComponent(item.product.id)}">See the full card</a></div>`;
  $app.innerHTML = html;
  if (postId) document.getElementById('grow-open').addEventListener('click', () => postEditor(document.getElementById('grow'), postId));
}

// Turning a short note into a full post: a title, a write-up, up to 4 photos and one video.
// Files are read in this browser and sent as data; a video also gets a still taken from it.
const MEDIA_MAX = { image: { n: 4, mb: 6 }, video: { n: 1, mb: 25 } };
async function postEditor(box, postId) {
  let media = [];
  box.innerHTML = `<h3>Make it a full post</h3>
    <label class="field"><span>Title</span><input type="text" id="pe-title" maxlength="100" placeholder="e.g. Where my headphones cracked, and why"></label>
    <label class="field"><span>The full story</span><textarea id="pe-story" rows="7" maxlength="4000" placeholder="What happened and when? What did you try? What would you tell someone about to buy it? Leave a blank line between paragraphs."></textarea></label>
    <p class="tiny" id="pe-count">0 / 4000. No links.</p>
    <div class="row"><button class="btn" id="pe-save">Save write-up</button></div>
    <h3 class="mt">Photos and a video</h3>
    <p class="small muted">Up to 4 photos (JPEG, PNG or WebP, 6 MB each) and one video (MP4 or WebM, 25 MB). Show the problem, the part, or the thing in daily use. Avoid faces and addresses.</p>
    <div class="pe-media" id="pe-media"></div>
    <div class="row"><label class="btn secondary">${icon('camera')}Add photos<input type="file" id="pe-img" accept="image/jpeg,image/png,image/webp" multiple hidden></label>
    <label class="btn secondary">${icon('play')}Add a video<input type="file" id="pe-vid" accept="video/mp4,video/webm" hidden></label></div>
    <p class="tiny" id="pe-status" aria-live="polite"></p>
    <a class="btn ghost" href="#/note/${encodeURIComponent(postId)}">See your post</a>`;
  const $ = (id) => box.querySelector('#' + id);
  const status = (t) => { $('pe-status').textContent = t; };
  $('pe-story').addEventListener('input', () => { $('pe-count').textContent = `${$('pe-story').value.length} / 4000. No links.`; });
  $('pe-save').addEventListener('click', async () => {
    try { await api(`/checkins/${postId}/story`, { method: 'POST', body: { title: $('pe-title').value, story: $('pe-story').value } }); toast('Write-up saved'); }
    catch (e) { toast(e.message); }
  });
  const draw = () => {
    $('pe-media').innerHTML = media.map((m) => `<div class="pe-tile">${m.kind === 'video' ? `<img src="${esc(m.poster || '')}" alt=""><span class="badge">${icon('play')}</span>` : `<img src="${esc(m.url)}" alt="">`}
      <button class="linkbtn" data-rm="${esc(m.id)}">Remove</button></div>`).join('');
  };
  $('pe-media').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-rm]'); if (!b) return;
    try { await api(`/media/${b.dataset.rm}`, { method: 'DELETE' }); media = media.filter((m) => m.id !== b.dataset.rm); draw(); }
    catch (err) { toast(err.message); }
  });
  const readAsData = (file) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error("Couldn't read that file")); r.readAsDataURL(file); });
  const videoStill = (file) => new Promise((ok) => {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
    const url = URL.createObjectURL(file); v.src = url;
    const done = (x) => { URL.revokeObjectURL(url); ok(x); };
    v.onloadeddata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 2); };
    v.onseeked = () => { try { const c = document.createElement('canvas'); const k = Math.min(1, 960 / v.videoWidth); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); done({ poster: c.toDataURL('image/jpeg', 0.82), width: v.videoWidth, height: v.videoHeight }); } catch { done({}); } };
    v.onerror = () => done({});
    setTimeout(() => done({}), 8000);
  });
  const imgSize = (data) => new Promise((ok) => { const i = new Image(); i.onload = () => ok({ width: i.naturalWidth, height: i.naturalHeight }); i.onerror = () => ok({}); i.src = data; });
  const upload = async (file, kind) => {
    const lim = MEDIA_MAX[kind];
    if (media.filter((m) => m.kind === kind).length >= lim.n) { toast(kind === 'video' ? 'One video per post.' : 'Up to 4 photos per post.'); return; }
    if (file.size > lim.mb * 1024 * 1024) { toast(`That file is over ${lim.mb} MB.`); return; }
    status(`Uploading ${file.name}…`);
    try {
      const data = await readAsData(file);
      const extra = kind === 'video' ? await videoStill(file) : await imgSize(data);
      const r = await api(`/checkins/${postId}/media`, { method: 'POST', body: { kind, data, ...extra } });
      media.push({ id: r.id, kind, url: kind === 'image' ? data : null, poster: extra.poster || null });
      draw(); status('');
    } catch (e) { status(''); toast(e.message); }
  };
  $('pe-img').addEventListener('change', async (e) => { for (const f of e.target.files) await upload(f, 'image'); e.target.value = ''; });
  $('pe-vid').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) await upload(f, 'video'); e.target.value = ''; });
}
