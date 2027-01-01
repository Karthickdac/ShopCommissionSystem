// Customer WhatsApp bot intent parsing (pure, tested).
// Customers message the shop's own WhatsApp number (text or voice note,
// Tamil or English / Tanglish) and ask about THEIR account only. The
// server identifies the customer by sender mobile; this module only
// understands the question.
import { cleanMoney, cleanQty } from "./number-format";
import { transliterateTamil } from "./tamil-transliterate";

export type BotIntent = "balance" | "purchases" | "bill" | "pay" | "help" | "unknown";
export type BotLang = "ta" | "en";

export interface BotQuery {
  intent: BotIntent;
  lang: BotLang;
  /** IST calendar date yyyy-mm-dd the customer asked about, if any. */
  date: string | null;
  billNo: string | null;
}

const hasTamil = (s: string) => /[\u0B80-\u0BFF]/.test(s);

function istToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
}
function shiftDate(ymd: string, days: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const TAMIL_MONTHS: Record<string, number> = {
  "ஜனவரி": 1, "பிப்ரவரி": 2, "மார்ச்": 3, "ஏப்ரல்": 4, "மே": 5, "ஜூன்": 6,
  "ஜூலை": 7, "ஆகஸ்ட்": 8, "செப்டம்பர்": 9, "அக்டோபர்": 10, "நவம்பர்": 11, "டிசம்பர்": 12,
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7,
  august: 8, september: 9, october: 10, november: 11, december: 12,
  jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
const TAMIL_DAY_WORDS: Record<string, number> = {
  "ஒன்று": 1, "ஒண்ணு": 1, "ஒன்னு": 1, "இரண்டு": 2, "ரெண்டு": 2, "மூன்று": 3, "மூணு": 3,
  "நான்கு": 4, "நாலு": 4, "ஐந்து": 5, "அஞ்சு": 5, "ஆறு": 6, "ஏழு": 7, "எட்டு": 8,
  "ஒன்பது": 9, "பத்து": 10, "பதினொன்று": 11, "பன்னிரண்டு": 12, "பன்னெண்டு": 12,
  "பதிமூன்று": 13, "பதினான்கு": 14, "பதினைந்து": 15, "பதினாறு": 16, "பதினேழு": 17,
  "பதினெட்டு": 18, "பத்தொன்பது": 19, "இருபது": 20, "இருபத்தொன்று": 21, "முப்பது": 30,
  "முப்பத்தொன்று": 31,
};

export function parseBotDate(text: string, now = new Date()): string | null {
  const s = text.toLowerCase();
  const today = istToday(now);
  // Dindigul/Madurai spoken forms: நேத்திக்கி, முந்தாநாளு, இன்னைக்கி...
  if (/(முந்தாநாள்|முந்தாநாளு|முந்தா நாள்|day before yesterday|mundha)/.test(s)) return shiftDate(today, -2);
  if (/(நேற்று|நேத்து|நேத்திக்கி|நேத்தைக்கி|நேற்றைக்கு|yesterday|nethu|netru|nethiki|nethaiki)/.test(s)) return shiftDate(today, -1);
  if (/(இன்று|இன்னைக்கு|இன்னைக்கி|இன்னிக்கு|today|inniku|inraiku|innaiku|inniki)/.test(s)) return today;
  // Spoken date: "ஜனவரி ஒன்று", "ஒண்ணாம் தேதி", "january 1", "1st january".
  for (const [name, month] of Object.entries(TAMIL_MONTHS)) {
    if (!s.includes(name)) continue;
    const rest = s.replace(name, " ");
    const num = rest.match(/\b(\d{1,2})(?:st|nd|rd|th)?\b/);
    let day = num ? Number(num[1]) : 0;
    if (!day) for (const [word, d] of Object.entries(TAMIL_DAY_WORDS)) if (rest.includes(word)) { day = d; break; }
    if (day >= 1 && day <= 31)
      return `${today.slice(0, 4)}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  const ordinal = s.match(/(\d{1,2})\s*(?:ஆம்|ஆந்தேதி|ஆம் தேதி|தேதி|st|nd|rd|th)/);
  if (ordinal) {
    const day = Number(ordinal[1]);
    if (day >= 1 && day <= 31) return `${today.slice(0, 8)}${String(day).padStart(2, "0")}`;
  }
  for (const [word, d] of Object.entries(TAMIL_DAY_WORDS)) {
    if (s.includes(`${word} தேதி`) || s.includes(`${word}ஆம்`))
      return `${today.slice(0, 8)}${String(d).padStart(2, "0")}`;
  }
  const iso = s.match(/(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const dmy = s.match(/\b(\d{1,2})[-/.](\d{1,2})(?:[-/.](20\d{2}|\d{2}))?\b/);
  if (dmy) {
    const y = dmy[3] ? (dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3]) : today.slice(0, 4);
    return `${y}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  return null;
}

export function parseBotQuery(raw: string, now = new Date()): BotQuery {
  const text = String(raw ?? "").trim();
  const s = text.toLowerCase();
  const lang: BotLang = hasTamil(text) ? "ta" : "en";
  const date = parseBotDate(text, now);
  const billMatch = text.match(/bill[-\s]?0*(\d{1,6})/i);
  const billNo = billMatch ? `BILL-${billMatch[1].padStart(6, "0")}` : null;

  // Spoken Tamil (voice notes) rarely uses the textbook words: customers
  // say "எவ்ளோ கொடுக்கணும்", "என் கணக்கு என்ன", "நேத்து என்ன மீன் எடுத்தேன்",
  // "ரசீது அனுப்புங்க". Match those, plus Tanglish and STT spelling variants.
  const asksPay = /(payment link|pay link|upi|qr|gpay|phonepe|paytm|online|ஆன்லைன்|க்யூஆர்|லிங்க்|link anup|link அனுப்ப|கட்ட லிங்க்)/.test(s)
    || (/\bpay\b/.test(s) && /(link|online|anup|அனுப்ப)/.test(s));
  // Madurai/Dindigul spoken: எம்புட்டு (how much), ரூவா, கடம், வேலன்சு (STT).
  const asksBalance = /(நிலுவை|நிலுவ|பாக்கி|பாக்கிய|மீதி|மீதம்|கணக்கு|கடன்|கடம்|இருப்பு|பேலன்ஸ்|பேலன்சு|வேலன்ஸ்|வேலன்சு|அவுட்ஸ்டாண்டிங்|எவ்வளவு|எவ்ளோ|எவ்வளோ|எம்புட்டு|எத்தனை ரூவா|ரூவா|அமௌன்ட்|அமவுண்ட்|அமௌண்ட்|கொடுக்கணும்|கொடுக்க வேண்டும்|கொடுக்கணுமா|குடுக்கணும்|தரணும்|தர வேண்டும்|கட்டணும்|கட்ட வேண்டும்|செலுத்த|தொகை|பணம்|காசு|balance|outstanding|bakki|baaki|paaki|niluvai|niluvay|evlo|evlavo|yevlavu|evvalavu|embuttu|embuddu|due|kadam|kanakku|kanaku|amount|how much|kodukkanum|kudukkanum|tharanum|kattanum|meedhi|meethi)/.test(s);
  const asksPurchases = /(வாங்கின|வாங்கிய|வாங்குன|வாங்கினாங்க|வாங்கினார்|வாங்குனாங்க|எடுத்தேன்|எடுத்தது|எடுத்தாங்க|எடுத்த|கொடுத்தீங்க|கொடுத்தாங்க|கொடுத்தது|குடுத்தீங்க|கொண்டு போன|கொண்டுபோன|அனுப்பினீங்க|பொருள்|பொருட்கள்|சரக்கு|மீன்|purchase|bought|items|item|porul|vangin|vaangin|vangiy|vaanginaanga|vanguna|vaangunadhu|eduthen|eduthaanga|eduthadhu|enna vangin|list|லிஸ்ட்|என்னென்ன)/.test(s);
  const asksSend = /(pdf|send|anup|அனுப்ப|காட்டு|kaattu)/.test(s);
  const asksBill = Boolean(billNo) || ((/(bill|பில்|பில்லு|ரசீது|invoice|receipt|rasidhu|raseedhu)/.test(s)) && (asksSend || !asksBalance));

  if (asksPay && !asksPurchases) return { intent: "pay", lang, date, billNo };
  if (asksBill && !asksPurchases) return { intent: "bill", lang, date, billNo };
  const strongPurchases = /(வாங்கின|வாங்கிய|வாங்குன|எடுத்தேன்|எடுத்தது|கொடுத்தீங்க|purchase|bought|vangin|vaangin|vangiy|eduthen)/.test(s);
  if (asksPurchases && (strongPurchases || date) && !/(நிலுவை|பாக்கி|balance|outstanding|bakki)/.test(s))
    return { intent: "purchases", lang, date: date ?? istToday(now), billNo };
  if (asksBalance) return { intent: "balance", lang, date, billNo };
  if (asksPurchases) return { intent: "purchases", lang, date: date ?? istToday(now), billNo };
  if (/(^|\s)(hi|hello|hey|வணக்கம்|help|menu|vanakkam|உதவி)(\s|$|[?.!])/.test(s))
    return { intent: "help", lang, date, billNo };
  // A date alone ("நேத்து?") most likely means that day's purchases.
  if (date) return { intent: "purchases", lang, date, billNo };
  return { intent: "unknown", lang, date, billNo };
}

export const money = (v: number) => `₹${cleanMoney(v)}`;

/** Bot display name: Tamil FIRST (stored Tamil name when present,
 *  otherwise transliterated from English), English kept in brackets so
 *  the exact master-data name is still recognisable. Karthick asked for
 *  Tamil names in bot replies even when the question was typed in
 *  English ("vakkampatti customers outstanding" listed English names). */
export function botDisplayName(name?: string | null, englishName?: string | null): string {
  const candidates = [name, englishName].map((v) => String(v ?? "").trim()).filter(Boolean);
  const tamilStored = candidates.find((v) => hasTamil(v));
  const english = candidates.find((v) => !hasTamil(v));
  const tamil = tamilStored || (english ? transliterateTamil(english) : "");
  if (!tamil) return english ?? "";
  return english && english !== tamil ? `${tamil} (${english})` : tamil;
}

export function botHelpText(shopName: string, lang: BotLang): string {
  return lang === "ta"
    ? `*${shopName}*\nவணக்கம்! இப்படி கேளுங்கள் (voice note-ம் அனுப்பலாம்):\n• "என் நிலுவை எவ்வளவு?"\n• "நேற்று என்ன வாங்கினேன்?"\n• "01/01/2027 வாங்கிய பொருட்கள்"\n• "பில் PDF அனுப்புங்கள்"\n• "Payment link"`
    : `*${shopName}*\nHello! Ask like this (voice note also works):\n• "What is my outstanding balance?"\n• "What did I buy yesterday?"\n• "Items purchased on 01/01/2027"\n• "Send bill PDF"\n• "Payment link"`;
}

export function botBalanceText(args: {
  shopName: string; customerName: string; balance: number; lang: BotLang;
}): string {
  const { shopName, customerName, balance, lang } = args;
  if (lang === "ta")
    return balance > 0
      ? `*${shopName}*\n${customerName}, உங்கள் நிலுவை: *${money(balance)}*\nPayment link வேண்டுமானால் "Payment link" என்று அனுப்புங்கள்.`
      : `*${shopName}*\n${customerName}, உங்களுக்கு நிலுவை இல்லை. நன்றி!`;
  return balance > 0
    ? `*${shopName}*\n${customerName}, your outstanding balance is *${money(balance)}*.\nSend "Payment link" to pay online (any part amount).`
    : `*${shopName}*\n${customerName}, you have no outstanding balance. Thank you!`;
}

export interface BotPurchaseLine {
  billNo: string; name: string; quantity: number; unit: string; price: number; total: number;
}

export function botPurchasesText(args: {
  shopName: string; customerName: string; dateLabel: string;
  lines: BotPurchaseLine[]; lang: BotLang;
}): string {
  const { shopName, customerName, dateLabel, lines, lang } = args;
  if (!lines.length)
    return lang === "ta"
      ? `*${shopName}*\n${customerName}, ${dateLabel} அன்று வாங்கிய பொருட்கள் எதுவும் இல்லை.`
      : `*${shopName}*\n${customerName}, no purchases on ${dateLabel}.`;
  const total = lines.reduce((s, l) => s + l.total, 0);
  const rows = lines.map((l, i) =>
    `${i + 1}. ${l.name} - ${cleanQty(l.quantity)} ${l.unit} @ ${money(l.price)} = ${money(l.total)}`);
  return lang === "ta"
    ? [`*${shopName}*`, `${customerName}, ${dateLabel} வாங்கியவை:`, ...rows, `மொத்தம்: *${money(total)}*`].join("\n")
    : [`*${shopName}*`, `${customerName}, purchases on ${dateLabel}:`, ...rows, `Total: *${money(total)}*`].join("\n");
}

// ---------------------------------------------------------------------------
// Admin mode: a shop admin (configured admin mobile / shop admin login)
// messages the shop number and names ANY customer to get that customer's
// balance, purchases, bills and collections. Non-admin senders never reach
// this — the server checks the sender number before using these helpers.

/** Normalize admin mobile list from settings input (comma/space separated
 *  string or array) to unique 10-digit numbers, max 10. */
export function normalizeAdminMobiles(input: unknown): string[] {
  const raw = Array.isArray(input) ? input.join(",") : String(input ?? "");
  const out: string[] = [];
  for (const part of raw.split(/[,;\n]+/)) {
    const digits = part.replace(/\D/g, "").slice(-10);
    if (digits.length === 10 && /^[6-9]/.test(digits) && !out.includes(digits)) out.push(digits);
    if (out.length >= 10) break;
  }
  return out;
}

/** Hourly incoming-message cap per sender. Admins test/query far more
 *  than customers; a shared 20/hr cap silently swallowed the owner's
 *  own messages after ~20 tests in an hour (2027-01-01). */
export const BOT_CUSTOMER_HOURLY_LIMIT = 20;
export const BOT_ADMIN_HOURLY_LIMIT = 200;
export function botHourlyLimit(isAdmin: boolean): number {
  return isAdmin ? BOT_ADMIN_HOURLY_LIMIT : BOT_CUSTOMER_HOURLY_LIMIT;
}

const normName = (s: string) =>
  String(s ?? "").toLowerCase().replace(/[^a-z0-9\u0B80-\u0BFF\s]/g, " ").replace(/\s+/g, " ").trim();

// Words in an admin query that are not part of a customer name.
const QUERY_STOPWORDS = new Set([
  "balance", "outstanding", "bakki", "baaki", "paaki", "niluvai", "evlo", "evlavo",
  "amount", "due", "kanakku", "details", "detail", "customer", "purchases", "purchase",
  "bills", "bill", "collections", "collection", "payment", "payments", "history",
  "today", "yesterday", "enna", "evvalavu", "how", "much", "what", "is", "the", "of",
  "irukku", "irukka", "sollu", "sollunga", "kaattu", "kaattunga", "anuppu", "anuppunga",
  "ennoda", "enakku", "avanga", "avaru", "vaanginaanga", "eduthaanga", "koduthaanga",
  "நிலுவை", "பாக்கி", "மீதி", "கணக்கு", "எவ்வளவு", "எவ்ளோ", "எவ்வளோ", "விவரம்", "விவரங்கள்",
  "வாங்கியது", "வாங்கினது", "வாங்கினாங்க", "எடுத்தாங்க", "கொடுத்தாங்க", "பில்", "பில்லு", "வசூல்", "கலெக்ஷன்", "இன்று", "இன்னைக்கு",
  "நேற்று", "நேத்து", "சொல்லுங்க", "சொல்லுங்கள்", "சொல்லு", "காட்டுங்க", "காட்டு", "அனுப்புங்க", "அனுப்புங்கள்", "அனுப்பு",
  "பேலன்ஸ்", "அமௌன்ட்", "அமவுண்ட்", "இருக்கு", "இருக்கா", "என்னோட", "என்னுடைய", "அவங்க", "அவரு", "என்ன",
  "ஓட", "உடைய", "oda", "udaya",
  "trader", "traders", "vyabari", "vyabarigal", "vyapaari", "customers",
  "வியாபாரி", "வியாபாரிகள்", "வியாபரி", "வியாபரிகள்", "கஸ்டமர்", "கஸ்டமர்கள்",
  "இருக்கிற", "இருக்குற", "இருக்கும்", "irukkura", "irukkira", "ulla",
  // Dindigul/Madurai spoken fillers.
  "எம்புட்டு", "இருக்குது", "இருக்குதா", "சொல்லுப்பா", "காட்டுப்பா", "அனுப்புப்பா",
  "நேத்திக்கி", "நேத்தைக்கி", "முந்தாநாளு", "இன்னிக்கு", "வேலன்சு", "பேலன்சு",
  "embuttu", "embuddu", "irukkudhu", "solluppa", "kaattuppa", "nethiki",
]);

export interface BotCustomerCandidate { id: number; name: string; englishName?: string | null; mobile?: string | null }

// --- Cross-script spoken-name matching -------------------------------------
// Voice notes transcribe English names into Tamil script: "GM Round Road"
// arrives as "ஜிஎம் ரவுண்ட் ரோடு" (or "ஜி.எம். ரவுண்ட் ரோடுக்கு ...").
// Transliterate Tamil to Latin, canonicalise both sides phonetically and
// fuzzy-match token by token so spoken names match however they are stored.
const TA_CONS: Record<string, string> = {
  "க": "k", "ங": "ng", "ச": "s", "ஞ": "ny", "ட": "t", "ண": "n", "த": "th", "ந": "n",
  "ப": "p", "ம": "m", "ய": "y", "ர": "r", "ல": "l", "வ": "v", "ழ": "zh", "ள": "l",
  "ற": "r", "ன": "n", "ஜ": "j", "ஷ": "sh", "ஸ": "s", "ஹ": "h",
};
const TA_VOWEL: Record<string, string> = {
  "அ": "a", "ஆ": "aa", "இ": "i", "ஈ": "ee", "உ": "u", "ஊ": "oo", "எ": "e", "ஏ": "e",
  "ஐ": "ai", "ஒ": "o", "ஓ": "o", "ஔ": "au",
};
const TA_SIGN: Record<string, string> = {
  "ா": "aa", "ி": "i", "ீ": "ee", "ு": "u", "ூ": "oo", "ெ": "e", "ே": "e",
  "ை": "ai", "ொ": "o", "ோ": "o", "ௌ": "au", "்": "",
};
export function tamilToLatin(text: string): string {
  const chars = Array.from(String(text ?? ""));
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (TA_CONS[ch]) {
      const next = chars[i + 1];
      if (next && next in TA_SIGN) { out += TA_CONS[ch] + TA_SIGN[next]; i++; }
      else out += TA_CONS[ch] + "a";
    } else if (TA_VOWEL[ch]) out += TA_VOWEL[ch];
    else if (ch in TA_SIGN) out += TA_SIGN[ch];
    else if (ch === "ஃ") continue;
    else out += ch;
  }
  return out;
}

/** Phonetic canonical form: initials (ji-em -> gm), digraphs, doubled
 *  letters and Tamil case suffixes (rodukku -> rodu) all collapse. */
function canonToken(raw: string): string {
  let t = tamilToLatin(raw).toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!t) return "";
  // Spoken initial letters: ஜிஎம் jiem -> gm, ஜி ji -> g, எம் em -> m ...
  t = t.replace(/^jiem/, "gm").replace(/^jien/, "gn").replace(/^jies/, "gs")
       .replace(/^ji(?=[a-z]{2,})/, "g");
  const INITIALS: Record<string, string> = {
    ji: "g", jee: "g", em: "m", en: "n", es: "s", ar: "r", aar: "r", ke: "k", pee: "p",
    eje: "ag", aje: "ag", aem: "m", aen: "n",
    pi: "p", tee: "t", ti: "t", vee: "v", vi: "v", ai: "i", dee: "d", bee: "b",
    see: "c", ef: "f", el: "l", oo: "u", yu: "u", ex: "x", zed: "z",
  };
  if (INITIALS[t]) return INITIALS[t];
  // Tamil case suffixes: -kku/-ku/-oda/-la/-le and locative -il/-l
  // (வக்கம்பட்டியில் / STT யாப்பம்பட்டில் -> vakkampatti).
  t = t.replace(/(kku|ku|oda|udaya|aaga|aga|il|la|le|l)$/, (m) =>
    t.length - m.length >= 4 ? "" : m);
  // STT hears வக்கம்பட்டி as யாப்பம்பட்டி: initial y/v swap, and the
  // locative -il leaves -patt where the stored name has -patti.
  if (t.length >= 5) t = t.replace(/^y/, "v");
  if (t.length >= 6) t = t.replace(/i$/, "");
  t = t.replace(/ph/g, "f").replace(/zh/g, "l").replace(/sh/g, "s")
       .replace(/ch/g, "s").replace(/th/g, "t").replace(/dh/g, "d")
       .replace(/bh/g, "b").replace(/gh/g, "g").replace(/kh/g, "k")
       .replace(/ck/g, "k").replace(/w/g, "v").replace(/z/g, "s")
       .replace(/j/g, "g")
       // Tamil script has one letter for k/g, t/d, p/b (ரோடு = road,
       // கோபால் = Gopal): collapse each pair to one sound.
       .replace(/k/g, "g").replace(/t/g, "d").replace(/p/g, "b")
       .replace(/(.)\1+/g, "$1");
  return t;
}
const skeleton = (t: string) =>
  t.replace(/[aeiou]/g, (v, i) => (i === 0 ? v : "")).replace(/[vhy]/g, "");
function editRatio(a: string, b: string): number {
  if (a === b) return 1;
  const m = a.length, n = b.length;
  if (!m || !n) return 0;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
    dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1,
      dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return 1 - dp[m][n] / Math.max(m, n);
}
function tokenSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (Math.min(a.length, b.length) <= 2) return 0; // initials must match exactly
  let sim = Math.max(editRatio(a, b), editRatio(skeleton(a), skeleton(b)));
  if (a.startsWith(b) || b.startsWith(a)) sim = Math.max(sim, 0.8);
  return sim;
}

// Name tokens that describe a place/shop, not a person: asking for
// "road" or "colony" alone must never single out one customer.
const GENERIC_NAME_TOKENS = new Set(
  ["road", "round", "colony", "market", "nagar", "street", "main",
   "fish", "traders", "staff", "shop", "stores", "hotel", "mess"]
    .map(canonToken));

/** Rank customers whose name appears in the admin's message (text/voice
 *  transcript, Tamil or English). Exact full-name match wins; otherwise
 *  cross-script phonetic token matching after removing query stopwords. */
export function matchCustomersByName<T extends BotCustomerCandidate>(customers: T[], text: string): T[] {
  const query = normName(text);
  if (!query) return [];
  const mobileInText = String(text).replace(/\D/g, "").match(/[6-9]\d{9}/)?.[0];
  const rawTokens = query.split(" ").filter((t) => t.length >= 1 && !QUERY_STOPWORDS.has(t));
  // Query token pool: each token + adjacent joins (ஜி எம் -> ஜிஎம், g m -> gm),
  // all canonicalised so Tamil voice matches English-stored names.
  const pool = new Set<string>();
  for (let i = 0; i < rawTokens.length; i++) {
    for (let len = 1; len <= 3 && i + len <= rawTokens.length; len++) {
      const joined = rawTokens.slice(i, i + len).join("");
      const c = canonToken(joined);
      if (c && !QUERY_STOPWORDS.has(c)) pool.add(c);
      const latin = tamilToLatin(joined).toLowerCase();
      if (latin && !QUERY_STOPWORDS.has(latin)) pool.add(latin);
    }
    // Initials said as one token ("RM Colony Viji", "NSK Chandiran")
    // must also match names stored split ("R.M.Colony.Viji").
    const single = tamilToLatin(rawTokens[i]).toLowerCase();
    if (/^[a-z]{2,4}$/.test(single))
      for (const ch of single) pool.add(canonToken(ch));
  }
  const queryTokens = Array.from(pool);
  const scored: { c: T; score: number; matchedTokens: number }[] = [];
  for (const c of customers) {
    let score = 0;
    let matchedTokens = 0;
    const consider = (s: number, tokens: number) => {
      if (s > score) { score = s; matchedTokens = tokens; }
    };
    if (mobileInText && String(c.mobile ?? "").replace(/\D/g, "").slice(-10) === mobileInText) consider(1000, 99);
    // Joined form too: "Siruna Patti" said as one word சிறுநாப்பட்டி,
    // "GM Round Road" as gmroundroad.
    const variants = [c.englishName, c.name,
      ...[c.englishName, c.name].map((v) => normName(v ?? "").replace(/ /g, "") || null)];
    for (const variant of variants) {
      const name = normName(variant ?? "");
      if (!name) continue;
      if (query.includes(name)) consider(500 + name.length, name.split(" ").length);
      const nameTokens = name.split(" ").map(canonToken).filter((t) => t.length >= 1);
      if (!nameTokens.length || !queryTokens.length) continue;
      const sims = nameTokens.map((nt) =>
        Math.max(0, ...queryTokens.map((qt) => tokenSimilarity(nt, qt))));
      const matched = sims.filter((s) => s >= 0.62).length;
      const avg = sims.reduce((a, b) => a + b, 0) / sims.length;
      // Partial match on generic tokens only ("road" -> GM Round Road)
      // is not a person match at all.
      const onlyGenericMatched = matched > 0 && matched < nameTokens.length &&
        nameTokens.every((nt, i) => sims[i] < 0.62 || GENERIC_NAME_TOKENS.has(nt));
      // A one-token name needs a close match: skeleton similarity is
      // loose enough that "round" ~ "raimand" (0.75) and the joined
      // query token "gmround" ~ "raimand" (0.8) scored 475-480 and
      // made exact "GM Round Road" look ambiguous (live 2027-01-01).
      if (matched === nameTokens.length &&
          (nameTokens.length > 1 || (sims[0] >= 0.85 &&
            // Joined-name skeleton is too loose alone ("yavijaya" ~
            // "viji" skeleton-equal): spelling must also be close.
            queryTokens.some((qt) => editRatio(nameTokens[0], qt) >= 0.7))))
        consider(400 + avg * 100, matched);
      else if (onlyGenericMatched) { /* no partial score */ }
      else if (matched >= 2 && matched / nameTokens.length >= 0.66)
        consider(150 + avg * 100, matched);
      else if (matched === 1 && nameTokens.length === 1 && sims[0] >= 0.85 &&
          queryTokens.some((qt) => editRatio(nameTokens[0], qt) >= 0.7))
        consider(250, 1);
      // One distinctive token spoken alone ("Raymond" / ரைமண்ட் ->
      // "raimand" for Vak.Raymond, "Anthony" for Kuttathu. Anthony)
      // must match even though the place/initial prefix was not said.
      // Skeleton similarity alone is too loose (Viji vs Vijaya), so the
      // canonical spelling must also be close. Several customers sharing
      // that token (the Vijis) all score alike and stay ambiguous.
      const bestIdx = nameTokens.reduce((best, nt, i) =>
        !GENERIC_NAME_TOKENS.has(nt) && (best < 0 || sims[i] > sims[best]) ? i : best, -1);
      const bestToken = nameTokens[bestIdx];
      if (bestToken && bestToken.length >= 4 && !GENERIC_NAME_TOKENS.has(bestToken)
        && sims[bestIdx] >= 0.9
        && queryTokens.some((qt) => editRatio(bestToken, qt) >= 0.7))
        consider(320 + sims[bestIdx] * 50, 1);
    }
    if (score > 0) scored.push({ c, score, matchedTokens });
  }
  scored.sort((a, b) => b.score - a.score || b.matchedTokens - a.matchedTokens);
  // A clear winner (full spoken-name match, or one distinctive token
  // like Raymond) should not be reported as ambiguous just because
  // weaker fuzzy matches also scored (raimand ~ round/road pulled
  // GM Round Road into the list). Equal strong matches stay ambiguous.
  // An exact full name in the message (score >= 500) is decisive
  // unless another customer also matches exactly (duplicate names).
  const exact = scored.filter((s) => s.score >= 500);
  if (exact.length === 1) return [exact[0].c];
  // Longer full name beats a subset name inside it ("Uzhavar
  // Karuppaiya" / "Kumar Samy" said in full is not ambiguous with
  // plain "Karuppaiya" / "Kumar"), even when scores are close.
  if (scored.length > 1 && scored[0].score >= 400 &&
      scored[0].matchedTokens > scored[1].matchedTokens &&
      scored[0].score >= scored[1].score - 20)
    return [scored[0].c];
  const clear = scored.length > 1 && scored[0].score >= 320 &&
    scored[0].score - scored[1].score >= 50 ? [scored[0]] : scored;
  return clear.map((s) => s.c);
}

export function botAdminHelpText(shopName: string, lang: BotLang): string {
  return lang === "ta"
    ? `*${shopName}* (Admin)\nCustomer peru solli kelunga (voice note-ம் அனுப்பலாம்):\n• "GM Round Road balance evlo?"\n• "GM Round Road details"\n• "GM Round Road nethu enna vaanginaanga?"\n• "Ellaroda balance list anuppu" (ella customer + total)\n• "Top 10 outstanding yaaru?"\n• "Vakkampatti traders details" (andha oor vyabarigal + balance)\nBalance, recent bills, collections ellaam varum.\n\n✍️ Entry-um podalam (confirm pannina dhaan save aagum):\n• "GM Round Road 5000 cash kuduthaanga" (collection)\n• "GM Round Road ku Kanni Ayilai 25 kg 200 rate sale podu"\n• "RVA kitta Kanni Ayilai 100 kg 170 rate voucher podu"`
    : `*${shopName}* (Admin)\nAsk with the customer name (voice note also works):\n• "GM Round Road balance?"\n• "GM Round Road details"\n• "What did GM Round Road buy yesterday?"\n• "Send all customers balance list" (everyone + total)\n• "Top 10 outstanding?"\n• "Vakkampatti traders details" (traders in that place + balances)\nYou will get balance, recent bills and collections.\n\n✍️ Entries too (saved only after you confirm):\n• "GM Round Road gave 5000 cash" (collection)\n• "Sale to GM Round Road: Kanni Ayilai 25 kg @ 200"\n• "Purchase voucher RVA: Kanni Ayilai 100 kg @ 170"`;
}

// --- Admin: ALL customers balance list ------------------------------------
// "Ellaroda balance-um venum", "எல்லார் ஒடு வேலன்சும் வேண்டும்" (STT-garbled
// voice), "all customers outstanding list", "top 10 bakki yaaru", "motha
// niluvai evlo". Admin-only; the server checks the sender before this runs.
export interface AdminAllBalancesQuery { limit: number | null }

export function parseAdminAllBalances(raw: string): AdminAllBalancesQuery | null {
  const s = String(raw ?? "").toLowerCase();
  const asksBalance = /(balance|outstanding|bakki|baaki|paaki|niluvai|niluvay|due|kanakku|பேலன்ஸ்|வேலன்ஸ்|பேலன்ச|வேலன்ச|பாக்கி|நிலுவை|நிலுவ|கணக்கு|மீதி|கடன்)/.test(s);
  const asksAll = /(all customers|every customer|everyone|ellar|ella customer|ellaarum|ellarum|ellorum|எல்லார்|எல்லாரும்|எல்லோரும்|எல்லா customer|எல்லா கஸ்டமர்|அனைவரும்|அனைத்து|மொத்த|motha|total outstanding|total balance|total bakki|list anup|list அனுப்ப|பட்டியல்)/.test(s);
  const topMatch = s.match(/\btop\s*(\d{1,3})?\b/) || s.match(/(?:அதிக|பெரிய|periya|adhiga|highest|biggest)\s*(?:பாக்கி|bakki|balance|நிலுவை)?\s*(\d{1,3})?/);
  const asksTop = Boolean(topMatch) && (asksBalance || /top/.test(s) || /(யார்|yaaru|who)/.test(s));
  if (asksTop) {
    const n = topMatch?.[1] ? Number(topMatch[1]) : 10;
    return { limit: Math.min(Math.max(n, 1), 100) };
  }
  if (asksAll && (asksBalance || /(list|பட்டியல்|அனுப்ப|anup)/.test(s))) return { limit: null };
  return null;
}

export interface BotBalanceRow { name: string; balance: number }

/** All-customers balance reply, chunked for WhatsApp: summary + total +
 *  top 10 first, then the full sorted list (positive balances), credit
 *  balances listed separately, zero-balance count only. */
export function botAdminAllBalancesTexts(args: {
  shopName: string; rows: BotBalanceRow[]; lang: BotLang; limit?: number | null;
}): string[] {
  const { shopName, lang, limit } = args;
  const rows = [...args.rows].sort((a, b) => b.balance - a.balance);
  const positive = rows.filter((r) => r.balance > 0.005);
  const credit = rows.filter((r) => r.balance < -0.005).sort((a, b) => a.balance - b.balance);
  const zeroCount = rows.length - positive.length - credit.length;
  const totalOutstanding = positive.reduce((sum, r) => sum + r.balance, 0);
  const totalCredit = credit.reduce((sum, r) => sum - r.balance, 0);
  const shown = limit ? positive.slice(0, limit) : positive;
  const ta = lang === "ta";

  const header = [
    `*${shopName}* (Admin)`,
    ta ? `📋 எல்லா customer நிலுவை` : `📋 All customers outstanding`,
    `${ta ? "மொத்த நிலுவை" : "Total outstanding"}: *${money(totalOutstanding)}* (${positive.length} ${ta ? "பேர்" : "customers"})`,
    ...(credit.length ? [`${ta ? "Credit balance" : "Credit balance"}: ${money(totalCredit)} (${credit.length} ${ta ? "பேர்" : "customers"})`] : []),
    ...(zeroCount ? [`${ta ? "நிலுவை இல்லாதவர்கள்" : "No balance"}: ${zeroCount}`] : []),
  ];
  if (!positive.length && !credit.length)
    return [[...header, ta ? "யாருக்கும் நிலுவை இல்லை. ✅" : "No customer has an outstanding balance. ✅"].join("\n")];

  const top = positive.slice(0, 10);
  const summary = [...header, "",
    ta ? `🔝 அதிக நிலுவை (Top ${top.length}):` : `🔝 Top outstanding (${top.length}):`,
    ...top.map((r, i) => `${i + 1}. ${r.name} - *${money(r.balance)}*`),
  ].join("\n");
  if (limit) return [summary];

  // Full list in ~3,200-char chunks so WhatsApp never truncates.
  const lines = shown.map((r, i) => `${i + 1}. ${r.name} - ${money(r.balance)}`);
  const creditLines = credit.length
    ? ["", ta ? "Credit balance:" : "Credit balance:",
       ...credit.map((r, i) => `${i + 1}. ${r.name} - ${money(-r.balance)} credit`)]
    : [];
  const allLines = [ta ? `📋 முழு பட்டியல் (${shown.length} பேர்):` : `📋 Full list (${shown.length} customers):`,
    ...lines, ...creditLines,
    "", `${ta ? "மொத்த நிலுவை" : "Total outstanding"}: *${money(totalOutstanding)}*`];
  const chunks: string[] = [summary];
  let current: string[] = [];
  let size = 0;
  for (const line of allLines) {
    if (size + line.length > 3200 && current.length) {
      chunks.push(current.join("\n"));
      current = []; size = 0;
    }
    current.push(line); size += line.length + 1;
  }
  if (current.length) chunks.push(current.join("\n"));
  return chunks.map((c, i) => chunks.length > 1 ? `${c}\n(${i + 1}/${chunks.length})` : c);
}

// --- Admin: traders/customers in a PLACE ---------------------------------
// "Vakkampatti-la irukkura vyabarigaloda details ellam venum" arrives from
// STT garbled ("யாப்பம்பட்டில் இருக்கேன் வியாபரியில்லோடு டிட்டில்லை...").
// The place name still phonetically matches a stored place; the server
// then lists every customer in that place with balances.
export interface BotPlaceCandidate { id: number; name: string; englishName?: string | null }

const PLACE_ALIASES: Record<string, string> = {
  trichy: "tiruchirappalli tiruchi", tiruchirappalli: "trichy tiruchi",
  dindigul: "dindukkal", palani: "pazhani", pazhani: "palani",
};
export function matchPlacesByName<T extends BotPlaceCandidate>(places: T[], text: string): T[] {
  return matchCustomersByName(
    places.map((p) => {
      const alias = PLACE_ALIASES[normName(p.englishName ?? p.name).replace(/ /g, "")];
      return { ...p, mobile: null,
        englishName: alias ? `${p.englishName ?? p.name} ${alias}` : p.englishName };
    }), text) as unknown as T[];
}

/** Plural trader/customer wording => a place LIST, not one customer. */
export function asksPlaceTraders(raw: string): boolean {
  const s = String(raw ?? "").toLowerCase();
  return /(traders|customers|vyabari|vyapaari|வியாபாரி|வியாபரி|கஸ்டமர்|எல்லாம்|ellam|ellaam|list|பட்டியல்|details|டிட்டில்|விவரம்)/.test(s);
}

export interface BotPlaceRow { name: string; mobile?: string | null; balance: number }

/** Place traders reply: count, total outstanding, each trader + balance
 *  (biggest first), chunked for WhatsApp. */
export function botAdminPlaceTexts(args: {
  shopName: string; placeName: string; rows: BotPlaceRow[]; lang: BotLang;
}): string[] {
  const { shopName, placeName, lang } = args;
  const ta = lang === "ta";
  const rows = [...args.rows].sort((a, b) => b.balance - a.balance);
  const total = rows.filter((r) => r.balance > 0.005).reduce((sum, r) => sum + r.balance, 0);
  const header = [
    `*${shopName}* (Admin)`,
    ta ? `📍 ${placeName} வியாபாரிகள் (${rows.length} பேர்)` : `📍 Traders in ${placeName} (${rows.length})`,
    `${ta ? "மொத்த நிலுவை" : "Total outstanding"}: *${money(total)}*`,
  ];
  if (!rows.length)
    return [[...header, ta ? "இந்த ஊரில் customer யாரும் இல்லை." : "No customers in this place."].join("\n")];
  const lines = rows.map((r, i) =>
    `${i + 1}. ${r.name}${r.mobile ? ` (${r.mobile})` : ""} - ${r.balance > 0.005 ? `*${money(r.balance)}*` : r.balance < -0.005 ? `${money(-r.balance)} credit` : ta ? "நிலுவை இல்லை" : "no balance"}`);
  const chunks: string[] = [];
  let current = [...header, ""];
  let size = current.join("\n").length;
  for (const line of lines) {
    if (size + line.length > 3200 && current.length > header.length + 1) {
      chunks.push(current.join("\n")); current = []; size = 0;
    }
    current.push(line); size += line.length + 1;
  }
  if (current.length) chunks.push(current.join("\n"));
  return chunks.map((c, i) => chunks.length > 1 ? `${c}\n(${i + 1}/${chunks.length})` : c);
}

/** Fallback when the place is only in customer addresses (no place row):
 *  customers whose address has a token phonetically matching the query. */
export function matchCustomersByAddress<T extends { address?: string | null }>(
  customers: T[], text: string,
): T[] {
  const queryTokens = normName(text).split(" ")
    .filter((t) => t && !QUERY_STOPWORDS.has(t)).map(canonToken)
    .filter((t) => t.length >= 5);
  if (!queryTokens.length) return [];
  return customers.filter((c) => {
    const addrTokens = normName(c.address ?? "").split(" ").map(canonToken)
      .filter((t) => t.length >= 5);
    return addrTokens.some((at) =>
      queryTokens.some((qt) => tokenSimilarity(at, qt) >= 0.8));
  });
}
