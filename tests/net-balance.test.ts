import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildNetBalanceGroups, buildNetBalanceHtml, netBalanceDetail, formatIndian,
} from "../shared/print-documents";

const customers = [
  { id: 1, name: "அனு.ராஜா", mobile: "7449058463", placeEnglish: "Anumantharayankottai", placeTamil: "அனுமந்தராயன்கோட்டை", balance: 4530 },
  { id: 2, name: "அப்துல்லா", mobile: "8870417970", placeEnglish: "Dindigul", placeTamil: "திண்டுக்கல்", balance: 1000 },
  { id: 3, name: "ஈஸ்வரி", mobile: "", address: "Place: Dindigul · திண்டுக்கல் · SNo 3 · Opening balance as on 16/Dec/2026 (Net Balance report)", placeEnglish: "Dindigul", placeTamil: "திண்டுக்கல்", balance: 151 },
  { id: 4, name: "வக்.கண்ணன்", mobile: "", address: "Place: Vakkampatti · SNo 4 · Opening balance as on 16/Dec/2026 (Net Balance report)", placeEnglish: "Vakkampatti", placeTamil: "வக்கம்பட்டி", balance: 250 },
  { id: 5, name: "CUSTOMER", mobile: "", address: "Place: Other · திண்டுக்கல் · SNo 5 · Opening balance as on 16/Dec/2026 (Net Balance report)", placeEnglish: "Other", placeTamil: "Other", balance: -2109404 },
];

test("net balance groups by place in original order with subtotals", () => {
  const r = buildNetBalanceGroups(customers);
  assert.equal(r.count, 5);
  assert.deepEqual(r.groups.map((g) => g.place),
    ["ANUMANTHARAYANKOTTAI", "DINDIGUL", "VAKKAMPATTI", "OTHER"]);
  assert.equal(r.groups[1].debit, 1151);
  assert.equal(r.totalDebit, 5931);
  assert.equal(r.totalCredit, 2109404);
  const snos = r.groups.flatMap((g) => g.lines.filter((l) => l.kind === "customer").map((l) => l.sno));
  assert.deepEqual(snos, [1, 2, 3, 4, 5]);
});

test("net balance detail: name - phone / note / -", () => {
  assert.equal(netBalanceDetail(customers[0]), "அனு.ராஜா - 7449058463");
  assert.equal(netBalanceDetail(customers[2]), "ஈஸ்வரி - திண்டுக்கல்");
  assert.equal(netBalanceDetail(customers[3]), "வக்.கண்ணன் - -");
  assert.equal(netBalanceDetail(customers[4]), "CUSTOMER - திண்டுக்கல்");
  // RA Chart List import: chart date in address must not print with name.
  assert.equal(netBalanceDetail({ id: 6, name: "11-11", englishName: "11-11", mobile: "",
    address: "Kasivilangi, Trichy · Chart date 27/12/2026 · SNo 1 · Opening balance as on 29/12/2026 (RA Chart List)",
    placeEnglish: "Kasivilangi", placeTamil: "காசிவிளங்கி", balance: 8637 }), "11-11 - -");
  assert.equal(netBalanceDetail({ id: 7, name: "அ.பாரூக்", englishName: "A.paarook", mobile: "",
    address: "Kasivilangi, Trichy · Chart date 17/06/2025 · SNo 2 · Opening balance as on 29/12/2026 (RA Chart List)",
    placeEnglish: "Kasivilangi", placeTamil: "காசிவிளங்கி", balance: 9070 }, "en"), "A.paarook - -");
});

test("net balance html: older columns, grand total, Indian format", () => {
  const html = buildNetBalanceHtml(
    { shop: { name: "YAZN Fisheries- Dindigul" }, asOn: "26/Dec/2026", customers }, "");
  assert.match(html, /Net Balance as on - 26\/Dec\/2026/);
  assert.match(html, /விபரம்/);
  assert.match(html, /பற்று/);
  assert.match(html, /வரவு/);
  assert.match(html, /Grand Total/);
  assert.match(html, /21,09,404\.00/);
  assert.equal(formatIndian(335185.25), "3,35,185.25");
});
