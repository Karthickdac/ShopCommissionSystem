// WhatsApp bill image/PDF generation.
//
// Primary path: Chromium screenshot of the shared bill document
// (shared/print-documents.ts) — correct Tamil shaping, real shop header,
// every item (the old SVG version silently capped at 6 items, hardcoded
// the shop name, and interpolated names unescaped into SVG).
// Fallback (no Chromium on host, or BILL_IMAGE_ENGINE=svg): sharp/librsvg
// rendering an SVG whose <style> embeds the bundled Noto fonts as data
// URIs; Pango shapes Tamil when the font is available. Both paths are
// visually verified with Tamil samples (scripts/generate-pdf-samples.ts).
import sharp from "sharp";
import { brandMarkGroup } from "../shared/brand-mark";
import { objectStorageService } from "./objectStorage";
import { createBillHTML, generateBillPDF, renderHtmlToImage } from "./pdf-generator";
import { ensureRasterFonts, printFontDataUris } from "./print-fonts";
import {
  escapeHtml, formatINR, formatQty, FONT_FAMILY,
  type BillDocument, type PrintShop, safeLogoSrc, letterheadNames,
} from "../shared/print-documents";

export interface BillImageData {
  customer: any;
  billItems: any[];
  total: number;
  billNo: string;
  date: string;
  previousBalance?: number;
  currentBalance?: number;
  todayCollections?: number;
  shop?: PrintShop & { phone?: string };
}

const num = (v: unknown) => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
};

export function billDocumentFromData(data: BillImageData): BillDocument {
  const previousBalance = num(data.previousBalance);
  const todayCollections = num(data.todayCollections);
  const currentBalance = data.currentBalance !== undefined
    ? num(data.currentBalance)
    : previousBalance + num(data.total) - todayCollections;
  const summary = [
    ...(previousBalance !== 0
      ? [{ labelEn: "Previous Balance", labelTa: "முன் பாக்கி", amount: previousBalance }] : []),
    { labelEn: "Bill Amount", labelTa: "பில் தொகை", amount: num(data.total) },
    ...(todayCollections !== 0
      ? [{ labelEn: "Today's Collection", labelTa: "இன்றைய வசூல்", amount: todayCollections, deduction: true }] : []),
    { labelEn: "Total Balance", labelTa: "மொத்த பாக்கி", amount: currentBalance, bold: true },
  ];
  return {
    shop: data.shop ?? {},
    titleEn: "Sales Bill",
    titleTa: "விற்பனை பில்",
    billNo: data.billNo,
    dateTime: data.date,
    partyLabelEn: "Customer",
    partyLabelTa: "வாடிக்கையாளர்",
    partyName: data.customer?.name ?? data.customer?.englishName ?? "Customer",
    partySub: [data.customer?.englishName !== data.customer?.name ? data.customer?.englishName : "",
      data.customer?.mobile].filter(Boolean).join(" • ") || undefined,
    // Every item, nested or flat shape; empty-string names fall through,
    // real unit kept, missing amount derived qty×rate.
    items: (data.billItems ?? []).map((item) => {
      const name = item.product?.tamilName || item.tamilName
        || item.product?.englishName || item.englishName || item.name || "Item";
      const nameSub = item.product?.englishName || item.englishName;
      const qty = item.quantity ?? item.qty;
      const rate = item.price ?? item.rate;
      const amount = item.total ?? item.amount
        ?? (Number(qty) || 0) * (Number(rate) || 0);
      return {
        name,
        nameSub: nameSub && nameSub !== name ? nameSub : undefined,
        qty, unit: item.product?.unit || item.unit || "kg", rate, amount,
      };
    }),
    summary,
    amountInWordsFor: Math.abs(currentBalance),
    paper: "A4",
  };
}

export class BillImageService {
  /** Bill image bytes (JPEG) for WhatsApp media / samples. */
  async generateBillImageBuffer(data: BillImageData): Promise<Buffer> {
    if (process.env.BILL_IMAGE_ENGINE !== "svg") {
      try {
        // A4 document at 760px wide reads well in WhatsApp; thermal CSS
        // would be too narrow for a phone image.
        return await renderHtmlToImage(createBillHTML(billDocumentFromData(data)), { width: 760 });
      } catch (error) {
        console.warn("[bill-image] Chromium render failed, using SVG fallback:", error);
      }
    }
    return this.generateSvgBillImage(data);
  }

  /** Bill PDF bytes (A4, embedded Tamil font) for WhatsApp document media. */
  async generateBillPdfBuffer(data: BillImageData): Promise<Buffer> {
    return generateBillPDF(billDocumentFromData(data));
  }

  /** Generate + upload the bill image; returns the public URL. */
  async generateBillImage(data: BillImageData): Promise<string> {
    const buffer = await this.generateBillImageBuffer(data);
    return objectStorageService.uploadBillImage(buffer, data.billNo);
  }

  /** sharp/librsvg fallback with the bundled fonts embedded in the SVG. */
  async generateSvgBillImage(data: BillImageData): Promise<Buffer> {
    if (!ensureRasterFonts()) {
      throw new Error("Bundled print fonts could not be registered, so the bill image cannot be generated");
    }
    return sharp(Buffer.from(buildSvgBillImage(data), "utf-8")).jpeg({ quality: 92 }).toBuffer();
  }
}

/**
 * SVG bill (fallback engine). Exported for completeness tests: every item
 * row (name + English sub-name), qty/unit, rate, amount and every summary
 * line render, and the canvas height grows with the item count — long
 * Tamil names are width-capped with textLength instead of overlapping
 * the qty column or being clipped.
 */
export function buildSvgBillImage(data: BillImageData): string {
    const doc = billDocumentFromData(data);
    const uris = printFontDataUris();
    const fontCss = Object.entries(uris).map(([file, uri]) => {
      const family = file.includes("Tamil") ? "Noto Sans Tamil" : "Noto Sans";
      const weight = file.includes("Bold") ? 700 : 400;
      return `@font-face{font-family:'${family}';src:url('${uri}') format('truetype');font-weight:${weight};}`;
    }).join("");
    const width = 800;
    const items = doc.items ?? [];
    const hasSub = items.some((i) => i.nameSub);
    const rowH = hasSub ? 48 : 34;
    const headerH = 210;
    const itemsY = headerH + 100; // room for party name + sub line above the rule
    const summaryY = itemsY + items.length * rowH + 24;
    const height = summaryY + doc.summary.length * 36 + 110;
    const shop = doc.shop;
    const phones = (Array.isArray(shop.phone) ? shop.phone : shop.phone ? [shop.phone] : []).join(" / ");
    const text = (x: number, y: number, content: string, size: number, weight = 400, anchor = "start", fill = "#0f172a", maxWidth?: number) => {
      // Rough advance estimate; only cap when the text would overflow.
      const est = content.length * size * 0.62;
      const cap = maxWidth && est > maxWidth
        ? ` textLength="${maxWidth}" lengthAdjust="spacingAndGlyphs"` : "";
      return `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${fill}"${cap}>${escapeHtml(content)}</text>`;
    };
    const itemRows = items.map((item, i) => {
      const y = itemsY + i * rowH + 22;
      return [
        text(36, y, item.name, 21, 400, "start", "#0f172a", 400),
        ...(item.nameSub ? [text(36, y + 20, item.nameSub, 16, 400, "start", "#64748b", 400)] : []),
        text(470, y, `${formatQty(item.qty)} ${item.unit || "kg"}`, 20, 400, "end"),
        text(610, y, formatINR(item.rate ?? 0), 20, 400, "end"),
        text(764, y, formatINR(item.amount), 20, 700, "end"),
        `<line x1="24" y1="${itemsY + (i + 1) * rowH - 6}" x2="776" y2="${itemsY + (i + 1) * rowH - 6}" stroke="#e2e8f0"/>`,
      ].join("");
    }).join("");
    const summaryRows = doc.summary.map((line, i) => {
      const y = summaryY + i * 36 + 24;
      const label = `${line.labelEn}${line.labelTa ? ` / ${line.labelTa}` : ""}`;
      const amount = `${line.deduction && num(line.amount) > 0 ? "-" : ""}${formatINR(line.amount)}`;
      return text(36, y, label, line.bold ? 24 : 21, line.bold ? 700 : 400, "start", line.bold ? "#0b1f3a" : "#0f172a", 520)
        + text(764, y, amount, line.bold ? 24 : 21, 700, "end", line.deduction ? "#b91c1c" : "#0f172a");
    }).join("");
    return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <style>${fontCss} text{font-family:${FONT_FAMILY};}</style>
      <rect width="${width}" height="${height}" fill="white"/>
      <rect x="12" y="12" width="${width - 24}" height="${height - 24}" fill="none" stroke="#0b1f3a" stroke-width="3" rx="10"/>
      ${safeLogoSrc(shop.logoUrl) ? `<image href="${escapeHtml(safeLogoSrc(shop.logoUrl)!)}" x="28" y="24" width="110" height="80" preserveAspectRatio="xMidYMid meet"/>` : ""}
      ${(() => { const n = letterheadNames(shop); return text(width / 2, 58, n.primary, 36, 800, "middle", "#0b1f3a", 720)
        + (n.branch ? text(width / 2, 90, n.branch, 21, 600, "middle", "#475569", 720) : "")
        + (n.tamilSub ? text(width / 2, n.branch ? 116 : 90, n.tamilSub, 20, 600, "middle", "#475569", 720) : ""); })()}
      ${shop.address ? text(width / 2, 140, shop.address, 18, 400, "middle", "#475569", 720) : ""}
      ${phones ? text(width / 2, 164, `Ph: ${phones}`, 18, 400, "middle", "#475569") : ""}
      ${text(width / 2, 188, `${doc.titleEn} / ${doc.titleTa ?? ""}`, 26, 700, "middle", "#0d9488")}
      ${text(36, headerH + 24, `Bill No: ${doc.billNo ?? ""}`, 20, 700)}
      ${text(764, headerH + 24, doc.dateTime, 20, 400, "end")}
      ${text(36, headerH + 52, `${doc.partyLabelEn}: ${doc.partyName ?? ""}`, 23, 700, "start", "#0b1f3a", 720)}
      ${doc.partySub ? text(36, headerH + 76, doc.partySub, 17, 400, "start", "#475569", 720) : ""}
      <rect x="24" y="${itemsY - 8}" width="${width - 48}" height="4" fill="#0b1f3a"/>
      ${itemRows}
      <rect x="24" y="${summaryY - 6}" width="${width - 48}" height="3" fill="#0d9488"/>
      ${summaryRows}
      ${text(width / 2, height - 44, "Thank You! / நன்றி!", 24, 700, "middle", "#0d9488")}
      ${brandMarkGroup(width / 2 - 106, height - 40, 22)}${text(width / 2 + 14, height - 22, "Powered by SandhaiBook", 15, 400, "middle", "#94a3b8")}
    </svg>`;
}

export const billImageService = new BillImageService();
