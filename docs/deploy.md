# Putting Verity online

The app is one Node process with a SQLite database on disk. It needs three things from a host:
**one always-on machine**, **a persistent disk** mounted at `/data`, and **HTTPS** in front.
The `Dockerfile` builds everything; no other services are needed.

Run a single machine. SQLite lives on that machine's disk, so two machines would each have their own data.
One small machine handles tens of thousands of users.

## What you need to set up (only you can do these)

1. **A domain**, e.g. `yourdomain.com`.
2. **An email service** for sign-in codes. Either:
   - **Resend** (resend.com): add your domain, add the DNS records it shows you, create an API key.
   - **Postmark** (postmarkapp.com): create a server, add your domain as a sender signature (DNS records), copy the Server API token.

   Then send from an address on that domain, e.g. `Verity <codes@yourdomain.com>`.
3. **A host** with a persistent disk: Fly.io, Railway, Render, or any server with Docker.

## Settings

All settings are environment variables. `.env.example` lists them. The required ones on the live site:

| Variable | Example |
|---|---|
| `BASE_URL` | `https://yourdomain.com` |
| `EMAIL_PROVIDER` | `resend` or `postmark` |
| `EMAIL_API_KEY` | from the email service (keep it secret) |
| `EMAIL_FROM` | `Verity <codes@yourdomain.com>` |
| `VAPID_SUBJECT` | `mailto:you@yourdomain.com` |
| `TRUST_PROXY` | how many proxies sit in front of the app: `1` for a single load balancer such as Fly.io's (check your host's docs). Too high and visitors can fake their address to dodge rate limits; too low and every visitor shares the proxy's address and one limit |
| `CURRENCY` | the one currency every price is in: `INR` (the default), `USD`, `GBP`, `EUR`… Pick it before launch: the database remembers it and the app won't start if it changes, since every stored price would then be read in the new currency. `LOCALE` optionally sets how numbers and dates are written (by default the usual one for the currency) |

If any of these are missing or wrong, the app refuses to start and says which one, rather than running half-broken.
Sample data is off on the live site unless you set `DEMO_MODE=1`.

## Fly.io

```
fly launch --no-deploy --copy-config   # after copying fly.toml.example to fly.toml and editing app/region
fly volumes create verity_data --size 1
fly secrets set BASE_URL=https://yourdomain.com EMAIL_PROVIDER=resend EMAIL_API_KEY=... EMAIL_FROM="Verity <codes@yourdomain.com>" VAPID_SUBJECT=mailto:you@yourdomain.com
fly deploy
fly certs add yourdomain.com        # then add the DNS records it prints
```

## Railway / Render

Create a service from this folder (it uses the `Dockerfile`). Add a volume/disk mounted at `/data`.
Add the settings above as environment variables. Set the health check path to `/healthz`.
Keep the service always on (no sleeping on idle): notifications and backups run inside it.

## Any server with Docker

```
docker build -t verity .
docker run -d --name verity --restart unless-stopped -p 8080:8080 -v verity_data:/data --env-file .env verity
```

Put a reverse proxy with HTTPS in front (Caddy is the simplest: `yourdomain.com { reverse_proxy localhost:8080 }`).

## Moving your local data across (optional)

Stop the app, then copy your local `data/` folder onto the server's `/data` disk before the first start.
On a brand-new live site you'd usually start empty instead.

## Backups

- Every day the app writes `/data/backups/app-YYYY-MM-DD.db` and keeps the last 14 (`BACKUP_KEEP`).
  It uses SQLite's online backup, so it's safe while people are using the app. `node scripts/backup.js` makes one now.
- These protect against mistakes and corruption, but they sit on the same disk. Also turn on your host's
  **volume snapshots** (Fly, Railway and Render all offer them), or copy `/data/backups` somewhere else regularly.
- To restore: stop the app, replace `/data/app.db` with a backup file (and delete `app.db-wal` / `app.db-shm`), start it again.
- Keep `/data/auth-secret` and `/data/vapid.json` with your backups. Losing `auth-secret` signs everyone out;
  losing `vapid.json` means everyone has to turn notifications on again. Receipt photos are in `/data/receipts/`.

## After the first deploy

1. Open the site, sign in with your own email, and check the code arrives.
2. Settings → turn on notifications → "Send a test". This is the real-browser push test postponed earlier.
3. Check `/healthz` returns `{"ok":true}`.
