// Individual + Bulk Sale Entry: one bill per customer with ALL items,
// bulk grouping/totals, paste import, draft restore, WhatsApp 2-item bill.
import { test } from "node:test";
import assert from "node:assert/strict";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "test-session-secret-0123456789";
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || "test-encryption-key-0123456789";

const {
  validateIndividualSale, individualTotal, groupBulkRows,
  parseBulkPaste, serializeBulkDraft, parseBulkDraft,
} = await import("../shared/sale-entry");
const { buildBillMessage } = await import("../server/whatsapp/messages");

test("individual: 2-item bill validates and totals both items", () => {
  const items = [
    { productId: 1, quantity: 4, price: 200 },
    { productId: 2, quantity: 2, price: 100 },
  ];
  assert.deepEqual(validateIndividualSale({ customerId: 7, partyId: 3, items }), []);
  assert.equal(individualTotal(items), 1000);
  assert.ok(validateIndividualSale({ customerId: null, partyId: 3, items }).includes("customer_required"));
  assert.ok(validateIndividualSale({
    customerId: 7, partyId: 3,
    items: [{ productId: 1, quantity: 0, price: 200 }],
  }).includes("item_incomplete"));
});

test("individual: WhatsApp bill message contains BOTH items", () => {
  const msg = buildBillMessage({
    customer: { name: "RM விஜி", englishName: "RM Viji" },
    billItems: [
      { product: { tamilName: "சங்கரா", englishName: "Sankara", unit: "kg" }, quantity: 4, price: 200, total: 800 },
      { product: { tamilName: "அயில", englishName: "Ayilai", unit: "kg" }, quantity: 2, price: 100, total: 200 },
    ],
    total: 1000, billNo: "BILL-000777", previousBalance: 39610, totalCollected: 0,
  } as any, "tamil", { name: "YAZN Fisheries- Dindigul" } as any);
  assert.ok(msg.includes("சங்கரா") && msg.includes("அயில"), "both item names");
  assert.ok(msg.includes("800.00") && msg.includes("200.00") && msg.includes("1000.00"), "amounts foot");
  assert.ok(msg.includes("40610.00"), "current balance = previous + bill");
});

test("bulk: 3 customers group into 3 bills, totals and balances foot", () => {
  const rows = [
    { customerId: 1, productId: 10, quantity: 5, price: 200 },   // 1000
    { customerId: 2, productId: 11, quantity: 3, price: 150 },   // 450
    { customerId: 1, productId: 11, quantity: 2, price: 100 },   // 200 -> cust1 bill 1200, 2 items
    { customerId: 3, productId: 10, quantity: 1, price: 500 },   // 500
    { customerId: null, productId: null, quantity: 0, price: 0 }, // empty, ignored
    { customerId: 2, productId: null, quantity: 2, price: 0 },   // incomplete
  ];
  const { bills, incompleteRows, grandTotal } = groupBulkRows(rows as any);
  assert.equal(bills.length, 3, "one bill per customer");
  assert.equal(bills[0].customerId, 1);
  assert.equal(bills[0].items.length, 2, "customer 1 bill carries both items");
  assert.equal(bills[0].total, 1200);
  assert.equal(bills[1].total, 450);
  assert.equal(bills[2].total, 500);
  assert.equal(grandTotal, 2150);
  assert.deepEqual(incompleteRows, [5]);
});

test("bulk: paste from Excel/CSV parses rows, skips header", () => {
  const pasted = parseBulkPaste(
    "Customer\tFish\tQty\tRate\nRM Viji\tSankara\t4\t200\nAnu Raja,Ayilai,2,100\n",
  );
  assert.equal(pasted.length, 2);
  assert.deepEqual(pasted[0], { customerName: "RM Viji", productName: "Sankara", quantity: 4, price: 200 });
  assert.equal(pasted[1].quantity, 2);
});

test("bulk: draft autosave round-trips (refresh restore)", () => {
  const draft = {
    date: "2026-12-27", partyId: 3, placeId: 5,
    rows: [
      { customerId: 1, productId: 10, quantity: 5, price: 200 },
      { customerId: null, productId: null, quantity: 0, price: 0 },
    ],
    savedAt: "2026-12-27T06:00:00.000Z",
  };
  assert.deepEqual(parseBulkDraft(serializeBulkDraft(draft as any)), draft);
  assert.equal(parseBulkDraft("not json"), null);
  assert.equal(parseBulkDraft(null), null);
});
