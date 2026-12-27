import { useLanguage } from "@/lib/language-context";
import { useShop } from "@/hooks/use-shop";
import type { BillDocument } from "@/utils/document-print";
import { BillPreviewDialog } from "./bill-preview-dialog";

interface Sale {
  id: number; billNo: string; productId: number; quantity: string; price: string;
  total: string; saleDate: string;
  product: { tamilName: string; englishName: string };
}
interface Collection { id: number; amount: string; collectionDate: string; notes?: string }
interface Customer { id: number; name: string; englishName: string }
interface CustomerPosBillProps {
  isOpen: boolean; onClose: () => void; customer: Customer; sales: Sale[];
  collections: Collection[]; previousBalance: number; totalSales: number;
  totalCollections: number; closingBalance: number;
  dateRange: { startDate: string; endDate: string };
}

const fmt = (d: string) => new Date(d).toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" });

export function CustomerPosBill(props: CustomerPosBillProps) {
  const { t, language } = useLanguage();
  const { shop } = useShop();
  const { customer, sales, collections, previousBalance, totalSales, totalCollections, closingBalance, dateRange } = props;
  const doc: BillDocument = {
    shop: (shop as any) ?? {},
    titleEn: "Consolidated Bill", titleTa: "மொத்த பில்",
    dateTime: `${fmt(dateRange.startDate)} - ${fmt(dateRange.endDate)}`,
    partyLabelEn: "Customer", partyLabelTa: "வாடிக்கையாளர்",
    partyName: language === "ta" ? customer.name : (customer.englishName || customer.name),
    partySub: language === "ta" ? customer.englishName : customer.name,
    items: sales.map((sale) => ({
      name: language === "ta"
        ? (sale.product?.tamilName || sale.product?.englishName || "பொருள்")
        : (sale.product?.englishName || sale.product?.tamilName || "Item"),
      nameSub: `${sale.billNo} • ${fmt(sale.saleDate)}`,
      qty: parseFloat(sale.quantity), unit: "kg",
      rate: parseFloat(sale.price), amount: parseFloat(sale.total),
    })),
    charges: collections.length ? collections.map((c) => ({
      labelEn: `Collection ${fmt(c.collectionDate)}${c.notes ? ` (${c.notes})` : ""}`,
      labelTa: `வசூல் ${fmt(c.collectionDate)}${c.notes ? ` (${c.notes})` : ""}`,
      amount: parseFloat(c.amount), deduction: true,
    })) : undefined,
    summary: [
      { labelEn: "Previous Balance", labelTa: "முன் பாக்கி", amount: previousBalance },
      { labelEn: "Total Sales", labelTa: "மொத்த விற்பனை", amount: totalSales },
      { labelEn: "Total Collections", labelTa: "மொத்த வசூல்", amount: totalCollections, deduction: true },
      { labelEn: "Closing Balance", labelTa: "இறுதி பாக்கி", amount: closingBalance, bold: true },
    ],
    amountInWordsFor: Math.abs(closingBalance),
    signatureLabelEn: "Customer Signature", signatureLabelTa: "வாடிக்கையாளர் கையொப்பம்",
    paper: "thermal80",
  };
  return (
    <BillPreviewDialog isOpen={props.isOpen} onClose={props.onClose}
      title={t("Customer Bill", "வாடிக்கையாளர் பில்")} doc={doc}
      filename={`consolidated-bill-${customer.id}`} />
  );
}
