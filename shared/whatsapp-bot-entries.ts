// Admin WhatsApp ENTRY parsing (pure, tested): collection / sale /
// purchase-voucher entries dictated by voice note or typed, Tamil /
// Tanglish / English, local spoken forms. Nothing here saves — the
// server resolves names, replies a summary and only writes after the
// admin confirms ("yes / சரி / ok"), so a misheard voice note can
// never silently post money.
import { parseBotDate, type BotLang } from "./whatsapp-bot";

export type BotEntryKind = "collection" | "sale" | "voucher";
export interface BotEntryItem { segment: string; quantity: number; price: number; boxCount?: number; kgPerBox?: number }
export interface BotEntry {
  kind: BotEntryKind;
  lang: BotLang;
  date: string; // yyyy-mm-dd IST
  amount?: number; // collection
  paymentType?: string; // cash | upi | bank | cheque | card
  items: BotEntryItem[]; // sale / voucher lines (product matched server-side per segment)
  raw: string;
}

const hasTamil = (s: string) => /[\u0B80-\u0BFF]/.test(s);
const istToday = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);

// Spoken Tamil/Tanglish amounts: ஐந்தாயிரம், anjaayiram, rendu latcham,
// muppadhaayiram, aayirathu ainnooru... Voice STT writes these as words.
const NUM_WORDS: Record<string, number> = {
  "ஒன்று": 1, "ஒண்ணு": 1, "ஒரு": 1, "இரண்டு": 2, "ரெண்டு": 2, "மூன்று": 3, "மூணு": 3,
  "நான்கு": 4, "நாலு": 4, "ஐந்து": 5, "அஞ்சு": 5, "ஆறு": 6, "ஏழு": 7, "எட்டு": 8,
  "ஒன்பது": 9, "பத்து": 10, "பதினைந்து": 15, "இருபது": 20, "இருபத்தைந்து": 25,
  "முப்பது": 30, "நாற்பது": 40, "ஐம்பது": 50, "அறுபது": 60, "எழுபது": 70,
  "எண்பது": 80, "தொண்ணூறு": 90, "நூறு": 100, "இருநூறு": 200, "முந்நூறு": 300,
  "நானூறு": 400, "ஐநூறு": 500, "அறுநூறு": 600, "எழுநூறு": 700, "எண்ணூறு": 800,
  "தொள்ளாயிரம்": 900, "ஆயிரம்": 1000, "ஆயிரத்து": 1000, "லட்சம்": 100000, "லட்சத்து": 100000,
  onnu: 1, rendu: 2, moonu: 3, naalu: 4, anju: 5, aaru: 6, ezhu: 7, ettu: 8,
  ombodhu: 9, pathu: 10, iruvadhu: 20, muppadhu: 30, naapadhu: 40, aimbadhu: 50,
  arubadhu: 60, ezhubadhu: 70, enbadhu: 80, thonnooru: 90, nooru: 100,
  irunooru: 200, munnooru: 300, naanooru: 400, ainooru: 500, arunooru: 600,
  ezhunooru: 700, ennooru: 800, aayiram: 1000, latcham: 100000, laksham: 100000,
};
// Compound single tokens STT produces: ஐந்தாயிரம், பத்தாயிரம், anjaayiram...
const COMPOUND: [RegExp, number][] = [
  [/^(ஐந்தாயிரம்|அஞ்சாயிரம்|anjaayiram|ainthaayiram)$/, 5000],
  [/^(பத்தாயிரம்|pathaayiram)$/, 10000],
  [/^(இருபதாயிரம்|irubadhaayiram)$/, 20000],
  [/^(முப்பதாயிரம்|muppadhaayiram)$/, 30000],
  [/^(நாற்பதாயிரம்|naapadhaayiram)$/, 40000],
  [/^(ஐம்பதாயிரம்|aimbadhaayiram)$/, 50000],
  [/^(ரெண்டாயிரம்|இரண்டாயிரம்|rendaayiram)$/, 2000],
  [/^(மூவாயிரம்|moovaayiram)$/, 3000],
  [/^(நாலாயிரம்|naalaayiram)$/, 4000],
  [/^(ஆறாயிரம்|aaraayiram)$/, 6000],
  [/^(ஏழாயிரம்|ezhaayiram)$/, 7000],
  [/^(எட்டாயிரம்|ettaayiram)$/, 8000],
  [/^(ஒன்பதாயிரம்|ombadhaayiram)$/, 9000],
];

/** All money/quantity numbers in the text, in order, with word amounts
 *  resolved and dates/mobiles/bill numbers excluded. "5k" = 5000,
 *  "1.5 latcham" = 150000, "5000/-" = 5000. */
export function extractNumbers(raw: string): number[] {
  let s = ` ${String(raw ?? "").toLowerCase()} `;
  s = s.replace(/\b[6-9]\d{9}\b/g, " ") // mobile
       .replace(/bill-\d+|bill\s+0\d+/gi, " ")
       // Dates with slashes / full d-m-y only: a bare "2.25" is a
       // quantity and "30-40" is a Prawn grade, never a date.
       .replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, " ")
       .replace(/\b\d{1,2}[-.]\d{1,2}[-.]\d{2,4}\b/g, " ")
       .replace(/\b20\d{2}[-/.]\d{1,2}[-/.]\d{1,2}\b/g, " ");
  s = s.replace(/(\d+(?:\.\d+)?)\s*(latcham|laksham|லட்சம்)/g,
      (_m, n) => String(parseFloat(n) * 100000))
    .replace(/(\d+(?:\.\d+)?)\s*(aayiram|ஆயிரம்)/g,
      (_m, n) => String(parseFloat(n) * 1000));
  const out: number[] = [];
  const tokens = s.split(/[\s,;]+/).filter(Boolean);
  let pending: number | null = null; // small word awaiting multiplier
  const flush = () => { if (pending != null) { out.push(pending); pending = null; } };
  for (const tokRaw of tokens) {
    const tok = tokRaw.replace(/^[₹rs.]+|[₹/-]+$/gi, "");
    const compound = COMPOUND.find(([re]) => re.test(tok));
    if (compound) { flush(); out.push(compound[1]); continue; }
    const numMatch = tok.match(/^(\d+(?:\.\d+)?)(k|லட்சம்|latcham|lakhs?)?$/);
    if (numMatch) {
      flush();
      let v = parseFloat(numMatch[1]);
      if (numMatch[2] === "k") v *= 1000;
      else if (numMatch[2]) v *= 100000;
      out.push(v);
      continue;
    }
    const word = NUM_WORDS[tok];
    if (word != null) {
      if (word >= 1000) { // multiplier: "anju aayiram", "rendu latcham"
        pending = (pending ?? 1) * word; // keep open: "aayirathu ainnooru"
      } else if (word >= 100 && pending != null && pending < 10) {
        pending = pending * word; // "anju nooru" = 500
      } else if (pending != null && pending >= 100 && word < pending) {
        pending += word; // "aayirathu ainnooru" = 1000 + 500
      } else { flush(); pending = word; }
      continue;
    }
    flush();
  }
  flush();
  return out.filter((n) => Number.isFinite(n) && n > 0);
}

export function parsePaymentType(raw: string): string {
  const s = String(raw ?? "").toLowerCase();
  if (/(upi|gpay|g-pay|phonepe|paytm|க்யூஆர்|ஜிபே|யுபிஐ)/.test(s)) return "upi";
  if (/(cheque|check|செக்|காசோலை)/.test(s)) return "cheque";
  if (/(bank|transfer|neft|imps|வங்கி|டிரான்ஸ்ஃபர்)/.test(s)) return "bank";
  if (/(card|கார்டு)/.test(s)) return "card";
  return "cash";
}

/** Confirm / cancel replies to a pending entry summary. */
export function parseConfirmReply(raw: string): "confirm" | "cancel" | null {
  const s = String(raw ?? "").trim().toLowerCase().replace(/[.!]+$/, "");
  if (/^(yes|y|ok|okay|confirm|confirmed|save|seri|sari|aama|aamam|podunga|podu|entry podu|சரி|ஆமா|ஆமாம்|ஓகே|போடுங்க|போடு|சேவ்|உறுதி|1)$/.test(s)
    || /^(சரி|seri|sari|ok|yes)[\s,]+(போடுங்க|podunga|save|confirm)/.test(s)) return "confirm";
  if (/^(no|n|cancel|vendaam|vendam|illa|illai|stop|வேண்டாம்|இல்ல|இல்லை|நிறுத்து|ரத்து|2)$/.test(s)) return "cancel";
  return null;
}

const COLLECTION_VERBS = /(வசூல்|கலெக்ஷன்|collection|vasool|vasul|கொடுத்தார்|கொடுத்தாங்க|கொடுத்துட்டார்|குடுத்தார்|குடுத்தாங்க|கட்டினார்|கட்டினாங்க|கட்டிட்டார்|செலுத்தினார்|பணம் வந்தது|பணம் வந்துச்சு|காசு வந்தது|received|paid me|gave me|koduthaar|koduthaanga|kuduthaar|kuduthaanga|kattinaar|kattinaanga|panam vandhadhu|panam vandhuchu|amount vandhadhu)/;
const SALE_VERBS = /(விற்பனை|sale entry|sales entry|sale podu|bill podu|பில் போடு|பில் போடுங்க|வித்தேன்|விற்றேன்|வித்தாச்சு|கொடுத்தேன்|குடுத்தேன்|அனுப்பினேன்|vitten|vittaachu|koduthen|kuduthen|sale|விற்பனை பதிவு)/;
const VOUCHER_VERBS = /(வவுச்சர்|voucher|purchase voucher|purchase entry|கொள்முதல்|வாங்கினேன்|வாங்கியாச்சு|வாங்கிட்டேன்|vaanginen|vaangiyaachu|vaangitten|purchase)/;

/** Item lines: split on commas / "and" / மற்றும் / அப்புறம், each segment
 *  carries qty + rate ("25 kg @ 200", "200 rate 25 kilo", "6 box 25 kg
 *  280 rate" -> 150 kg @ 280). Product name stays in the segment for
 *  server-side matching. */
export function parseEntryItems(raw: string): BotEntryItem[] {
  const segments = String(raw ?? "")
    .split(/[,;\n]+|\s+(?:and|மற்றும்|அப்புறம்|appuram|plus)\s+/i)
    .map((x) => x.trim()).filter(Boolean);
  const items: BotEntryItem[] = [];
  for (const segment of segments) {
    const s = segment.toLowerCase();
    const box = s.match(/(\d+(?:\.\d+)?)\s*(?:box|பாக்ஸ்|பெட்டி)\s*(?:x|×)?\s*(\d+(?:\.\d+)?)\s*(?:kg|kilo|கிலோ)/);
    const nums = extractNumbers(segment);
    if (box) {
      const boxCount = parseFloat(box[1]), kgPerBox = parseFloat(box[2]);
      const rest = nums.filter((n) => n !== boxCount && n !== kgPerBox);
      const price = rest.length ? Math.max(...rest) : 0;
      if (price > 0) items.push({ segment, quantity: boxCount * kgPerBox, price, boxCount, kgPerBox });
      continue;
    }
    const hasQtyUnit = /(kg|kilo|கிலோ|கேஜி|piece|pcs|பீஸ்)/.test(s);
    const hasRate = /(rate|@|ரேட்|விலை|ரூபாய்|rupees|rs)/.test(s);
    if (nums.length >= 2 && (hasQtyUnit || hasRate)) {
      // Qty is the number tied to the unit when present; else smaller
      // number is qty, larger is rate (fish: kg < rate almost always).
      const qtyMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:kg|kilo|கிலோ|கேஜி|piece|pcs|பீஸ்)/);
      const rateMatch = s.match(/(?:@|rate|ரேட்)\s*(\d+(?:\.\d+)?)/) || s.match(/(\d+(?:\.\d+)?)\s*(?:rate|ரேட்|rupees|ரூபாய்)/);
      let quantity = qtyMatch ? parseFloat(qtyMatch[1]) : Math.min(...nums);
      let price = rateMatch ? parseFloat(rateMatch[1]) : Math.max(...nums);
      if (quantity === price && nums.length >= 2) { quantity = nums[0]; price = nums[1]; }
      if (quantity > 0 && price > 0) items.push({ segment, quantity, price });
    }
  }
  return items;
}

/** Detect an admin ENTRY dictation. Returns null for normal questions
 *  (balance/purchases/bill/pay) so existing flows are untouched. A
 *  question form ("evlo kodukkanum?") is never an entry. */
export function parseBotEntry(raw: string, now = new Date()): BotEntry | null {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  const s = text.toLowerCase();
  const lang: BotLang = hasTamil(text) ? "ta" : "en";
  const date = parseBotDate(text, now) ?? istToday(now);
  const isQuestion = /(\?|evlo|evlavo|embuttu|எவ்வளவு|எவ்ளோ|எம்புட்டு|how much|enna|என்ன)/.test(s)
    && !/(entry|பதிவு|podu|போடு)/.test(s);
  if (isQuestion) return null;

  const explicitEntry = /(entry|பதிவு|podu|போடு|போடுங்க|add pannu|சேர்)/.test(s);
  const items = parseEntryItems(text);

  // Purchase voucher first: "RVA kitta vaanginen ... voucher" — a
  // supplier-side entry even though it contains item lines.
  if (VOUCHER_VERBS.test(s) && items.length && !SALE_VERBS.test(s.replace(/purchase/g, "")))
    return { kind: "voucher", lang, date, items, raw: text };
  if (/(voucher|வவுச்சர்)/.test(s) && items.length)
    return { kind: "voucher", lang, date, items, raw: text };

  // Sale: item lines + sale wording, or explicit "sale/bill entry".
  if (items.length && (SALE_VERBS.test(s) || explicitEntry))
    return { kind: "sale", lang, date, items, raw: text };

  // Collection: received-money verb / explicit collection + an amount.
  if (COLLECTION_VERBS.test(s) || (explicitEntry && /(collection|வசூல்)/.test(s))) {
    const nums = extractNumbers(text);
    if (nums.length) {
      // Amount = largest number (date/mobile already excluded).
      return {
        kind: "collection", lang, date, items: [],
        amount: Math.max(...nums), paymentType: parsePaymentType(text), raw: text,
      };
    }
  }
  // Item lines with no verb at all ("GM Kanni Ayilai 25 kg 200 rate")
  // read as a sale dictation only when a rate is explicit.
  if (items.length && /(rate|ரேட்|@)/.test(s))
    return { kind: "sale", lang, date, items, raw: text };
  return null;
}

export const ENTRY_EXAMPLES = [
  `"GM Round Road 5000 cash kuduthaanga" (வசூல் / collection)`,
  `"GM Round Road ku Kanni Ayilai 25 kg 200 rate, Maththi 10 kg 250 rate sale podu" (விற்பனை / sale)`,
  `"RVA kitta Kanni Ayilai 100 kg 170 rate voucher podu" (purchase voucher)`,
];
