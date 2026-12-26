// Template data-completeness audit: every builder must render ALL rows and
// fields (multi-row fixtures, long Tamil names), totals must foot, and no
// unfilled {{variables}} may reach a customer/supplier.
import { test } from "node:test";
import assert from "node:assert/strict";
process.env.SESSION_SECRET = "test-session-secret-0123456789";
process.env.ENCRYPTION_KEY = "test-encryption-key-0123456789";
delete process.env.SHOP_UPI_ID;

const {
  buildBillMessage, buildCollectionMessage, buildPaymentReminderMessage,
  buildSupplierBillMessage, buildSupplierPaymentReminderMessage, buildDailySummaryMessage,
} = await import("../server/whatsapp/messages");
const { templateStorage } = await import("../server/template-storage");
const {
  buildBillHtml, buildReportHtml, buildNetBalanceHtml, buildNetBalanceGroups, fontFaceCss,
} = await import("../shared/print-documents");
const { billDocumentFromData, buildSvgBillImage, billImageService } = await import("../server/bill-image-service");
const {
  createSupplierBillHTML, createCustomerWiseSalesReportHTML, createNetBalanceReportHTML,
} = await import("../server/pdf-generator");
const {
  supplierBillDocument, collectionReceiptDocument, supplierPaymentReceiptDocument,
  billPrintHtml, reportPrintHtml,
} = await import("../client/src/utils/document-print");

const shop = { name: "Seaarusi Sea Foods", phone: "9876543210", address: "Harbour Road, Dindigul" };
const printShop = { name: "Seaarusi Sea Foods", tamilName: "சீஅருசி கடல் உணவுகள்", phone: "9876543210", address: "Harbour Road" };
const fontCss = fontFaceCss((f) => `/fonts/${f}`);

// 4 items, long Tamil names, one HTML-hostile name. Sum = 6500.
const ITEMS = [
  { tamilName: "வஞ்சிரம் பெரிய அளவு சிறப்பு தரம் கடல் மீன்", englishName: "Seer Fish Premium Large", unit: "kg", quantity: 2.5, price: 600, total: 1500 },
  { tamilName: "நெத்திலி சிறிய மீன் உலர்த்தியது", englishName: "Anchovy Dried", unit: "kg", quantity: 10, price: 180, total: 1800 },
  { tamilName: "இறால் பெரிய வகை கடல் இறால்", englishName: "Sea Prawns Large", unit: "box", quantity: 3.25, price: 800, total: 2600 },
  { tamilName: "நண்டு <b>&\"சிறப்பு\"", englishName: "Crab <Special>", unit: "kg", quantity: 1.5, price: 400, total: 600 },
];
const ITEMS_TOTAL = ITEMS.reduce((s, i) => s + i.total, 0); // 6500
const billItems = ITEMS.map((i) => ({
  product: { tamilName: i.tamilName, englishName: i.englishName, unit: i.unit },
  quantity: i.quantity, price: i.price, total: i.total,
}));
const noPlaceholders = (s: string, label: string) =>
  // "{{" = unfilled template var; "${" = leaked JS template literal (CSS).
  // ("}}" is legitimate in CSS, so it is not checked.)
  assert.ok(!s.includes("{{") && !s.includes("${"), `${label}: unfilled placeholder in:\n${s}`);
const occurrences = (s: string, sub: string) => s.split(sub).length - 1;

// ---------------------------------------------------------------- WhatsApp
for (const lang of ["english", "tamil"] as const) {
  test(`whatsapp sale bill (${lang}): all 4 items qty/unit/rate/amount, balances foot`, () => {
    const msg = buildBillMessage({
      customer: { name: "முருகன் செல்வம்", englishName: "Murugan Selvam" },
      billItems, total: ITEMS_TOTAL, billNo: "BILL-000123",
      previousBalance: 2000, totalCollected: 1000, date: "20/12/2026",
    }, lang, shop);
    for (const [idx, i] of ITEMS.entries()) {
      const name = lang === "tamil" ? i.tamilName : i.englishName;
      assert.ok(msg.includes(`${idx + 1}. ${name}`), `row ${idx + 1} name`);
      assert.ok(msg.includes(`${i.quantity} ${i.unit}`), `row ${idx + 1} qty/unit`);
      assert.ok(msg.includes(`₹${i.price.toFixed(2)}`), `row ${idx + 1} rate`);
      assert.ok(msg.includes(`₹${i.total.toFixed(2)}`), `row ${idx + 1} amount`);
    }
    assert.ok(msg.includes("6500.00")); // bill total = items sum
    assert.ok(msg.includes("2000.00")); // previous
    assert.ok(msg.includes("7500.00")); // 2000 + 6500 - 1000 current
    assert.ok(msg.includes("BILL-000123") && msg.includes("20/12/2026"), "bill no + bill date (not today)");
    assert.ok(msg.includes("Seaarusi Sea Foods") && msg.includes("9876543210") && msg.includes("Harbour Road"));
    noPlaceholders(msg, `sale bill ${lang}`);
  });
}

test("whatsapp consolidated bill: repeated-product sale rows all kept, sum foots", () => {
  // Consolidated caller maps one row per sale (same product may repeat).
  const rows = [0, 1, 2, 0].map((k) => billItems[k]);
  const total = rows.reduce((s, r) => s + r.total, 0); // 1500+1800+2600+1500=7400
  const msg = buildBillMessage({
    customer: { name: "முருகன்" }, billItems: rows, total, billNo: "BILL-000124",
    previousBalance: 0, totalCollected: 400,
  }, "tamil", shop);
  assert.equal(occurrences(msg, ITEMS[0].tamilName), 2, "both Seer Fish sale rows present");
  for (const i of ITEMS.slice(0, 3)) assert.ok(msg.includes(i.tamilName));
  assert.ok(msg.includes("7400.00") && msg.includes("7000.00")); // total, 0+7400-400
  noPlaceholders(msg, "consolidated");
});

test("whatsapp sale bill: flat item fields + missing total/date fallbacks foot", () => {
  const msg = buildBillMessage({
    customer: { name: "ராஜா" },
    billItems: ITEMS.map((i) => ({ tamilName: i.tamilName, englishName: i.englishName, unit: i.unit, quantity: String(i.quantity), rate: i.price })),
    billNo: "BILL-9", previousBalance: "500", totalCollected: 0,
  }, "english", shop);
  for (const i of ITEMS) assert.ok(msg.includes(i.englishName), i.englishName);
  assert.ok(msg.includes("6500.00"), "total derived from item qty*rate sum");
  assert.ok(msg.includes("7000.00"), "500 + 6500 current");
  noPlaceholders(msg, "flat bill");
});

for (const lang of ["english", "tamil"] as const) {
  test(`whatsapp supplier/commission bill (${lang}): all item lines + charges foot to net`, () => {
    // Same itemsList shape the routes.ts caller builds (one line per purchase item).
    const itemsList = ITEMS.map((i) =>
      `• ${lang === "tamil" ? i.tamilName : i.englishName}: ${i.quantity} ${i.unit} x ₹${i.price.toFixed(2)} = ₹${i.total.toFixed(2)}`).join("\n");
    const charges = { commissionAmount: 650, marketFee: 100, transport: 200, iceCharges: 50, boxCharges: 50 };
    const net = ITEMS_TOTAL - Object.values(charges).reduce((s, v) => s + v, 0); // 5450
    const msg = buildSupplierBillMessage({
      supplierName: "அலி முகமது", billNumber: "SUP-77", date: "20/12/2026", itemsList,
      salesTotal: ITEMS_TOTAL, commissionPercent: 10, ...charges, netAmount: net,
    }, lang, shop);
    for (const i of ITEMS) {
      assert.ok(msg.includes(lang === "tamil" ? i.tamilName : i.englishName));
      assert.ok(msg.includes(`₹${i.total.toFixed(2)}`));
    }
    for (const v of ["6500.00", "650.00", "100.00", "200.00", "50.00", "5450.00", "SUP-77", "20/12/2026", "அலி முகமது", "Seaarusi Sea Foods"])
      assert.ok(msg.includes(v), v);
    assert.ok(msg.includes("10%") || msg.includes("(10"), "commission percent");
    if (lang === "tamil") assert.ok(msg.includes("சப்ளையர் பில்") && msg.includes("விற்பனை மொத்தம்"), "Tamil template is actually Tamil");
    noPlaceholders(msg, `supplier bill ${lang}`);
  });

  test(`whatsapp collection receipt (${lang}): amount/method/receipt/balance`, () => {
    const msg = buildCollectionMessage({
      customer: { name: "முருகன்" }, amount: 1000, paymentType: "UPI",
      remainingBalance: 7500, receiptNo: "R-501",
    }, lang, shop);
    for (const v of ["1000.00", "UPI", "R-501", "7500.00", "முருகன்", "Seaarusi Sea Foods"])
      assert.ok(msg.includes(v), v);
    noPlaceholders(msg, `collection ${lang}`);
  });

  test(`whatsapp supplier payment reminder (${lang}): purchases-payments=balance, own shop name`, () => {
    const msg = buildSupplierPaymentReminderMessage({
      supplierName: "அலி முகமது", totalPurchases: 20000, paymentsMade: 12550,
      balanceDue: 7450, lastBillDate: "19/12/2026", lastBillNumber: "SUP-76",
    }, lang, shop);
    for (const v of ["20000.00", "12550.00", "7450.00", "19/12/2026", "SUP-76", "அலி முகமது"])
      assert.ok(msg.includes(v), v);
    assert.ok(msg.includes("Seaarusi Sea Foods"), "shop name from shop, not hardcoded");
    assert.ok(!msg.includes("KMM"), "no hardcoded legacy shop name");
    noPlaceholders(msg, `supplier reminder ${lang}`);
  });

  test(`whatsapp customer reminder (${lang}): outstanding + no broken UPI link when unset`, () => {
    const msg = buildPaymentReminderMessage({
      customerName: "முருகன்", customerEnglishName: "Murugan",
      placeEnglishName: "Dindigul", outstandingAmount: 7500,
    }, lang, shop);
    assert.ok(msg.includes("7500.00") && msg.includes("முருகன்") && msg.includes("Seaarusi Sea Foods"));
    assert.ok(!msg.includes("upi://pay?pa=&"), "empty-UPI payment link must not be sent");
    noPlaceholders(msg, `customer reminder ${lang}`);
  });

  test(`whatsapp daily summary (${lang}): every count/amount`, () => {
    const msg = buildDailySummaryMessage({
      salesCount: 42, totalSales: 98765.5, collectionsCount: 17,
      totalCollections: 54321, totalOutstanding: 123456.78, totalExpenses: 2500, expensesCount: 6,
    }, lang, shop);
    for (const v of ["42", "98765.50", "17", "54321.00", "123456.78", "2500.00", "6", "Seaarusi Sea Foods"])
      assert.ok(msg.includes(v), v);
    noPlaceholders(msg, `daily summary ${lang}`);
  });
}

test("whatsapp test/custom template: $-patterns literal, conditionals, leftovers stripped", () => {
  const out = templateStorage.processTemplate(
    "Hi {{customer_name}} total {{total_amount}}{{#if days_overdue}} overdue {{days_overdue}}d{{/if}} {{unknown_var}}",
    { customer_name: "A $& B $' C $$", total_amount: "100.00" },
  );
  assert.equal(out, "Hi A $& B $' C $$ total 100.00 ");
  const out2 = templateStorage.processTemplate(
    "{{#if days_overdue}}overdue {{days_overdue}}d{{/if}}", { days_overdue: 5 });
  assert.equal(out2, "overdue 5d");
});

test("template catalogue: every default template is the real one (no fallback/hardcoded shop)", () => {
  const all = templateStorage.getAllTemplates();
  assert.equal(all.length, 6);
  for (const t of all) {
    assert.ok(!t.englishTemplate.includes("KMM") && !t.tamilTemplate.includes("KMM"), `${t.id} hardcoded shop`);
    assert.ok(!t.englishTemplate.includes("{{message}}"), `${t.id} fell back to generic default`);
  }
  const receipt = all.find((t: any) => t.id === "collection_receipt");
  assert.ok(receipt.englishTemplate.includes("{{amount}}") && receipt.tamilTemplate.includes("{{amount}}"));
});

// ------------------------------------------------------------------- print
const billDoc = (lang: "en" | "ta" | "both") => buildBillHtml({
  shop: printShop, lang, titleEn: "Sales Bill", titleTa: "விற்பனை பில்", billNo: "BILL-000123",
  dateTime: "20/12/2026", partyLabelEn: "Customer", partyLabelTa: "வாடிக்கையாளர்",
  partyName: "முருகன் செல்வம் <script>alert(1)</script>", partySub: "Murugan • 9876543210",
  items: ITEMS.map((i) => ({
    name: lang === "en" ? i.englishName : i.tamilName,
    nameSub: lang === "both" ? i.englishName : undefined,
    qty: i.quantity, unit: i.unit, rate: i.price, amount: i.total,
  })),
  charges: [
    { labelEn: "Commission", labelTa: "கமிஷன்", detail: "10%", amount: 650, deduction: true },
    { labelEn: "Transport", labelTa: "போக்குவரத்து", amount: 200, deduction: true },
  ],
  summary: [
    { labelEn: "Previous Balance", labelTa: "முன் பாக்கி", amount: 2000 },
    { labelEn: "Bill Amount", labelTa: "பில் தொகை", amount: 6500 },
    { labelEn: "Today's Collection", labelTa: "இன்றைய வசூல்", amount: 1000, deduction: true },
    { labelEn: "Total Balance", labelTa: "மொத்த பாக்கி", amount: 7500, bold: true },
  ],
  amountInWordsFor: 7500, paper: "A4",
}, fontCss);

for (const lang of ["en", "ta", "both"] as const) {
  test(`print bill HTML (${lang}): all 4 item rows + charges + summary, escaped`, () => {
    const html = billDoc(lang);
    const tbody = html.split("<tbody>")[1].split("</tbody>")[0];
    assert.equal(occurrences(tbody, "<tr>"), 4, "one row per item");
    for (const i of ITEMS) {
      const name = lang === "en" ? i.englishName : i.tamilName;
      assert.ok(html.includes(name.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")), name);
      assert.ok(html.includes(`₹${i.total.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`), `amount ${i.total}`);
    }
    for (const v of ["₹2,000.00", "₹6,500.00", "-₹1,000.00", "₹7,500.00", "-₹650.00", "-₹200.00", "BILL-000123", "20/12/2026"])
      assert.ok(html.includes(v), v);
    assert.ok(!html.includes("<script>alert(1)</script>"), "party name escaped");
    assert.ok(html.includes("&lt;script&gt;"));
    noPlaceholders(html, `bill ${lang}`);
  });
}

test("print report HTML: all rows/cells incl. wider-than-headers row, totals, escaping", () => {
  const rows = ITEMS.map((i, k) => [`20/12/2026`, `BILL-${k + 1}`, "முருகன்", i.tamilName, i.quantity, i.price, i.total]);
  rows.push(["21/12/2026", "BILL-5", "ராஜா <b>x</b>", "சூரை மீன்", 2, 300, 600, "EXTRA-CELL"]);
  const html = buildReportHtml({
    shop: printShop, lang: "both", titleEn: "Sales Report", titleTa: "விற்பனை அறிக்கை",
    period: "01/12/2026 to 21/12/2026",
    headers: ["Date", "Bill No", "Customer / வாடிக்கையாளர்", "Product / பொருள்", "Quantity (kg)", "Rate", "Amount"],
    rows, totalsRow: ["", "", "Total / மொத்தம்", "", 19.25, "", 7100],
    summaryLines: ["Total Amount / மொத்த தொகை: ₹7,100.00"],
  }, fontCss);
  const tbody = html.split("<tbody>")[1].split("</tbody>")[0];
  assert.equal(occurrences(tbody, "<tr>"), 5, "all report rows");
  for (const i of ITEMS) assert.ok(html.includes(i.tamilName.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")));
  assert.ok(html.includes("EXTRA-CELL"), "cell beyond header count not truncated");
  assert.ok(html.includes("₹7,100.00") && html.includes("<tfoot>") && html.includes("Records / பதிவுகள்:</b> 5"));
  assert.ok(!html.includes("ராஜா <b>x</b>") && html.includes("&lt;b&gt;"));
  noPlaceholders(html, "report");
});

test("net balance: 3 place groups, 40 customers paginate with nobody dropped, totals foot", () => {
  const places = [
    { placeEnglish: "Dindigul", placeTamil: "திண்டுக்கல்" },
    { placeEnglish: "Madurai", placeTamil: "மதுரை" },
    { placeEnglish: "Other", placeTamil: "மற்றவை" },
  ];
  const customers = Array.from({ length: 40 }, (_, k) => ({
    id: k + 1, name: `வாடிக்கையாளர்-${k + 1}`, englishName: `Customer-${k + 1}`,
    mobile: `98765${String(40000 + k)}`, address: "", ...places[k % 3],
    balance: k % 5 === 4 ? -250 : 1000 + k,
  }));
  const { groups, totalDebit, totalCredit, count } = buildNetBalanceGroups(customers, "both");
  assert.equal(count, 40);
  assert.equal(groups.length, 3);
  assert.equal(groups.reduce((s, g) => s + g.count, 0), 40);
  const expectDebit = customers.filter((c) => c.balance > 0).reduce((s, c) => s + c.balance, 0);
  const expectCredit = -customers.filter((c) => c.balance < 0).reduce((s, c) => s + c.balance, 0);
  assert.equal(totalDebit, expectDebit);
  assert.equal(totalCredit, expectCredit);
  for (const lang of ["en", "ta", "both"] as const) {
    const html = buildNetBalanceHtml({ shop: printShop, asOn: "26/Dec/2026", customers, lang }, fontCss);
    for (let k = 1; k <= 40; k++) {
      const name = lang === "en" ? `Customer-${k} -` : `வாடிக்கையாளர்-${k} -`;
      assert.equal(occurrences(html, name), 1, `${lang} customer ${k} exactly once`);
    }
    assert.ok(html.includes("C/o") && html.includes("B/f"), `${lang} carry rows across pages`);
    noPlaceholders(html, `net balance ${lang}`);
  }
});

// ------------------------------------------------------- document-print.ts
test("document-print supplier bill: items/charges/net/paid/outstanding foot", () => {
  const doc = supplierBillDocument({
    shop: printShop, billNo: "SUP-77", dateTime: "20/12/2026", partyName: "அலி முகமது",
    items: ITEMS.map((i) => ({ name: i.tamilName, nameSub: i.englishName, qty: i.quantity, unit: i.unit, rate: i.price, amount: i.total })),
    gross: 6500, commissionPercent: 10, commission: 650, marketFee: 100,
    transport: 200, iceCharges: 50, boxCharges: 50, otherCharges: 0,
    paid: 5000, outstanding: 450,
  });
  assert.equal(doc.items?.length, 4);
  assert.equal(doc.charges?.length, 5, "zero other-charges omitted, rest kept");
  const byLabel = Object.fromEntries(doc.summary.map((s) => [s.labelEn, s.amount]));
  assert.equal(byLabel["Gross Amount"], 6500);
  assert.equal(byLabel["Less: Total Charges"], 1050);
  assert.equal(byLabel["Net Payable"], 5450); // 6500-1050
  assert.equal(byLabel["Paid Amount"], 5000);
  assert.equal(byLabel["Outstanding Balance"], 450); // 5450-5000
  const html = billPrintHtml({ ...doc, lang: "both" });
  for (const i of ITEMS) assert.ok(html.includes(i.englishName.replace(/</g, "&lt;").replace(/>/g, "&gt;")));
  assert.ok(html.includes("₹5,450.00"));
});

test("document-print receipts: collection + supplier payment fields", () => {
  const c = collectionReceiptDocument({
    shop: printShop, receiptNo: "R-501", dateTime: "20/12/2026", customerName: "முருகன்",
    amount: 1000, method: "UPI", balanceAfter: 7500, notes: "Part payment",
  });
  const cHtml = billPrintHtml({ ...c, lang: "both" });
  for (const v of ["R-501", "₹1,000.00", "UPI", "₹7,500.00", "Part payment"]) assert.ok(cHtml.includes(v), v);
  const s = supplierPaymentReceiptDocument({
    shop: printShop, receiptNo: "SP-9", dateTime: "20/12/2026", supplierName: "அலி",
    amount: 5000, method: "Bank", outstandingAfter: 450,
  });
  const sHtml = billPrintHtml({ ...s, lang: "ta" });
  for (const v of ["SP-9", "₹5,000.00", "Bank", "₹450.00"]) assert.ok(sHtml.includes(v), v);
  const rHtml = reportPrintHtml({
    shop: printShop, lang: "en", titleEn: "Wage Register",
    headers: ["Labourer", "Earned", "Pending"],
    rows: [["முருகன்", 3000, 500], ["ராஜா", 2800, 0], ["செல்வம்", 3200, 1200]],
    totalsRow: ["Total", 9000, 1700],
  });
  for (const v of ["முருகன்", "ராஜா", "செல்வம்", "₹9,000.00", "₹1,700.00"]) assert.ok(rHtml.includes(v), v);
});

// ------------------------------------------------------------ bill image
test("bill image document: all rows mapped with unit/name/amount fallbacks, summary foots", () => {
  const doc = billDocumentFromData({
    customer: { name: "முருகன்", englishName: "Murugan", mobile: "9876543210" },
    billItems: [
      ...billItems,
      { tamilName: "", englishName: "Flat Item", unit: "box", quantity: 2, rate: 250 }, // no total
    ],
    total: 7000, billNo: "BILL-000123", date: "20/12/2026",
    previousBalance: 2000, todayCollections: 1000, shop: printShop,
  });
  assert.equal(doc.items?.length, 5, "no item cap");
  assert.deepEqual(doc.items?.map((i) => i.unit), ["kg", "kg", "box", "kg", "box"], "real units, not hardcoded kg");
  assert.equal(doc.items?.[4].name, "Flat Item", "empty Tamil name falls back");
  assert.equal(doc.items?.[4].amount, 500, "amount = qty*rate when total missing");
  const byLabel = Object.fromEntries(doc.summary.map((s) => [s.labelEn, s.amount]));
  assert.equal(byLabel["Total Balance"], 8000); // 2000+7000-1000
});

test("bill image SVG fallback: every item + sub-name + summary line, height grows", () => {
  const data = {
    customer: { name: "முருகன்", englishName: "Murugan", mobile: "9876543210" },
    billItems, total: 6500, billNo: "BILL-000123", date: "20/12/2026",
    previousBalance: 2000, todayCollections: 1000, shop: printShop,
  };
  const svg = buildSvgBillImage(data);
  for (const i of ITEMS) {
    assert.ok(svg.includes(i.tamilName.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")), i.tamilName);
    assert.ok(svg.includes(i.englishName.replace(/</g, "&lt;").replace(/>/g, "&gt;")), `sub ${i.englishName}`);
  }
  for (const v of ["BILL-000123", "₹6,500.00", "₹2,000.00", "₹7,500.00", "Seaarusi Sea Foods"])
    assert.ok(svg.includes(v), v);
  const one = buildSvgBillImage({ ...data, billItems: billItems.slice(0, 1) });
  const height = (s: string) => Number(s.match(/<svg width="\d+" height="(\d+)"/)?.[1]);
  assert.ok(height(svg) > height(one), "canvas grows with item count (no fixed-height clipping)");
});

test("bill image SVG fallback actually rasterizes (sharp) with all rows", async () => {
  const buf = await billImageService.generateSvgBillImage({
    customer: { name: "முருகன்" }, billItems, total: 6500, billNo: "BILL-1",
    date: "20/12/2026", previousBalance: 2000, todayCollections: 1000, shop: printShop,
  });
  assert.ok(buf.length > 5000 && buf[0] === 0xff && buf[1] === 0xd8, "JPEG bytes");
});

// ------------------------------------------------------------ pdf-generator
test("pdf supplier bill HTML: all items, every charge, net = gross - charges", () => {
  const html = createSupplierBillHTML({
    shop: printShop, billNo: "SUP-77", date: "20/12/2026", supplierName: "அலி முகமது",
    items: ITEMS.map((i) => ({ tamilName: i.tamilName, englishName: i.englishName, quantity: i.quantity, price: i.price, total: i.total })),
    commissionPercent: 10, commission: 650, marketFee: 100, transport: 200, iceCharges: 50, boxCharges: 50,
  });
  const tbody = html.split("<tbody>")[1].split("</tbody>")[0];
  assert.equal(occurrences(tbody, "<tr>"), 4);
  for (const v of ["₹6,500.00", "-₹650.00", "-₹100.00", "-₹200.00", "-₹50.00", "₹5,450.00", "SUP-77"])
    assert.ok(html.includes(v), v);
  noPlaceholders(html, "pdf supplier bill");
});

test("pdf customer-wise sales HTML: every sale row + per-customer subtotals", () => {
  const html = createCustomerWiseSalesReportHTML({
    shop: printShop,
    data: [
      { customer: { name: "முருகன்" }, totalAmount: 3300, sales: [
        { billNo: "B-1", saleDate: "20/12/2026", product: { tamilName: ITEMS[0].tamilName }, quantity: 2.5, price: 600, total: 1500 },
        { billNo: "B-2", saleDate: "20/12/2026", product: { tamilName: ITEMS[1].tamilName }, quantity: 10, price: 180, total: 1800 },
      ]},
      { customer: { name: "ராஜா" }, totalAmount: 3200, sales: [
        { billNo: "B-3", saleDate: "21/12/2026", product: { tamilName: ITEMS[2].tamilName }, quantity: 3.25, price: 800, total: 2600 },
        { billNo: "B-4", saleDate: "21/12/2026", product: { tamilName: "சூரை மீன்" }, quantity: 2, price: 300, total: 600 },
      ]},
    ],
    summary: { totalCustomers: 2, totalSales: 4, totalAmount: 6500 },
  });
  for (const v of ["B-1", "B-2", "B-3", "B-4", "₹3,300.00", "₹3,200.00", "₹6,500.00", "முருகன்", "ராஜா"])
    assert.ok(html.includes(v), v);
  noPlaceholders(html, "customer-wise");
});

test("pdf net-balance HTML: all customers mapped through back-compat shape", () => {
  const html = createNetBalanceReportHTML({
    shop: printShop, asOn: "26/Dec/2026",
    customers: [
      { id: 1, name: "முருகன்", englishName: "Murugan", mobile: "9876543210", place: "Dindigul", currentBalance: 1500 },
      { id: 2, name: "ராஜா", englishName: "Raja", mobile: "", place: "Madurai", balance: -200 },
      { id: 3, name: "செல்வம்", englishName: "Selvam", mobile: "9876543212", place: "Dindigul", balance: 3000 },
    ],
  });
  for (const v of ["முருகன் - 9876543210", "ராஜா", "செல்வம் - 9876543212", "4,500.00", "200.00"])
    assert.ok(html.includes(v), v);
});
