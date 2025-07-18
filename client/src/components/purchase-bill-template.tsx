import React from 'react';
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/lib/language-context";
import { type Purchase, type Product, type Party, type Shop } from "@shared/schema";
import { Printer, Download } from "lucide-react";
import { useQuery } from "@tanstack/react-query";

interface PurchaseBillItem extends Purchase {
  product: Product;
  party: Party;
}

interface PurchaseBillTemplateProps {
  isOpen: boolean;
  onClose: () => void;
  purchases: PurchaseBillItem[];
  party: Party;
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
  const commissionValue = parseFloat(firstPurchase?.commission || "0");
  const marketFee = parseFloat(firstPurchase?.marketFee || "0");
  const transport = parseFloat(firstPurchase?.transport || "0");
  const iceCharges = parseFloat(firstPurchase?.iceCharges || "0");
  const boxCharges = parseFloat(firstPurchase?.boxCharges || "0");
  const otherCharges = parseFloat(firstPurchase?.otherCharges || "0");
  
  // Debug: Check what commission value we received
  console.log("Commission value received:", commissionValue, "Total amount:", totalAmount);
  
  // FORCE: Always treat commission as percentage, calculate from total
  // Ignore any calculated amounts - we'll always calculate fresh
  const commissionPercent = commissionValue > 100 ? 10.0 : commissionValue; // Default to 10% if corrupted
  const commission = totalAmount * (commissionPercent / 100);
  console.log("FORCED commission calculation:", commission, "from", commissionPercent, "% of", totalAmount);

  const formatDate = (date: Date) => {
    return date.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: '2-digit', 
      year: '2-digit'
    });
  };

  const handlePrint = () => {
    window.print();
  };

  const handleDownload = () => {
    // TODO: Generate PDF
    console.log("Download PDF functionality to be implemented");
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

        {/* Bill Content */}
        <div className="bg-white p-8 print:p-4 print:bg-white text-black">
          {/* Header */}
          <div className="text-center mb-6">
            <div className="text-lg font-bold mb-1">Sri Raja Karuppannasamy Thunai</div>
            <div className="text-2xl font-bold mb-2">{currentShop?.name || "K.M.M. TRADERS"}</div>
            <div className="text-lg mb-1">Fish Commission Agent</div>
            <div className="text-sm mb-1">{currentShop?.address || "No. 11, Solai Hall Theatre ( Opp ), Fish Market, Dindigul - 624001."}</div>
            {currentShop?.email && (
              <div className="text-sm mb-1">E Mail : {currentShop.email}</div>
            )}
            <div className="text-sm">
              {currentShop?.proprietorName && (
                <span>Prop. {currentShop.proprietorName}</span>
              )}
              {currentShop?.phone && currentShop.phone.length > 0 && (
                <span className="float-right">
                  Ph - {currentShop.phone.join(", ")}
                </span>
              )}
            </div>
          </div>

          {/* Customer Details */}
          <div className="flex justify-between mb-4">
            <div>
              <div className="flex">
                <span className="font-bold mr-2">To</span>
              </div>
              <div className="flex">
                <span className="font-bold mr-2">Name</span>
                <span className="mr-8">{party.name}</span>
              </div>
              <div className="ml-16">{party.address}</div>
            </div>
            <div className="text-right">
              <div>
                <span className="font-bold mr-4">No</span>
                <span>{billNumber}</span>
              </div>
              <div>
                <span className="font-bold mr-4">Date</span>
                <span>{formatDate(new Date())}</span>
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

          {/* Items Table Header */}
          <div className="mb-2">
            <div className="grid grid-cols-8 gap-2 font-bold text-center border-b pb-1">
              <div>Lot</div>
              <div>Rate</div>
              <div className="col-span-2">Particulars</div>
              <div>Box</div>
              <div>Kilo</div>
              <div>Total Wgt</div>
              <div>Amount</div>
            </div>
          </div>

          {/* Items */}
          <div className="mb-6">
            {purchases.map((purchase, index) => (
              <div key={index} className="grid grid-cols-8 gap-2 text-sm py-1">
                <div className="text-center">New</div>
                <div className="text-center">{parseFloat(purchase.price).toFixed(0)}</div>
                <div className="col-span-2 uppercase">{purchase.product?.englishName || 'Product Name'}</div>
                <div className="text-center">0</div>
                <div className="text-center">0.00</div>
                <div className="text-center">{parseFloat(purchase.quantity).toFixed(2)}</div>
                <div className="text-right">{parseFloat(purchase.total).toFixed(2)}</div>
              </div>
            ))}
          </div>

          {/* Footer */}
          <div className="mt-8 flex justify-between">
            <div>
              <div className="font-bold">Remarks</div>
              <div>-</div>
            </div>
            <div className="text-right">
              <div className="font-bold">For K.M.M. Traders</div>
            </div>
          </div>

          {/* Summary Section */}
          <div className="mt-8 border-t pt-4">
            <div className="grid grid-cols-2 gap-8">
              <div>
                <div className="font-bold mb-2">Expenses List</div>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div>Commission</div>
                  <div>{commission.toFixed(2)}</div>
                  <div>Market Fee</div>
                  <div>{marketFee.toFixed(2)}</div>
                  <div>Transport</div>
                  <div>{transport.toFixed(2)}</div>
                  <div>ICE Charges</div>
                  <div>{iceCharges.toFixed(2)}</div>
                  <div>Box Charges</div>
                  <div>{boxCharges.toFixed(2)}</div>
                  <div className="font-bold">Total Charges</div>
                  <div className="font-bold">{(commission + marketFee + transport + iceCharges + boxCharges).toFixed(2)}</div>
                </div>
              </div>
              <div className="text-right">
                <div className="mb-2">
                  <span className="font-bold mr-4">Total</span>
                  <span className="font-bold">{totalAmount.toFixed(2)}</span>
                </div>
                <div className="mb-2">Less Expenses</div>
                <div className="mb-2">
                  <span className="font-bold mr-4">Expenses</span>
                  <span className="font-bold">{(commission + marketFee + transport + iceCharges + boxCharges).toFixed(2)}</span>
                </div>
                <div className="mb-2">
                  <span className="font-bold mr-4">Bill Balance Amount</span>
                  <span className="font-bold">{(totalAmount - commission - marketFee - transport - iceCharges - boxCharges).toFixed(2)}</span>
                </div>
                {/* Payment breakdown by type */}
                {paymentInfo?.paymentBreakdown && paymentInfo.paymentBreakdown.length > 0 ? (
                  paymentInfo.paymentBreakdown.map((payment, index) => (
                    <div key={index} className="mb-2">
                      <span className="mr-4">{formatDate(new Date(payment.date))} {payment.type === 'cash' ? 'Cash' : 'Bank'} Paid</span>
                      <span>{payment.amount.toFixed(2)}</span>
                    </div>
                  ))
                ) : (
                  <div className="mb-2">
                    <span className="mr-4">{formatDate(new Date())} Bank / Cash Paid</span>
                    <span>{paymentInfo?.totalPaymentsMade?.toFixed(2) || "0.00"}</span>
                  </div>
                )}
                <div>
                  <span className="font-bold mr-4">Balance Amount</span>
                  <span className="font-bold">{paymentInfo?.outstandingBalance?.toFixed(2) || (totalAmount - commission - marketFee - transport - iceCharges - boxCharges).toFixed(2)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Footer */}
          <div className="mt-8 flex justify-between">
            <div>
              <div className="font-bold">Remarks</div>
              <div>-</div>
            </div>
            <div className="text-right">
              <div className="font-bold">For K.M.M. Traders</div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}