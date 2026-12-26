import { test } from "node:test";
import assert from "node:assert/strict";
import { computeProfitLoss, EXPENSE_CATEGORIES } from "../shared/profit-loss";
import { normalizeMasterPayload, friendlyValidationError } from "../server/master-payload";

const day = "2026-12-26T10:00:00+05:30";

test("P&L fixture: purchase 1000, 10% commission, 85 charges, net 815 — no double count", () => {
  const pl = computeProfitLoss({
    sales: [{ total: "1200", saleDate: day, customerId: 1, productId: 1, shopId: 1 }],
    purchases: [{
      total: "1000", commission: "100", marketFee: "20", transport: "30",
      iceCharges: "20", boxCharges: "15", netAmount: "815",
      purchaseDate: day, partyId: 1, shopId: 1,
    }],
    expenses: [
      { amount: "50", category: "rent", expenseDate: day, paymentMode: "bank", shopId: 1, status: "approved" },
      { amount: "999", category: "salary", expenseDate: day, shopId: 1, status: "pending" },
    ],
    collections: [{ amount: "1200", collectionDate: day, shopId: 1 }],
    supplierPayments: [{ amount: "815", paymentDate: day, shopId: 1 }],
  });
  assert.equal(pl.netPayable, 815);
  assert.equal(pl.commission, 100);
  assert.equal(pl.chargesTotal, 85);
  assert.equal(pl.grossProfit, 385); // 1200 - 815, commission/charges NOT added again
  assert.equal(pl.operatingExpenses, 50); // pending expense excluded
  assert.equal(pl.netProfit, 335);
  assert.equal(pl.marginPercent, 27.92);
  assert.equal(pl.cash.netCashFlow, 335); // 1200 - 815 - 50 (cash view only)
  assert.equal(pl.dayWise[0].netProfit, 335);
  assert.equal(pl.byBranch[0].netProfit, 335);
});

test("P&L: collections/payments/opening balances never change profit", () => {
  const base = {
    sales: [{ total: "500", saleDate: day, shopId: 1 }],
    purchases: [], expenses: [],
  };
  const a = computeProfitLoss({ ...base, collections: [], supplierPayments: [] });
  const b = computeProfitLoss({
    ...base,
    collections: [{ amount: "99999", collectionDate: day }],
    supplierPayments: [{ amount: "88888", paymentDate: day }],
  });
  assert.equal(a.netProfit, b.netProfit);
  assert.notEqual(a.cash.netCashFlow, b.cash.netCashFlow);
});

test("expense categories: 13 seeded defaults, purchase-charge flags set", () => {
  assert.equal(EXPENSE_CATEGORIES.length, 13);
  const flagged = EXPENSE_CATEGORIES.filter((c) => c.purchaseCharge).map((c) => c.key);
  assert.deepEqual(flagged, ["transport", "ice", "box_packing", "market_fee"]);
  for (const c of EXPENSE_CATEGORIES) assert.ok(c.en && c.ta);
});

test("master payload: customer empty placeId/gender normalize to null, derived fields stripped", () => {
  const out = normalizeMasterPayload("customers", {
    id: 80, shopId: 1, createdAt: "2026-12-26", name: " சோதனை ", englishName: "ZZ",
    placeId: "", gender: "", mobile: " 9000000004 ", currentBalance: "500",
    openingBalance: "100", creditLimit: "0", confirmAccountNumber: "x",
  });
  assert.equal(out.placeId, null);
  assert.equal(out.gender, null);
  assert.equal(out.mobile, "9000000004");
  assert.equal(out.openingBalance, "100");
  assert.ok(!("currentBalance" in out));
  assert.ok(!("id" in out) && !("shopId" in out) && !("createdAt" in out));
  assert.equal(normalizeMasterPayload("customers", { placeId: "3" }).placeId, 3);
  assert.equal(normalizeMasterPayload("places", { cityId: "" }).cityId, null);
});

test("friendly validation error is readable, not raw zod JSON", () => {
  const msg = friendlyValidationError({ issues: [{ path: ["gender"], message: "Invalid enum value" }] });
  assert.equal(msg, "gender: Invalid enum value");
});
