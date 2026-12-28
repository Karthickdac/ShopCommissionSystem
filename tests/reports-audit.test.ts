import { test } from "node:test";
import assert from "node:assert/strict";
import { computeProfitLoss } from "../shared/profit-loss";
import { billDateOf, groupPurchaseBills } from "../server/supplier-allocation";

test("P&L: purchase-charge expense not double-counted, distinct bills", () => {
  const r = computeProfitLoss({
    sales: [
      { total: 800, saleDate: "2026-12-26T10:00:00Z", billNo: "B1", customerId: 1, productId: 1, shopId: 1 },
      { total: 200, saleDate: "2026-12-26T10:00:00Z", billNo: "B1", customerId: 1, productId: 2, shopId: 1 },
    ],
    purchases: [{ total: 1000, commission: 100, transport: 85, netAmount: 815, purchaseDate: "2026-12-26T10:00:00Z", partyId: 1, shopId: 1 }],
    expenses: [
      { amount: 85, category: "transport", expenseDate: "2026-12-26T10:00:00Z", status: "approved", shopId: 1 },
      { amount: 50, category: "rent", expenseDate: "2026-12-26T10:00:00Z", status: "approved", shopId: 1 },
    ],
    collections: [], supplierPayments: [],
  });
  assert.equal(r.salesCount, 1);
  assert.equal(r.netPayable, 815);
  assert.equal(r.operatingExpenses, 50);
  assert.equal(r.netProfit, 135);
});

test("P&L: stored netAmount 0 falls back to derived", () => {
  const r = computeProfitLoss({
    sales: [], collections: [], supplierPayments: [], expenses: [],
    purchases: [{ total: 1000, commission: 100, netAmount: "0.00", purchaseDate: "2026-12-26T10:00:00Z" }],
  });
  assert.equal(r.netPayable, 900);
});

test("supplier bills: IST date, unnumbered rows included in payable", () => {
  assert.equal(billDateOf("2026-12-26T19:00:00Z"), "2026-12-27"); // 00:30 IST next day
  const bills = groupPurchaseBills([
    { id: 1, shopId: 1, partyId: 1, billNumber: null, purchaseDate: "2026-12-26T00:00:00Z", total: "500", commission: "50", netAmount: "450" } as any,
  ]);
  assert.equal(bills.length, 1);
  assert.equal(bills[0].netAmount, 450);
});
