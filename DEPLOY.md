# Fish Market PRO — Deployment Guide

One production path everywhere: **`npm run build` → `npm start`**
(`node dist/index.js`, serving the API and `dist/public/` frontend from a
single Node process). No `tsx` in production, no `server/public/` build.

Pick one host:

| Path | Best for | Config in repo |
|---|---|---|
| [Render](#1-render-recommended-simplest) | Simplest managed deploy + Postgres | `render.yaml` |
| [Railway](#2-railway) | Managed deploy + Postgres | `Procfile` |
| [Docker](#3-docker-any-host) | Any container host / self-host | `Dockerfile` |
| [VPS + PM2](#4-vps--pm2-self-hosted) | Cheapest full control (e.g. Hostinger) | `ecosystem.config.cjs`, `setup-vps.sh` |

> **Not Vercel/serverless:** this is a long-lived Express server with
> session cookies, PDF/image generation, large request bodies, and
> WhatsApp Web linked-device sockets. Run **exactly one instance**
> (`numInstances: 1`): two instances would fight over each shop's
> WhatsApp session and can corrupt it.

---

## ⚠️ Before you deploy: rotate exposed secrets

This repository is **public**, and its history previously contained
real-looking credentials and defaults (login passwords in docs, a WhatsApp
instance ID, hardcoded secret fallbacks in code). Treat **everything that
was ever committed as exposed**, even though the current tree is cleaned:

1. **Change every user password** that ever appeared in the repo/docs
   (super admin and shop users) — in the live app and anywhere reused.
2. **Rotate the MTech WhatsApp access token** (and instance credentials if
   MTech allows) in the MTech dashboard; put only the new values in the
   host's environment.
3. Generate **fresh `SESSION_SECRET` and `ENCRYPTION_KEY`** for the new
   deployment (commands below). Note: rotating `ENCRYPTION_KEY` makes
   previously encrypted per-shop WhatsApp tokens unreadable — re-enter
   them in WhatsApp settings after rotating.
4. Rotate the **database password** if it was ever shared/committed.
5. Never commit `.env`, SQL dumps, or deployment tarballs — `.gitignore`
   covers them; keep it that way. History rewriting does not un-expose
   secrets that were public; rotation is the fix.

Generate a secret:

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

## Environment checklist (all hosts)

Full annotated list: [`.env.example`](.env.example). Required in production:

- [ ] `DATABASE_URL` — managed Postgres (below); add `?sslmode=require` if the provider requires TLS
- [ ] `SESSION_SECRET` — fresh long random value; server refuses to boot in production without it
- [ ] `ENCRYPTION_KEY` — fresh long random value; same boot requirement
- [ ] `NODE_ENV=production`
- [ ] `TRUST_PROXY=true` — behind Render/Railway/Nginx/Caddy HTTPS
- [ ] First boot only: `ADMIN_USERNAME`, `ADMIN_PASSWORD` (strong, temporary), `ADMIN_NAME`, `SHOP_NAME` — then log in, change the password, and **remove `ADMIN_PASSWORD`** from the environment
- [ ] `PORT` — only on VPS/Docker; Render/Railway inject it (do not set it there)

Optional:

- [ ] WhatsApp (recommended): no env keys — after deploy, shop admin opens
  *Settings → WhatsApp*, taps **Connect WhatsApp**, and scans the QR with
  the business WhatsApp (Settings → Linked devices → Link a device).
  Advanced alternative: `MTECH_INSTANCE_ID`, `MTECH_ACCESS_TOKEN`,
  `MTECH_API_URL` (note: there is no `MTECH_API_KEY`). Without a
  connected/configured provider, WhatsApp messages are not sent; the rest
  of the app works.
- [ ] OCR: `ANTHROPIC_API_KEY` (without it, OCR endpoints error; rest works)
- [ ] File storage: `UPLOAD_DIR` (local disk, VPS/Docker volume) **or**
  `S3_BUCKET` + `S3_REGION`/`S3_ENDPOINT`/`S3_ACCESS_KEY_ID`/
  `S3_SECRET_ACCESS_KEY`/`S3_PUBLIC_BASE_URL` (S3/R2 — required on
  Render/Railway, whose filesystems are ephemeral)

## Database: managed Postgres + migrations

Use managed Postgres where possible (Render Postgres, Railway Postgres,
Neon, Supabase) — automated backups, TLS, no patching. Self-hosted
Postgres on the VPS works too (see `setup-vps.sh`), but then backups
(below) are entirely on you.

Schema changes ship as **committed Drizzle migrations** in `migrations/`:

```bash
npm run db:generate   # after changing shared/schema.ts (commit the SQL)
npm run db:migrate    # apply migrations — run once per deploy, before/with start
```

`npm run db:push` (direct schema push, no history) is for throwaway local
dev databases only — never against production data.

First deploy sequence on any host:

1. Provision Postgres, set env vars (checklist above).
2. Build: `npm ci && npm run build`
3. Migrate: `npm run db:migrate`
4. Start: `npm start`
5. Verify: `curl https://your-domain/api/health` → `200`, then run the
   smoke test (below) and log in as the seeded admin.

### Health check

`GET /api/health` returns `200` when the server is up (and checks the
database). Point Render's `healthCheckPath`, Docker's `HEALTHCHECK`
(already in the `Dockerfile`), and any uptime monitor at it.

### HTTPS and secure cookies

Serve the app **only over HTTPS** in production (Render/Railway provide it;
on a VPS put Nginx/Caddy + Let's Encrypt in front). With
`NODE_ENV=production` + `TRUST_PROXY=true` behind that HTTPS proxy, session
cookies are `Secure` + `HttpOnly` + `SameSite`. Do not expose the raw app
port publicly on a VPS — firewall it and proxy 443 → app port.

### Smoke test after every deploy

```bash
BASE_URL=https://your-domain \
ADMIN_USERNAME=<admin> ADMIN_PASSWORD='<password>' \
node scripts/smoke-test.mjs
```

Checks health, unauthenticated-request lockdown (401s), that registration
cannot create a super admin, login response hygiene, and the full money
flow (customer + opening balance → purchase with commission → sale →
collection → supplier payment → balance reconciliation → idempotent retry).
Exits non-zero on any failure. Run it against a staging/fresh database
where possible — it creates clearly-named smoke-test records.

---

## 1. Render (recommended, simplest)

`render.yaml` is a Blueprint: one web service + one Postgres database,
health check on `/api/health`, secrets as `sync: false` (prompted, never in
git), `SESSION_SECRET`/`ENCRYPTION_KEY` auto-generated.

1. Render Dashboard → **New → Blueprint** → connect this repo.
2. Fill in the prompted values: `ADMIN_USERNAME`, `ADMIN_PASSWORD`,
   `ADMIN_NAME`, `SHOP_NAME`, and optionally MTech/Anthropic/S3 values.
   (`DATABASE_URL` is wired from the Blueprint database automatically.)
3. First deploy builds with `npm ci && npm run build`, starts `npm start`.
4. Run migrations once from the Render **Shell** (or a one-off job):
   `npm run db:migrate`, then restart the service.
5. Verify `/api/health`, log in, change the admin password, delete
   `ADMIN_PASSWORD` from the service env.
6. Custom domain: service → Settings → Custom Domains (HTTPS automatic).

Notes: keep **1 instance** (sessions). Filesystem is ephemeral — configure
S3/R2 for bill images. Free-tier services sleep; use a paid instance for a
shop that bills all day.

## 2. Railway

`Procfile` (`web: npm start`) is picked up automatically.

1. Railway → **New Project → Deploy from GitHub repo** → this repo.
2. **Add → Database → PostgreSQL**; reference its `DATABASE_URL` in the
   service variables (`${{Postgres.DATABASE_URL}}`).
3. Set the env checklist variables on the service (`TRUST_PROXY=true`;
   Railway injects `PORT` — do not set it). Build command:
   `npm ci && npm run build` (Nixpacks default `npm run build` also works
   if install runs first); start command `npm start`.
4. Run `npm run db:migrate` once via `railway run npm run db:migrate`
   (Railway CLI) or a one-off shell, then redeploy/restart.
5. Generate a domain (Settings → Networking) or attach a custom domain;
   HTTPS is automatic. Verify health + smoke test; remove
   `ADMIN_PASSWORD` after first login.

Notes: 1 replica only. Ephemeral filesystem — use S3/R2 for uploads.

## 3. Docker (any host)

```bash
docker build -t fish-market-pro .
docker run -d --name fish-market-pro \
  --env-file .env \
  -p 5000:5000 \
  -v fish-uploads:/app/uploads \
  fish-market-pro
```

The image (`node:22-slim`, non-root `node` user) builds the app, prunes to
production dependencies, exposes `PORT` (default 5000), and health-checks
`/api/health`. Run `npm run db:migrate` against your `DATABASE_URL` before
first start (from your machine or `docker run --rm --env-file .env
fish-market-pro node -e …` style one-off using the repo checkout).
Put a TLS-terminating reverse proxy in front; set `TRUST_PROXY=true`.

## 4. VPS + PM2 (self-hosted)

For a small Ubuntu VPS (the original Hostinger setup), with Postgres either
managed (preferred) or on the same box.

```bash
# One-time server prep (Node 22, PostgreSQL, PM2, app/log dirs, firewall):
# review setup-vps.sh first — it generates DB credentials into a root-only
# file and prints next steps. It does NOT contain any preset passwords.
sudo bash setup-vps.sh

# Deploy the app (git clone is preferred over tarballs):
sudo mkdir -p /var/www/fish-market-pro
git clone <repo-url> /var/www/fish-market-pro
cd /var/www/fish-market-pro
cp .env.example .env        # fill in real values; chmod 600 .env
npm ci
npm run build
npm run db:migrate
mkdir -p logs uploads
pm2 start ecosystem.config.cjs
pm2 save && pm2 startup     # restart on reboot
curl http://localhost:5000/api/health
```

Then put Nginx (or Caddy) in front with a domain + Let's Encrypt, proxying
443 → `127.0.0.1:5000` (or your `PORT`), set `TRUST_PROXY=true`, and
firewall the app port so only the proxy can reach it:

```nginx
server {
    listen 443 ssl;
    server_name your-domain.example;
    # ssl_certificate ... (certbot manages this)
    client_max_body_size 50m;   # OCR/Aadhaar photo uploads
    location / {
        proxy_pass http://127.0.0.1:5000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Updates:

```bash
cd /var/www/fish-market-pro
git pull
npm ci && npm run build
npm run db:migrate
pm2 restart fish-market-pro
```

PM2 basics: `pm2 status`, `pm2 logs fish-market-pro`, `pm2 restart
fish-market-pro`. Keep **1 instance** (fork mode in
`ecosystem.config.cjs`) until sessions move to Postgres/Redis.

> Never serve database dumps or source tarballs from the app. There are no
> `/download/*` routes; move data with `scp`/backups (below), not HTTP.

---

## Backups & restore

Managed Postgres (Render/Railway/Neon) includes automated backups — enable
them and check the retention window. Regardless of host, keep your own
logical backups too:

```bash
# Backup (custom format, compressed; safe to run while the app is up)
pg_dump "$DATABASE_URL" -Fc -f "fishmarket-$(date +%F-%H%M).dump"

# Restore into an empty database
pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" fishmarket-YYYY-MM-DD-HHMM.dump

# Plain-SQL alternative
pg_dump "$DATABASE_URL" > fishmarket-$(date +%F).sql
psql "$DATABASE_URL" -f fishmarket-YYYY-MM-DD.sql
```

Schedule (VPS example — daily 02:30, keep 14 days, copy off-box):

```cron
30 2 * * *  pg_dump "$DATABASE_URL" -Fc -f /var/backups/fishmarket/fishmarket-$(date +\%F).dump && find /var/backups/fishmarket -name '*.dump' -mtime +14 -delete
```

Put `DATABASE_URL` in the crontab environment or a root-only env file —
never in a world-readable script. **Test a restore** into a scratch
database before you need it, and store backups off the same machine
(S3/R2/another host). Backups contain customer/Aadhaar/bank data: encrypt
at rest and restrict access.

## Migrating existing data (old Replit/VPS database)

If there is a live database from the old deployment, do **not** just point
the new code at it. Reconcile first, on a copy:

1. **Back up** the old DB (`pg_dump -Fc`, above) and restore it to a
   staging database. Run all steps below there first.
2. **Schema reconciliation** — the old DB may still have columns the
   current schema dropped (notably `customers.current_balance`) and lack
   newer tables/columns. Diff with
   `psql -c '\d customers'` (etc.) against `shared/schema.ts`, then apply
   `npm run db:migrate` and fix any drift the migration flags. Do not use
   `db:push` against real data.
3. **`current_balance` drift** — balances are now ledger-derived
   (opening + sales − collections). For each customer, seed
   `customer_opening_balances.opening_balance` so the ledger reproduces
   the old balance at cut-over:
   `opening = old_current_balance − Σsales + Σcollections`
   (computed at the cut-over moment, per shop). Spot-check the top
   balances against the old app/reports before go-live; investigate any
   customer whose old stored balance disagrees with their old ledger —
   that indicates historical partial writes/duplicates to clean up.
4. **Parties/places `shop_id` backfill** — suppliers (`parties`) and
   `places` historically had no `shop_id` (shared across shops). If the
   current schema scopes them per shop, backfill each row's `shop_id`
   from the shop that actually uses it (infer from purchases/sales/
   customers referencing it); rows used by multiple shops must be
   duplicated per shop and references re-pointed. Verify counts before
   and after.
5. **Plaintext passwords → force reset** — users created through the old
   admin flow may have plaintext passwords stored. Identify accounts whose
   stored password is not a recognised hash, invalidate them, and force a
   password reset (admin sets a temporary password per user; users change
   it on first login). Assume those passwords are compromised (public
   repo + plaintext storage) and tell users not to reuse them elsewhere.
6. **WhatsApp credentials** — re-enter MTech instance/token (rotated, see
   above) rather than migrating old encrypted values, especially if
   `ENCRYPTION_KEY` changed. WhatsApp Web sessions likewise cannot survive
   an `ENCRYPTION_KEY` change: disconnect and scan QR again.
7. **Cut over** during a quiet window: freeze entry in the old app, final
   dump → migrate → reconcile balances → smoke test → switch DNS/env.
   Keep the old DB read-only for a few weeks as the fallback record.

## WhatsApp: Web QR pairing (recommended) or MTech

**WhatsApp Web (default):** the shop admin connects the shop's own business
WhatsApp by QR scan in *Settings → WhatsApp* (Baileys linked-device library;
no Chromium, no API keys, no per-message charges). The session is stored
AES-256-GCM encrypted in Postgres (`whatsapp_web_sessions`) and reconnects
after restarts without re-scanning. Activities (sale/consolidated bill,
collection receipt, customer reminder, supplier/commission bill, supplier
payment reminder, daily summary) are toggled per shop; sends are queued in
`whatsapp_message_log` and paced (default 5s gap, 200/day cap).

Rules that keep the number safe: transactional messages only to known
customers/suppliers, **no bulk/marketing**, dedicated business number
preferred, one app instance only. WhatsApp can restrict/ban numbers that
send bulk/automated marketing; for high volume use the official WhatsApp
Business Platform. To rotate/unlink: *Settings → WhatsApp → Disconnect*
(unlinks device + deletes saved session), or remove the linked device on
the phone, then scan again.

**MTech (advanced alternative):** per-shop instance/token in WhatsApp
settings or `MTECH_*` env; same queue, toggles and pacing apply.

## PDF generation: Puppeteer vs jsPDF

Bills/reports render with **jsPDF/pdfmake** by default — no browser needed,
works on every host above, Tamil fonts embedded. **Puppeteer/Chromium**
HTML-to-PDF is optional and heavier: it needs Chromium system libraries
(not in the slim Docker image; the Dockerfile skips the Chromium download)
and more RAM. Only enable it if a specific template needs it: install
Chromium + deps on the host (or extend the Dockerfile), set
`PUPPETEER_EXECUTABLE_PATH` if using a distro Chromium, and verify Tamil
output on the real host. If Chromium is missing, the app must fall back to
the jsPDF path rather than failing the bill.

## File storage: local disk vs S3/R2

Bill images and uploads go to **local disk** (`UPLOAD_DIR`, default
`./uploads`) or **S3-compatible object storage** when `S3_BUCKET` is set
(AWS S3, Cloudflare R2 — set `S3_ENDPOINT` for R2). Local disk is fine on a
VPS or a Docker volume. On Render/Railway the filesystem is wiped on every
deploy/restart, so **S3/R2 is required there** or generated bill images
will disappear. The old Replit object-storage sidecar does not exist
outside Replit — do not rely on it. Customer Aadhaar/profile photos are
stored in the database; treat DB backups accordingly.

## Troubleshooting

- **Boot fails mentioning `SESSION_SECRET`/`ENCRYPTION_KEY`** — set them;
  production intentionally has no fallback defaults.
- **`DATABASE_URL` connection errors** — check the provider requires
  `?sslmode=require`; from a VPS, check Postgres is listening and the
  firewall allows it; test with `psql "$DATABASE_URL" -c 'select 1'`.
- **Login loops / cookie not sticking** — HTTPS + `TRUST_PROXY=true` must
  match your proxy setup; don't mix `http://` and `https://` origins.
- **WhatsApp not sending** — check *Settings → WhatsApp*: provider enabled,
  WhatsApp Web status Connected (or MTech configured), the activity toggle
  on, and the recent-messages log (queued/failed with reason). Queued
  messages send automatically once connected, paced by the gap/daily cap.
- **WhatsApp QR won't pair / keeps disconnecting** — ensure only ONE app
  instance is running; on the phone, remove stale linked devices
  (WhatsApp → Settings → Linked devices) and scan again; check the number
  is not passkey-locked or restricted. Disconnect in settings wipes the
  saved session for a clean re-pair.
- **OCR errors** — `ANTHROPIC_API_KEY` missing/invalid, or image too large.
- **Port in use (VPS)** — another app owns `PORT`; change it in `.env` and
  the proxy target together.


## SaaS: shops/businesses with branches

Each shop is a separate business (subscription owner) with branches
(operating locations). Full guide: [SAAS.md](SAAS.md) — domain mapping
(`tenants`=shop/business, `shops`=branch), signup/trial lifecycle, plan
limits (branches/users/bills/WhatsApp; prices are placeholders until
confirmed), Razorpay test→live steps + webhook, manual activation,
platform console, per-shop export, and secret rotation.

Deploy notes: set `PLATFORM_ADMIN_USERNAME/PASSWORD` (legacy `ADMIN_*`
fallback), `ALLOW_SIGNUP`, `SAAS_ENFORCEMENT=enforce`, and `RAZORPAY_*`
(test keys first). Run migration `0002_saas_multitenant` with a backup
taken first; existing shops become businesses with a main branch,
grandfathered Growth/active for 12 months. Exactly one instance
(WhatsApp Web sockets + entitlement cache).
