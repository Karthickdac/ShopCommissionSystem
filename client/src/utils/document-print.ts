// Client print/PDF entry points. All documents come from
// shared/print-documents.ts so browser print, server PDF and WhatsApp
// images share one format and one Tamil font registration (bundled
// Noto Sans + Noto Sans Tamil served from /fonts — no Google Fonts,
// no transliteration, correct Tamil shaping by the browser).
import {
  buildBillHtml, buildReportHtml, buildNetBalanceHtml, fontFaceCss,
  type BillDocument, type PrintShop, type ReportDocument, type NetBalanceDocument, type PrintLang,
} from "@shared/print-documents";
export type { PrintLang };
export { localizeLabel, localizeText } from "@shared/print-documents";

/** Explicit print/PDF language choice (English / தமிழ்). */
export type PrintChoiceLang = "en" | "ta";
export const PRINT_LANG_KEY = "sandhaibook-print-language";
export const PRINT_LANG_EVENT = "sandhaibook-print-language-change";
/**
 * Chosen print/PDF language: the remembered per-user choice when set,
 * otherwise the current app EN/தமிழ் toggle. WhatsApp bills are
 * bilingual on the server and never use this.
 */
export function currentPrintLang(): PrintChoiceLang {
  try {
    const saved = localStorage.getItem(PRINT_LANG_KEY);
    if (saved === "en" || saved === "ta") return saved;
    return localStorage.getItem("app-language") === "ta" ? "ta" : "en";
  } catch { return "en"; }
}
export function setPrintLang(lang: PrintChoiceLang): void {
  try { localStorage.setItem(PRINT_LANG_KEY, lang); } catch { /* private mode */ }
  try { window.dispatchEvent(new Event(PRINT_LANG_EVENT)); } catch { /* SSR/tests */ }
}
// The explicit choice always wins for print/PDF, even if a caller built
// the document bilingual or in the app-toggle language.
const withLang = <T extends { lang?: PrintLang }>(doc: T): T =>
  ({ ...doc, lang: currentPrintLang() });

export type { BillDocument, PrintShop, ReportDocument, NetBalanceDocument };
export { buildNetBalanceGroups, netBalanceDetail, formatIndian } from "@shared/print-documents";
export { formatINR, formatQty, amountInWords } from "@shared/print-documents";

const clientFontCss = () => fontFaceCss((file) => `/fonts/${file}`);

export const billPrintHtml = (doc: BillDocument) => buildBillHtml(withLang(doc), clientFontCss());
export const reportPrintHtml = (doc: ReportDocument) => buildReportHtml(withLang(doc), clientFontCss());

/** Open a print window with a complete document and print once fonts load. */
export function openPrintDocument(html: string): boolean {
  const printWindow = window.open("", "_blank");
  if (!printWindow) {
    // Popup blocked (common after async PDF fallback): print via a
    // hidden same-page iframe instead of failing with an error toast.
    const iframe = document.createElement("iframe");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) { iframe.remove(); return false; }
    doc.open(); doc.write(html); doc.close();
    const win = iframe.contentWindow;
    const doPrint = () => { win.focus(); win.print(); setTimeout(() => iframe.remove(), 60_000); };
    if (doc.fonts?.ready) void doc.fonts.ready.then(() => setTimeout(doPrint, 50));
    else setTimeout(doPrint, 300);
    return true;
  }
  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
  const print = () => {
    printWindow.focus();
    printWindow.print();
  };
  // Wait for the bundled Tamil font so the first print isn't tofu/fallback.
  if (printWindow.document.fonts?.ready) {
    void printWindow.document.fonts.ready.then(() => setTimeout(print, 50));
  } else {
    setTimeout(print, 300);
  }
  return true;
}

export const printBillDocument = (doc: BillDocument) => openPrintDocument(billPrintHtml(doc));
export const printReportDocument = (doc: ReportDocument) => openPrintDocument(reportPrintHtml(doc));
export const netBalancePrintHtml = (doc: NetBalanceDocument) => buildNetBalanceHtml(withLang(doc), clientFontCss());
export const printNetBalanceDocument = (doc: NetBalanceDocument) => openPrintDocument(netBalancePrintHtml(doc));

/** Net Balance PDF (older grouped format); print-dialog fallback on Vercel. */
export async function downloadNetBalancePDF(doc: NetBalanceDocument): Promise<boolean> {
  const safeName = `Net_Balance_as_on_-_${doc.asOn.replace(/\//g, "_")}.pdf`;
  try {
    const response = await fetch("/api/generate-tamil-pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        reportType: "net-balance",
        data: { customers: doc.customers, asOn: doc.asOn, lang: withLang(doc).lang },
        filename: safeName,
      }),
    });
    if (!response.ok) throw new Error(`PDF service returned ${response.status}`);
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = safeName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return true;
  } catch (error) {
    console.warn("Server PDF unavailable, opening print dialog instead:", error);
    if (!printNetBalanceDocument(doc)) throw error;
    return true;
  }
}

export interface ReportPdfOptions {
  dateRange?: { startDate: string; endDate: string };
  showTotal?: boolean;
  totalLabel?: string;
  totalValue?: string;
  shopInfo?: PrintShop | null;
  titleTa?: string;
  subtitle?: string;
  subtitleTa?: string;
  summaryLines?: string[];
  summaryLinesTa?: string[];
  footerNote?: string;
  footerNoteTa?: string;
  lang?: PrintLang;
  columnWidths?: number[];
}

/**
 * Download a report as a real PDF (server Chromium, embedded Tamil font).
 * Rows are objects keyed by header (existing report-page shape) or arrays.
 * If the server cannot render (no Chromium on host), falls back to the
 * browser print dialog with the identical document — "Save as PDF" there
 * also embeds the Tamil font. Tamil text is never transliterated.
 */
export async function generateReportPDF(
  data: Array<Record<string, unknown>> | Array<Array<string | number>>,
  filename: string,
  headers: string[],
  title: string,
  options: ReportPdfOptions = {},
): Promise<boolean> {
  // Empty report still prints/downloads with headers + "No records".
  const rows = (data as any[]).map((row) =>
    Array.isArray(row) ? row : headers.map((h) => row[h] ?? ""));
  const period = options.dateRange
    ? `${options.dateRange.startDate} to ${options.dateRange.endDate}` : undefined;
  const totalsRow = options.showTotal && options.totalValue
    ? headers.length <= 1
      ? [options.totalValue]
      : [...Array(headers.length - 2).fill(""), options.totalLabel || "Total", options.totalValue]
    : undefined;
  const doc: ReportDocument = {
    shop: options.shopInfo ?? {},
    titleEn: title,
    titleTa: options.titleTa,
    subtitle: options.subtitle,
    period,
    headers,
    rows,
    totalsRow,
    subtitleTa: options.subtitleTa,
    summaryLines: options.summaryLines,
    summaryLinesTa: options.summaryLinesTa,
    footerNote: options.footerNote,
    footerNoteTa: options.footerNoteTa,
    lang: currentPrintLang(),
    columnWidths: options.columnWidths,
  };
  const safeName = `${filename.replace(/[^a-zA-Z0-9._-]/g, "_")}_${new Date().toISOString().split("T")[0]}.pdf`;
  try {
    const response = await fetch("/api/generate-tamil-pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ reportType: "report", report: doc, filename: safeName }),
    });
    if (!response.ok) throw new Error(`PDF service returned ${response.status}`);
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = safeName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return true;
  } catch (error) {
    console.warn("Server PDF unavailable, opening print dialog instead:", error);
    // Shop header for the fallback: fetch the real shop if caller didn't pass it.
    if (!options.shopInfo) {
      try {
        const shopResponse = await fetch("/api/current-shop", { credentials: "include" });
        if (shopResponse.ok) doc.shop = await shopResponse.json();
      } catch { /* header falls back to generic name */ }
    }
    if (!openPrintDocument(reportPrintHtml(doc))) throw error;
    return true;
  }
}

/** Supplier/commission (purchase) bill document from plain fields. */
export function supplierBillDocument(input: {
  shop: PrintShop;
  billNo?: string;
  dateTime: string;
  partyName: string;
  partySub?: string;
  items: BillDocument["items"];
  stockItems?: BillDocument["stockItems"];
  gross: number;
  commissionPercent: number;
  commission: number;
  marketFee: number;
  transport: number;
  iceCharges: number;
  boxCharges: number;
  otherCharges?: number;
  paid?: number;
  outstanding?: number;
}): BillDocument {
  const charges = [
    { labelEn: "Commission", labelTa: "கமிஷன்", detail: input.commissionPercent ? `${input.commissionPercent}%` : undefined, amount: input.commission, deduction: true },
    { labelEn: "Market Fee", labelTa: "சந்தை கட்டணம்", amount: input.marketFee, deduction: true },
    { labelEn: "Transport", labelTa: "போக்குவரத்து", amount: input.transport, deduction: true },
    { labelEn: "Ice Charges", labelTa: "பனிக்கட்டி கட்டணம்", amount: input.iceCharges, deduction: true },
    { labelEn: "Box Charges", labelTa: "பெட்டி கட்டணம்", amount: input.boxCharges, deduction: true },
    { labelEn: "Other Charges", labelTa: "மற்ற செலவுகள்", amount: input.otherCharges ?? 0, deduction: true },
  ].filter((c) => c.amount !== 0);
  const totalCharges = charges.reduce((sum, c) => sum + c.amount, 0);
  const net = input.gross - totalCharges;
  return {
    shop: input.shop,
    titleEn: "Supplier Bill",
    titleTa: "சப்ளையர் பில்",
    billNo: input.billNo,
    dateTime: input.dateTime,
    partyLabelEn: "Supplier",
    partyLabelTa: "சப்ளையர்",
    partyName: input.partyName,
    partySub: input.partySub,
    items: input.items,
    stockItems: input.stockItems,
    charges,
    summary: [
      { labelEn: "Gross Amount", labelTa: "மொத்த தொகை", amount: input.gross },
      { labelEn: "Less: Total Charges", labelTa: "கழித்தல்: மொத்த கட்டணம்", amount: totalCharges, deduction: true },
      { labelEn: "Net Payable", labelTa: "நிகர செலுத்த வேண்டிய தொகை", amount: net, bold: true },
      ...(input.paid !== undefined
        ? [{ labelEn: "Paid Amount", labelTa: "செலுத்திய தொகை", amount: input.paid }] : []),
      ...(input.outstanding !== undefined
        ? [input.outstanding < 0
            ? { labelEn: "Excess / Advance", labelTa: "அதிகம் / முன்பணம்", amount: Math.abs(input.outstanding), bold: true }
            : { labelEn: "Outstanding Balance", labelTa: "நிலுவை தொகை", amount: input.outstanding, bold: true }] : []),
    ],
    amountInWordsFor: Math.abs(net),
    signatureLabelEn: "Supplier Signature", signatureLabelTa: "சப்ளையர் கையொப்பம்",
    paper: "A4",
  };
}

/** Download a bill as a server-rendered PDF; print-dialog fallback. */
export async function downloadBillPDF(doc: BillDocument, filename: string): Promise<boolean> {
  const safeName = `${filename.replace(/[^a-zA-Z0-9._-]/g, "_")}.pdf`;
  try {
    const response = await fetch("/api/generate-tamil-pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ reportType: "bill", bill: withLang(doc), filename: safeName }),
    });
    if (!response.ok) throw new Error(`PDF service returned ${response.status}`);
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = safeName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return true;
  } catch (error) {
    console.warn("Server bill PDF unavailable, opening print dialog instead:", error);
    if (!printBillDocument(doc)) throw error;
    return true;
  }
}

/** Collection receipt (80mm thermal). */
export function collectionReceiptDocument(input: {
  shop: PrintShop; receiptNo?: string; dateTime: string;
  customerName: string; customerSub?: string;
  amount: number; method?: string; balanceAfter?: number; notes?: string;
}): BillDocument {
  return {
    shop: input.shop,
    titleEn: "Collection Receipt",
    titleTa: "வசூல் ரசீது",
    billNo: input.receiptNo,
    dateTime: input.dateTime,
    partyLabelEn: "Received From",
    partyLabelTa: "பெறப்பட்டது",
    partyName: input.customerName,
    partySub: input.customerSub,
    summary: [
      { labelEn: "Amount Received", labelTa: "பெற்ற தொகை", detail: input.method, amount: input.amount, bold: true },
      ...(input.balanceAfter !== undefined
        ? [{ labelEn: "Balance After Collection", labelTa: "வசூலுக்கு பின் பாக்கி", amount: input.balanceAfter }] : []),
    ],
    amountInWordsFor: Math.abs(input.amount),
    footerNote: input.notes,
    signatureLabelEn: "Received By", signatureLabelTa: "பெற்றவர் கையொப்பம்",
    paper: "thermal80",
  };
}

/** Supplier payment receipt (80mm thermal). */
export function supplierPaymentReceiptDocument(input: {
  shop: PrintShop; receiptNo?: string; dateTime: string;
  supplierName: string; supplierSub?: string;
  amount: number; method?: string; outstandingAfter?: number; notes?: string;
}): BillDocument {
  return {
    shop: input.shop,
    titleEn: "Supplier Payment Receipt",
    titleTa: "சப்ளையர் பணம் ரசீது",
    billNo: input.receiptNo,
    dateTime: input.dateTime,
    partyLabelEn: "Paid To",
    partyLabelTa: "செலுத்தப்பட்டது",
    partyName: input.supplierName,
    partySub: input.supplierSub,
    summary: [
      { labelEn: "Amount Paid", labelTa: "செலுத்திய தொகை", detail: input.method, amount: input.amount, bold: true },
      ...(input.outstandingAfter !== undefined
        ? [{ labelEn: "Outstanding After Payment", labelTa: "பணம் செலுத்திய பின் நிலுவை", amount: input.outstandingAfter }] : []),
    ],
    amountInWordsFor: Math.abs(input.amount),
    footerNote: input.notes,
    paper: "thermal80",
  };
}
