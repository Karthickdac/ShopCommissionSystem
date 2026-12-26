// Message text builders shared by every WhatsApp provider (WhatsApp Web,
// WhatsApp Web). Uses the existing EN/Tamil templates in template-storage so the
// wording Karthick already uses is preserved exactly.
import { templateStorage } from "../template-storage";

export type WhatsAppLanguage = "tamil" | "english";

export interface ShopMessageInfo {
  name?: string | null;
  phone?: string | null;
  address?: string | null;
}

function shopVars(shop?: ShopMessageInfo | null) {
  const name = shop?.name || process.env.SHOP_NAME || "Fish Trading";
  return {
    shop_name: name,
    shop_name_url: encodeURIComponent(name),
    shop_phone: shop?.phone ? String(shop.phone).split(",")[0].trim() : process.env.SHOP_CONTACT_PHONE || "",
    shop_address: shop?.address || "",
    upi_id: process.env.SHOP_UPI_ID || "",
  };
}

const today = () => new Date().toLocaleDateString("en-GB"); // dd/mm/yyyy
const money = (n: unknown) => (Number(n) || 0).toFixed(2);

export function buildBillMessage(billData: any, language: WhatsAppLanguage, shop?: ShopMessageInfo | null, templateOverride?: string): string {
  const itemsList =
    billData.billItems
      ?.map((item: any, index: number) => {
        const productName =
          language === "tamil"
            ? item.product?.tamilName || item.product?.englishName || "Product"
            : item.product?.englishName || item.product?.tamilName || "Product";
        return `${index + 1}. ${productName} - ${item.quantity} ${item.product?.unit || "kg"} @ ₹${money(item.price)} = ₹${money(item.total)}`;
      })
      .join("\n") || "";
  const previousBalance = Number(billData.previousBalance) || 0;
  const billTotal = Number(billData.total) || 0;
  const totalCollected = Number(billData.totalCollected) || 0;
  const currentBalance = previousBalance + billTotal - totalCollected;
  const template = templateOverride || templateStorage.getTemplate("bill_confirmation", language);
  return templateStorage.processTemplate(template, {
    ...shopVars(shop),
    customer_name: billData.customer?.name || billData.customer?.englishName || "Customer",
    bill_no: billData.billNo || "N/A",
    date: today(),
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
  return templateStorage.processTemplate(template, {
    ...shopVars(shop),
    supplier_name: args.supplierName,
    bill_number: args.billNumber,
    date: args.date,
    items_list: args.itemsList,
    sales_total: money(args.salesTotal),
    commission_percent: args.commissionPercent,
    commission_amount: money(args.commissionAmount),
    market_fee: money(args.marketFee),
    transport: money(args.transport),
    ice_charges: money(args.iceCharges),
    box_charges: money(args.boxCharges),
    net_amount: money(args.netAmount),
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
