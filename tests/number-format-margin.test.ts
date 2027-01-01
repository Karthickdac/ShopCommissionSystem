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

test("margin = Sold Avg - Edit Price per unit, total and percent", () => {
  // Kilaathi: sold avg 320, edit (supplier) 280, 25kg
  assert.deepEqual(supplierMargin({ soldAvgPrice: 320, editPrice: 280, quantity: 25 }),
    { perUnit: 40, total: 1000, percent: 14.3 });
  assert.deepEqual(supplierMargin({ soldAvgPrice: 200, editPrice: 220, quantity: 2 }),
    { perUnit: -20, total: -40, percent: -9.1 });
  assert.equal(supplierMargin({ soldAvgPrice: null, editPrice: 250, quantity: 1 }), null);
});

test("input values are ungrouped and comma-safe (rate 1000 bug)", () => {
  assert.equal(inputMoney(1000), "1000");
  assert.equal(inputMoney("1,89,110"), "189110");
  assert.equal(inputQty("1,000.500"), "1000.5");
  assert.equal(parseClean("1,000"), 1000);
  assert.equal(parseClean(cleanMoney(189110)), 189110);
});

test("supplier price family match: voucher classified differently from sale", () => {
  const products = [
    { id: 1, englishName: "Kilaathi(Koli,Leather)", tamilName: "கிளாத்தி(கோலி,லெதர்)" },
    { id: 2, englishName: "Belt Mural (P.Koli)", tamilName: "பெல்ட் முரல்" },
    { id: 3, englishName: "Prawn(40-50)", tamilName: "இறால்(40-50)" },
    { id: 4, englishName: "Prawn(30-40)", tamilName: "இறால்(30-40)" },
    { id: 5, englishName: "Blue Crab", tamilName: "நீல நண்டு" },
    { id: 6, englishName: "Dot Crab", tamilName: "நண்டு" },
    { id: 7, englishName: "Vanjaram-M(VJ-II)", tamilName: "வஞ்சிரம்-M" },
    { id: 8, englishName: "Prawn(70-80)", tamilName: "இறால்(70-80)" },
  ];
  const vouchers = [
    { partyId: 9, productId: 2, estimatedQuantity: "150", estimatedPrice: "280", isActive: true },
    { partyId: 9, productId: 4, estimatedQuantity: "20.5", estimatedPrice: "680", isActive: true },
    { partyId: 9, productId: 8, estimatedQuantity: "3", estimatedPrice: "420", isActive: true },
    { partyId: 9, productId: 6, estimatedQuantity: "20", estimatedPrice: "750", isActive: true },
    { partyId: 9, productId: 7, estimatedQuantity: "26", estimatedPrice: "880", isActive: true },
  ];
  // Kilaathi sale <- P.Koli voucher
  assert.equal(originalSupplierPrice({ partyId: 9, productId: 1, vouchers, products, soldQuantity: 25 }), 280);
  // Prawn(40-50) sold 3kg: qty-closest family voucher (3kg @420) beats 20.5kg @680
  assert.equal(originalSupplierPrice({ partyId: 9, productId: 3, vouchers, products, soldQuantity: 3 }), 420);
  // Blue Crab sale <- Dot Crab (Nandu) voucher
  assert.equal(originalSupplierPrice({ partyId: 9, productId: 5, vouchers, products, soldQuantity: 20 }), 750);
  // Vanjaram: Sold Avg 1000 - Edit Price 880 = +120/kg, total 3000
  assert.deepEqual(supplierMargin({ soldAvgPrice: parseClean("1,000"), editPrice: 880, quantity: 25 }),
    { perUnit: 120, total: 3000, percent: 13.6 });
});
