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

test("payment QR at bottom of bill PDF; no consolidated title", async () => {
  const QRCode = (await import("qrcode")).default;
  const upiUri = "upi://pay?pa=shop@okhdfcbank&pn=KMM&am=89560.00&cu=INR";
  const qrDataUrl = await QRCode.toDataURL(upiUri, { width: 360, margin: 1 });
  const doc = buildSaleBillDocument({
    billData, shop, lang: "en",
    paymentQr: { qrDataUrl, amount: 89560, upiId: "shop@okhdfcbank", payUrl: "https://sandhaibook.com/pay/abc" },
  });
  assert.equal(doc.titleEn, "Sales Bill");
  assert.equal(doc.paymentQr?.amount, 89560);
  const { buildBillHtml } = await import("../shared/print-documents");
  const html = buildBillHtml(doc, "");
  assert.ok(html.includes("Scan to Pay"));
  assert.ok(html.includes("₹89,560"));
  assert.ok(html.includes("UPI: shop@okhdfcbank"));
  assert.ok(html.includes("https://sandhaibook.com/pay/abc"));
  assert.ok(html.includes(qrDataUrl.slice(0, 60)));
  assert.ok(!html.includes("Consolidated"));
  const svg = buildSupplierBillSvgPages(doc).join("");
  assert.ok(svg.includes("Scan to Pay"));
  assert.ok(svg.includes("<image"));
  assert.ok(svg.includes("shop@okhdfcbank"));
  // QR sits below the summary/words, above the signature row.
  assert.ok(html.indexOf('class="pay-qr"') > html.indexOf("Amount in Words"));
  assert.ok(html.indexOf('class="pay-qr"') < html.indexOf('class="sig-row"'));
  const ta = buildBillHtml(buildSaleBillDocument({
    billData, shop, lang: "ta",
    paymentQr: { qrDataUrl, amount: 89560, upiId: "shop@okhdfcbank", payUrl: null },
  }), "");
  assert.ok(ta.includes("ஸ்கேன் செய்து செலுத்தவும்"));
  assert.ok(!ta.includes("ஒருங்கிணைந்த"));
  // No QR when payments not set up / nothing due.
  const noQr = buildBillHtml(buildSaleBillDocument({ billData, shop, lang: "en" }), "");
  assert.ok(!noQr.includes("Scan to Pay"));
});
