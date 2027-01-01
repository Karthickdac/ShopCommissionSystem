import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBotEntry, parseConfirmReply, extractNumbers } from "../shared/whatsapp-bot-entries";

const NOW = new Date("2027-01-01T12:00:00+05:30");

test("collection entries: Tanglish, Tamil, English, word amounts", () => {
  for (const [q, amt, pay] of [
    ["GM Round Road 5000 cash kuduthaanga", 5000, "cash"],
    ["ஜிஎம் ரவுண்ட் ரோடு ஐந்தாயிரம் கொடுத்தார்", 5000, "cash"],
    ["Viji 2500 gpay la kattinaanga", 2500, "upi"],
    ["collection entry Anthony 10000 bank", 10000, "bank"],
    ["GM Round Road anjaayiram kuduthaanga", 5000, "cash"],
    ["ரைமண்ட் ரெண்டு லட்சம் கொடுத்தார்", 200000, "cash"],
    ["Anthony gave me 7500 cheque", 7500, "cheque"],
    ["GM 5k vasool", 5000, "cash"],
    ["நேத்து GM 3000 வசூல்", 3000, "cash"],
  ] as const) {
    const e = parseBotEntry(q, NOW);
    assert.equal(e?.kind, "collection", q);
    assert.equal(e?.amount, amt, q);
    assert.equal(e?.paymentType, pay, q);
  }
  assert.equal(parseBotEntry("நேத்து GM 3000 வசூல்", NOW)?.date, "2026-12-31");
});

test("sale entries: single, multi-item, box, Tamil", () => {
  const one = parseBotEntry("GM Round Road ku Kanni Ayilai 25 kg 200 rate sale podu", NOW);
  assert.equal(one?.kind, "sale");
  assert.deepEqual(one?.items.map((i) => [i.quantity, i.price]), [[25, 200]]);

  const multi = parseBotEntry(
    "GM Round Road ku Kanni Ayilai 25 kg 200 rate, Maththi 10 kg 250 rate, Blue Crab 5 kg @ 850 sale podu", NOW);
  assert.equal(multi?.kind, "sale");
  assert.equal(multi?.items.length, 3);
  assert.equal(multi?.items.reduce((s, i) => s + i.quantity * i.price, 0), 5000 + 2500 + 4250);

  const box = parseBotEntry("GM ku Kanni Ayilai 6 box 25 kg 280 rate sale", NOW);
  assert.equal(box?.items[0].quantity, 150);
  assert.equal(box?.items[0].price, 280);

  const ta = parseBotEntry("ஜிஎம் ரவுண்ட் ரோடுக்கு கண்ணி அயிலை 25 கிலோ 200 ரேட் பில் போடு", NOW);
  assert.equal(ta?.kind, "sale");
  assert.deepEqual(ta?.items.map((i) => [i.quantity, i.price]), [[25, 200]]);

  const decimal = parseBotEntry("Viji ku Prawn(30-40) 2.25 kg 750 rate sale podu", NOW);
  assert.deepEqual(decimal?.items.map((i) => [i.quantity, i.price]), [[2.25, 750]]);
});

test("purchase voucher entries", () => {
  for (const q of [
    "RVA kitta Kanni Ayilai 100 kg 170 rate voucher podu",
    "purchase voucher RVA Maththi 50 kg @ 220",
    "ஆர்விஏ கிட்ட கண்ணி அயிலை 100 கிலோ 170 ரேட் வவுச்சர் போடு",
    "RVA kitta irundhu Vanjaram-M 25 kg 880 rate vaanginen",
  ]) {
    const e = parseBotEntry(q, NOW);
    assert.equal(e?.kind, "voucher", q);
    assert.equal(e?.items.length, 1, q);
  }
});

test("questions are never entries (existing flows untouched)", () => {
  for (const q of [
    "GM Round Road balance evlo?",
    "நான் எவ்ளோ கொடுக்கணும்?",
    "GM Round Road nethu enna vaanginaanga?",
    "Ellaroda balance list anuppu",
    "Vakkampatti customers outstanding",
    "GM Round Road bill PDF anuppu",
    "Payment link",
  ]) assert.equal(parseBotEntry(q, NOW), null, q);
});

test("confirm / cancel replies Tamil + English", () => {
  for (const q of ["yes", "ok", "சரி", "ஆமா", "seri podunga", "confirm", "1"])
    assert.equal(parseConfirmReply(q), "confirm", q);
  for (const q of ["no", "cancel", "வேண்டாம்", "vendaam", "2"])
    assert.equal(parseConfirmReply(q), "cancel", q);
  assert.equal(parseConfirmReply("GM balance evlo"), null);
});

test("number extraction: words, k, latcham, exclusions", () => {
  assert.deepEqual(extractNumbers("9789170437 number ku 5000"), [5000]);
  assert.deepEqual(extractNumbers("01/01/2027 bill 5000"), [5000]);
  assert.deepEqual(extractNumbers("1.5 latcham"), [150000]);
  assert.deepEqual(extractNumbers("ஆயிரத்து ஐநூறு"), [1500]);
  assert.deepEqual(extractNumbers("25 kg 200 rate"), [25, 200]);
});
