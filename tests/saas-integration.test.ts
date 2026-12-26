// SaaS integration tests against a RUNNING server + throwaway Postgres.
// Skipped unless SAAS_TEST_BASE_URL is set. Example (fresh DB):
//   createdb saas_test && DATABASE_URL=...saas_test npm run db:migrate
//   DATABASE_URL=...saas_test ADMIN_USERNAME=admin ADMIN_PASSWORD=... \
//     PORT=5066 COOKIE_SECURE=false npx tsx server/index.ts &
//   SAAS_TEST_BASE_URL=http://127.0.0.1:5066 \
//   SAAS_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:55433/saas_test \
//   PLATFORM_TEST_USERNAME=admin PLATFORM_TEST_PASSWORD=... npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

const BASE = process.env.SAAS_TEST_BASE_URL;
const DB_URL = process.env.SAAS_TEST_DATABASE_URL;
const skip = !BASE;

async function req(method: string, path: string, opts: any = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(opts.body !== undefined || opts.raw ? { "Content-Type": "application/json", Origin: BASE } : {}),
      ...(opts.cookie ? { Cookie: opts.cookie } : {}),
      ...(opts.headers || {}),
    },
    body: opts.raw ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    redirect: "manual",
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* binary */ }
  return {
    status: res.status, json, text,
    cookie: (res.headers.getSetCookie?.() || []).map((c: string) => c.split(";")[0]).join("; "),
  };
}
const suffix = Date.now().toString(36);
const mob = (p: string) => p + String(Math.floor(1000000 + Math.random() * 8999999));

test("SaaS: platform + two shops/businesses, branch isolation, limits, suspension, billing", { skip }, async () => {
  const plat = await req("POST", "/api/login", {
    body: {
      username: process.env.PLATFORM_TEST_USERNAME || "admin",
      password: process.env.PLATFORM_TEST_PASSWORD || "platform-admin-pass-123",
    },
  });
  assert.equal(plat.status, 200);
  assert.equal(plat.json.isPlatformAdmin, true);
  const pc = plat.cookie;

  assert.equal((await req("GET", "/api/shops")).status, 401);
  assert.equal((await req("POST", "/api/register", { body: { role: "super_admin" } })).status, 410);
  const plans = await req("GET", "/api/plans");
  assert.equal(plans.json.plans.length, 4);
  assert.equal(plans.json.pricesArePlaceholders, true);

  const mobA = mob("981"), mobB = mob("982");
  const a = await req("POST", "/api/signup", { body: {
    businessName: `Alpha ${suffix}`, ownerName: "Alpha Owner", mobile: mobA,
    email: `alpha${suffix}@example.com`, password: "alpha-pass-123",
    role: "super_admin", isPlatformAdmin: true,
  }});
  assert.equal(a.status, 201);
  assert.equal(a.json.isPlatformAdmin, false);
  assert.equal(a.json.subscription.effectiveStatus, "trial");
  const b = await req("POST", "/api/signup", { body: {
    businessName: `Beta ${suffix}`, ownerName: "Beta Owner", mobile: mobB,
    email: `beta${suffix}@example.com`, password: "beta-pass-123",
  }});
  assert.equal(b.status, 201);
  const ac = a.cookie, bc = b.cookie;
  const shopA = a.json.selectedShopId, tenantA = a.json.tenant.id, tenantB = b.json.tenant.id;

  const party = await req("POST", "/api/parties", { cookie: ac, body: { name: "Supplier A", mobile: "9000000011" } });
  const product = await req("POST", "/api/products", { cookie: ac, body: { tamilName: "Fish", englishName: "Fish", price: "100", unit: "kg" } });
  const customer = await req("POST", "/api/customers", { cookie: ac, body: { name: "Customer A", mobile: "9000000012", openingBalance: "500" } });
  assert.equal(customer.status, 201);

  // Cross-tenant isolation.
  const bCustomers = await req("GET", "/api/customers", { cookie: bc });
  assert.ok(!bCustomers.json.some((c: any) => c.id === customer.json.id));
  assert.equal((await req("GET", `/api/shops/${shopA}`, { cookie: bc })).status, 404);
  assert.equal((await req("GET", `/api/customers?shopId=${shopA}`, { cookie: bc })).status, 403);
  assert.equal((await req("GET", `/api/whatsapp/settings/${shopA}`, { cookie: bc })).status, 403);
  assert.equal((await req("GET", "/api/platform/tenants", { cookie: ac })).status, 403);

  // Multi-line bill counts once; idempotent retry free.
  const saleBody = {
    customerId: customer.json.id, partyId: party.json.id, productId: product.json.id,
    quantity: "5", price: "120", saleDate: new Date().toISOString(), billNo: `BILL-${suffix}`,
  };
  const s1 = await req("POST", "/api/sales", { cookie: ac, body: saleBody, headers: { "Idempotency-Key": `s-${suffix}-1` } });
  assert.equal(s1.status, 201);
  await req("POST", "/api/sales", { cookie: ac, body: { ...saleBody, quantity: "1" }, headers: { "Idempotency-Key": `s-${suffix}-2` } });
  const retry = await req("POST", "/api/sales", { cookie: ac, body: saleBody, headers: { "Idempotency-Key": `s-${suffix}-1` } });
  assert.equal(retry.json.id, s1.json.id);
  const me = await req("GET", "/api/user", { cookie: ac });
  assert.equal(me.json.usage.bills, 1);

  // Trial shop limit, then manual activation lifts it.
  const second = await req("POST", "/api/shops", { cookie: ac, body: { name: "Branch", tamilName: "Branch", address: "x" } });
  assert.ok([402, 403].includes(second.status));
  const act = await req("POST", `/api/platform/tenants/${tenantA}/activate`, {
    cookie: pc, body: { planCode: "growth", months: 1 },
  });
  assert.equal(act.status, 200);
  assert.equal(act.json.plan.code, "growth");
  const branch2 = await req("POST", "/api/shops", { cookie: ac, body: { name: "Branch", tamilName: "Branch", address: "x" } });
  assert.equal(branch2.status, 201);
  // Domain aliases in payload.
  const me2 = await req("GET", "/api/user", { cookie: ac });
  assert.equal(me2.json.business.id, tenantA);
  assert.equal(me2.json.selectedBranchId, shopA);
  assert.equal(me2.json.limits.maxBranches, 3);
  assert.equal(me2.json.features.multiBranch, true);
  assert.equal(me2.json.usage.branchesCount, 2);
  // Consolidated shop report across branches (shop admin).
  const consolidated = await req("GET", "/api/reports/sales?branch=all", { cookie: ac });
  assert.equal(consolidated.status, 200);
  assert.ok(consolidated.json.some((x: any) => x.shopId === shopA));
  // Branch staff assigned to main branch cannot access branch 2.
  const cashier = await req("POST", "/api/users", { cookie: ac, body: {
    username: `cashier${suffix}`, password: "cashier-pass-1", role: "cashier", shopId: shopA,
  }});
  assert.equal(cashier.status, 201);
  const cashierLogin = await req("POST", "/api/login", { body: {
    username: `cashier${suffix}`, password: "cashier-pass-1",
  }});
  assert.equal(cashierLogin.status, 200);
  const cc = cashierLogin.cookie;
  assert.equal((await req("GET", `/api/customers?shopId=${branch2.json.id}`, { cookie: cc })).status, 403);
  assert.equal((await req("POST", "/api/select-shop", { cookie: cc, body: { shopId: branch2.json.id } })).status, 403);
  const cashierShops = await req("GET", "/api/shops", { cookie: cc });
  assert.deepEqual(cashierShops.json.map((x: any) => x.id), [shopA]);

  // Suspension: read-only, export + billing still work.
  await req("POST", `/api/platform/tenants/${tenantB}/suspend`, { cookie: pc, body: { reason: "test" } });
  assert.equal((await req("GET", "/api/customers", { cookie: bc })).status, 200);
  const blocked = await req("POST", "/api/customers", { cookie: bc, body: { name: "Nope" } });
  assert.equal(blocked.status, 402);
  assert.equal(blocked.json.code, "SUBSCRIPTION_SUSPENDED");
  assert.equal((await req("GET", "/api/tenant/export", { cookie: bc })).status, 200);
  assert.equal((await req("GET", "/api/billing/subscription", { cookie: bc })).status, 200);
  await req("POST", `/api/platform/tenants/${tenantB}/reactivate`, { cookie: pc, body: {} });

  // Razorpay webhook with fabricated signed payload (needs test secrets in
  // server env + DB access to seed a pending invoice; no real payment).
  if (DB_URL && process.env.RAZORPAY_WEBHOOK_SECRET) {
    const { default: postgres } = await import("postgres");
    const sql = postgres(DB_URL, { max: 1, idle_timeout: 1, connect_timeout: 5 });
    const orderId = `order_test_${suffix}`;
    await sql`INSERT INTO billing_invoices
      (tenant_id, invoice_number, plan_code, billing_cycle, amount_paise, tax_paise,
       total_paise, status, period_start, period_end, razorpay_order_id)
      VALUES (${tenantA}, ${"INV-TEST-" + suffix}, 'starter', 'monthly', 99900, 0,
       99900, 'pending', now(), now() + interval '1 month', ${orderId})`;
    const payload = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: {
      id: `pay_test_${suffix}`, order_id: orderId, amount: 99900, method: "upi" } } } });
    const bad = await fetch(`${BASE}/api/billing/webhook`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-razorpay-signature": "bad" }, body: payload,
    });
    assert.equal(bad.status, 400);
    const sig = createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET).update(payload).digest("hex");
    const good = await fetch(`${BASE}/api/billing/webhook`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-razorpay-signature": sig }, body: payload,
    });
    assert.equal(good.status, 200);
    const [inv] = await sql`SELECT status FROM billing_invoices WHERE razorpay_order_id = ${orderId}`;
    assert.equal(inv.status, "paid");
    await sql.end();
  }
});
