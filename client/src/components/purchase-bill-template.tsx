import React from 'react';
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/lib/language-context";
import { type Purchase, type Product, type Party, type Shop } from "@shared/schema";
import { Printer, Download } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import type { PartyWithMeta } from "@/types/api";
import { printBillDocument, downloadBillPDF, supplierBillDocument } from "@/utils/document-print";

export interface PurchaseBillItem extends Purchase {
  product?: Product | null;
  party: PartyWithMeta;
  otherCharges?: string | number | null;
}

interface PurchaseBillTemplateProps {
  isOpen: boolean;
  onClose: () => void;
  purchases: PurchaseBillItem[];
  party: PartyWithMeta;
  billNumber: string;
  totalAmount: number;
  paymentInfo?: {
    totalPaymentsMade: number;
    outstandingBalance: number;
    lastPaymentDate?: string;
    paymentBreakdown?: Array<{
      type: string;
      amount: number;
      date: string;
    }>;
  };
}

export function PurchaseBillTemplate({ 
  isOpen, 
  onClose, 
  purchases, 
  party, 
  billNumber, 
  totalAmount,
  paymentInfo 
}: PurchaseBillTemplateProps) {
  const { t } = useLanguage();

  // Fetch shop details
  const { data: shops } = useQuery<Shop[]>({
    queryKey: ["/api/shops"],
  });

  const currentShop = shops?.[0]; // Using first shop for now
  
  // Extract business charges from first purchase (they're the same for all items)
  const firstPurchase = purchases[0];
  const commissionPercent = parseFloat(firstPurchase?.commissionPercent || "0");
  const marketFee = parseFloat(firstPurchase?.marketFee || "0");
  const transport = parseFloat(firstPurchase?.transport || "0");
  const iceCharges = parseFloat(firstPurchase?.iceCharges || "0");
  const boxCharges = parseFloat(firstPurchase?.boxCharges || "0");
  const otherCharges = parseFloat(String(firstPurchase?.otherCharges ?? "0")) || 0;
  // Commission amount is derived server-side from commissionPercent; display stored
  // amount, falling back to percent-of-total only for unsaved previews. Never force 10%.
  const storedCommission = purchases.reduce((sum, p) => sum + (parseFloat(p.commission || "0") || 0), 0);
  const commission = storedCommission > 0 ? storedCommission : totalAmount * (commissionPercent / 100);

  const formatDate = (date: Date) => {
    return date.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: '2-digit', 
      year: '2-digit'
    });
  };

  const billDoc = () => supplierBillDocument({
    shop: currentShop ?? {},
    billNo: billNumber,
    dateTime: formatDate(firstPurchase?.purchaseDate ? new Date(firstPurchase.purchaseDate) : new Date()),
    partyName: party.name,
    partySub: [party.address, party.mobile].filter(Boolean).join(" • ") || undefined,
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
  });

  const handlePrint = () => printBillDocument(billDoc());

  const handleDownload = () => {
    void downloadBillPDF(billDoc(), `supplier-bill-${billNumber}`);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto print:max-w-full print:max-h-full print:overflow-visible">
        <DialogHeader className="print:hidden">
          <DialogTitle className="flex items-center justify-between">
            <span>{t("Purchase Bill", "கொள்முதல் பில்")}</span>
            <div className="flex space-x-2">
              <Button variant="outline" size="sm" onClick={handlePrint}>
                <Printer className="h-4 w-4 mr-2" />
                {t("Print", "அச்சிடு")}
              </Button>
              <Button variant="outline" size="sm" onClick={handleDownload}>
                <Download className="h-4 w-4 mr-2" />
                {t("Download", "பதிவிறக்கு")}
              </Button>
            </div>
          </DialogTitle>
        </DialogHeader>

        {/* Bill Content - Compact for printing */}
        <div className="bg-white p-4 print:p-2 print:bg-white text-black font-sans print:text-xs">
          {/* Compact Header */}
          <div className="border border-black p-2 mb-3 print:mb-2">
            <div className="text-center">
              <div className="text-xs font-bold mb-1">श्री राजा करुप्पन्नासामी तुणै</div>
              <div className="text-lg font-bold mb-1 print:text-sm">{currentShop?.name || "K.M.M. FISH TRADERS"}</div>
              <div className="text-sm mb-1 print:text-xs">{t("Fish Commission Agent", "மீன் கமிஷன் ஏஜென்ட்")}</div>
              <div className="text-xs mb-1">{currentShop?.address || "No. 11, Solai Hall Theatre (Opp), Fish Market, Dindigul - 624001"}</div>
              {currentShop?.phone && currentShop.phone.length > 0 && (
                <div className="text-xs">Ph: {String(currentShop.phone)}</div>
              )}
              {currentShop?.email && (
                <div className="text-xs">Email: {currentShop.email}</div>
              )}
              {currentShop?.gstNumber && (
                <div className="text-xs">GST: {currentShop.gstNumber}</div>
              )}
            </div>
          </div>

          {/* Customer Details with Enhanced Design */}
          <div className="border border-gray-400 p-4 mb-4 bg-gray-50">
            <div className="flex justify-between">
              <div className="space-y-2">
                <div className="text-lg font-bold text-blue-700">🏪 {t("SUPPLIER DETAILS", "சப்ளையர் விவரங்கள்")}</div>
                <div className="flex items-center">
                  <span className="font-bold mr-3 text-gray-700 w-16">{t("To:", "வரை:")}</span>
                  <span className="text-lg font-semibold">{party.name}</span>
                </div>
                {party.address && (
                  <div className="flex items-start">
                    <span className="font-bold mr-3 text-gray-700 w-16">{t("Address:", "முகவரி:")}</span>
                    <span className="text-sm">{party.address}</span>
                  </div>
                )}
                {party.mobile && (
                  <div className="flex items-center">
                    <span className="font-bold mr-3 text-gray-700 w-16">{t("Mobile:", "மொபைல்:")}</span>
                    <span className="text-sm">📱 {party.mobile}</span>
                  </div>
                )}
              </div>
              <div className="text-right space-y-2">
                <div className="bg-blue-100 p-3 rounded border">
                  <div className="text-lg font-bold text-blue-800">
                    📄 {t("Bill No:", "பில் எண்:")}<br/>
                    <span className="text-2xl">{billNumber}</span>
                  </div>
                </div>
                <div className="bg-green-100 p-3 rounded border">
                  <div className="font-bold text-green-800">
                    📅 {t("Date:", "தேதி:")}<br/>
                    <span className="text-lg">{formatDate(new Date())}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="mb-4">
            <div>
              <span className="font-bold mr-2">TruckNo</span>
              <span>0</span>
            </div>
            <div>
              <span className="font-bold mr-2">Total Box</span>
              <span>{purchases.length}</span>
            </div>
          </div>

          {/* Enhanced Items Table */}
          <div className="mb-4">
            <div className="text-lg font-bold mb-2 text-center bg-blue-600 text-white p-2">
              🐟 {t("FISH PURCHASE DETAILS", "மீன் கொள்முதல் விவரங்கள்")}
            </div>
            <table className="w-full border-collapse border-2 border-black">
              <thead>
                <tr className="bg-gray-200">
                  <th className="border border-black p-2 font-bold">{t("S.No", "வ.எண்")}</th>
                  <th className="border border-black p-2 font-bold">{t("Fish Type", "மீன் வகை")}</th>
                  <th className="border border-black p-2 font-bold">{t("Rate/Kg", "விலை/கிலோ")}</th>
                  <th className="border border-black p-2 font-bold">{t("Quantity", "அளவு")}</th>
                  <th className="border border-black p-2 font-bold">{t("Amount", "தொகை")}</th>
                </tr>
              </thead>
              <tbody>
                {purchases.map((purchase, index) => (
                  <tr key={index} className="hover:bg-blue-50">
                    <td className="border border-black p-2 text-center font-semibold">{index + 1}</td>
                    <td className="border border-black p-2">
                      <div className="font-semibold text-blue-700">{purchase.product?.tamilName || 'மீன்'}</div>
                      <div className="text-xs text-gray-600">{purchase.product?.englishName || 'Fish'}</div>
                    </td>
                    <td className="border border-black p-2 text-center">₹{parseFloat(purchase.price).toFixed(2)}</td>
                    <td className="border border-black p-2 text-center">{parseFloat(purchase.quantity).toFixed(2)} kg</td>
                    <td className="border border-black p-2 text-right font-bold">₹{parseFloat(purchase.total).toFixed(2)}</td>
                  </tr>
                ))}
                <tr className="bg-blue-100 font-bold">
                  <td colSpan={4} className="border border-black p-2 text-right text-lg">{t("Total Amount:", "மொத்த தொகை:")}</td>
                  <td className="border border-black p-2 text-right text-lg">₹{totalAmount.toFixed(2)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Enhanced Charges Section */}
          <div className="grid grid-cols-2 gap-6 mb-6">
            <div className="border-2 border-orange-400 p-4 bg-orange-50">
              <div className="text-lg font-bold mb-3 text-orange-700 text-center">💰 {t("BUSINESS CHARGES", "வணிக கட்டணங்கள்")}</div>
              <div className="space-y-2">
                <div className="flex justify-between border-b pb-1">
                  <span className="font-medium">{t("Commission", "கமிஷன்")} ({commissionPercent}%)</span>
                  <span className="font-bold text-red-600">₹{commission.toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-b pb-1">
                  <span className="font-medium">{t("Market Fee", "சந்தை கட்டணம்")}</span>
                  <span className="font-bold">₹{marketFee.toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-b pb-1">
                  <span className="font-medium">{t("Transport", "போக்குவரத்து")}</span>
                  <span className="font-bold">₹{transport.toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-b pb-1">
                  <span className="font-medium">{t("ICE Charges", "பனிக்கு கட்டணம்")}</span>
                  <span className="font-bold">₹{iceCharges.toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-b pb-1">
                  <span className="font-medium">{t("Box Charges", "பெட்டி கட்டணம்")}</span>
                  <span className="font-bold">₹{boxCharges.toFixed(2)}</span>
                </div>
                <div className="flex justify-between bg-orange-200 p-2 font-bold text-lg">
                  <span>{t("Total Charges:", "மொத்த கட்டணம்:")}</span>
                  <span className="text-red-700">₹{(commission + marketFee + transport + iceCharges + boxCharges + otherCharges).toFixed(2)}</span>
                </div>
              </div>
            </div>

            <div className="border-2 border-green-400 p-4 bg-green-50">
              <div className="text-lg font-bold mb-3 text-green-700 text-center">📊 {t("PAYMENT SUMMARY", "பணம் சுருக்கம்")}</div>
              <div className="space-y-3">
                <div className="bg-white p-3 rounded border">
                  <div className="flex justify-between text-lg">
                    <span className="font-bold">{t("Gross Amount:", "மொத்த தொகை:")}</span>
                    <span className="font-bold text-blue-600">₹{totalAmount.toFixed(2)}</span>
                  </div>
                </div>
                <div className="bg-white p-3 rounded border">
                  <div className="flex justify-between">
                    <span className="font-bold text-red-600">{t("Less: Charges", "கழித்தல்: கட்டணம்")}</span>
                    <span className="font-bold text-red-600">-₹{(commission + marketFee + transport + iceCharges + boxCharges + otherCharges).toFixed(2)}</span>
                  </div>
                </div>
                <div className="bg-green-200 p-3 rounded border-2 border-green-600">
                  <div className="flex justify-between text-xl font-bold">
                    <span className="text-green-800">{t("Net Payable:", "நிகர செலுத்த வேண்டிய:")}</span>
                    <span className="text-green-800">₹{(totalAmount - commission - marketFee - transport - iceCharges - boxCharges).toFixed(2)}</span>
                  </div>
                </div>
                {paymentInfo && (
                  <>
                    <div className="bg-white p-3 rounded border">
                      <div className="flex justify-between">
                        <span className="font-bold text-blue-600">{t("Paid Amount:", "செலுத்திய தொகை:")}</span>
                        <span className="font-bold text-blue-600">₹{paymentInfo.totalPaymentsMade.toFixed(2)}</span>
                      </div>
                    </div>
                    <div className={`p-3 rounded border-2 ${paymentInfo.outstandingBalance > 0 ? 'bg-red-100 border-red-500' : 'bg-green-100 border-green-500'}`}>
                      <div className="flex justify-between text-xl font-bold">
                        <span className={paymentInfo.outstandingBalance > 0 ? 'text-red-700' : 'text-green-700'}>
                          {paymentInfo.outstandingBalance > 0 ? t("Outstanding:", "நிலுவை:") : t("Excess Paid:", "அதிக செலுத்தப்பட்டது:")}
                        </span>
                        <span className={paymentInfo.outstandingBalance > 0 ? 'text-red-700' : 'text-green-700'}>
                          ₹{Math.abs(paymentInfo.outstandingBalance).toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Payment History */}
          {paymentInfo?.paymentBreakdown && paymentInfo.paymentBreakdown.length > 0 && (
            <div className="border-2 border-blue-400 p-4 mb-6 bg-blue-50">
              <div className="text-lg font-bold mb-3 text-blue-700 text-center">💳 {t("PAYMENT HISTORY", "பணம் செலுத்திய வரலாறு")}</div>
              <div className="space-y-2">
                {paymentInfo.paymentBreakdown.map((payment, index) => (
                  <div key={index} className="flex justify-between items-center bg-white p-3 rounded border">
                    <div className="flex items-center space-x-3">
                      <span className={`px-3 py-1 rounded-full text-sm font-bold ${payment.type === 'cash' ? 'bg-green-200 text-green-800' : 'bg-blue-200 text-blue-800'}`}>
                        {payment.type === 'cash' ? '💵 Cash' : '🏦 Bank'}
                      </span>
                      <span className="font-medium">{new Date(payment.date).toLocaleDateString('en-GB')}</span>
                    </div>
                    <span className="font-bold text-lg text-green-600">₹{payment.amount.toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Enhanced Footer */}
          <div className="border-t-2 border-black pt-4 mt-6">
            <div className="flex justify-between items-end">
              <div className="space-y-2">
                <div className="font-bold text-lg">{t("Remarks:", "குறிப்புகள்:")}</div>
                <div className="text-sm">{t("Thank you for your business!", "உங்கள் வணிகத்திற்கு நன்றி!")}</div>
                <div className="text-xs text-gray-600 mt-4">
                  {t("Generated on:", "உருவாக்கப்பட்ட தேதி:")} {new Date().toLocaleString()}
                </div>
              </div>
              <div className="text-right">
                <div className="font-bold text-lg mb-2">{t("For", "சார்பில்")} {currentShop?.name || "K.M.M. FISH TRADERS"}</div>
                <div className="border-t border-black pt-8 mt-8 text-center">
                  <div className="font-bold">{t("Authorized Signature", "அங்கீகரிக்கப்பட்ட கையெழுத்து")}</div>
                </div>
              </div>
            </div>
          </div>


        </div>
      </DialogContent>
    </Dialog>
  );
}