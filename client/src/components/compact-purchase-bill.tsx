import { useLanguage } from "@/lib/language-context";
import { useShop } from "@/hooks/use-shop";
import type { Purchase, Product } from "@shared/schema";
import type { PartyWithMeta } from "@/types/api";
import { supplierBillDocument } from "@/utils/document-print";
import { BillPreviewDialog } from "./bill-preview-dialog";
import { SupplierBillWhatsAppButton } from "./supplier-bill-whatsapp-button";

export interface PurchaseBillItem extends Omit<Purchase, "unit" | "wastageQuantity"> {
  unit?: string | null; wastageQuantity?: string | number | null;
  product?: Product | null;
  party: PartyWithMeta;
  otherCharges?: string | number | null;
}
export interface SupplierBillProps {
  isOpen: boolean; onClose: () => void; purchases: PurchaseBillItem[];
  party: PartyWithMeta; billNumber: string; totalAmount: number;
  paymentInfo?: { totalPaymentsMade: number; outstandingBalance: number;
    lastPaymentDate?: string;
    paymentBreakdown?: Array<{ type: string; amount: number; date: string }> };
}

export function SupplierBillDialog(props: SupplierBillProps) {
  const { t, language } = useLanguage();
  const { shop } = useShop();
  const { purchases, party, billNumber, totalAmount, paymentInfo } = props;
  const first = purchases[0];
  const commissionPercent = parseFloat(first?.commissionPercent || "0");
  const storedCommission = purchases.reduce((sum, p) => sum + (parseFloat(p.commission || "0") || 0), 0);
  const doc = supplierBillDocument({
    shop: (shop as any) ?? {},
    billNo: billNumber,
    dateTime: (first?.purchaseDate ? new Date(first.purchaseDate) : new Date())
      .toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" }),
    partyName: party.name,
    partySub: [party.address, party.mobile, party.gstNumber ? `GST: ${party.gstNumber}` : ""]
      .filter(Boolean).join(" • ") || undefined,
    items: purchases.map((purchase) => ({
      name: language === "ta"
        ? (purchase.product?.tamilName || purchase.product?.englishName || "பொருள்")
        : (purchase.product?.englishName || purchase.product?.tamilName || "Item"),
      nameSub: language === "ta" ? purchase.product?.englishName : purchase.product?.tamilName,
      qty: parseFloat(purchase.quantity), unit: "kg",
      rate: parseFloat(purchase.price), amount: parseFloat(purchase.total),
    })),
    gross: totalAmount, commissionPercent,
    commission: storedCommission > 0 ? storedCommission : totalAmount * (commissionPercent / 100),
    marketFee: parseFloat(first?.marketFee || "0"),
    transport: parseFloat(first?.transport || "0"),
    iceCharges: parseFloat(first?.iceCharges || "0"),
    boxCharges: parseFloat(first?.boxCharges || "0"),
    otherCharges: parseFloat(String(first?.otherCharges ?? "0")) || 0,
    paid: paymentInfo?.totalPaymentsMade,
    outstanding: paymentInfo?.outstandingBalance,
  });
  const billDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" })
    .format(first?.purchaseDate ? new Date(first.purchaseDate) : new Date());
  return (
    <BillPreviewDialog isOpen={props.isOpen} onClose={props.onClose}
      title={t("Purchase Bill", "கொள்முதல் பில்")} doc={doc}
      filename={`supplier-bill-${billNumber}`}
      extraActions={party.id ? (
        <SupplierBillWhatsAppButton
          partyId={party.id}
          partyName={party.name}
          mobile={party.mobile}
          billNumber={billNumber}
          billDate={billDate}
          paidAmount={paymentInfo?.totalPaymentsMade}
          balancePayable={paymentInfo?.outstandingBalance}
          testId="button-send-supplier-bill-preview"
        />
      ) : undefined} />
  );
}
export function CompactPurchaseBill(props: SupplierBillProps) {
  return <SupplierBillDialog {...props} />;
}
