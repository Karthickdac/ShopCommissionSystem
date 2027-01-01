import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBotQuery, botBalanceText, botPurchasesText } from "../shared/whatsapp-bot";

const NOW = new Date("2027-01-01T12:00:00+05:30");

test("balance intent Tamil + Tanglish + English", () => {
  assert.equal(parseBotQuery("என் நிலுவை எவ்வளவு?", NOW).intent, "balance");
  assert.equal(parseBotQuery("en bakki evlo?", NOW).intent, "balance");
  assert.equal(parseBotQuery("What is my outstanding balance?", NOW).intent, "balance");
  assert.equal(parseBotQuery("என் நிலுவை எவ்வளவு?", NOW).lang, "ta");
});

test("purchases with yesterday / explicit date", () => {
  const y = parseBotQuery("நேற்று என்ன வாங்கினேன்?", NOW);
  assert.equal(y.intent, "purchases");
  assert.equal(y.date, "2026-12-31");
  const d = parseBotQuery("Items purchased on 01/01/2027", NOW);
  assert.equal(d.intent, "purchases");
  assert.equal(d.date, "2027-01-01");
});

test("bill + pay intents", () => {
  const b = parseBotQuery("BILL-000002 pdf anuppunga", NOW);
  assert.equal(b.intent, "bill");
  assert.equal(b.billNo, "BILL-000002");
  assert.equal(parseBotQuery("Payment link", NOW).intent, "pay");
  assert.equal(parseBotQuery("வணக்கம்", NOW).intent, "help");
});

test("reply texts carry exact amounts, clean decimals", () => {
  const bal = botBalanceText({ shopName: "KMM Fish Traders", customerName: "GM Round Road", balance: 89560, lang: "en" });
  assert.match(bal, /₹89,560/);
  const pur = botPurchasesText({
    shopName: "KMM Fish Traders", customerName: "GM", dateLabel: "01/01/2027", lang: "en",
    lines: [{ billNo: "BILL-000002", name: "Kanni Ayilai", quantity: 25, unit: "kg", price: 200, total: 5000 }],
  });
  assert.match(pur, /25 kg @ ₹200 = ₹5,000/);
  assert.match(pur, /Total: \*₹5,000\*/);
});
