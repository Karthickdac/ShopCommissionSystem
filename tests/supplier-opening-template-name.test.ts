import { test } from "node:test";
import assert from "node:assert/strict";
process.env.SESSION_SECRET = "test-session-secret-0123456789";
process.env.ENCRYPTION_KEY = "test-encryption-key-0123456789";
const { buildBillMessage, buildCollectionMessage, buildPaymentReminderMessage,
  buildSupplierBillMessage, buildSupplierPaymentReminderMessage, buildDailySummaryMessage } =
  await import("../server/whatsapp/messages");
const { normalizeMasterPayload } = await import("../server/master-payload");

const shop = { name: "KMM Fish Traders", branchName: "Anna Fish Market",
  address: "Anna Fish Market, Dindigul", phone: "9994646156" };

test("shop_name is business name, branch/address separate in all templates", () => {
  const msgs = [
    buildBillMessage({ customer: { name: "A" }, billNo: "B1", total: 100, billItems: [] }, "english", shop),
    buildCollectionMessage({ customer: { name: "A" }, amount: 50, remainingBalance: 50 }, "tamil", shop),
    buildPaymentReminderMessage({ customerName: "A", customerEnglishName: "A", placeEnglishName: "Dindigul", outstandingAmount: 100 }, "english", shop),
    buildSupplierBillMessage({ supplierName: "S", billNumber: "SB-1", date: "28/12/2026", itemsList: "x", salesTotal: 100, commissionPercent: 10, commissionAmount: 10, marketFee: 0, transport: 0, iceCharges: 0, boxCharges: 0, netAmount: 90 }, "english", shop),
    buildSupplierPaymentReminderMessage({ supplierName: "S", totalPurchases: 100, paymentsMade: 0, balanceDue: 90, lastBillDate: "28/12/2026", lastBillNumber: "SB-1" }, "tamil", shop),
    buildDailySummaryMessage({ salesCount: 1, totalSales: 100, collectionsCount: 1, totalCollections: 50, totalOutstanding: 50 }, "english", shop),
  ];
  for (const m of msgs) {
    assert.ok(m.includes("KMM Fish Traders"), m);
    assert.ok(!m.includes("{{shop_name}}") && !m.includes("{{branch_name}}"));
  }
  const custom = buildBillMessage({ customer: { name: "A" }, total: 1, billItems: [] }, "english", shop,
    "{{shop_name}} | {{branch_name}} | {{shop_address}}");
  assert.equal(custom, "KMM Fish Traders | Anna Fish Market | Anna Fish Market, Dindigul");
});

test("supplier opening balance payload: payable positive, advance negative, empty zero", () => {
  assert.equal(normalizeMasterPayload("parties", { name: "S", openingBalance: "5000" }).openingBalance, "5000");
  assert.equal(normalizeMasterPayload("parties", { name: "S", openingBalance: "-2000" }).openingBalance, "-2000");
  assert.equal(normalizeMasterPayload("parties", { name: "S", openingBalance: "" }).openingBalance, "0");
});
