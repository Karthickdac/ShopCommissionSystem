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

import {
  amountInWordsTamil, buildNetBalanceHtml, localizeLabel, localizeText,
} from "../shared/print-documents";

test("amount in words: paise and Tamil", () => {
  assert.equal(amountInWords(815.5), "Rupees Eight Hundred Fifteen and Paise Fifty Only");
  assert.ok(amountInWordsTamil(815).includes("பதினைந்து"));
  assert.ok(amountInWordsTamil(123456.78).includes("லட்சம்"));
  assert.ok(amountInWordsTamil(815.5).includes("பைசா"));
  assert.equal(amountInWordsTamil(0), "ரூபாய் பூஜ்ஜியம் மட்டும்");
});

test("localizeLabel picks one language", () => {
  assert.equal(localizeLabel("Customer / வாடிக்கையாளர்", "en"), "Customer");
  assert.equal(localizeLabel("Customer / வாடிக்கையாளர்", "ta"), "வாடிக்கையாளர்");
  assert.equal(localizeLabel("Date", "ta"), "தேதி");
  assert.equal(localizeLabel("தேதி", "en"), "Date");
  assert.equal(localizeText("Expense: வாடகை / Rent", "ta"), "செலவு: வாடகை");
  assert.equal(localizeText("Expense: வாடகை / Rent", "en"), "Expense: Rent");
});

const billDoc = (lang: "en" | "ta") => buildBillHtml({
  shop, lang, titleEn: "Sales Bill", titleTa: "விற்பனை பில்", billNo: "S-1",
  dateTime: "26/12/2026", partyLabelEn: "Customer", partyLabelTa: "வாடிக்கையாளர்",
  partyName: lang === "ta" ? "முருகன்" : "Murugan",
  items: [{ name: lang === "ta" ? "வஞ்சிரம்" : "King Fish", qty: 10, unit: "kg", rate: 100, amount: 1000 }],
  summary: [{ labelEn: "Total Balance", labelTa: "மொத்த பாக்கி", amount: 1000, bold: true }],
  amountInWordsFor: 1000, paper: "thermal80",
  signatureLabelEn: "Customer Signature", signatureLabelTa: "வாடிக்கையாளர் கையொப்பம்",
}, fontCss);

test("bill EN mode: English labels only; TA mode: Tamil labels only", () => {
  const en = billDoc("en");
  assert.ok(en.includes("Sales Bill") && en.includes("Total Balance") && en.includes("Thank You"));
  assert.ok(!en.includes("விற்பனை பில்") && !en.includes("மொத்த பாக்கி") && !en.includes("நன்றி"));
  assert.ok(en.includes('lang="en"'));
  const ta = billDoc("ta");
  assert.ok(ta.includes("விற்பனை பில்") && ta.includes("மொத்த பாக்கி") && ta.includes("நன்றி"));
  assert.ok(!ta.includes("Sales Bill") && !ta.includes("Total Balance") && !ta.includes("Thank You"));
  assert.ok(ta.includes("ரூபாய்") && ta.includes("மட்டும்"));
  assert.ok(!ta.includes("Rupees"));
});

test("report EN/TA headers, records, empty state", () => {
  const base = {
    shop, titleEn: "Sales Report", titleTa: "விற்பனை அறிக்கை", period: "01/12/2026 to 26/12/2026",
    headers: ["Date", "Customer / வாடிக்கையாளர்", "Amount"],
    rows: [["26/12/2026", "முருகன்", 1485]],
  };
  const en = buildReportHtml({ ...base, lang: "en" }, fontCss);
  assert.ok(en.includes("Sales Report") && en.includes("<b>Records:</b> 1") && en.includes(">Customer<"));
  assert.ok(!en.includes("விற்பனை அறிக்கை"));
  const ta = buildReportHtml({ ...base, lang: "ta" }, fontCss);
  assert.ok(ta.includes("விற்பனை அறிக்கை") && ta.includes("<b>பதிவுகள்:</b> 1") && ta.includes("தேதி") && ta.includes("தொகை"));
  assert.ok(!ta.includes("Sales Report") && !ta.includes("Records:"));
  const empty = buildReportHtml({ ...base, lang: "ta", rows: [] }, fontCss);
  assert.ok(empty.includes("பதிவுகள் இல்லை"));
});

test("net balance EN/TA older format", () => {
  const customers = [
    { id: 1, name: "முருகன்", englishName: "Murugan", mobile: "9876543210", address: "", placeEnglish: "Dindigul", placeTamil: "திண்டுக்கல்", balance: 1500.5 },
    { id: 2, name: "ராஜா", englishName: "Raja", mobile: "", address: "", placeEnglish: "Dindigul", placeTamil: "திண்டுக்கல்", balance: -200 },
  ];
  const en = buildNetBalanceHtml({ shop, asOn: "26/Dec/2026", customers, lang: "en" }, fontCss);
  assert.ok(en.includes("Net Balance as on") && en.includes("Debit") && en.includes("Grand Total") && en.includes("DINDIGUL"));
  assert.ok(en.includes("Murugan - 9876543210"));
  const ta = buildNetBalanceHtml({ shop, asOn: "26/Dec/2026", customers, lang: "ta" }, fontCss);
  assert.ok(ta.includes("நிகர இருப்பு") && ta.includes("பற்று") && ta.includes("வரவு") && ta.includes("மொத்தம்"));
  assert.ok(ta.includes("திண்டுக்கல்") && ta.includes("முருகன் - 9876543210"));
  assert.ok(!ta.includes("Grand Total") && !ta.includes("Debit"));
});
