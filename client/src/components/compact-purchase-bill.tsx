import React from 'react';
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/lib/language-context";
import { type Purchase, type Product, type Party, type Shop } from "@shared/schema";
import { Printer, Download, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import type { PartyWithMeta } from "@/types/api";
import { printBillDocument, supplierBillDocument } from "@/utils/document-print";

export interface PurchaseBillItem extends Purchase {
  product?: Product | null;
  party: PartyWithMeta;
  otherCharges?: string | number | null;
}

interface CompactPurchaseBillProps {
  isOpen: boolean;
  onClose: () => void;
  purchases: PurchaseBillItem[];
  party: PartyWithMeta;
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
  // Server derives commission amount from commissionPercent; display both as stored.
  const commissionPercent = parseFloat(firstPurchase?.commissionPercent || "0");
  const marketFee = parseFloat(firstPurchase?.marketFee || "0");
  const transport = parseFloat(firstPurchase?.transport || "0");
  const iceCharges = parseFloat(firstPurchase?.iceCharges || "0");
  const boxCharges = parseFloat(firstPurchase?.boxCharges || "0");
  const otherCharges = parseFloat(String(firstPurchase?.otherCharges ?? "0")) || 0;
  
  const storedCommission = purchases.reduce((sum, p) => sum + (parseFloat(p.commission || "0") || 0), 0);
  const commission = storedCommission > 0 ? storedCommission : totalAmount * (commissionPercent / 100);
  const totalCharges = commission + marketFee + transport + iceCharges + boxCharges + otherCharges;
  const netPayable = totalAmount - totalCharges;

  const formatDate = (date: Date) => {
    return date.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: '2-digit', 
      year: '2-digit'
    });
  };

  const handlePrint = () => {
    printBillDocument(supplierBillDocument({
      shop: currentShop ?? {},
      billNo: billNumber,
      dateTime: formatDate(firstPurchase?.purchaseDate ? new Date(firstPurchase.purchaseDate) : new Date()),
      partyName: party.name,
      partySub: [party.mobile, party.gstNumber ? `GST: ${party.gstNumber}` : ""].filter(Boolean).join(" • ") || undefined,
      items: purchases.map((purchase) => ({
        name: purchase.product?.tamilName || purchase.product?.englishName || "மீன்",
        nameSub: purchase.product?.englishName,
        qty: parseFloat(purchase.quantity), unit: "kg",
        rate: parseFloat(purchase.price), amount: parseFloat(purchase.total),
      })),
      gross: totalAmount, commissionPercent, commission, marketFee, transport,
      iceCharges, boxCharges, otherCharges,
      paid: paymentInfo?.totalPaymentsMade,
      outstanding: paymentInfo?.outstandingBalance,
    }));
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
          {/* Enhanced Header */}
          <div className="header">
            <div className="company-name">{currentShop?.name || "K.M.M. FISH TRADERS"}</div>
            <div className="tagline">{t("Premium Fish Commission Agent", "முதன்மை மீன் கமிஷன் ஏஜென்ட்")}</div>
            <div className="address" style={{ marginTop: '6px', lineHeight: '1.3' }}>
              {currentShop?.address || "No. 11, Solai Hall Theatre (Opp), Fish Market, Dindigul - 624001"}
            </div>
            {currentShop?.phone && currentShop.phone.length > 0 && (
              <div className="address" style={{ fontWeight: '600', color: '#2563eb' }}>
                📞 Ph: {String(currentShop.phone)}
              </div>
            )}
            {currentShop?.gstNumber && (
              <div className="address" style={{ fontWeight: '600', color: '#059669' }}>
                🏢 GST: {currentShop.gstNumber}
              </div>
            )}
          </div>

          {/* Enhanced Bill Details */}
          <div className="bill-details">
            <div>
              <div style={{ marginBottom: '6px' }}>
                <strong style={{ color: '#2563eb' }}>📋 Bill No:</strong> 
                <span style={{ fontWeight: 'bold', marginLeft: '8px' }}>{billNumber}</span>
              </div>
              <div style={{ marginBottom: '6px' }}>
                <strong style={{ color: '#2563eb' }}>📅 Date:</strong> 
                <span style={{ marginLeft: '8px' }}>{formatDate(new Date())}</span>
              </div>
              <div>
                <strong style={{ color: '#2563eb' }}>🏪 Supplier:</strong> 
                <span style={{ fontWeight: 'bold', marginLeft: '8px' }}>{party.name}</span>
              </div>
            </div>
            <div>
              <div style={{ marginBottom: '6px' }}>
                <strong style={{ color: '#059669' }}>📱 Mobile:</strong> 
                <span style={{ marginLeft: '8px' }}>{party.mobile || 'N/A'}</span>
              </div>
              <div style={{ marginBottom: '6px' }}>
                <strong style={{ color: '#059669' }}>📦 Items:</strong> 
                <span style={{ fontWeight: 'bold', marginLeft: '8px' }}>{purchases.length}</span>
              </div>
              {party.gstNumber && (
                <div>
                  <strong style={{ color: '#059669' }}>🏢 GST:</strong> 
                  <span style={{ marginLeft: '8px' }}>{party.gstNumber}</span>
                </div>
              )}
            </div>
          </div>

          {/* Items Table */}
          <table className="items-table">
            <thead>
              <tr>
                <th style={{ width: "8%" }}>{t("S.No", "வ.எண்")}</th>
                <th style={{ width: "40%" }}>{t("Fish Type", "மீன் வகை")}</th>
                <th style={{ width: "15%" }}>{t("Rate/Kg", "விலை/கிலோ")}</th>
                <th style={{ width: "15%" }}>{t("Qty (Kg)", "அளவு (கிலோ)")}</th>
                <th style={{ width: "22%" }}>{t("Amount (₹)", "தொகை (₹)")}</th>
              </tr>
            </thead>
            <tbody>
              {purchases.map((purchase, index) => (
                <tr key={index} style={{ backgroundColor: index % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                  <td style={{ textAlign: 'center', fontWeight: 'bold', color: '#000000' }}>{index + 1}</td>
                  <td>
                    <div style={{ fontWeight: 'bold', color: '#000000', marginBottom: '2px' }}>
                      {purchase.product?.tamilName || 'மீன்'}
                    </div>
                    <div style={{ fontSize: '10px', color: '#333333', fontStyle: 'italic', fontWeight: '500' }}>
                      {purchase.product?.englishName || 'Fish'}
                    </div>
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 'bold', color: '#000000' }}>₹{parseFloat(purchase.price).toFixed(2)}</td>
                  <td style={{ textAlign: 'center', fontWeight: 'bold', color: '#000000' }}>{parseFloat(purchase.quantity).toFixed(2)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 'bold', color: '#000000' }}>₹{parseFloat(purchase.total).toFixed(2)}</td>
                </tr>
              ))}
              <tr style={{ backgroundColor: '#dbeafe', borderTop: '2px solid #2563eb' }}>
                <td colSpan={4} style={{ textAlign: 'right', fontWeight: 'bold', color: '#1e40af', fontSize: '12px' }}>
                  {t("Gross Total:", "மொத்த தொகை:")}
                </td>
                <td style={{ textAlign: 'right', fontWeight: 'bold', color: '#1e40af', fontSize: '13px' }}>
                  ₹{totalAmount.toFixed(2)}
                </td>
              </tr>
            </tbody>
          </table>

          {/* Enhanced Charges Section */}
          <div className="charges-section">
            <div className="charges-box">
              <h4>{t("CHARGES & DEDUCTIONS", "கட்டணங்கள் & கழிவுகள்")}</h4>
              <div className="charge-line">
                <span>💰 {t("Commission", "கமிஷன்")} ({commissionPercent}%)</span>
                <span style={{ fontWeight: 'bold', color: '#dc2626' }}>₹{commission.toFixed(2)}</span>
              </div>
              <div className="charge-line">
                <span>🏪 {t("Market Fee", "சந்தை கட்டணம்")}</span>
                <span style={{ fontWeight: 'bold', color: '#dc2626' }}>₹{marketFee.toFixed(2)}</span>
              </div>
              <div className="charge-line">
                <span>🚛 {t("Transport", "போக்குவரத்து")}</span>
                <span style={{ fontWeight: 'bold', color: '#dc2626' }}>₹{transport.toFixed(2)}</span>
              </div>
              <div className="charge-line">
                <span>🧊 {t("ICE Charges", "பனிக்கு கட்டணம்")}</span>
                <span style={{ fontWeight: 'bold', color: '#dc2626' }}>₹{iceCharges.toFixed(2)}</span>
              </div>
              <div className="charge-line">
                <span>📦 {t("Box Charges", "பெட்டி கட்டணம்")}</span>
                <span style={{ fontWeight: 'bold', color: '#dc2626' }}>₹{boxCharges.toFixed(2)}</span>
              </div>
              <div className="total-row" style={{ marginTop: '8px', borderTop: '2px solid #059669', color: '#047857' }}>
                <span>{t("Total Charges:", "மொத்த கட்டணம்:")}</span>
                <span>₹{totalCharges.toFixed(2)}</span>
              </div>
            </div>

            <div className="charges-box" style={{ border: '2px solid #2563eb', background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)' }}>
              <h4 style={{ color: '#2563eb' }}>{t("PAYMENT SUMMARY", "பணம் சுருக்கம்")}</h4>
              <div className="charge-line">
                <span>💰 {t("Gross Amount:", "மொத்த தொகை:")}</span>
                <span style={{ fontWeight: 'bold', color: '#1e40af' }}>₹{totalAmount.toFixed(2)}</span>
              </div>
              <div className="charge-line" style={{ color: '#dc2626' }}>
                <span>➖ {t("Total Charges", "மொத்த கட்டணம்")}</span>
                <span style={{ fontWeight: 'bold' }}>₹{totalCharges.toFixed(2)}</span>
              </div>
              <div className="total-row" style={{ 
                backgroundColor: '#10b981', 
                color: 'white', 
                padding: '8px', 
                borderRadius: '6px',
                marginTop: '8px',
                fontSize: '14px'
              }}>
                <span>💵 {t("Net Payable:", "நிகர செலுத்த வேண்டிய:")}</span>
                <span style={{ fontSize: '16px' }}>₹{netPayable.toFixed(2)}</span>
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