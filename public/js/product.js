'use strict';
// Verity front end: search and the product page.
// The page loads public/js/*.js in order as plain scripts (see index.html); they share one global scope.

// ---------- Before you buy: quick search ----------
async function viewShop() {
  const q = store.get('shopQuery', '');
  const cat = store.get('shopCat', '');
  const cats = S.meta.categories.filter((c) => c.id !== 'other');
  $app.innerHTML = `
    ${demoBanner()}
    <h1 class="mt">Before you buy</h1>
    <label class="search-pill">${icon('search')}<span class="sr-only">Search</span><input type="search" id="q" placeholder="What are you about to buy?" value="${esc(q)}" autocomplete="off"></label>
    <div class="tiles" role="group" aria-label="Categories">
      ${cats.map((c) => `<button class="tile" data-cat="${esc(c.id)}" aria-pressed="${cat === c.id}"><div class="box t-${esc(c.id)}">${catIcon(c.id)}</div>${esc(c.label.split(/ & |,/)[0])}</button>`).join('')}
    </div>
    <div id="results"></div>`;
  const load = async () => {
    const qv = document.getElementById('q').value.trim();
    const cv = store.get('shopCat', '');
    store.set('shopQuery', qv);
    const list = await api(`/products?q=${encodeURIComponent(qv)}&category=${encodeURIComponent(cv)}`);
    const out = document.getElementById('results');
    if (!list.length) {
      out.innerHTML = `<div class="empty"><p>Nothing found. If you own it, <a href="#/add">add it</a> and you'll be its first long-term reviewer.</p></div>`;
      return;
    }
    let html = '';
    const proven = list.filter((x) => x.headline).sort((a, b) => b.headline.rebuy - a.headline.rebuy);
    if (!qv && !cv && proven.length) {
      html += `<div class="sec"><h2>Holding up best</h2><span class="tiny">by owners who'd buy again</span></div>
        <div class="hscroll">${proven.slice(0, 6).map(productCard).join('')}</div>`;
    }
    html += `<div class="sec"><h2>${qv || cv ? `${list.length} result${list.length === 1 ? '' : 's'}` : 'Everything tracked'}</h2>${cv ? '<button class="linkbtn" id="clear-cat">Clear category</button>' : ''}</div>`;
    html += list.map(productRow).join('');
    out.innerHTML = html;
    document.getElementById('clear-cat')?.addEventListener('click', () => pickCat(''));
  };
  const pickCat = (id) => {
    store.set('shopCat', id);
    $app.querySelectorAll('.tile').forEach((t) => t.setAttribute('aria-pressed', String(t.dataset.cat === id)));
    load();
  };
  let t;
  document.getElementById('q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 200); });
  $app.querySelectorAll('.tile').forEach((b) => b.addEventListener('click', () => pickCat(store.get('shopCat', '') === b.dataset.cat ? '' : b.dataset.cat)));
  await load();
}

function productCard({ product, owners, headline }) {
  return `<a class="pcard" href="#/product/${encodeURIComponent(product.id)}">
    <div class="hero t-${esc(product.category)}">${catIcon(product.category)}<span class="chip">${pct(headline.rebuy)} would buy again${sim(product)}</span></div>
    <div class="bd"><b>${esc(product.name)}</b><span class="tiny">${sim(product)} ${pct(headline.stillUsing)} still use it · ${oneIn(headline.broke)} had a major problem · ${esc(owners)} owners at ${esc(headline.label)}</span></div>
  </a>`;
}

function productRow({ product, owners, headline, category: catLabel }) {
  return `<a class="prow" href="#/product/${encodeURIComponent(product.id)}">
    <div class="thumb t-${esc(product.category)}">${catIcon(product.category)}</div>
    <div class="bd"><b>${esc(product.name)}</b><span class="tiny">${esc(catLabel)} · ${esc(owners)} owner${owners === 1 ? '' : 's'}</span>
      ${headline
        ? `<div class="nums">${sim(product)}<span><strong>${pct(headline.stillUsing)}</strong> still use it</span><span><strong>${oneIn(headline.broke)}</strong> major problem</span><span>at ${esc(headline.label)}</span></div>`
        : `<div class="nums"><span class="chip warn">Too new to trust</span></div>`}
    </div>
    ${headline ? `<div class="score"><strong>${pct(headline.rebuy)}</strong><span>would buy again</span>${sim(product)}</div>` : ''}
  </a>`;
}

// ---------- The product page ----------
async function viewProduct(id) {
  const [card, talk] = await Promise.all([api(`/products/${encodeURIComponent(id)}`), api(`/talk/${encodeURIComponent(id)}`)]);
  const { product, headline } = card;
  const enoughStats = card.stats.filter((s) => s.enough);
  let selected = headline ? headline.id : null;

  const render = () => {
    const s = card.stats.find((x) => x.id === selected);
    let html = `
      <a href="#/shop" class="back">${icon('back')}Before you buy</a>
      <div class="pgrid"><div class="pmain">
      <section class="phero t-${esc(product.category)}">
        ${catIcon(product.category, 'big')}
        <h1>${esc(product.name)}</h1>
        <div class="sub">${esc(card.category.label)} · ${esc(card.owners)} owner${card.owners === 1 ? '' : 's'} tracked</div>
        ${product.demo ? `<p class="sim-note">${SIM} These owners and every number on this page are made up for the demo${card.info && card.info.real ? ', for a real product' : ''}. They are not real data.</p>` : ''}
      </section>`;
    if (card.info && card.info.real) {
      html += `
        <details class="card basis" open>
          <summary><span class="chip warn">${icon('info')}Simulated numbers</span> <b>What this demo is based on</b></summary>
          <p class="small"><b>The product is real; its owners and their numbers are not. They are simulated for this demo, so don't use them to decide on a purchase. The problems owners run into follow public reports:</b></p>
          <p class="small">${esc(card.info.basedOn)}</p>
          <ul class="sources">${card.info.sources.map((x) => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.title)}</a></li>`).join('')}</ul>
        </details>`;
    }

    if (!headline) {
      html += `
        <div class="card warn">
          <h2>Too new to trust</h2>
          <p class="mb0">Not enough people have owned this long enough for honest numbers. ${card.firstYearAt ? `The first 1-year answers should be in by <b>${fmtMonth(card.firstYearAt)}</b>.` : 'As more owners reach a year, numbers will appear here.'}</p>
          <p class="small mt mb0">Until then, the safest guide is how the brand's earlier products held up (below).</p>
        </div>`;
    } else {
      html += `
        <div class="card">
          <div class="cp-tabs" role="group" aria-label="Checkpoint">
            ${card.stats.map((x) => `<button data-cp="${esc(x.id)}" aria-pressed="${x.id === selected}" ${x.enough ? '' : 'disabled'} title="${x.enough ? '' : `Only ${esc(x.n)} answers so far`}">${esc(x.label)}</button>`).join('')}
          </div>
          <div class="verdict">
            <div class="stat good">${sim(product)}<div class="num">${pct(s.stillUsing)}</div><div class="lbl">still use it</div><div class="moe" title="95% range">${range(s.stillUsingRange)}</div></div>
            <div class="stat bad">${sim(product)}<div class="num">${oneIn(s.broke)}</div><div class="lbl">had a major problem</div><div class="moe" title="95% range">${pct(s.broke)} · ${range(s.brokeRange)}</div></div>
            <div class="stat">${sim(product)}<div class="num">${pct(s.rebuy)}</div><div class="lbl">would buy it again</div><div class="moe" title="95% range">${range(s.rebuyRange)}</div></div>
          </div>
          <div class="facts">
            ${s.rebuyCheaper ? `<div class="fact"><span>Would only rebuy if it were cheaper</span><span>${pct(s.rebuyCheaper)}</span></div>` : ''}
            ${s.valueRatio != null ? `<div class="fact"><span>What owners say it's worth today, vs what they paid</span><span>${pct(s.valueRatio)}</span></div>` : ''}
            ${costPerUseFact(s)}
            ${s.silentShare != null ? `<div class="fact"><span>Owners who stopped answering by ${esc(s.label)} (not counted above)</span><span>${pct(s.silentShare)}</span></div>` : ''}
            ${s.ifSilentWorst && s.ifSilentWorst.stillUsing != null ? `<div class="fact"><span>Still use it, if every owner who went quiet had stopped</span><span>${pct(s.ifSilentWorst.stillUsing)}</span></div>` : ''}
            ${s.ifSilentWorst && s.ifSilentWorst.rebuy != null ? `<div class="fact"><span>Would buy it again, if none of them would</span><span>${pct(s.ifSilentWorst.rebuy)}</span></div>` : ''}
          </div>
          <p class="tiny mt mb0">Based on ${esc(s.n)} owners at ${esc(s.label)}, ${esc(s.verified)} with a verified purchase (a receipt photo; answers without one count half as much). Each range is where the real figure most likely sits (95% confidence).</p>
        </div>`;
      if (card.regret) {
        const drop = card.regret.from - card.regret.to;
        html += `<div class="card soft"><h3>Early vs late</h3><p class="mb0">At ${esc(card.regret.fromLabel)}, <b>${pct(card.regret.from)}</b> would buy it again. At ${esc(card.regret.toLabel)}, <b>${pct(card.regret.to)}</b>. ${drop > 0.15 ? 'A big drop: it looks better out of the box than it lives.' : drop > 0.05 ? 'Some of the shine wears off.' : 'It holds up about as well as it first seemed.'}</p></div>`;
      }
      if (enoughStats.length >= 2) html += curveChart(enoughStats);
      if (card.baseline) html += `<p class="small muted">Owners rate it higher than <b>${pct(card.baseline.betterThan)}</b> of the other ${esc(card.baseline.peers)} ${esc(card.category.label.toLowerCase())} tracked here, at ${esc(card.baseline.checkpoint)}.</p>`;
    }

    if (card.lineage || card.brand) {
      html += `<div class="card"><h3>Track record</h3>`;
      if (card.lineage) {
        const h = card.lineage.headline;
        html += `<p class="small">Previous model, <a href="#/product/${encodeURIComponent(card.lineage.product.id)}">${esc(card.lineage.product.name)}</a>: ${h ? `${sim(card.lineage.product)} <b>${pct(h.rebuy)}</b> would rebuy at ${esc(h.label)}, ${pct(h.broke)} had a major problem.` : 'not enough data either.'}</p>`;
      }
      if (card.brand) html += `<p class="small mb0">Across ${esc(card.brand.products)} other ${esc(card.brand.name)} product${card.brand.products > 1 ? 's' : ''}: ${sim(product)} <b>${pct(card.brand.rebuy)}</b> of long-term owners would rebuy.</p>`;
      html += `</div>`;
    }
    if (card.failures.parts.length) {
      html += `<div class="card"><h3>What goes wrong, and when</h3>
        ${card.failures.parts.map((f) => `
          <div class="bar"><div class="bar-head"><span>${esc(f.part)}</span><span><b>${pct(f.share)}</b> of owners · usually around month ${esc(f.medianMonth)}</span></div>
          <div class="track"><div class="fill" style="width:${Math.max(2, Math.round(f.share * 100))}%"></div></div></div>`).join('')}
        <p class="tiny mb0">Out of ${esc(card.failures.owners)} owners who've answered at least once.</p></div>`;
    }
    if (s && s.categoryBreakdown && s.categoryQuestion) {
      html += `<div class="card"><h3>${esc(s.categoryQuestion)}</h3>
        ${s.categoryBreakdown.map((b) => `
          <div class="bar neutral"><div class="bar-head"><span>${esc(b.option)}</span><span>${pct(b.share)}</span></div>
          <div class="track"><div class="fill" style="width:${Math.round((b.share || 0) * 100)}%"></div></div></div>`).join('')}
        <p class="tiny mb0">Answers at ${esc(s.label)}.</p></div>`;
    }
    if (card.switching.total >= 5) {
      html += `<div class="card"><h3>When owners gave up, they moved to…</h3>
        ${card.switching.top.map((x) => `<div class="fact"><span>${esc(x.name)}</span><span>${pct(x.share)}</span></div>`).join('')}
        <p class="tiny mt mb0">From ${esc(card.switching.total)} owners who stopped using it.</p></div>`;
    }

    html += `<details class="card soft mt"><summary>How these numbers work</summary>
        <p class="small">Owners are asked at 3 months, 1 year and 2 years. Answers can't be edited later: each is a snapshot of that moment. Checkpoints with fewer than ${esc(card.minSample)} answers aren't shown. Brands can't post, pay or change rankings. People who stopped answering are shown, not hidden, so you can judge whether only the happy owners are left.</p>
      </details></div><div class="pside">`;

    // Owners talking: their notes (most helpful first), then questions to owners.
    html += `<div class="sec"><h2>Owners' notes</h2><span class="tiny">most helpful first</span></div>`;
    html += talk.notes.length
      ? talk.notes.map((p) => postHTML(p, { showProduct: false })).join('')
      : `<p class="small muted">No notes yet. Owners can add one sentence at each check-in.</p>`;

    html += `<div class="sec" id="ask"><h2>Ask an owner</h2><span class="tiny">answered by people who've had it 3+ months</span></div>`;
    html += talk.questions.map(questionHTML).join('') || `<p class="small muted">No questions yet. Ask the first one.</p>`;
    html += `<form class="composer" id="ask-form"><textarea id="ask-text" rows="1" maxlength="300" placeholder="Ask owners something launch reviews can't tell you"></textarea><button class="send" aria-label="Send question">${icon('send')}</button></form>
      <p class="tiny">No names are shown. No links. Only owners of 3+ months can answer.</p>`;

    html += `
      <div class="sticky-cta">
        <div class="price"><b>${headline ? `${pct(headline.rebuy)} would buy again${sim(product)}` : 'Too new to trust'}</b><span class="tiny">${headline ? `${esc(headline.n)} owners at ${esc(headline.label)}` : `${esc(card.owners)} owners so far`}</span></div>
        <a class="btn sm secondary" href="#ask" id="go-ask">${icon('question')}Ask</a>
        <a class="btn sm" href="#/add">I own this</a>
      </div></div></div>`;
    $app.innerHTML = html;
    $app.querySelectorAll('[data-cp]').forEach((b) => b.addEventListener('click', () => { selected = b.dataset.cp; render(); }));
    document.getElementById('go-ask').addEventListener('click', (e) => { e.preventDefault(); document.getElementById('ask').scrollIntoView({ behavior: 'smooth' }); setTimeout(() => document.getElementById('ask-text').focus(), 300); });
    bindTalk();
  };

  function questionHTML(q) {
    const canAnswer = talk.you.canAnswer && !q.yours && !q.answers.some((a) => a.yours);
    return `<div class="qa" data-q="${esc(q.id)}">
      <div class="q">${icon('question')}<span>${esc(q.text)}</span></div>
      <div class="tiny" style="margin:-2px 0 6px 28px">Asked ${ago(q.createdAt)}${q.yours ? ' · by you' : ''} · ${q.answers.length || 'no'} answer${q.answers.length === 1 ? '' : 's'}</div>
      ${q.answers.map((a) => `<div class="a"><div class="body"><span class="who">${esc(a.who)}${a.yours ? ' · you' : ''}</span><p>${esc(a.text)}</p></div>${voteBtn('answer', a)}</div>`).join('')}
      ${canAnswer ? `<button class="btn sm secondary mt" data-answer="${esc(q.id)}">${icon('msg')}Answer as an owner</button>` : ''}
      ${q.yours ? `<button class="linkbtn tiny mt" data-del-q="${esc(q.id)}">Delete my question</button>` : ''}
    </div>`;
  }

  function bindTalk() {
    document.getElementById('ask-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!S.user) { toast('Sign in to ask. Owners answer without seeing who you are.'); viewSignin(location.hash); return; }
      const text = document.getElementById('ask-text').value;
      try {
        await api(`/talk/${encodeURIComponent(id)}/questions`, { method: 'POST', body: { text } });
        Object.assign(talk, await api(`/talk/${encodeURIComponent(id)}`));
        toast("Sent. Owners who've had it a while will see it in their inbox.");
        render();
        document.getElementById('ask').scrollIntoView();
      } catch (err) { toast(err.message); }
    });
    $app.querySelectorAll('[data-answer]').forEach((b) => b.addEventListener('click', () => {
      const box = document.createElement('form');
      box.className = 'composer';
      box.innerHTML = `<textarea rows="2" maxlength="600" placeholder="What happened with yours?"></textarea><button class="send" aria-label="Send answer">${icon('send')}</button>`;
      b.replaceWith(box);
      box.querySelector('textarea').focus();
      box.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await api(`/questions/${b.dataset.answer}/answers`, { method: 'POST', body: { text: box.querySelector('textarea').value } });
          Object.assign(talk, await api(`/talk/${encodeURIComponent(id)}`));
          toast('Answer posted. Thank you.');
          render();
          document.getElementById('ask').scrollIntoView();
        } catch (err) { toast(err.message); }
      });
    }));
    $app.querySelectorAll('[data-del-q]').forEach((b) => b.addEventListener('click', async () => {
      try { await api(`/questions/${b.dataset.delQ}`, { method: 'DELETE' }); Object.assign(talk, await api(`/talk/${encodeURIComponent(id)}`)); render(); }
      catch (err) { toast(err.message); }
    }));
  }
  render();
}

function curveChart(stats) {
  const W = 320, H = 140, padL = 34, padR = 12, padT = 12, padB = 26;
  const x = (i) => padL + (i * (W - padL - padR)) / (stats.length - 1);
  const y = (v) => padT + (1 - v) * (H - padT - padB);
  const line = (key) => stats.map((s, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(s[key]).toFixed(1)}`).join(' ');
  const dots = (key, color) => stats.map((s, i) => `<circle cx="${x(i)}" cy="${y(s[key])}" r="3.5" fill="${esc(color)}"><title>${esc(s.label)}: ${pct(s[key])}</title></circle>`).join('');
  const grid = [0, 0.5, 1].map((v) => `<line x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${padL - 6}" y="${y(v) + 4}" text-anchor="end" font-size="10" fill="var(--ink-3)">${v * 100}%</text>`).join('');
  const labels = stats.map((s, i) => `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" font-size="10" fill="var(--ink-3)">${esc(s.label)}</text>`).join('');
  return `<div class="card chart"><h3>How it changes with time</h3>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Share still using it and share who would rebuy, by checkpoint">
      ${grid}${labels}
      <path d="${line('stillUsing')}" fill="none" stroke="var(--mint)" stroke-width="2.5"/>
      <path d="${line('rebuy')}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-dasharray="5 4"/>
      ${dots('stillUsing', 'var(--mint)')}${dots('rebuy', 'var(--accent)')}
    </svg>
    <div class="legend"><span><i style="background:var(--mint)"></i>Still use it</span><span><i style="background:var(--accent)"></i>Would rebuy</span></div>
  </div>`;
}
