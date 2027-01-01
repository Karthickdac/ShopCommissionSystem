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

export function parseBotDate(text: string, now = new Date()): string | null {
  const s = text.toLowerCase();
  const today = istToday(now);
  if (/(நேற்று|நேத்து|yesterday|nethu|netru)/.test(s)) return shiftDate(today, -1);
  if (/(இன்று|இன்னைக்கு|today|inniku|inraiku)/.test(s)) return today;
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

  if (/(pay|payment link|upi|கட்டண|பணம் கட்ட|pay pann|selutha)/.test(s) && !/(balance|நிலுவை|bakki)/.test(s))
    return { intent: "pay", lang, date, billNo };
  if (billNo || /(bill pdf|bill anup|பில் அனுப்ப|பில் pdf|invoice)/.test(s))
    return { intent: "bill", lang, date, billNo };
  if (/(வாங்கின|வாங்கிய|purchase|bought|items|porul|பொருள்|enna vangin|list)/.test(s))
    return { intent: "purchases", lang, date, billNo };
  if (/(நிலுவை|பாக்கி|balance|outstanding|bakki|evlo|எவ்வளவு|due|kadam|கடன்)/.test(s))
    return { intent: "balance", lang, date, billNo };
  if (/(hi|hello|வணக்கம்|help|menu|vanakkam)/.test(s))
    return { intent: "help", lang, date, billNo };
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
