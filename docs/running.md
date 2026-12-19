# Running Verity

Back to the [README](../README.md). Every feature: [features.md](features.md). Putting it on the internet: [deploy.md](deploy.md).

## On your computer

Requires Node 22.13+ (for its built-in SQLite). There are no dependencies to install. If you have an older `data/db.json`, it is moved into the database automatically on first start and the old file is kept as `db.json.imported`.

```
node server.js
```

Open http://localhost:4173. On first run, the app fills its database (`data/app.db`, SQLite) with **fictional sample products and owners** so every screen has something to show. Delete the `data/` folder (or run `npm run reset`) to start over.

## Signing in

Browsing products works without an account. To add your own things, sign in with your email and a 6-digit code (no passwords). Locally the code is printed in the server console (look for `Sign-in code for …`); on the live site it's emailed through Resend or Postmark. The first person to sign in takes over anything added before accounts existed. Codes last 10 minutes and allow 5 tries; you can ask for 3 codes per email every 15 minutes. Sessions last 90 days from last use. Writes are only accepted as JSON from the app's own address, so other websites can't act as you. Set `BASE_URL` (e.g. `https://yourdomain`) when it goes live; that also turns on secure cookies.

## In the cloud (GitHub Codespaces)

On the repository page, click **Code › Codespaces › Create codespace on main**. The app installs, starts and opens by itself (port 4173), with the sample data. Sign-in codes appear in the Codespace's terminal.

## Going live

See [deploy.md](deploy.md). All settings are environment variables, listed in `.env.example`; setting `BASE_URL` marks it as the live site, and the server refuses to start if anything it needs there is missing. Sample data is on locally and off on the live site (`DEMO_MODE`), and it's never mixed into real numbers when off. While sample data is on and no email service is set up, the sign-in screen shows the 6-digit code, so judges can sign in on their own phones (`SHOW_CODES_ON_SCREEN=0` turns that off). The database is backed up daily to `data/backups/` (last 14 kept; `npm run backup` for one now). `GET /healthz` is for the host's health checks. A `Dockerfile` and `fly.toml.example` are included.

## Where the code lives

```
server.js            HTTP server + JSON API (no dependencies)
lib/categories.js    category questions and failure parts
lib/checkpoints.js   3m / 1y / 2y timing and "what's due" logic
lib/aggregate.js     turns answers into the Two-Year Card
lib/seed.js          fictional sample data generator
lib/auth.js          sign-in codes, sessions, rate limits
lib/email.js         sends sign-in codes (Resend / Postmark; printed locally)
lib/config.js        every setting, read from environment variables, checked at start
lib/money.js         the site's one currency (CURRENCY) and how prices are written
lib/backup.js        daily database backups
lib/db.js            SQLite storage: schema, migrations, every query (node:sqlite, built in)
lib/owner.js         an owner's home / stuff view and notification state
lib/match.js         matches a shop page's product name to a tracked product (for the extension)
lib/social.js        owners' feed, helpful votes, comments and likes, profiles and follows, ask an owner, reports, sample conversations
lib/real-products.js the 10 real products in the sample data, with what each is based on and sources
lib/sample-talk.js   sample debates and sample reviewer profiles
lib/sample-stories.js the detailed sample posts (write-ups, media, comment threads)
lib/seed-stories.js  puts those posts into the sample data
public/samples/      drawn sample photos and animated sample videos
lib/import-json.js   moves an old data/db.json into SQLite (done automatically on first start)
scripts/import-json.js  same, by hand: node scripts/import-json.js [db.json] [app.db]
lib/webpush.js       Web Push sender (VAPID signing, payload encryption)
lib/notify.js        what to push, when (the "reasonable" rules)
lib/reminders.js     return window / warranty / renewal reminders
public/              the app (vanilla JS, no build step)
public/js/           the app's scripts, one per part, loaded in order by index.html (and cached by sw.js):
  core.js            shared state, formatting, escaping, the API client, colour themes
  ui.js              icons, avatars, names, comments
  feed.js            reviewers' profiles, owners' notes, Home, the add sheet
  product.js         search and the product page
  you.js             your profile, check-ins, Inbox, one note, answering a question
  items.js           adding a purchase, one of your things
  import.js          importing purchases from email
  account.js         privacy page, deleting your account
  settings.js        Settings, turning notifications on and off
  main.js            router, top bar and bottom nav, start-up (loaded last)
public/email-import.js  order-email parser (runs in the browser; also loadable in Node)
extension/           the browser extension (Chrome, Edge, Firefox; Manifest V3)
test/                tests (sign-in, fairness rules, going live, export and deletion, owners talking, extension lookup, settings, database, server end to end, email parser, push): node --test
```
