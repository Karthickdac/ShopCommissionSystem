import { test } from "node:test";
import assert from "node:assert/strict";

process.env.SESSION_SECRET = process.env.SESSION_SECRET || "test-session-secret";
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || "test-encryption-key-0123456789";

const {
  buildSupplierBillCaption,
  buildSupplierBillDocument,
  buildSupplierBillSvgPages,
  generateSupplierBillPdf,
  selectSupplierBill,
  supplierBillAmounts,
  supplierBillDedupeKey,
  supplierBillPdfFilename,
} = await import("../server/supplier-bill-whatsapp");
const { isPdfMedia, pdfBufferFromDataUrl, pdfDataUrl } =
  await import("../server/whatsapp/media");

const shop = {
  name: "YAZN Fisheries",
  tamilName: "யாஸ்ன் மீன் வியாபாரம்",
  businessName: "YAZN Fisheries",
  branchName: "Dindigul",
  address: "Fish Market, Dindigul",
  phone: "9000000001",
  tradeLabel: "Fish Market",
  tradeLabelTa: "மீன் சந்தை",
  brandColor: "#0d9488",
};
const party = {
  id: 7, shopId: 3, name: "அலி முகமது", mobile: "9876543210", address: "Nagapattinam",
};
const products = [
  { id: 1, shopId: 3, tamilName: "வஞ்சிரம்", englishName: "Seer Fish", unit: "kg" },
  { id: 2, shopId: 3, tamilName: "நண்டு", englishName: "Crab", unit: "kg" },
  { id: 3, shopId: 3, tamilName: "இறால்", englishName: "Prawn", unit: "box" },
];
const bill: any = {
  billKey: "7|SB-0042|2026-12-28",
  shopId: 3,
  partyId: 7,
  billNumber: "SB-0042",
  billDate: "2026-12-28",
  purchaseDate: new Date("2026-12-28T05:00:00Z"),
  items: [
    { productId: 1, quantity: "10", price: "600", total: "6000", unit: "kg" },
    { productId: 2, quantity: "5", price: "400", total: "2000", unit: "kg" },
    { productId: 3, quantity: "2", price: "750", total: "1500", unit: "box" },
  ],
  gross: 9500,
  commission: 950,
  commissionPercent: "10",
  marketFee: 100,
  transport: 250,
  iceCharges: 80,
  boxCharges: 70,
  charges: 500,
  netAmount: 8050,
  paidAmount: 5000,
  balancePayable: 3050,
};

test("supplier bill amounts foot: gross - commission - charges = net, paid/balance", () => {
  const a = supplierBillAmounts(bill);
  assert.equal(a.gross, 9500);
  assert.equal(a.commission, 950);
  assert.equal(a.otherCharges, 500);
  assert.equal(a.totalCharges, 1450);
  assert.equal(a.net, 8050);
  assert.equal(a.paid, 5000);
  assert.equal(a.balance, 3050);
  // Residual adjustment keeps a legacy/edited bill footing to stored net.
  const adjusted = supplierBillAmounts({ ...bill, netAmount: 8000 });
  assert.equal(adjusted.adjustment, 50);
  assert.equal(adjusted.gross - adjusted.commission - adjusted.otherCharges, adjusted.net);
});

test("document + caption in chosen language only (EN and TA)", () => {
  const en = buildSupplierBillDocument({ bill, party, products, shop, lang: "en" });
  assert.equal(en.lang, "en");
  assert.equal(en.paper, "A4");
  assert.deepEqual(en.items?.map((i) => i.name), ["Seer Fish", "Crab", "Prawn"]);
  assert.equal(en.items?.[2].unit, "box");
  const enCaption = buildSupplierBillCaption({ bill, party, shopName: shop.name, lang: "en" });
  for (const v of ["YAZN Fisheries", "SB-0042", "28/12/2026", "₹9,500.00", "₹950.00",
    "₹500.00", "₹8,050.00", "₹5,000.00", "₹3,050.00", "Bill PDF attached."]) {
    assert.ok(enCaption.includes(v), v);
  }
  assert.ok(enCaption.length <= 1024, "within WhatsApp caption limit");

  const ta = buildSupplierBillDocument({ bill, party, products, shop, lang: "ta" });
  assert.equal(ta.lang, "ta");
  assert.deepEqual(ta.items?.map((i) => i.name), ["வஞ்சிரம்", "நண்டு", "இறால்"]);
  const taCaption = buildSupplierBillCaption({
    bill, party, shopName: shop.tamilName, lang: "ta",
  });
  for (const v of ["யாஸ்ன் மீன் வியாபாரம்", "சப்ளையர் பில் SB-0042", "மொத்த தொகை: ₹9,500.00",
    "கமிஷன்: ₹950.00", "நிலுவை: ₹3,050.00", "பில் PDF இணைக்கப்பட்டுள்ளது."]) {
    assert.ok(taCaption.includes(v), v);
  }
  const taSvg = buildSupplierBillSvgPages(ta).join("");
  for (const v of ["சப்ளையர் பில்", "வஞ்சிரம்", "கமிஷன்", "சந்தை கட்டணம்",
    "நிகர செலுத்த வேண்டிய தொகை", "செலுத்திய தொகை", "₹3,050.00", "நன்றி!"]) {
    assert.ok(taSvg.includes(v), v);
  }
  assert.ok(!taSvg.includes("Supplier Bill"), "no English title in Tamil PDF");
  const enSvg = buildSupplierBillSvgPages(en).join("");
  for (const v of ["SUPPLIER BILL", "Seer Fish", "Commission", "Market Fee",
    "Net Payable", "Paid Amount", "Balance Payable", "₹8,050.00", "Thank You!"]) {
    assert.ok(enSvg.includes(v), v);
  }
});

test("serverless fallback produces a real multi-page PDF without Chromium", async () => {
  const manyItems = {
    ...bill,
    items: Array.from({ length: 60 }, (_, i) => ({
      productId: (i % 3) + 1, quantity: "1", price: "100", total: "100", unit: "kg",
    })),
    gross: 6000, commission: 600, marketFee: 0, transport: 0,
    iceCharges: 0, boxCharges: 0, netAmount: 5400, paidAmount: 0, balancePayable: 5400,
  };
  const doc = buildSupplierBillDocument({
    bill: manyItems, party, products, shop, lang: "ta",
  });
  const pages = buildSupplierBillSvgPages(doc);
  assert.ok(pages.length >= 2, `paginated (${pages.length} pages)`);
  const { buffer, engine } = await generateSupplierBillPdf(doc, { forceFallback: true });
  assert.equal(engine, "svg-pdf");
  assert.equal(buffer.subarray(0, 5).toString("utf8"), "%PDF-");
  assert.ok(buffer.includes(Buffer.from("/Subtype /Image")), "page images embedded");
  assert.ok(buffer.includes(Buffer.from(`/Count ${pages.length}`)), "page count matches");
  assert.ok(buffer.length > 20_000, "non-trivial PDF bytes");
});

test("dedupe key is stable per bill version and changes when amounts change", () => {
  const base = { shopId: 3, partyId: 7, bill, lang: "en" as const, mobile: party.mobile };
  assert.equal(supplierBillDedupeKey(base), supplierBillDedupeKey({ ...base }));
  assert.notEqual(
    supplierBillDedupeKey(base),
    supplierBillDedupeKey({ ...base, bill: { ...bill, paidAmount: 6000, balancePayable: 2050 } }),
  );
  assert.notEqual(
    supplierBillDedupeKey(base),
    supplierBillDedupeKey({ ...base, lang: "ta" }),
  );
  assert.equal(supplierBillPdfFilename(bill), "supplier-bill-SB-0042-2026-12-28.pdf");
});

test("bill selection is exact; ambiguous numbers require the date", () => {
  const other = { ...bill, billKey: "7|SB-0042|2026-12-29", billDate: "2026-12-29" };
  assert.equal(selectSupplierBill([bill], 7, "SB-0042").bill, bill);
  assert.equal(selectSupplierBill([bill, other], 7, "SB-0042", "2026-12-29").bill, other);
  assert.equal(selectSupplierBill([bill, other], 7, "SB-0042").status, 400);
  assert.equal(selectSupplierBill([bill], 8, "SB-0042").status, 404);
  assert.equal(selectSupplierBill([bill], 7, "SB-9999").status, 404);
});

test("PDF media detection: URL and queued data-URL bytes, never plain text", () => {
  const pdf = Buffer.from("%PDF-1.4 fixture");
  const dataUrl = pdfDataUrl(pdf);
  assert.equal(isPdfMedia(dataUrl, "supplier-bill.pdf"), true);
  assert.equal(isPdfMedia("https://files.example/bill.pdf?sig=1", null), true);
  assert.equal(isPdfMedia(null, "supplier-bill.pdf"), false);
  assert.equal(isPdfMedia("https://files.example/bill.jpg", "bill.jpg"), false);
  assert.deepEqual(pdfBufferFromDataUrl(dataUrl), pdf);
  assert.equal(pdfBufferFromDataUrl("data:application/pdf;base64,aGVsbG8="), null);
});
