'use strict';
// Verity front end: reviewers' profiles, owners' notes, Home and the add sheet.
// The page loads public/js/*.js in order as plain scripts (see index.html); they share one global scope.

// ---------- a reviewer's public profile ----------
async function viewProfile(handle) {
  const p = await api(`/u/${encodeURIComponent(decodeURIComponent(handle))}`);
  $app.innerHTML = `
    <a href="#/" class="back">${icon('back')}Home</a>
    <section class="card prof-card">
      <div class="prof-top">
        ${avatar({ handle: p.handle, name: p.name }, 'xl')}
        <div class="prof-id"><h1>${esc(p.name)}</h1><span class="phandle">@${esc(p.handle)}${p.sample ? ' · sample profile' : ''}</span></div>
      </div>
      ${p.bio ? `<p class="prof-bio">${esc(p.bio)}</p>` : ''}
      <div class="prof-stats">
        <div><b>${esc(p.stats.notes)}</b><span>reviews</span></div>
        <div><b>${esc(p.stats.helpful)}</b><span>helpful votes</span></div>
        <div><b data-followers="${esc(p.handle)}">${esc(p.stats.followers)}</b><span>followers</span></div>
        <div><b>${esc(p.stats.following)}</b><span>following</span></div>
      </div>
      ${p.badges.length ? `<div class="verdicts">${p.badges.map((b) => `<span class="chip lilac" title="${esc(b.why)}">${icon('sparkle')}${esc(b.label)}</span>`).join('')}</div>` : ''}
      <div class="row mt">${p.yours ? '<a class="btn sm secondary" href="#/settings">Edit profile</a>' : followBtn(p.handle, p.following, '')}</div>
      <p class="tiny mb0">Joined ${fmtMonth(p.joined)}. Only reviews written after living with something, at 3 months, 1 year and 2 years.</p>
    </section>
    <div class="sec"><h2>Reviews</h2><span class="tiny">${esc(p.stats.notes)}</span></div>
    <div>${p.posts.length ? p.posts.map((x) => postHTML(x)).join('') : '<div class="feed-end"><b>No public reviews yet</b></div>'}</div>`;
}

// ---------- Owners' notes: the feed ----------
function verdictChips(p) {
  const c = [];
  const cpClass = p.checkpoint === '2y' ? 'lilac' : p.checkpoint === '1y' ? 'sky' : '';
  c.push(`<span class="chip ${cpClass}">${icon('clock')}${esc(p.checkpointLabel)} in</span>`);
  if (p.rebuy === 'yes') c.push('<span class="chip ok">Would buy again</span>');
  else if (p.rebuy === 'cheaper') c.push('<span class="chip warn">Only if cheaper</span>');
  else if (p.rebuy === 'no') c.push('<span class="chip bad">Wouldn\'t buy again</span>');
  if (p.problem === 'dead') c.push(`<span class="chip bad">Stopped working${p.problemPart ? `: ${esc(p.problemPart.toLowerCase())}` : ''}</span>`);
  else if (p.problem === 'major') c.push(`<span class="chip bad">Major problem${p.problemPart ? `: ${esc(p.problemPart.toLowerCase())}` : ''}</span>`);
  else if (p.problem === 'minor') c.push(`<span class="chip warn">Minor issue${p.problemPart ? `: ${esc(p.problemPart.toLowerCase())}` : ''}</span>`);
  if (p.verified) c.push(`<span class="chip ok">${icon('verified')}Verified</span>`);
  return c.join('');
}

function postHTML(p, { full = false, showProduct = true } = {}) {
  return `<article class="post" data-post="${esc(p.id)}">
    ${showProduct ? `<div class="meta"><span class="av t-${esc(p.categoryId)}">${catIcon(p.categoryId)}</span>
      <div><a href="#/product/${encodeURIComponent(p.product.id)}"><b>${esc(p.product.name)}</b></a>${p.author ? `by <a class="byline" href="#/u/${encodeURIComponent(p.author.handle)}">@${esc(p.author.handle)}</a> · ` : ''}${esc(p.category)} · ${ago(p.createdAt).replace(/^on /, '')}${p.product.demo ? ' · sample' : ''}${p.yours ? ' · <b style="display:inline;color:var(--accent-text)">you</b>' : ''}</div></div>` : (p.author ? `<div class="meta">${avatar({ handle: p.author.handle, name: p.author.name })}<div>${personName(p.author)}</div></div>` : '')}
    <div class="verdicts">${verdictChips(p)}</div>
    ${p.title ? `<h3 class="post-title">${full ? esc(p.title) : `<a href="#/note/${encodeURIComponent(p.id)}">${esc(p.title)}</a>`}</h3>` : ''}
    <p class="text ${full ? 'big' : ''} ${p.story ? 'lede' : ''}">${esc(p.text)}</p>
    ${p.story ? (full ? `<div class="story">${paras(p.story)}</div>` : `<p class="story-peek">${esc(excerpt(p.story, 240))} <a href="#/note/${encodeURIComponent(p.id)}">Read the full post</a></p>`) : ''}
    ${p.media && p.media.length ? mediaHTML(p.media, full) : ''}
    <div class="actions">
      ${voteBtn('note', p)}
      ${full ? '' : `<a class="act" href="#/note/${encodeURIComponent(p.id)}">${icon('msg')}${p.replies ? `<span>${esc(p.replies)}</span> ${p.replies === 1 ? 'comment' : 'comments'}` : 'Comment'}</a>`}
      <button class="act right" data-share="${esc(p.id)}" aria-label="Share">${icon('share')}</button>
      ${full && !p.yours ? `<button class="act" data-report="note" data-id="${esc(p.id)}" aria-label="Report">${icon('flag')}</button>` : ''}
    </div>
    ${!full && p.topComment ? `<a class="peek" href="#/note/${encodeURIComponent(p.id)}">${avatar(p.topComment.who, 'sm')}<span><b>${esc(p.topComment.who.handle ? '@' + p.topComment.who.handle : p.topComment.who.name)}</b> ${p.topComment.stance === 'agree' ? '<i class="st ok">agrees</i> ' : p.topComment.stance === 'disagree' ? '<i class="st bad">disagrees</i> ' : ''}${esc(p.topComment.text)}</span></a>${p.replies > 1 ? `<a class="peek-all" href="#/note/${encodeURIComponent(p.id)}">View all ${esc(p.replies)} comments</a>` : ''}` : ''}
  </article>`;
}
// A post's photos and video. In the feed: up to 4 tiles, the video first, captions on the post page.
const paras = (t) => String(t).split(/\n\s*\n/).map((x) => `<p>${esc(x.trim()).replace(/\n/g, '<br>')}</p>`).join('');
const excerpt = (t, n) => { const x = String(t).replace(/\s+/g, ' ').trim(); return x.length <= n ? x : x.slice(0, x.lastIndexOf(' ', n)) + '…'; };
function mediaHTML(media, full) {
  const list = [...media].sort((a, b) => (a.kind === b.kind ? a.position - b.position : a.kind === 'video' ? -1 : 1)).slice(0, 5);
  const one = (m, i) => m.kind === 'video'
    ? `<figure class="m vid"><video controls playsinline preload="none" poster="${esc(m.poster || '')}" src="${esc(m.url)}" aria-label="${esc(m.caption || 'Owner video')}"></video>${full && m.caption ? `<figcaption>${esc(m.caption)}</figcaption>` : ''}</figure>`
    : `<figure class="m"><button class="zoom" data-zoom="${esc(m.url)}" data-cap="${esc(m.caption || '')}" aria-label="Open photo${m.caption ? ': ' + esc(m.caption) : ''}"><img src="${esc(m.url)}" alt="${esc(m.caption || 'Owner photo')}" loading="lazy" decoding="async" width="${esc(m.width || 1200)}" height="${esc(m.height || 900)}"></button>${full && m.caption ? `<figcaption>${esc(m.caption)}</figcaption>` : ''}</figure>`;
  return `<div class="media n${Math.min(list.length, 4)} ${list[0].kind === 'video' ? 'hasvid' : ''} ${full ? 'full' : ''}">${list.map(one).join('')}</div>`;
}
// Tap a photo to see it large.
document.addEventListener('click', (e) => {
  const z = e.target.closest('[data-zoom]');
  if (!z) return;
  const box = document.createElement('div');
  box.className = 'lightbox';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Photo');
  box.innerHTML = `<img src="${esc(z.dataset.zoom)}" alt="${esc(z.dataset.cap || 'Owner photo')}">${z.dataset.cap ? `<p>${esc(z.dataset.cap)}</p>` : ''}<button class="close" aria-label="Close">×</button>`;
  const close = () => { box.remove(); document.removeEventListener('keydown', esc_); };
  const esc_ = (k) => { if (k.key === 'Escape') close(); };
  box.addEventListener('click', (ev) => { if (ev.target === box || ev.target.closest('.close')) close(); });
  document.addEventListener('keydown', esc_);
  document.body.appendChild(box);
  box.querySelector('.close').focus();
});
const voteBtn = (type, x) => x.yours
  ? `<span class="act" title="Helpful votes on yours">${icon('up')}<span>${esc(x.helpful)}</span> Helpful</span>`
  : `<button class="act ${x.voted ? 'on' : ''}" data-vote="${esc(type)}" data-id="${esc(x.id)}" aria-pressed="${esc(x.voted)}">${icon('up')}<span>${esc(x.helpful)}</span> Helpful</button>`;

async function mountFeed(el, { category = '', sort = 'top' } = {}) {
  let offset = 0;
  el.innerHTML = '<div class="skeleton"></div>';
  const more = async () => {
    const r = await api(`/feed?sort=${sort}&category=${encodeURIComponent(category)}&offset=${offset}`);
    el.querySelector('.skeleton')?.remove();
    el.querySelector('.more-wrap')?.remove();
    if (!r.posts.length && !offset) {
      el.innerHTML = r.needsSignIn
        ? `<div class="feed-end"><div class="tick">${icon('user')}</div><b>Follow reviewers you trust</b><p class="small">Sign in, then follow people whose reviews help you. Their notes show up here.</p><a class="btn sm" href="#/signin">Sign in</a></div>`
        : sort === 'following' && !r.following
          ? `<div class="feed-end"><div class="tick">${icon('user')}</div><b>You're not following anyone yet</b><p class="small">Tap Follow on a reviewer whose notes you found helpful. Their new notes land here.</p></div>`
          : `<div class="feed-end"><div class="tick">${icon('sparkle')}</div><b>No owner notes here yet</b><p class="small">The first ones arrive when owners reach 3 months.</p></div>`;
      return;
    }
    el.insertAdjacentHTML('beforeend', r.posts.map((p) => postHTML(p)).join(''));
    offset = r.next || 0;
    // The feed ends on purpose. More is a button, never an endless scroll.
    el.insertAdjacentHTML('beforeend', r.end
      ? `<div class="feed-end"><div class="tick">${icon('check')}</div><b>You're all caught up</b><p class="small mb0">That's every owner note${category ? ' in this category' : ''} worth reading today. Come back when you're about to buy something.</p></div>`
      : `<div class="more-wrap center"><button class="btn secondary" id="feed-more">Show more owner notes</button></div>`);
    el.querySelector('#feed-more')?.addEventListener('click', more);
  };
  await more();
}

// Helpful votes, sharing and reporting work the same wherever a post or answer appears.
document.addEventListener('click', async (e) => {
  const v = e.target.closest('[data-vote]');
  if (v) {
    if (!S.user) { toast('Sign in to vote. It takes your email and a code.'); viewSignin(location.hash); return; }
    const on = v.getAttribute('aria-pressed') !== 'true';
    const n = v.querySelector('span');
    v.setAttribute('aria-pressed', String(on));
    v.classList.toggle('on', on);
    v.classList.remove('pop'); void v.offsetWidth; if (on) v.classList.add('pop');
    n.textContent = String(Number(n.textContent) + (on ? 1 : -1));
    try { const r = await api('/vote', { method: 'POST', body: { type: v.dataset.vote, id: v.dataset.id, on } }); n.textContent = String(r.helpful); }
    catch (err) { v.setAttribute('aria-pressed', String(!on)); v.classList.toggle('on', !on); n.textContent = String(Number(n.textContent) + (on ? -1 : 1)); toast(err.message); }
    return;
  }
  const sh = e.target.closest('[data-share]');
  if (sh) {
    const url = `${location.origin}/#/note/${sh.dataset.share}`;
    try {
      if (navigator.share) await navigator.share({ title: 'An owner on Verity', url });
      else { await navigator.clipboard.writeText(url); toast('Link copied'); }
    } catch { /* closed the share sheet */ }
    return;
  }
  const rp = e.target.closest('[data-report]');
  if (rp) {
    if (!S.user) { viewSignin(location.hash); return; }
    try { await api('/report', { method: 'POST', body: { type: rp.dataset.report, id: rp.dataset.id } }); toast('Reported. Three reports from different people hide it.'); rp.remove(); }
    catch (err) { toast(err.message); }
    return;
  }
  const add = e.target.closest('[data-action=add-sheet]');
  if (add) { e.preventDefault(); openAddSheet(); }
});

// ---------- Home ----------
async function viewHome() {
  const me = S.user ? await refreshMe() : null;
  const cat = store.get('feedCat', '');
  const sort = store.get('feedSort', 'top');
  let html = demoBanner();
  html += `<a class="search-pill" href="#/shop">${icon('search')}<span>Search “mattress”, “gym”, “laptop”…</span></a>`;
  // Phones: one column, your things first. Bigger screens: the feed in the middle, your things beside it.
  html += '<div class="home-grid"><aside class="home-side" aria-label="Your things">';
  if (!me) html += welcomeBlock();
  else {
    html += storiesRow(me);
    html += checkinNudge(me);
    const push = await pushStatus();
    if (push.state === 'off' && me.items.length && !store.get('pushPromptDismissed', false)) {
      html += `
        <div class="card" id="push-prompt">
          <h3>Want a nudge when a check-in opens?</h3>
          <p class="small muted">At most ${me.week.cap === 1 ? 'one a week' : `${esc(me.week.cap)} a week`}, from ${hourLabel(me.settings.notify.hour)} (you can change it), never after 9pm. Plus a heads-up before a return window or warranty runs out.</p>
          <div class="row"><button class="btn sm" id="push-yes">Turn on</button><button class="btn sm secondary" id="push-no">No thanks</button></div>
        </div>`;
    }
    if (me.reminders.length) {
      html += `<div class="sec"><h2>Worth a look</h2></div><div class="hscroll">${me.reminders.map((r) => `
        <a class="reminder" href="#/item/${encodeURIComponent(r.itemId)}">
          <span class="chip ${r.type === 'renewal' ? 'warn' : 'ok'}">${icon('clock')}${r.type === 'return' ? 'Return window' : r.type === 'warranty' ? 'Warranty' : 'Renewal'}</span>
          <div class="mt" style="margin-top:8px">${esc(r.text)}</div>
        </a>`).join('')}</div>`;
    }
  }
  const revs = await api('/reviewers').then((r) => r.reviewers).catch(() => []);
  html += reviewersBlock(revs.slice(0, 6));
  html += `</aside><section class="home-main" aria-label="Owners' notes"><div class="sec"><h2>From owners, not launch day</h2>
      <div class="seg" role="group" aria-label="Sort notes">
        <button data-sort="top" aria-pressed="${sort === 'top'}">Most helpful</button><button data-sort="new" aria-pressed="${sort === 'new'}">Newest</button><button data-sort="following" aria-pressed="${sort === 'following'}">Following</button>
      </div></div>
    <div class="catbar" role="group" aria-label="Category">
      <button data-cat="" aria-pressed="${!cat}">${icon('sparkle')}All</button>
      ${S.meta.categories.filter((c) => c.id !== 'other').map((c) => `<button data-cat="${esc(c.id)}" aria-pressed="${cat === c.id}">${catIcon(c.id)}${esc(c.label.split(/ & |,/)[0])}</button>`).join('')}
    </div>
    <div id="feed"></div></section></div>`;
  $app.innerHTML = html;

  const feed = document.getElementById('feed');
  const reload = () => mountFeed(feed, { category: store.get('feedCat', ''), sort: store.get('feedSort', 'top') });
  $app.querySelectorAll('[data-sort]').forEach((b) => b.addEventListener('click', () => {
    store.set('feedSort', b.dataset.sort);
    $app.querySelectorAll('[data-sort]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    reload();
  }));
  $app.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => {
    store.set('feedCat', b.dataset.cat);
    $app.querySelectorAll('[data-cat]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    reload();
  }));
  document.getElementById('push-yes')?.addEventListener('click', async () => {
    try { await enablePush(); toast("Done. We'll nudge you when a check-in opens."); }
    catch (e) { toast(e.message); }
    document.getElementById('push-prompt')?.remove();
  });
  document.getElementById('push-no')?.addEventListener('click', () => {
    store.set('pushPromptDismissed', true);
    document.getElementById('push-prompt')?.remove();
    toast('No problem. You can turn them on later in Settings.');
  });
  await reload();
}

function storiesRow(me) {
  const items = me.items.filter((i) => i.status !== 'gone')
    .sort((a, b) => (b.state.due ? 1 : 0) - (a.state.due ? 1 : 0) || a.state.age - b.state.age).slice(0, 15);
  return `<div class="stories" aria-label="Your things">
    <a class="story add" href="#/add" data-action="add-sheet"><div class="ring"><div class="av">${icon('plus')}</div></div><span class="lbl">Add</span></a>
    ${items.map((i) => `<a class="story ${i.state.due ? 'due' : ''}" href="#/${i.state.due ? 'checkin' : 'item'}/${esc(i.id)}">
      <div class="ring"><div class="av t-${esc(i.category.id)}">${catIcon(i.category.id)}</div></div>
      <span class="lbl">${esc(shortName(i.product.name))}</span>${i.state.due ? `<small>${esc(i.state.due.label)}</small>` : ''}
    </a>`).join('')}
  </div>`;
}

function checkinNudge(me) {
  if (!me.items.length) {
    return `<div class="card accent mt">
      <h2>Start with what you already own</h2>
      <p class="muted">The mattress from 2023, the gym membership, the laptop. Things you've had a year or more give the most useful answers, and you can answer about them today.</p>
      <div class="row"><a class="btn" href="#/import">${icon('mail')}Find them in my email</a><a class="btn secondary" href="#/add?backlog">Add one by hand</a></div>
    </div>`;
  }
  const next = me.items.find((i) => i.id === me.next);
  if (next && !me.week.done) {
    return `<a class="nudge" href="#/checkin/${encodeURIComponent(next.id)}">
      <span class="av t-${esc(next.category.id)}">${catIcon(next.category.id)}</span>
      <span class="body"><b>Your ${esc(shortName(next.product.name))}, ${esc(next.state.due.label)} on</b><span>3 quick questions · about 20 seconds</span></span>
      <span class="go">Reply</span>
    </a>`;
  }
  if (next && me.week.done) {
    return `<div class="card soft mt"><b>That's it for this week.</b> <span class="small muted">You asked for ${esc(me.week.cap)} check-in${me.week.cap > 1 ? 's' : ''} a week. ${me.week.freshAt ? `The next one opens ${fmtDate(me.week.freshAt)}.` : ''} <a href="#/checkin/${encodeURIComponent(next.id)}">Answer another anyway</a> (${esc(me.dueCount)} waiting, no rush)</span></div>`;
  }
  return '';
}

function welcomeBlock() {
  return `<section class="welcome mt">
    <div class="stamp"><span>3 months</span><span>1 year</span><span class="on">2 years</span></div>
    <h1>Reviews from people who've lived with it.</h1>
    <p>No launch-day stars. Owners answer at 3 months, 1 year and 2 years, and you see what actually happened: who still uses it, what broke, who'd buy it again.</p>
    <div class="row"><a class="btn" href="#/signin">Join as an owner</a><a class="btn secondary" href="#/shop">Look something up</a></div>
  </section>`;
}
function viewWelcome() { location.hash = '#/'; }

// ---------- The add sheet (centre button) ----------
function openAddSheet() {
  if (!S.user) { viewSignin('#/add'); return; }
  document.querySelector('.sheet-back')?.remove();
  const el = document.createElement('div');
  el.className = 'sheet-back';
  el.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="Add">
    <div class="grab"></div>
    <h2>What would you like to add?</h2>
    <div class="sheet-grid">
      <a href="#/add" class="t-mattress">${icon('camera')}<div><b>Something new</b><span>Snap the receipt if you have it</span></div></a>
      <a href="#/add?backlog" class="t-course">${icon('clock')}<div><b>Owned a while</b><span>Answer about it today</span></div></a>
      <a href="#/import" class="t-app">${icon('mail')}<div><b>From my email</b><span>Find past orders, read on this device</span></div></a>
      <a href="#/stuff" class="t-kitchen">${icon('tool')}<div><b>Something broke</b><span>Log it on the thing</span></div></a>
    </div>
    <button class="btn secondary block mt" data-close>Close</button>
  </div>`;
  const close = () => { el.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-close]') || e.target.closest('a')) close(); });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(el);
  el.querySelector('a').focus();
}
