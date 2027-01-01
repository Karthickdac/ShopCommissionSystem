import assert from "node:assert/strict";
import test from "node:test";
import { normalizeOcrBill, resolveTotalKg, normalizeOcrDate, OCR_PURCHASE_PROMPT } from "../shared/ocr-bill";

// Fixture transcribed from Karthick's real photos: RVA Sea Foods, Kilinjalmedu,
// Karaikal -> buyer "Kmm", 1/1/2027, bill 941 (yellow) + 942 (white).
// Page 1 subtotal 1,75,675; page 2 subtotal 13,435; grand 1,89,110;
// circled rounded payable 1,89,000; "26 BOT" total boxes.
// The crossed-out நெத்திலி row on page 1 is re-written on page 2.
const RVA_RAW = {
  supplierName: "RVA SEA FOODS",
  supplierPlace: "Kilinjalmedu, Karaikal",
  supplierMobile: "86758 28487",
  buyerName: "Kmm",
  billNumbers: ["941", "942"],
  date: "1/1/2027",
  pageSubtotals: [175675, 13435],
  grandTotal: 189110,
  roundedTotal: 189000,
  items: [
    { productName: "கோழி", productNameEnglish: "Kozhi", rate: 280, box: 6, kg: 25, amount: 42000, page: 1, confidence: 0.95 },
    { productName: "கண்ணி", productNameEnglish: "Kanni", rate: 170, box: 5, kg: 25, amount: 21250, page: 1, confidence: 0.95 },
    { productName: "கிளிச்ச", productNameEnglish: "Kilicha", rate: 155, box: 5, kg: 25, amount: 19375, page: 1, confidence: 0.9 },
    { productName: "VJ", productNameEnglish: "VJ", rate: 880, box: 1, kg: 25, amount: 22000, page: 1, confidence: 0.97 },
    { productName: "VJ (2.5kg x 3)", productNameEnglish: "VJ", rate: 880, box: 1, kg: 26, amount: 22880, page: 1, confidence: 0.9 },
    { productName: "VJ (6kg)", productNameEnglish: "VJ", rate: 1030, box: 1, kg: 6, amount: 6180, page: 1, confidence: 0.9 },
    { productName: "I இறால்", productNameEnglish: "I Prawn", rate: 680, box: 1, kg: 20.5, amount: 13940, page: 1, confidence: 0.92 },
    { productName: "II இறால்", productNameEnglish: "II Prawn", rate: 420, box: null, kg: 3, amount: 1260, page: 1, confidence: 0.92 },
    { productName: "நண்டு", productNameEnglish: "Crab", rate: 750, box: 1, kg: 20, amount: 15000, page: 1, confidence: 0.95 },
    { productName: "நெத்திலி", productNameEnglish: "Nethili", rate: 280, box: null, kg: 15, amount: 4200, page: 1, confidence: 0.8, crossedOut: true },
    { productName: "மத்தி", productNameEnglish: "Mathi", rate: 220, box: 1, kg: 22.5, amount: 4950, page: 1, confidence: 0.93 },
    { productName: "சங்கரா", productNameEnglish: "Sankara", rate: 380, box: 1, kg: 18, amount: 6840, page: 1, confidence: 0.93 },
    { productName: "கணவா", productNameEnglish: "Kanava", rate: 280, box: 1, kg: 13, amount: 3640, page: 2, confidence: 0.95 },
    { productName: "நெத்திலி", productNameEnglish: "Nethili", rate: 280, box: 1, kg: 15, amount: 4200, page: 2, confidence: 0.95 },
    { productName: "கோழி - 8kg", productNameEnglish: "Kozhi", rate: 280, box: null, kg: 8, amount: 2240, page: 2, confidence: 0.85 },
    { productName: "கண்ணி - 17kg", productNameEnglish: "Kanni", rate: 170, box: 1, kg: 17, amount: 2890, page: 2, confidence: 0.9 },
    { productName: "கிளிச்ச - 3kg", productNameEnglish: "Kilicha", rate: 155, box: null, kg: 3, amount: 465, page: 2, confidence: 0.9 },
  ],
};

test("RVA/KMM two-page bill: totals reconcile exactly", () => {
  const bill = normalizeOcrBill(RVA_RAW);
  assert.equal(bill.supplierName, "RVA SEA FOODS");
  assert.equal(bill.buyerName, "Kmm");
  assert.deepEqual(bill.billNumbers, ["941", "942"]);
  assert.equal(bill.date, "2027-01-01");
  assert.equal(bill.items.length, 16, "crossed-out nethili row excluded");
  assert.equal(bill.itemsTotal, 189110);
  assert.equal(bill.grandTotal, 189110);
  assert.equal(bill.roundedTotal, 189000);
  assert.deepEqual(bill.pageSubtotals, [175675, 13435]);
  assert.equal(bill.totalBoxes, 26);
  assert.deepEqual(bill.warnings, [], "no warnings on a clean bill");
  assert.ok(bill.items.every((i) => i.amountMatches), "every row rate x kg = amount");
});

test("box x kg semantics: Kg column is per-box weight", () => {
  const bill = normalizeOcrBill(RVA_RAW);
  const kozhi = bill.items[0];
  assert.equal(kozhi.box, 6);
  assert.equal(kozhi.kg, 25);
  assert.equal(kozhi.totalKg, 150); // 6 x 25, not 25
  const vj6 = bill.items.find((i) => i.productName === "VJ (6kg)")!;
  assert.equal(vj6.totalKg, 6);
  assert.equal(resolveTotalKg(280, 6, 25, 42000), 150);
  assert.equal(resolveTotalKg(880, null, 26, 22880), 26);
  assert.equal(resolveTotalKg(680, 1, 20.5, 13940), 20.5);
});

test("mismatched row and total are flagged, never silently fixed", () => {
  const bill = normalizeOcrBill({
    ...RVA_RAW,
    items: RVA_RAW.items.map((i, idx) => (idx === 0 ? { ...i, amount: 40000 } : i)),
  });
  assert.ok(bill.warnings.some((w) => w.includes("கோழி")));
  assert.ok(bill.warnings.some((w) => w.includes("grand total")));
  assert.equal(bill.items[0].amount, 40000, "written amount kept as-is for review");
});

test("date formats and empty extraction", () => {
  assert.equal(normalizeOcrDate("01-01-2027"), "2027-01-01");
  assert.equal(normalizeOcrDate("2027-01-01"), "2027-01-01");
  assert.equal(normalizeOcrDate(""), "");
  const empty = normalizeOcrBill({ items: [] });
  assert.equal(empty.items.length, 0);
  assert.ok(empty.warnings.length > 0);
});

test("prompt pins crossed-out rows, box arithmetic and rounded total", () => {
  assert.match(OCR_PURCHASE_PROMPT, /crossedOut/);
  assert.match(OCR_PURCHASE_PROMPT, /Rate x Box x Kg/);
  assert.match(OCR_PURCHASE_PROMPT, /rounded payable/);
});

test("notebook format lines parse with box x kg @ rate", async () => {
  const { parseNotebookText } = await import("../shared/ocr-bill");
  const items = parseNotebookText([
    "RVA 1/1/2027",
    "கோழி 6 x 25 = 150kg @ 280 = 42000",
    "VJ 1 box 26kg 880 22880",
    "நண்டு 20kg x 750 = 15000",
    "மத்தி 22.5 220 4950",
    "Total 84830",
    "random note 123 456",
  ].join("\n"));
  assert.equal(items.length, 4);
  const bill = normalizeOcrBill({ items, grandTotal: 84830 });
  assert.equal(bill.itemsTotal, 84830);
  assert.equal(bill.items[0].totalKg, 150);
  assert.equal(bill.items[0].box, 6);
  assert.deepEqual(bill.warnings, []);
});

test("notebook rawText fallback when model returns no structured items", () => {
  const bill = normalizeOcrBill({ items: [], rawText: "கணவா 1 x 13 @ 280 = 3640\nநெத்திலி 15kg x 280 = 4200" });
  assert.equal(bill.items.length, 2);
  assert.equal(bill.itemsTotal, 7840);
});

test("sarvam markdown table parses into bill rows", async () => {
  const { parseBillMarkdown, normalizeOcrBill } = await import("../shared/ocr-bill");
  const md = [
    "# RVA SEA FOODS",
    "Kilinjalmedu, Karaikal.",
    "Mobile : 86758 28487",
    "No. : 941 Date : 1/1/2027",
    "Name : Kmm",
    "| Rate | Particulars | Box | Kg | Amount |",
    "|---|---|---|---|---|",
    "| 280 | கோழி | 6 | 25 | 42000 |",
    "| 880 | VJ | 1 | 26 | 22880 |",
    "| ~~280~~ | ~~நெத்திலி~~ | ~~1~~ | ~~15~~ | ~~4200~~ |",
    "| | | 23 | | 175675 |",
  ].join("\n");
  const bill = normalizeOcrBill(parseBillMarkdown([md]));
  assert.equal(bill.supplierName, "RVA SEA FOODS");
  assert.equal(bill.supplierMobile, "8675828487");
  assert.deepEqual(bill.billNumbers, ["941"]);
  assert.equal(bill.date, "2027-01-01");
  assert.equal(bill.items.length, 2); // crossed-out excluded
  assert.equal(bill.items[0].totalKg, 150);
  assert.equal(bill.items[0].amount, 42000);
  assert.equal(bill.pageSubtotals[0], 175675);
});

test("sarvam plain-text RVA pages parse with totals", async () => {
  const { parseBillMarkdown, normalizeOcrBill } = await import("../shared/ocr-bill");
  const p941 = ["RVA SEA FOODS", "Kilinjalmedu, Karaikal.", "Mobile : 86758 28487",
    "No. : Kmm", "Date : 1/1/2027", "Rate Particulars Box Kg. Amount",
    "280 கோழி 6 25 42000", "170 கண்ணி 5 25 21250", "155 கிளிச 5 25 19375",
    "880 VJ 1 25 22000", "880 VJ (2.5kg+3) 1 26 22880", "1030 VJ-1(6xG) + 6 6180",
    "680 I இரால் } 1 20.5 13940", "420 II இரால் - } 3 1260", "750 நண்டு 1 20 15000",
    "280 நெத்திலி # 15", "220 மத்தி 1 22.5 4950", "380 சங்கரா 1 18 6840",
    "Vehicle Name & No. .................... 23 175675"].join("\n");
  const p942 = ["RVA SEA FOODS", "Mobile : 86758 28487", "No. : 942 Date : 11/1/2027",
    "Name : Kmm .", "Rate Particulars Box Kg. Amount",
    "280 கனவா 1 13 3640", "280 நெத்தில 1 15 4200", "280 கோழி - 8 8 2240",
    "170 கண்ணி - 17 1 17 2890", "155 கிளிர - 3 3 465",
    "26 BOxt.", "189000", "13435", "175675", "1 89110"].join("\n");
  const bill = normalizeOcrBill(parseBillMarkdown([p941, p942]));
  assert.equal(bill.items.length, 16);
  assert.equal(bill.itemsTotal, 189110);
  assert.deepEqual(bill.pageSubtotals, [175675, 13435]);
  assert.equal(bill.grandTotal, 189110);
  assert.equal(bill.roundedTotal, 189000);
  assert.equal(bill.date, "2027-01-11"); // later page wins; user reviews/edits
  assert.equal(bill.warnings.filter((w) => w.includes("grand total")).length, 0);
});
