# MandiPro — Commission Market PRO

POS & commission system for all market trades — fish, fruit, vegetable, flower and general commission agents & traders.

A multi-shop point-of-sale and ledger system for commission agents and
traders in every market — fish, fruit, vegetable, flower, coconut/arecanut,
banana, onion/potato, grains/pulses, jaggery and general wholesale. Each
shop picks its trade type at signup; product masters (Tamil/English), units
(kg, box, crate, bag, dozen, piece, bundle, quintal), charge heads and
labour work types are seeded from that trade's template:
tile-based POS billing, supplier (party) purchases with commission, customer
credit balances and collections, supplier payments, and daily/period reports —
with a Tamil/English interface designed for mobile use in the market.

## What it does

- **Tile-based POS** — tap product tiles to build a customer bill fast;
  cash sales and credit sales, bill numbers, print/PDF bills.
- **Customers & credit ledger** — customer master (place, mobile, credit
  limit, optional photo/Aadhaar details), opening balances, collections
  (cash/UPI/bank), and a running balance per customer (see *Balance model*).
- **Suppliers (parties) & purchases** — purchase vouchers and purchase bills
  per supplier, with commission and market charges deducted to a net payable
  (see *Commission model*), plus supplier payments and outstanding balances.
- **Products ("inventory")** — a product price list (Tamil/English name,
  price per kg/unit) used by the POS tiles. Note: this is a **price list,
  not a stock/inventory ledger** — quantities bought and sold are recorded
  on purchases/sales, but there is no live stock-on-hand tracking.
- **Reports** — sales, collections, customer-wise, party-wise, net-balance
  and accounting reports, with PDF/print output (Tamil fonts included).
- **Multi-shop, role-based access** — shops are isolated; users belong to a
  shop with a role (see *Roles*). A super admin can switch between shops.
- **WhatsApp notifications (optional)** — sale/consolidated bills, collection
  receipts, customer balance reminders, supplier/commission bills, supplier
  payment reminders and a daily summary, in Tamil/English templates.
  **Recommended:** connect the shop's own business WhatsApp by QR scan in
  *Settings → WhatsApp* (WhatsApp Web linked device, Baileys — no Chromium,
  queued and paced (default 5s gap, 200/day cap) for low-volume
  transactional use only — **no bulk/marketing sending**. Without a
  connected/configured provider no messages are sent (honest queued/skipped
  log in settings, never fake success).
- **OCR entry (optional)** — photograph a sales/purchase sheet and parse it
  with Anthropic Claude (`ANTHROPIC_API_KEY` required).
- **Bank-statement import** — parse statement files and match credits to
  customer collections.
- **Tamil / English UI** throughout, mobile-first.

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | React 18 + TypeScript + Vite, Tailwind CSS + shadcn/ui (Radix), wouter routing, TanStack Query |
| Backend | Node.js 20+ (22 recommended) + Express 4, Passport local auth, server-side sessions |
| Database | PostgreSQL via Drizzle ORM (`postgres` driver); money stored as `numeric` |
| PDFs/images | jsPDF/pdfmake (+ optional Puppeteer/Chromium), sharp for bill images |

## Quick start (fresh install)

Prerequisites: Node.js 22 (20+ works), npm, and a PostgreSQL database
(local, or managed — Neon/Render/Railway/Supabase).

```bash
# 1. Install dependencies (exact versions from the lockfile)
npm ci

# 2. Configure environment
cp .env.example .env
#    Edit .env: set DATABASE_URL, SESSION_SECRET, ENCRYPTION_KEY, and the
#    platform-admin seed PLATFORM_ADMIN_USERNAME / PLATFORM_ADMIN_PASSWORD.
#    See .env.example for every variable.

# 3. Create the database schema
npm run db:migrate        # apply committed migrations (production-safe)
#    …or, for a brand-new throwaway dev database only:
# npm run db:push         # push schema directly, no migration history

# 4a. Development (hot-reload server + Vite middleware, one port)
npm run dev               # http://localhost:5000

# 4b. Production (single supported path: build once, run the bundle)
npm run build             # -> dist/index.js (server) + dist/public/ (frontend)
npm start                 # node dist/index.js — serves API + frontend
```

This is a multi-tenant SaaS: **each shop is a separate business and can
have branches** (see [SAAS.md](SAAS.md)). On first boot against an empty
database the server seeds plans and the **platform admin** from
`PLATFORM_ADMIN_USERNAME` / `PLATFORM_ADMIN_PASSWORD` (legacy
`ADMIN_USERNAME` / `ADMIN_PASSWORD` accepted as fallback) — no shop/branch
is created. **There is no default/built-in admin password.** Businesses
self-serve via signup (shop/business + main branch + 14-day trial). Remove
the seed password from the environment after first boot. A demo shop is
seeded only with explicit `SEED_DEMO_TENANT=true`.

> Production always runs the built bundle in `dist/` (`npm start` =
> `node dist/index.js`, serving `dist/public/`). Never run the TypeScript
> source with `tsx` in production, and ignore any old `server/public/`
> build output — it is stale and git-ignored.

Verify a running instance end-to-end (health, auth lockdown, money flows):

```bash
BASE_URL=http://localhost:5000 ADMIN_USERNAME=admin ADMIN_PASSWORD='…' \
  node scripts/smoke-test.mjs
```

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Development server (`tsx server/index.ts`, Vite middleware) |
| `npm run build` | Production build: Vite frontend → `dist/public/`, esbuild server → `dist/index.js` |
| `npm start` | Production server: `node dist/index.js` (build first) |
| `npm run check` | TypeScript typecheck (`tsc --noEmit`) |
| `npm test` | Test suite (unit/integration; needs `DATABASE_URL` for integration tests) |
| `npm run db:generate` | Generate a Drizzle migration from `shared/schema.ts` into `migrations/` |
| `npm run db:migrate` | Apply committed migrations (use this in production) |
| `npm run db:push` | Push schema directly to the DB (dev/throwaway databases only) |
| `node scripts/smoke-test.mjs` | Black-box API smoke test against a running server (see above) |

## Architecture

```
client/    React SPA (Vite). Pages + tile POS components, Tamil/English
           language context, TanStack Query against /api/*.
server/    Express API. Auth (Passport + sessions), routes, storage layer
           generation, object storage (local disk or S3/R2).
shared/    Drizzle schema (single source of truth for tables) + RBAC
           permission definitions shared by client and server.
migrations/  Committed SQL migrations generated by drizzle-kit.
scripts/   Operational scripts (smoke test).
```

One Node process serves both the API (`/api/*`) and the built frontend
(`dist/public/`). It is a long-lived server with session cookies — deploy it
as a **single instance** on Render, Railway, or a VPS (see
[DEPLOY.md](DEPLOY.md)). It is **not** shaped for serverless platforms such
as Vercel without significant rework.

Key tables: `tenants` (shop/business), `shops` (branches), `users`,
`plans`, `subscriptions`, `usage_counters`, `billing_invoices`,
`billing_payments`, `audit_log`, `cities`, `places`, `parties` (suppliers),
`customers`, `customer_opening_balances`, `products`, `purchase_vouchers`,
`purchases`, `sales`, `collections`, `supplier_payments`, `bill_counters`,
`bank_statement_transactions`, `whatsapp_settings`, `whatsapp_templates`,
`whatsapp_web_sessions` (encrypted linked-device session), and
`whatsapp_message_log` (send queue + log).

## Roles

| Role | Scope |
|---|---|
| Platform admin (`is_platform_admin`) | Across shops/businesses; support access only via explicitly selecting a branch (audited) |
| `admin` (shop admin) | Full access within their shop/business, all its branches + consolidated reports, incl. user management |
| `manager` | Branch operations and reporting |
| `accountant` | Purchases, collections, payments, reports |
| `cashier` | POS sales and collections at assigned branch(es) |
| `salesman` | Sales and customer handling at assigned branch(es) |

Legacy `superadmin` / `super_admin` roles confer no cross-shop access.

Permissions are defined in `shared/rbac.ts` / `shared/permissions.ts` and
enforced server-side per route and per shop; the UI hides what a role
cannot do, but the API is the authority.

## Commission model (supplier purchases)

For each purchase line the server — never the client — computes:

```
total        = quantity × price
commission   = total × commissionPercent%        (default 10%)
netAmount    = total − commission − marketFee − transport
               − iceCharges − boxCharges
```

`commissionPercent` is the percentage; `commission` is the resulting rupee
amount. Example: ₹1,000 of goods at 10% commission with ₹85 total charges
(market fee + transport + ice + box) → commission ₹100, **net payable to
the supplier ₹815**. Supplier outstanding = Σ purchase `netAmount`
− Σ supplier payments.

## Balance model (customer credit ledger)

Customer balances are **ledger-derived**, not a stored running total that
can drift:

```
balance = openingBalance + Σ sales.total − Σ collections.amount
```

The opening balance is recorded per branch in `customer_opening_balances`
when the customer is created. Every sale increases what the customer owes;
every collection reduces it. Sale/collection creation is transactional and
idempotent (safe to retry), so the ledger, reports, and bill balances
always agree.

## Configuration

All configuration is via environment variables — see
[.env.example](.env.example) for the complete, commented list
(`DATABASE_URL`, `SESSION_SECRET`, `ENCRYPTION_KEY`, platform-admin seed,
`ALLOW_SIGNUP`, `SAAS_ENFORCEMENT`, `RAZORPAY_*`, `TRUST_PROXY`, optional
[SAAS.md](SAAS.md).
WhatsApp Web needs no env keys — pairing is done by QR scan in the app —
but it requires a **single long-lived server instance** (not serverless,
not multi-instance) so one socket owns each branch's session.
Secrets live only in the host's environment, never in this repo.

## Deployment

See [DEPLOY.md](DEPLOY.md): Render (`render.yaml` blueprint), Railway
(`Procfile`), Docker (`Dockerfile`), and VPS + PM2 (`ecosystem.config.cjs`,
`setup-vps.sh`) paths, managed Postgres, migrations, backups, and the
existing-data migration checklist.
