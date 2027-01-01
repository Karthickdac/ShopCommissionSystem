import { Button } from "@/components/ui/button";
import { MessageCircle } from "lucide-react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { useShop } from "@/hooks/use-shop";
import type { Product, Collection, Place } from "@shared/schema";
import type { CustomerWithBalance } from "@/types/api";
import type { BillDocument } from "@/utils/document-print";
import { BillPreviewDialog } from "./bill-preview-dialog";

interface BillItem {
  productId: number;
  product: Product;
  quantity: number;
  price: number;
  total: number;
}

interface BillTemplateProps {
  isOpen: boolean;
  onClose: () => void;
  billItems: BillItem[];
  customer: CustomerWithBalance | null;
  total: number;
  billNo?: string;
  /** Bill date (reprints); defaults to now. */
  billDate?: string | Date;
  /** Explicit balances when the caller already computed them. */
  previousBalance?: number;
  todayCollection?: number;
  closingBalance?: number;
}

const fmtDateTime = (d: Date) =>
  `${d.toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" })} ${d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })}`;

export function BillTemplate(props: BillTemplateProps) {
  const { isOpen, onClose, billItems, customer, total, billNo } = props;
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const { shop } = useShop();
  const { data: collections = [] } = useQuery<Collection[]>({ queryKey: ["/api/collections"] });
  const { data: places = [] } = useQuery<Place[]>({ queryKey: ["/api/places"] });
  // Payment QR for the bottom of the bill: shop UPI / pay link with the
  // customer's balance amount (null when payments are not set up).
  const { data: billQr } = useQuery<any>({
    queryKey: ["/api/payment-links/bill-qr", customer?.id],
    queryFn: async () => {
      const res = await fetch("/api/payment-links/bill-qr", {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerId: customer!.id }),
      });
      if (!res.ok) return { qr: null };
      return res.json();
    },
    enabled: isOpen && !!customer?.id,
    staleTime: 60_000,
  });

  const billDate = props.billDate ? new Date(props.billDate) : new Date();
  const todayStr = billDate.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const todayCollection = props.todayCollection ?? (customer
    ? collections
        .filter((c) => new Date(c.collectionDate).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) === todayStr && c.customerId === customer.id)
        .reduce((sum, c) => sum + parseFloat(c.amount || "0"), 0)
    : 0);
  const closing = props.closingBalance ?? parseFloat(String(customer?.currentBalance ?? total));
  // Lines must foot: Previous + Bill - Collection = Closing.
  const previous = props.previousBalance ?? closing - total + todayCollection;
  const place = customer ? places.find((pl) => pl.id === customer.placeId) : undefined;
  const partyName = language === "ta"
    ? (customer?.name || "பண விற்பனை")
    : (customer?.englishName || customer?.name || "Cash Sales");

  const doc: BillDocument = {
    shop: (shop as any) ?? {},
    titleEn: "Sales Bill",
    titleTa: "விற்பனை பில்",
    billNo: billNo || undefined,
    dateTime: fmtDateTime(billDate),
    partyLabelEn: "Customer",
    partyLabelTa: "வாடிக்கையாளர்",
    partyName,
    partySub: [
      language === "ta" ? customer?.englishName : customer?.name !== partyName ? customer?.name : "",
      language === "ta" ? place?.tamilName : place?.englishName,
      customer?.mobile,
    ].filter(Boolean).join(" • ") || undefined,
    items: billItems.map((item) => ({
      name: language === "ta"
        ? (item.product.tamilName || item.product.englishName)
        : (item.product.englishName || item.product.tamilName),
      nameSub: language === "ta" ? item.product.englishName : item.product.tamilName,
      qty: item.quantity, unit: "kg", rate: item.price, amount: item.total,
    })),
    summary: [
      { labelEn: "Previous Balance", labelTa: "முன் பாக்கி", amount: previous },
      { labelEn: "Add: Bill Amount", labelTa: "சேர்: பில் தொகை", amount: total },
      ...(todayCollection ? [{ labelEn: "Less: Collection", labelTa: "குறை: வசூல்", amount: todayCollection, deduction: true }] : []),
      { labelEn: "Total Balance", labelTa: "மொத்த பாக்கி", amount: closing, bold: true },
    ],
    amountInWordsFor: Math.abs(closing),
    paymentQr: closing > 0 ? (billQr?.qr ?? null) : null,
    signatureLabelEn: "Customer Signature",
    signatureLabelTa: "வாடிக்கையாளர் கையொப்பம்",
    paper: "thermal80",
  };

  const whatsappMutation = useMutation({
    mutationFn: async () => {
      if (!billNo) throw new Error(t("Bill number missing", "பில் எண் இல்லை"));
      const response = await apiRequest("POST", "/api/sales/whatsapp-confirmation-legacy", {
        customer, billItems, total, billNo, language,
      });
      return response.json();
    },
    onSuccess: (data) => {
      if (data.success) toast({ title: t("WhatsApp message sent!", "WhatsApp செய்தி அனுப்பப்பட்டது!") });
      else throw new Error(t("Failed to send WhatsApp message", "WhatsApp செய்தி அனுப்ப முடியவில்லை"));
    },
    onError: (error: Error) => toast({
      title: t("WhatsApp failed", "WhatsApp தோல்வி"), description: error.message, variant: "destructive",
    }),
  });

  return (
    <BillPreviewDialog
      isOpen={isOpen}
      onClose={onClose}
      title={t("Bill Preview", "பில் முன்னோட்டம்")}
      doc={doc}
      filename={`sales-bill-${billNo || "bill"}`}
      extraActions={customer?.mobile && billNo ? (
        <Button variant="outline" size="sm" disabled={whatsappMutation.isPending}
          className="border-green-300 bg-green-50 hover:bg-green-100"
          onClick={() => whatsappMutation.mutate()}>
          <MessageCircle className="mr-1 h-4 w-4" />
          {whatsappMutation.isPending ? t("Sending...", "அனுப்புகிறது...") : "WhatsApp"}
        </Button>
      ) : undefined}
    />
  );
}
