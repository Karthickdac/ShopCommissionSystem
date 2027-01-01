import { test } from "node:test";
import assert from "node:assert/strict";
import { computeProfitLoss, EXPENSE_CATEGORIES } from "../shared/profit-loss";
import { unbilledCostRows } from "../shared/supplier-bill";
import { normalizeMasterPayload, friendlyValidationError } from "../server/master-payload";

const day = "2026-12-26T10:00:00+05:30";

test("P&L: Profit = Margin + Commission + Other charges; P&L = Profit - Expenses", () => {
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
  assert.equal(pl.margin, 200); // Sold 1200 - Edit/gross 1000
  assert.equal(pl.commission, 100);
  assert.equal(pl.otherCharges, 85);
  assert.equal(pl.profit, 385); // 200 + 100 + 85, counted once only
  assert.equal(pl.grossProfit, 385);
  assert.equal(pl.totalExpenses, 50); // pending expense excluded
  assert.equal(pl.operatingExpenses, 50);
  assert.equal(pl.netProfit, 335); // 385 - 50
  assert.equal(pl.dayWise[0].margin, 200);
  assert.equal(pl.dayWise[0].profit, 385);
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

test("stock loss: shop bearer reduces P&L, supplier bearer no shop loss", () => {
  const base = {
    sales: [{ total: "1200", saleDate: day, shopId: 1 }],
    purchases: [{ total: "1000", commission: "100", transport: "85", netAmount: "815",
      purchaseDate: day, partyId: 1, shopId: 1 },
      // supplier-borne waste adjustment line on the bill: payable deduction only
      { total: "0", commission: "0", netAmount: "-200", lineType: "waste_adjustment",
        purchaseDate: day, partyId: 1, shopId: 1 }],
    expenses: [{ amount: "50", category: "rent", expenseDate: day, shopId: 1, status: "approved" }],
    collections: [], supplierPayments: [],
  };
  const supplier = computeProfitLoss({ ...base, stockLosses: [
    { amount: "200", lossBearer: "supplier", lossDate: day, shopId: 1, status: "active" }] });
  assert.equal(supplier.profit, 385); // adjustment line not in margin/commission/charges
  assert.equal(supplier.supplierStockLoss, 200);
  assert.equal(supplier.shopStockLoss, 0);
  assert.equal(supplier.netProfit, 335); // no shop loss
  const shop = computeProfitLoss({ ...base, stockLosses: [
    { amount: "200", lossBearer: "shop", lossDate: day, shopId: 1, status: "active" },
    { amount: "999", lossBearer: "shop", lossDate: day, shopId: 1, status: "reversed" }] });
  assert.equal(shop.shopStockLoss, 200);
  assert.equal(shop.netProfit, 135); // 385 - 50 expenses - 200 shop loss
  assert.equal(shop.dayWise[0].shopStockLoss, 200);
  assert.equal(shop.dayWise[0].netProfit, 135);
});

test("P&L: supplier bill unsaved — margin uses voucher edit cost, not all sales", () => {
  // Karthick case: sales 93,720, gross purchases 0 (bill not saved).
  const sales = [{ id: 1, shopId: 1, partyId: 7, productId: 3, customerId: 1,
    quantity: "25", total: "93720", saleDate: day, isIncludedInSupplierBill: false }];
  const est = unbilledCostRows({
    sales, purchases: [],
    vouchers: [{ id: 1, shopId: 1, partyId: 7, productId: 3,
      estimatedQuantity: "25", estimatedPrice: "280", isActive: true }],
    products: [{ id: 3, englishName: "Kilaathi", tamilName: "கிளாத்தி" }],
  });
  assert.equal(est.length, 1);
  assert.equal(est[0].total, 7000); // 25 x voucher/edit price 280
  const pl = computeProfitLoss({ sales, purchases: est, expenses: [], collections: [], supplierPayments: [] });
  assert.equal(pl.grossPurchases, 7000);
  assert.equal(pl.estimatedPurchases, 7000);
  assert.equal(pl.margin, 93720 - 7000);
  // Once the bill is saved and sales marked billed, no estimate row.
  const est2 = unbilledCostRows({
    sales: [{ ...sales[0], isIncludedInSupplierBill: true }],
    purchases: [{ shopId: 1, partyId: 7, productId: 3, quantity: "25", price: "280", lineType: "sold" }],
    vouchers: [], products: [],
  });
  assert.equal(est2.length, 0);
});
