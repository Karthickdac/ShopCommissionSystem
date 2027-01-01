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

test("spoken Tamil voice-note variants (not textbook words)", () => {
  for (const q of [
    "நான் எவ்ளோ கொடுக்கணும்?",
    "என் கணக்கு என்ன ஆச்சு?",
    "பாக்கி எவ்வளோ இருக்கு?",
    "மீதி தொகை சொல்லுங்க",
    "எனக்கு எவ்வளவு பணம் கட்டணும்?",
    "enakku evlavo kodukkanum?",
    "kanakku evlo irukku?",
  ]) assert.equal(parseBotQuery(q, NOW).intent, "balance", q);
  for (const [q, d] of [
    ["நேத்து என்ன மீன் எடுத்தேன்?", "2026-12-31"],
    ["முந்தாநாள் வாங்கினது என்னென்ன?", "2026-12-30"],
    ["இன்னைக்கு என்ன சரக்கு கொடுத்தீங்க?", "2027-01-01"],
    ["ஜனவரி ஒன்று வாங்கிய பொருட்கள்", "2027-01-01"],
    ["nethu enna eduthen?", "2026-12-31"],
  ] as const) {
    const r = parseBotQuery(q, NOW);
    assert.equal(r.intent, "purchases", q);
    assert.equal(r.date, d, q);
  }
  assert.equal(parseBotQuery("ரசீது அனுப்புங்க", NOW).intent, "bill");
  assert.equal(parseBotQuery("பில்லு அனுப்புங்கள்", NOW).intent, "bill");
  assert.equal(parseBotQuery("QR அனுப்புங்க", NOW).intent, "pay");
  assert.equal(parseBotQuery("online la katta link anuppunga", NOW).intent, "pay");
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

import { matchCustomersByName, normalizeAdminMobiles } from "../shared/whatsapp-bot";

test("admin mobiles normalize", () => {
  assert.deepEqual(normalizeAdminMobiles("+91 98765 43210, 8765432109, 123"), ["9876543210", "8765432109"]);
  assert.deepEqual(normalizeAdminMobiles(["9876543210", "9876543210"]), ["9876543210"]);
});

test("admin customer name matching", () => {
  const customers = [
    { id: 1, name: "ஜி எம் ரவுண்ட் ரோடு", englishName: "GM Round Road", mobile: "9000000001" },
    { id: 2, name: "குமார்", englishName: "Kumar", mobile: "9000000002" },
    { id: 3, name: "குமார் சாமி", englishName: "Kumar Samy", mobile: "9000000003" },
  ];
  assert.equal(matchCustomersByName(customers, "GM Round Road balance evlo?")[0].id, 1);
  assert.equal(matchCustomersByName(customers, "GM Round Road details")[0].id, 1);
  assert.equal(matchCustomersByName(customers, "ஜி எம் ரவுண்ட் ரோடு நிலுவை எவ்வளவு")[0].id, 1);
  assert.equal(matchCustomersByName(customers, "Kumar Samy collections")[0].id, 3);
  assert.equal(matchCustomersByName(customers, "9000000002 balance")[0].id, 2);
  assert.equal(matchCustomersByName(customers, "balance evlo?").length, 0);
});

test("admin spoken Tamil name matches English-stored customer (live transcripts)", () => {
  const customers = [
    { id: 1, name: "GM Round Road", englishName: "GM Round Road", mobile: "9000000001" },
    { id: 2, name: "குமார்", englishName: "Kumar", mobile: "9000000002" },
    { id: 3, name: "ரவுண்ட் ரோடு ராஜ்", englishName: "Round Road Raj", mobile: "9000000003" },
  ];
  // Exact transcripts from live logs 2027-01-01 20:39 IST.
  assert.equal(matchCustomersByName(customers, "ஜிஎம் ரவுண்ட் ரோடு பேலன்ஸ் எவ்வளோ?")[0].id, 1);
  assert.equal(matchCustomersByName(customers, "ஜி.எம். ரவுண்ட் ரோடுக்கு எவ்வளவு பேலன்ஸ் இருக்கு?")[0].id, 1);
  assert.equal(matchCustomersByName(customers, "GM round road balance எவுள்ளும்")[0].id, 1);
  assert.equal(matchCustomersByName(customers, "குமார் அவங்க பாக்கி எவ்வளோ இருக்கு சொல்லு")[0].id, 2);
  assert.equal(matchCustomersByName(customers, "kumar oda details kaattu")[0].id, 2);
});

test("natural questions: bill amount is balance, third-person purchases", () => {
  assert.equal(parseBotQuery("வர்ற சனிக்கிழமை என்னோட பில் அமௌன்ட் எவ்வளோ?", NOW).intent, "balance");
  assert.equal(parseBotQuery("என்னோட லேட்டஸ்ட் பில் அனுப்புங்க.", NOW).intent, "bill");
  assert.equal(parseBotQuery("GM Round Road nethu enna vaanginaanga?", NOW).intent, "purchases");
  assert.equal(parseBotQuery("அவங்க நேத்து என்ன எடுத்தாங்க?", NOW).intent, "purchases");
});

import { parseAdminAllBalances, botAdminAllBalancesTexts } from "../shared/whatsapp-bot";

test("admin all-customers balance list intent (incl STT-garbled voice)", () => {
  assert.deepEqual(parseAdminAllBalances("Ellaroda balance list anuppu"), { limit: null });
  assert.deepEqual(parseAdminAllBalances("எல்லார் ஒடு வேலன்சும் வேண்டும்"), { limit: null });
  assert.deepEqual(parseAdminAllBalances("all customers outstanding list"), { limit: null });
  assert.deepEqual(parseAdminAllBalances("motha niluvai evlo?"), { limit: null });
  assert.deepEqual(parseAdminAllBalances("Top 10 outstanding yaaru?"), { limit: 10 });
  assert.deepEqual(parseAdminAllBalances("அதிக பாக்கி யார்?"), { limit: 10 });
  assert.equal(parseAdminAllBalances("GM Round Road balance evlo?"), null);
  assert.equal(parseAdminAllBalances("en niluvai evlo?"), null);
});

test("all-balances reply: total, top, full list, credit separate, chunked", () => {
  const rows = [
    { name: "A", balance: 5000 }, { name: "B", balance: 89560 },
    { name: "C", balance: 0 }, { name: "D", balance: -1200 },
    ...Array.from({ length: 200 }, (_, i) => ({ name: `Customer ${i}`, balance: 100 + i })),
  ];
  const texts = botAdminAllBalancesTexts({ shopName: "KMM", rows, lang: "en" });
  assert.match(texts[0], /Total outstanding/);
  assert.match(texts[0], /1\. B - \*₹89,560\*/);
  assert.ok(texts.length > 1, "full list chunked");
  const joined = texts.join("\n");
  assert.match(joined, /Full list \(202 customers\)/);
  assert.match(joined, /D - ₹1,200 credit/);
  assert.match(joined, /No balance: 1/);
  const topOnly = botAdminAllBalancesTexts({ shopName: "KMM", rows, lang: "ta", limit: 2 });
  assert.equal(topOnly.length, 1);
  assert.match(topOnly[0], /மொத்த நிலுவை/);
});

import { matchPlacesByName, asksPlaceTraders, botAdminPlaceTexts } from "../shared/whatsapp-bot";

test("admin place traders (Vakkampatti voice, STT-garbled)", () => {
  const places = [
    { id: 1, name: "வக்கம்பட்டி", englishName: "Vakkampatti" },
    { id: 2, name: "திண்டுக்கல்", englishName: "Dindigul" },
  ];
  // Exact garbled transcript from live voice note 2027-01-01 20:56 IST.
  const garbled = "யாப்பம்பட்டில் இருக்கேன் வியாபரியில்லோடு டிட்டில்லை நாய்டுத்தனாகும்";
  assert.equal(matchPlacesByName(places, garbled)[0].id, 1);
  assert.equal(matchPlacesByName(places, "Vakkampatti traders details")[0].id, 1);
  assert.equal(matchPlacesByName(places, "vakkampatti customers outstanding")[0].id, 1);
  assert.equal(matchPlacesByName(places, "GM Round Road balance evlo?").length, 0);
  assert.equal(asksPlaceTraders(garbled), true);
  assert.equal(asksPlaceTraders("Vakkampatti traders details"), true);
  assert.equal(asksPlaceTraders("GM Round Road balance evlo?"), false);
  const texts = botAdminPlaceTexts({
    shopName: "KMM", placeName: "Vakkampatti", lang: "ta",
    rows: [
      { name: "A", mobile: "9000000001", balance: 5000 },
      { name: "B", mobile: "9000000002", balance: 89560 },
      { name: "C", balance: 0 },
    ],
  });
  assert.match(texts[0], /Vakkampatti வியாபாரிகள் \(3 பேர்\)/);
  assert.match(texts[0], /மொத்த நிலுவை: \*₹94,560\*/);
  assert.match(texts[0], /1\. B \(9000000002\) - \*₹89,560\*/);
});

import { matchCustomersByAddress } from "../shared/whatsapp-bot";
test("place fallback via customer address", () => {
  const cs = [
    { id: 1, address: "Vakkampatti, Dindigul" },
    { id: 2, address: "Anna Fish Market, Dindigul" },
    { id: 3, address: "வக்கம்பட்டி" },
  ];
  const got = matchCustomersByAddress(cs, "யாப்பம்பட்டில் இருக்கேன் வியாபரியில்லோடு டிட்டில்லை");
  assert.deepEqual(got.map((c) => c.id), [1, 3]);
});

import { botHourlyLimit } from "../shared/whatsapp-bot";
test("admin hourly limit far above customer cap", () => {
  assert.equal(botHourlyLimit(false), 20);
  assert.ok(botHourlyLimit(true) >= 100);
});

test("single distinctive token matches; weak fuzzy does not create ambiguity", () => {
  const customers = [
    { id: 1, name: "GM Round Road", englishName: "GM Round Road", mobile: "9789170437" },
    { id: 2, name: "வக்.ரைமண்ட்", englishName: "Vak.Raymond", mobile: "8526722456" },
    { id: 3, name: "R.M.Colony.Viji", englishName: "R.M.Colony.Viji", mobile: "9750339498" },
    { id: 4, name: "Aj.Viji", englishName: "Aj.Viji", mobile: "9787091107" },
    { id: 5, name: "Kuttathu. Anthony", englishName: "Kuttathu. Anthony", mobile: null },
    { id: 6, name: "Ya.Vijaya", englishName: "Ya.Vijaya", mobile: null },
  ];
  // "raimand" (spoken ரைமண்ட்) is Raymond alone — GM Round Road must
  // not appear as an ambiguous/wrong match (live complaint 2027-01-01).
  for (const q of ["raimand balance", "Raymond balance evlo?", "ரைமண்ட் பேலன்ஸ் எவ்வளோ?", "ரைமண்ட் எம்புட்டு பாக்கி?"])
    assert.deepEqual(matchCustomersByName(customers, q).map((c) => c.id), [2], q);
  assert.deepEqual(matchCustomersByName(customers, "Anthony balance").map((c) => c.id), [5]);
  // Shared token stays genuinely ambiguous; Vijaya is not a Viji.
  assert.deepEqual(matchCustomersByName(customers, "Viji balance").map((c) => c.id).sort(), [3, 4]);
  assert.deepEqual(matchCustomersByName(customers, "Vijaya balance").map((c) => c.id), [6]);
  // Generic place words alone never single out a customer.
  assert.equal(matchCustomersByName(customers, "road balance").length, 0);
  assert.equal(matchCustomersByName(customers, "GM Round Road balance evlo?")[0].id, 1);
});

test("Dindigul/Madurai spoken Tamil accents", () => {
  for (const q of ["எம்புட்டு பாக்கி இருக்கு?", "வேலன்சு எம்புட்டு?", "ரைமண்ட் கடம் எம்புட்டு இருக்குது சொல்லுப்பா"])
    assert.equal(parseBotQuery(q, NOW).intent, "balance", q);
  const y = parseBotQuery("நேத்திக்கி என்ன வாங்குனேன்?", NOW);
  assert.equal(y.intent, "purchases");
  assert.equal(y.date, "2026-12-31");
  assert.equal(parseBotQuery("முந்தாநாளு என்ன சரக்கு குடுத்தீங்க?", NOW).date, "2026-12-30");
  assert.equal(parseBotQuery("embuttu bakki irukkudhu?", NOW).intent, "balance");
});

import { botDisplayName } from "../shared/whatsapp-bot";
test("bot names: Tamil primary, transliterated when Tamil name missing", () => {
  // Stored Tamil name wins, English kept in brackets.
  assert.equal(botDisplayName("குமார்", "Kumar"), "குமார் (Kumar)");
  assert.equal(botDisplayName("வக்கம்பட்டி", "Vakkampatti"), "வக்கம்பட்டி (Vakkampatti)");
  // English-only master data (live KMM list 2027-01-01) transliterates.
  assert.equal(botDisplayName("GM Round Road", "GM Round Road"), "ஜிஎம் ரவுண்ட் ரோடு (GM Round Road)");
  assert.equal(botDisplayName("Dindigul", "Dindigul"), "திண்டுக்கல் (Dindigul)");
  assert.equal(botDisplayName("Kuttathu. Anthony", null), "குட்டத்து. அந்தோணி (Kuttathu. Anthony)");
  assert.equal(botDisplayName("R.M.Colony.Viji", null), "ஆர்.எம்.காலனி.விஜி (R.M.Colony.Viji)");
  assert.equal(botDisplayName("NSK.Chandiran", null), "என்எஸ்கே.சந்திரன் (NSK.Chandiran)");
  assert.equal(botDisplayName("Kalai (Staff)", null), "கலை (ஸ்டாப்) (Kalai (Staff))");
  assert.equal(botDisplayName("கண்ணி அயிலை", "Kanni Ayilai"), "கண்ணி அயிலை (Kanni Ayilai)");
  assert.equal(botDisplayName("குமார்", null), "குமார்");
  assert.equal(botDisplayName(null, null), "");
});

import { matchPlacesByName, asksPlaceTraders } from "../shared/whatsapp-bot";
test("trained variants: every KMM customer + place, Tamil/Tanglish/STT", () => {
  const names = ["GM Round Road","raimand","Kuttathu. Anthony","R.M.Colony.Viji","Aj.Viji",
    "NSK.Chandiran","Karuppaiya","Kalai (Staff)","Uzhavar Karuppaiya","Praveen Ramakrishnan",
    "Easupallam Dharmar","YA.Kavin","Veeraiya","Leelavathi Jhoncy","Thamarapatti Muthu",
    "Raja Mohamed","YA.Birla","Olly Chithra","Va.Balraj","Ai.Murugan","Ya.Vijaya",
    "Siruna.Patti. Sevuthiyamma","YA.Sekar","YA.Sutha","Iyyam.Tamilmaran","Kumar","Kumar Samy"];
  const cs = names.map((n, i) => ({ id: i + 1, name: n, englishName: n, mobile: null }));
  const queries: [string, number][] = [
    // Exact full name must never be ambiguous with raimand (live 2027-01-01 21:18).
    ["GM Round Road",1],["ஜிஎம் ரவுண்ட் ரோடு பேலன்ஸ் எவ்வளோ?",1],["gm round road bakki",1],
    ["raimand balance",2],["ரைமண்ட் எம்புட்டு பாக்கி?",2],["Raymond details",2],
    ["Anthony balance",3],["அந்தோணி பாக்கி எம்புட்டு?",3],["kuttathu anthony details",3],
    ["R M Colony Viji balance",4],["ஆர் எம் காலனி விஜி பாக்கி",4],["RM Colony Viji",4],
    ["Aj Viji balance",5],["ஏஜே விஜி பேலன்ஸ்",5],
    ["NSK Chandiran balance",6],["என்எஸ்கே சந்திரன் பாக்கி",6],["Chandiran details",6],
    ["Karuppaiya balance",7],["கருப்பையா பாக்கி எம்புட்டு?",7],
    ["Kalai balance",8],["கலை பாக்கி",8],
    ["Uzhavar Karuppaiya balance",9],["உழவர் கருப்பையா பாக்கி",9],
    ["Praveen Ramakrishnan balance",10],["பிரவீன் ராமகிருஷ்ணன் பாக்கி",10],
    ["Praveen details",10],["Ramakrishnan balance",10],
    ["Easupallam Dharmar balance",11],["ஈசுப்பள்ளம் தர்மர் பாக்கி",11],["Dharmar details",11],
    ["YA Kavin balance",12],["ஒய்ஏ கவின் பாக்கி",12],["Kavin details",12],
    ["Veeraiya balance",13],["வீரையா பாக்கி",13],
    ["Leelavathi Jhoncy balance",14],["லீலாவதி ஜான்சி பாக்கி",14],["Leelavathi details",14],
    ["Thamarapatti Muthu balance",15],["தாமரைப்பட்டி முத்து பாக்கி",15],["Muthu details",15],
    ["Raja Mohamed balance",16],["ராஜா முகமது பாக்கி",16],["Mohamed details",16],
    ["YA Birla balance",17],["பிர்லா பாக்கி",17],
    ["Olly Chithra balance",18],["சித்ரா பாக்கி",18],
    ["Va Balraj balance",19],["பல்ராஜ் பாக்கி",19],
    ["Ai Murugan balance",20],["முருகன் பாக்கி எம்புட்டு?",20],
    ["Ya Vijaya balance",21],["விஜயா பாக்கி",21],
    ["Sevuthiyamma balance",22],["செவுத்தியம்மா பாக்கி",22],
    ["YA Sekar balance",23],["சேகர் பாக்கி",23],
    ["YA Sutha balance",24],["சுதா பாக்கி",24],
    ["Iyyam Tamilmaran balance",25],["தமிழ்மாறன் பாக்கி",25],
    ["Kumar balance",26],["குமார் பாக்கி",26],
    ["Kumar Samy balance",27],["குமார் சாமி பாக்கி",27],
  ];
  for (const [q, id] of queries)
    assert.deepEqual(matchCustomersByName(cs, q).map((c) => c.id), [id], q);
  // Shared first name stays ambiguous; generic words match nobody.
  assert.deepEqual(matchCustomersByName(cs, "Viji balance").map((c) => c.id).sort(), [4, 5]);
  assert.equal(matchCustomersByName(cs, "round road balance").length, 0);

  const places = ["Dindigul","Vakkampatti","Thamarapatti","Anna Fish Market","Kasivilangi",
    "Trichy","Madurai","Natham","Palani","Oddanchatram","Vedasandur","Siruna Patti",
    "Easupallam","Kulumani"].map((n, i) => ({ id: i + 1, name: n, englishName: n }));
  const placeQueries: [string, number][] = [
    ["dindigul traders details",1],["திண்டுக்கல் வியாபாரிகள்",1],["dindukkal vyabarigal",1],
    ["vakkampatti customers outstanding",2],["வக்கம்பட்டி வியாபாரிகள்",2],
    ["யாப்பம்பட்டில் வியாபாரிகள்",2],["vakkampatti la irukkura traders",2],
    ["thamarapatti traders",3],["தாமரைப்பட்டி வியாபாரிகள்",3],["thamarapatti customers list",3],
    ["anna fish market traders",4],["அண்ணா மீன் மார்க்கெட் வியாபாரிகள்",4],
    ["kasivilangi traders",5],["காசிவிலங்கி வியாபாரிகள்",5],
    ["trichy traders details",6],["திருச்சி வியாபாரிகள்",6],["tiruchirappalli traders",6],
    ["madurai traders",7],["மதுரை வியாபாரிகள்",7],
    ["natham traders",8],["நத்தம் வியாபாரிகள்",8],
    ["palani traders",9],["பழனி வியாபாரிகள்",9],
    ["oddanchatram traders",10],["ஒட்டன்சத்திரம் வியாபாரிகள்",10],
    ["vedasandur traders",11],["வேடசந்தூர் வியாபாரிகள்",11],
    ["siruna patti traders",12],["சிறுநாப்பட்டி வியாபாரிகள்",12],
    ["easupallam traders",13],["ஈசுப்பள்ளம் வியாபாரிகள்",13],
    ["kulumani traders",14],["குழுமணி வியாபாரிகள்",14],
  ];
  for (const [q, id] of placeQueries) {
    assert.equal(matchPlacesByName(places, q)[0]?.id, id, q);
    assert.equal(asksPlaceTraders(q), true, q);
  }
});
