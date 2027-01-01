// Message text builders shared by every WhatsApp provider (WhatsApp Web,
// WhatsApp Web). Uses the existing EN/Tamil templates in template-storage so the
// wording Karthick already uses is preserved exactly.
import { templateStorage } from "../template-storage";
import { cleanMoney, cleanQty } from "@shared/number-format";

export type WhatsAppLanguage = "tamil" | "english";

export interface ShopMessageInfo {
  /** Business/shop name (tenant), NOT branch/address name. */
  name?: string | null;
  branchName?: string | null;
  phone?: string | null;
  address?: string | null;
  upiId?: string | null;
}

function shopVars(shop?: ShopMessageInfo | null) {
  const name = shop?.name || process.env.SHOP_NAME || "Commission Traders";
  return {
    shop_name: name,
    shop_name_url: encodeURIComponent(name),
    branch_name: shop?.branchName || "",
    branch_address: shop?.address || "",
    shop_phone: shop?.phone ? String(shop.phone).split(",")[0].trim() : process.env.SHOP_CONTACT_PHONE || "",
    shop_address: shop?.address || "",
    upi_id: shop?.upiId || "",
  };
}

const today = () => new Date().toLocaleDateString("en-GB"); // dd/mm/yyyy
const money = (n: unknown) => cleanMoney(Number(n) || 0); // 220 not 220.00

export function buildBillMessage(billData: any, language: WhatsAppLanguage, shop?: ShopMessageInfo | null, templateOverride?: string): string {
  // Every bill item renders — nested product shape (sale/consolidated
  // callers) and flat shape (legacy/manual callers) alike; a missing item
  // total is derived qty×rate so the lines always foot to the bill total.
  const lines: Array<{ productName: string; quantity: number; unit: string; price: number; total: number }> =
    (billData.billItems ?? []).map((item: any) => {
    const tamilName = item.product?.tamilName || item.tamilName;
    const englishName = item.product?.englishName || item.englishName || item.name;
    const quantity = Number(item.quantity ?? item.qty) || 0;
    const price = Number(item.price ?? item.rate) || 0;
    const total = item.total ?? item.amount;
    return {
      productName: (language === "tamil" ? tamilName || englishName : englishName || tamilName) || "Product",
      quantity,
      unit: item.product?.unit || item.unit || "kg",
      price,
      total: total === undefined || total === null ? quantity * price : Number(total) || 0,
    };
  });
  const itemsList = lines
    .map((l, index) => `${index + 1}. ${l.productName} - ${cleanQty(l.quantity)} ${l.unit} @ ₹${money(l.price)} = ₹${money(l.total)}`)
    .join("\n");
  const previousBalance = Number(billData.previousBalance) || 0;
  const billTotal = billData.total === undefined || billData.total === null
    ? lines.reduce((sum, l) => sum + l.total, 0)
    : Number(billData.total) || 0;
  const totalCollected = Number(billData.totalCollected) || 0;
  const currentBalance = previousBalance + billTotal - totalCollected;
  const template = templateOverride || templateStorage.getTemplate("bill_confirmation", language);
  return templateStorage.processTemplate(template, {
    ...shopVars(shop),
    customer_name: billData.customer?.name || billData.customer?.englishName || "Customer",
    bill_no: billData.billNo || "N/A",
    date: billData.date || billData.saleDate || today(),
    items_list: itemsList,
    total_amount: money(billTotal),
    previous_balance: money(previousBalance),
    current_balance: money(currentBalance),
    balance_after_purchase: money(previousBalance + billTotal),
    today_collections: money(totalCollected),
    final_outstanding_balance: money(currentBalance),
  });
}

export function buildCollectionMessage(
  collectionData: any,
  language: WhatsAppLanguage,
  shop?: ShopMessageInfo | null,
  templateOverride?: string,
): string {
  const template = templateOverride || templateStorage.getTemplate("collection_confirmation", language);
  return templateStorage.processTemplate(template, {
    ...shopVars(shop),
    customer_name: collectionData.customer?.name || collectionData.customer?.englishName || "Customer",
    amount: money(collectionData.amount),
    amount_received: money(collectionData.amount),
    payment_type: collectionData.paymentType || "Cash",
    payment_method: collectionData.paymentType || "Cash",
    date: today(),
    remaining_balance: money(collectionData.remainingBalance),
    receipt_no: collectionData.receiptNo || "",
  });
}

export function buildPaymentReminderMessage(
  args: {
    customerName: string;
    customerEnglishName: string;
    placeEnglishName: string;
    outstandingAmount: number;
  },
  language: WhatsAppLanguage,
  shop?: ShopMessageInfo | null,
  templateOverride?: string,
): string {
  const template = templateOverride || templateStorage.getTemplate("payment_reminder", language);
  return templateStorage.processTemplate(template, {
    ...shopVars(shop),
    customer_name: args.customerName,
    customer_english_name: args.customerEnglishName,
    place_english_name: args.placeEnglishName,
    outstanding_amount: money(args.outstandingAmount),
    date: today(),
  });
}

export function buildSupplierBillMessage(
  args: {
    supplierName: string;
    billNumber: string;
    date: string;
    itemsList: string;
    salesTotal: number;
    commissionPercent: number | string;
    commissionAmount: number;
    marketFee: number;
    transport: number;
    iceCharges: number;
    boxCharges: number;
    netAmount: number;
  },
  language: WhatsAppLanguage = "english",
  shop?: ShopMessageInfo | null,
  templateOverride?: string,
): string {
  const template = templateOverride || templateStorage.getTemplate("supplier_bill", language);
  // Derive commission/net when a caller omits them so the bill always foots:
  // net = sales − commission − market − transport − ice − box.
  const commissionAmount = args.commissionAmount === undefined || args.commissionAmount === null
    ? (Number(args.salesTotal) || 0) * (Number(args.commissionPercent) || 0) / 100
    : Number(args.commissionAmount) || 0;
  const netAmount = args.netAmount === undefined || args.netAmount === null
    ? (Number(args.salesTotal) || 0) - commissionAmount
      - (Number(args.marketFee) || 0) - (Number(args.transport) || 0)
      - (Number(args.iceCharges) || 0) - (Number(args.boxCharges) || 0)
    : Number(args.netAmount) || 0;
  return templateStorage.processTemplate(template, {
    ...shopVars(shop),
    supplier_name: args.supplierName,
    bill_number: args.billNumber,
    date: args.date,
    items_list: args.itemsList,
    sales_total: money(args.salesTotal),
    commission_percent: args.commissionPercent,
    commission_amount: money(commissionAmount),
    market_fee: money(args.marketFee),
    transport: money(args.transport),
    ice_charges: money(args.iceCharges),
    box_charges: money(args.boxCharges),
    net_amount: money(netAmount),
  });
}

export function buildSupplierPaymentReminderMessage(
  args: {
    supplierName: string;
    totalPurchases: number;
    paymentsMade: number;
    balanceDue: number;
    lastBillDate: string;
    lastBillNumber: string;
  },
  language: WhatsAppLanguage = "english",
  shop?: ShopMessageInfo | null,
  templateOverride?: string,
): string {
  const template = templateOverride || templateStorage.getTemplate("supplier_payment_reminder", language);
  return templateStorage.processTemplate(template, {
    ...shopVars(shop),
    supplier_name: args.supplierName,
    total_purchases: money(args.totalPurchases),
    payments_made: money(args.paymentsMade),
    balance_due: money(args.balanceDue),
    last_bill_date: args.lastBillDate,
    last_bill_number: args.lastBillNumber,
  });
}

export function buildDailySummaryMessage(
  args: { salesCount: number; totalSales: number; collectionsCount: number; totalCollections: number; totalOutstanding: number; totalExpenses?: number; expensesCount?: number },
  language: WhatsAppLanguage = "english",
  shop?: ShopMessageInfo | null,
  templateOverride?: string,
): string {
  const template = templateOverride || templateStorage.getTemplate("daily_report", language);
  return templateStorage.processTemplate(template, {
    ...shopVars(shop),
    date: today(),
    sales_count: args.salesCount,
    total_sales: money(args.totalSales),
    collections_count: args.collectionsCount,
    total_collections: money(args.totalCollections),
    total_outstanding: money(args.totalOutstanding),
    total_expenses: money(args.totalExpenses ?? 0),
    expenses_count: String(args.expensesCount ?? 0),
  });
}
