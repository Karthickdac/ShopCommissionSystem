// Supplier-bill WhatsApp PDF: document + caption construction and PDF
// generation that works without Chromium (Vercel/serverless).
//
// Primary engine (long-lived host with Chromium): shared/print-documents
// HTML -> Chromium PDF (selectable text, embedded subset fonts).
// Serverless fallback: the same letterhead bill is laid out as paginated
// A4 SVG pages with the bundled Noto Sans / Noto Sans Tamil fonts embedded
// as data URIs, rasterised by sharp/librsvg+Pango (correct Tamil shaping),
// and wrapped as JPEG pages in a real PDF. No text-only fallback anywhere:
// if neither engine can produce a PDF this throws and the route fails
// honestly instead of sending a plain WhatsApp text.
import sharp from "sharp";
import { brandMarkGroup } from "../shared/brand-mark";
import { createHash } from "crypto";
import {
  amountInWords, docText, escapeHtml, formatINR, formatQty, safeLogoSrc, letterheadNames,
  FONT_FAMILY, type BillDocument, type PrintShop,
} from "../shared/print-documents";
import { generateBillPDF } from "./pdf-generator";
import { ensureRasterFonts, printFontDataUris } from "./print-fonts";

export type SupplierBillLang = "en" | "ta";

export interface SupplierBillPartyLike {
  id: number;
  shopId?: number;
  name: string;
  mobile?: string | null;
  address?: string | null;
}

export interface SupplierBillProductLike {
  id: number;
  shopId?: number;
  tamilName?: string | null;
  englishName?: string | null;
  unit?: string | null;
}

/** Grouped purchase bill as returned by storage.getPurchaseBills(). */
export interface SupplierBillLike {
  billKey: string;
  shopId: number;
  partyId: number;
  billNumber: string;
  billDate: string;
  purchaseDate: Date | string;
  items: Array<Record<string, any>>;
  gross: number;
  commission: number;
  commissionPercent: string | number;
  marketFee: number;
  transport: number;
  iceCharges: number;
  boxCharges: number;
  charges?: number;
  netAmount: number;
  paidAmount?: number;
  balancePayable?: number;
}

const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
};
const paise = (v: unknown) => Math.round(num(v) * 100);
const rupees = (p: number) => p / 100;

export function normalizeSupplierBillLang(v: unknown): SupplierBillLang {
  return v === "ta" || v === "tamil" ? "ta" : "en";
}

/** dd/mm/yyyy in IST for a bill date / timestamp. */
export function supplierBillDateLabel(bill: Pick<SupplierBillLike, "billDate" | "purchaseDate">): string {
  const ymd = /^\d{4}-\d{2}-\d{2}$/.test(bill.billDate || "")
    ? bill.billDate
    : new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" })
        .format(new Date(bill.purchaseDate));
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
}

export interface SupplierBillAmounts {
  gross: number;
  commission: number;
  /** Market + transport + ice + box (+ any residual adjustment). */
  otherCharges: number;
  marketFee: number;
  transport: number;
  iceCharges: number;
  boxCharges: number;
  /** Residual so gross - commission - charges always foots to stored net. */
  adjustment: number;
  totalCharges: number;
  net: number;
  paid: number;
  balance: number;
}

export function supplierBillAmounts(bill: SupplierBillLike): SupplierBillAmounts {
  const grossP = paise(bill.gross);
  const commissionP = paise(bill.commission);
  const marketP = paise(bill.marketFee);
  const transportP = paise(bill.transport);
  const iceP = paise(bill.iceCharges);
  const boxP = paise(bill.boxCharges);
  const netP = paise(bill.netAmount);
  const adjustmentP = grossP - commissionP - marketP - transportP - iceP - boxP - netP;
  const paidP = paise(bill.paidAmount ?? 0);
  const balanceP = bill.balancePayable !== undefined && bill.balancePayable !== null
    ? paise(bill.balancePayable)
    : netP - paidP;
  return {
    gross: rupees(grossP),
    commission: rupees(commissionP),
    otherCharges: rupees(marketP + transportP + iceP + boxP + adjustmentP),
    marketFee: rupees(marketP),
    transport: rupees(transportP),
    iceCharges: rupees(iceP),
    boxCharges: rupees(boxP),
    adjustment: rupees(adjustmentP),
    totalCharges: rupees(grossP - netP),
    net: rupees(netP),
    paid: rupees(paidP),
    balance: rupees(balanceP),
  };
}

/** Letterhead A4 bill document in exactly the chosen print language. */
export function buildSupplierBillDocument(args: {
  bill: SupplierBillLike;
  party: SupplierBillPartyLike;
  products: SupplierBillProductLike[] | Map<number, SupplierBillProductLike>;
  shop: PrintShop;
  lang: SupplierBillLang;
}): BillDocument {
  const { bill, party, shop, lang } = args;
  const productById = args.products instanceof Map
    ? args.products
    : new Map(args.products.map((p) => [p.id, p]));
  const a = supplierBillAmounts(bill);
  const charges = [
    {
      labelEn: "Commission", labelTa: "கமிஷன்",
      detail: num(bill.commissionPercent) ? `${num(bill.commissionPercent)}%` : undefined,
      amount: a.commission, deduction: true,
    },
    { labelEn: "Market Fee", labelTa: "சந்தை கட்டணம்", amount: a.marketFee, deduction: true },
    { labelEn: "Transport", labelTa: "போக்குவரத்து", amount: a.transport, deduction: true },
    { labelEn: "Ice Charges", labelTa: "பனிக்கட்டி கட்டணம்", amount: a.iceCharges, deduction: true },
    { labelEn: "Box Charges", labelTa: "பெட்டி கட்டணம்", amount: a.boxCharges, deduction: true },
    ...(a.adjustment !== 0
      ? [{
          labelEn: a.adjustment > 0 ? "Other Charges" : "Other Adjustment",
          labelTa: a.adjustment > 0 ? "மற்ற கட்டணம்" : "மற்ற சரிசெய்தல்",
          amount: a.adjustment, deduction: true,
        }]
      : []),
  ].filter((c) => c.amount !== 0);
  return {
    shop,
    titleEn: "Supplier Bill",
    titleTa: "சப்ளையர் பில்",
    billNo: bill.billNumber,
    dateTime: supplierBillDateLabel(bill),
    partyLabelEn: "Supplier",
    partyLabelTa: "சப்ளையர்",
    partyName: party.name,
    partySub: [party.address, party.mobile].filter(Boolean).join(" • ") || undefined,
    items: bill.items.filter((item) => item.lineType !== "stock").map((item) => {
      const product = productById.get(Number(item.productId));
      const name = lang === "ta"
        ? product?.tamilName || product?.englishName || item.tamilName || item.englishName || "பொருள்"
        : product?.englishName || product?.tamilName || item.englishName || item.tamilName || "Item";
      return {
        name,
        nameSub: item.lineType === "transferred_stock"
          ? (lang === "ta" ? "சொந்த இருப்புக்கு மாற்றப்பட்டது" : "Transferred to own stock")
          : undefined,
        qty: num(item.quantity),
        unit: item.unit || product?.unit || "kg",
        rate: num(item.price),
        amount: num(item.total),
      };
    }),
    stockItems: bill.items.filter((item) => item.lineType === "stock"
      && num(item.remainingQuantity ?? item.quantity) > 0).map((item) => {
      const product = productById.get(Number(item.productId));
      return {
        name: lang === "ta"
          ? product?.tamilName || product?.englishName || "பொருள்"
          : product?.englishName || product?.tamilName || "Item",
        qty: num(item.remainingQuantity ?? item.quantity),
        unit: item.unit || product?.unit || "kg",
        amount: 0,
      };
    }),
    charges,
    summary: [
      { labelEn: "Gross Amount", labelTa: "மொத்த தொகை", amount: a.gross },
      { labelEn: "Less: Total Charges", labelTa: "கழித்தல்: மொத்த கட்டணம்", amount: a.totalCharges, deduction: true },
      { labelEn: "Net Payable", labelTa: "நிகர செலுத்த வேண்டிய தொகை", amount: a.net, bold: true },
      { labelEn: "Paid Amount", labelTa: "செலுத்திய தொகை", amount: a.paid },
      a.balance < 0
        ? { labelEn: "Excess / Advance", labelTa: "அதிகம் / முன்பணம்", amount: Math.abs(a.balance), bold: true }
        : { labelEn: "Balance Payable", labelTa: "செலுத்த வேண்டிய நிலுவை", amount: a.balance, bold: true },
    ],
    amountInWordsFor: Math.abs(a.net),
    signatureLabelEn: "Supplier Signature",
    signatureLabelTa: "சப்ளையர் கையொப்பம்",
    paper: "A4",
    lang,
  };
}

/** Concise WhatsApp document caption (summary only; detail is in the PDF). */
export function buildSupplierBillCaption(args: {
  bill: SupplierBillLike;
  party: SupplierBillPartyLike;
  shopName: string;
  lang: SupplierBillLang;
}): string {
  const { bill, party, lang } = args;
  const a = supplierBillAmounts(bill);
  const date = supplierBillDateLabel(bill);
  const money = (v: number) => `₹${Math.abs(v).toLocaleString("en-IN", {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  })}`;
  const stockLines = bill.items.filter((i) => i.lineType === "stock"
    && num(i.remainingQuantity ?? i.quantity) > 0);
  const stockText = stockLines.length
    ? (lang === "ta"
      ? `இருப்பு / விற்பனையாகவில்லை (இப்போது பணம் இல்லை): ${stockLines.map((i) => `${num(i.remainingQuantity ?? i.quantity)} ${i.unit || "kg"}`).join(", ")}`
      : `Stock / Not Sold (payment not due now): ${stockLines.map((i) => `${num(i.remainingQuantity ?? i.quantity)} ${i.unit || "kg"}`).join(", ")}`)
    : null;
  if (lang === "ta") {
    return [
      `*${args.shopName}*`,
      `சப்ளையர் பில் ${bill.billNumber} | தேதி: ${date}`,
      `சப்ளையர்: ${party.name}`,
      `மொத்த தொகை: ${money(a.gross)}`,
      `கமிஷன்: ${money(a.commission)}`,
      `மற்ற கட்டணங்கள்: ${money(a.otherCharges)}`,
      `நிகர செலுத்த வேண்டிய தொகை: ${money(a.net)}`,
      `செலுத்தியது: ${money(a.paid)}`,
      a.balance < 0 ? `அதிகம் / முன்பணம்: ${money(a.balance)}` : `நிலுவை: ${money(a.balance)}`,
      ...(stockText ? [stockText] : []),
      "பில் PDF இணைக்கப்பட்டுள்ளது.",
    ].join("\n");
  }
  return [
    `*${args.shopName}*`,
    `Supplier Bill ${bill.billNumber} | Date: ${date}`,
    `Supplier: ${party.name}`,
    `Gross: ${money(a.gross)}`,
    `Commission: ${money(a.commission)}`,
    `Charges: ${money(a.otherCharges)}`,
    `Net Payable: ${money(a.net)}`,
    `Paid: ${money(a.paid)}`,
    a.balance < 0 ? `Excess / Advance: ${money(a.balance)}` : `Balance: ${money(a.balance)}`,
    ...(stockText ? [stockText] : []),
    "Bill PDF attached.",
  ].join("\n");
}

export function supplierBillPdfFilename(bill: SupplierBillLike): string {
  const safe = String(bill.billNumber || "bill").replace(/[^a-zA-Z0-9._-]+/g, "_");
  return `supplier-bill-${safe}-${bill.billDate}.pdf`;
}

/**
 * Stable dedupe identity for one bill version: a triple-tap / retry within
 * the queue's dedupe window returns the existing log row even though each
 * attempt generates a fresh PDF URL. Editing amounts or payments changes
 * the key, so a corrected bill can be sent again immediately.
 */
export function supplierBillDedupeKey(args: {
  shopId: number;
  partyId: number;
  bill: SupplierBillLike;
  lang: SupplierBillLang;
  mobile: string;
}): string {
  const a = supplierBillAmounts(args.bill);
  const digits = String(args.mobile || "").replace(/\D/g, "");
  return createHash("sha256").update([
    args.shopId, "supplier_bill", args.partyId, args.bill.billKey, args.lang, digits,
    a.gross.toFixed(2), a.commission.toFixed(2), a.otherCharges.toFixed(2),
    a.net.toFixed(2), a.paid.toFixed(2), a.balance.toFixed(2),
    args.bill.items.length,
    args.bill.items.filter((i) => i.lineType === "stock")
      .map((i) => `${i.productId}:${num(i.quantity)}`).join(","),
  ].join("|")).digest("hex");
}

/** Pick exactly one stored bill; ambiguous bill numbers need their date. */
export function selectSupplierBill<T extends SupplierBillLike>(
  bills: T[],
  partyId: number,
  billNumber: string,
  billDate?: string | null,
): { bill?: T; error?: string; status?: number } {
  const matches = bills.filter((b) =>
    b.partyId === partyId && b.billNumber === billNumber
    && (!billDate || b.billDate === billDate));
  if (matches.length === 1) return { bill: matches[0] };
  if (matches.length === 0) return { error: "Supplier bill not found for this shop", status: 404 };
  return {
    error: "More than one supplier bill has this number; open the bill from history so its date is included",
    status: 400,
  };
}

// ---------------------------------------------------------------------------
// Serverless SVG -> JPEG pages -> PDF fallback
// ---------------------------------------------------------------------------

const PAGE_W = 1240; // A4 at ~150dpi
const PAGE_H = 1754;
const MARGIN = 64;
const CONTENT_W = PAGE_W - MARGIN * 2;
const NAVY = "#0b1f3a";
const TEAL = "#0d9488";
const GREY = "#475569";
const LINE = "#cbd5e1";

function wrapText(text: string, maxChars: number, maxLines = 3): string[] {
  const words = String(text || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (Array.from(candidate).length <= maxChars || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  // Append any words not consumed because of the line cap to the last line;
  // the text() width cap then squeezes instead of clipping them away.
  const consumed = lines.join(" ").split(" ").filter(Boolean).length
    + current.split(" ").filter(Boolean).length;
  if (consumed < words.length) current = `${current} ${words.slice(consumed).join(" ")}`;
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

interface TextOpts {
  size?: number;
  weight?: number;
  anchor?: "start" | "middle" | "end";
  fill?: string;
  maxWidth?: number;
}

function text(x: number, y: number, content: string, opts: TextOpts = {}): string {
  const size = opts.size ?? 26;
  const tamil = /[\u0B80-\u0BFF]/.test(content);
  const est = Array.from(content).length * size * (tamil ? 0.74 : 0.56);
  const cap = opts.maxWidth && est > opts.maxWidth
    ? ` textLength="${Math.round(opts.maxWidth)}" lengthAdjust="spacingAndGlyphs"` : "";
  return `<text x="${Math.round(x)}" y="${Math.round(y)}" font-size="${size}" font-weight="${opts.weight ?? 400}" text-anchor="${opts.anchor ?? "start"}" fill="${opts.fill ?? "#0f172a"}"${cap}>${escapeHtml(content)}</text>`;
}

function fontCss(): string {
  const uris = printFontDataUris();
  const entries = Object.entries(uris);
  if (!entries.length) {
    throw new Error("Bundled print fonts are unavailable, so the supplier bill PDF cannot be generated");
  }
  return entries.map(([file, uri]) => {
    const family = file.includes("Tamil") ? "Noto Sans Tamil" : "Noto Sans";
    const weight = file.includes("Bold") ? 700 : 400;
    return `@font-face{font-family:'${family}';src:url('${uri}') format('truetype');font-weight:${weight};}`;
  }).join("");
}

function headerSvg(doc: BillDocument, page: number, pages: number): { svg: string; height: number } {
  const lang = doc.lang === "ta" ? "ta" : "en";
  const shop = doc.shop;
  const { primary, branch, tamilSub } = letterheadNames(shop);
  const secondary = lang !== "en" ? tamilSub : null;
  const trade = lang === "ta" ? shop.tradeLabelTa || shop.tradeLabel : shop.tradeLabel || shop.tradeLabelTa;
  const phones = (Array.isArray(shop.phone) ? shop.phone : shop.phone ? [shop.phone] : [])
    .map((p) => String(p).trim()).filter(Boolean);
  const contact = [
    phones.length ? `${lang === "ta" ? "தொலைபேசி" : "Ph"}: ${phones.join(" / ")}` : "",
    shop.email || "",
    shop.gstNumber ? `GSTIN: ${shop.gstNumber}` : "",
  ].filter(Boolean).join("  •  ");
  const logo = safeLogoSrc(shop.logoUrl);
  const logoSvg = logo && logo.startsWith("data:image/")
    ? `<image href="${escapeHtml(logo)}" x="${MARGIN}" y="52" width="170" height="130" preserveAspectRatio="xMidYMid meet"/>`
    : `<rect x="${MARGIN}" y="52" width="120" height="120" rx="18" fill="${NAVY}"/>`
      + text(MARGIN + 60, 132, String(primary).trim().split(/\s+/).slice(0, 2)
          .map((w) => Array.from(w)[0]?.toUpperCase() || "").join("") || "S",
        { size: 52, weight: 700, anchor: "middle", fill: "#ffffff" });
  const nameX = MARGIN + 196;
  const nameLines = wrapText(primary, 24, 2);
  let y = 92;
  const parts: string[] = [logoSvg];
  for (const line of nameLines) {
    parts.push(text(nameX, y, line, { size: 48, weight: 700, fill: NAVY, maxWidth: 540 }));
    y += 50;
  }
  if (secondary && secondary !== primary) {
    parts.push(text(nameX, y, secondary, { size: 29, weight: 700, fill: "#334155", maxWidth: 580 }));
    y += 38;
  }
  if (trade) {
    parts.push(text(nameX, y, trade.toUpperCase(), { size: 21, weight: 700, fill: TEAL, maxWidth: 580 }));
    y += 32;
  }
  if (branch) {
    parts.push(text(nameX, y, branch, { size: 26, weight: 600, fill: "#475569", maxWidth: 580 }));
    y += 34;
  }
  if (shop.proprietorName) {
    parts.push(text(nameX, y, shop.proprietorName, { size: 22, fill: GREY, maxWidth: 560 }));
    y += 30;
  }
  for (const line of wrapText(shop.address || "", 52, 2)) {
    parts.push(text(nameX, y, line, { size: 23, fill: "#334155", maxWidth: 580 }));
    y += 32;
  }
  if (contact) {
    parts.push(text(nameX, y, contact, { size: 23, fill: "#334155", maxWidth: 580 }));
    y += 32;
  }
  for (const line of String(shop.headerText || "").split("\n").filter(Boolean).slice(0, 2)) {
    parts.push(text(nameX, y, line, { size: 22, fill: GREY, maxWidth: 580 }));
    y += 30;
  }
  const title = lang === "ta" ? doc.titleTa || doc.titleEn : doc.titleEn;
  parts.push(text(PAGE_W - MARGIN, 92, title.toUpperCase(),
    { size: 38, weight: 700, anchor: "end", fill: NAVY, maxWidth: 330 }));
  parts.push(text(PAGE_W - MARGIN, 140,
    `${docText(lang, "Bill No", "பில் எண்")}: ${doc.billNo || ""}`,
    { size: 25, anchor: "end", fill: "#334155", maxWidth: 330 }));
  parts.push(text(PAGE_W - MARGIN, 178,
    `${docText(lang, "Date", "தேதி")}: ${doc.dateTime}`,
    { size: 25, anchor: "end", fill: "#334155", maxWidth: 330 }));
  if (pages > 1) {
    parts.push(text(PAGE_W - MARGIN, 216,
      `${docText(lang, "Page", "பக்கம்")} ${page} / ${pages}`,
      { size: 22, anchor: "end", fill: GREY }));
  }
  const height = Math.max(y + 18, 252);
  const brand = shop.brandColor && /^#[0-9a-fA-F]{6}$/.test(shop.brandColor)
    ? shop.brandColor : TEAL;
  parts.push(`<rect x="${MARGIN}" y="${height - 14}" width="${CONTENT_W}" height="6" fill="${brand}"/>`);
  parts.push(`<rect x="${MARGIN}" y="${height - 4}" width="${CONTENT_W}" height="2" fill="${NAVY}"/>`);
  return { svg: parts.join(""), height };
}

function partySvg(doc: BillDocument, y: number): { svg: string; height: number } {
  const lang = doc.lang === "ta" ? "ta" : "en";
  const label = lang === "ta" ? doc.partyLabelTa || "சப்ளையர்" : doc.partyLabelEn || "Supplier";
  const parts = [
    text(MARGIN, y + 24, label.toUpperCase(), { size: 20, weight: 700, fill: "#64748b" }),
  ];
  let cursor = y + 66;
  for (const line of wrapText(doc.partyName || "", 58, 2)) {
    parts.push(text(MARGIN, cursor, line, { size: 34, weight: 700, fill: NAVY, maxWidth: CONTENT_W }));
    cursor += 42;
  }
  if (doc.partySub) {
    for (const line of wrapText(doc.partySub, 76, 2)) {
      parts.push(text(MARGIN, cursor, line, { size: 23, fill: GREY, maxWidth: CONTENT_W }));
      cursor += 32;
    }
  }
  return { svg: parts.join(""), height: cursor - y + 8 };
}

const COL = { item: MARGIN, qty: 660, rate: 850, amount: PAGE_W - MARGIN };

function tableHeadSvg(doc: BillDocument, y: number): string {
  const lang = doc.lang === "ta" ? "ta" : "en";
  return `<rect x="${MARGIN}" y="${y}" width="${CONTENT_W}" height="52" fill="${NAVY}"/>`
    + text(COL.item + 16, y + 36, docText(lang, "Item", "பொருள்"), { size: 25, weight: 700, fill: "#fff" })
    + text(COL.qty, y + 36, docText(lang, "Qty", "அளவு"), { size: 25, weight: 700, anchor: "end", fill: "#fff" })
    + text(COL.rate, y + 36, docText(lang, "Rate", "விலை"), { size: 25, weight: 700, anchor: "end", fill: "#fff" })
    + text(COL.amount - 16, y + 36, docText(lang, "Amount", "தொகை"), { size: 25, weight: 700, anchor: "end", fill: "#fff" });
}

function itemRowHeight(item: NonNullable<BillDocument["items"]>[number]): number {
  return wrapText(item.name, 34, 2).length > 1 ? 88 : 56;
}

function itemRowSvg(item: NonNullable<BillDocument["items"]>[number], y: number, index: number): string {
  const height = itemRowHeight(item);
  const lines = wrapText(item.name, 34, 2);
  const parts = [
    `<rect x="${MARGIN}" y="${y}" width="${CONTENT_W}" height="${height}" fill="${index % 2 ? "#f8fafc" : "#ffffff"}" stroke="${LINE}"/>`,
  ];
  lines.forEach((line, i) => {
    parts.push(text(COL.item + 16, y + 36 + i * 34, line,
      { size: 26, maxWidth: COL.qty - COL.item - 150 }));
  });
  parts.push(text(COL.qty, y + 36, `${formatQty(item.qty)} ${item.unit || "kg"}`,
    { size: 25, anchor: "end", maxWidth: 180 }));
  parts.push(text(COL.rate, y + 36, item.rate == null ? "" : formatINR(item.rate),
    { size: 25, anchor: "end", maxWidth: 180 }));
  parts.push(text(COL.amount - 16, y + 36, formatINR(item.amount),
    { size: 26, weight: 700, anchor: "end", maxWidth: 300 }));
  return parts.join("");
}

function summarySvg(doc: BillDocument, y: number): { svg: string; height: number } {
  const lang = doc.lang === "ta" ? "ta" : "en";
  const x = 430;
  const width = PAGE_W - MARGIN - x;
  const parts: string[] = [];
  let cursor = y;
  if (doc.stockItems?.length) {
    parts.push(text(MARGIN, cursor + 26,
      docText(lang, "Stock / Not Sold — payment not due now",
        "இருப்பு / விற்பனையாகவில்லை — இப்போது பணம் செலுத்த வேண்டியதில்லை").toUpperCase(),
      { size: 20, weight: 700, fill: "#b45309", maxWidth: CONTENT_W }));
    cursor += 44;
    for (const item of doc.stockItems) {
      parts.push(text(MARGIN + 16, cursor + 28, item.name, { size: 25, maxWidth: 560 }));
      parts.push(text(COL.qty, cursor + 28, `${formatQty(item.qty)} ${item.unit || "kg"}`,
        { size: 25, anchor: "end", maxWidth: 180 }));
      parts.push(text(PAGE_W - MARGIN - 16, cursor + 28,
        docText(lang, "Not due", "செலுத்த வேண்டியதில்லை"),
        { size: 23, weight: 600, anchor: "end", fill: "#b45309", maxWidth: 320 }));
      cursor += 40;
    }
    cursor += 14;
  }
  if (doc.charges?.length) {
    parts.push(text(MARGIN, cursor + 26, docText(lang, "Charges Breakup", "செலவு விவரம்").toUpperCase(),
      { size: 20, weight: 700, fill: "#64748b" }));
    cursor += 44;
    for (const line of doc.charges) {
      const label = `${lang === "ta" ? line.labelTa || line.labelEn : line.labelEn}`
        + (line.detail ? ` (${line.detail})` : "");
      parts.push(text(x, cursor + 28, label, { size: 25, maxWidth: width - 250 }));
      parts.push(text(PAGE_W - MARGIN, cursor + 28,
        `${num(line.amount) > 0 ? "-" : ""}${formatINR(line.amount)}`,
        { size: 25, weight: 600, anchor: "end", fill: "#b91c1c", maxWidth: 240 }));
      cursor += 40;
    }
    cursor += 14;
  }
  for (const line of doc.summary) {
    const label = lang === "ta" ? line.labelTa || line.labelEn : line.labelEn;
    if (line.bold) {
      parts.push(`<line x1="${x}" y1="${cursor + 2}" x2="${PAGE_W - MARGIN}" y2="${cursor + 2}" stroke="${NAVY}" stroke-width="3"/>`);
    }
    parts.push(text(x, cursor + 36, label,
      { size: line.bold ? 29 : 26, weight: line.bold ? 700 : 400, fill: line.bold ? NAVY : "#0f172a", maxWidth: width - 260 }));
    parts.push(text(PAGE_W - MARGIN, cursor + 36,
      `${line.deduction && num(line.amount) > 0 ? "-" : ""}${formatINR(line.amount)}`,
      { size: line.bold ? 29 : 26, weight: 700, anchor: "end",
        fill: line.deduction ? "#b91c1c" : NAVY, maxWidth: 250 }));
    cursor += line.bold ? 58 : 44;
    if (line.bold) {
      parts.push(`<line x1="${x}" y1="${cursor - 8}" x2="${PAGE_W - MARGIN}" y2="${cursor - 8}" stroke="${NAVY}" stroke-width="2"/>`);
      parts.push(`<line x1="${x}" y1="${cursor - 3}" x2="${PAGE_W - MARGIN}" y2="${cursor - 3}" stroke="${NAVY}" stroke-width="2"/>`);
    }
  }
  if (doc.amountInWordsFor !== undefined) {
    const words = `${docText(lang, "Amount in Words", "தொகை எழுத்தில்")}: ${amountInWords(doc.amountInWordsFor, lang)}`;
    const lines = wrapText(words, 78, 3);
    const boxH = lines.length * 32 + 28;
    parts.push(`<rect x="${MARGIN}" y="${cursor + 10}" width="${CONTENT_W}" height="${boxH}" fill="none" stroke="#94a3b8" stroke-dasharray="7 6" rx="8"/>`);
    lines.forEach((line, i) => {
      parts.push(text(MARGIN + 18, cursor + 48 + i * 32, line,
        { size: 24, fill: "#334155", maxWidth: CONTENT_W - 36 }));
    });
    cursor += boxH + 24;
  }
  // Payment QR at the bottom of the bill (shop UPI / pay link + amount).
  if (doc.paymentQr && doc.paymentQr.amount > 0
    && /^data:image\/png;base64,[A-Za-z0-9+/=\s]+$/.test(doc.paymentQr.qrDataUrl)) {
    const qrSize = 240;
    parts.push(`<rect x="${MARGIN}" y="${cursor + 10}" width="${CONTENT_W}" height="${qrSize + 28}" fill="none" stroke="${NAVY}" stroke-width="3" rx="10"/>`);
    parts.push(`<image href="${doc.paymentQr.qrDataUrl}" x="${MARGIN + 16}" y="${cursor + 24}" width="${qrSize}" height="${qrSize}"/>`);
    const tx = MARGIN + qrSize + 44;
    parts.push(text(tx, cursor + 66, docText(lang, "Scan to Pay", "ஸ்கேன் செய்து செலுத்தவும்"),
      { size: 34, weight: 800, fill: NAVY, maxWidth: CONTENT_W - qrSize - 70 }));
    parts.push(text(tx, cursor + 122, formatINR(doc.paymentQr.amount),
      { size: 40, weight: 800, fill: TEAL, maxWidth: CONTENT_W - qrSize - 70 }));
    let ty = cursor + 168;
    if (doc.paymentQr.upiId) {
      parts.push(text(tx, ty, `UPI: ${doc.paymentQr.upiId}`,
        { size: 25, fill: "#334155", maxWidth: CONTENT_W - qrSize - 70 }));
      ty += 38;
    }
    if (doc.paymentQr.payUrl) {
      parts.push(text(tx, ty, `${docText(lang, "Pay online (any part amount)", "ஆன்லைனில் செலுத்தவும் (எந்த பகுதி தொகையும்)")}:`,
        { size: 24, fill: "#334155", maxWidth: CONTENT_W - qrSize - 70 }));
      parts.push(text(tx, ty + 36, doc.paymentQr.payUrl,
        { size: 24, weight: 600, fill: NAVY, maxWidth: CONTENT_W - qrSize - 70 }));
    }
    cursor += qrSize + 42;
  }
  // Signatures + footer.
  cursor += 66;
  const sig = lang === "ta" ? doc.signatureLabelTa || doc.signatureLabelEn || "" : doc.signatureLabelEn || "";
  if (sig) {
    parts.push(`<line x1="${MARGIN}" y1="${cursor}" x2="${MARGIN + 330}" y2="${cursor}" stroke="#64748b" stroke-width="2"/>`);
    parts.push(text(MARGIN + 165, cursor + 34, sig, { size: 23, anchor: "middle", fill: "#334155" }));
    parts.push(`<line x1="${PAGE_W - MARGIN - 330}" y1="${cursor}" x2="${PAGE_W - MARGIN}" y2="${cursor}" stroke="#64748b" stroke-width="2"/>`);
    parts.push(text(PAGE_W - MARGIN - 165, cursor + 34, docText(lang, "For Shop", "கடை சார்பில்"),
      { size: 23, anchor: "middle", fill: "#334155" }));
    cursor += 58;
  }
  parts.push(`<line x1="${MARGIN}" y1="${cursor + 8}" x2="${PAGE_W - MARGIN}" y2="${cursor + 8}" stroke="${LINE}" stroke-width="2"/>`);
  parts.push(text(PAGE_W / 2, cursor + 52, docText(lang, "Thank You!", "நன்றி!"),
    { size: 27, weight: 700, anchor: "middle", fill: TEAL }));
  let footY = cursor + 88;
  const note = lang === "ta" && doc.footerNoteTa ? doc.footerNoteTa : doc.footerNote;
  for (const line of [...wrapText(note || "", 84, 2), ...wrapText(doc.shop.footerText || "", 84, 2)]) {
    parts.push(text(PAGE_W / 2, footY, line, { size: 22, anchor: "middle", fill: GREY, maxWidth: CONTENT_W }));
    footY += 30;
  }
  parts.push(brandMarkGroup(PAGE_W / 2 - 122, footY - 22, 30));
  parts.push(text(PAGE_W / 2 + 16, footY + 4, "Powered by SandhaiBook",
    { size: 19, anchor: "middle", fill: "#94a3b8" }));
  return { svg: parts.join(""), height: footY + 30 - y };
}

function summaryHeight(doc: BillDocument): number {
  // Render off-page once to measure exactly what summarySvg will occupy.
  return summarySvg(doc, 0).height;
}

/** Paginated A4 SVG pages for the serverless PDF fallback. Exported for tests. */
export function buildSupplierBillSvgPages(doc: BillDocument): string[] {
  const items = doc.items ?? [];
  const css = fontCss();
  const header = headerSvg(doc, 1, 1);
  const party = partySvg(doc, 0);
  const topHeight = header.height + party.height + 52; // + table head
  const bottomLimit = PAGE_H - 56;
  const reserve = summaryHeight(doc) + 24;

  // Chunk items: every page but the last is filled; the last leaves room
  // for charges/summary/words/signatures/footer.
  const chunks: Array<typeof items> = [];
  let index = 0;
  if (!items.length) chunks.push([]);
  while (index < items.length) {
    const remaining = items.slice(index);
    const remainingHeight = remaining.reduce((s, i) => s + itemRowHeight(i), 0);
    if (topHeight + remainingHeight + reserve <= bottomLimit) {
      chunks.push(remaining);
      break;
    }
    let used = topHeight;
    const chunk: typeof items = [];
    while (index < items.length) {
      const h = itemRowHeight(items[index]);
      if (chunk.length && used + h > bottomLimit) break;
      chunk.push(items[index]);
      used += h;
      index += 1;
      // Stop filling if the rest now fits on a final page with summary.
      const rest = items.slice(index);
      const restHeight = rest.reduce((s, i) => s + itemRowHeight(i), 0);
      if (rest.length && topHeight + restHeight + reserve <= bottomLimit) break;
    }
    chunks.push(chunk);
  }

  return chunks.map((chunk, pageIdx) => {
    const pageHeader = headerSvg(doc, pageIdx + 1, chunks.length);
    const pageParty = partySvg(doc, pageHeader.height + 6);
    let y = pageHeader.height + 6 + pageParty.height;
    const parts = [
      `<rect width="${PAGE_W}" height="${PAGE_H}" fill="#ffffff"/>`,
      pageHeader.svg,
      pageParty.svg,
      tableHeadSvg(doc, y),
    ];
    y += 52;
    const firstIndex = chunks.slice(0, pageIdx).reduce((s, c) => s + c.length, 0);
    chunk.forEach((item, i) => {
      parts.push(itemRowSvg(item, y, firstIndex + i));
      y += itemRowHeight(item);
    });
    if (pageIdx === chunks.length - 1) {
      parts.push(summarySvg(doc, y + 24).svg);
    } else {
      const lang = doc.lang === "ta" ? "ta" : "en";
      parts.push(text(PAGE_W - MARGIN, PAGE_H - 64,
        docText(lang, "Continued on next page…", "அடுத்த பக்கத்தில் தொடரும்…"),
        { size: 22, anchor: "end", fill: GREY }));
    }
    return `<svg width="${PAGE_W}" height="${PAGE_H}" viewBox="0 0 ${PAGE_W} ${PAGE_H}" xmlns="http://www.w3.org/2000/svg">`
      + `<style>${css} text{font-family:${FONT_FAMILY};}</style>${parts.join("")}</svg>`;
  });
}

/** Wrap JPEG page images in a minimal, valid multi-page PDF (A4). */
export function wrapJpegsInPdf(images: Array<{ data: Buffer; width: number; height: number }>): Buffer {
  if (!images.length) throw new Error("No PDF pages to wrap");
  const pageW = 595.28;
  const pageH = 841.89;
  const objects: Buffer[] = [];
  const add = (body: string | Buffer) => {
    objects.push(typeof body === "string" ? Buffer.from(body, "utf8") : body);
    return objects.length; // 1-based object number
  };
  // Reserve 1=Catalog, 2=Pages; page/content/image objects follow.
  add("");
  add("");
  const pageIds: number[] = [];
  for (const image of images) {
    const imageId = add(Buffer.concat([
      Buffer.from(
        `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} `
        + `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.data.length} >>\nstream\n`,
        "utf8",
      ),
      image.data,
      Buffer.from("\nendstream", "utf8"),
    ]));
    const content = `q ${pageW} 0 0 ${pageH} 0 0 cm /Im${imageId} Do Q`;
    const contentId = add(`<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`);
    const pageId = add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] `
      + `/Resources << /XObject << /Im${imageId} ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }
  objects[0] = Buffer.from("<< /Type /Catalog /Pages 2 0 R >>", "utf8");
  objects[1] = Buffer.from(
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`,
    "utf8",
  );
  const chunks: Buffer[] = [Buffer.from("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n", "binary")];
  const offsets: number[] = [];
  let length = chunks[0].length;
  objects.forEach((body, i) => {
    offsets.push(length);
    const chunk = Buffer.concat([
      Buffer.from(`${i + 1} 0 obj\n`, "utf8"), body, Buffer.from("\nendobj\n", "utf8"),
    ]);
    chunks.push(chunk);
    length += chunk.length;
  });
  const xrefAt = length;
  const xref = [
    "xref",
    `0 ${objects.length + 1}`,
    "0000000000 65535 f ",
    ...offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n `),
    "trailer",
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    "startxref",
    String(xrefAt),
    "%%EOF",
    "",
  ].join("\n");
  chunks.push(Buffer.from(xref, "utf8"));
  return Buffer.concat(chunks);
}

export async function generateSupplierBillPdfFallback(doc: BillDocument): Promise<Buffer> {
  // librsvg ignores @font-face; bundled fonts must be registered with
  // fontconfig or every glyph is a tofu box on font-less serverless hosts.
  if (!ensureRasterFonts()) {
    throw new Error("Bundled print fonts could not be registered, so the bill PDF cannot be generated");
  }
  const pages = buildSupplierBillSvgPages(doc);
  const images = [];
  for (const svg of pages) {
    const data = await sharp(Buffer.from(svg, "utf8"))
      .jpeg({ quality: 88 })
      .toBuffer();
    const meta = await sharp(data).metadata();
    images.push({ data, width: meta.width || PAGE_W, height: meta.height || PAGE_H });
  }
  return wrapJpegsInPdf(images);
}

export interface GeneratedSupplierBillPdf {
  buffer: Buffer;
  engine: "chromium" | "svg-pdf";
}

/**
 * Generate the bill PDF. Chromium when available (selectable text);
 * otherwise the serverless SVG/JPEG PDF. Throws if both fail — callers
 * must surface that, never downgrade to a text-only WhatsApp message.
 */
export async function generateSupplierBillPdf(
  doc: BillDocument,
  opts: { forceFallback?: boolean } = {},
): Promise<GeneratedSupplierBillPdf> {
  const skipChromium = opts.forceFallback
    || process.env.SUPPLIER_BILL_PDF_ENGINE === "svg"
    || Boolean(process.env.VERCEL);
  let chromiumError: unknown = null;
  if (!skipChromium) {
    try {
      const buffer = await Promise.race([
        generateBillPDF(doc),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("Chromium PDF timed out")), 30_000)),
      ]);
      if (buffer.subarray(0, 5).toString("utf8") === "%PDF-") {
        return { buffer, engine: "chromium" };
      }
      chromiumError = new Error("Chromium returned a non-PDF response");
    } catch (error) {
      chromiumError = error;
    }
  }
  try {
    const buffer = await generateSupplierBillPdfFallback(doc);
    if (buffer.subarray(0, 5).toString("utf8") !== "%PDF-") {
      throw new Error("Fallback renderer returned a non-PDF response");
    }
    return { buffer, engine: "svg-pdf" };
  } catch (fallbackError) {
    const detail = fallbackError instanceof Error ? fallbackError.message : String(fallbackError);
    const chromiumDetail = chromiumError instanceof Error ? `: ${chromiumError.message}` : "";
    throw new Error(`Supplier bill PDF generation unavailable (${detail})${chromiumDetail}`);
  }
}
