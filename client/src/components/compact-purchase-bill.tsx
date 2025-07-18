import React from 'react';
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/lib/language-context";
import { type Purchase, type Product, type Party, type Shop } from "@shared/schema";
import { Printer, Download, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";

interface PurchaseBillItem extends Purchase {
  product: Product;
  party: Party;
}

interface CompactPurchaseBillProps {
  isOpen: boolean;
  onClose: () => void;
  purchases: PurchaseBillItem[];
  party: Party;
  billNumber: string;
  totalAmount: number;
  paymentInfo?: {
    totalPaymentsMade: number;
    outstandingBalance: number;
  };
}

export function CompactPurchaseBill({ 
  isOpen, 
  onClose, 
  purchases, 
  party, 
  billNumber, 
  totalAmount,
  paymentInfo 
}: CompactPurchaseBillProps) {
  const { t } = useLanguage();

  const { data: shops } = useQuery<Shop[]>({
    queryKey: ["/api/shops"],
  });

  const currentShop = shops?.[0];
  
  // Extract business charges from first purchase
  const firstPurchase = purchases[0];
  const commissionPercent = parseFloat(firstPurchase?.commission || "10");
  const marketFee = parseFloat(firstPurchase?.marketFee || "0");
  const transport = parseFloat(firstPurchase?.transport || "0");
  const iceCharges = parseFloat(firstPurchase?.iceCharges || "0");
  const boxCharges = parseFloat(firstPurchase?.boxCharges || "0");
  
  // Calculate commission as percentage of total amount
  const commission = totalAmount * (commissionPercent / 100);
  const totalCharges = commission + marketFee + transport + iceCharges + boxCharges;
  const netPayable = totalAmount - totalCharges;

  const formatDate = (date: Date) => {
    return date.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: '2-digit', 
      year: '2-digit'
    });
  };

  const handlePrint = () => {
    const printContent = document.getElementById('compact-bill-content');
    if (printContent) {
      const printWindow = window.open('', '', 'width=794,height=1123');
      if (printWindow) {
        printWindow.document.write(`
          <!DOCTYPE html>
          <html>
          <head>
            <title>Purchase Bill - ${billNumber}</title>
            <style>
              * { margin: 0; padding: 0; box-sizing: border-box; }
              body { 
                font-family: Arial, sans-serif; 
                font-size: 11px; 
                line-height: 1.2;
                color: #000;
                background: white;
              }
              .bill-container {
                max-width: 210mm;
                margin: 0 auto;
                padding: 10mm;
                background: white;
              }
              .header {
                text-align: center;
                border: 2px solid #000;
                padding: 8px;
                margin-bottom: 8px;
              }
              .company-name { font-size: 16px; font-weight: bold; margin: 2px 0; }
              .tagline { font-size: 12px; margin: 2px 0; }
              .address { font-size: 10px; margin: 1px 0; }
              .bill-details { 
                display: grid; 
                grid-template-columns: 1fr 1fr; 
                gap: 10px; 
                margin-bottom: 8px;
                font-size: 10px;
              }
              .items-table { 
                width: 100%; 
                border-collapse: collapse; 
                margin-bottom: 8px;
                font-size: 10px;
              }
              .items-table th, .items-table td { 
                border: 1px solid #000; 
                padding: 3px; 
                text-align: left;
              }
              .items-table th { 
                background: #f0f0f0; 
                font-weight: bold; 
                text-align: center;
              }
              .charges-section { 
                display: grid; 
                grid-template-columns: 1fr 1fr; 
                gap: 10px; 
                margin-bottom: 8px;
                font-size: 10px;
              }
              .charges-box { 
                border: 1px solid #000; 
                padding: 6px; 
              }
              .total-row { 
                display: flex; 
                justify-content: space-between; 
                font-weight: bold; 
                border-top: 2px solid #000; 
                padding-top: 4px;
              }
              @media print {
                body { font-size: 10px; }
                .bill-container { padding: 5mm; }
                @page { size: A4; margin: 5mm; }
              }
            </style>
          </head>
          <body>
            ${printContent.innerHTML}
          </body>
          </html>
        `);
        printWindow.document.close();
        printWindow.print();
        printWindow.close();
      }
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between">
            <span>{t("Purchase Bill", "கொள்முதல் பில்")}</span>
            <div className="flex space-x-2">
              <Button variant="outline" size="sm" onClick={handlePrint}>
                <Printer className="h-4 w-4 mr-2" />
                {t("Print", "அச்சிடு")}
              </Button>
              <Button variant="ghost" size="sm" onClick={onClose}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          </DialogTitle>
        </DialogHeader>

        <div id="compact-bill-content" className="bill-container bg-white text-black">
          {/* Compact Header */}
          <div className="header">
            <div className="text-xs">श्री राजा करुप्पन्नासामी तुणै</div>
            <div className="company-name">{currentShop?.name || "K.M.M. FISH TRADERS"}</div>
            <div className="tagline">{t("Fish Commission Agent", "மீன் கமிஷன் ஏஜென்ட்")}</div>
            <div className="address">{currentShop?.address || "No. 11, Solai Hall Theatre (Opp), Fish Market, Dindigul - 624001"}</div>
            {currentShop?.phone && currentShop.phone.length > 0 && (
              <div className="address">Ph: {currentShop.phone.join(" / ")}</div>
            )}
            {currentShop?.gstNumber && (
              <div className="address">GST: {currentShop.gstNumber}</div>
            )}
          </div>

          {/* Bill Details */}
          <div className="bill-details">
            <div>
              <div><strong>Bill No:</strong> {billNumber}</div>
              <div><strong>Date:</strong> {formatDate(new Date())}</div>
              <div><strong>Party:</strong> {party.name}</div>
            </div>
            <div>
              <div><strong>Mobile:</strong> {party.mobile || 'N/A'}</div>
              <div><strong>Boxes:</strong> {purchases.length}</div>
              {party.gstNumber && (
                <div><strong>GST:</strong> {party.gstNumber}</div>
              )}
            </div>
          </div>

          {/* Items Table */}
          <table className="items-table">
            <thead>
              <tr>
                <th width="8%">{t("S.No", "வ.எண்")}</th>
                <th width="40%">{t("Fish Type", "மீன் வகை")}</th>
                <th width="15%">{t("Rate/Kg", "விலை/கிலோ")}</th>
                <th width="15%">{t("Qty (Kg)", "அளவு (கிலோ)")}</th>
                <th width="22%">{t("Amount (₹)", "தொகை (₹)")}</th>
              </tr>
            </thead>
            <tbody>
              {purchases.map((purchase, index) => (
                <tr key={index}>
                  <td style={{ textAlign: 'center' }}>{index + 1}</td>
                  <td>
                    <div style={{ fontWeight: 'bold' }}>{purchase.product?.tamilName || 'மீன்'}</div>
                    <div style={{ fontSize: '9px', color: '#666' }}>{purchase.product?.englishName || 'Fish'}</div>
                  </td>
                  <td style={{ textAlign: 'right' }}>₹{parseFloat(purchase.price).toFixed(2)}</td>
                  <td style={{ textAlign: 'center' }}>{parseFloat(purchase.quantity).toFixed(2)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 'bold' }}>₹{parseFloat(purchase.total).toFixed(2)}</td>
                </tr>
              ))}
              <tr style={{ backgroundColor: '#f0f0f0' }}>
                <td colSpan={4} style={{ textAlign: 'right', fontWeight: 'bold' }}>{t("Gross Total:", "மொத்த தொகை:")}</td>
                <td style={{ textAlign: 'right', fontWeight: 'bold' }}>₹{totalAmount.toFixed(2)}</td>
              </tr>
            </tbody>
          </table>

          {/* Charges Section */}
          <div className="charges-section">
            <div className="charges-box">
              <div style={{ fontWeight: 'bold', marginBottom: '4px', textAlign: 'center' }}>{t("CHARGES", "கட்டணங்கள்")}</div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{t("Commission", "கமிஷன்")} ({commissionPercent}%)</span>
                <span>₹{commission.toFixed(2)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{t("Market Fee", "சந்தை கட்டணம்")}</span>
                <span>₹{marketFee.toFixed(2)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{t("Transport", "போக்குவரத்து")}</span>
                <span>₹{transport.toFixed(2)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{t("ICE Charges", "பனிக்கு கட்டணம்")}</span>
                <span>₹{iceCharges.toFixed(2)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{t("Box Charges", "பெட்டி கட்டணம்")}</span>
                <span>₹{boxCharges.toFixed(2)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold', borderTop: '1px solid #000', paddingTop: '2px', marginTop: '2px' }}>
                <span>{t("Total Charges:", "மொத்த கட்டணம்:")}</span>
                <span>₹{totalCharges.toFixed(2)}</span>
              </div>
            </div>

            <div className="charges-box">
              <div style={{ fontWeight: 'bold', marginBottom: '4px', textAlign: 'center' }}>{t("PAYMENT SUMMARY", "பணம் சுருக்கம்")}</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                <span>{t("Gross Amount:", "மொத்த தொகை:")}</span>
                <span style={{ fontWeight: 'bold' }}>₹{totalAmount.toFixed(2)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                <span>{t("Less: Charges", "கழித்தல்: கட்டணம்")}</span>
                <span style={{ color: '#dc2626' }}>-₹{totalCharges.toFixed(2)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold', fontSize: '12px', backgroundColor: '#dcfce7', padding: '4px', borderRadius: '2px' }}>
                <span>{t("Net Payable:", "நிகர செலுத்த வேண்டிய:")}</span>
                <span>₹{netPayable.toFixed(2)}</span>
              </div>
              {paymentInfo && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '4px' }}>
                    <span>{t("Paid:", "செலுத்திய:")}</span>
                    <span>₹{paymentInfo.totalPaymentsMade.toFixed(2)}</span>
                  </div>
                  <div style={{ 
                    display: 'flex', 
                    justifyContent: 'space-between', 
                    fontWeight: 'bold', 
                    backgroundColor: paymentInfo.outstandingBalance > 0 ? '#fef2f2' : '#dcfce7',
                    padding: '4px',
                    borderRadius: '2px',
                    marginTop: '4px'
                  }}>
                    <span>{paymentInfo.outstandingBalance > 0 ? t("Outstanding:", "நிலுவை:") : t("Excess:", "அதிகம்:")}</span>
                    <span>₹{Math.abs(paymentInfo.outstandingBalance).toFixed(2)}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Footer */}
          <div style={{ borderTop: '1px solid #000', paddingTop: '8px', fontSize: '10px', textAlign: 'center' }}>
            <div>{t("Thank you for your business!", "உங்கள் வணிகத்திற்கு நன்றி!")}</div>
            <div style={{ marginTop: '4px', fontSize: '9px', color: '#666' }}>
              {t("Generated on:", "உருவாக்கப்பட்ட தேதி:")} {new Date().toLocaleString('en-GB')}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}