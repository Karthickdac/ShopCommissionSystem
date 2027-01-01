import { test } from "node:test";
import assert from "node:assert/strict";

process.env.SESSION_SECRET = process.env.SESSION_SECRET || "test-session-secret";
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || "test-encryption-key-0123456789";

const {
  buildSaleBillCaption, buildSaleBillDocument, generateSaleBillPdf,
  saleBillDedupeKey, saleBillPdfFilename, saleBillTotals,
} = await import("../server/sale-bill-whatsapp");
const { buildSupplierBillSvgPages } = await import("../server/supplier-bill-whatsapp");

const shop = {
  name: "KMM Fish Traders", businessName: "KMM Fish Traders",
  branchName: "Anna Fish Market", address: "Anna Fish Market, Dindigul",
  phone: "9994646156", tradeLabel: "Fish Market", tradeLabelTa: "மீன் சந்தை",
};
// Karthick's example bill BILL-000002 (GM Round Road, 01/01/2027).
const billData = {
  customer: { id: 1, name: "GM Round Road", englishName: "GM Round Road", mobile: "9000000001" },
  billNo: "BILL-000002",
  date: new Date("2027-01-01T06:00:00Z"),
  total: 89560, previousBalance: 0, totalCollected: 0,
  billItems: [
    ["Kilaathi(Koli,Leather)", "கிளாத்தி(கோலி,லெதர்)", 25, 320],
    ["Kanni Ayilai", "கண்ணி அயிலை", 25, 200],
    ["Vanjaram-M(VJ-II)", "வஞ்சிரம்-M(VJ-II)", 25, 1000],
    ["Prawn(30-40)", "இறால்(30-40)", 20.5, 750],
    ["Prawn(40-50)", "இறால்(40-50)", 3, 500],
    ["Blue Crab", "நீல நண்டு", 20, 850],
    ["Maththi", "மத்தி", 22.5, 250],
    ["Romeyo", "ரோமியோ", 18, 420],
    ["Nethili-B", "நெத்திலி-B", 15, 300],
  ].map(([englishName, tamilName, quantity, price]: any) => ({
    product: { englishName, tamilName, unit: "kg" },
    quantity, price, total: quantity * price,
  })),
};

test("caption is summary only — no item details, clean money", () => {
  const caption = buildSaleBillCaption({ billData, shopName: shop.name, lang: "en" });
  for (const v of ["KMM Fish Traders", "BILL-000002", "01/01/2027", "GM Round Road",
    "Bill Amount: ₹89,560", "Previous Balance: ₹0", "Current Balance: ₹89,560",
    "Bill PDF with item details attached."]) {
    assert.ok(caption.includes(v), v);
  }
  for (const item of ["Kilaathi", "Vanjaram", "Prawn", "Items Purchased", "₹320", ".00"]) {
    assert.ok(!caption.includes(item), `caption must not contain ${item}`);
  }
  assert.ok(caption.length <= 1024);
  const ta = buildSaleBillCaption({ billData, shopName: shop.name, lang: "ta" });
  assert.ok(ta.includes("பில் தொகை: ₹89,560"));
  assert.ok(ta.includes("பில் PDF இணைக்கப்பட்டுள்ளது"));
  assert.ok(!ta.includes("வஞ்சிரம்"));
});

test("document carries every item and foots to the bill total", () => {
  const t = saleBillTotals(billData);
  assert.equal(t.lines.reduce((s, l) => s + l.total, 0), 89560);
  assert.equal(t.currentBalance, 89560);
  const doc = buildSaleBillDocument({ billData, shop, lang: "en" });
  assert.equal(doc.items?.length, 9);
  assert.equal(doc.items?.[0].name, "Kilaathi(Koli,Leather)");
  const svg = buildSupplierBillSvgPages(doc).join("");
  for (const v of ["KMM Fish Traders", "BILL-000002", "Vanjaram-M(VJ-II)", "Nethili-B", "₹89,560"]) {
    assert.ok(svg.includes(v), v);
  }
  const taDoc = buildSaleBillDocument({ billData, shop, lang: "ta" });
  assert.equal(taDoc.items?.[2].name, "வஞ்சிரம்-M(VJ-II)");
});

test("real PDF generated; filename and dedupe stable per bill version", async () => {
  const doc = buildSaleBillDocument({ billData, shop, lang: "en" });
  const { buffer } = await generateSaleBillPdf(doc);
  assert.equal(buffer.subarray(0, 5).toString("utf8"), "%PDF-");
  assert.ok(buffer.length > 10_000);
  assert.equal(saleBillPdfFilename(billData), "bill-BILL-000002-2027-01-01.pdf");
  const key = saleBillDedupeKey({ shopId: 3, activity: "sale_bill", billData, lang: "en", mobile: "9000000001" });
  assert.equal(key, saleBillDedupeKey({ shopId: 3, activity: "sale_bill", billData, lang: "en", mobile: "9000000001" }));
  assert.notEqual(key, saleBillDedupeKey({
    shopId: 3, activity: "sale_bill", lang: "en", mobile: "9000000001",
    billData: { ...billData, total: 90000 },
  }));
});
