'use strict';
// Verity front end: your profile, the check-in chat, Inbox, one note with replies, answering a question.
// The page loads public/js/*.js in order as plain scripts (see index.html); they share one global scope.

// ---------- You: your profile and your stuff ----------
async function viewStuff() {
  const me = await refreshMe();
  const email = (S.user && S.user.email) || '';
  const live = me.items.filter((i) => i.status !== 'gone');
  let html = `
    <div class="profile">
      <div class="big-av" aria-hidden="true">${esc((email[0] || '?').toUpperCase())}</div>
      <div class="stats">
        <div><b>${me.items.length}</b><span>things</span></div>
        <div><b>${esc(me.impact.answers)}</b><span>answers</span></div>
        <div><b>${num(me.impact.readers)}</b><span>shoppers helped</span></div>
      </div>
    </div>
    <p class="small muted" style="margin-top:-4px">${esc(email)}${me.account && !me.account.countsPublicly ? ` · your answers start counting ${fmtDate(me.account.countsFrom)}` : ''}</p>
    <div class="row"><a class="btn sm" href="#/add" data-action="add-sheet">${icon('plus')}Add</a><a class="btn sm secondary" href="#/import">${icon('mail')}Import from email</a><a class="btn sm secondary" href="#/settings">${icon('settings')}Settings</a></div>`;
  if (me.predictions) {
    html += `<div class="card mint mt"><b>Your predictions:</b> <span class="small">right about ${esc(me.predictions.right)} of ${esc(me.predictions.total)} things you said you would (or wouldn't) still use after a year.</span></div>`;
  }
  html += `<div class="sec"><h2>Your stuff</h2><span class="tiny">receipts, warranties, check-ins</span></div>`;
  if (!me.items.length) {
    html += `<div class="empty"><p>Nothing here yet.</p><div class="row" style="justify-content:center"><a class="btn" href="#/import">Find past purchases in my email</a><a class="btn secondary" href="#/add?backlog">Add one by hand</a></div></div>`;
  } else {
    html += `<div class="grid3t">${me.items.map((i) => `
      <a class="gtile t-${esc(i.category.id)}" href="#/item/${encodeURIComponent(i.id)}" title="${esc(i.product.name)}">
        ${i.state.due ? '<span class="flag" aria-label="Check-in waiting"></span>' : ''}
        ${catIcon(i.category.id, 'big')}
        <div><b>${esc(i.product.name)}</b><small>${i.status === 'gone' ? 'no longer owned' : ownedFor(i.state.age)}${i.breaks.length ? ` · ${i.breaks.length} problem${i.breaks.length > 1 ? 's' : ''}` : ''}</small></div>
      </a>`).join('')}</div>
      <p class="tiny mt">${live.length} you still own. Something broke? Open it and tap “Something broke”. It records the date, which is what shoppers need.</p>`;
  }
  html += `<div class="sec"><h2>Account</h2></div>
    <div class="menu">
      <a href="#/settings">${icon('settings')}Settings and notifications${icon('chev', 'chev')}</a>
      <a href="#/privacy">${icon('shield')}Privacy: what's stored and who sees it${icon('chev', 'chev')}</a>
      <a href="#/inbox">${icon('chat')}Inbox: questions and replies${icon('chev', 'chev')}</a>
    </div>`;
  $app.innerHTML = html;
}

// ---------- The check-in, as a chat ----------
async function viewCheckin(id) {
  const me = await refreshMe();
  const item = me.items.find((x) => x.id === id);
  if (!item || !item.state.due) {
    $app.innerHTML = `<div class="empty"><p>No check-in is open for this right now.</p><a class="btn secondary" href="#/inbox">Back to inbox</a></div>`;
    return;
  }
  const cat = item.category;
  const cp = item.state.due;
  const a = { checkpoint: cp.id, valueToday: Math.round(item.pricePaid * 0.7 / 100) * 100 };
  const said = {}; // what each answer looked like as a chat bubble

  const steps = [
    { id: 'usage', q: `It's been ${cp.label} with your ${shortName(item.product.name)}. Do you still use it?`,
      opts: [['daily', 'Most days'], ['weekly', 'Every week or so'], ['rarely', 'Rarely'], ['stopped', 'I stopped using it'], ['gone', "Don't have it any more"]] },
    { id: 'goneReason', q: 'What happened to it?', when: () => a.usage === 'gone', opts: [['sold', 'Sold it'], ['gave away', 'Gave it away'], ['broke', 'It broke'], ['returned', 'Returned it'], ['other', 'Something else']] },
    { id: 'problem', q: 'Has anything gone wrong?', opts: [['none', 'Nothing'], ['minor', 'Minor annoyance'], ['major', 'A major problem'], ['dead', 'It stopped working']] },
    { id: 'problemPart', q: 'Oh no. What went wrong, and roughly when?', when: () => a.problem && a.problem !== 'none', chips: cat.parts },
    { id: 'rebuy', q: `Would you buy it again at ${money(item.pricePaid)}?`, opts: [['yes', 'Yes'], ['cheaper', 'Only if cheaper'], ['no', 'No']] },
    { id: 'valueToday', q: 'Knowing what you know now, what would you pay for it today?', range: true },
    { id: 'categoryAnswer', q: cat.question && cat.question.text, when: () => !!cat.question, category: true },
    { id: 'replacedBy', q: 'What replaced it?', when: () => a.usage === 'stopped' || a.usage === 'gone', text: 'A different brand, home workouts, nothing…', optional: true },
    { id: 'note', q: 'Last one, optional: one sentence for someone about to buy it?', textarea: true, optional: true },
  ];
  let step = 0;
  const active = () => steps.filter((s) => !s.when || s.when());
  const nowTime = () => esc(new Date().toLocaleTimeString(LOC(), { hour: 'numeric', minute: '2-digit' }));

  $app.innerHTML = `
    <div class="chat-wrap">
      <div class="chat-head">
        <a href="#/inbox" class="icon-btn" aria-label="Later, back to inbox">${icon('back')}</a>
        <span class="av t-${esc(cat.id)}">${catIcon(cat.id)}</span>
        <div class="t"><b>Your ${esc(item.product.name)}</b><span>${esc(cp.label)} check-in · about 20 seconds</span></div>
      </div>
      <div class="chat-log" id="log" aria-live="polite"></div>
      <div class="quick" id="quick"></div>
    </div>`;
  const log = document.getElementById('log');
  const quick = document.getElementById('quick');

  const renderLog = (typing) => {
    const list = active();
    let html = `<span class="day-pill">Owned for ${ownedFor(item.state.age)}</span>`;
    for (let k = 0; k < step; k++) {
      const s = list[k];
      html += `<div class="bubble in">${esc(s.q)}</div><div class="bubble out">${esc(said[s.id] ?? '')}<span class="time">${nowTime()}</span></div>`;
    }
    html += typing ? '<div class="bubble in typing" aria-label="typing"><i></i><i></i><i></i></div>' : `<div class="bubble in">${esc(list[step].q)}</div>`;
    log.innerHTML = html;
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
  };

  const renderQuick = () => {
    const s = active()[step];
    let h = '';
    if (s.opts) {
      h = s.opts.map(([v, l]) => `<button type="button" data-v="${esc(v)}">${esc(l)}</button>`).join('');
    } else if (s.chips) {
      const maxMonth = Math.max(1, Math.round(item.state.age / 30.44));
      h = `<div class="full"><label for="pm">Roughly which month of owning it? (1–${esc(maxMonth)})</label><input type="number" id="pm" min="1" max="${esc(maxMonth)}" value="${esc(a.problemMonth || maxMonth)}" inputmode="numeric" style="width:90px"><span class="tiny">Then tap what went wrong</span></div>`
        + s.chips.map((p) => `<button type="button" data-chip="${esc(p)}">${esc(p)}</button>`).join('');
    } else if (s.range) {
      const step = niceStep((item.pricePaid * 1.5) / 150);
      const max = Math.max(step * 10, Math.ceil((item.pricePaid * 1.5) / step) * step);
      h = `<div class="full"><div class="range-out" id="rv">${money(a.valueToday)}</div>
        <input type="range" id="range" min="0" max="${max}" step="${step}" value="${esc(a.valueToday)}" aria-label="Value today">
        <button class="btn sm" id="send">Send</button>
        <div class="row spread tiny" style="width:100%"><span>${money(0)}</span><span>You paid ${money(item.pricePaid)}</span><span>${money(max)}</span></div></div>`;
    } else if (s.category) {
      const q = cat.question;
      h = q.type === 'choice'
        ? q.options.map((o) => `<button type="button" data-v="${esc(o)}">${esc(o)}</button>`).join('')
        : `<form class="composer" id="cform"><input type="number" id="num" min="0" max="31" inputmode="numeric" placeholder="Number of ${esc(q.unit || 'times')}s" style="border:0;min-height:40px;background:transparent"><button class="send" aria-label="Send">${icon('send')}</button></form>`;
    } else if (s.text || s.textarea) {
      h = `<form class="composer" id="cform"><textarea id="txt" rows="1" maxlength="${s.textarea ? 280 : 80}" placeholder="${esc(s.text || 'Shown to shoppers without your name')}"></textarea><button class="send" aria-label="Send">${icon('send')}</button></form>
        ${s.optional ? '<button type="button" data-skip>Skip</button>' : ''}`;
    }
    if (step > 0) h += `<button type="button" data-undo>${icon('undo')} Undo</button>`;
    quick.innerHTML = h;

    quick.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => {
      a[s.id] = b.dataset.v;
      if (s.id === 'problem' && b.dataset.v === 'none') { a.problemPart = null; a.problemMonth = null; }
      said[s.id] = b.textContent;
      advance();
    }));
    quick.querySelectorAll('[data-chip]').forEach((b) => b.addEventListener('click', () => {
      a.problemPart = b.dataset.chip;
      a.problemMonth = Number(document.getElementById('pm').value) || null;
      said[s.id] = `${b.dataset.chip}${a.problemMonth ? `, around month ${a.problemMonth}` : ''}`;
      advance();
    }));
    const range = document.getElementById('range');
    if (range) {
      range.addEventListener('input', () => { a.valueToday = Number(range.value); document.getElementById('rv').textContent = money(a.valueToday); });
      document.getElementById('send').addEventListener('click', () => { said[s.id] = money(a.valueToday); advance(); });
    }
    document.getElementById('cform')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (s.category) {
        const v = document.getElementById('num').value;
        if (v === '') { toast('Type a number, 0 is fine'); return; }
        a.categoryAnswer = v; said[s.id] = v;
      } else {
        const v = document.getElementById('txt').value.trim();
        if (!v && !s.optional) return;
        if (s.text) a.replacedBy = v; else a.note = v;
        said[s.id] = v || 'Skip';
      }
      advance();
    });
    quick.querySelector('[data-skip]')?.addEventListener('click', () => { if (s.text) a.replacedBy = ''; else a.note = ''; said[s.id] = 'Skip'; advance(); });
    quick.querySelector('[data-undo]')?.addEventListener('click', () => { step--; show(false); });
    quick.querySelector('textarea, input[type=number]:not(#pm)')?.focus({ preventScroll: true });
  };

  const show = (withTyping = true) => {
    if (!withTyping) { renderLog(false); renderQuick(); return; }
    quick.innerHTML = '';
    renderLog(true);
    setTimeout(() => { renderLog(false); renderQuick(); }, 420);
  };

  const advance = async () => {
    if (step < active().length - 1) { step++; show(); return; }
    quick.innerHTML = '';
    renderLog(false);
    log.insertAdjacentHTML('beforeend', `<div class="bubble out">${esc(said.note ?? '')}<span class="time">${nowTime()}</span></div>`);
    try {
      const made = await api(`/items/${item.id}/checkins`, { method: 'POST', body: a });
      await thankYou(item, cp, a.note ? made.id : null);
    } catch (e) { toast(e.message); step = active().length - 1; show(false); }
  };
  show();
}

// ---------- Inbox ----------
async function viewInbox() {
  const [me, box] = await Promise.all([refreshMe(), api('/inbox')]);
  const due = me.items.filter((i) => i.state.due && i.status !== 'gone');
  const answered = box.myQuestions.filter((q) => q.answers.length);
  let html = `<h1 class="mt">Inbox</h1><p class="small muted">Check-ins, questions you can answer, and replies. Nothing here expires, so answer whenever suits you.</p>`;

  html += `<div class="sec"><h2>Check-ins</h2><span class="tiny">${me.week.done ? "this week's is done" : `${esc(me.week.cap)} a week, your setting`}</span></div>`;
  html += due.length
    ? `<div class="chats">${due.map((i) => `<a class="chatrow" href="#/checkin/${encodeURIComponent(i.id)}">
        <span class="av t-${esc(i.category.id)}">${catIcon(i.category.id)}</span>
        <div class="bd"><div class="top"><b>Your ${esc(i.product.name)}</b><time>${esc(i.state.due.label)}</time></div>
        <div class="prev">${esc(i.state.due.label)} on: do you still use it?</div></div>
        <span class="count ${me.week.done ? 'quiet' : ''}">1</span></a>`).join('')}</div>`
    : `<p class="small muted">Nothing to answer right now.</p>`;

  html += `<div class="sec"><h2>Questions you can answer</h2><span class="tiny">things you've owned 3+ months</span></div>`;
  html += box.toAnswer.length
    ? `<div class="chats">${box.toAnswer.map((q) => `<a class="chatrow" href="#/answer/${encodeURIComponent(q.product.id)}/${esc(q.id)}">
        <span class="av t-electronics">${icon('question')}</span>
        <div class="bd"><div class="top"><b>${esc(q.product.name)}</b><time>${ago(q.createdAt).replace(/ ago$|^on /g, "")}</time></div>
        <div class="prev">${esc(q.text)}</div></div>
        <span class="count quiet">${esc(q.answers)}</span></a>`).join('')}</div>`
    : `<p class="small muted">${me.items.length ? 'No open questions about your things. When shoppers ask about something you own, it shows up here.' : 'Add things you own, and questions from shoppers about them will show up here.'}</p>`;

  if (box.myQuestions.length) {
    html += `<div class="sec"><h2>Your questions</h2><span class="tiny">${answered.length} answered</span></div>
      <div class="chats">${box.myQuestions.map((q) => `<a class="chatrow" href="#/product/${encodeURIComponent(q.product.id)}">
        <span class="av t-course">${icon('chat')}</span>
        <div class="bd"><div class="top"><b>${esc(q.text)}</b><time>${ago(q.createdAt).replace(/ ago$|^on /g, "")}</time></div>
        <div class="prev">${q.answers.length ? `${esc(q.answers[q.answers.length - 1].who)}: ${esc(q.answers[q.answers.length - 1].text)}` : `${esc(q.product.name)} · waiting for owners`}</div></div>
        ${q.answers.length ? `<span class="count">${q.answers.length}</span>` : ''}</a>`).join('')}</div>`;
  }
  if (box.replies.length) {
    html += `<div class="sec"><h2>Replies to your notes</h2></div>
      <div class="chats">${box.replies.map((r) => `<a class="chatrow" href="#/note/${encodeURIComponent(r.noteId)}">
        <span class="av t-mattress">${icon('msg')}</span>
        <div class="bd"><div class="top"><b>${esc(r.product)}</b><time>${ago(r.createdAt).replace(/ ago$|^on /g, "")}</time></div>
        <div class="prev">${esc(r.text)}</div></div></a>`).join('')}</div>`;
  }
  $app.innerHTML = html;
}

// ---------- One owner note, with replies ----------
async function viewNote(id) {
  const { post, comments, total, debate } = await api(`/notes/${encodeURIComponent(id)}`);
  let sort = store.get('commentSort', 'top');
  let replyTo = null; // { id, name }
  let stance = null;
  const sides = debate.agree + debate.disagree;
  const agreePct = sides ? Math.round((debate.agree / sides) * 100) : 0;
  const sorted = () => (sort === 'new' ? [...comments].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)) : comments);
  $app.innerHTML = `
    <a href="#/" class="back">${icon('back')}Home</a>
    <div class="note-grid"><div>
    ${postHTML(post, { full: true })}
    ${sides ? `
      <div class="card debate">
        <div class="debate-head"><b>The debate</b><span class="tiny">${esc(sides)} ${sides === 1 ? 'person took' : 'people took'} a side</span></div>
        <div class="debate-bar" role="img" aria-label="${esc(debate.agree)} agree, ${esc(debate.disagree)} disagree">
          <span class="yes" style="width:${agreePct}%"></span><span class="no" style="width:${100 - agreePct}%"></span></div>
        <div class="debate-legend"><span><i class="dot yes"></i>${esc(debate.agree)} agree with this owner</span><span><i class="dot no"></i>${esc(debate.disagree)} disagree</span></div>
      </div>` : ''}
    </div><div>
    <div class="sec"><h2>Comments</h2><span class="tiny">${esc(total)}</span>
      <div class="seg" role="group" aria-label="Sort comments"><button data-csort="top" aria-pressed="${sort === 'top'}">Top</button><button data-csort="new" aria-pressed="${sort === 'new'}">Newest</button></div></div>
    <div class="card thread" id="comments"></div>
    <form class="comment-box" id="reply-form">
      <div class="replying" id="replying" hidden><span></span><button type="button" class="linkbtn" id="cancel-reply" aria-label="Cancel reply">×</button></div>
      <div class="seg stance-pick" id="stance" role="group" aria-label="Your side">
        <button type="button" data-st="agree" aria-pressed="false">Agree</button><button type="button" data-st="disagree" aria-pressed="false">Disagree</button><button type="button" data-st="" aria-pressed="true">Just commenting</button>
      </div>
      <div class="composer"><textarea id="reply-text" rows="1" maxlength="500" placeholder="${S.user ? 'Add a comment…' : 'Sign in to comment'}"></textarea><button class="send" aria-label="Post comment">${icon('send')}</button></div>
    </form>
    <p class="tiny">You appear as your public profile if you have one, otherwise as “Owner, 1 year” or “Shopper”. No links.</p>
    </div></div>`;
  const list = document.getElementById('comments');
  const draw = () => {
    list.innerHTML = comments.length ? sorted().map((c) => commentHTML(c) + (c.replies.length ? `<div class="children">${c.replies.map((r) => commentHTML({ ...r, parentId: c.id }, true)).join('')}</div>` : '')).join('')
      : '<p class="small muted mb0">No comments yet. Do you agree with this owner?</p>';
  };
  draw();
  const setReply = (r) => {
    replyTo = r;
    const box = document.getElementById('replying');
    box.hidden = !r;
    if (r) box.querySelector('span').textContent = `Replying to ${r.name}`;
    document.getElementById('stance').hidden = !!r;
    if (r) document.getElementById('reply-text').focus();
  };
  $app.querySelectorAll('[data-csort]').forEach((b) => b.addEventListener('click', () => {
    sort = b.dataset.csort; store.set('commentSort', sort);
    $app.querySelectorAll('[data-csort]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    draw();
  }));
  $app.querySelectorAll('[data-st]').forEach((b) => b.addEventListener('click', () => {
    stance = b.dataset.st || null;
    $app.querySelectorAll('[data-st]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  }));
  list.addEventListener('click', async (e) => {
    const r = e.target.closest('[data-replyto]');
    if (r) { if (!S.user) { viewSignin(location.hash); return; } setReply({ id: r.dataset.replyto, name: r.dataset.name }); return; }
    const d = e.target.closest('[data-del-reply]');
    if (d) { try { await api(`/replies/${d.dataset.delReply}`, { method: 'DELETE' }); viewNote(id); } catch (err) { toast(err.message); } }
  });
  document.getElementById('cancel-reply').addEventListener('click', () => setReply(null));
  document.getElementById('reply-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!S.user) { viewSignin(location.hash); return; }
    try {
      await api(`/notes/${encodeURIComponent(id)}/replies`, { method: 'POST', body: { text: document.getElementById('reply-text').value, parentId: replyTo ? replyTo.id : null, stance: replyTo ? null : stance } });
      viewNote(id);
    } catch (err) { toast(err.message); }
  });
}

// ---------- Answering a shopper's question ----------
async function viewAnswer(productId, qid) {
  const talk = await api(`/talk/${encodeURIComponent(productId)}`);
  const q = talk.questions.find((x) => x.id === qid);
  if (!q) { $app.innerHTML = `<div class="empty"><p>That question is gone.</p><a class="btn secondary" href="#/inbox">Back to inbox</a></div>`; return; }
  $app.innerHTML = `
    <a href="#/inbox" class="back">${icon('back')}Inbox</a>
    <div class="chat-wrap" style="min-height:auto;border-radius:20px;margin:0 0 14px">
      <div class="chat-log">
        <span class="day-pill">A shopper asked ${ago(q.createdAt)}</span>
        <div class="bubble in">${esc(q.text)}</div>
        ${q.answers.map((a) => `<div class="bubble in" style="opacity:.85"><b class="tiny" style="display:block">${esc(a.who)}</b>${esc(a.text)}</div>`).join('')}
      </div>
    </div>
    ${talk.you.canAnswer
      ? `<form class="composer" id="ans"><textarea id="ans-text" rows="2" maxlength="600" placeholder="What happened with yours?"></textarea><button class="send" aria-label="Send answer">${icon('send')}</button></form>
         <p class="tiny">Shown as “Owner, ${talk.you.ownedDays >= 365 ? `${Math.floor(talk.you.ownedDays / 365)} year${talk.you.ownedDays >= 730 ? 's' : ''}` : `${Math.floor(talk.you.ownedDays / 30.44)} months`}”. Never your name.</p>`
      : `<p class="small muted">Owners can answer after 3 months with it.</p>`}
    <a class="btn secondary block mt" href="#/product/${encodeURIComponent(productId)}">See this product's card</a>`;
  document.getElementById('ans')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api(`/questions/${qid}/answers`, { method: 'POST', body: { text: document.getElementById('ans-text').value } });
      toast('Answer posted. Thank you.');
      location.hash = '#/inbox';
    } catch (err) { toast(err.message); }
  });
}
