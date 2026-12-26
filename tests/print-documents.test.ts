import { test } from "node:test";
import assert from "node:assert/strict";
import {
  amountInWords, buildBillHtml, buildReportHtml, escapeHtml, fontFaceCss, formatINR,
} from "../shared/print-documents";

const shop = { name: "DEMO <script>alert(1)</script>", tamilName: "டெமோ மீன் வியாபாரம்", phone: "9000000001" };
const fontCss = fontFaceCss((f) => `/fonts/${f}`);

test("INR uses Indian grouping", () => {
  assert.equal(formatINR(123456.78), "₹1,23,456.78");
  assert.equal(formatINR(-1000), "-₹1,000.00");
  assert.equal(formatINR("28972.5"), "₹28,972.50");
});

test("amount in words uses lakh/crore", () => {
  assert.equal(amountInWords(0), "Rupees Zero Only");
  assert.equal(amountInWords(123456), "Rupees One Lakh Twenty Three Thousand Four Hundred Fifty Six Only");
  assert.equal(amountInWords(10000000), "Rupees One Crore Only");
});

test("bill HTML escapes data, keeps Tamil, shows charges breakup + words", () => {
  const html = buildBillHtml({
    shop, titleEn: "Supplier Bill", titleTa: "சப்ளையர் பில்", billNo: "P-1",
    dateTime: "26/12/2026", partyName: "கருப்பையா <b>x</b>",
    items: [{ name: "வஞ்சிரம்", nameSub: "King Fish", qty: 10, unit: "kg", rate: 100, amount: 1000 }],
    charges: [{ labelEn: "Commission", labelTa: "கமிஷன்", detail: "10%", amount: 100, deduction: true }],
    summary: [{ labelEn: "Net Payable", labelTa: "நிகர தொகை", amount: 815, bold: true }],
    amountInWordsFor: 815, paper: "A4",
  }, fontCss);
  assert.ok(!html.includes("<script>alert(1)</script>"));
  assert.ok(html.includes("கருப்பையா &lt;b&gt;x&lt;/b&gt;"));
  assert.ok(html.includes("வஞ்சிரம்") && html.includes("கமிஷன்") && html.includes("(10%)"));
  assert.ok(html.includes("-₹100.00") && html.includes("Rupees Eight Hundred Fifteen Only"));
  assert.ok(html.includes("NotoSansTamil-Regular.ttf") && html.includes("@page{size:A4 portrait"));
  assert.ok(html.includes("thead{display:table-header-group"));
});

test("thermal bill uses 80mm page; report auto-landscape + totals + page numbers", () => {
  const bill = buildBillHtml({
    shop, titleEn: "Sales Bill", dateTime: "26/12/2026",
    summary: [{ labelEn: "Total", amount: 100, bold: true }], paper: "thermal80",
  }, fontCss);
  assert.ok(bill.includes("@page{size:80mm auto"));

  const report = buildReportHtml({
    shop, titleEn: "Sales Report", titleTa: "விற்பனை அறிக்கை",
    headers: ["Date", "Bill No", "Customer", "Product", "Supplier", "Quantity", "Rate", "Amount"],
    rows: [["26/12/2026", "S-1", "முருகன்", "நெத்திலி", "அலி", 8.25, 180, 1485]],
    totalsRow: ["", "", "Total", "", "", 8.25, "", 1485],
  }, fontCss);
  assert.ok(report.includes("A4 landscape"));
  assert.ok(report.includes('counter(page)'));
  assert.ok(report.includes("₹1,485.00"));
  assert.ok(report.includes("<tfoot>"));
});

test("escapeHtml covers quotes", () => {
  assert.equal(escapeHtml(`a"b'c&d`), "a&quot;b&#39;c&amp;d");
});
