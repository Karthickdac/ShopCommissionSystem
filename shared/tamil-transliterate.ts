// Tanglish -> Tamil transliteration, syllable based (not regex replace).
// "paappu" -> பாப்பு, "nethili" -> நெத்திலி, "kozhi" -> கோழி (dictionary).

export const TAMIL_DICTIONARY: Record<string, string> = {
  // fish / market products
  paappu: "பாப்பு", meen: "மீன்", meenu: "மீனு", kendai: "கெண்டை",
  vanjaram: "வஞ்சிரம்", nethili: "நெத்திலி", nettili: "நெத்திலி",
  mathi: "மத்தி", keluthi: "கெளுத்தி", vavaal: "வவ்வால்", vellai: "வெள்ளை",
  soorai: "சூரை", ayila: "அயிலை", ayirai: "ஆயிரை", koduva: "கொடுவா",
  viral: "விரால்", paarai: "பாரை", para: "பாரை", sankara: "சங்கரா",
  kanni: "கண்ணி", kozhi: "கோழி", koli: "கோலி", kooli: "கோலி", kilaathi: "கிளாத்தி", samba: "சாம்பா", kizhisa: "கிழிசா", kilisa: "கிழிசா", kanava: "கணவா", iraal: "இறால்",
  nandu: "நண்டு", seela: "சீலா", kilicha: "கிளிச்சை", koravai: "கோரவை",
  oosi: "ஊசி", paambu: "பாம்பு", thirukkai: "திருக்கை", vaalai: "வாளை",
  karimeen: "கரிமீன்", rohu: "ரோகு", katla: "கட்லா", jalebi: "ஜலேபி",
  // places
  dindigul: "திண்டுக்கல்", dindigal: "திண்டுக்கல்", madurai: "மதுரை",
  vakkampatti: "வக்கம்பட்டி", yakappanpatti: "யாகப்பன்பட்டி",
  yagappanpatti: "யாகப்பன்பட்டி", mettuppatti: "மெட்டுப்பட்டி",
  kumbampatti: "கும்பம்பட்டி", santhai: "சந்தை", sandhai: "சந்தை",
  // common names
  karthick: "கார்த்திக்", murugan: "முருகன்", sekar: "சேகர்", raja: "ராஜா",
  rani: "ராணி", mary: "மேரி", anthony: "அந்தோணி", joseph: "ஜோசப்",
  selvaraj: "செல்வராஜ்", periyasamy: "பெரியசாமி", chinnamma: "சின்னம்மா", amma: "அம்மா", appa: "அப்பா",
  // common customer / place words seen in shop master data
  round: "ரவுண்ட்", road: "ரோடு", colony: "காலனி", staff: "ஸ்டாப்",
  kuttathu: "குட்டத்து", karuppaiya: "கருப்பையா", chandiran: "சந்திரன்",
  praveen: "பிரவீன்", ramakrishnan: "ராமகிருஷ்ணன்", easupallam: "ஏசுபள்ளம்",
  dharmar: "தர்மர்", veeraiya: "வீரையா", leelavathi: "லீலாவதி",
  jhoncy: "ஜான்சி", johncy: "ஜான்சி", thamarapatti: "தாமரைப்பட்டி",
  muthu: "முத்து", mohamed: "முகமது", mohammed: "முகமது", kavin: "கவின்",
  viji: "விஜி", uzhavar: "உழவர்", birla: "பிர்லா", chithra: "சித்ரா",
  balraj: "பால்ராஜ்", vijaya: "விஜயா", sutha: "சுதா", aj: "ஏஜே",
};

const VOWELS: [string, string, string][] = [
  // [tanglish, independent, matra]
  ["aa", "ஆ", "ா"], ["ae", "ஏ", "ே"], ["ea", "ஏ", "ே"],
  ["ee", "ஈ", "ீ"], ["ii", "ஈ", "ீ"], ["oo", "ஊ", "ூ"], ["uu", "ஊ", "ூ"],
  ["ai", "ஐ", "ை"], ["au", "ஔ", "ௌ"], ["ow", "ஔ", "ௌ"], ["oa", "ஓ", "ோ"], ["ou", "அவு", "வு"],
  ["a", "அ", ""], ["i", "இ", "ி"], ["u", "உ", "ு"],
  ["e", "எ", "ெ"], ["o", "ஒ", "ொ"],
];

const CONSONANTS: [string, string][] = [
  ["ksh", "க்ஷ"], ["ngg", "ங்க"], ["nj", "ஞ்ச"], ["ch", "ச"], ["sh", "ஷ"],
  ["zh", "ழ"], ["th", "த"], ["dh", "த"], ["ph", "ப"], ["bh", "ப"],
  ["kh", "க"], ["gh", "க"], ["jh", "ஜ"], ["gn", "ஞ"], ["ng", "ங"],
  ["nd", "ண்ட"], ["nt", "ந்த"], ["mb", "ம்ப"], ["mp", "ம்ப"],
  ["k", "க"], ["g", "க"], ["c", "ச"], ["s", "ச"], ["j", "ஜ"], ["z", "ஜ"],
  ["t", "ட"], ["d", "ட"], ["p", "ப"], ["b", "ப"], ["m", "ம"], ["y", "ய"],
  ["r", "ர"], ["l", "ல"], ["v", "வ"], ["w", "வ"], ["h", "ஹ"], ["f", "ஃப"],
  ["n", "ன"],
];

function matchAt<T extends [string, ...unknown[]]>(list: T[], s: string, i: number): T | null {
  for (const item of list) if (s.startsWith(item[0], i)) return item;
  return null;
}

const INITIAL_TAMIL: Record<string, string> = {
  a: "ஏ", b: "பி", c: "சி", d: "டி", e: "இ", f: "எஃப்", g: "ஜி", h: "எச்",
  i: "ஐ", j: "ஜே", k: "கே", l: "எல்", m: "எம்", n: "என்", o: "ஓ", p: "பி",
  q: "க்யூ", r: "ஆர்", s: "எஸ்", t: "டி", u: "யூ", v: "வி", w: "டபிள்யூ",
  x: "எக்ஸ்", y: "ஒய்", z: "இசட்",
};

function transliterateWord(raw: string): string {
  const s = raw.toLowerCase();
  if (TAMIL_DICTIONARY[s]) return TAMIL_DICTIONARY[s];
  // Initials in customer names: GM -> ஜிஎம், NSK -> என்எஸ்கே, YA -> ஒய்ஏ.
  if (/^[A-Z]{1,4}$/.test(raw)) return Array.from(s).map((ch) => INITIAL_TAMIL[ch] ?? ch).join("");
  let out = "", i = 0;
  while (i < s.length) {
    const v = matchAt(VOWELS, s, i);
    if (v && (i === 0 || /[^a-z]/.test(s[i - 1]))) { out += v[1]; i += v[0].length; continue; }
    const c = matchAt(CONSONANTS, s, i);
    if (!c) { out += s[i]; i++; continue; }
    let base = c[1];
    // n: initial ந, before t/d ண் handled by nd/nt clusters
    if (c[0] === "n" && i === 0) base = "ந";
    i += c[0].length;
    // geminate: same consonant again -> pulli + consonant (pp -> ப்ப)
    const next = matchAt(CONSONANTS, s, i);
    if (next && next[0] === c[0] && c[0].length === 1) {
      // nn is ண்ண (kanni), ll ல்ல, rr ற்ற
      if (c[0] === "n") base = "ண";
      if (c[0] === "r") base = "ற";
      out += base + "்";
      continue; // next iteration emits the consonant with its vowel
    }
    const vowel = matchAt(VOWELS, s, i);
    if (vowel) { out += base + vowel[2]; i += vowel[0].length; }
    else out += base + "்"; // final / pre-consonant pulli
  }
  return out;
}

export function transliterateTamil(text: string): string {
  if (!text) return "";
  return text.split(/(\s+)/).map((part) =>
    /^\s+$/.test(part) ? part : part.split(/([-./])/).map((w) => {
      if (/^[-./]$/.test(w) || !/[a-zA-Z]/.test(w)) return w;
      const m = w.match(/^([^a-zA-Z]*)([a-zA-Z]+)([^a-zA-Z]*)$/);
      return m ? `${m[1]}${transliterateWord(m[2])}${m[3]}` : w;
    }).join("")
  ).join("");
}

export interface TamilSuggestion { tanglish: string; tamil: string }

export function tamilSuggestions(input: string, limit = 6): TamilSuggestion[] {
  const q = input.trim().toLowerCase().split(/\s+/).pop() || "";
  if (!q) return [];
  const out: TamilSuggestion[] = [];
  const exact = transliterateTamil(input.trim());
  if (exact && exact !== input.trim()) out.push({ tanglish: input.trim(), tamil: exact });
  for (const [tanglish, tamil] of Object.entries(TAMIL_DICTIONARY)) {
    if (out.length >= limit) break;
    if (tanglish.startsWith(q) && tamil !== exact) out.push({ tanglish, tamil });
  }
  return out;
}
