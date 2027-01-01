// Customer WhatsApp bot intent parsing (pure, tested).
// Customers message the shop's own WhatsApp number (text or voice note,
// Tamil or English / Tanglish) and ask about THEIR account only. The
// server identifies the customer by sender mobile; this module only
// understands the question.
import { cleanMoney, cleanQty } from "./number-format";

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
  if (/(முந்தாநாள்|முந்தா நாள்|day before yesterday|mundha)/.test(s)) return shiftDate(today, -2);
  if (/(நேற்று|நேத்து|yesterday|nethu|netru|nethiki)/.test(s)) return shiftDate(today, -1);
  if (/(இன்று|இன்னைக்கு|இன்னைக்கி|today|inniku|inraiku|innaiku)/.test(s)) return today;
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
  const asksBalance = /(நிலுவை|நிலுவ|பாக்கி|பாக்கிய|மீதி|மீதம்|கணக்கு|கடன்|இருப்பு|பேலன்ஸ்|அவுட்ஸ்டாண்டிங்|எவ்வளவு|எவ்ளோ|எவ்வளோ|கொடுக்கணும்|கொடுக்க வேண்டும்|கொடுக்கணுமா|தரணும்|தர வேண்டும்|கட்டணும்|கட்ட வேண்டும்|செலுத்த|தொகை|பணம்|காசு|balance|outstanding|bakki|baaki|paaki|niluvai|niluvay|evlo|evlavo|yevlavu|evvalavu|due|kadam|kanakku|kanaku|amount|how much|kodukkanum|kudukkanum|tharanum|kattanum|meedhi|meethi)/.test(s);
  const asksPurchases = /(வாங்கின|வாங்கிய|வாங்குன|எடுத்தேன்|எடுத்தது|எடுத்த|கொடுத்தீங்க|கொடுத்தது|அனுப்பினீங்க|பொருள்|பொருட்கள்|சரக்கு|மீன்|purchase|bought|items|item|porul|vangin|vaangin|vangiy|eduthen|eduthadhu|enna vangin|list|லிஸ்ட்|என்னென்ன)/.test(s);
  const asksBill = Boolean(billNo) || /(bill|பில்|பில்லு|ரசீது|invoice|receipt|rasidhu|raseedhu)/.test(s);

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

const normName = (s: string) =>
  String(s ?? "").toLowerCase().replace(/[^a-z0-9\u0B80-\u0BFF\s]/g, " ").replace(/\s+/g, " ").trim();

// Words in an admin query that are not part of a customer name.
const QUERY_STOPWORDS = new Set([
  "balance", "outstanding", "bakki", "baaki", "paaki", "niluvai", "evlo", "evlavo",
  "amount", "due", "kanakku", "details", "detail", "customer", "purchases", "purchase",
  "bills", "bill", "collections", "collection", "payment", "payments", "history",
  "today", "yesterday", "enna", "evvalavu", "how", "much", "what", "is", "the", "of",
  "நிலுவை", "பாக்கி", "மீதி", "கணக்கு", "எவ்வளவு", "எவ்ளோ", "விவரம்", "விவரங்கள்",
  "வாங்கியது", "வாங்கினது", "பில்", "வசூல்", "கலெக்ஷன்", "இன்று", "இன்னைக்கு",
  "நேற்று", "நேத்து", "சொல்லுங்க", "சொல்லுங்கள்", "காட்டுங்க", "அனுப்புங்க", "அனுப்புங்கள்",
  "ஓட", "உடைய", "customer", "oda", "udaya", "sollunga", "kaattunga", "anuppunga",
]);

export interface BotCustomerCandidate { id: number; name: string; englishName?: string | null; mobile?: string | null }

/** Rank customers whose name appears in the admin's message (text/voice
 *  transcript, Tamil or English). Exact full-name match wins; otherwise
 *  token overlap after removing query stopwords. Returns best-first. */
export function matchCustomersByName<T extends BotCustomerCandidate>(customers: T[], text: string): T[] {
  const query = normName(text);
  if (!query) return [];
  // A 10-digit mobile in the message identifies the customer directly.
  const mobileInText = String(text).replace(/\D/g, "").match(/[6-9]\d{9}/)?.[0];
  const queryTokens = query.split(" ").filter((t) => t.length >= 2 && !QUERY_STOPWORDS.has(t));
  const scored: { c: T; score: number }[] = [];
  for (const c of customers) {
    let score = 0;
    if (mobileInText && String(c.mobile ?? "").replace(/\D/g, "").slice(-10) === mobileInText) score = 1000;
    for (const variant of [c.englishName, c.name]) {
      const name = normName(variant ?? "");
      if (!name) continue;
      if (query.includes(name)) score = Math.max(score, 500 + name.length);
      const nameTokens = name.split(" ").filter((t) => t.length >= 2);
      if (!nameTokens.length || !queryTokens.length) continue;
      const hit = nameTokens.filter((t) => queryTokens.includes(t)).length;
      if (hit === nameTokens.length) score = Math.max(score, 300 + hit * 10);
      else if (hit >= 2) score = Math.max(score, 100 + hit * 10);
      else if (hit === 1 && nameTokens.length === 1) score = Math.max(score, 200);
      else if (hit === 1 && queryTokens.length === 1) score = Math.max(score, 50);
    }
    if (score > 0) scored.push({ c, score });
  }
  return scored.sort((a, b) => b.score - a.score).map((s) => s.c);
}

export function botAdminHelpText(shopName: string, lang: BotLang): string {
  return lang === "ta"
    ? `*${shopName}* (Admin)\nCustomer peru solli kelunga (voice note-ம் அனுப்பலாம்):\n• "GM Round Road balance evlo?"\n• "GM Round Road details"\n• "GM Round Road nethu enna vaanginaanga?"\nBalance, recent bills, collections ellaam varum.`
    : `*${shopName}* (Admin)\nAsk with the customer name (voice note also works):\n• "GM Round Road balance?"\n• "GM Round Road details"\n• "What did GM Round Road buy yesterday?"\nYou will get balance, recent bills and collections.`;
}
