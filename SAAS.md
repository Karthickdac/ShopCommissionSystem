# SaaS operations guide — Shop (business) → Branches

## Domain model

**Each shop is a separate business and can have branches.**

| Domain term | Meaning | Internal storage |
|---|---|---|
| **Shop / business** | Separate business; subscription owner; fully isolated (users, customers, suppliers, products, bills, collections, reports, WhatsApp, branding, plan) | `tenants` row |
| **Branch** | Operating location under a shop; POS, bills, collections, purchases happen at a branch; branch-wise bill numbering | `shops` row (`shops.tenant_id` → business) |
| **Shop admin** | Runs one shop/business; sees all its branches + consolidated reports | user `role=admin`, `tenant_id` set |
| **Branch staff** | Assigned to specific branch(es); cannot access other branches | user with `shop_id` + `accessible_shop_ids` |
| **Platform admin** | Karthick; sees across shops/businesses; separate from shop admins | user `is_platform_admin=true`, env-seeded |

Internal names (`tenant_id`, `shops` table, `maxShops`, `multiShop`) are kept
for pragmatism; API responses alias them (`business`/`shop` = tenant,
`selectedBranchId`, `branches`, `branchesCount`, `maxBranches`,
`features.multiBranch`). Legacy `super_admin`/`superadmin` roles confer **no**
cross-shop access (demoted to shop admin by migration 0002).

Existing data: migration `0002_saas_multitenant` turns each existing shop row
into a separate business with that row as its default/main branch,
grandfathered on Growth/active for 12 months. Users inherit their branch's
business; users/parties/places with NULL shop are assigned to the earliest
branch (audited); `accessible_shop_ids` is cleaned to same-business branches.
Pre-migration checks: back up the DB; ensure every party/place either has a
shop or a shop exists to assign them to; note the current admin username
(it becomes platform admin via `PLATFORM_ADMIN_USERNAME`, or legacy
`ADMIN_USERNAME` fallback, at boot — the existing user is promoted, not
duplicated, so nobody is locked out).

## Signup & lifecycle

- `POST /api/signup` (public, `ALLOW_SIGNUP=false` kill switch, rate-limited
  5/hr/IP + 3/hr/mobile): creates shop/business + main branch + shop admin
  (username = mobile) + 14-day trial (+7-day grace), seeds cities/places,
  bill counters, WhatsApp settings (WhatsApp Web, disabled), print header.
  Auto-login. `POST /api/register` returns 410 → `/signup`.
- Login accepts mobile / email / username (`identifier`, legacy `username`
  still works). Ambiguous username → 401 guidance to use mobile/email.
- Effective status is derived lazily: trial/active past period end →
  `past_due` through grace (full writes, banner) → suspended/read-only.
  Cancelled keeps access until period end. Shop/subscription suspension is
  immediate read-only: GETs, export, billing and password change stay
  available; other mutations return `402 {code:"SUBSCRIPTION_SUSPENDED",
  upgradeUrl:"/billing"}`. Data is never locked out.
- `SAAS_ENFORCEMENT=enforce` (default) | `log` (log/audit violations, allow;
  rollout aid only). Entitlements cache 60s per business, invalidated on
  mutations — **single-instance deployment assumed** (also required for
  WhatsApp Web sockets).

## Plans (approved 2026-12-28: Basic ₹999 / Pro ₹1,999 / Premium ₹2,999; yearly = 10 months)

| Plan | Price | Branches | Users | Bills/mo | WhatsApp/mo | Features |
|---|---|---|---|---|---|---|
| Trial | ₹0, 14 days | 1 | 3 | 300 | 100 | all |
| Basic (`starter`) | ₹999/mo, ₹9,990/yr | 1 | 5 | 1,000 | 500 | POS, bills, collections, WhatsApp bills, PDF |
| Pro (`growth`) | ₹1,999/mo, ₹19,990/yr | 3 | 15 | 5,000 | 3,000 | + multi-branch, staff/labour, vehicles, reports/P&L, OCR |
| Premium (`enterprise`) | ₹2,999/mo, ₹29,990/yr | unlimited | unlimited | unlimited | unlimited | everything + priority support |

Seeded `ON CONFLICT DO NOTHING` (migration + boot); platform admin edits via
`PATCH /api/platform/plans/:code` (prices/limits/features; `null` =
unlimited) and edits are never overwritten by seeding. API responses carry
`pricesArePlaceholders: false` (approved pricing). Razorpay live collection stays off until Karthick adds live keys; test mode only.

Limits: bills/month = distinct sale bills across the shop's branches (IST
calendar month; multi-line bill counts once; idempotent retries and extra
lines on an existing bill are free; collections/supplier payments are never
limit-blocked). WhatsApp/month = accepted queued messages excluding test
sends. Branch/user limits are live counts; downgrades grandfather existing
branches/users and only block new ones. Feature gates: multi-branch
(second branch), WhatsApp Web (settings/connect/enqueue via the shop's QR-paired
WhatsApp Web number; counts toward the monthly cap), PDF reports
(`POST /api/generate-tamil-pdf` report types; POS bill printing not gated),
OCR endpoints.

Consolidated reports: shop admin gets branch-wise reports by selecting a
branch, and consolidated shop reports with `?branch=all` on
`/api/reports/sales`, `/api/reports/collections`, `/api/sales`,
`/api/collections` (branch staff only ever aggregate their assigned
branches). WhatsApp is per shop/business by default: a new branch inherits
the main branch's WhatsApp configuration and print header; the QR session
stays with the branch that paired it, and bills show the branch name.

## Billing (Razorpay, test-ready)

Env: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`.
No SDK (REST Orders API). Mode derives from the `rzp_test_` key prefix.
Unconfigured → honest `501 {configured:false}`; manual activation still
works. Enterprise is manual/contact (400). Secrets never leave the server;
only `keyId` is returned.

- `GET /api/plans` public; `GET /api/billing/subscription` (shop admin).
- `POST /api/billing/checkout {planCode, cycle}` → pending invoice +
  Razorpay order; gateway failure marks the invoice failed, no fake success.
- `POST /api/billing/verify` HMAC `order_id|payment_id`; idempotent.
- `POST /api/billing/webhook` public + CSRF-exempt, HMAC over raw body
  (`X-Razorpay-Signature`); bad signature → 400, no change; unknown valid
  events → 200. Configure the webhook URL
  `https://<host>/api/billing/webhook` with events `payment.captured`,
  `order.paid`, `payment.failed`.
- Test → live: create Razorpay account, use Test Mode keys + test webhook
  first, verify a test payment end-to-end, then swap to live keys/secrets
  and the live webhook. **No real payment has been made by this codebase's
  tests** (fabricated signed payloads only).
- Manual activation: `POST /api/platform/tenants/:id/activate
  {planCode, months, cycle, amountPaise?, note}` — paid invoice + manual
  payment + activation through the same path as Razorpay.

## Platform console API (platform admin only)

`GET /api/platform/overview` (counts by status/plan, MRR paise excluding
trial, yearly/12), `GET /api/platform/tenants?search=` (shops/businesses
with branches/users counts + usage; aliases `businesses`/`shops`),
`GET /api/platform/tenants/:id`, `POST .../suspend|reactivate|extend-trial|
change-plan|activate`, `GET|PATCH /api/platform/plans/:code`,
`GET /api/platform/audit`. Shop admin: `GET|PATCH /api/tenant/profile`,
`GET /api/tenant/onboarding`, `GET /api/tenant/audit`,
`GET /api/tenant/export` (XLSX: Customers, Sales, Collections, Purchases,
SupplierPayments — own shop only, allowed while suspended).

Platform support access to a shop's data requires explicitly selecting a
branch (`POST /api/select-shop`); selection and mutations are audited.
Business routes without a selected branch return
`400 {code:"SELECT_TENANT_SHOP"}` for the platform admin.

## Backup, export, secrets

- Per-shop export: `GET /api/tenant/export` (above). Full backup: `pg_dump`
  on a schedule (see DEPLOY.md) — one database holds all shops, so treat
  backups as containing every customer's data.
- Rotate `SESSION_SECRET`, `ENCRYPTION_KEY` (invalidates stored WhatsApp
  sessions/tokens — re-pair QR), platform admin password (remove seed
  password from env after first boot), and Razorpay secrets on any exposure.
- Object storage keys for new files are `tenants/<id>/shops/<branchId>/…`
  prefixed; signed URLs for older keys keep working.
