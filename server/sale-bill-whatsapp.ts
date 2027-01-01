// Sale / consolidated bill WhatsApp PDF: letterhead document + summary
// caption. Item details live ONLY in the attached PDF — the WhatsApp
// caption carries bill no, date, customer and balances (plus the payment
// link block appended by the caller). PDF rendering reuses the supplier
// bill engine (Chromium when available, serverless SVG/JPEG PDF on
// Vercel); if it cannot produce a PDF it throws and nothing is sent as
// text.
import { createHash } from "crypto";
import type { BillDocument, PrintShop } from "../shared/print-documents";
import { cleanMoney } from "../shared/number-format";
import { generateSupplierBillPdf } from "./supplier-bill-whatsapp";

export type SaleBillLang = "en" | "ta";

const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
};

export interface SaleBillLine {
  nameEn: string;
  nameTa: string;
  quantity: number;
  unit: string;
  price: number;
  total: number;
}

/** Normalise nested (product) and flat (legacy) bill item shapes. */
export function saleBillLines(billData: any): SaleBillLine[] {
  return (billData?.billItems ?? []).map((item: any) => {
    const quantity = num(item.quantity ?? item.qty);
    const price = num(item.price ?? item.rate);
    const total = item.total ?? item.amount;
    return {
      nameEn: item.product?.englishName || item.englishName || item.name
        || item.product?.tamilName || item.tamilName || "Item",
      nameTa: item.product?.tamilName || item.tamilName
        || item.product?.englishName || item.englishName || item.name || "பொருள்",
      quantity,
      unit: item.product?.unit || item.unit || "kg",
      price,
      total: total === undefined || total === null ? quantity * price : num(total),
    };
  });
}

export function saleBillTotals(billData: any) {
  const lines = saleBillLines(billData);
  const total = billData?.total === undefined || billData?.total === null
    ? lines.reduce((s, l) => s + l.total, 0)
    : num(billData.total);
  const previousBalance = num(billData?.previousBalance);
  const totalCollected = num(billData?.totalCollected);
  return {
    lines, total, previousBalance, totalCollected,
    currentBalance: previousBalance + total - totalCollected,
  };
}

/** dd/mm/yyyy in IST from a date/timestamp/string; today when absent. */
export function saleBillDateLabel(value: unknown): string {
  if (typeof value === "string" && /^\d{2}\/\d{2}\/\d{4}$/.test(value)) return value;
  const d = value ? new Date(value as any) : new Date();
  const date = isNaN(d.getTime()) ? new Date() : d;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", day: "2-digit", month: "2-digit", year: "numeric",
  }).format(date);
}

export function buildSaleBillDocument(args: {
  billData: any;
  shop: PrintShop;
  lang: SaleBillLang;
  consolidated?: boolean;
}): BillDocument {
  const { billData, shop, lang } = args;
  const t = saleBillTotals(billData);
  const customer = billData.customer ?? {};
  const customerName = lang === "ta"
    ? customer.name || customer.englishName || "வாடிக்கையாளர்"
    : customer.englishName || customer.name || "Customer";
  const summary = [
    { labelEn: "Bill Amount", labelTa: "பில் தொகை", amount: t.total, bold: true },
    { labelEn: "Previous Balance", labelTa: "முந்தைய இருப்பு", amount: t.previousBalance },
    ...(t.totalCollected
      ? [{ labelEn: "Collected", labelTa: "பெற்ற தொகை", amount: t.totalCollected, deduction: true }]
      : []),
    { labelEn: "Current Balance", labelTa: "தற்போதைய இருப்பு", amount: t.currentBalance, bold: true },
  ];
  return {
    shop,
    titleEn: args.consolidated ? "Consolidated Bill" : "Sales Bill",
    titleTa: args.consolidated ? "ஒருங்கிணைந்த பில்" : "விற்பனை பில்",
    billNo: billData.billNo || undefined,
    dateTime: saleBillDateLabel(billData.date || billData.saleDate),
    partyLabelEn: "Customer",
    partyLabelTa: "வாடிக்கையாளர்",
    partyName: customerName,
    partySub: [customer.address, customer.mobile].filter(Boolean).join(" • ") || undefined,
    items: t.lines.map((l) => ({
      name: lang === "ta" ? l.nameTa : l.nameEn,
      qty: l.quantity, unit: l.unit, rate: l.price, amount: l.total,
    })),
    summary,
    amountInWordsFor: Math.abs(t.total),
    signatureLabelEn: "Customer Signature",
    signatureLabelTa: "வாடிக்கையாளர் கையொப்பம்",
    paper: "A4",
    lang,
  };
}

/** Summary-only WhatsApp caption; item details are in the attached PDF. */
export function buildSaleBillCaption(args: {
  billData: any;
  shopName: string;
  lang: SaleBillLang;
  consolidated?: boolean;
}): string {
  const { billData, lang } = args;
  const t = saleBillTotals(billData);
  const customer = billData.customer ?? {};
  const money = (v: number) => `₹${cleanMoney(v)}`;
  const date = saleBillDateLabel(billData.date || billData.saleDate);
  if (lang === "ta") {
    return [
      `*${args.shopName}*`,
      `🧾 *${args.consolidated ? "ஒருங்கிணைந்த பில்" : "பில் உறுதிப்படுத்தல்"}*`,
      `அன்புள்ள *${customer.name || customer.englishName || "வாடிக்கையாளர்"}*,`,
      `பில் எண்: ${billData.billNo || "N/A"} | தேதி: ${date}`,
      `பில் தொகை: ${money(t.total)}`,
      `முந்தைய இருப்பு: ${money(t.previousBalance)}`,
      ...(t.totalCollected ? [`பெற்ற தொகை: ${money(t.totalCollected)}`] : []),
      `தற்போதைய இருப்பு: ${money(t.currentBalance)}`,
      "பொருள் விவரங்களுடன் பில் PDF இணைக்கப்பட்டுள்ளது.",
      "நன்றி!",
    ].join("\n");
  }
  return [
    `*${args.shopName}*`,
    `🧾 *${args.consolidated ? "Consolidated Bill" : "Bill Confirmation"}*`,
    `Dear *${customer.englishName || customer.name || "Customer"}*,`,
    `Bill No: ${billData.billNo || "N/A"} | Date: ${date}`,
    `Bill Amount: ${money(t.total)}`,
    `Previous Balance: ${money(t.previousBalance)}`,
    ...(t.totalCollected ? [`Collected: ${money(t.totalCollected)}`] : []),
    `Current Balance: ${money(t.currentBalance)}`,
    "Bill PDF with item details attached.",
    "Thank you!",
  ].join("\n");
}

export function saleBillPdfFilename(billData: any): string {
  const safe = String(billData?.billNo || "bill").replace(/[^a-zA-Z0-9._-]+/g, "_");
  const [d, m, y] = saleBillDateLabel(billData?.date || billData?.saleDate).split("/");
  return `bill-${safe}-${y}-${m}-${d}.pdf`;
}

/** Stable dedupe: same bill version within the window sends once. */
export function saleBillDedupeKey(args: {
  shopId: number; activity: string; billData: any; lang: SaleBillLang; mobile: string;
}): string {
  const t = saleBillTotals(args.billData);
  return createHash("sha256").update([
    args.shopId, args.activity, args.billData?.billNo || "", args.lang,
    String(args.mobile || "").replace(/\D/g, ""),
    t.total.toFixed(2), t.previousBalance.toFixed(2), t.totalCollected.toFixed(2),
    t.lines.map((l) => `${l.nameEn}:${l.quantity}:${l.price}:${l.total}`).join(","),
  ].join("|")).digest("hex");
}

export async function generateSaleBillPdf(doc: BillDocument) {
  return generateSupplierBillPdf(doc);
}
