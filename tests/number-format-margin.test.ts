import test from "node:test";
import assert from "node:assert/strict";
import { cleanQty, cleanMoney, cleanINR, cleanPercent, inputQty, inputMoney, parseClean } from "../shared/number-format";
import { originalSupplierPrice, supplierMargin } from "../shared/supplier-bill";

test("clean numbers: no padded decimals", () => {
  assert.equal(cleanQty("1.500"), "1.5");
  assert.equal(cleanQty(2.25), "2.25");
  assert.equal(cleanQty("10.000"), "10");
  assert.equal(cleanQty("1.250"), "1.25");
  assert.equal(cleanMoney("220.00"), "220");
  assert.equal(cleanMoney(220.5), "220.5");
  assert.equal(cleanINR(189110), "₹1,89,110");
  assert.equal(cleanINR(-1000), "-₹1,000");
  assert.equal(cleanPercent(12.0), "12");
});

test("original supplier price: voucher weighted avg, active first", () => {
  const vouchers = [
    { partyId: 7, productId: 3, estimatedQuantity: "10", estimatedPrice: "200", isActive: true },
    { partyId: 7, productId: 3, estimatedQuantity: "30", estimatedPrice: "220", isActive: true },
    { partyId: 7, productId: 3, estimatedQuantity: "99", estimatedPrice: "999", isActive: false },
    { partyId: 8, productId: 3, estimatedQuantity: "10", estimatedPrice: "50", isActive: true },
  ];
  assert.equal(originalSupplierPrice({ partyId: 7, productId: 3, vouchers }), 215);
});

test("original supplier price falls back to latest earlier bill line, else null", () => {
  const billLines = [
    { partyId: 7, productId: 3, price: "180", purchaseDate: "2026-12-30", lineType: "sold" },
    { partyId: 7, productId: 3, price: "190", purchaseDate: "2026-12-31", lineType: "sold" },
  ];
  assert.equal(originalSupplierPrice({ partyId: 7, productId: 3, billLines }), 190);
  assert.equal(originalSupplierPrice({ partyId: 7, productId: 9, billLines }), null);
});

test("margin per unit, total and percent; null without supplier price", () => {
  assert.deepEqual(supplierMargin({ supplierPrice: 200, soldPrice: 250, quantity: 1.5 }),
    { perUnit: 50, total: 75, percent: 25 });
  assert.deepEqual(supplierMargin({ supplierPrice: 220, soldPrice: 200, quantity: 2 }),
    { perUnit: -20, total: -40, percent: -9.1 });
  assert.equal(supplierMargin({ supplierPrice: null, soldPrice: 250, quantity: 1 }), null);
});

test("input values are ungrouped and comma-safe (rate 1000 bug)", () => {
  assert.equal(inputMoney(1000), "1000");
  assert.equal(inputMoney("1,89,110"), "189110");
  assert.equal(inputQty("1,000.500"), "1000.5");
  assert.equal(parseClean("1,000"), 1000);
  assert.equal(parseClean(cleanMoney(189110)), 189110);
});
