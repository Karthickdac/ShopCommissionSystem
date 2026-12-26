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
}

export type PaperSize = "A4" | "A4-landscape" | "thermal80" | "thermal58";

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
  /** Charges breakup (commission %, market fee, transport, ice, box, …). */
  charges?: BillSummaryLine[];
  summary: BillSummaryLine[];
  /** Amount for the amount-in-words line; omit to hide it. */
  amountInWordsFor?: number;
  footerNote?: string;
  paper?: PaperSize;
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
  footerNote?: string;
  paper?: PaperSize;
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

/** ₹ with Indian digit grouping: ₹1,23,456.78 (negatives as -₹…). */
export function formatINR(value: number | string | null | undefined): string {
  const n = num(value);
  const formatted = Math.abs(n).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${n < 0 ? "-" : ""}₹${formatted}`;
}

export function formatQty(value: number | string | null | undefined): string {
  const n = num(value);
  return n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
  "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen",
  "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`;
}

/** Amount in words, Indian system (lakh/crore). Rupees only, paise rounded. */
export function amountInWords(value: number): string {
  const rupees = Math.round(Math.abs(value));
  if (rupees === 0) return "Rupees Zero Only";
  const parts: string[] = [];
  const crore = Math.floor(rupees / 10_000_000);
  const lakh = Math.floor((rupees % 10_000_000) / 100_000);
  const thousand = Math.floor((rupees % 100_000) / 1_000);
  const hundred = Math.floor((rupees % 1_000) / 100);
  const rest = rupees % 100;
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (hundred) parts.push(`${ONES[hundred]} Hundred`);
  if (rest) parts.push(twoDigits(rest));
  return `Rupees ${parts.join(" ")} Only`;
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

function documentCss(paper: PaperSize, fontCss: string): string {
  const thermal = paper === "thermal80" || paper === "thermal58";
  const page = thermal
    ? `@page{size:${paper === "thermal80" ? "80mm" : "58mm"} auto;margin:3mm;}`
    : `@page{size:A4 ${paper === "A4-landscape" ? "landscape" : "portrait"};margin:10mm 10mm 12mm;
        @bottom-center{content:"Page " counter(page) " of " counter(pages);font-family:${FONT_FAMILY};font-size:8pt;color:#64748b;}
        @bottom-right{content:"${""}";}}`;
  return `
${fontCss}
*{margin:0;padding:0;box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
body{font-family:${FONT_FAMILY};color:#0f172a;background:#fff;line-height:1.4;
  font-size:${thermal ? "10pt" : "10pt"};${thermal ? `width:100%;` : ""}}
${page}
.doc{${thermal ? "" : "max-width:100%;"}}
.shop-head{text-align:center;border-bottom:2.5px solid ${NAVY};padding-bottom:${thermal ? "6px" : "8px"};margin-bottom:${thermal ? "8px" : "9px"};}
.shop-head .proprietor{font-size:${thermal ? "8.5pt" : "9pt"};color:#475569;}
.shop-head .shop-ta{font-size:${thermal ? "14pt" : "15.5pt"};font-weight:700;color:${NAVY};line-height:1.3;}
.shop-head .shop-en{font-size:${thermal ? "12pt" : "14pt"};font-weight:700;color:${NAVY};letter-spacing:.02em;line-height:1.3;}
.shop-head .shop-meta{font-size:${thermal ? "8.5pt" : "9pt"};color:#334155;margin-top:2px;overflow-wrap:break-word;}
.shop-head .print-header{font-size:${thermal ? "8.5pt" : "9pt"};color:#334155;white-space:pre-line;margin-top:2px;}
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
td{padding:${thermal ? "3px 4px" : "4px 8px"};border:1px solid #cbd5e1;vertical-align:top;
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
.words{font-size:9pt;color:#334155;border:1px dashed #94a3b8;border-radius:4px;padding:5px 8px;margin-bottom:6px;}
.words b{color:${NAVY};}
.report-summary{border:1px solid #cbd5e1;border-left:4px solid ${TEAL};border-radius:4px;
  padding:8px 12px;margin-bottom:12px;background:#f8fafc;font-size:9.5pt;}
.report-summary div{margin:2px 0;}
.doc-foot{text-align:center;font-size:8.5pt;color:#64748b;border-top:1px solid #cbd5e1;
  padding-top:6px;margin-top:8px;white-space:pre-line;}
.doc-foot .thanks{font-size:${thermal ? "10pt" : "10pt"};font-weight:700;color:${TEAL};}
.generated{font-size:8pt;color:#94a3b8;text-align:right;margin-top:6px;}
@media print{body{background:#fff;} .no-print{display:none!important;}}
@media screen{body{padding:${"${thermal ? '10px 6px' : '24px'}"};}}
`;
}

function shopHeadHtml(shop: PrintShop): string {
  const phones = (Array.isArray(shop.phone) ? shop.phone : shop.phone ? [shop.phone] : [])
    .map((p) => String(p).trim()).filter(Boolean);
  const meta = [
    shop.address,
    phones.length ? `Ph: ${phones.join(" / ")}` : "",
    shop.email,
    shop.gstNumber ? `GSTIN: ${shop.gstNumber}` : "",
  ].filter(Boolean).map(escapeHtml).join(" &nbsp;•&nbsp; ");
  return `<div class="shop-head">
    ${shop.proprietorName ? `<div class="proprietor">${escapeHtml(shop.proprietorName)}</div>` : ""}
    ${shop.tamilName ? `<div class="shop-ta">${escapeHtml(shop.tamilName)}</div>` : ""}
    <div class="shop-en">${escapeHtml(shop.name || "Fish Traders")}</div>
    ${meta ? `<div class="shop-meta">${meta}</div>` : ""}
    ${shop.headerText ? `<div class="print-header">${escapeHtml(shop.headerText)}</div>` : ""}
  </div>`;
}

function footHtml(shop: PrintShop, note?: string): string {
  return `<div class="doc-foot">
    <div class="thanks">Thank You! / நன்றி!</div>
    ${note ? `<div>${escapeHtml(note)}</div>` : ""}
    ${shop.footerText ? `<div>${escapeHtml(shop.footerText)}</div>` : ""}
  </div>`;
}

function wrap(title: string, paper: PaperSize, fontCss: string, body: string): string {
  return `<!DOCTYPE html><html lang="ta"><head><meta charset="utf-8">
<title>${escapeHtml(title)}</title><style>${documentCss(paper, fontCss)}</style></head>
<body><div class="doc">${body}</div></body></html>`;
}

function summaryHtml(lines: BillSummaryLine[]): string {
  if (!lines.length) return "";
  return `<div class="summary">${lines.map((line) => `
    <div class="row${line.bold ? " bold" : ""}${line.deduction ? " deduction" : ""}">
      <span>${escapeHtml(line.labelEn)}${line.labelTa ? ` / ${escapeHtml(line.labelTa)}` : ""}${
        line.detail ? ` <span class="detail">(${escapeHtml(line.detail)})</span>` : ""}</span>
      <span class="amt">${line.deduction && num(line.amount) > 0 ? "-" : ""}${formatINR(line.amount)}</span>
    </div>`).join("")}</div>`;
}

/** Sale bill, consolidated bill, supplier/commission bill, receipts. */
export function buildBillHtml(doc: BillDocument, fontCss: string): string {
  const paper = doc.paper ?? "thermal80";
  const items = doc.items ?? [];
  const showRate = items.some((i) => i.rate !== undefined && i.rate !== null);
  const showQty = items.some((i) => i.qty !== undefined && i.qty !== null);
  const itemsHtml = items.length ? `<table><colgroup><col style="width:36%">${showQty ? `<col style="width:19%">` : ""}${showRate ? `<col style="width:20%">` : ""}<col style="width:25%"></colgroup>
    <thead><tr><th>Item / பொருள்</th>${showQty ? `<th class="num">Qty / அளவு</th>` : ""}${
      showRate ? `<th class="num">Rate / விலை</th>` : ""}<th class="num">Amount / தொகை</th></tr></thead>
    <tbody>${items.map((item) => `<tr>
      <td>${escapeHtml(item.name)}${item.nameSub ? `<div class="item-sub">${escapeHtml(item.nameSub)}</div>` : ""}</td>
      ${showQty ? `<td class="num">${item.qty == null ? "" : `${formatQty(item.qty)}${item.unit ? ` ${escapeHtml(item.unit)}` : ""}`}</td>` : ""}
      ${showRate ? `<td class="num">${item.rate == null ? "" : formatINR(item.rate)}</td>` : ""}
      <td class="num"><b>${formatINR(item.amount)}</b></td></tr>`).join("")}</tbody></table>` : "";
  const chargesHtml = doc.charges?.length
    ? `<div class="party"><div class="label">Charges Breakup / செலவு விவரம்</div></div>${summaryHtml(doc.charges)}`
    : "";
  const body = `
    ${shopHeadHtml(doc.shop)}
    <div class="doc-title"><div class="en">${escapeHtml(doc.titleEn)}</div>
      ${doc.titleTa ? `<div class="ta">${escapeHtml(doc.titleTa)}</div>` : ""}</div>
    <div class="meta">
      ${doc.billNo ? `<span><b>Bill No / பில் எண்:</b> ${escapeHtml(doc.billNo)}</span>` : "<span></span>"}
      <span><b>Date / தேதி:</b> ${escapeHtml(doc.dateTime)}</span>
    </div>
    ${doc.partyName ? `<div class="party">
      <div class="label">${escapeHtml(doc.partyLabelEn || "Customer")}${doc.partyLabelTa ? ` / ${escapeHtml(doc.partyLabelTa)}` : ""}</div>
      <div class="name">${escapeHtml(doc.partyName)}</div>
      ${doc.partySub ? `<div class="sub">${escapeHtml(doc.partySub)}</div>` : ""}</div>` : ""}
    ${itemsHtml}
    ${chargesHtml}
    ${summaryHtml(doc.summary)}
    ${doc.amountInWordsFor !== undefined
      ? `<div class="words"><b>Amount in Words / தொகை எழுத்தில்:</b> ${escapeHtml(amountInWords(doc.amountInWordsFor))}</div>` : ""}
    ${footHtml(doc.shop, doc.footerNote)}`;
  return wrap(`${doc.titleEn}${doc.billNo ? ` ${doc.billNo}` : ""}`, paper, fontCss, body);
}

const MONEY_HEADER = /amount|total|balance|price|rate|collection|sales|purchase|commission|net|payable|paid|credit|debit|value|profit|loss|charges?|fee/i;
const QTY_HEADER = /qty|quantity|weight/i;

function reportCell(header: string, value: string | number | null | undefined): { text: string; cls: string } {
  if (value === null || value === undefined || value === "") return { text: "", cls: "" };
  const numeric = typeof value === "number" ? value
    : /^-?[\d,]+(\.\d+)?$/.test(String(value).trim()) ? parseFloat(String(value).replace(/,/g, "")) : NaN;
  if (Number.isFinite(numeric) && MONEY_HEADER.test(header)) return { text: formatINR(numeric), cls: "num" };
  if (Number.isFinite(numeric) && QTY_HEADER.test(header)) return { text: formatQty(numeric), cls: "num" };
  if (/^₹/.test(String(value))) return { text: String(value), cls: "num" };
  return { text: String(value), cls: "" };
}

/** A4 ledger / balance / sales / purchase / collection / day reports. */
export function buildReportHtml(doc: ReportDocument, fontCss: string): string {
  const paper = doc.paper ?? (doc.headers.length > 6 ? "A4-landscape" : "A4");
  const headCls = doc.headers.map((h) => (MONEY_HEADER.test(h) || QTY_HEADER.test(h) ? "num" : ""));
  const rowHtml = (row: Array<string | number | null | undefined>) =>
    `<tr>${doc.headers.map((h, i) => {
      const cell = reportCell(h, row[i]);
      return `<td class="${cell.cls}">${escapeHtml(cell.text)}</td>`;
    }).join("")}</tr>`;
  const generated = new Date().toLocaleString("en-IN", {
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
  const body = `
    ${shopHeadHtml(doc.shop)}
    <div class="doc-title"><div class="en">${escapeHtml(doc.titleEn)}</div>
      ${doc.titleTa ? `<div class="ta">${escapeHtml(doc.titleTa)}</div>` : ""}</div>
    ${doc.subtitle ? `<div class="doc-subtitle">${escapeHtml(doc.subtitle)}</div>` : ""}
    <div class="meta">
      <span>${doc.period ? `<b>Period / காலம்:</b> ${escapeHtml(doc.period)}` : ""}</span>
      <span><b>Records:</b> ${doc.rows.length}</span>
    </div>
    ${doc.summaryLines?.length
      ? `<div class="report-summary">${doc.summaryLines.map((l) => `<div>${escapeHtml(l)}</div>`).join("")}</div>` : ""}
    <table>
      <thead><tr>${doc.headers.map((h, i) => `<th class="${headCls[i]}">${escapeHtml(h)}</th>`).join("")}</tr></thead>
      <tbody>${doc.rows.map(rowHtml).join("") || `<tr><td colspan="${doc.headers.length}" class="ctr">No records / பதிவுகள் இல்லை</td></tr>`}</tbody>
      ${doc.totalsRow ? `<tfoot>${rowHtml(doc.totalsRow)}</tfoot>` : ""}
    </table>
    ${footHtml(doc.shop, doc.footerNote)}
    <div class="generated">Generated on ${escapeHtml(generated)}</div>`;
  return wrap(doc.titleEn, paper, fontCss, body);
}
