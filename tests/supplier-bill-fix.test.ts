import { test } from "node:test";
import assert from "node:assert/strict";
import {
  splitBillCharges, chargesFromBillLines, aggregateBillLines,
  validateBillCharges, coveredSaleIds, billTotals,
} from "../shared/supplier-bill";
import { unsoldRemaining, buildStockEntries, summariseStock } from "../shared/stock";
import { computePurchaseAmounts } from "../server/money";

test("hand calc: 70kg@200 + 30kg@100, 10% commission, charges 100/50/30/20", () => {
  const lines = [{ total: 14000 }, { total: 3000 }];
  const splits = splitBillCharges(
    { marketFee: "100", transport: "50", iceCharges: "30", boxCharges: "20" },
    lines.map((l) => l.total));
  // splits sum back exactly
  for (const [k, v] of [["marketFee", 100], ["transport", 50], ["iceCharges", 30], ["boxCharges", 20]] as const)
    assert.equal(splits.reduce((s, x) => s + parseFloat(x[k]), 0), v);
  const amounts = [
    computePurchaseAmounts({ quantity: 70, price: 200, commissionPercent: 10, ...splits[0] }),
    computePurchaseAmounts({ quantity: 30, price: 100, commissionPercent: 10, ...splits[1] }),
  ];
  const totals = billTotals(amounts.map((a) => ({ ...a, lineType: "sold" })));
  assert.equal(totals.gross, 17000);
  assert.equal(totals.commission, 1700);
  assert.equal(totals.charges, 200);
  assert.equal(totals.net, 15100); // 17000-1700-200
  assert.ok(totals.foots);
});

test("edit reload: charges SUM split lines, never shrink", () => {
  const stored = [
    { lineType: "sold", commissionPercent: "10", marketFee: "82.35", transport: "41.18", iceCharges: "24.71", boxCharges: "16.47" },
    { lineType: "sold", commissionPercent: "10", marketFee: "17.65", transport: "8.82", iceCharges: "5.29", boxCharges: "3.53" },
    { lineType: "stock", commissionPercent: "0", marketFee: "0", transport: "0", iceCharges: "0", boxCharges: "0" },
  ];
  const loaded = chargesFromBillLines(stored);
  assert.equal(loaded.marketFee, "100.00");
  assert.equal(loaded.transport, "50.00");
  assert.equal(loaded.commissionPercent, "10");
  // stock-only keeps previous percent (null), charges zero
  assert.equal(chargesFromBillLines([stored[2]]).commissionPercent, null);
});

test("aggregate same product sums, never overwrites", () => {
  const agg = aggregateBillLines([
    { productId: 1, quantity: "40", total: "8000" },
    { productId: 1, quantity: "30", total: "6000" },
    { productId: 2, quantity: "5", total: "500" },
  ]);
  assert.deepEqual(agg, [
    { productId: 1, quantity: 70, amount: 14000 },
    { productId: 2, quantity: 5, amount: 500 },
  ]);
});

test("validation: negative/over-100/over-gross/stock-only charges rejected", () => {
  const base = { gross: 1000, commissionPercent: "10", hasSoldLines: true,
    charges: { marketFee: "0", transport: "0", iceCharges: "0", boxCharges: "0" } };
  assert.equal(validateBillCharges(base), null);
  assert.ok(validateBillCharges({ ...base, commissionPercent: "110" }));
  assert.ok(validateBillCharges({ ...base, charges: { ...base.charges, marketFee: "-5" } }));
  assert.ok(validateBillCharges({ ...base, charges: { ...base.charges, marketFee: "950" } }));
  assert.ok(validateBillCharges({ ...base, hasSoldLines: false, gross: 0,
    charges: { ...base.charges, transport: "10" } }));
  assert.equal(validateBillCharges({ ...base, hasSoldLines: false, gross: 0 }), null);
});

test("only fully-covered sales marked billed", () => {
  const sales = [
    { id: 1, productId: 1, quantity: "40" },
    { id: 2, productId: 1, quantity: "30" },
    { id: 3, productId: 2, quantity: "10" },
  ];
  assert.deepEqual(coveredSaleIds(sales, [{ productId: 1, quantity: 70 }]), [1, 2]);
  assert.deepEqual(coveredSaleIds(sales, [{ productId: 1, quantity: 50 }]), [1]);
  assert.deepEqual(coveredSaleIds(sales, []), []); // stock-only bill
});

test("unsold pool with DB Date objects (production shape)", () => {
  const purchases = [
    { id: 1, shopId: 1, partyId: 5, productId: 2, lineType: "stock", quantity: "30",
      price: "0", purchaseDate: new Date("2026-12-29T18:30:00Z"), billNumber: "SB-0001" },
    { id: 2, shopId: 1, partyId: 5, productId: 2, lineType: "sold", quantity: "20",
      price: "200", purchaseDate: new Date("2026-12-30T18:30:00Z"), billNumber: "SB-0002" },
  ];
  assert.equal(unsoldRemaining(purchases as any, []).get(1), 10);
  const entries = buildStockEntries({ purchases: purchases as any });
  const [row] = summariseStock(entries);
  assert.equal(row.stockIn, 30); // carry-over not counted in twice
  assert.equal(row.closing, 30);
});

test("same-day stock line is remainder, not consumed by same bill", () => {
  const purchases = [
    { id: 1, shopId: 1, partyId: 5, productId: 2, lineType: "sold", quantity: "70",
      price: "200", purchaseDate: new Date("2026-12-29T18:30:00Z"), billNumber: "SB-0001" },
    { id: 2, shopId: 1, partyId: 5, productId: 2, lineType: "stock", quantity: "30",
      price: "0", purchaseDate: new Date("2026-12-29T18:30:00Z"), billNumber: "SB-0001" },
  ];
  const sales = [{ id: 9, shopId: 1, partyId: 5, productId: 2, quantity: "70",
    price: "220", saleDate: new Date("2026-12-29T10:00:00Z"), billNo: "BILL-1" }];
  const [row] = summariseStock(buildStockEntries({ purchases: purchases as any, sales: sales as any }));
  assert.equal(row.stockIn, 100);
  assert.equal(row.stockOut, 70);
  assert.equal(row.closing, 30);
});

test("same-day second bill consumes morning unsold stock", () => {
  const d = new Date("2026-12-29T18:30:00Z");
  const purchases = [
    { id: 1, shopId: 1, partyId: 5, productId: 2, lineType: "sold", quantity: "70", price: "200", purchaseDate: d, billNumber: "SB-0001" },
    { id: 2, shopId: 1, partyId: 5, productId: 2, lineType: "stock", quantity: "30", price: "0", purchaseDate: d, billNumber: "SB-0001" },
    { id: 3, shopId: 1, partyId: 5, productId: 2, lineType: "sold", quantity: "30", price: "210", purchaseDate: d, billNumber: "SB-0002" },
  ];
  assert.equal(unsoldRemaining(purchases as any, []).get(2), 0);
  const [row] = summariseStock(buildStockEntries({ purchases: purchases as any }));
  assert.equal(row.stockIn, 100); // not 130
});

test("transfer leaves pool: later sold bill does not absorb transferred qty", () => {
  const d1 = new Date("2026-12-29T18:30:00Z"), d2 = new Date("2026-12-30T18:30:00Z");
  const purchases = [
    { id: 1, shopId: 1, partyId: 5, productId: 2, lineType: "sold", quantity: "70", price: "200", purchaseDate: d1, billNumber: "SB-0001" },
    { id: 2, shopId: 1, partyId: 5, productId: 2, lineType: "stock", quantity: "30", price: "0", purchaseDate: d1, billNumber: "SB-0001" },
    { id: 3, shopId: 1, partyId: 5, productId: 2, lineType: "transferred_stock", quantity: "20", price: "180", purchaseDate: d1, billNumber: "SB-0001" },
    { id: 4, shopId: 1, partyId: 5, productId: 2, lineType: "sold", quantity: "20", price: "200", purchaseDate: d2, billNumber: "SB-0002" },
  ];
  const manual = [
    { id: 1, shopId: 1, productId: 2, partyId: 5, stockType: "supplier_lot", movementType: "transfer_out", quantity: "-20", rate: "180", movementDate: d2 },
    { id: 2, shopId: 1, productId: 2, partyId: 9, stockType: "own", movementType: "transfer_in", quantity: "20", rate: "180", movementDate: d2 },
  ];
  const sales = [{ id: 9, shopId: 1, partyId: 5, productId: 2, quantity: "90", price: "220", saleDate: d2, billNo: "BILL-1" }];
  const [row] = summariseStock(buildStockEntries({ purchases: purchases as any, manual: manual as any, sales: sales as any, ownPartyIds: [9] }));
  // in: 70+30 +10 new (20 sold -10 pool left) = 110; out 90; closing 20 own
  assert.equal(row.closing, 20);
  assert.equal(row.ownClosing, 20);
  assert.equal(row.supplierLotClosing, 0);
});
