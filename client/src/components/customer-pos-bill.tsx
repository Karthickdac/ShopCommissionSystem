import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer, X } from "lucide-react";
import { useLanguage } from "@/lib/language-context";
import { useQuery } from "@tanstack/react-query";
import type { Shop } from "@shared/schema";
import { printBillDocument } from "@/utils/document-print";

interface Sale {
  id: number;
  billNo: string;
  productId: number;
  quantity: string;
  price: string;
  total: string;
  saleDate: string;
  product: {
    tamilName: string;
    englishName: string;
  };
}

interface Collection {
  id: number;
  amount: string;
  collectionDate: string;
  notes?: string;
}

interface Customer {
  id: number;
  name: string;
  englishName: string;
}

interface CustomerPosBillProps {
  isOpen: boolean;
  onClose: () => void;
  customer: Customer;
  sales: Sale[];
  collections: Collection[];
  previousBalance: number;
  totalSales: number;
  totalCollections: number;
  closingBalance: number;
  dateRange: {
    startDate: string;
    endDate: string;
  };
}

export function CustomerPosBill({
  isOpen,
  onClose,
  customer,
  sales,
  collections,
  previousBalance,
  totalSales,
  totalCollections,
  closingBalance,
  dateRange
}: CustomerPosBillProps) {
  const { t, language } = useLanguage();

  const { data: shops = [] } = useQuery<Shop[]>({
    queryKey: ["/api/shops"],
  });

  const currentShop = shops[0];

  const formatDate = (date: Date) => {
    return date.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
  };

  const printBill = () => {
    printBillDocument({
      shop: currentShop ?? {},
      titleEn: "Consolidated Bill",
      titleTa: "மொத்த பில்",
      dateTime: `${formatDate(new Date(dateRange.startDate))} - ${formatDate(new Date(dateRange.endDate))}`,
      partyLabelEn: "Customer",
      partyLabelTa: "வாடிக்கையாளர்",
      partyName: customer.name,
      partySub: customer.englishName !== customer.name ? customer.englishName : undefined,
      items: sales.map((sale) => ({
        name: sale.product?.tamilName || sale.product?.englishName || "மீன்",
        nameSub: `${sale.billNo} • ${formatDate(new Date(sale.saleDate))}${sale.product?.englishName ? ` • ${sale.product.englishName}` : ""}`,
        qty: parseFloat(sale.quantity), unit: "kg",
        rate: parseFloat(sale.price), amount: parseFloat(sale.total),
      })),
      summary: [
        { labelEn: "Previous Balance", labelTa: "முன் பாக்கி", amount: previousBalance },
        { labelEn: "Total Sales", labelTa: "மொத்த விற்பனை", amount: totalSales },
        { labelEn: "Total Collections", labelTa: "மொத்த வசூல்", amount: totalCollections, deduction: true },
        { labelEn: "Closing Balance", labelTa: "இறுதி பாக்கி", amount: closingBalance, bold: true },
      ],
      amountInWordsFor: Math.abs(closingBalance),
      paper: "thermal80",
    });
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-lg font-semibold">
            {t("Customer Bill", "வாடிக்கையாளர் பில்")}
          </h2>
          <div className="flex gap-2">
            <Button
              onClick={printBill}
              variant="default"
              size="sm"
              data-testid="button-print-customer-bill"
            >
              <Printer className="h-4 w-4 mr-2" />
              {t("Print", "அச்சிடு")}
            </Button>
            <Button onClick={onClose} variant="ghost" size="sm" data-testid="button-close-customer-bill">
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div id="customer-pos-bill-content" className="font-mono text-sm">
          {/* Header */}
          <div className="header text-center mb-4 border-b-2 border-dashed pb-4">
            <div className="shop-name text-lg font-bold mb-2">
              {currentShop?.name || "Fish Market PRO"}
            </div>
            {currentShop?.address && (
              <div className="text-xs">{currentShop.address}</div>
            )}
            {currentShop?.phone && currentShop.phone.length > 0 && (
              <div className="text-xs">{currentShop.phone[0]}</div>
            )}
            <div className="bill-type text-sm font-bold mt-3">
              {t("CUSTOMER STATEMENT", "வாடிக்கையாளர் அறிக்கை")}
            </div>
          </div>

          {/* Customer Info */}
          <div className="customer-info mb-4 border-b border-dashed pb-4">
            <div className="row flex justify-between mb-1">
              <span className="font-bold">{t("Customer", "வாடிக்கையாளர்")}:</span>
              <span>{language === 'ta' ? customer.name : customer.englishName}</span>
            </div>
            <div className="row flex justify-between mb-1">
              <span className="font-bold">{t("Date", "தேதி")}:</span>
              <span>{formatDate(new Date())}</span>
            </div>
            <div className="row flex justify-between">
              <span className="font-bold">{t("Period", "காலம்")}:</span>
              <span>{dateRange.startDate} to {dateRange.endDate}</span>
            </div>
          </div>

          {/* Previous Balance */}
          <div className="mb-4">
            <div className="row flex justify-between font-bold text-base" data-testid="text-previous-balance">
              <span>{t("Previous Balance", "முந்தைய இருப்பு")}:</span>
              <span>₹{previousBalance.toFixed(2)}</span>
            </div>
          </div>

          {/* Sales Section */}
          {sales.length > 0 && (
            <div className="mb-4">
              <div className="section-title font-bold border-b pb-1 mb-2">
                {t("Sales Details", "விற்பனை விவரங்கள்")}
              </div>
              {sales.map((sale, index) => (
                <div key={sale.id} className="item mb-3">
                  <div className="item-name font-bold">
                    {language === 'ta' ? sale.product.tamilName : sale.product.englishName}
                  </div>
                  <div className="item-details flex justify-between text-xs pl-4">
                    <span>{parseFloat(sale.quantity).toFixed(2)} kg @ ₹{parseFloat(sale.price).toFixed(2)}</span>
                    <span className="font-bold">₹{parseFloat(sale.total).toFixed(2)}</span>
                  </div>
                  <div className="text-xs pl-4 text-gray-600">
                    {sale.billNo} - {new Date(sale.saleDate).toLocaleDateString('en-GB')}
                  </div>
                </div>
              ))}
              <div className="row flex justify-between font-bold border-t pt-2 mt-2" data-testid="text-total-sales">
                <span>{t("Total Sales", "மொத்த விற்பனை")}:</span>
                <span>₹{totalSales.toFixed(2)}</span>
              </div>
            </div>
          )}

          {/* Collections Section */}
          {collections.length > 0 && (
            <div className="mb-4">
              <div className="section-title font-bold border-b pb-1 mb-2">
                {t("Collection Details", "வசூல் விவரங்கள்")}
              </div>
              {collections.map((collection) => (
                <div key={collection.id} className="row flex justify-between mb-2">
                  <span className="text-xs">
                    {new Date(collection.collectionDate).toLocaleDateString('en-GB')}
                    {collection.notes && ` - ${collection.notes}`}
                  </span>
                  <span className="font-bold">₹{parseFloat(collection.amount).toFixed(2)}</span>
                </div>
              ))}
              <div className="row flex justify-between font-bold border-t pt-2 mt-2" data-testid="text-total-collections">
                <span>{t("Total Collections", "மொத்த வசூல்")}:</span>
                <span>₹{totalCollections.toFixed(2)}</span>
              </div>
            </div>
          )}

          {/* Totals */}
          <div className="totals border-t-2 border-dashed pt-4 mt-4">
            <div className="row flex justify-between mb-2">
              <span>{t("Previous Balance", "முந்தைய இருப்பு")}:</span>
              <span>₹{previousBalance.toFixed(2)}</span>
            </div>
            <div className="row flex justify-between mb-2">
              <span>{t("Add: Sales", "சேர்: விற்பனை")}:</span>
              <span>₹{totalSales.toFixed(2)}</span>
            </div>
            <div className="row flex justify-between mb-2">
              <span>{t("Less: Collections", "குறை: வசூல்")}:</span>
              <span>₹{totalCollections.toFixed(2)}</span>
            </div>
            <div className="grand-total row flex justify-between text-base font-bold border-t-2 border-b-2 py-2 mt-2" data-testid="text-closing-balance">
              <span>{t("Closing Balance", "இறுதி இருப்பு")}:</span>
              <span>₹{closingBalance.toFixed(2)}</span>
            </div>
          </div>

          {/* Footer */}
          <div className="footer text-center border-t-2 border-dashed pt-4 mt-4 text-xs">
            <div className="mb-2">{t("Thank you for your business!", "உங்கள் வியாபாரத்திற்கு நன்றி!")}</div>
            <div>{t("Visit Again", "மீண்டும் வாருங்கள்")}</div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
