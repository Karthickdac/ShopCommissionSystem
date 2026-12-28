import { test } from "node:test";
import assert from "node:assert/strict";
import { buildBillHtml, buildReportHtml, buildNetBalanceHtml, safeLogoSrc } from "../shared/print-documents";
import { validateLogoUrl } from "../shared/logo";

const logo = "data:image/png;base64,iVBORw0KGgo=";
const shop = { name: "YAZN Fisheries", tamilName: "யாஸ்ன்", logoUrl: logo };

test("shop logo renders on customer bill, supplier bill, report and Net Balance", () => {
  const bill = buildBillHtml({ shop, titleEn: "Sales Bill", titleTa: "விற்பனை பில்", dateTime: "28/12/2026",
    partyName: "RM விஜி", items: [{ name: "சங்கரா", qty: 4, unit: "kg", rate: 200, amount: 800 }],
    summary: [{ labelEn: "Total", amount: 800, bold: true }] }, "");
  const supplier = buildBillHtml({ shop, titleEn: "Supplier Bill", dateTime: "28/12/2026", paper: "A4",
    items: [{ name: "சங்கரா", qty: 10, rate: 100, amount: 1000 }],
    summary: [{ labelEn: "Net Payable", amount: 815, bold: true }] }, "");
  const report = buildReportHtml({ shop, titleEn: "Profit & Loss", headers: ["Item", "Amount"], rows: [["Sales", 1000]] }, "");
  const nb = buildNetBalanceHtml({ shop, asOn: "28/Dec/2026", lang: "both",
    customers: [{ name: "RM விஜி", placeEnglish: "Dindigul", balance: 40610 }] }, "");
  for (const html of [bill, supplier, report, nb]) {
    assert.match(html, /shop-logo/);
    assert.ok(html.includes(logo));
    assert.match(html, /Powered by SandhaiBook/);
  }
});

test("unsafe logo sources are rejected", () => {
  assert.equal(safeLogoSrc("javascript:alert(1)"), null);
  assert.equal(safeLogoSrc("data:text/html;base64,PHNjcmlwdD4="), null);
  assert.throws(() => validateLogoUrl("data:image/gif;base64,R0lGODlh"));
  const badSvg = `data:image/svg+xml;base64,${Buffer.from('<svg onload="alert(1)"></svg>').toString("base64")}`;
  assert.throws(() => validateLogoUrl(badSvg));
  assert.equal(validateLogoUrl(logo), logo);
  assert.equal(validateLogoUrl(null), null);
});

test("A4 supplier bill uses letterhead: logo left, details, title/meta right; thermal stays compact", () => {
  const lhShop = { ...shop, businessName: "YAZN Fisheries", branchName: "Dindigul Branch",
    address: "12 Market Road, Dindigul", phone: "9876543210", email: "yazn@example.com",
    gstNumber: "33ABCDE1234F1Z5", tradeLabel: "Fish Market", tradeLabelTa: "மீன் சந்தை", brandColor: "#0d9488" };
  const en = buildBillHtml({ shop: lhShop, titleEn: "Supplier Bill", titleTa: "சப்ளையர் பில்",
    billNo: "SB-0002", dateTime: "28/12/2026", paper: "A4", lang: "en",
    partyName: "SRS", items: [{ name: "Sankara", qty: 10, rate: 100, amount: 1000 }],
    summary: [{ labelEn: "Net Payable", amount: 815, bold: true }] }, "");
  assert.match(en, /class="letterhead"/);
  assert.match(en, /lh-logo shop-logo/);
  assert.match(en, /Fish Market/);
  assert.match(en, /12 Market Road, Dindigul/);
  assert.match(en, /GSTIN: 33ABCDE1234F1Z5/);
  assert.match(en, /lh-title">Supplier Bill/);
  assert.match(en, /Bill No:<\/b> SB-0002/);
  assert.match(en, /Dindigul Branch/);
  const ta = buildBillHtml({ shop: lhShop, titleEn: "Supplier Bill", titleTa: "சப்ளையர் பில்",
    billNo: "SB-0002", dateTime: "28/12/2026", paper: "A4", lang: "ta",
    items: [{ name: "சங்கரா", qty: 10, rate: 100, amount: 1000 }],
    summary: [{ labelEn: "Net Payable", labelTa: "நிகரம்", amount: 815, bold: true }] }, "");
  assert.match(ta, /மீன் சந்தை/);
  assert.match(ta, /சப்ளையர் பில்/);
  assert.match(ta, /பில் எண்/);
  const thermal = buildBillHtml({ shop: lhShop, titleEn: "Sales Bill", dateTime: "28/12/2026",
    paper: "thermal80", lang: "en", items: [{ name: "Sankara", qty: 1, amount: 100 }],
    summary: [{ labelEn: "Total", amount: 100, bold: true }] }, "");
  assert.doesNotMatch(thermal, /class="letterhead"/);
  assert.match(thermal, /class="shop-head"/);
  const nb = buildNetBalanceHtml({ shop: lhShop, asOn: "28/Dec/2026", lang: "en",
    customers: [{ name: "RM Viji", placeEnglish: "Dindigul", balance: 40610 }] }, "");
  assert.match(nb, /class="letterhead"/);
  assert.match(nb, /Net Balance/);
});
