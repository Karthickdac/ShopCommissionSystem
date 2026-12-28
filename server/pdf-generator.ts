// Server-side PDF generation with correct Tamil shaping.
//
// Documents are built by shared/print-documents.ts and rendered by
// Chromium (Puppeteer). Chromium shapes Tamil properly (vowel-sign
// reordering, pulli, conjuncts) and embeds subsets of the bundled
// Noto Sans / Noto Sans Tamil fonts (server/print-fonts.ts) into the PDF,
// so files render identically on any device. No external font/CDN fetch:
// page content is fully self-contained, and request interception aborts
// any subresource load, so document data can never trigger SSRF.
import puppeteer, { type Browser } from "puppeteer";
import fs from "fs";
import os from "os";
import path from "path";
import {
  buildBillHtml, buildReportHtml, buildNetBalanceHtml, formatINR,
  type BillDocument, type PaperSize, type PrintShop, type ReportDocument,
} from "../shared/print-documents";
import { printFontCss } from "./print-fonts";

export type { BillDocument, ReportDocument, PrintShop };

/** Resolve a Chromium executable: env, Puppeteer's download, system, dev cache. */
export function resolveChromiumPath(): string | undefined {
  const candidates: Array<string | undefined> = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.CHROMIUM_PATH,
  ];
  try {
    candidates.push(puppeteer.executablePath());
  } catch { /* not downloaded */ }
  candidates.push(
    "/usr/bin/chromium", "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable",
  );
  // Dev machines with Playwright browsers installed (sample generation).
  const playwrightCache = path.join(os.homedir(), ".cache/ms-playwright");
  if (fs.existsSync(playwrightCache)) {
    for (const entry of fs.readdirSync(playwrightCache).sort().reverse()) {
      candidates.push(
        path.join(playwrightCache, entry, "chrome-linux64/chrome"),
        path.join(playwrightCache, entry, "chrome-linux/chrome"),
      );
    }
  }
  return candidates.find((p) => p && fs.existsSync(p));
}

let browserPromise: Promise<Browser> | null = null;

async function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = puppeteer.launch({
      executablePath: resolveChromiumPath(),
      headless: true,
      // Bounded: a wedged Chromium must fail over (supplier-bill PDF has a
      // serverless fallback) instead of hanging the request forever.
      timeout: 20_000,
      protocolTimeout: 30_000,
      args: [
        "--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage",
        "--disable-gpu", "--no-first-run", "--disable-extensions",
        "--font-render-hinting=none",
      ],
    }).catch((error) => {
      browserPromise = null;
      throw new Error(
        `Chromium unavailable for PDF generation (${error instanceof Error ? error.message : error}). ` +
        "Install Chromium and set PUPPETEER_EXECUTABLE_PATH, or use browser print (Save as PDF).",
      );
    });
  }
  const browser = await browserPromise;
  if (!browser.connected) {
    browserPromise = null;
    return getBrowser();
  }
  return browser;
}

async function renderPage(html: string) {
  const browser = await getBrowser();
  const page = await browser.newPage();
  // Self-contained documents only: block every subresource request.
  await page.setRequestInterception(true);
  page.on("request", (request) => {
    const url = request.url();
    if (url.startsWith("data:") || url === "about:blank") void request.continue();
    else void request.abort();
  });
  await page.setContent(html, { waitUntil: "load", timeout: 30_000 });
  await page.evaluate(async () => { await document.fonts.ready; });
  return page;
}

/** Render a print-document HTML string to a PDF buffer. */
export async function generateTamilPDF(
  htmlContent: string,
  _filename: string = "report.pdf",
  options: { paper?: PaperSize } = {},
): Promise<Buffer> {
  const page = await renderPage(htmlContent);
  try {
    const thermal = options.paper === "thermal80" || options.paper === "thermal58";
    if (thermal) {
      // Chromium ignores "@page size: 80mm auto" in print-to-PDF, so measure
      // the content and emit one continuous thermal page of that height.
      await page.emulateMediaType("print");
      const widthMm = options.paper === "thermal80" ? 80 : 58;
      await page.setViewport({ width: Math.round((widthMm / 25.4) * 96), height: 1200 });
      const heightPx = await page.evaluate(() => Math.ceil(document.body.scrollHeight));
      const heightMm = Math.max(60, (heightPx / 96) * 25.4 + 8);
      const pdf = await page.pdf({
        width: `${widthMm}mm`, height: `${heightMm}mm`,
        printBackground: true,
        margin: { top: "3mm", right: "3mm", bottom: "3mm", left: "3mm" },
      });
      return Buffer.from(pdf);
    }
    const pdf = await page.pdf({
      // @page size/margins/page-numbers in the document CSS win.
      preferCSSPageSize: true,
      printBackground: true,
      format: "A4" as const, landscape: options.paper === "A4-landscape",
    });
    return Buffer.from(pdf);
  } finally {
    await page.close().catch(() => undefined);
  }
}

/** Screenshot a print-document HTML string (WhatsApp bill image). */
export async function renderHtmlToImage(
  htmlContent: string,
  options: { width?: number } = {},
): Promise<Buffer> {
  const page = await renderPage(htmlContent);
  try {
    const width = options.width ?? 760;
    await page.setViewport({ width, height: 900, deviceScaleFactor: 2 });
    const height = await page.evaluate(() => Math.ceil(document.body.scrollHeight));
    await page.setViewport({ width, height: Math.max(height, 200), deviceScaleFactor: 2 });
    const image = await page.screenshot({ type: "jpeg", quality: 92, fullPage: true });
    return Buffer.from(image);
  } finally {
    await page.close().catch(() => undefined);
  }
}

export const createReportHTML = (doc: ReportDocument) => buildReportHtml(doc, printFontCss());
export const createBillHTML = (doc: BillDocument) => buildBillHtml(doc, printFontCss());

export async function generateReportPDF(doc: ReportDocument): Promise<Buffer> {
  return generateTamilPDF(createReportHTML(doc), "report.pdf", {
    paper: doc.paper ?? (doc.headers.length > 6 ? "A4-landscape" : "A4"),
  });
}

export async function generateBillPDF(doc: BillDocument): Promise<Buffer> {
  return generateTamilPDF(createBillHTML(doc), "bill.pdf", { paper: doc.paper ?? "thermal80" });
}

// --- Back-compat report shapes used by /api/generate-tamil-pdf ------------

const shopOf = (data: any): PrintShop => data?.shop ?? {};
const dateTimeOf = () => new Date().toLocaleString("en-IN", {
  day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
});

export const createNetBalanceReportHTML = (data: any): string => {
  // Older Crystal Reports format: grouped by place, SNo | விபரம் | பற்று | வரவு,
  // group subtotals, C/o + B/f, Grand Total (shared/print-documents.ts).
  const customers: any[] = (data?.customers ?? []).map((c: any) => ({
    id: c.id, name: c.name, englishName: c.englishName,
    mobile: c.mobile, address: c.address,
    placeEnglish: c.placeEnglish ?? c.place ?? c.placeName,
    placeTamil: c.placeTamil,
    balance: Number(c.balance ?? c.currentBalance ?? 0),
  }));
  const asOn = data?.asOn || new Date().toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: "numeric",
  }).replace(/\s+/g, "/");
  return buildNetBalanceHtml({ shop: shopOf(data), asOn, customers, lang: data?.lang }, printFontCss());
};

export const createCustomerWiseSalesReportHTML = (data: any): string => {
  const groups: any[] = data?.data ?? [];
  const rows: Array<Array<string | number>> = [];
  for (const group of groups) {
    for (const sale of group.sales ?? []) {
      rows.push([
        group.customer?.name ?? group.customerName ?? "",
        sale.billNo ?? "", sale.saleDate ?? sale.date ?? "",
        sale.product?.tamilName ?? sale.product?.englishName ?? sale.productName ?? "",
        Number(sale.quantity ?? 0), Number(sale.price ?? 0), Number(sale.total ?? 0),
      ]);
    }
    rows.push([`${group.customer?.name ?? group.customerName ?? ""} — Subtotal`, "", "", "", "", "", Number(group.totalAmount ?? 0)]);
  }
  return createReportHTML({
    shop: shopOf(data),
    titleEn: data?.title || "Customer Wise Sales Report",
    titleTa: "வாடிக்கையாளர் வாரியான விற்பனை அறிக்கை",
    period: data?.dateRange || undefined,
    headers: ["Customer / வாடிக்கையாளர்", "Bill No", "Date", "Product / பொருள்", "Quantity (kg)", "Rate", "Amount"],
    rows,
    lang: data?.lang,
    summaryLines: data?.summary ? [
      `Total Customers: ${data.summary.totalCustomers ?? groups.length}`,
      `Total Sales: ${data.summary.totalSales ?? ""}`,
      `Total Amount / மொத்த தொகை: ${formatINR(data.summary.totalAmount ?? 0)}`,
    ] : undefined,
  });
};

const itemAmount = (i: any): number => {
  const total = i.total ?? i.amount;
  return total === undefined || total === null
    ? (Number(i.quantity ?? i.qty) || 0) * (Number(i.price ?? i.rate) || 0)
    : Number(total) || 0;
};

export const createSupplierBillHTML = (data: any): string => {
  const items: any[] = data?.items ?? [];
  const gross = items.reduce((sum, i) => sum + itemAmount(i), 0);
  const commissionPercent = Number(data?.commissionPercent ?? 0);
  const commission = Number(data?.commission ?? (gross * commissionPercent) / 100);
  const charges = [
    { labelEn: "Commission", labelTa: "கமிஷன்", detail: commissionPercent ? `${commissionPercent}%` : undefined, amount: commission, deduction: true },
    { labelEn: "Market Fee", labelTa: "சந்தை கட்டணம்", amount: Number(data?.marketFee ?? 0), deduction: true },
    { labelEn: "Transport", labelTa: "போக்குவரத்து", amount: Number(data?.transport ?? 0), deduction: true },
    { labelEn: "Ice Charges", labelTa: "பனிக்கட்டி கட்டணம்", amount: Number(data?.iceCharges ?? 0), deduction: true },
    { labelEn: "Box Charges", labelTa: "பெட்டி கட்டணம்", amount: Number(data?.boxCharges ?? 0), deduction: true },
    { labelEn: "Other Charges", labelTa: "மற்ற செலவுகள்", amount: Number(data?.otherCharges ?? 0), deduction: true },
  ].filter((c) => c.amount !== 0);
  const net = Number(data?.netAmount ?? gross - charges.reduce((s, c) => s + c.amount, 0));
  return createBillHTML({
    shop: shopOf(data),
    titleEn: "Supplier Bill",
    titleTa: "சப்ளையர் பில்",
    billNo: data?.billNo,
    dateTime: data?.date ?? dateTimeOf(),
    partyLabelEn: "Supplier", partyLabelTa: "சப்ளையர்",
    partyName: data?.supplierName ?? data?.partyName,
    partySub: data?.supplierMobile ?? data?.mobile,
    items: items.map((i) => ({
      name: i.tamilName || i.product?.tamilName || i.name || i.product?.englishName || i.englishName || "Item",
      nameSub: i.englishName || i.product?.englishName,
      qty: i.quantity ?? i.qty, unit: i.unit || i.product?.unit || "kg",
      rate: i.price ?? i.rate, amount: itemAmount(i),
    })),
    charges,
    summary: [
      { labelEn: "Gross Amount", labelTa: "மொத்த தொகை", amount: gross },
      { labelEn: "Net Payable", labelTa: "செலுத்த வேண்டிய தொகை", amount: net, bold: true },
    ],
    amountInWordsFor: net,
    paper: "A4",
  });
};
