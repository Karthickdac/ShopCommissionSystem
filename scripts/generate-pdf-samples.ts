// Generate sample PDFs/images for every bill/report/receipt type with
// invented demo data (mixed Tamil + English) to visually verify Tamil
// shaping, alignment and overflow.
//
//   npx tsx scripts/generate-pdf-samples.ts [output-dir]
//
// Default output: ~/workspace/shop-commission-system/pdf-samples
// Requires a Chromium (PUPPETEER_EXECUTABLE_PATH, Puppeteer's download,
// system chromium, or a Playwright browser cache — see
// server/pdf-generator.ts resolveChromiumPath).
import fs from "fs";
import os from "os";
import path from "path";
import { generateBillPDF, generateReportPDF } from "../server/pdf-generator";
import { billImageService, type BillImageData } from "../server/bill-image-service";
import type { BillDocument, PrintShop, ReportDocument } from "../shared/print-documents";

const outDir = process.argv[2]
  ? path.resolve(process.argv[2].replace(/^~/, os.homedir()))
  : path.join(os.homedir(), "workspace/shop-commission-system/pdf-samples");
fs.mkdirSync(outDir, { recursive: true });

const shop: PrintShop = {
  name: "DEMO FISH TRADERS",
  tamilName: "டெமோ மீன் வியாபாரம்",
  proprietorName: "Sri Demo Proprietor",
  address: "No. 1, Demo Fish Market, Demo Town - 600001",
  phone: "9000000001 / 9000000002",
  email: "demo@example.com",
  gstNumber: "33DEMO0000A1Z5",
  footerText: "Goods once sold will not be taken back. / விற்ற பொருள் திரும்ப பெறப்படாது.",
};
const dateTime = "26/12/2026 05:30 PM";
const items = [
  { name: "வஞ்சிரம்", nameSub: "King Fish", qty: 12.5, unit: "kg", rate: 850, amount: 10625 },
  { name: "கெண்டை மீன்", nameSub: "Rohu", qty: 40, unit: "kg", rate: 220, amount: 8800 },
  { name: "நெத்திலி", nameSub: "Anchovy", qty: 8.25, unit: "kg", rate: 180, amount: 1485 },
  { name: "சூரை மீன் துண்டு", nameSub: "Shark Slice", qty: 5, unit: "kg", rate: 450, amount: 2250 },
  { name: "பெரிய காரல் (கொழுத்தது)", nameSub: "Big Carp", qty: 18.75, unit: "kg", rate: 310, amount: 5812.5 },
];
const gross = items.reduce((s, i) => s + i.amount, 0); // 28,972.50

const bills: Record<string, BillDocument> = {
  "01-sale-bill-thermal80": {
    shop, titleEn: "Sales Bill", titleTa: "விற்பனை பில்", billNo: "S-1024", dateTime,
    partyLabelEn: "Customer", partyLabelTa: "வாடிக்கையாளர்",
    partyName: "கருப்பையா", partySub: "Karuppayya • யாகப்பன்பட்டி • 9000000010",
    items,
    summary: [
      { labelEn: "Previous Balance", labelTa: "முன் பாக்கி", amount: 15250 },
      { labelEn: "Add: Bill Amount", labelTa: "சேர்: பில் தொகை", amount: gross },
      { labelEn: "Less: Today's Collection", labelTa: "குறை: இன்றைய வசூல்", amount: 10000, deduction: true },
      { labelEn: "Total Balance", labelTa: "மொத்த பாக்கி", amount: 15250 + gross - 10000, bold: true },
    ],
    amountInWordsFor: 15250 + gross - 10000, paper: "thermal80",
  },
  "02-consolidated-bill-thermal80": {
    shop, titleEn: "Consolidated Bill", titleTa: "மொத்த பில்",
    dateTime: "20/12/2026 - 26/12/2026",
    partyLabelEn: "Customer", partyLabelTa: "வாடிக்கையாளர்",
    partyName: "முருகன் ஹோட்டல்", partySub: "Murugan Hotel",
    items: items.map((i, idx) => ({ ...i, nameSub: `S-${1000 + idx} • ${i.nameSub}` })),
    summary: [
      { labelEn: "Previous Balance", labelTa: "முன் பாக்கி", amount: 5000 },
      { labelEn: "Total Sales", labelTa: "மொத்த விற்பனை", amount: gross },
      { labelEn: "Total Collections", labelTa: "மொத்த வசூல்", amount: 20000, deduction: true },
      { labelEn: "Closing Balance", labelTa: "இறுதி பாக்கி", amount: 5000 + gross - 20000, bold: true },
    ],
    amountInWordsFor: 5000 + gross - 20000, paper: "thermal80",
  },
  "03-supplier-commission-bill-a4": {
    shop, titleEn: "Supplier Bill", titleTa: "சப்ளையர் பில்", billNo: "P-512", dateTime,
    partyLabelEn: "Supplier", partyLabelTa: "சப்ளையர்",
    partyName: "அலி மீன் சப்ளை", partySub: "Ali Fish Supply • 9000000020",
    items,
    charges: [
      { labelEn: "Commission", labelTa: "கமிஷன்", detail: "10%", amount: gross * 0.1, deduction: true },
      { labelEn: "Market Fee", labelTa: "சந்தை கட்டணம்", amount: 300, deduction: true },
      { labelEn: "Transport", labelTa: "போக்குவரத்து", amount: 1200, deduction: true },
      { labelEn: "Ice Charges", labelTa: "பனிக்கு கட்டணம்", amount: 450, deduction: true },
      { labelEn: "Box Charges", labelTa: "பெட்டி கட்டணம்", amount: 250, deduction: true },
      { labelEn: "Other Charges", labelTa: "மற்ற செலவுகள்", amount: 100, deduction: true },
    ],
    summary: [
      { labelEn: "Gross Amount", labelTa: "மொத்த தொகை", amount: gross },
      { labelEn: "Less: Total Charges", labelTa: "கழித்தல்: மொத்த கட்டணம்", amount: gross * 0.1 + 2300, deduction: true },
      { labelEn: "Net Payable", labelTa: "நிகர செலுத்த வேண்டிய தொகை", amount: gross - gross * 0.1 - 2300, bold: true },
      { labelEn: "Paid Amount", labelTa: "செலுத்திய தொகை", amount: 15000 },
      { labelEn: "Outstanding Balance", labelTa: "நிலுவை தொகை", amount: gross - gross * 0.1 - 2300 - 15000, bold: true },
    ],
    amountInWordsFor: gross - gross * 0.1 - 2300, paper: "A4",
  },
  "04-collection-receipt-thermal80": {
    shop, titleEn: "Collection Receipt", titleTa: "வசூல் ரசீது", billNo: "COL-77", dateTime,
    partyLabelEn: "Received From", partyLabelTa: "பெறப்பட்டது",
    partyName: "சுல்தான்", partySub: "Sultan • திண்டுக்கல்",
    summary: [
      { labelEn: "Amount Received", labelTa: "பெற்ற தொகை", detail: "GPay", amount: 25000, bold: true },
      { labelEn: "Balance After Collection", labelTa: "வசூலுக்கு பின் பாக்கி", amount: 9222.5 },
    ],
    amountInWordsFor: 25000, paper: "thermal80",
  },
  "05-supplier-payment-receipt-thermal80": {
    shop, titleEn: "Supplier Payment Receipt", titleTa: "சப்ளையர் பணம் ரசீது", billNo: "PAY-31", dateTime,
    partyLabelEn: "Paid To", partyLabelTa: "செலுத்தப்பட்டது",
    partyName: "ராமன் கடல் உணவு", partySub: "Raman Sea Foods • 9000000030",
    summary: [
      { labelEn: "Amount Paid", labelTa: "செலுத்திய தொகை", detail: "Bank Transfer", amount: 15000, bold: true },
      { labelEn: "Outstanding After Payment", labelTa: "பணம் செலுத்திய பின் நிலுவை", amount: 8775.25 },
    ],
    amountInWordsFor: 15000, paper: "thermal80",
  },
};

const names = ["கருப்பையா", "முருகன்", "சுல்தான்", "ராஜா", "கண்ணன்", "பாலு மீன் கடை", "ஆண்டவர்", "சிவா ஹோட்டல்", "குமார்", "மணி"];
const places = ["யாகப்பன்பட்டி", "திண்டுக்கல்", "மதுரை", "சேலம்"];
const balanceRows = Array.from({ length: 60 }, (_, i) => {
  const balance = ((i * 1373) % 90000) - 10000;
  return [i + 1, names[i % names.length], places[i % places.length],
    balance > 0 ? balance : "", balance < 0 ? Math.abs(balance) : ""];
});
const totalDebit = balanceRows.reduce((s, r) => s + (typeof r[3] === "number" ? r[3] : 0), 0);
const totalCredit = balanceRows.reduce((s, r) => s + (typeof r[4] === "number" ? r[4] : 0), 0);

const reports: Record<string, ReportDocument> = {
  "06-net-balance-report-a4-multipage": {
    shop, titleEn: "Net Balance Report", titleTa: "நிகர இருப்பு அறிக்கை",
    subtitle: "As on 26/12/2026",
    headers: ["S.No", "Customer / வாடிக்கையாளர்", "Place / இடம்", "Debit Balance", "Credit Balance"],
    rows: balanceRows,
    totalsRow: ["", "Total / மொத்தம்", "", totalDebit, totalCredit],
    summaryLines: [`Total Customers / மொத்த வாடிக்கையாளர்கள்: 60`],
  },
  "07-sales-report-a4-landscape": {
    shop, titleEn: "Sales Report", titleTa: "விற்பனை அறிக்கை", period: "01/12/2026 to 26/12/2026",
    headers: ["Date", "Bill No", "Customer / வாடிக்கையாளர்", "Product / பொருள்", "Supplier / சப்ளையர்", "Quantity (kg)", "Rate", "Amount"],
    rows: items.map((i, idx) => ["26/12/2026", `S-${1020 + idx}`, names[idx], `${i.name} (${i.nameSub})`,
      "அலி மீன் சப்ளை", i.qty, i.rate, i.amount]),
    totalsRow: ["", "", "Total / மொத்தம்", "", "", items.reduce((s, i) => s + i.qty, 0), "", gross],
  },
  "08-customer-ledger-a4": {
    shop, titleEn: "Customer Ledger", titleTa: "வாடிக்கையாளர் கணக்கு",
    subtitle: "கருப்பையா (Karuppayya)", period: "01/12/2026 to 26/12/2026",
    headers: ["Date", "Type / வகை", "Description / விவரம்", "Bill No", "Amount", "Balance / இருப்பு"],
    rows: [
      ["20/12/2026", "Sale / விற்பனை", "வஞ்சிரம் 12.50 kg", "S-1010", 10625, 25875],
      ["22/12/2026", "Payment / வசூல்", "GPay collection", "COL-70", -10000, 15875],
      ["26/12/2026", "Sale / விற்பனை", "கெண்டை மீன் 40.00 kg", "S-1024", 8800, 24675],
    ],
  },
  "09-day-report-a4": {
    shop, titleEn: "Day Report", titleTa: "நாள் அறிக்கை", period: "26/12/2026",
    headers: ["Particulars / விவரம்", "Count", "Amount"],
    rows: [
      ["Sales / விற்பனை", 24, 185430.5],
      ["Collections / வசூல்", 18, 142000],
      ["Purchases / கொள்முதல்", 9, 210750],
      ["Supplier Payments / சப்ளையர் பணம்", 6, 98000],
      ["Commission Earned / கமிஷன் வருமானம்", "", 21075],
    ],
    summaryLines: ["Cash in Hand / கையிருப்பு: ₹43,430.50"],
  },
};

async function main() {
  for (const [name, doc] of Object.entries(bills)) {
    fs.writeFileSync(path.join(outDir, `${name}.pdf`), await generateBillPDF(doc));
    console.log(name);
  }
  for (const [name, doc] of Object.entries(reports)) {
    fs.writeFileSync(path.join(outDir, `${name}.pdf`), await generateReportPDF(doc));
    console.log(name);
  }
  // WhatsApp bill image + PDF (same generated-file path the queue sends).
  const whatsappData: BillImageData = {
    customer: { name: "கருப்பையா", englishName: "Karuppayya", mobile: "9000000010" },
    billItems: items.map((i) => ({
      product: { tamilName: i.name, englishName: i.nameSub },
      quantity: i.qty, price: i.rate, total: i.amount,
    })),
    total: gross, billNo: "S-1024", date: dateTime,
    previousBalance: 15250, todayCollections: 10000,
    currentBalance: 15250 + gross - 10000, shop,
  };
  fs.writeFileSync(path.join(outDir, "10-whatsapp-bill.jpg"),
    await billImageService.generateBillImageBuffer(whatsappData));
  console.log("10-whatsapp-bill.jpg");
  fs.writeFileSync(path.join(outDir, "11-whatsapp-bill.pdf"),
    await billImageService.generateBillPdfBuffer(whatsappData));
  console.log("11-whatsapp-bill.pdf");
  fs.writeFileSync(path.join(outDir, "12-whatsapp-bill-svg-fallback.jpg"),
    await billImageService.generateSvgBillImage(whatsappData));
  console.log("12-whatsapp-bill-svg-fallback.jpg");
  console.log(`Samples written to ${outDir}`);
}

main().then(() => process.exit(0)).catch((error) => {
  console.error(error);
  process.exit(1);
});
