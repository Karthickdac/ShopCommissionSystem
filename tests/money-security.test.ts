import { test } from "node:test";
import assert from "node:assert/strict";
process.env.SESSION_SECRET = "test-session-secret-0123456789";
process.env.ENCRYPTION_KEY = "test-encryption-key-0123456789";

const { computePurchaseAmounts, ledgerBalance } = await import("../server/money");
const {
  hashPassword, comparePasswords, isHashedPassword, sanitizeUser, sanitizeShop,
  publicShop, canAccessShopId, numField, HttpError, signFileKey, verifyFileSignature,
} = await import("../server/security");

test("commission: 1000 @10% minus 85 charges = 815 net", () => {
  const r = computePurchaseAmounts({
    quantity: 10, price: 100, commissionPercent: 10,
    marketFee: 30, transport: 25, iceCharges: 20, boxCharges: 10,
    // bogus client totals must be ignored
    total: 99999, commission: 10, netAmount: 1,
  });
  assert.equal(r.total, "1000.00");
  assert.equal(r.commission, "100.00");
  assert.equal(r.commissionPercent, "10");
  assert.equal(r.netAmount, "815.00");
});

test("commission validation rejects bad money", () => {
  assert.throws(() => computePurchaseAmounts({ quantity: 0, price: 100 }), HttpError);
  assert.throws(() => computePurchaseAmounts({ quantity: 1, price: -5 }), HttpError);
  assert.throws(() => computePurchaseAmounts({ quantity: 1, price: 100, commissionPercent: 101 }), HttpError);
  assert.throws(() => computePurchaseAmounts({ quantity: 1, price: 100, commissionPercent: 10, transport: 95 }), HttpError);
  assert.throws(() => computePurchaseAmounts({ quantity: "x", price: 100 }), HttpError);
});

test("ledger balance = opening + sales - collections", () => {
  assert.equal(ledgerBalance(500, 600, 250), "850.00");
  assert.equal(ledgerBalance(0, 0, 0), "0.00");
  assert.equal(ledgerBalance(100, 0, 150), "-50.00");
});

test("passwords are scrypt-hashed, plaintext never verifies", async () => {
  const hash = await hashPassword("correct horse battery");
  assert.ok(isHashedPassword(hash));
  assert.ok(await comparePasswords("correct horse battery", hash));
  assert.equal(await comparePasswords("wrong", hash), false);
  assert.equal(await comparePasswords("plaintext", "plaintext"), false);
});

test("sanitizers strip secrets", () => {
  assert.ok(!("password" in sanitizeUser({ id: 1, password: "x" } as any)));
  const shop = sanitizeShop({ id: 1, whatsappAccessToken: "t", whatsappApiKey: "k", whatsappInstanceId: "i", whatsappProvider: "whatsapp_web", whatsappEnabled: true } as any);
  assert.ok(!("whatsappAccessToken" in shop) && !("whatsappApiKey" in shop));
  assert.equal((shop as any).whatsappConfigured, true);
  assert.deepEqual(Object.keys(publicShop({ id: 1, name: "S", address: "secret" })).sort(),
    ["city", "id", "isActive", "name", "tamilName"]);
});

test("shop access: tenant pinned; legacy super role confers nothing; platform needs selected shop", () => {
  const cashier: any = { userId: 2, role: "cashier", tenantId: 1, isPlatformAdmin: false, shopId: 1, accessibleShopIds: [1] };
  assert.equal(canAccessShopId(cashier, 1), true);
  assert.equal(canAccessShopId(cashier, 2), false);
  const legacySuper: any = { userId: 3, role: "super_admin", tenantId: 1, isPlatformAdmin: false, shopId: 1, accessibleShopIds: [1] };
  assert.equal(canAccessShopId(legacySuper, 99), false);
  const platform: any = { userId: 1, role: "admin", tenantId: null, isPlatformAdmin: true, shopId: 99, accessibleShopIds: [] };
  assert.equal(canAccessShopId(platform, 99), true);
  assert.equal(canAccessShopId(platform, 100), false);
});

test("numField validation", () => {
  assert.equal(numField("12.5", "x"), 12.5);
  assert.throws(() => numField(-1, "x"), HttpError);
  assert.throws(() => numField("nope", "x"), HttpError);
  assert.throws(() => numField(101, "x", { max: 100 }), HttpError);
});

test("signed file URLs verify and reject tampering/expiry", () => {
  const url = signFileKey("bills/a.png", 3600);
  const u = new URL(url, "http://localhost");
  assert.ok(verifyFileSignature("bills/a.png", u.searchParams.get("exp")!, u.searchParams.get("sig")!));
  assert.equal(verifyFileSignature("bills/b.png", u.searchParams.get("exp")!, u.searchParams.get("sig")!), false);
  assert.equal(verifyFileSignature("bills/a.png", "1", u.searchParams.get("sig")!), false);
});
