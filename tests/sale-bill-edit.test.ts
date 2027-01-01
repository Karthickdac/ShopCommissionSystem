// Sale-bill edit: add new item to an existing bill, totals + stock delta.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validateSaleBillEdit, saleBillEditTotal, saleBillEditLineTotal, saleBillEditStockDeltas,
} from "../shared/sale-bill-edit";

const originals = [
  { id: 11, productId: 1, quantity: "10", wastageQuantity: "0" }, // Sankara 10kg
  { id: 12, productId: 2, quantity: "5", wastageQuantity: "0.5" }, // Ayilai 5kg
];

test("add new item: validates and total includes the new line", () => {
  const items = [
    { id: 11, productId: 1, partyId: 3, quantity: 10, price: 200 },
    { id: 12, productId: 2, partyId: 3, quantity: 5, price: 100 },
    { id: null, productId: 4, partyId: 3, quantity: 2.5, price: 280 }, // new
  ];
  assert.equal(validateSaleBillEdit([11, 12], items), null);
  assert.equal(saleBillEditTotal(items), 2000 + 500 + 700);
});

test("stock delta: only the new/increased quantity needs stock", () => {
  const items = [
    { id: 11, productId: 1, partyId: 3, quantity: 12, price: 200 }, // +2
    // id 12 removed -> its 5.5kg returns to stock, no check needed
    { id: null, productId: 4, partyId: 3, quantity: 2.5, price: 280 }, // new
  ];
  const deltas = saleBillEditStockDeltas(originals, items);
  assert.equal(deltas.get(1), 2);
  assert.equal(deltas.get(4), 2.5);
  assert.equal(deltas.has(2), false);
});

test("stock delta: product change checks full qty of the new product", () => {
  const items = [
    { id: 11, productId: 9, partyId: 3, quantity: 10, price: 200 },
    { id: 12, productId: 2, partyId: 3, quantity: 5, price: 100, wastageQuantity: 0.5 },
  ];
  const deltas = saleBillEditStockDeltas(originals, items);
  assert.equal(deltas.get(9), 10);
  assert.equal(deltas.size, 1);
});

test("validation rejects blank new item, foreign line and empty bill", () => {
  assert.match(
    validateSaleBillEdit([11], [{ id: 11, productId: 1, partyId: 3, quantity: 1, price: 10 },
      { id: null, productId: 0, partyId: 3, quantity: 0, price: 0 }])!,
    /product/i);
  assert.match(
    validateSaleBillEdit([11], [{ id: 99, productId: 1, partyId: 3, quantity: 1, price: 10 }])!,
    /belong/i);
  assert.match(validateSaleBillEdit([11], [])!, /at least one/i);
});

test("multi-supplier bill: per-item party validated, totals foot", async () => {
  const { validateIndividualSale, groupBulkRows } = await import("../shared/sale-entry");
  const items = [
    { productId: 1, partyId: 10, quantity: 4, price: 200 },  // RVA-KKL
    { productId: 2, partyId: 20, quantity: 2, price: 100 },  // another supplier
  ];
  assert.deepEqual(validateIndividualSale({ customerId: 7, partyId: null, items }), []);
  assert.ok(validateIndividualSale({
    customerId: 7, partyId: null,
    items: [{ productId: 1, partyId: null, quantity: 1, price: 10 }],
  }).includes("party_required"));
  const { bills, grandTotal } = groupBulkRows([
    { customerId: 7, productId: 1, partyId: 10, quantity: 4, price: 200 },
    { customerId: 7, productId: 2, partyId: 20, quantity: 2, price: 100 },
  ]);
  assert.equal(bills.length, 1, "one customer bill across suppliers");
  assert.deepEqual(bills[0].items.map((i) => i.partyId), [10, 20]);
  assert.equal(grandTotal, 1000);
});

test("total: comma-formatted rate/qty and rounded lines foot exactly", () => {
  const items = [
    { id: 11, productId: 1, partyId: 3, quantity: "25" as any, price: "1,000" as any },
    { id: 12, productId: 2, partyId: 3, quantity: 2.25, price: 333.33 },
    { id: null, productId: 4, partyId: 3, quantity: 1.5, price: 200 },
  ];
  assert.equal(saleBillEditLineTotal(items[0]), 25000);
  assert.equal(saleBillEditTotal(items), 25000 + 749.99 + 300);
});
