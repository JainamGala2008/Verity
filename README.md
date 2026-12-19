# Verity

Reviews you can only give after you've lived with something. Nothing is asked at purchase. At **3 months, 1 year and 2 years**, owners answer four quick questions, and shoppers see outcomes instead of stars:

> 83% still use it · 1 in 3 had a major problem · 35% would buy it again (at 2 years, 27 owners)

## Run it

Requires Node 22.13+ (for its built-in SQLite). There are no dependencies to install. If you have an older `data/db.json`, it is moved into the database automatically on first start and the old file is kept as `db.json.imported`.

```
node server.js
```

Open http://localhost:4173. On first run, the app fills its database (`data/app.db`, SQLite) with **fictional sample products and owners** so every screen has something to show. Delete the `data/` folder (or run `npm run reset`) to start over.

**Signing in:** browsing products works without an account. To add your own things, sign in with your email and a 6-digit code (no passwords). Locally the code is printed in the server console (look for `Sign-in code for …`); on the live site it's emailed through Resend or Postmark. The first person to sign in takes over anything added before accounts existed. Codes last 10 minutes and allow 5 tries; you can ask for 3 codes per email every 15 minutes. Sessions last 90 days from last use. Writes are only accepted as JSON from the app's own address, so other websites can't act as you. Set `BASE_URL` (e.g. `https://yourdomain`) when it goes live; that also turns on secure cookies.

**Owners talking:** the home screen is a feed of owners' notes, most helpful first, and it ends ("You're all caught up") instead of scrolling forever. Anyone signed in can mark a note or answer helpful (one vote each, never on your own) and reply. On any product, shoppers can **ask an owner**; only people who've owned it 3 months or more can answer, and questions about things you own wait in your Inbox. Nobody's name is shown: people appear as "Owner, 1 year" or "Shopper". Links are refused anywhere others read (notes, comments, posts, captions, product names, profiles), including disguised ones like "mystore dot com"; naming the shop, like amazon.in, is fine. Anything reported by 3 different people is hidden. Daily limits: 30 replies, 5 questions, 30 answers. Votes, replies, questions and answers are in the data download and are removed with the account.

**The look:** stories-style circles for your things (a ring means a check-in is waiting), check-ins as a short chat, an inbox laid out like a chat list, big category tiles and verdict rows in search, calm product pages with a sticky bar, and a centre add button. Light and dark mode both follow the device.

**Run it in the cloud (GitHub Codespaces):** on the repository page, click **Code › Codespaces › Create codespace on main**. The app installs, starts and opens by itself (port 4173), with the sample data. Sign-in codes appear in the Codespace's terminal.

**Going live:** see [docs/deploy.md](docs/deploy.md). All settings are environment variables, listed in `.env.example`; setting `BASE_URL` marks it as the live site, and the server refuses to start if anything it needs there is missing. Sample data is on locally and off on the live site (`DEMO_MODE`), and it's never mixed into real numbers when off. While sample data is on and no email service is set up, the sign-in screen shows the 6-digit code, so judges can sign in on their own phones (`SHOW_CODES_ON_SCREEN=0` turns that off). The database is backed up daily to `data/backups/` (last 14 kept; `npm run backup` for one now). `GET /healthz` is for the host's health checks. A `Dockerfile` and `fly.toml.example` are included.

**Your data:** Settings → "Download my data" gives one JSON file with everything about your account (things, answers, problem reports, receipt photos embedded, settings, signed-in devices, notification set-up). "Delete my account" asks you to type your email, then removes everything at once: things, answers, notes, receipts, sign-ins, notification subscriptions, and products only you had added. Daily backups age out within `BACKUP_KEEP` days. The privacy page (`#/privacy`, linked from sign-in, the welcome screen and Settings) says this in plain words; set `CONTACT_EMAIL` to show an address for privacy questions.

**Keeping the numbers fair:** each owner counts once per product (if you own two of the same thing, the one you've had longest counts, since it carries the long-term history). New accounts' answers start counting after 3 days (`NEW_ACCOUNT_DAYS`). A reader is counted once per product per day, however often they refresh. One account can add at most 300 things and 30 check-ins a day, and 20 problem reports per item. Receipts are kept in a folder per owner (`data/receipts/<account>/`). Product cards are cached for up to 5 minutes and refreshed straight away when new answers arrive.

## What's in the MVP

- **My stuff vault:** purchases with price, date, return window, warranty and an optional receipt photo. A receipt photo marks the item verified (the only way to; email imports don't), and verified answers count double.
- **Import from email:** upload a mailbox export (.mbox from Gmail Takeout, Apple Mail or Thunderbird), a few .eml files, or paste one email. Order confirmations are found and parsed **in the browser**: the server only receives the purchases you tick on the review screen. The parser skips marketing and refund emails, merges shipping emails into their order, prefers the order date in the body for forwarded mail, and flags foreign-currency prices for you to enter in ₹. Imported purchases are not marked as verified, because the server never sees the email and can't check it; adding a receipt photo verifies one.
- **Push notifications:** a nudge when a check-in opens, plus heads-ups before a return window, warranty or subscription renewal runs out. Standard Web Push (VAPID + aes128gcm encryption), implemented without dependencies. Rules: at most one notification a day; only between the owner's chosen hour and 9pm in their time zone; check-in nudges count against the weekly limit (answers given on your own count too); nothing is ever sent twice; a closing return window goes first. The app asks about notifications on the Today screen only once you own something, never on first load. Turn on, test, pick a time or turn off in Settings. `GET /api/push/preview` shows what would be sent right now and why. Set `VAPID_SUBJECT` (e.g. `mailto:you@yourdomain`) before going live; push services use it to contact whoever runs the server. Keys are created in `data/vapid.json` on first run.
- **Backlog onboarding:** add things you've owned for a while and answer their *current* checkpoint immediately. Earlier snapshots are marked "before you joined" rather than asked from memory.
- **Check-ins:** still use it? / anything wrong (which part, which month)? / buy again at the price? / what would you pay today? plus one category question, what replaced it (if you quit), and an optional one-sentence note. Answers are immutable snapshots.
- **Weekly cap:** at most 1 check-in a week by default (you can set 1/2/3/5). You can always answer more on your own.
- **"Something broke" button:** logs the exact failure date and part, which feeds the failure clock.
- **Two-Year Card:** still-use / major-problem / rebuy with a 95% range (Wilson interval on the effective sample size, so unverified answers widen it) and sample size; value ratio; cost per use (over every owner who answered, including those who stopped: for things, a range estimated from each owner's own answers over time, since "most days" isn't a count; for memberships and apps, from the visits or days owners counted); share of owners who went silent; early-vs-late regret; failure clock; category-question breakdown; what quitters switched to; category baseline; owners' notes.
- **Too new to trust:** below 15 answers no numbers are shown. Instead the card gives an estimated date for the first 1-year data and falls back to the predecessor model and the brand's track record.
- **Reminders:** return window closing (≤7 days), warranty ending (≤30 days), subscription renewal (≤30 days) with your cost per visit.
- **Time capsule and prediction:** an optional note to yourself, sealed until year 2, and a "will you still use it in a year?" guess, revealed at year 1.
- **Impact:** how many shoppers opened the cards your answers count toward.
- Export your data; installable as a PWA.
- **Every screen size:** phones get a bottom bar; tablets (768px+) an icon rail on the left; laptops and monitors (1100px+) a labelled side menu, the feed beside your things, and the product's numbers beside the owners' conversation. Checked at 320, 375, 768, 812×375, 1024, 1280, 1440 and 1920 wide.
- **Comments under every note.** Comment with a side (Agree / Disagree / just commenting), reply to a comment (one level, like most apps), like comments. The note page shows "the debate" as a bar of how many agree vs disagree, and the feed previews the most-liked comment.
- **Full posts with photos and a video.** After answering a check-in with a note, an owner can turn it into a full post for 7 days: a title, a write-up (paragraphs, no links), up to 4 photos (JPEG/PNG/WebP, 6 MB each) and one video (MP4/WebM, 25 MB; a still is taken from it in the browser). Feed cards show the title, a short excerpt with "Read the full post" and the media; tapping a photo opens it full screen. Files are stored under `data/media/<user>/`, served only while the post is visible, and included in the data download; deleting an item or the account removes them.
- **Detailed sample posts**: 14 long posts by the sample reviewers (lib/sample-stories.js), each with comments where people argue and the author answers. Their 19 photos and 5 short silent videos with captions (`public/samples/`) were drawn and animated from scratch for this app: no real photos, footage or logos.
- **Public reviewer profiles and followers** (off by default). Turn it on in Settings › Public profile with a username, name and short bio: your notes and comments then show your name, and people can follow you. Profiles show reviews, helpful votes received, followers, and badges (Two-year reviewer, Trusted voice, Reports problems). Home has a "Following" feed and "Reviewers worth following". Everyone else stays anonymous ("Owner, 1 year").
- **Real products in the sample data**: 10 real products people agonise over (MacBook Pro 13" 2019, MacBook Air M1, iPhone 12, Sony WH-1000XM4, AirPods Pro 1st gen, Nintendo Switch, Kindle Paperwhite 2018, Dyson V11, Peloton Bike, Herman Miller Aeron). Their owner numbers are **simulated**; the problems owners hit follow public reports (repair programmes, recalls, widely reported issues), and each product page has a "What this demo is based on" box with the sources, shown open. Every number for a sample product (real or invented) carries a **Simulated** tag right beside it: on the product page's stats and sticky bar, the home tiles, search results, track records and the browser extension, so a screenshot can't pass it off as real data. Notes and comments are written for the app, not copied from real reviews. The invented products are still there too. Sample data is versioned (`DEMO_VERSION` in `lib/seed.js`): when it changes, the sample is swapped on the next start and real accounts are left alone.
- **Settings** (gear in the top bar on phones, bottom of the side menu on bigger screens), in nine sections. *Account:* email (changed by entering a code sent to the new address; never moves onto another account), signed-in devices with sign-out for each or all others, sign out. *Public profile:* off by default; username, name, bio, follower counts. *Appearance* and *General* (saved on the device, work signed out): theme (system/light/dark), colours (13 sets, each with its own dark-mode version; Berry & Sky by default), text size, reduce motion, which screen the app opens on, notes order, the sample-data notice. *Check-ins:* how many a week, default return window and warranty for new purchases. *Notifications:* turn on/off and test on this device, what to be told about, not before / not after. *Privacy:* show my notes to shoppers (off keeps them off public pages; the numbers still count), let shoppers' questions reach me. *Your data:* download, import from email, reset this device, delete account. *About:* version, the promise, contact.
- **Browser extension** (`extension/`): on supported shops, a small pill shows how the product holds up ("90% would buy again after 2 years"); tap for the card. The toolbar button checks any page or searches. Only the product name is sent. Install steps in [extension/README.md](extension/README.md).

## Layout

```
server.js            HTTP server + JSON API (no dependencies)
lib/categories.js    category questions and failure parts
lib/checkpoints.js   3m / 1y / 2y timing and "what's due" logic
lib/aggregate.js     turns answers into the Two-Year Card
lib/seed.js          fictional sample data generator
lib/auth.js          sign-in codes, sessions, rate limits
lib/email.js         sends sign-in codes (Resend / Postmark; printed locally)
lib/config.js        every setting, read from environment variables, checked at start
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
public/email-import.js  order-email parser (runs in the browser; also loadable in Node)
extension/           the browser extension (Chrome, Edge, Firefox; Manifest V3)
test/                tests (sign-in, fairness rules, going live, export and deletion, owners talking, extension lookup, settings, database, server end to end, email parser, push): node --test
```

## Not built yet

Amazon SES as an email option, signing in to Gmail/Outlook directly (needs a Google Cloud / Microsoft app registration), email notifications for people who won't allow push, publishing the extension to the Chrome Web Store / Firefox Add-ons, "people like you" filters, a moderation screen for reported posts, and an anti-fraud layer.
