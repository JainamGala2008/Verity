# Plan: accounts and a shared database

## Why

Today the app has one user (`ME = 'me'` in `server.js`) and one JSON file (`data/db.json`). Every "other owner" is generated sample data. The product cards only mean something when many real owners' answers are counted together, so this is the step that turns the prototype into the product.

**Done looks like:** several people can sign in, each sees only their own stuff, their answers combine into the same product cards, sample data is kept out of real numbers, and the app can run on a public server.

---

## Decisions (recommended)

| Question | Recommendation | Why |
|---|---|---|
| Database | **SQLite through Node's built-in `node:sqlite`** | Keeps the app dependency-free, it's one file to back up, and it comfortably handles tens of thousands of users. Queries live in one module, so moving to Postgres later is mechanical. |
| Sign-in | **Email one-time code** (6 digits), no passwords | Nothing to forget or leak. Works on any device. |
| Sessions | Random 32-byte token in an `HttpOnly; Secure; SameSite=Lax` cookie, stored **hashed** in the database, 90 days, extended on use | Standard, simple and safe. A leaked database can't be used to log in. |
| Sending codes | A transactional email service (Resend, Postmark or Amazon SES) via its HTTP API | No extra library is needed. **Needs your account and a domain.** Until then, codes are printed in the server console (dev mode). |
| Hosting | A small server with a persistent disk (Fly.io, Railway, Render or a VPS) behind HTTPS | Push and secure cookies need HTTPS. **Your choice.** It's only needed at phase 4. |
| Sample data | Kept in its own flag and **never mixed into real numbers**. Shown only when `DEMO_MODE=1` | Real owners must never be averaged with fictional ones. |

---

## Data model

```
users              id, email (unique, lower-case), created_at, max_per_week,
                   notify_checkins, notify_reminders, notify_hour, deleted_at
login_codes        id, email, code_hash, expires_at, attempts, created_at, ip
sessions           id, user_id, token_hash, created_at, last_seen_at, expires_at, user_agent
products           id, name, brand, category, predecessor_id, demo, created_at
items              id, user_id, product_id, price_paid, purchased_at, added_at, return_window_days,
                   warranty_months, receipt_file, merchant, source, verified, verified_by,
                   time_capsule, prediction, status, demo
checkins           id, item_id, product_id, checkpoint, usage, gone_reason, problem, problem_part,
                   problem_month, rebuy, value_today, category_answer, note, replaced_by,
                   views_at_answer, created_at          UNIQUE(item_id, checkpoint)
breaks             id, item_id, product_id, part, severity, month, note, created_at
product_views      product_id, day, viewer_key           (one view per viewer per day)
push_subscriptions endpoint (pk), user_id, p256dh, auth, tz_offset, created_at
push_log           id, user_id, key, at, test
```

Indexes on `items(user_id)`, `items(product_id)`, `checkins(product_id, checkpoint)`, `breaks(product_id)`, `sessions(token_hash)`.

`UNIQUE(item_id, checkpoint)` puts "answers can't be edited or repeated" into the database itself, not just the code.

---

## Phases

Each phase ends with every test passing and the app working.

### Phase 1: move storage to SQLite (still one user) — done 2026-12-10
- New `lib/db.js`: opens the database, creates the tables (with numbered migrations) and holds every query the server uses (`listItemsForUser`, `insertCheckin`, `productAnswers`, …). Nothing else touches SQL.
- `lib/aggregate.js` and `lib/notify.js` keep working on plain arrays. `lib/db.js` loads only the rows they need: one product's answers for a card, one user's items for Today.
- `scripts/import-json.js` moves an existing `data/db.json` into the new database.
- Seeding writes sample data with `demo = 1`.
- Behaviour is unchanged. This phase only swaps the storage layer, so problems show up in isolation.

### Phase 2: accounts — done 2026-12-10
- `POST /api/auth/start {email}` creates a code (hashed, 10-minute expiry) and sends it, or prints it in dev mode. The reply is always the same, so it doesn't reveal whether an email is registered.
- `POST /api/auth/verify {email, code}`: at most 5 tries per code. On success it creates the user if new, starts a session and sets the cookie.
- `POST /api/auth/logout` and `GET /api/auth/me`.
- Rate limits (in memory, per email and per IP): 3 code requests per email per 15 minutes, 20 per IP per hour.
- Every `/api/*` route except auth, `meta`, product search and product cards requires a session. `ME` is replaced by `req.user.id` everywhere.
- **Protection against other sites acting as you:** on any POST or DELETE, require a JSON content type and an `Origin` header matching the app's own address.
- New sign-in screen: enter email, then enter the code. Browsing products works without signing in. Adding things or answering check-ins asks you to sign in, and you return to where you were.
- Settings gets a "Signed in as…" line and a Sign out button.

### Phase 3: many users, done right — done 2026-12-10
- **Isolation:** every item, check-in, break, receipt, export and push route checks ownership. Receipts move to `data/receipts/<userId>/`.
- **One voice per owner:** if someone adds the same product twice (e.g. two of the same chair), only one item counts in public numbers. Built as the *longest-owned* one rather than the most recent: it carries the long-term answers and any failure history, which is what the card is for.
- **Views:** count one view per signed-in user, or per anonymous browser, per product per day, so "readers helped" can't be inflated by refreshing.
- **Notifications per user:** the scheduler loops over users who have subscriptions, using each user's own time zone, settings and weekly limit. `lib/notify.js` already takes a user id, so this is small.
- **Basic abuse checks:** limits on how many items and check-ins an account can create per day. Accounts younger than 3 days don't count in public numbers yet, which slows down brands creating fake owners.
- **Card performance:** cache each product's computed card in memory and refresh it when that product gets a new answer.

### Phase 4: ready for real people — built 2026-12-10, except the deploy itself (needs your email service and host)
- `DEMO_MODE` decides whether sample products appear at all, and real numbers never include them.
- Configuration through environment variables: `BASE_URL`, `EMAIL_PROVIDER` / `EMAIL_API_KEY` / `EMAIL_FROM`, `VAPID_SUBJECT`, `DEMO_MODE`, `DATA_DIR`.
- A nightly database backup (SQLite's online backup to a dated file, keeping the last 14).
- Deploy to the chosen host with HTTPS. Then run the deferred real-browser push test there.

### Phase 5: your data, your call — done 2026-12-10
- **Download my data:** everything about your account as one JSON file.
- **Delete my account:** removes your items, answers, receipts, sessions and notification subscriptions immediately. Product cards stop counting you.
- A short privacy page in plain words: what's stored, who sees what, and how deletion works.

---

## Testing

- **Storage:** every existing test still passes, plus a test that imports a sample `db.json` and gets identical product cards before and after.
- **Auth:** codes expire, fail after 5 wrong tries, are single-use and rate-limited. Sessions expire and sign-out kills them. Requests from another origin are refused.
- **Isolation:** two test users. B can't read, change, delete or export A's items, check-ins, receipts or notification settings (each should be a 404).
- **Aggregation:** sample data never appears in real numbers, duplicate items count once, and brand-new accounts aren't counted.
- **End to end:** start the server on a random port with a temporary data folder, then sign in → add → check in → see it counted on the card, with two users.
- **Browser:** sign in, sign out, the sign-in flow returning you to the page you were on, and phone width.

## Files touched

New: `lib/db.js`, `lib/auth.js`, `lib/email.js`, `scripts/import-json.js`, `test/auth.test.js`, `test/isolation.test.js`, `test/db.test.js`.
Changed: `server.js` (routing, a `requireUser` check, `ME` removed), `lib/store.js` (replaced by `lib/db.js`), `lib/seed.js` (writes to SQLite), `public/app.js` (sign-in screen, signed-in state, Settings), `README.md`.

## Rough size

Phase 1 ~1 session · Phase 2 ~1 session · Phase 3 ~1 session · Phases 4–5 ~1 session, plus your time to set up email and hosting.
