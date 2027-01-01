import { brandMarkInline } from "./brand-mark";
import { cleanINR, cleanQty } from "./number-format";
// Shared print/PDF document engine for bills, receipts and reports.
//
// One HTML builder is used by every output path so formatting and Tamil
// rendering are identical everywhere:
//   * browser print windows (client/src/utils/document-print.ts)
//   * server PDF via Chromium (server/pdf-generator.ts) — Chromium's text
//     stack shapes Tamil correctly (vowel-sign reordering, pulli, conjuncts)
//     and subsets/embeds the bundled Noto fonts into the PDF.
//   * WhatsApp bill image via Chromium screenshot / sharp fallback
//     (server/bill-image-service.ts)
//
// jsPDF/pdfmake were removed from these paths: neither shapes Tamil, so
// embedded-font text came out with broken conjuncts/reordering, and the old
// code "fixed" that by transliterating Tamil names to Roman. Never
// transliterate here — print the name as stored.
//
// All interpolated values are HTML-escaped. Shop header/footer text from
// settings is treated as plain text (line breaks preserved), never raw HTML.

export interface PrintShop {
  name?: string | null;
  tamilName?: string | null;
  proprietorName?: string | null;
  address?: string | null;
  phone?: string | string[] | null;
  email?: string | null;
  gstNumber?: string | null;
  /** Plain-text print header from shop print-header settings. */
  headerText?: string | null;
  /** Plain-text print footer from shop print-header settings. */
  footerText?: string | null;
  /** Shop logo: data:image/... URL (uploaded, stored in DB) or https URL. */
  logoUrl?: string | null;
  /** Trade label shown on the A4 letterhead, e.g. "Fish Market". */
  tradeLabel?: string | null;
  tradeLabelTa?: string | null;
  /** Branch name when it differs from the business name. */
  branchName?: string | null;
  businessName?: string | null;
  /** Letterhead rule colour (#rrggbb); defaults to SandhaiBook teal. */
  brandColor?: string | null;
}

/** Only safe logo sources render: uploaded data URLs or https. */
export function safeLogoSrc(logoUrl?: string | null): string | null {
  if (!logoUrl) return null;
  const v = String(logoUrl).trim();
  if (/^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=\s]+$/.test(v)) return v;
  if (/^https:\/\/[^\s"'<>]+$/.test(v)) return v;
  return null;
}

export type PaperSize = "A4" | "A4-landscape" | "thermal80" | "thermal58";
/** Document language. "both" = bilingual labels (WhatsApp default). */
export type PrintLang = "en" | "ta" | "both";

export interface BillItemLine {
  name: string;
  /** Secondary line under the name (e.g. English name under Tamil). */
  nameSub?: string;
  qty?: number | string | null;
  unit?: string;
  rate?: number | string | null;
  amount: number | string;
}

export interface BillSummaryLine {
  labelEn: string;
  labelTa?: string;
  /** e.g. "10%" for commission, or a date/method note. */
  detail?: string;
  amount: number | string;
  bold?: boolean;
  /** Render as a deduction (minus sign, muted red on screen/print). */
  deduction?: boolean;
}

export interface BillDocument {
  shop: PrintShop;
  titleEn: string;
  titleTa?: string;
  billNo?: string;
  /** Pre-formatted date/time string. */
  dateTime: string;
  partyLabelEn?: string;
  partyLabelTa?: string;
  partyName?: string;
  partySub?: string;
  items?: BillItemLine[];
  /** Unsold stock lines: shown for information, payment not due now. */
  stockItems?: BillItemLine[];
  /** Charges breakup (commission %, market fee, transport, ice, box, …). */
  charges?: BillSummaryLine[];
  summary: BillSummaryLine[];
  /** Amount for the amount-in-words line; omit to hide it. */
  amountInWordsFor?: number;
  footerNote?: string;
  footerNoteTa?: string;
  signatureLabelEn?: string;
  signatureLabelTa?: string;
  /** Payment QR at the bottom of the bill (shop UPI / pay link + amount). */
  paymentQr?: {
    qrDataUrl: string;
    /** Amount encoded in the QR (customer balance due). */
    amount: number;
    upiId?: string | null;
    payUrl?: string | null;
  } | null;
  paper?: PaperSize;
  lang?: PrintLang;
}

export interface ReportDocument {
  shop: PrintShop;
  titleEn: string;
  titleTa?: string;
  subtitle?: string;
  period?: string;
  headers: string[];
  rows: Array<Array<string | number | null | undefined>>;
  /** Optional totals row rendered in <tfoot> (repeats if it fits, else last page). */
  totalsRow?: Array<string | number | null | undefined>;
  summaryLines?: string[];
  summaryLinesTa?: string[];
  subtitleTa?: string;
  footerNote?: string;
  footerNoteTa?: string;
  paper?: PaperSize;
  lang?: PrintLang;
  /** Column width % hints, same length as headers. */
  columnWidths?: number[];
}

export const escapeHtml = (value: unknown): string =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const num = (value: number | string | null | undefined): number => {
  const n = typeof value === "number" ? value : parseFloat(String(value ?? ""));
  return Number.isFinite(n) ? n : 0;
};

/** ₹ clean: ₹1,23,456.78, ₹220 (no .00), -₹1,000. */
export function formatINR(value: number | string | null | undefined): string {
  return cleanINR(value);
}

/** Qty clean: 1.5, 2.25, 10 — never 1.500 / 10.000. */
export function formatQty(value: number | string | null | undefined): string {
  return cleanQty(value);
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
  "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen",
  "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`;
}

/** Amount in words, Indian system (lakh/crore), paise included. */
export function amountInWords(value: number, lang: PrintLang = "en"): string {
  if (lang === "ta") return amountInWordsTamil(value);
  const rupees = Math.floor(Math.abs(value));
  const paise = Math.round((Math.abs(value) - rupees) * 100);
  const words = (n: number): string => {
    if (n === 0) return "Zero";
    const parts: string[] = [];
    const crore = Math.floor(n / 10_000_000);
    const lakh = Math.floor((n % 10_000_000) / 100_000);
    const thousand = Math.floor((n % 100_000) / 1_000);
    const hundred = Math.floor((n % 1_000) / 100);
    const rest = n % 100;
    if (crore) parts.push(`${twoDigits(crore)} Crore`);
    if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
    if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
    if (hundred) parts.push(`${ONES[hundred]} Hundred`);
    if (rest) parts.push(twoDigits(rest));
    return parts.join(" ");
  };
  return paise
    ? `Rupees ${words(rupees)} and Paise ${words(paise)} Only`
    : `Rupees ${words(rupees)} Only`;
}

const TA_ONES = ["", "ஒன்று", "இரண்டு", "மூன்று", "நான்கு", "ஐந்து", "ஆறு", "ஏழு", "எட்டு", "ஒன்பது",
  "பத்து", "பதினொன்று", "பன்னிரண்டு", "பதிமூன்று", "பதினான்கு", "பதினைந்து", "பதினாறு", "பதினேழு", "பதினெட்டு", "பத்தொன்பது"];
const TA_TENS = ["", "", "இருபது", "முப்பது", "நாற்பது", "ஐம்பது", "அறுபது", "எழுபது", "எண்பது", "தொண்ணூறு"];
const TA_TENS_PREFIX = ["", "", "இருபத்தி", "முப்பத்தி", "நாற்பத்தி", "ஐம்பத்தி", "அறுபத்தி", "எழுபத்தி", "எண்பத்தி", "தொண்ணூற்றி"];
function taTwoDigits(n: number): string {
  if (n < 20) return TA_ONES[n];
  const t = Math.floor(n / 10), r = n % 10;
  return r ? `${TA_TENS_PREFIX[t]} ${TA_ONES[r]}` : TA_TENS[t];
}
function taWords(n: number): string {
  if (n === 0) return "பூஜ்ஜியம்";
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1_000);
  const hundred = Math.floor((n % 1_000) / 100);
  const rest = n % 100;
  if (crore) parts.push(`${taTwoDigits(crore)} கோடி`);
  if (lakh) parts.push(`${taTwoDigits(lakh)} லட்சம்`);
  if (thousand) parts.push(thousand === 1 ? "ஆயிரம்" : `${taTwoDigits(thousand)} ஆயிரம்`);
  if (hundred) parts.push(hundred === 1 ? "நூறு" : `${TA_ONES[hundred]} நூறு`);
  if (rest) parts.push(taTwoDigits(rest));
  return parts.join(" ");
}
/** Amount in words in Tamil, paise included. */
export function amountInWordsTamil(value: number): string {
  const rupees = Math.floor(Math.abs(value));
  const paise = Math.round((Math.abs(value) - rupees) * 100);
  return paise
    ? `ரூபாய் ${taWords(rupees)} மற்றும் ${taWords(paise)} பைசா மட்டும்`
    : `ரூபாய் ${taWords(rupees)} மட்டும்`;
}

const TAMIL_SCRIPT = /[\u0B80-\u0BFF]/;
/** Pick one side of a bilingual "English / தமிழ்" (or reversed) label. */
export function localizeLabel(text: string, lang: PrintLang): string {
  if (lang === "both" || !text) return text;
  const parts = text.split(" / ");
  if (parts.length !== 2) return translateLabel(text, lang);
  const [a, b] = parts.map((x) => x.trim());
  const aTa = TAMIL_SCRIPT.test(a), bTa = TAMIL_SCRIPT.test(b);
  if (aTa === bTa) return text;
  return lang === "ta" ? (aTa ? a : b) : (aTa ? b : a);
}
/** Localize a label-ish line; bilingual segments after ":" are handled. */
export function localizeText(text: string, lang: PrintLang): string {
  if (lang === "both" || !text) return text;
  const dict = translateLabel(text.trim(), lang);
  if (dict !== text.trim()) return dict;
  if (text.includes(" / ") && text.length <= 120) {
    const prefixed = text.match(/^([A-Za-z ]+): (.+) \/ (.+)$/);
    if (prefixed && TAMIL_SCRIPT.test(prefixed[2]) !== TAMIL_SCRIPT.test(prefixed[3])) {
      const taPart = TAMIL_SCRIPT.test(prefixed[2]) ? prefixed[2] : prefixed[3];
      const enPart = TAMIL_SCRIPT.test(prefixed[2]) ? prefixed[3] : prefixed[2];
      return lang === "ta"
        ? `${translateLabel(prefixed[1].trim(), lang)}: ${taPart}`
        : `${prefixed[1].trim()}: ${enPart}`;
    }
    // "Label / லேபிள்: value" or plain bilingual label
    const m = text.match(/^([^:]{1,60} \/ [^:]{1,60})(:[\s\S]*)?$/);
    if (m) return localizeLabel(m[1], lang) + (m[2] ?? "");
    return localizeLabel(text, lang);
  }
  return text;
}
const LABEL_TA: Record<string, string> = {
  "Date": "தேதி", "Bill No": "பில் எண்", "Customer": "வாடிக்கையாளர்", "Customer Name": "வாடிக்கையாளர் பெயர்",
  "Place": "இடம்", "Amount": "தொகை", "Payment Mode": "பணம் செலுத்தும் முறை", "Mode": "முறை", "Notes": "குறிப்புகள்",
  "Type": "வகை", "Description": "விவரம்", "Balance": "இருப்பு", "Mobile": "கைபேசி", "Sales Value": "விற்பனை மதிப்பு",
  "Collections": "வசூல்", "Current Balance": "தற்போதைய இருப்பு", "Outstanding": "நிலுவை", "Sales Count": "விற்பனை எண்ணிக்கை",
  "Last Sale": "கடைசி விற்பனை", "Product": "பொருள்", "Product Tamil": "பொருள் (தமிழ்)", "Product English": "பொருள் (ஆங்கிலம்)",
  "Party": "கட்சி", "Party Name": "கட்சி பெயர்", "Quantity": "அளவு", "Quantity (kg)": "அளவு (கிலோ)", "Price": "விலை",
  "Rate": "விலை", "Total": "மொத்தம்", "Sales Qty": "விற்பனை அளவு", "Purchase Qty": "கொள்முதல் அளவு",
  "Purchase Value": "கொள்முதல் மதிப்பு", "Profit/Loss": "இலாபம்/நட்டம்", "Avg Sale Price": "சராசரி விற்பனை விலை",
  "Avg Purchase Price": "சராசரி கொள்முதல் விலை", "Total Quantity": "மொத்த அளவு", "Total Value": "மொத்த மதிப்பு",
  "Transactions": "பரிவர்த்தனைகள்", "Total Purchases": "மொத்த கொள்முதல்", "Total Sales": "மொத்த விற்பனை",
  "Total Collections": "மொத்த வசூல்", "Purchase Transactions": "கொள்முதல் பரிவர்த்தனைகள்",
  "Sales Transactions": "விற்பனை பரிவர்த்தனைகள்", "Collections Count": "வசூல் எண்ணிக்கை",
  "Avg Transaction": "சராசரி பரிவர்த்தனை", "Last Transaction": "கடைசி பரிவர்த்தனை",
  "Status": "நிலை", "Branch": "கிளை", "Name": "பெயர்", "Role": "பணி", "Work": "வேலை", "Wage": "கூலி",
  "Signature": "கையொப்பம்", "Staff": "பணியாளர்", "Labourer": "தொழிலாளர்", "Payable Days": "சம்பள நாட்கள்",
  "Gross": "மொத்த சம்பளம்", "Advance": "முன்பணம்", "Net": "நிகரம்", "Vehicle": "வாகனம்", "Driver": "ஓட்டுநர்",
  "From → To": "இருந்து → வரை", "Total Cost": "மொத்த செலவு", "Trips": "பயணங்கள்", "Trip Cost": "பயண செலவு",
  "Fuel": "எரிபொருள்", "Maintenance": "பராமரிப்பு", "Mileage km/L": "மைலேஜ் கி.மீ/லி", "Mileage": "மைலேஜ்",
  "Present": "வருகை", "Half": "அரை நாள்", "Absent": "வராதது", "OT hrs": "கூடுதல் மணி", "Earned": "சம்பாதித்தது",
  "Pending": "நிலுவை", "Expense": "செலவு", "Less": "கழித்தல்", "Add": "சேர்", "Category": "வகை", "Paid to": "பெற்றவர்", "Particulars": "விவரம்",
  "Debit Balance": "பற்று இருப்பு", "Credit Balance": "வரவு இருப்பு", "S.No": "வ.எண்", "SNo": "வ.எண்",
  "Count": "எண்ணிக்கை", "Supplier": "சப்ளையர்", "Item": "பொருள்", "Qty": "அளவு",
  "Active": "செயலில்", "Inactive": "முடக்கம்", "present": "வருகை", "half_day": "அரை நாள்",
  "absent": "வராதது", "leave": "விடுப்பு", "Unit": "அலகு", "Opening": "தொடக்க இருப்பு", "Stock In": "இருப்பு வரவு", "Stock Out": "இருப்பு செலவு", "Wastage": "வீணானது", "Closing": "முடிவு இருப்பு", "Own Stock": "சொந்த இருப்பு", "Supplier Lot": "சப்ளையர் இருப்பு", "Value": "மதிப்பு",
};
const LABEL_EN: Record<string, string> = Object.fromEntries(
  Object.entries(LABEL_TA).map(([en, ta]) => [ta, en]));
export function translateLabel(text: string, lang: PrintLang): string {
  if (lang === "ta") return LABEL_TA[text] ?? text;
  if (lang === "en") return LABEL_EN[text] ?? text;
  return text;
}
/** Localized fixed UI string for document chrome. */
export function docText(lang: PrintLang, en: string, ta: string): string {
  return lang === "ta" ? ta : lang === "en" ? en : `${en} / ${ta}`;
}

export const FONT_FAMILY = `'Noto Sans', 'Noto Sans Tamil', 'Noto Sans Tamil UI', sans-serif`;

/**
 * @font-face rules for the bundled fonts. `base` is where the font files
 * live for the caller: "/fonts" in the browser, a data: URI map on the
 * server (see server/print-fonts.ts).
 */
export function fontFaceCss(resolve: (file: string) => string): string {
  const face = (family: string, file: string, weight: number) =>
    `@font-face{font-family:'${family}';src:url('${resolve(file)}') format('truetype');font-weight:${weight};font-style:normal;font-display:swap;}`;
  return [
    face("Noto Sans", "NotoSans-Regular.ttf", 400),
    face("Noto Sans", "NotoSans-Bold.ttf", 700),
    face("Noto Sans Tamil", "NotoSansTamil-Regular.ttf", 400),
    face("Noto Sans Tamil", "NotoSansTamil-Bold.ttf", 700),
  ].join("\n");
}

const NAVY = "#0b1f3a";
const TEAL = "#0d9488";

function documentCss(paper: PaperSize, fontCss: string, lang: PrintLang = "both"): string {
  const thermal = paper === "thermal80" || paper === "thermal58";
  const page = thermal
    ? `@page{size:${paper === "thermal80" ? "80mm" : "58mm"} auto;margin:3mm;}`
    : `@page{size:A4 ${paper === "A4-landscape" ? "landscape" : "portrait"};margin:10mm 10mm 12mm;
        @bottom-center{content:"${lang === "ta" ? "பக்கம் " : "Page "} " counter(page) " ${lang === "ta" ? "/ " : "of "} " counter(pages);font-family:${FONT_FAMILY};font-size:8pt;color:#64748b;}
        @bottom-right{content:"${""}";}}`;
  return `
${fontCss}
*{margin:0;padding:0;box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
body{font-family:${FONT_FAMILY};color:#0f172a;background:#fff;line-height:1.4;
  font-size:${thermal ? "10pt" : "10pt"};${thermal ? `width:100%;` : ""}}
${page}
.doc{${thermal ? "" : "max-width:100%;"}}
.shop-head{text-align:center;border-bottom:2.5px solid ${NAVY};padding-bottom:${thermal ? "6px" : "8px"};margin-bottom:${thermal ? "8px" : "9px"};}
.shop-head .shop-logo{display:block;margin:0 auto 4px;max-height:${thermal ? "14mm" : "20mm"};max-width:${thermal ? "34mm" : "52mm"};width:auto;height:auto;object-fit:contain;filter:grayscale(0);}
.shop-head .proprietor{font-size:${thermal ? "8.5pt" : "9pt"};color:#475569;}
.shop-head .shop-ta{font-size:${thermal ? "14pt" : "15.5pt"};font-weight:700;color:${NAVY};line-height:1.3;}
.shop-head .shop-branch{font-size:10pt;font-weight:600;color:#475569;line-height:1.3;}
.shop-head .shop-en{font-size:${thermal ? "15pt" : "16pt"};font-weight:700;color:${NAVY};letter-spacing:.02em;line-height:1.3;}
.shop-head .shop-meta{font-size:${thermal ? "8.5pt" : "9pt"};color:#334155;margin-top:2px;overflow-wrap:break-word;}
.shop-head .print-header{font-size:${thermal ? "8.5pt" : "9pt"};color:#334155;white-space:pre-line;margin-top:2px;}
/* A4 letterhead: logo left, shop details, document title/meta right. */
.letterhead{display:flex;justify-content:space-between;align-items:flex-start;gap:18px;
  border-bottom:3px solid var(--brand,${TEAL});padding-bottom:9px;margin-bottom:12px;position:relative;text-align:left;}
.letterhead:after{content:"";position:absolute;left:0;right:0;bottom:-6px;border-bottom:1px solid ${NAVY};}
.lh-main{display:flex;gap:14px;align-items:center;min-width:0;flex:1;}
.lh-logo{max-height:24mm;max-width:34mm;width:auto;height:auto;object-fit:contain;flex-shrink:0;}
.lh-monogram{width:18mm;height:18mm;border-radius:4mm;background:${NAVY};color:#fff;flex-shrink:0;
  display:flex;align-items:center;justify-content:center;font-size:17pt;font-weight:800;letter-spacing:.02em;}
.lh-name{font-size:22pt;font-weight:800;color:${NAVY};line-height:1.18;letter-spacing:.01em;overflow-wrap:break-word;}
.lh-branch{font-size:11pt;font-weight:600;color:#475569;line-height:1.3;overflow-wrap:break-word;}
.lh-name-sub{font-size:12.5pt;font-weight:700;color:#334155;line-height:1.25;overflow-wrap:break-word;}
.lh-trade{font-size:9pt;font-weight:700;color:var(--brand,${TEAL});text-transform:uppercase;letter-spacing:.09em;margin-top:2px;}
.lh-meta{font-size:9pt;color:#334155;margin-top:3px;line-height:1.45;overflow-wrap:break-word;}
.lh-meta .sep{color:#94a3b8;padding:0 4px;}
.lh-proprietor{font-size:9pt;color:#475569;}
.lh-doc{text-align:right;flex-shrink:0;max-width:42%;}
.lh-doc .lh-title{font-size:15pt;font-weight:800;color:${NAVY};text-transform:uppercase;letter-spacing:.03em;line-height:1.2;}
.lh-doc .lh-title-ta{font-size:12pt;font-weight:700;color:var(--brand,${TEAL});line-height:1.3;}
.lh-doc .lh-row{font-size:9.5pt;color:#334155;margin-top:3px;white-space:nowrap;}
.lh-doc .lh-row b{color:${NAVY};}
.doc-title{text-align:center;margin:${thermal ? "4px 0 8px" : "2px 0 10px"};}
.doc-title .en{font-size:${thermal ? "12pt" : "13pt"};font-weight:700;color:${TEAL};text-transform:uppercase;letter-spacing:.04em;}
.doc-title .ta{font-size:${thermal ? "11pt" : "11.5pt"};font-weight:700;color:${NAVY};}
.doc-subtitle{text-align:center;font-size:9.5pt;color:#475569;margin-bottom:8px;}
.meta{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:${thermal ? "9.5pt" : "9.5pt"};
  border:1px solid #cbd5e1;border-radius:4px;padding:${thermal ? "5px 7px" : "7px 10px"};margin-bottom:8px;background:#f8fafc;}
.meta b{color:${NAVY};}
.party{margin-bottom:7px;font-size:${thermal ? "10pt" : "10.5pt"};}
.party .label{font-size:8.5pt;color:#64748b;text-transform:uppercase;letter-spacing:.05em;}
.party .name{font-size:${thermal ? "12pt" : "13pt"};font-weight:700;color:${NAVY};overflow-wrap:break-word;}
.party .sub{font-size:9pt;color:#475569;overflow-wrap:break-word;}
table{width:100%;border-collapse:collapse;margin-bottom:8px;}
thead{display:table-header-group;}
tfoot{display:table-row-group;} /* totals once, at end — not repeated per page */
tr{break-inside:avoid;page-break-inside:avoid;}
th{background:${NAVY};color:#fff;font-weight:700;text-align:left;
  padding:${thermal ? "3px 4px" : "5px 8px"};font-size:${thermal ? "8pt" : "9pt"};border:1px solid ${NAVY};}
td{padding:${thermal ? "3px 4px" : "3.5px 7px"};border:1px solid #cbd5e1;vertical-align:top;
  font-size:${thermal ? "9pt" : "9.5pt"};overflow-wrap:break-word;}
tbody tr:nth-child(even){background:#f8fafc;}
tfoot td{background:#ecfdf5;font-weight:700;color:${NAVY};border-top:2px solid ${TEAL};}
.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap;}
th.num{text-align:right;}
.ctr{text-align:center;}
.item-sub{font-size:8.5pt;color:#64748b;}
.summary{${thermal ? "" : "margin-left:auto;width:min(430px,100%);"}margin-bottom:8px;}
.summary .row{display:flex;justify-content:space-between;gap:16px;padding:2px;font-size:10pt;}
.summary .row .amt{font-variant-numeric:tabular-nums;white-space:nowrap;font-weight:600;}
.summary .row.deduction .amt{color:#b91c1c;}
.summary .row.bold{font-weight:700;color:${NAVY};border-top:1.5px solid ${NAVY};border-bottom:3px double ${NAVY};
  padding:6px 2px;font-size:${thermal ? "11.5pt" : "11.5pt"};margin-top:4px;}
.summary .detail{color:#64748b;font-size:8.5pt;}
.pay-qr{display:flex;gap:14px;align-items:center;border:1.5px solid ${NAVY};border-radius:6px;padding:10px 14px;margin:8px 0;break-inside:avoid;}
.pay-qr img{width:30mm;height:30mm;flex-shrink:0;}
.pay-qr .pq-title{font-size:12pt;font-weight:800;color:${NAVY};}
.pay-qr .pq-amt{font-size:14pt;font-weight:800;color:${TEAL};font-variant-numeric:tabular-nums;}
.pay-qr .pq-sub{font-size:9pt;color:#334155;overflow-wrap:anywhere;margin-top:2px;}
.words{font-size:9pt;color:#334155;border:1px dashed #94a3b8;border-radius:4px;padding:5px 8px;margin-bottom:6px;}
.words b{color:${NAVY};}
.report-summary{border:1px solid #cbd5e1;border-left:4px solid ${TEAL};border-radius:4px;
  padding:8px 12px;margin-bottom:12px;background:#f8fafc;font-size:9.5pt;}
.report-summary div{margin:2px 0;}
.doc-foot{text-align:center;font-size:8.5pt;color:#64748b;border-top:1px solid #cbd5e1;
  padding-top:6px;margin-top:8px;white-space:pre-line;}
.doc-foot .thanks{font-size:${thermal ? "10pt" : "10pt"};font-weight:700;color:${TEAL};}
.sig-row{display:flex;justify-content:space-between;gap:24px;margin-top:26px;font-size:9.5pt;color:#334155;break-inside:avoid;}
.sig-row .sig{border-top:1px solid #64748b;padding-top:4px;min-width:150px;text-align:center;}
.doc-end{break-inside:avoid;}
.generated{font-size:8pt;color:#94a3b8;text-align:right;margin-top:6px;}
@media print{body{background:#fff;} .no-print{display:none!important;}}
@media screen{body{padding:${thermal ? "10px 6px" : "24px"};}}
`;
}

export interface LetterheadMeta { label: string; value: string; }
export interface LetterheadOptions {
  paper?: PaperSize;
  titleEn?: string;
  titleTa?: string;
  meta?: LetterheadMeta[];
}

const safeBrandColor = (c?: string | null) =>
  c && /^#[0-9a-fA-F]{6}$/.test(c.trim()) ? c.trim() : TEAL;

/** Letterhead hierarchy: business/shop name is always primary (largest);
 *  branch/market name is secondary. shop.tamilName is the branch row's
 *  Tamil name, so it must never outrank the business name. */
export function letterheadNames(shop: PrintShop): { primary: string; branch: string | null; tamilSub: string | null } {
  const primary = String(shop.businessName || shop.name || shop.tamilName || "Commission Traders").trim();
  let branch = String(shop.branchName || (shop.businessName && shop.name && shop.name.trim() !== shop.businessName.trim() ? shop.name : "") || "").trim() || null;
  if (branch && (branch === primary || primary.toLowerCase().startsWith(branch.toLowerCase()))) branch = null;
  const ta = String(shop.tamilName || "").trim();
  const tamilSub = ta && /[\u0B80-\u0BFF]/.test(ta) && ta !== primary && ta !== branch ? ta : null;
  return { primary, branch, tamilSub };
}

function shopHeadHtml(shop: PrintShop, lang: PrintLang = "both", opts: LetterheadOptions = {}): string {
  const phones = (Array.isArray(shop.phone) ? shop.phone : shop.phone ? [shop.phone] : [])
    .map((p) => String(p).trim()).filter(Boolean);
  const logo = safeLogoSrc(shop.logoUrl);
  const paper = opts.paper ?? "A4";
  const thermal = paper === "thermal80" || paper === "thermal58";
  if (thermal) {
    // Thermal receipts stay compact and centred.
    const meta = [
      shop.address,
      phones.length ? `${lang === "ta" ? "தொலைபேசி" : "Ph"}: ${phones.join(" / ")}` : "",
      shop.email,
      shop.gstNumber ? `GSTIN: ${shop.gstNumber}` : "",
    ].filter(Boolean).map(escapeHtml).join(" &nbsp;•&nbsp; ");
    return `<div class="shop-head">
    ${logo ? `<img class="shop-logo" src="${escapeHtml(logo)}" alt="">` : ""}
    ${(() => { const n = letterheadNames(shop); return `<div class="shop-en">${escapeHtml(n.primary)}</div>`
      + (n.tamilSub && lang !== "en" ? `<div class="shop-ta">${escapeHtml(n.tamilSub)}</div>` : "")
      + (n.branch ? `<div class="shop-branch">${escapeHtml(n.branch)}</div>` : ""); })()}
    ${shop.proprietorName ? `<div class="proprietor">${escapeHtml(shop.proprietorName)}</div>` : ""}
    ${meta ? `<div class="shop-meta">${meta}</div>` : ""}
    ${shop.headerText ? `<div class="print-header">${escapeHtml(localizeText(shop.headerText, lang))}</div>` : ""}
  </div>`;
  }
  // A4 letterhead.
  const { primary, branch, tamilSub } = letterheadNames(shop);
  const trade = lang === "ta" ? (shop.tradeLabelTa || shop.tradeLabel)
    : lang === "en" ? (shop.tradeLabel || shop.tradeLabelTa)
    : [shop.tradeLabel, shop.tradeLabelTa].filter(Boolean).join(" / ");
  const contact = [
    phones.length ? `${lang === "ta" ? "தொலைபேசி" : "Ph"}: ${phones.join(" / ")}` : "",
    shop.email || "",
    shop.gstNumber ? `GSTIN: ${shop.gstNumber}` : "",
  ].filter(Boolean).map(escapeHtml).join('<span class="sep">•</span>');
  const initials = String(primary).trim().split(/\s+/).slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase()).join("") || "S";
  const docMeta = (opts.meta ?? []).filter((m) => m.value);
  return `<div class="letterhead" style="--brand:${safeBrandColor(shop.brandColor)}">
    <div class="lh-main">
      ${logo ? `<img class="lh-logo shop-logo" src="${escapeHtml(logo)}" alt="">`
             : `<div class="lh-monogram">${escapeHtml(initials)}</div>`}
      <div>
        <div class="lh-name">${escapeHtml(primary)}</div>
        ${tamilSub && lang !== "en" ? `<div class="lh-name-sub">${escapeHtml(tamilSub)}</div>` : ""}
        ${branch ? `<div class="lh-branch">${escapeHtml(branch)}</div>` : ""}
        ${trade ? `<div class="lh-trade">${escapeHtml(trade)}</div>` : ""}
        ${shop.proprietorName ? `<div class="lh-proprietor">${escapeHtml(shop.proprietorName)}</div>` : ""}
        ${shop.address ? `<div class="lh-meta">${escapeHtml(shop.address)}</div>` : ""}
        ${contact ? `<div class="lh-meta">${contact}</div>` : ""}
        ${shop.headerText ? `<div class="lh-meta" style="white-space:pre-line">${escapeHtml(localizeText(shop.headerText, lang))}</div>` : ""}
      </div>
    </div>
    ${(opts.titleEn || docMeta.length) ? `<div class="lh-doc">
      ${opts.titleEn && lang !== "ta" ? `<div class="lh-title">${escapeHtml(opts.titleEn)}</div>` : ""}
      ${opts.titleTa && lang !== "en" ? `<div class="lh-title-ta">${escapeHtml(opts.titleTa)}</div>`
        : lang === "ta" && opts.titleEn ? `<div class="lh-title">${escapeHtml(opts.titleEn)}</div>` : ""}
      ${docMeta.map((m) => `<div class="lh-row"><b>${escapeHtml(m.label)}:</b> ${escapeHtml(m.value)}</div>`).join("")}
    </div>` : ""}
  </div>`;
}

function footHtml(shop: PrintShop, note?: string, lang: PrintLang = "both"): string {
  return `<div class="doc-foot">
    <div class="thanks">${docText(lang, "Thank You!", "நன்றி!")}</div>
    ${note ? `<div>${escapeHtml(localizeText(note, lang))}</div>` : ""}
    ${shop.footerText ? `<div>${escapeHtml(localizeText(shop.footerText, lang))}</div>` : ""}
    <div style="margin-top:6px;font-size:9px;color:#64748b">${brandMarkInline(15)} Powered by SandhaiBook</div>
  </div>`;
}

function wrap(title: string, paper: PaperSize, fontCss: string, body: string, lang: PrintLang = "both"): string {
  return `<!DOCTYPE html><html lang="${lang === "en" ? "en" : "ta"}"><head><meta charset="utf-8">
<title>${escapeHtml(title)}</title><style>${documentCss(paper, fontCss, lang)}</style></head>
<body><div class="doc">${body}</div></body></html>`;
}

function summaryHtml(lines: BillSummaryLine[], lang: PrintLang = "both"): string {
  if (!lines.length) return "";
  return `<div class="summary">${lines.map((line) => `
    <div class="row${line.bold ? " bold" : ""}${line.deduction ? " deduction" : ""}">
      <span>${escapeHtml(lang === "ta" ? (line.labelTa || line.labelEn) : lang === "en" ? line.labelEn : line.labelEn + (line.labelTa ? ` / ${line.labelTa}` : ""))}${
        line.detail ? ` <span class="detail">(${escapeHtml(line.detail)})</span>` : ""}</span>
      <span class="amt">${line.deduction && num(line.amount) > 0 ? "-" : ""}${formatINR(line.amount)}</span>
    </div>`).join("")}</div>`;
}

/** Sale bill, supplier/commission bill, receipts. */
export function buildBillHtml(doc: BillDocument, fontCss: string): string {
  const paper = doc.paper ?? "thermal80";
  const lang: PrintLang = doc.lang ?? "both";
  const items = doc.items ?? [];
  const showRate = items.some((i) => i.rate !== undefined && i.rate !== null);
  const showQty = items.some((i) => i.qty !== undefined && i.qty !== null);
  const itemsHtml = items.length ? `<table><colgroup><col style="width:${paper.startsWith("thermal") ? 40 : 36}%">${showQty ? `<col style="width:18%">` : ""}${showRate ? `<col style="width:19%">` : ""}<col style="width:23%"></colgroup>
    <thead><tr><th>${docText(lang, "Item", "பொருள்")}</th>${showQty ? `<th class="num">${docText(lang, "Qty", "அளவு")}</th>` : ""}${
      showRate ? `<th class="num">${docText(lang, "Rate", "விலை")}</th>` : ""}<th class="num">${docText(lang, "Amount", "தொகை")}</th></tr></thead>
    <tbody>${items.map((item) => `<tr>
      <td>${escapeHtml(item.name)}${item.nameSub ? `<div class="item-sub">${escapeHtml(item.nameSub)}</div>` : ""}</td>
      ${showQty ? `<td class="num">${item.qty == null ? "" : `${formatQty(item.qty)}${item.unit ? ` ${escapeHtml(item.unit)}` : ""}`}</td>` : ""}
      ${showRate ? `<td class="num">${item.rate == null ? "" : formatINR(item.rate)}</td>` : ""}
      <td class="num"><b>${formatINR(item.amount)}</b></td></tr>`).join("")}</tbody></table>` : "";
  const stockItems = doc.stockItems ?? [];
  const stockHtml = stockItems.length ? `<div class="party"><div class="label">${
    docText(lang, "Stock / Not Sold — payment not due now", "இருப்பு / விற்பனையாகவில்லை — இப்போது பணம் செலுத்த வேண்டியதில்லை")}</div></div>
    <table><colgroup><col style="width:${paper.startsWith("thermal") ? 40 : 36}%">${showQty ? `<col style="width:18%">` : ""}${showRate ? `<col style="width:19%">` : ""}<col style="width:23%"></colgroup>
    <tbody>${stockItems.map((item) => `<tr>
      <td>${escapeHtml(item.name)}${item.nameSub ? `<div class="item-sub">${escapeHtml(item.nameSub)}</div>` : ""}</td>
      ${showQty ? `<td class="num">${item.qty == null ? "" : `${formatQty(item.qty)}${item.unit ? ` ${escapeHtml(item.unit)}` : ""}`}</td>` : ""}
      ${showRate ? `<td class="num">—</td>` : ""}
      <td class="num">${docText(lang, "Not due", "செலுத்த வேண்டியதில்லை")}</td></tr>`).join("")}</tbody></table>` : "";
  const chargesHtml = doc.charges?.length
    ? `<div class="party"><div class="label">${docText(lang, "Charges Breakup", "செலவு விவரம்")}</div></div>${summaryHtml(doc.charges, lang)}`
    : "";
  const thermal = paper === "thermal80" || paper === "thermal58";
  const body = `
    ${shopHeadHtml(doc.shop, lang, { paper, titleEn: doc.titleEn, titleTa: doc.titleTa, meta: [
      ...(doc.billNo ? [{ label: docText(lang, "Bill No", "பில் எண்"), value: doc.billNo }] : []),
      { label: docText(lang, "Date", "தேதி"), value: doc.dateTime },
    ] })}
    ${thermal ? `<div class="doc-title">${lang !== "ta" ? `<div class="en">${escapeHtml(doc.titleEn)}</div>` : ""}${lang !== "en" && doc.titleTa ? `<div class="ta">${escapeHtml(doc.titleTa)}</div>` : lang === "ta" && !doc.titleTa ? `<div class="ta">${escapeHtml(doc.titleEn)}</div>` : ""}</div>
    <div class="meta">
      ${doc.billNo ? `<span><b>${docText(lang, "Bill No", "பில் எண்")}:</b> ${escapeHtml(doc.billNo)}</span>` : "<span></span>"}
      <span><b>${docText(lang, "Date", "தேதி")}:</b> ${escapeHtml(doc.dateTime)}</span>
    </div>` : ""}
    ${doc.partyName ? `<div class="party">
      <div class="label">${escapeHtml(lang === "ta" ? (doc.partyLabelTa || doc.partyLabelEn || "வாடிக்கையாளர்") : lang === "en" ? (doc.partyLabelEn || "Customer") : `${doc.partyLabelEn || "Customer"}${doc.partyLabelTa ? ` / ${doc.partyLabelTa}` : ""}`)}</div>
      <div class="name">${escapeHtml(doc.partyName)}</div>
      ${doc.partySub ? `<div class="sub">${escapeHtml(doc.partySub)}</div>` : ""}</div>` : ""}
    ${itemsHtml}
    ${stockHtml}
    ${chargesHtml}
    ${summaryHtml(doc.summary, lang)}
    ${doc.amountInWordsFor !== undefined
      ? `<div class="words"><b>${docText(lang, "Amount in Words", "தொகை எழுத்தில்")}:</b> ${escapeHtml(lang === "both" ? `${amountInWords(doc.amountInWordsFor, "en")} / ${amountInWords(doc.amountInWordsFor, "ta")}` : amountInWords(doc.amountInWordsFor, lang))}</div>` : ""}
    ${doc.paymentQr && /^data:image\/png;base64,[A-Za-z0-9+/=\s]+$/.test(doc.paymentQr.qrDataUrl) && doc.paymentQr.amount > 0 ? `<div class="pay-qr">
      <img src="${doc.paymentQr.qrDataUrl}" alt="Payment QR" />
      <div>
        <div class="pq-title">${docText(lang, "Scan to Pay", "ஸ்கேன் செய்து செலுத்தவும்")}</div>
        <div class="pq-amt">${formatINR(doc.paymentQr.amount)}</div>
        ${doc.paymentQr.upiId ? `<div class="pq-sub">UPI: ${escapeHtml(doc.paymentQr.upiId)}</div>` : ""}
        ${doc.paymentQr.payUrl ? `<div class="pq-sub">${docText(lang, "Pay online (any part amount)", "ஆன்லைனில் செலுத்தவும் (எந்த பகுதி தொகையும்)")}: ${escapeHtml(doc.paymentQr.payUrl)}</div>` : ""}
      </div>
    </div>` : ""}
    ${doc.signatureLabelEn || doc.signatureLabelTa ? `<div class="sig-row"><span class="sig">${escapeHtml(lang === "ta" ? (doc.signatureLabelTa || doc.signatureLabelEn || "") : (doc.signatureLabelEn || ""))}</span><span class="sig">${docText(lang, "For Shop", "கடை சார்பில்")}</span></div>` : ""}
    ${footHtml(doc.shop, lang === "ta" && doc.footerNoteTa ? doc.footerNoteTa : doc.footerNote, lang)}`;
  return wrap(`${lang === "ta" ? (doc.titleTa || doc.titleEn) : doc.titleEn}${doc.billNo ? ` ${doc.billNo}` : ""}`, paper, fontCss, body, lang);
}

const MONEY_HEADER = /amount|total|balance|price|rate|collection|sales|purchase|commission|net|payable|paid|credit|debit|value|profit|loss|charges?|fee|gross|advance|wage|earned|pending|cost|salary|தொகை|மொத்தம்|இருப்பு|விலை|வசூல்|நிலுவை|கூலி|சம்பளம்|செலவு|பற்று|வரவு|இலாபம்|நட்டம்/i;
const QTY_HEADER = /qty|quantity|weight|days|trips|count|அளவு|நாட்கள்|பயணங்கள்|எண்ணிக்கை/i;

function reportCell(header: string, value: string | number | null | undefined, lang: PrintLang = "both"): { text: string; cls: string } {
  if (value === null || value === undefined || value === "") return { text: "", cls: "" };
  const numeric = typeof value === "number" ? value
    : /^-?[\d,]+(\.\d+)?$/.test(String(value).trim()) ? parseFloat(String(value).replace(/,/g, "")) : NaN;
  if (Number.isFinite(numeric) && MONEY_HEADER.test(header)) return { text: formatINR(numeric), cls: "num" };
  if (Number.isFinite(numeric) && QTY_HEADER.test(header)) return { text: formatQty(numeric), cls: "num" };
  if (/^-?₹/.test(String(value))) return { text: String(value), cls: "num" };
  const text = String(value);
  // Localize label-ish cells (bilingual "EN / தமிழ்", known status words);
  // names/notes pass through untouched.
  if (lang !== "both" && text.length <= 80 && (text.includes(" / ") || LABEL_TA[text] || LABEL_EN[text])) {
    return { text: localizeText(text, lang), cls: "" };
  }
  return { text, cls: "" };
}

/** A4 ledger / balance / sales / purchase / collection / day reports. */
export function buildReportHtml(doc: ReportDocument, fontCss: string): string {
  const lang: PrintLang = doc.lang ?? "both";
  const paper = doc.paper ?? (doc.headers.length > 6 ? "A4-landscape" : "A4");
  const headers = doc.headers.map((h) => localizeLabel(h, lang));
  const headCls = doc.headers.map((h) => (MONEY_HEADER.test(h) || QTY_HEADER.test(h) ? "num" : ""));
  const rowHtml = (row: Array<string | number | null | undefined>) =>
    // Render every cell the caller supplied — a row wider than the header
    // list must not silently lose its trailing values.
    `<tr>${Array.from({ length: Math.max(doc.headers.length, row.length) }, (_, i) => {
      const cell = reportCell(doc.headers[i] ?? "", row[i], lang);
      return `<td class="${cell.cls}">${escapeHtml(cell.text)}</td>`;
    }).join("")}</tr>`;
  const generated = new Date().toLocaleString("en-IN", {
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
  const summary = lang === "ta" && doc.summaryLinesTa?.length ? doc.summaryLinesTa : doc.summaryLines;
  const subtitle = lang === "ta" && doc.subtitleTa ? doc.subtitleTa : doc.subtitle;
  const colgroup = doc.columnWidths?.length === doc.headers.length
    ? `<colgroup>${doc.columnWidths.map((w) => `<col style="width:${w}%">`).join("")}</colgroup>` : "";
  const body = `
    ${shopHeadHtml(doc.shop, lang, { paper, titleEn: doc.titleEn,
      titleTa: doc.titleTa || (lang === "ta" ? localizeLabel(doc.titleEn, lang) : undefined), meta: [
      ...(doc.period ? [{ label: docText(lang, "Period", "காலம்"),
        value: doc.period.replace(/\bto\b/g, lang === "ta" ? "முதல்" : "to") }] : []),
      { label: docText(lang, "Records", "பதிவுகள்"), value: String(doc.rows.length) },
    ] })}
    ${subtitle ? `<div class="doc-subtitle" style="text-align:left">${escapeHtml(localizeText(subtitle, lang))}</div>` : ""}
    ${summary?.length
      ? `<div class="report-summary">${summary.map((l) => `<div>${escapeHtml(localizeText(l, lang))}</div>`).join("")}</div>` : ""}
    <table>${colgroup}
      <thead><tr>${headers.map((h, i) => `<th class="${headCls[i]}">${escapeHtml(h)}</th>`).join("")}</tr></thead>
      <tbody>${doc.rows.map(rowHtml).join("") || `<tr><td colspan="${doc.headers.length}" class="ctr">${docText(lang, "No records", "பதிவுகள் இல்லை")}</td></tr>`}</tbody>
      ${doc.totalsRow ? `<tfoot>${rowHtml(doc.totalsRow)}</tfoot>` : ""}
    </table>
    <div class="doc-end">${footHtml(doc.shop, lang === "ta" && doc.footerNoteTa ? doc.footerNoteTa : doc.footerNote, lang)}
    <div class="generated">${docText(lang, "Generated on", "உருவாக்கிய நேரம்")} ${escapeHtml(generated)}</div></div>`;
  return wrap(lang === "ta" ? (doc.titleTa || doc.titleEn) : doc.titleEn, paper, fontCss, body, lang);
}

// --- Net Balance report (older Crystal Reports format) ---------------------
// Title "Net Balance as on - DD/Mon/YYYY", columns
// SNo | விபரம் (Details) | பற்று (Debit) | வரவு (Credit), grouped by place
// (uppercase group header), detail "Tamil name - phone / note / -",
// group subtotals, page C/o + B/f, Grand Total. A4 portrait.

export interface NetBalanceCustomer {
  id?: number;
  name?: string | null;
  englishName?: string | null;
  mobile?: string | null;
  address?: string | null;
  placeEnglish?: string | null;
  placeTamil?: string | null;
  balance: number | string;
}

export interface NetBalanceDocument {
  shop: PrintShop;
  lang?: PrintLang;
  /** Pre-formatted, e.g. "26/Dec/2026". */
  asOn: string;
  customers: NetBalanceCustomer[];
}

export interface NetBalanceLine {
  kind: "group" | "customer" | "subtotal";
  sno?: number;
  detail: string;
  debit: number;
  credit: number;
}

export interface NetBalanceGroup {
  place: string;
  lines: NetBalanceLine[];
  debit: number;
  credit: number;
  count: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Indian grouping, 2 decimals, no ₹ (older report style): 3,35,185.25 */
export function formatIndian(value: number | string | null | undefined): string {
  return num(value).toLocaleString("en-IN", {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
}

/** "Tamil name - phone", else "Tamil name - note/place", else "Tamil name - -". */
export function netBalanceDetail(c: NetBalanceCustomer, lang: PrintLang = "both"): string {
  const name = (lang === "en" ? (c.englishName || c.name || "") : (c.name || c.englishName || "")).trim();
  const mobile = String(c.mobile ?? "").replace(/\D/g, "");
  if (mobile.length >= 10) return `${name} - ${mobile.slice(-10)}`;
  // Imported opening balances carry address
  // "Place: X · <note> · SNo N · Opening balance as on …" — note is the
  // segment after Place when it isn't the SNo segment.
  const address = String(c.address ?? "");
  if (/Opening balance as on/i.test(address)) {
    const parts = address.split("·").map((p) => p.trim());
    // Internal import metadata must never print beside the name — e.g. RA
    // Chart List imports carry "Chart date 27/12/2026" as a segment.
    const internal = /^(SNo\b|Chart date\b|Opening balance\b|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$)/i;
    const note = parts.slice(1).find((p) => p && !internal.test(p)) || "";
    return `${name} - ${note || "-"}`;
  }
  const note = (lang === "en" ? (c.placeEnglish || "") : (c.placeTamil || "")).trim();
  return `${name} - ${note || "-"}`;
}

/**
 * Group by place. Group order = first appearance in customer-id order
 * (imported data keeps the older report's group order); "Other"/no place
 * last. Within a group, customer-id (original) order. Zero balances are
 * kept out by the caller if desired; here they count as neither column.
 */
export function buildNetBalanceGroups(customers: NetBalanceCustomer[], lang: PrintLang = "both"): {
  groups: NetBalanceGroup[]; totalDebit: number; totalCredit: number; count: number;
} {
  const sorted = [...customers].sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
  const byPlace = new Map<string, NetBalanceCustomer[]>();
  for (const c of sorted) {
    const place = (lang === "ta" && c.placeTamil ? c.placeTamil.trim() : (c.placeEnglish || "").trim().toUpperCase()) || "-";
    if (!byPlace.has(place)) byPlace.set(place, []);
    byPlace.get(place)!.push(c);
  }
  const places = Array.from(byPlace.keys()).sort((a, b) => {
    const last = (p: string) => (p === "OTHER" || p === "மற்றவை" || p === "-" ? 1 : 0);
    return last(a) - last(b);
  });
  let sno = 0, totalDebit = 0, totalCredit = 0;
  const groups: NetBalanceGroup[] = places.map((place) => {
    const rows = byPlace.get(place)!;
    let debit = 0, credit = 0;
    const lines: NetBalanceLine[] = [{ kind: "group", detail: place, debit: 0, credit: 0 }];
    for (const c of rows) {
      const bal = round2(num(c.balance));
      const d = bal > 0 ? bal : 0;
      const cr = bal < 0 ? Math.abs(bal) : 0;
      debit = round2(debit + d); credit = round2(credit + cr);
      lines.push({ kind: "customer", sno: ++sno, detail: netBalanceDetail(c, lang), debit: d, credit: cr });
    }
    lines.push({ kind: "subtotal", detail: "", debit, credit });
    totalDebit = round2(totalDebit + debit);
    totalCredit = round2(totalCredit + credit);
    return { place, lines, debit, credit, count: rows.length };
  });
  return { groups, totalDebit, totalCredit, count: sorted.length };
}

const NB_LINES_PER_PAGE = 31;

export function buildNetBalanceHtml(doc: NetBalanceDocument, fontCss: string): string {
  const lang: PrintLang = doc.lang ?? "both";
  const { groups, totalDebit, totalCredit, count } = buildNetBalanceGroups(doc.customers, lang);
  const allLines = groups.flatMap((g) => g.lines);
  const pages: NetBalanceLine[][] = [];
  // First page carries the shop header, so fewer lines; never leave a
  // group header orphaned at a page bottom.
  let idx = 0;
  while (idx < allLines.length) {
    const capacity = pages.length === 0 ? NB_LINES_PER_PAGE - 5 : NB_LINES_PER_PAGE;
    let end = Math.min(idx + capacity, allLines.length);
    if (end < allLines.length && allLines[end - 1].kind === "group") end -= 1;
    if (end <= idx) end = Math.min(idx + capacity, allLines.length);
    pages.push(allLines.slice(idx, end));
    idx = end;
  }
  if (!pages.length) pages.push([]);
  let cumDebit = 0, cumCredit = 0;
  const money = (v: number) => (v ? formatIndian(v) : "");
  const body = pages.map((lines, pageIdx) => {
    const bfDebit = cumDebit, bfCredit = cumCredit;
    for (const l of lines) {
      if (l.kind === "customer") { cumDebit = round2(cumDebit + l.debit); cumCredit = round2(cumCredit + l.credit); }
    }
    const isLast = pageIdx === pages.length - 1;
    const rows = lines.map((l) => {
      if (l.kind === "group") {
        return `<tr class="nb-group"><td></td><td>${escapeHtml(l.detail)}</td><td></td><td></td></tr>`;
      }
      if (l.kind === "subtotal") {
        return `<tr class="nb-subtotal"><td></td><td></td><td class="num">${money(l.debit)}</td><td class="num">${money(l.credit)}</td></tr>`;
      }
      return `<tr><td class="ctr">${l.sno}</td><td>${escapeHtml(l.detail)}</td><td class="num">${money(l.debit)}</td><td class="num">${money(l.credit)}</td></tr>`;
    }).join("");
    return `<div class="nb-page${isLast ? "" : " nb-break"}">
      ${pageIdx === 0 ? shopHeadHtml(doc.shop, lang, { paper: "A4",
        titleEn: "Net Balance", titleTa: "நிகர இருப்பு", meta: [
          { label: docText(lang, "As on", "தேதி"), value: doc.asOn },
          { label: docText(lang, "Records", "பதிவுகள்"), value: String(count) },
          { label: docText(lang, "Page", "பக்கம்"), value: `${pageIdx + 1} / ${pages.length}` },
        ] }) : `<div class="nb-title"><span>${lang === "ta" ? "நிகர இருப்பு - " : "Net Balance as on - "}${escapeHtml(doc.asOn)}</span><span class="nb-pageno">${pageIdx + 1}</span></div>`}
      <table class="nb-table">
        <colgroup><col style="width:8%"><col style="width:56%"><col style="width:18%"><col style="width:18%"></colgroup>
        <thead><tr><th class="ctr">${lang === "en" ? "SNo" : "வ.எண்"}</th><th>${lang === "en" ? "Details" : "விபரம்"}</th><th class="num">${lang === "en" ? "Debit" : "பற்று"}</th><th class="num">${lang === "en" ? "Credit" : "வரவு"}</th></tr></thead>
        <tbody>
          ${pageIdx > 0 ? `<tr class="nb-carry"><td></td><td class="num">B/f</td><td class="num">${formatIndian(bfDebit)}</td><td class="num">${formatIndian(bfCredit)}</td></tr>` : ""}
          ${rows || `<tr><td colspan="4" class="ctr">${docText(lang, "No records", "பதிவுகள் இல்லை")}</td></tr>`}
          ${isLast
            ? `<tr class="nb-grand"><td></td><td>${lang === "ta" ? "மொத்தம்" : "Grand Total"}</td><td class="num">${formatIndian(totalDebit)}</td><td class="num">${formatIndian(totalCredit)}</td></tr>`
            : `<tr class="nb-carry"><td></td><td class="num">C/o</td><td class="num">${formatIndian(cumDebit)}</td><td class="num">${formatIndian(cumCredit)}</td></tr>`}
        </tbody>
      </table>
      ${isLast ? footHtml(doc.shop, undefined, lang) : ""}
    </div>`;
  }).join("");
  const css = `
    .nb-page{page-break-inside:avoid;}
    .nb-break{page-break-after:always;break-after:page;}
    .nb-title{display:flex;justify-content:space-between;align-items:baseline;font-size:13pt;font-weight:700;color:${NAVY};margin:2px 0 4px;}
    .nb-pageno{font-size:10pt;font-weight:600;color:#475569;}
    .nb-records{font-size:9pt;color:#475569;margin-bottom:6px;}
    .nb-table th{background:#fff;color:${NAVY};border:none;border-bottom:1.5px solid ${NAVY};font-size:10.5pt;padding:4px 8px;}
    .nb-table td{border:none;border-bottom:1px solid #e2e8f0;padding:3.5px 8px;font-size:10pt;}
    .nb-table tbody tr:nth-child(even){background:#fff;}
    .nb-group td{font-weight:800;color:${NAVY};letter-spacing:.03em;padding-top:9px;border-bottom:none;background:#f1f5f9;}
    .nb-subtotal td{font-weight:700;color:${NAVY};border-top:1px solid #94a3b8;border-bottom:3px double #94a3b8;}
    .nb-carry td{font-weight:700;color:#334155;}
    .nb-grand td{font-weight:800;color:${NAVY};font-size:11pt;border-top:2px solid ${NAVY};border-bottom:3px double ${NAVY};background:#ecfdf5;}
  `;
  const html = wrap(`${lang === "ta" ? "நிகர இருப்பு" : "Net Balance as on"} - ${doc.asOn}`, "A4", fontCss, body, lang);
  return html.replace("</style>", `${css}</style>`);
}
