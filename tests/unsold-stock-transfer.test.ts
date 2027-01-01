import { test } from "node:test";
import assert from "node:assert/strict";
import { buildStockEntries, summariseStock, closingQty, unsoldRemaining } from "../shared/stock";
import { computeProfitLoss } from "../shared/profit-loss";
import { buildBillHtml } from "../shared/print-documents";
import {
  buildSupplierBillDocument, buildSupplierBillCaption, buildSupplierBillSvgPages,
} from "../server/supplier-bill-whatsapp";

// Hand-checked scenario:
// Day 1 bill SB-0001, supplier A: sold 70kg @200 = 14,000, commission 10%
// = 1,400, charges 85 -> net payable 12,515. Stock (unsold) 30kg, zero value.
// Transfer 20kg @180 to own supplier: gross 3,600, commission 360,
// net +3,240 -> bill net payable 15,755. Goods remain stock (own 20, lot 10).
// Later own sale 20kg @220 = 4,400; own-supplier bill excluded from P&L.
// P&L: sales 18,400 - net payable 15,755 = 2,645
// (= commission 1,760 + own margin 800 + charges 85).
const purchases: any[] = [
  { id: 1, shopId: 1, partyId: 10, productId: 100, quantity: "70", price: "200", total: "14000",
    commissionPercent: "10", commission: "1400", marketFee: "85", transport: "0", iceCharges: "0",
    boxCharges: "0", netAmount: "12515", purchaseDate: "2026-12-29T05:00:00Z", billNumber: "SB-0001", lineType: "sold" },
  { id: 2, shopId: 1, partyId: 10, productId: 100, quantity: "30", remainingQuantity: 10, price: "0", total: "0",
    commissionPercent: "0", commission: "0", marketFee: "0", transport: "0", iceCharges: "0",
    boxCharges: "0", netAmount: "0", purchaseDate: "2026-12-29T05:00:00Z", billNumber: "SB-0001", lineType: "stock", unit: "kg" },
  { id: 3, shopId: 1, partyId: 10, productId: 100, quantity: "20", price: "180", total: "3600",
    commissionPercent: "10", commission: "360", marketFee: "0", transport: "0", iceCharges: "0",
    boxCharges: "0", netAmount: "3240", purchaseDate: "2026-12-29T05:00:00Z", billNumber: "SB-0001", lineType: "transferred_stock" },
  // Own supplier internal bill after later sale — excluded from P&L/stock-in.
  { id: 4, shopId: 1, partyId: 99, productId: 100, quantity: "20", price: "220", total: "4400",
    commissionPercent: "10", commission: "440", marketFee: "0", transport: "0", iceCharges: "0",
    boxCharges: "0", netAmount: "3960", purchaseDate: "2026-12-30T05:00:00Z", billNumber: "SB-0002", lineType: "sold" },
];
const sales: any[] = [
  { id: 1, shopId: 1, partyId: 10, productId: 100, quantity: "70", price: "200", total: "14000",
    saleDate: "2026-12-29T04:00:00Z", billNo: "BILL-1" },
  { id: 2, shopId: 1, partyId: 99, productId: 100, quantity: "20", price: "220", total: "4400",
    saleDate: "2026-12-30T04:00:00Z", billNo: "BILL-2" },
];
const manual: any[] = [
  { id: 1, shopId: 1, productId: 100, partyId: 10, stockType: "supplier_lot", movementType: "transfer_out",
    quantity: "-20", rate: "180", movementDate: "2026-12-29T10:00:00Z", refNo: "OWN-TRF-1" },
  { id: 2, shopId: 1, productId: 100, partyId: 99, stockType: "own", movementType: "transfer_in",
    quantity: "20", rate: "180", movementDate: "2026-12-29T10:00:00Z", refNo: "OWN-TRF-1" },
];
const transfers: any[] = [
  { id: 1, stockPurchaseId: 2, quantity: "20", status: "active" },
];

test("unsold stock line: zero payable, closing stock = unsold qty", () => {
  const beforeTransfer = buildStockEntries({
    purchases: purchases.slice(0, 2), sales: sales.slice(0, 1), ownPartyIds: [99],
  });
  assert.equal(closingQty(beforeTransfer, 1, 100), 30); // 70 in - 70 out + 30 stock
  const [row] = summariseStock(beforeTransfer);
  assert.equal(row.supplierLotClosing, 30);
  assert.equal(row.ownClosing, 0);
});

test("transfer to own supplier: qty unchanged, own/lot split, valuation at transfer price", () => {
  const entries = buildStockEntries({
    purchases: purchases.slice(0, 3), sales: sales.slice(0, 1), manual, ownPartyIds: [99],
  });
  assert.equal(closingQty(entries, 1, 100), 30); // no double count
  const [row] = summariseStock(entries);
  assert.equal(row.ownClosing, 20);
  assert.equal(row.supplierLotClosing, 10);
  assert.equal(row.rate, 180); // transfer price
  assert.equal(row.value, 5400);
  assert.equal(unsoldRemaining(purchases, transfers).get(2), 10);
});

test("later own sale: stock out from own lot, closing = remaining supplier lot", () => {
  const entries = buildStockEntries({ purchases, sales, manual, ownPartyIds: [99] });
  assert.equal(closingQty(entries, 1, 100), 10);
  const [row] = summariseStock(entries);
  assert.equal(row.ownClosing, 0);
  assert.equal(row.supplierLotClosing, 10);
});

test("carry-over unsold sold next day is not counted in twice", () => {
  const rows = [
    ...purchases.slice(0, 2),
    { id: 5, shopId: 1, partyId: 10, productId: 100, quantity: "30", price: "210", total: "6300",
      commissionPercent: "10", commission: "630", netAmount: "5670",
      purchaseDate: "2026-12-30T05:00:00Z", billNumber: "SB-0003", lineType: "sold" },
  ];
  const entries = buildStockEntries({
    purchases: rows,
    sales: [...sales.slice(0, 1),
      { id: 3, shopId: 1, partyId: 10, productId: 100, quantity: "30", price: "210", total: "6300",
        saleDate: "2026-12-30T04:00:00Z", billNo: "BILL-3" }],
  });
  assert.equal(closingQty(entries, 1, 100), 0);
  assert.equal(unsoldRemaining(rows, []).get(2), 0);
});

test("P&L: stock excluded, transferred payable counted once, own bill excluded", () => {
  const pl = computeProfitLoss({
    sales: sales.map((s) => ({ ...s })),
    purchases: purchases.map((p) => ({ ...p, isOwnSupplier: p.partyId === 99 })),
    expenses: [], collections: [], supplierPayments: [],
  });
  assert.equal(pl.salesRevenue, 18400);
  assert.equal(pl.grossPurchases, 17600);
  assert.equal(pl.commission, 1760);
  assert.equal(pl.netPayable, 15755);
  assert.equal(pl.netProfit, 2645);
});

test("supplier bill print/PDF/WhatsApp shows stock section, totals exclude stock", () => {
  const bill: any = {
    billKey: "10|SB-0001|2026-12-29", shopId: 1, partyId: 10, billNumber: "SB-0001",
    billDate: "2026-12-29", purchaseDate: "2026-12-29T05:00:00Z",
    items: purchases.slice(0, 3), gross: 17600, commission: 1760, commissionPercent: "10",
    marketFee: 85, transport: 0, iceCharges: 0, boxCharges: 0,
    netAmount: 15755, paidAmount: 0, balancePayable: 15755,
  };
  const party = { id: 10, name: "Supplier A", mobile: "9876543210" };
  const products = [{ id: 100, tamilName: "சங்கரா", englishName: "Sankara", unit: "kg" }];
  const shop = { name: "RA Fisheries", branchName: "Kasivilangi Market" };
  for (const lang of ["en", "ta"] as const) {
    const doc = buildSupplierBillDocument({ bill, party, products, shop, lang });
    assert.equal(doc.items?.length, 2); // sold + transferred
    assert.equal(doc.stockItems?.length, 1);
    assert.equal(doc.stockItems?.[0].qty, 10); // remaining after transfer
    const html = buildBillHtml(doc, "");
    assert.match(html, lang === "en" ? /Stock \/ Not Sold — payment not due now/ : /இருப்பு \/ விற்பனையாகவில்லை/);
    assert.match(html, /15,755/);
    const svg = buildSupplierBillSvgPages(doc).join("");
    assert.match(svg, lang === "en" ? /Stock \/ Not Sold/i : /இருப்பு/);
    const caption = buildSupplierBillCaption({ bill, party, shopName: "RA Fisheries", lang });
    assert.match(caption, lang === "en" ? /Stock \/ Not Sold \(payment not due now\): 10 kg/ : /இருப்பு/);
  }
});

test("retained stock rotten: remaining reduces, wastage out, adjustment money-only", () => {
  const losses = [{ id: 1, stockPurchaseId: 2, quantity: "10", status: "active" }];
  assert.equal(unsoldRemaining(purchases, transfers, losses).get(2), 0); // 30-20 transfer-10 rotten
  const entries = buildStockEntries({
    purchases: [...purchases.slice(0, 3),
      { id: 9, shopId: 1, partyId: 10, productId: 100, quantity: "10", price: "180",
        total: "0", netAmount: "-1800", purchaseDate: "2026-12-29T05:00:00Z",
        billNumber: "SB-0001", lineType: "waste_adjustment" }],
    sales: sales.slice(0, 1), losses, ownPartyIds: [99],
    manual: [...manual,
      { id: 3, shopId: 1, productId: 100, partyId: 10, stockType: "supplier_lot",
        movementType: "wastage", quantity: "-10", rate: "180",
        movementDate: "2026-12-30T10:00:00Z", refNo: "WASTE-1" }],
  });
  assert.equal(closingQty(entries, 1, 100), 20); // own 20, lot 0 after rotten
  const [row] = summariseStock(entries);
  assert.equal(row.ownClosing, 20);
  assert.equal(row.supplierLotClosing, 0);
  assert.equal(row.wastage, 10);
});
