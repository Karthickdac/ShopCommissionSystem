import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer, X } from "lucide-react";
import { useLanguage } from "@/lib/language-context";
import { useQuery } from "@tanstack/react-query";
import type { Shop } from "@shared/schema";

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
    const printWindow = window.open('', '_blank');
    if (printWindow) {
      // Generate HTML with proper Tamil support
      const shopName = currentShop?.tamilName || currentShop?.name || "Fish Trading POS";
      const customerName = language === 'ta' ? customer.name : customer.englishName;
      
      // Generate sales items HTML
      const salesItemsHTML = sales.map(sale => `
        <div class="item">
          <div class="item-name">${language === 'ta' ? sale.product.tamilName : sale.product.englishName}</div>
          <div class="item-details">
            <span>${parseFloat(sale.quantity).toFixed(2)} kg @ ₹${parseFloat(sale.price).toFixed(2)}</span>
            <span style="font-weight: bold;">₹${parseFloat(sale.total).toFixed(2)}</span>
          </div>
          <div style="font-size: 11px; padding-left: 10px; color: #666;">
            ${sale.billNo} - ${new Date(sale.saleDate).toLocaleDateString('en-GB')}
          </div>
        </div>
      `).join('');
      
      // Generate collections HTML
      const collectionsHTML = collections.map(collection => `
        <div class="row">
          <span style="font-size: 11px;">
            ${new Date(collection.collectionDate).toLocaleDateString('en-GB')}
            ${collection.notes ? ` - ${collection.notes}` : ''}
          </span>
          <span style="font-weight: bold;">₹${parseFloat(collection.amount).toFixed(2)}</span>
        </div>
      `).join('');
      
      printWindow.document.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="UTF-8">
            <title>${language === 'ta' ? 'வாடிக்கையாளர் பில்' : 'Customer Bill'} - ${customerName}</title>
            <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Tamil:wght@400;700&display=swap" rel="stylesheet">
            <style>
              @page {
                size: 80mm auto;
                margin: 0;
              }
              body {
                font-family: 'Noto Sans Tamil', 'Courier New', monospace;
                font-size: 12px;
                line-height: 1.4;
                margin: 0;
                padding: 10mm;
                width: 80mm;
                box-sizing: border-box;
              }
              .header {
                text-align: center;
                margin-bottom: 10px;
                border-bottom: 2px dashed #000;
                padding-bottom: 10px;
              }
              .shop-name {
                font-size: 16px;
                font-weight: bold;
                margin-bottom: 5px;
              }
              .bill-type {
                font-size: 14px;
                font-weight: bold;
                margin: 5px 0;
              }
              .customer-info {
                margin: 10px 0;
                border-bottom: 1px dashed #000;
                padding-bottom: 10px;
              }
              .row {
                display: flex;
                justify-content: space-between;
                margin: 3px 0;
              }
              .section-title {
                font-weight: bold;
                margin: 10px 0 5px 0;
                border-bottom: 1px solid #000;
                padding-bottom: 3px;
              }
              .item {
                margin: 5px 0;
              }
              .item-name {
                font-weight: bold;
              }
              .item-details {
                display: flex;
                justify-content: space-between;
                font-size: 11px;
                padding-left: 10px;
              }
              .totals {
                border-top: 2px dashed #000;
                margin-top: 10px;
                padding-top: 10px;
              }
              .grand-total {
                font-size: 14px;
                font-weight: bold;
                border-top: 2px solid #000;
                border-bottom: 2px solid #000;
                padding: 5px 0;
                margin-top: 5px;
              }
              .footer {
                text-align: center;
                margin-top: 15px;
                border-top: 2px dashed #000;
                padding-top: 10px;
                font-size: 11px;
              }
              @media print {
                body {
                  width: 80mm;
                }
              }
            </style>
          </head>
          <body>
            <!-- Header -->
            <div class="header">
              <div class="shop-name">${shopName}</div>
              ${currentShop?.address ? `<div style="font-size: 10px;">${currentShop.address}</div>` : ''}
              ${currentShop?.phone && currentShop.phone.length > 0 ? `<div style="font-size: 10px;">${currentShop.phone[0]}</div>` : ''}
              <div class="bill-type">${language === 'ta' ? 'வாடிக்கையாளர் அறிக்கை' : 'CUSTOMER STATEMENT'}</div>
            </div>

            <!-- Customer Info -->
            <div class="customer-info">
              <div class="row">
                <span style="font-weight: bold;">${language === 'ta' ? 'வாடிக்கையாளர்' : 'Customer'}:</span>
                <span>${customerName}</span>
              </div>
              <div class="row">
                <span style="font-weight: bold;">${language === 'ta' ? 'தேதி' : 'Date'}:</span>
                <span>${formatDate(new Date())}</span>
              </div>
              <div class="row">
                <span style="font-weight: bold;">${language === 'ta' ? 'காலம்' : 'Period'}:</span>
                <span>${dateRange.startDate} ${language === 'ta' ? 'முதல்' : 'to'} ${dateRange.endDate}</span>
              </div>
            </div>

            <!-- Previous Balance -->
            <div style="margin-bottom: 10px;">
              <div class="row" style="font-weight: bold; font-size: 14px;">
                <span>${language === 'ta' ? 'முந்தைய இருப்பு' : 'Previous Balance'}:</span>
                <span>₹${previousBalance.toFixed(2)}</span>
              </div>
            </div>

            <!-- Sales Section -->
            ${sales.length > 0 ? `
              <div style="margin-bottom: 10px;">
                <div class="section-title">${language === 'ta' ? 'விற்பனை விவரங்கள்' : 'Sales Details'}</div>
                ${salesItemsHTML}
                <div class="row" style="font-weight: bold; border-top: 1px solid #000; padding-top: 5px; margin-top: 5px;">
                  <span>${language === 'ta' ? 'மொத்த விற்பனை' : 'Total Sales'}:</span>
                  <span>₹${totalSales.toFixed(2)}</span>
                </div>
              </div>
            ` : ''}

            <!-- Collections Section -->
            ${collections.length > 0 ? `
              <div style="margin-bottom: 10px;">
                <div class="section-title">${language === 'ta' ? 'வசூல் விவரங்கள்' : 'Collection Details'}</div>
                ${collectionsHTML}
                <div class="row" style="font-weight: bold; border-top: 1px solid #000; padding-top: 5px; margin-top: 5px;">
                  <span>${language === 'ta' ? 'மொத்த வசூல்' : 'Total Collections'}:</span>
                  <span>₹${totalCollections.toFixed(2)}</span>
                </div>
              </div>
            ` : ''}

            <!-- Totals -->
            <div class="totals">
              <div class="row">
                <span>${language === 'ta' ? 'முந்தைய இருப்பு' : 'Previous Balance'}:</span>
                <span>₹${previousBalance.toFixed(2)}</span>
              </div>
              <div class="row">
                <span>${language === 'ta' ? 'சேர்: விற்பனை' : 'Add: Sales'}:</span>
                <span>₹${totalSales.toFixed(2)}</span>
              </div>
              <div class="row">
                <span>${language === 'ta' ? 'குறை: வசூல்' : 'Less: Collections'}:</span>
                <span>₹${totalCollections.toFixed(2)}</span>
              </div>
              <div class="grand-total row">
                <span>${language === 'ta' ? 'இறுதி இருப்பு' : 'Closing Balance'}:</span>
                <span>₹${closingBalance.toFixed(2)}</span>
              </div>
            </div>

            <!-- Footer -->
            <div class="footer">
              <div style="margin-bottom: 5px;">${language === 'ta' ? 'உங்கள் வியாபாரத்திற்கு நன்றி!' : 'Thank you for your business!'}</div>
              <div>${language === 'ta' ? 'மீண்டும் வாருங்கள்' : 'Visit Again'}</div>
            </div>
          </body>
        </html>
      `);
      printWindow.document.close();
      printWindow.focus();
      setTimeout(() => {
        printWindow.print();
        printWindow.close();
      }, 250);
    }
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
              {currentShop?.name || "Fish Trading POS"}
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
