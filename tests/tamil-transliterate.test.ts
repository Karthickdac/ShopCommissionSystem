import { test } from "node:test";
import assert from "node:assert/strict";
import { transliterateTamil, tamilSuggestions } from "../shared/tamil-transliterate";

test("reported bug: paappu", () => {
  assert.equal(transliterateTamil("paappu"), "பாப்பு");
});
test("common fish names", () => {
  const cases: Record<string, string> = {
    nethili: "நெத்திலி", mathi: "மத்தி", kozhi: "கோழி", kanni: "கண்ணி",
    kanava: "கணவா", sankara: "சங்கரா", iraal: "இறால்", nandu: "நண்டு",
    vanjaram: "வஞ்சிரம்", kendai: "கெண்டை", meen: "மீன்", seela: "சீலா",
    paarai: "பாரை", keluthi: "கெளுத்தி", soorai: "சூரை",
  };
  for (const [en, ta] of Object.entries(cases)) assert.equal(transliterateTamil(en), ta, en);
});
test("syllable rules: long vowels, geminates, pulli, places, names", () => {
  assert.equal(transliterateTamil("paambu"), "பாம்பு");
  assert.equal(transliterateTamil("dindigul"), "திண்டுக்கல்");
  assert.equal(transliterateTamil("vakkampatti"), "வக்கம்பட்டி");
  assert.equal(transliterateTamil("murugan"), "முருகன்");
  assert.equal(transliterateTamil("karthick"), "கார்த்திக்");
  assert.equal(transliterateTamil("amma"), "அம்மா");
  assert.equal(transliterateTamil("appa"), "அப்பா");
});
test("suggestions include exact + dictionary prefix", () => {
  const s = tamilSuggestions("paap");
  assert.ok(s.some((x) => x.tamil === "பாப்பு"));
  assert.ok(tamilSuggestions("neth").some((x) => x.tamil === "நெத்திலி"));
});
