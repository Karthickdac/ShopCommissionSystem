import { test } from "node:test";
import assert from "node:assert/strict";

// Minimal browser globals for the client print module.
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
};
let events = 0;
(globalThis as any).window = { dispatchEvent: () => { events++; return true; } };

const { currentPrintLang, setPrintLang, billPrintHtml, reportPrintHtml, netBalancePrintHtml } =
  await import("../client/src/utils/document-print");

const shop = { name: "YAZN Fisheries", tamilName: "யாஸ்ன் மீன் வியாபாரம்", address: "Dindigul", phone: "9000000001" };
const bill = {
  shop, titleEn: "Sales Bill", titleTa: "விற்பனை பில்", billNo: "BILL-1",
  dateTime: "28/12/2026", partyLabelEn: "Customer", partyLabelTa: "வாடிக்கையாளர்",
  partyName: "RM Viji", items: [{ name: "Sankara", qty: 4, unit: "kg", rate: 200, amount: 800 }],
  summary: [{ labelEn: "Total Balance", labelTa: "மொத்த பாக்கி", amount: 800, bold: true }],
  amountInWordsFor: 800, paper: "thermal80" as const,
};

test("print language defaults to app toggle, then remembers explicit choice", () => {
  store.clear();
  store.set("app-language", "ta");
  assert.equal(currentPrintLang(), "ta");
  setPrintLang("en");
  assert.equal(currentPrintLang(), "en");
  assert.equal(store.get("sandhaibook-print-language"), "en");
  assert.ok(events >= 1);
  setPrintLang("ta");
  assert.equal(currentPrintLang(), "ta");
});

test("chosen language wins over document/app language for bill, report, net balance", () => {
  setPrintLang("en");
  const enBill = billPrintHtml({ ...bill, lang: "both" });
  assert.ok(enBill.includes("Sales Bill") && enBill.includes("Total Balance"));
  assert.ok(!enBill.includes("விற்பனை பில்"));
  setPrintLang("ta");
  const taBill = billPrintHtml({ ...bill, lang: "en" });
  assert.ok(taBill.includes("விற்பனை பில்") && taBill.includes("மொத்த பாக்கி"));
  assert.ok(taBill.includes("ரூபாய்"));
  const taReport = reportPrintHtml({
    shop, titleEn: "Sales Report", titleTa: "விற்பனை அறிக்கை",
    headers: ["Date", "Customer / வாடிக்கையாளர்", "Amount"], rows: [["28/12/2026", "RM Viji", 800]],
  });
  assert.ok(taReport.includes("விற்பனை அறிக்கை") && taReport.includes("தேதி"));
  const taNb = netBalancePrintHtml({
    shop, asOn: "28/Dec/2026",
    customers: [{ id: 1, name: "விஜி", englishName: "Viji", mobile: "9000000002", placeEnglish: "DINDIGUL", placeTamil: "திண்டுக்கல்", balance: 800 }],
  });
  assert.ok(taNb.includes("நிகர இருப்பு") && taNb.includes("பற்று"));
  setPrintLang("en");
  const enNb = netBalancePrintHtml({
    shop, asOn: "28/Dec/2026",
    customers: [{ id: 1, name: "விஜி", englishName: "Viji", mobile: "9000000002", placeEnglish: "DINDIGUL", placeTamil: "திண்டுக்கல்", balance: 800 }],
  });
  assert.ok(enNb.includes("Net Balance") && enNb.includes("Debit") && enNb.includes("Viji"));
});
