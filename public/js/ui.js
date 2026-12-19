'use strict';
// Verity front end: icons, avatars, names, comments and follow buttons.
// The page loads public/js/*.js in order as plain scripts (see index.html); they share one global scope.

// ---------- Icons (drawn here: the page may only load its own files) ----------
const ICONS = {
  home: '<path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chat: '<path d="M20 11.5a8 8 0 0 1-11.7 7.1L4 20l1.3-4A8 8 0 1 1 20 11.5z"/><path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
  up: '<path d="M12 4.5 19 12h-4v7.5H9V12H5z"/>',
  msg: '<path d="M4 5.5h16v11H9.5L4 20.5z"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  chev: '<path d="m9 5 7 7-7 7"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  camera: '<path d="M4 8.5h3.2L9 5.5h6l1.8 3H20V19H4z"/><circle cx="12" cy="13.5" r="3.5"/>',
  mail: '<path d="M3.5 6h17v12h-17z"/><path d="m3.5 7 8.5 6 8.5-6"/>',
  alert: '<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4M12 16.8v.2"/>',
  flag: '<path d="M5.5 21V4.5h11l-2 4 2 4h-11"/>',
  send: '<path d="M4.5 12 20 4.5 15 20l-3.5-6.5z"/><path d="m11.5 13.5 4-4"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
  device: '<rect x="6" y="3" width="12" height="18" rx="2.5"/><path d="M11 18h2"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  shield: '<path d="M12 3.5 5 6.5v5.5c0 4.3 2.9 7.3 7 8.5 4.1-1.2 7-4.2 7-8.5V6.5z"/>',
  logout: '<path d="M14 4.5h5v15h-5M10 8l-4 4 4 4M6 12h9"/>',
  trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  verified: '<path d="m12 3 2.3 1.7 2.9-.1.9 2.7 2.3 1.7-.9 2.7.9 2.7-2.3 1.7-.9 2.7-2.9-.1L12 21l-2.3-1.7-2.9.1-.9-2.7-2.3-1.7.9-2.7-.9-2.7 2.3-1.7.9-2.7 2.9.1z"/><path d="m9 12 2 2 4-4"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  question: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.5v.4M12 16.8v.2"/>',
  share: '<path d="M12 4v11M8 8l4-4 4 4M5 13v6.5h14V13"/>',
  download: '<path d="M12 4v11M8 11l4 4 4-4M5 19.5h14"/>',
  undo: '<path d="M9 7 4.5 11.5 9 16"/><path d="M4.5 11.5H15a4.5 4.5 0 0 1 0 9h-2"/>',
  tool: '<path d="M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3l7.5-7.5a4 4 0 0 0-2-2z"/>',
  sparkle: '<path d="M12 4v4M12 16v4M4 12h4M16 12h4M7 7l2 2M15 15l2 2M17 7l-2 2M9 15l-2 2"/>',
  membership: '<path d="M3 12h18M6 8v8M9 6.5v11M15 6.5v11M18 8v8"/>',
  course: '<path d="M3 8.5 12 4l9 4.5-9 4.5z"/><path d="M7 10.5V15c0 1.5 2.5 3 5 3s5-1.5 5-3v-4.5M21 8.5V13"/>',
  app: '<path d="M7.5 3h9a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M11 18h2"/>',
  mattress: '<path d="M3 18.5V6.5M3 14h18v4.5M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="1.8"/>',
  kitchen: '<path d="M5 9.5h14V17a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z"/><path d="M3 9.5h18M9.5 4.5c0 1 1 1.2 1 2.4M13.5 4.5c0 1 1 1.2 1 2.4"/>',
  electronics: '<path d="M5 5.5h14V15H5zM3 18.5h18"/>',
  fitness: '<path d="M3 10v4M6 8v8M18 8v8M21 10v4M6 12h12"/>',
  audio: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><path d="M4 15h3v5H5a1 1 0 0 1-1-1zM20 15h-3v5h2a1 1 0 0 0 1-1z"/>',
  furniture: '<path d="M5.5 11V8a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v3"/><path d="M3 11.5a2 2 0 0 1 4 0V13h10v-1.5a2 2 0 0 1 4 0V17H3zM5 17v2.5M19 17v2.5"/>',
  other: '<path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>',
};
const icon = (name, cls = '') => `<svg class="i ${esc(cls)}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ICONS.other}</svg>`;
const catIcon = (id, cls = '') => icon(ICONS[id] ? id : 'other', cls);

function ago(iso) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  if (s < 60 * 86400) return `${Math.floor(s / (7 * 86400))}w ago`;
  return `on ${fmtDate(iso)}`;
}
const shortName = (name) => name.replace(/\(.*?\)/g, '').split(/[\s,]+/).filter(Boolean).slice(0, 2).join(' ');

// ---------- people: avatars, names, comments ----------
const AV_TONES = ['app', 'course', 'kitchen', 'electronics', 'audio', 'membership', 'home', 'fitness'];
function avatar(who, size = '') {
  if (who && who.handle) {
    let h = 0; for (const ch of who.handle) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const initials = (who.name || who.handle).split(/[\s_.]+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('');
    return `<a class="pav ${esc(size)} t-${AV_TONES[h % AV_TONES.length]}" href="#/u/${encodeURIComponent(who.handle)}" aria-label="${esc(who.name)}">${esc(initials)}</a>`;
  }
  return `<span class="pav ${esc(size)} anon">${who && who.label && who.label.startsWith('Owner') ? icon('verified') : icon('user')}</span>`;
}
const personName = (who) => (who && who.handle
  ? `<a class="pname" href="#/u/${encodeURIComponent(who.handle)}"><b>${esc(who.name)}</b></a> <span class="phandle">@${esc(who.handle)}</span>`
  : `<b>${esc((who && who.name) || 'Someone')}</b>`);
const stanceChip = (s) => (s === 'agree' ? `<span class="chip ok stance">${icon('check')}Agrees</span>` : s === 'disagree' ? '<span class="chip bad stance">Disagrees</span>' : '');

function commentHTML(c, child = false) {
  return `<div class="cmt ${child ? 'child' : ''}" data-cmt="${esc(c.id)}">
    ${avatar(c.who)}
    <div class="cbody">
      <div class="who">${personName(c.who)}${c.who.handle ? ` <span class="phandle">· ${esc(c.who.label)}</span>` : ''}${c.byAuthor ? ' <span class="chip sky tiny-chip">wrote the note</span>' : ''}${c.yours ? ' · you' : ''} · <span class="phandle">${ago(c.createdAt)}</span></div>
      ${stanceChip(c.stance)}
      <p>${esc(c.text)}</p>
      <div class="cacts">
        ${c.yours ? `<span class="cact" title="Likes on yours">${icon('heart')}<span>${esc(c.likes)}</span></span>`
          : `<button class="cact ${c.liked ? 'on' : ''}" data-like="${esc(c.id)}" aria-pressed="${esc(c.liked)}" aria-label="Like">${icon('heart')}<span>${esc(c.likes)}</span></button>`}
        <button class="cact" data-replyto="${esc(child ? c.parentId : c.id)}" data-name="${esc(c.who.handle ? '@' + c.who.handle : c.who.name)}">Reply</button>
        ${c.yours ? `<button class="cact" data-del-reply="${esc(c.id)}">Delete</button>` : `<button class="cact" data-report="reply" data-id="${esc(c.id)}">Report</button>`}
      </div>
    </div>
  </div>`;
}

// Likes on comments work wherever a comment appears.
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-like]');
  if (!b) return;
  if (!S.user) { toast('Sign in to like comments.'); viewSignin(location.hash); return; }
  const on = b.getAttribute('aria-pressed') !== 'true';
  const n = b.querySelector('span');
  b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on);
  n.textContent = String(Number(n.textContent) + (on ? 1 : -1));
  try { const r = await api(`/comments/${encodeURIComponent(b.dataset.like)}/like`, { method: 'POST', body: { on } }); n.textContent = String(r.likes); }
  catch (err) { b.setAttribute('aria-pressed', String(!on)); b.classList.toggle('on', !on); n.textContent = String(Number(n.textContent) + (on ? -1 : 1)); toast(err.message); }
});

// Follow buttons, on profiles and in "reviewers worth following".
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-follow]');
  if (!b) return;
  if (!S.user) { toast('Sign in to follow reviewers.'); viewSignin(location.hash); return; }
  const on = b.getAttribute('aria-pressed') !== 'true';
  b.disabled = true;
  try {
    const r = await api(`/u/${encodeURIComponent(b.dataset.follow)}/follow`, { method: 'POST', body: { on } });
    document.querySelectorAll(`[data-follow="${CSS.escape(b.dataset.follow)}"]`).forEach((x) => {
      x.setAttribute('aria-pressed', String(r.following)); x.classList.toggle('secondary', r.following); x.textContent = r.following ? 'Following' : 'Follow';
    });
    document.querySelectorAll(`[data-followers="${CSS.escape(b.dataset.follow)}"]`).forEach((x) => { x.textContent = String(r.followers); });
    toast(r.following ? `Following @${b.dataset.follow}. Their notes show in your Following feed.` : `Unfollowed @${b.dataset.follow}.`);
  } catch (err) { toast(err.message); }
  b.disabled = false;
});
const followBtn = (handle, following, cls = 'sm') => `<button class="btn ${esc(cls)} ${following ? 'secondary' : ''}" data-follow="${esc(handle)}" aria-pressed="${esc(following)}">${following ? 'Following' : 'Follow'}</button>`;

function reviewersBlock(list) {
  if (!list.length) return '';
  return `<div class="sec"><h2>Reviewers worth following</h2></div>
    <div class="hscroll revs">${list.map((r) => `
      <div class="rev">
        ${avatar({ handle: r.handle, name: r.name }, 'lg')}
        <a href="#/u/${encodeURIComponent(r.handle)}" class="rev-name"><b>${esc(r.name)}</b><span>@${esc(r.handle)}</span></a>
        <p class="tiny">${esc(r.bio)}</p>
        <span class="tiny"><b data-followers="${esc(r.handle)}">${esc(r.followers)}</b> followers</span>
        ${followBtn(r.handle, r.following)}
      </div>`).join('')}</div>`;
}
