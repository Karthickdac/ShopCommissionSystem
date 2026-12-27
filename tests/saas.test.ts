import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

process.env.SESSION_SECRET = "test-session-secret-0123456789";
process.env.ENCRYPTION_KEY = "test-encryption-key-0123456789";
// billing.ts imports db.ts, which requires DATABASE_URL at import time; the
// pure HMAC helpers under test never connect.
process.env.DATABASE_URL ||= "postgres://postgres@127.0.0.1:55433/saas_test";

const {
  deriveEffectiveStatus, isReadOnlyStatus, istPeriodStart, slugify,
  validateSignup, normalizeIndianMobile, withinLimit, limitReached,
  normalizeFeatures, PLAN_SEEDS, addMonths, monthlyEquivalentPaise,
} = await import("../shared/saas");
const {
  razorpayCheckoutSignature, verifyCheckoutSignature,
  razorpayWebhookSignature, verifyWebhookSignature, nextPeriod,
} = await import("../server/billing");
const { sanitizeAuditMetadata } = await import("../server/entitlements");

const now = new Date("2026-12-26T12:00:00Z");
const days = (n: number) => new Date(now.getTime() + n * 86400_000);

test("effective status: trial/active -> past_due grace -> suspended", () => {
  const tenant = { status: "active" };
  assert.equal(deriveEffectiveStatus(tenant, { status: "trial", currentPeriodEnd: days(5), graceEndsAt: days(12) }, now), "trial");
  assert.equal(deriveEffectiveStatus(tenant, { status: "trial", currentPeriodEnd: days(-1), graceEndsAt: days(6) }, now), "past_due");
  assert.equal(deriveEffectiveStatus(tenant, { status: "active", currentPeriodEnd: days(-8), graceEndsAt: days(-1) }, now), "suspended");
  assert.equal(deriveEffectiveStatus(tenant, { status: "past_due", currentPeriodEnd: days(-3), graceEndsAt: days(4) }, now), "past_due");
  assert.equal(deriveEffectiveStatus(tenant, { status: "past_due", graceEndsAt: days(-1) }, now), "suspended");
  // grace defaults to period end + 7d when unset
  assert.equal(deriveEffectiveStatus(tenant, { status: "active", currentPeriodEnd: days(-3) }, now), "past_due");
  assert.equal(deriveEffectiveStatus(tenant, { status: "active", currentPeriodEnd: days(-9) }, now), "suspended");
});

test("effective status: tenant/subscription suspension is immediate read-only", () => {
  assert.equal(deriveEffectiveStatus({ status: "suspended" }, { status: "active", currentPeriodEnd: days(30) }, now), "suspended");
  assert.equal(deriveEffectiveStatus({ status: "active" }, { status: "suspended", currentPeriodEnd: days(30) }, now), "suspended");
  assert.equal(deriveEffectiveStatus({ status: "active" }, null, now), "suspended");
  assert.equal(isReadOnlyStatus("suspended"), true);
  assert.equal(isReadOnlyStatus("past_due"), false);
  assert.equal(isReadOnlyStatus("trial"), false);
});

test("effective status: cancelled keeps access until period end", () => {
  const tenant = { status: "active" };
  assert.equal(deriveEffectiveStatus(tenant, { status: "cancelled", currentPeriodEnd: days(3) }, now), "cancelled");
  assert.equal(deriveEffectiveStatus(tenant, { status: "cancelled", currentPeriodEnd: days(-1) }, now), "suspended");
});

test("plan seeds are the approved SandhaiBook prices", () => {
  const byCode = Object.fromEntries(PLAN_SEEDS.map((p) => [p.code, p]));
  assert.equal(byCode.trial.priceMonthlyPaise, 0);
  assert.deepEqual([byCode.trial.maxShops, byCode.trial.maxUsers, byCode.trial.maxBillsPerMonth, byCode.trial.maxWhatsappPerMonth], [1, 3, 300, 100]);
  assert.equal(byCode.starter.priceMonthlyPaise, 99900);
  assert.equal(byCode.starter.features.multiShop, false);
  assert.equal(byCode.starter.features.ocr, false);
  assert.equal(byCode.starter.name, "Basic");
  assert.equal(byCode.starter.priceYearlyPaise, 999000);
  assert.equal(byCode.growth.name, "Pro");
  assert.equal(byCode.growth.priceMonthlyPaise, 199900);
  assert.equal(byCode.growth.priceYearlyPaise, 1999000);
  assert.equal(byCode.growth.features.staffLabour, true);
  assert.equal(byCode.growth.features.vehicles, true);
  assert.equal(byCode.growth.features.profitLoss, true);
  assert.equal(byCode.enterprise.name, "Premium");
  assert.equal(byCode.enterprise.priceMonthlyPaise, 299900);
  assert.equal(byCode.enterprise.priceYearlyPaise, 2999000);
  assert.equal(byCode.enterprise.features.prioritySupport, true);
  assert.equal(byCode.growth.features.multiShop, true);
  assert.equal(byCode.enterprise.maxShops, null); // unlimited
  assert.equal(byCode.enterprise.maxBillsPerMonth, null);
});

test("limits: null is unlimited, downgrade grandfathers via live-count check", () => {
  assert.equal(withinLimit(9999, null), true);
  assert.equal(withinLimit(0, 1), true);
  assert.equal(withinLimit(1, 1), false);
  assert.equal(limitReached(5, 3), true); // existing over limit: new blocked
  assert.equal(limitReached(0, 0), true);
});

test("features normalize camelCase and snake_case", () => {
  assert.deepEqual(normalizeFeatures({ multiShop: true, ocr: true }),
    { multiShop: true, whatsappWeb: false, reportsPdf: false, ocr: true, staffLabour: false, vehicles: false, profitLoss: false, prioritySupport: false });
  assert.deepEqual(normalizeFeatures({ multi_shop: true, whatsapp_web: true, reports_pdf: true }),
    { multiShop: true, whatsappWeb: true, reportsPdf: true, ocr: false, staffLabour: false, vehicles: false, profitLoss: false, prioritySupport: false });
  assert.deepEqual(normalizeFeatures(null),
    { multiShop: false, whatsappWeb: false, reportsPdf: false, ocr: false, staffLabour: false, vehicles: false, profitLoss: false, prioritySupport: false });
});

test("IST period start is the Asia/Kolkata calendar month", () => {
  // 2026-12-31 20:00 UTC = 2027-01-01 01:30 IST
  assert.equal(istPeriodStart(new Date("2026-12-31T20:00:00Z")), "2027-01-01");
  // 2026-12-31 18:00 UTC = 2026-12-31 23:30 IST
  assert.equal(istPeriodStart(new Date("2026-12-31T18:00:00Z")), "2026-12-01");
  assert.equal(istPeriodStart(new Date("2026-06-15T00:00:00Z")), "2026-06-01");
});

test("slugify", () => {
  assert.equal(slugify("Alpha Fish Traders!"), "alpha-fish-traders");
  assert.equal(slugify("  K.M.M.  Traders  "), "k-m-m-traders");
  assert.equal(slugify("மீன் கடை"), "business");
  assert.equal(slugify(""), "business");
});

test("signup validation", () => {
  const ok = validateSignup({
    businessName: "Alpha Fish", ownerName: "Owner", mobile: "+91 98765 43210",
    email: "Owner@Example.com", password: "secret-pass-1",
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.value.mobile, "9876543210");
    assert.equal(ok.value.email, "owner@example.com");
    assert.equal(ok.value.shopName, "Alpha Fish");
  }
  const bad = (patch: any) => validateSignup({
    businessName: "Alpha Fish", ownerName: "Owner", mobile: "9876543210",
    email: "o@example.com", password: "secret-pass-1", ...patch,
  }).ok;
  assert.equal(bad({ mobile: "1234567890" }), false);
  assert.equal(bad({ email: "not-an-email" }), false);
  assert.equal(bad({ password: "short" }), false);
  assert.equal(bad({ password: "9876543210" }), false); // password == mobile
  assert.equal(bad({ businessName: "x" }), false);
  assert.equal(normalizeIndianMobile("09876543210"), "9876543210");
  assert.equal(normalizeIndianMobile("+1 415 555 0132"), null);
});

test("Razorpay checkout signature HMAC vector", () => {
  const secret = "test-secret";
  const expected = createHmac("sha256", secret).update("order_123|pay_456").digest("hex");
  assert.equal(razorpayCheckoutSignature("order_123", "pay_456", secret), expected);
  assert.equal(verifyCheckoutSignature("order_123", "pay_456", expected, secret), true);
  assert.equal(verifyCheckoutSignature("order_123", "pay_456", "deadbeef", secret), false);
  assert.equal(verifyCheckoutSignature("order_123", "pay_999", expected, secret), false);
});

test("Razorpay webhook signature over raw body", () => {
  const secret = "webhook-secret";
  const raw = Buffer.from(JSON.stringify({ event: "payment.captured" }));
  const expected = createHmac("sha256", secret).update(raw).digest("hex");
  assert.equal(razorpayWebhookSignature(raw, secret), expected);
  assert.equal(verifyWebhookSignature(raw, expected, secret), true);
  assert.equal(verifyWebhookSignature(Buffer.from("{}"), expected, secret), false);
  assert.equal(verifyWebhookSignature(raw, expected, ""), false);
});

test("billing period: early renewal stacks after current period end", () => {
  const future = days(10);
  const stacked = nextPeriod({ status: "active", currentPeriodEnd: future }, "monthly", now);
  assert.equal(stacked.periodStart.getTime(), future.getTime());
  const fresh = nextPeriod({ status: "suspended", currentPeriodEnd: days(-5) }, "yearly", now);
  assert.equal(fresh.periodStart.getTime(), now.getTime());
  assert.equal(fresh.periodEnd.getFullYear(), now.getFullYear() + 1);
  const manual = nextPeriod(null, "monthly", now, 3);
  assert.equal(manual.periodEnd.getTime(), addMonths(now, 3).getTime());
});

test("addMonths clamps month-end; MRR yearly divides by 12", () => {
  assert.equal(addMonths(new Date(2026, 0, 31), 1).getDate(), 28);
  assert.equal(monthlyEquivalentPaise({ priceMonthlyPaise: 99900, priceYearlyPaise: 999000 }, "yearly"), 83250);
  assert.equal(monthlyEquivalentPaise({ priceMonthlyPaise: 99900, priceYearlyPaise: 999000 }, "monthly"), 99900);
});

test("audit metadata strips secrets", () => {
  const out = sanitizeAuditMetadata({
    planCode: "growth", password: "hunter2", apiKey: "k", qrDataUrl: "data:...",
    sessionId: "s", amountPaise: 100,
  })!;
  assert.deepEqual(Object.keys(out).sort(), ["amountPaise", "planCode"]);
});
