import { test } from "node:test";
import assert from "node:assert/strict";
import { buildStockEntries, summariseStock, closingQty, retainedFromVouchers } from "../shared/stock";

const base = {
  vouchers: [
    { id: 1, shopId: 1, partyId: 10, productId: 100, estimatedQuantity: "50", estimatedPrice: "200", voucherDate: "2026-12-29T04:00:00Z", isActive: true },
    { id: 2, shopId: 1, partyId: 10, productId: 101, estimatedQuantity: "40", estimatedPrice: "100", voucherDate: "2026-12-28T04:00:00Z", isActive: false },
  ],
  purchases: [
    { id: 1, shopId: 1, partyId: 10, productId: 101, quantity: "40", wastageQuantity: "2", price: "110", purchaseDate: "2026-12-29T05:00:00Z", billNumber: "SB-0001" },
  ],
  sales: [
    { id: 1, shopId: 1, partyId: 10, productId: 100, quantity: "20", wastageQuantity: "1", price: "260", saleDate: "2026-12-29T06:00:00Z", billNo: "BILL-000001" },
    { id: 2, shopId: 1, partyId: 10, productId: 101, quantity: "30", wastageQuantity: "0", price: "150", saleDate: "2026-12-29T06:00:00Z", billNo: "BILL-000002" },
  ],
  manual: [
    { id: 1, shopId: 1, productId: 100, partyId: null, stockType: "own", movementType: "opening", quantity: "10", rate: "180", movementDate: "2026-12-01T04:00:00Z" },
    { id: 2, shopId: 1, productId: 100, partyId: null, stockType: "own", movementType: "shortage", quantity: "-3", rate: "180", movementDate: "2026-12-29T07:00:00Z" },
    { id: 3, shopId: 1, productId: 100, partyId: null, stockType: "own", movementType: "transfer_out", quantity: "-5", rate: "180", movementDate: "2026-12-29T08:00:00Z" },
    { id: 4, shopId: 2, productId: 200, partyId: null, stockType: "own", movementType: "transfer_in", quantity: "5", rate: "180", movementDate: "2026-12-29T08:00:00Z" },
  ],
};

test("stock reconciles: opening + voucher/purchase in - sale - wastage - shortage - transfer", () => {
  const entries = buildStockEntries(base);
  // Product 100: opening 10 + voucher 50 - sale 20 - wastage 1 - shortage 3 - transfer 5 = 31
  assert.equal(closingQty(entries, 1, 100), 31);
  // Product 101: voucher 40 in, supplier bill 40 consumes voucher pool (no double count), - wastage 2 - sale 30 = 8 retained
  assert.equal(closingQty(entries, 1, 101), 8);
  // Transfer destination branch
  assert.equal(closingQty(entries, 2, 200), 5);
});

test("summary: own vs supplier lot, valuation, low stock", () => {
  const entries = buildStockEntries(base);
  const rows = summariseStock(entries, { reorderLevel: (pid) => (pid === 101 ? 10 : 0) });
  const p100 = rows.find((r) => r.productId === 100)!;
  assert.equal(p100.opening, 10);
  assert.equal(p100.closing, 31);
  assert.equal(p100.ownClosing, 2); // 10 -3 -5
  assert.equal(p100.supplierLotClosing, 29); // 50 -20 -1
  assert.equal(p100.rate, 200); // last voucher rate
  assert.equal(p100.value, 6200);
  const p101 = rows.find((r) => r.productId === 101)!;
  assert.equal(p101.wastage, 2);
  assert.equal(p101.lowStock, true); // closing 8 <= reorder 10
  assert.equal(p101.value, 800); // 8 x 100 voucher rate
});

test("daily closing: opening before range, movements in range", () => {
  const entries = buildStockEntries(base);
  const rows = summariseStock(entries, { from: "2026-12-29", to: "2026-12-29" });
  const p100 = rows.find((r) => r.productId === 100)!;
  assert.equal(p100.opening, 10);
  assert.equal(p100.stockIn, 50);
  assert.equal(p100.stockOut, 25); // sale 20 + transfer 5
  assert.equal(p100.wastage, 4); // wastage 1 + shortage 3
  assert.equal(p100.closing, 31);
  assert.equal(p100.opening + p100.stockIn - p100.stockOut - p100.wastage, p100.closing);
});

test("negative stock is visible for the guard", () => {
  const entries = buildStockEntries({
    sales: [{ id: 9, shopId: 1, partyId: 1, productId: 5, quantity: "12", price: "10", saleDate: "2026-12-29T06:00:00Z", billNo: "B1" }],
  });
  assert.equal(closingQty(entries, 1, 5), -12);
  const [row] = summariseStock(entries);
  assert.equal(row.lowStock, true);
  assert.equal(row.value, 0); // negative stock never inflates valuation
});

test("retained stock = voucher qty - sales per supplier+product", () => {
  const rows = retainedFromVouchers({
    vouchers: [
      { id: 1, shopId: 1, partyId: 10, productId: 100, estimatedQuantity: "50", estimatedPrice: "200", voucherDate: "2027-01-01T04:00:00Z", isActive: false },
      { id: 2, shopId: 1, partyId: 11, productId: 100, estimatedQuantity: "10", estimatedPrice: "210", voucherDate: "2027-01-01T04:00:00Z", isActive: true },
    ],
    sales: [
      { id: 1, shopId: 1, partyId: 10, productId: 100, quantity: "25", wastageQuantity: "0" },
      { id: 2, shopId: 1, partyId: 11, productId: 100, quantity: "10", wastageQuantity: "0" },
    ],
    purchases: [
      { id: 9, shopId: 1, partyId: 10, productId: 100, quantity: "5", lineType: "stock", billNumber: "SB-1", purchaseDate: "2027-01-01T05:00:00Z" },
    ],
  });
  assert.equal(rows.length, 1); // party 11 fully sold
  assert.equal(rows[0].received, 50);
  assert.equal(rows[0].sold, 25);
  assert.equal(rows[0].retained, 25);
  assert.equal(rows[0].derivedRemaining, 20); // 25 - explicit stock line 5
  assert.equal(rows[0].rate, 200);
});
