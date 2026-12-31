// Platform-admin backend: pure helpers + route guards (no DB needed;
// non-platform requests are rejected before any query runs).
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.SESSION_SECRET ||= "test-session-secret-0123456789";
process.env.ENCRYPTION_KEY ||= "test-encryption-key-0123456789";
process.env.DATABASE_URL ||= "postgres://u:p@127.0.0.1:5432/none";

const {
  mergeFeatureOverrides, mergeLimitOverrides, sanitizeFeatureOverrides,
  sanitizeLimitOverrides, mergePlatformSettings, DEFAULT_PLATFORM_SETTINGS,
  isAnnouncementActive, generateTempPassword, parseAmountPaise,
  csvEscape, toCsv, filterTenantSummaries,
} = await import("../server/platform-admin");

const planFeatures = {
  multiShop: false, whatsappWeb: true, reportsPdf: true, ocr: false,
  staffLabour: false, vehicles: false, profitLoss: false, prioritySupport: false,
};
const planLimits = { maxShops: 1, maxUsers: 5, maxBillsPerMonth: 1000, maxWhatsappPerMonth: 500 };

test("feature overrides: present keys win (grant + revoke), absent keep plan", () => {
  const merged = mergeFeatureOverrides(planFeatures, { ocr: true, whatsappWeb: false });
  assert.equal(merged.ocr, true); // granted over plan
  assert.equal(merged.whatsappWeb, false); // revoked from plan
  assert.equal(merged.reportsPdf, true); // untouched
  assert.equal(merged.multiShop, false);
  assert.deepEqual(mergeFeatureOverrides(planFeatures, null), planFeatures);
  assert.deepEqual(mergeFeatureOverrides(planFeatures, {}), planFeatures);
  assert.equal(mergeFeatureOverrides(planFeatures, { multiBranch: true }).multiShop, true);
});

test("limit overrides: present null = unlimited, numbers replace, absent keep plan", () => {
  const merged = mergeLimitOverrides(planLimits, { maxBillsPerMonth: null, maxUsers: 50 });
  assert.equal(merged.maxBillsPerMonth, null); // unlimited over finite plan limit
  assert.equal(merged.maxUsers, 50);
  assert.equal(merged.maxShops, 1);
  assert.deepEqual(mergeLimitOverrides(planLimits, undefined), planLimits);
  assert.equal(mergeLimitOverrides(planLimits, { maxBranches: 3 }).maxShops, 3);
  assert.equal(mergeLimitOverrides(planLimits, { maxShops: 0 }).maxShops, 0);
});

test("override sanitizers reject unknown keys and bad values", () => {
  assert.deepEqual(sanitizeFeatureOverrides({ ocr: true, multiBranch: false }),
    { ocr: true, multiShop: false });
  assert.throws(() => sanitizeFeatureOverrides({ nope: true }), /Unknown feature flag/);
  assert.throws(() => sanitizeFeatureOverrides({ ocr: "yes" }), /must be true or false/);
  assert.deepEqual(sanitizeLimitOverrides({ maxUsers: null, maxShops: 2 }),
    { maxUsers: null, maxShops: 2 });
  assert.throws(() => sanitizeLimitOverrides({ maxFoos: 1 }), /Unknown limit/);
  assert.throws(() => sanitizeLimitOverrides({ maxUsers: -1 }), /non-negative/);
  assert.throws(() => sanitizeLimitOverrides({ maxUsers: 1.5 }), /non-negative/);
});

test("platform settings merge over defaults, ignore junk", () => {
  assert.deepEqual(mergePlatformSettings([]), DEFAULT_PLATFORM_SETTINGS);
  assert.deepEqual(mergePlatformSettings(null), DEFAULT_PLATFORM_SETTINGS);
  const merged = mergePlatformSettings([
    { key: "signupEnabled", value: false },
    { key: "maintenanceMode", value: true },
    { key: "unknownKey", value: false },
    { key: "whatsappEnabled", value: "nope" },
  ]);
  assert.deepEqual(merged, { signupEnabled: false, maintenanceMode: true, whatsappEnabled: true });
});

test("announcement active window", () => {
  const now = new Date("2026-12-28T12:00:00Z");
  assert.equal(isAnnouncementActive({ isActive: true }, now), true);
  assert.equal(isAnnouncementActive({ isActive: false }, now), false);
  assert.equal(isAnnouncementActive(
    { isActive: true, startsAt: "2026-12-29T00:00:00Z" }, now), false);
  assert.equal(isAnnouncementActive(
    { isActive: true, endsAt: "2026-12-27T00:00:00Z" }, now), false);
  assert.equal(isAnnouncementActive(
    { isActive: true, startsAt: "2026-12-01T00:00:00Z", endsAt: "2027-01-01T00:00:00Z" }, now), true);
});

test("temp password shape + uniqueness", () => {
  const a = generateTempPassword();
  const b = generateTempPassword();
  assert.match(a, /^Sb-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}$/);
  assert.ok(a.length >= 12);
  assert.notEqual(a, b);
});

test("parseAmountPaise: paise, rupees, invalid", () => {
  assert.equal(parseAmountPaise({ amountPaise: 99900 }), 99900);
  assert.equal(parseAmountPaise({ amountRupees: 999 }), 99900);
  assert.equal(parseAmountPaise({ amountRupees: "499.50" }), 49950);
  assert.equal(parseAmountPaise({ amount: 10 }), 1000);
  assert.equal(parseAmountPaise({ amountPaise: 0 }), 0);
  assert.equal(parseAmountPaise({}), null);
  assert.equal(parseAmountPaise({ amountRupees: -5 }), null);
  assert.equal(parseAmountPaise(null), null);
});

test("csv escaping + toCsv", () => {
  assert.equal(csvEscape("plain"), "plain");
  assert.equal(csvEscape('a,"b"'), '"a,""b"""');
  assert.equal(csvEscape(null), "");
  assert.equal(csvEscape({ a: 1 }), '"{""a"":1}"');
  // Formula injection neutralised; plain numbers stay numeric.
  assert.equal(csvEscape("=2+5+cmd|' /C calc'!A0"), "'=2+5+cmd|' /C calc'!A0");
  assert.equal(csvEscape("+2+5"), "'+2+5");
  assert.equal(csvEscape("-2+5"), "'-2+5");
  assert.equal(csvEscape("@SUM(1+1)"), "'@SUM(1+1)");
  assert.equal(csvEscape("  =1+1"), "'  =1+1");
  assert.equal(csvEscape("\t=1+1"), "'\t=1+1");
  assert.equal(csvEscape("=a,b"), `"'=a,b"`);
  assert.equal(csvEscape("-123.45"), "-123.45");
  assert.equal(csvEscape(-123.45), "-123.45");
  assert.equal(csvEscape("+91 98765"), "'+91 98765");
  const csv = toCsv(["id", "name"], [{ id: 1, name: "Alpha, Traders" }, { id: 2, name: "Beta" }]);
  assert.equal(csv, 'id,name\r\n1,"Alpha, Traders"\r\n2,Beta\r\n');
});

test("tenant summary filters: status / plan / tradeType", () => {
  const rows = [
    { effectiveStatus: "trial", plan: { code: "trial" }, tenant: { tradeType: "fish_market", status: "active" } },
    { effectiveStatus: "active", plan: { code: "growth" }, tenant: { tradeType: "fruit_market", status: "active" } },
    { effectiveStatus: "suspended", plan: { code: "starter" }, tenant: { tradeType: "fish_market", status: "suspended" } },
  ];
  assert.equal(filterTenantSummaries(rows, {}).length, 3);
  assert.equal(filterTenantSummaries(rows, { status: "trial" }).length, 1);
  assert.equal(filterTenantSummaries(rows, { plan: "growth" }).length, 1);
  assert.equal(filterTenantSummaries(rows, { tradeType: "fish_market" }).length, 2);
  assert.equal(filterTenantSummaries(rows, { tradeType: "fish_market", status: "active" }).length, 1);
});

test("route guards: platform endpoints 403 for tenant users, announcements 401 unauthenticated", async () => {
  const express = (await import("express")).default;
  const { registerSaasRoutes } = await import("../server/saas-routes");
  const app = express();
  app.use(express.json());
  // Fake auth: x-test-role header decides the injected user.
  app.use((req: any, _res: any, next: any) => {
    const role = req.get("x-test-role");
    if (role === "tenant") {
      req.user = { id: 7, role: "admin", tenantId: 1, isPlatformAdmin: false };
    }
    next();
  });
  registerSaasRoutes(app);
  const server = app.listen(0);
  try {
    const port = (server.address() as any).port;
    const base = `http://127.0.0.1:${port}`;
    const call = (method: string, path: string, role?: string) =>
      fetch(`${base}${path}`, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(role ? { "x-test-role": role } : {}),
        },
        body: method === "GET" || method === "DELETE" ? undefined : "{}",
      });
    const platformCalls: Array<[string, string]> = [
      ["GET", "/api/platform/overview"],
      ["GET", "/api/platform/tenants"],
      ["POST", "/api/platform/tenants"],
      ["PATCH", "/api/platform/tenants/1"],
      ["POST", "/api/platform/tenants/1/users/2/reset-password"],
      ["POST", "/api/platform/tenants/1/users/2/toggle-active"],
      ["GET", "/api/platform/billing"],
      ["POST", "/api/platform/tenants/1/record-payment"],
      ["GET", "/api/platform/announcements"],
      ["POST", "/api/platform/announcements"],
      ["PATCH", "/api/platform/announcements/1"],
      ["DELETE", "/api/platform/announcements/1"],
      ["GET", "/api/platform/settings"],
      ["PATCH", "/api/platform/settings"],
      ["PATCH", "/api/platform/tenants/1/feature-flags"],
      ["GET", "/api/platform/export/shops.csv"],
      ["GET", "/api/platform/export/billing.csv"],
      ["GET", "/api/platform/export/audit.csv"],
      ["GET", "/api/platform/tenants/1/export.xlsx"],
      ["GET", "/api/platform/health"],
    ];
    for (const [method, path] of platformCalls) {
      const res = await call(method, path, "tenant");
      assert.equal(res.status, 403, `${method} ${path} should 403 for tenant user`);
      const anon = await call(method, path);
      assert.equal(anon.status, 403, `${method} ${path} should 403 unauthenticated`);
    }
    assert.equal((await call("GET", "/api/announcements")).status, 401);
  } finally {
    server.close();
  }
});
