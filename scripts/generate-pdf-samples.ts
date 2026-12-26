// Generate sample PDFs/images for every bill/report/receipt type with
// invented demo data (mixed Tamil + English) to visually verify Tamil
// shaping, alignment and overflow.
//
//   npx tsx scripts/generate-pdf-samples.ts [output-dir]
//
// Default output: ~/workspace/shop-commission-system/pdf-samples-v2
// Requires a Chromium (PUPPETEER_EXECUTABLE_PATH, Puppeteer's download,
// system chromium, or a Playwright browser cache — see
// server/pdf-generator.ts resolveChromiumPath).
import fs from "fs";
import os from "os";
import path from "path";
import { generateBillPDF, generateReportPDF, generateTamilPDF, createNetBalanceReportHTML } from "../server/pdf-generator";
import { billImageService, type BillImageData } from "../server/bill-image-service";
import type { BillDocument, PrintShop, ReportDocument } from "../shared/print-documents";

const outDir = process.argv[2]
  ? path.resolve(process.argv[2].replace(/^~/, os.homedir()))
  : path.join(os.homedir(), "workspace/shop-commission-system/pdf-samples-v2");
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
      { labelEn: "Ice Charges", labelTa: "பனிக்கட்டி கட்டணம்", amount: 450, deduction: true },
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

// ---- EN / Tamil variants + remaining document types (v2 sample pack) ----
const swapItems = (doc: BillDocument) => (doc.items ?? []).map((i) => ({ ...i, name: i.nameSub ?? i.name, nameSub: i.name }));
for (const lang of ["en", "ta"] as const) {
  const sale = bills["01-sale-bill-thermal80"];
  bills[`sale-bill-thermal80-${lang}`] = { ...sale, lang, items: lang === "en" ? swapItems(sale) : sale.items,
    partyName: lang === "en" ? "Karuppayya Long Customer Name" : "கருப்பையா நீளமான வாடிக்கையாளர் பெயர்",
    partySub: lang === "en" ? "Yakappanpatti • 9000000010" : "யாகப்பன்பட்டி • 9000000010",
    signatureLabelEn: "Customer Signature", signatureLabelTa: "வாடிக்கையாளர் கையொப்பம்" };
  const sup = bills["03-supplier-commission-bill-a4"];
  bills[`supplier-bill-a4-${lang}`] = { ...sup, lang, items: lang === "en" ? swapItems(sup) : sup.items,
    partyName: lang === "en" ? "Ali Fish Supply" : "அலி மீன் சப்ளை", partySub: "9000000020",
    signatureLabelEn: "Supplier Signature", signatureLabelTa: "சப்ளையர் கையொப்பம்" };
  const col = bills["04-collection-receipt-thermal80"];
  bills[`collection-receipt-thermal80-${lang}`] = { ...col, lang,
    partyName: lang === "en" ? "Sultan" : "சுல்தான்",
    partySub: lang === "en" ? "Dindigul • 9000000011" : "திண்டுக்கல் • 9000000011",
    signatureLabelEn: "Received By", signatureLabelTa: "பெற்றவர் கையொப்பம்" };
  reports[`profit-loss-a4-${lang}`] = {
    shop, lang, titleEn: "Profit & Loss Report", titleTa: "இலாப நட்ட அறிக்கை",
    period: "01/12/2026 to 26/12/2026", headers: ["Particulars / விபரம்", "Amount / தொகை"],
    rows: [
      ["Sales revenue / விற்பனை வருமானம்", 1234567.5],
      ["Gross purchases / மொத்த கொள்முதல்", -987654.25],
      ["Less: Commission retained / கமிஷன்", 98765.43],
      ["Less: Transport deducted / போக்குவரத்து", 45000],
      ["Less: Ice deducted / பனிக்கட்டி", 18000],
      ["Net payable to suppliers / சப்ளையருக்கு நிகரம்", -804388.82],
      ["Gross profit / மொத்த இலாபம்", 430178.68],
      ["Expense: வாடகை / Rent", -25000],
      ["Operating expenses / இயக்க செலவுகள்", -33500.5],
      ["Net profit / நிகர இலாபம்", 396678.18],
    ],
    summaryLines: ["Margin: 32.13% | Gross margin: 34.85%"],
    summaryLinesTa: ["இலாப விகிதம்: 32.13% | மொத்த இலாப விகிதம்: 34.85%"],
    footerNote: "Net profit = Sales - Net payable to suppliers - Operating expenses. Opening balances excluded.",
    footerNoteTa: "நிகர இலாபம் = விற்பனை - சப்ளையருக்கு நிகரம் - இயக்க செலவுகள். தொடக்க இருப்பு சேர்க்கப்படவில்லை.",
    columnWidths: [72, 28],
  };
}
bills["sale-bill-a4-ta"] = { ...bills["sale-bill-thermal80-ta"], paper: "A4" };
bills["payslip-a4-ta"] = { shop, lang: "ta", titleEn: "Salary Payslip", titleTa: "சம்பள பட்டியல்",
  billNo: "PAY-2026-12-1", dateTime, partyLabelEn: "Staff", partyLabelTa: "பணியாளர்",
  partyName: "ரவி குமார்", partySub: "Cashier • 2026-12",
  summary: [
    { labelEn: "Gross Salary", labelTa: "மொத்த சம்பளம்", amount: 15000 },
    { labelEn: "Advance Deduction", labelTa: "முன்பணம் கழித்தல்", amount: 2000, deduction: true },
    { labelEn: "Net Salary", labelTa: "நிகர சம்பளம்", amount: 13000, bold: true },
  ], amountInWordsFor: 13000, paper: "A4",
  signatureLabelEn: "Staff Signature", signatureLabelTa: "பணியாளர் கையொப்பம்" };
bills["labour-wage-receipt-thermal80-ta"] = { shop, lang: "ta", titleEn: "Labour Wage Receipt",
  titleTa: "தொழிலாளர் கூலி ரசீது", billNo: "WAGE-2026-12-1", dateTime,
  partyLabelEn: "Labourer", partyLabelTa: "தொழிலாளர்", partyName: "முத்து", partySub: "ஏற்றுதல் • 2026-12",
  summary: [
    { labelEn: "Earned", labelTa: "சம்பாதித்தது", amount: 18200 },
    { labelEn: "Pending Payable", labelTa: "நிலுவை கூலி", amount: 3200, bold: true },
  ], amountInWordsFor: 3200, paper: "thermal80",
  signatureLabelEn: "Labourer Signature", signatureLabelTa: "தொழிலாளர் கையொப்பம்" };
bills["vehicle-trip-sheet-a4-ta"] = { shop, lang: "ta", titleEn: "Vehicle Trip Sheet",
  titleTa: "வாகன பயண விபரம்", billNo: "TRIP-1", dateTime,
  partyLabelEn: "Vehicle", partyLabelTa: "வாகனம்", partyName: "TN 57 AB 1234",
  partySub: "மதுரை → திண்டுக்கல் • டிரைவர்: செல்வம்",
  items: items.slice(0, 3).map((i) => ({ ...i, amount: 0 })),
  charges: [
    { labelEn: "Freight", labelTa: "சரக்கு கட்டணம்", amount: 3000 },
    { labelEn: "Loading", labelTa: "ஏற்றுதல்", amount: 500 },
    { labelEn: "Ice", labelTa: "பனிக்கட்டி", amount: 300 },
    { labelEn: "Toll", labelTa: "சுங்கம்", amount: 120 },
  ],
  summary: [{ labelEn: "Total Trip Cost", labelTa: "மொத்த பயண செலவு", amount: 3920, bold: true }],
  amountInWordsFor: 3920, paper: "A4",
  signatureLabelEn: "Driver Signature", signatureLabelTa: "டிரைவர் கையொப்பம்" };

const extraReports: Record<string, ReportDocument> = {
  "supplier-ledger-a4-en": { shop, lang: "en", titleEn: "Supplier Ledger", titleTa: "சப்ளையர் கணக்கு",
    subtitle: "Ali Fish Supply", period: "01/12/2026 to 26/12/2026",
    headers: ["Date", "Type / வகை", "Description / விவரம்", "Bill No", "Amount", "Balance / இருப்பு"],
    rows: [["20/12/2026", "Purchase / கொள்முதல்", "King Fish 12.50 kg", "P-500", 9562.5, 9562.5],
      ["22/12/2026", "Payment / பணம்", "Bank Transfer", "PAY-30", -5000, 4562.5]] },
  "purchase-report-a4-ta": { shop, lang: "ta", titleEn: "Purchase Report", titleTa: "கொள்முதல் அறிக்கை",
    period: "01/12/2026 to 26/12/2026",
    headers: ["Date", "Bill No", "Supplier / சப்ளையர்", "Product / பொருள்", "Quantity (kg)", "Rate", "Amount"],
    rows: items.map((i, idx) => ["26/12/2026", `P-${500 + idx}`, "அலி மீன் சப்ளை", i.name, i.qty, i.rate, i.amount]),
    totalsRow: ["", "", "Total / மொத்தம்", "", items.reduce((s, i) => s + i.qty, 0), "", gross] },
  "collection-report-a4-en": { shop, lang: "en", titleEn: "Collection Report", titleTa: "வசூல் அறிக்கை",
    period: "01/12/2026 to 26/12/2026",
    headers: ["Date", "Customer / வாடிக்கையாளர்", "Place / இடம்", "Payment Mode", "Amount"],
    rows: [["26/12/2026", "Karuppayya", "Yakappanpatti", "GPay", 10000],
      ["26/12/2026", "Sultan", "Dindigul", "Cash / ரொக்கம்", 25000]],
    totalsRow: ["", "Total / மொத்தம்", "", "", 35000] },
  "expense-report-a4-ta": { shop, lang: "ta", titleEn: "Expense Report", titleTa: "செலவு அறிக்கை",
    period: "01/12/2026 to 26/12/2026",
    headers: ["Date / தேதி", "Category / வகை", "Paid to / பெற்றவர்", "Mode", "Bill No", "Branch / கிளை", "Status", "Amount / தொகை"],
    rows: [["26/12/2026", "வாடகை / Rent", "முத்து", "CASH", "E-1", "Main", "approved", 25000],
      ["26/12/2026", "மின்சாரம் / Electricity", "TNEB", "UPI", "E-2", "Main", "approved", 8500.5]],
    totalsRow: ["", "", "", "", "", "", "Total / மொத்தம்", 33500.5],
    footerNoteTa: "கொள்முதல் கட்டணங்கள் இலாப நட்டத்தில் மீண்டும் சேர்க்கப்படாது.",
    columnWidths: [12, 20, 18, 9, 11, 13, 10, 14] },
  "staff-list-a4-ta": { shop, lang: "ta", titleEn: "Staff List", titleTa: "பணியாளர் பட்டியல்", period: "26/12/2026",
    headers: ["Name / பெயர்", "Mobile", "Role / பணி", "Branch / கிளை", "Status", "Signature / கையொப்பம்"],
    rows: [["ரவி குமார்", "9000000040", "Cashier / காசாளர்", "Main", "active", ""],
      ["பிரியா", "9000000041", "Accountant / கணக்காளர்", "Main", "active", ""]],
    columnWidths: [28, 16, 22, 14, 10, 20] },
  "attendance-register-a4-ta": { shop, lang: "ta", titleEn: "Attendance Register", titleTa: "வருகை பதிவு", period: "26/12/2026",
    headers: ["Staff / பணியாளர்", "Role / பணி", "Status", "Signature / கையொப்பம்"],
    rows: [["ரவி குமார்", "Cashier / காசாளர்", "present", ""], ["பிரியா", "Accountant / கணக்காளர்", "half_day", ""]],
    columnWidths: [34, 26, 16, 24] },
  "salary-register-a4-ta": { shop, lang: "ta", titleEn: "Salary Register", titleTa: "சம்பள பதிவு", period: "2026-12",
    headers: ["Staff / பணியாளர்", "Payable Days", "Gross", "Advance", "Net", "Signature / கையொப்பம்"],
    rows: [["ரவி குமார்", 26, 15000, 2000, 13000, ""], ["பிரியா", 26, 18000, 0, 18000, ""]],
    totalsRow: ["Total / மொத்தம்", "", 33000, 2000, 31000, ""], columnWidths: [28, 14, 16, 14, 16, 22] },
  "muster-sheet-a4-ta": { shop, lang: "ta", titleEn: "Daily Muster Sheet", titleTa: "தினசரி வருகை பட்டியல்", period: "26/12/2026",
    headers: ["Labourer / தொழிலாளர்", "Work / வேலை", "Status", "Wage / கூலி", "Signature / கையொப்பம்"],
    rows: [["முத்து", "Loading / ஏற்றுதல்", "present", 900, ""], ["செல்வி", "Cleaning / சுத்தம்", "half_day", 350, ""]],
    totalsRow: ["", "", "Total / மொத்தம்", 1250, ""], columnWidths: [30, 24, 14, 14, 18] },
  "wage-register-a4-ta": { shop, lang: "ta", titleEn: "Wage Register", titleTa: "கூலி பதிவு", period: "2026-12",
    headers: ["Labourer / தொழிலாளர்", "Work / வேலை", "Present", "Half", "Absent", "OT Hrs", "Earned", "Pending", "Signature / கையொப்பம்"],
    rows: [["முத்து", "Loading / ஏற்றுதல்", 24, 1, 1, 12, 18200, 3200, ""]],
    totalsRow: ["Total / மொத்தம்", "", "", "", "", "", 18200, 3200, ""] },
  "vehicle-report-a4-ta": { shop, lang: "ta", titleEn: "Vehicle Report", titleTa: "வாகன அறிக்கை",
    period: "01/12/2026 to 26/12/2026",
    headers: ["Vehicle / வாகனம்", "Driver / டிரைவர்", "Trips", "Total Cost", "Fuel", "Maintenance", "Mileage"],
    rows: [["TN 57 AB 1234", "செல்வம்", 18, 72400, 28500, 6500, "8.50 km/L"]],
    totalsRow: ["Total / மொத்தம்", "", 18, 72400, 28500, 6500, ""] },
  "load-register-a4-ta": { shop, lang: "ta", titleEn: "Load Register", titleTa: "லோடு பதிவு",
    period: "01/12/2026 to 26/12/2026",
    headers: ["Date", "Vehicle / வாகனம்", "Driver / டிரைவர்", "From → To", "Status", "Total Cost"],
    rows: [["26/12/2026", "TN 57 AB 1234", "செல்வம்", "மதுரை → திண்டுக்கல்", "delivered / வழங்கப்பட்டது", 3920]],
    totalsRow: ["", "", "", "", "Total / மொத்தம்", 3920], columnWidths: [14, 20, 18, 28, 16, 16] },
  "fuel-log-a4-en": { shop, lang: "en", titleEn: "Fuel Log", titleTa: "எரிபொருள் பதிவு",
    period: "01/12/2026 to 26/12/2026", headers: ["Date", "Vehicle / வாகனம்", "Litres", "Odometer", "Amount"],
    rows: [["26/12/2026", "TN 57 AB 1234", 40, 125400, 3800]],
    totalsRow: ["", "Total / மொத்தம்", 40, "", 3800] },
  "maintenance-log-a4-en": { shop, lang: "en", titleEn: "Maintenance Log", titleTa: "பராமரிப்பு பதிவு",
    period: "01/12/2026 to 26/12/2026",
    headers: ["Date", "Vehicle / வாகனம்", "Service / சேவை", "Next Service", "Amount"],
    rows: [["20/12/2026", "TN 57 AB 1234", "Oil Change / எண்ணெய் மாற்றம்", "2027-01-20", 6500]],
    totalsRow: ["", "", "", "Total / மொத்தம்", 6500] },
  "empty-report-a4-ta": { shop, lang: "ta", titleEn: "Sales Report", titleTa: "விற்பனை அறிக்கை",
    period: "01/12/2026 to 26/12/2026", headers: ["Date", "Bill No", "Customer / வாடிக்கையாளர்", "Amount"], rows: [] },
};
Object.assign(reports, extraReports);
// Older-format Net Balance customers (79 rows, 5 place groups, one large credit).
const nbEn = ["Karuppayya","Murugan","Sultan","Raja","Kannan","Balu Fish Shop","Andavar","Siva Hotel","Kumar","Mani"];
const nbTa = ["கருப்பையா","முருகன்","சுல்தான்","ராஜா","கண்ணன்","பாலு மீன் கடை","ஆண்டவர்","சிவா ஹோட்டல்","குமார்","மணி"];
const nbPlaceEn = ["Dindigul","Yakappanpatti","Vakkampatti","Market","Pallapatti"];
const nbPlaceTa = ["திண்டுக்கல்","யாகப்பன்பட்டி","வக்கம்பட்டி","சந்தை","பள்ளப்பட்டி"];
const nbCustomers = Array.from({ length: 79 }, (_, i) => ({
  id: i + 1, name: `${nbTa[i % 10]} ${Math.floor(i / 10) + 1}`,
  englishName: `${nbEn[i % 10]} ${Math.floor(i / 10) + 1}`,
  mobile: i % 3 === 0 ? `90000000${String(i).padStart(2, "0")}` : "",
  address: "", placeEnglish: nbPlaceEn[Math.floor(i / 16) % 5],
  placeTamil: nbPlaceTa[Math.floor(i / 16) % 5],
  balance: i === 78 ? -2109404 : ((i * 1373) % 90000) - 10000,
}));


async function main() {
  for (const [name, doc] of Object.entries(bills)) {
    fs.writeFileSync(path.join(outDir, `${name}.pdf`), await generateBillPDF(doc));
    console.log(name);
  }
  for (const [name, doc] of Object.entries(reports)) {
    fs.writeFileSync(path.join(outDir, `${name}.pdf`), await generateReportPDF(doc));
    console.log(name);
  }
  for (const lang of ["en", "ta"] as const) {
    const html = createNetBalanceReportHTML({ shop, asOn: "26/Dec/2026", customers: nbCustomers, lang });
    fs.writeFileSync(path.join(outDir, `net-balance-a4-multipage-${lang}.pdf`),
      await generateTamilPDF(html, "net-balance.pdf", { paper: "A4" }));
    console.log(`net-balance-a4-multipage-${lang}`);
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
