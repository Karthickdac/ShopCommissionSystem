import { useLanguage } from "@/lib/language-context";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer, X, MessageCircle } from "lucide-react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Customer, Product, Collection, Sale, Place } from "@shared/schema";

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
  customer: Customer | null;
  total: number;
  billNo?: string;
}

export function BillTemplate({ isOpen, onClose, billItems, customer, total, billNo }: BillTemplateProps) {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  
  const { data: collections = [] } = useQuery<Collection[]>({
    queryKey: ["/api/collections"],
  });

  const { data: sales = [] } = useQuery<Sale[]>({
    queryKey: ["/api/sales"],
  });

  const { data: places = [] } = useQuery<Place[]>({
    queryKey: ["/api/places"],
  });

  const getCurrentDayCollection = () => {
    if (!customer || !collections || collections.length === 0) return 0;
    
    const today = new Date().toISOString().split('T')[0];
    const todayCollections = collections.filter(collection => {
      const collectionDate = new Date(collection.collectionDate).toISOString().split('T')[0];
      return collectionDate === today && collection.customerId === customer.id;
    });
    
    const totalCollection = todayCollections.reduce((sum, collection) => sum + parseFloat(collection.amount || "0"), 0);
    return totalCollection;
  };

  const getPreviousBalance = () => {
    if (!customer) return 0;
    
    const today = new Date().toISOString().split('T')[0];
    
    // Get all sales up to yesterday (before today)
    const previousSales = sales.filter(sale => {
      const saleDate = new Date(sale.saleDate).toISOString().split('T')[0];
      return saleDate < today && sale.customerId === customer.id;
    });
    
    // Get all collections up to yesterday (before today)
    const previousCollections = collections.filter(collection => {
      const collectionDate = new Date(collection.collectionDate).toISOString().split('T')[0];
      return collectionDate < today && collection.customerId === customer.id;
    });
    
    // Calculate running balance: Opening balance + Previous sales - Previous collections
    const totalPreviousSales = previousSales.reduce((sum, sale) => sum + parseFloat(sale.total), 0);
    const totalPreviousCollections = previousCollections.reduce((sum, collection) => sum + parseFloat(collection.amount || "0"), 0);
    const openingBalance = parseFloat(customer.openingBalance || "0");
    
    return openingBalance + totalPreviousSales - totalPreviousCollections;
  };

  const generateBillNo = () => {
    return Math.floor(Math.random() * 9000) + 1000;
  };

  const formatDate = (date: Date) => {
    return date.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
  };

  // WhatsApp bill confirmation mutation
  const whatsappMutation = useMutation({
    mutationFn: async () => {
      if (!customer || !billNo) {
        throw new Error("Customer or bill number missing");
      }

      const response = await apiRequest('POST', '/api/sales/whatsapp-confirmation', {
        customer,
        billItems,
        total,
        billNo,
        language
      });
      return response.json();
    },
    onSuccess: (data) => {
      if (data.success) {
        toast({
          title: language === 'tamil' ? "WhatsApp செய்தி அனுப்பப்பட்டது!" : "WhatsApp message sent!",
          description: language === 'tamil' ? "பில் உறுதிப்படுத்தல் வாடிக்கையாளருக்கு அனுப்பப்பட்டது" : "Bill confirmation sent to customer",
        });
      } else {
        throw new Error("Failed to send WhatsApp message");
      }
    },
    onError: (error) => {
      toast({
        title: language === 'tamil' ? "WhatsApp செய்தி தோல்வி" : "WhatsApp failed",
        description: error.message || (language === 'tamil' ? "செய்தி அனுப்ப முடியவில்லை" : "Could not send message"),
        variant: "destructive",
      });
    },
  });

  const printBill = () => {
    const printContent = document.getElementById('print-bill-content');
    if (printContent) {
      const printWindow = window.open('', '_blank');
      if (printWindow) {
        printWindow.document.write(`
          <!DOCTYPE html>
          <html>
          <head>
            <title>Fish Trading Bill</title>
            <meta charset="UTF-8">
            <style>
              @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Tamil:wght@300;400;500;700&display=swap');
              
              body {
                font-family: 'Noto Sans Tamil', Arial, sans-serif;
                font-size: 12px;
                line-height: 1.2;
                margin: 0;
                padding: 20px;
                background: white;
              }
              
              .bill-container {
                width: 80mm;
                min-height: 120mm;
                margin: 0 auto;
                border: 1px solid #000;
                background: white;
                font-size: 10px;
              }
              
              .header {
                text-align: center;
                border-bottom: 1px solid #000;
                padding: 10px;
                background: white;
              }
              
              .company-name {
                font-size: 24px;
                font-weight: bold;
                margin-bottom: 2px;
                letter-spacing: 2px;
              }
              
              .company-address {
                font-size: 14px;
                margin-bottom: 0;
              }
              
              .bill-info {
                display: flex;
                justify-content: space-between;
                padding: 8px 10px;
                border-bottom: 1px solid #000;
                font-size: 12px;
              }
              
              .customer-info {
                padding: 8px 10px;
                border-bottom: 1px solid #000;
                font-size: 12px;
              }
              
              .items-table {
                width: 100%;
                border-collapse: collapse;
                font-size: 12px;
              }
              
              .items-table th {
                padding: 8px 4px;
                text-align: center;
                border-bottom: 1px solid #000;
                border-right: 1px solid #000;
                font-weight: bold;
                background: #f8f8f8;
              }
              
              .items-table th:last-child {
                border-right: none;
              }
              
              .items-table td {
                padding: 6px 4px;
                border-right: 1px solid #000;
                text-align: center;
              }
              
              .items-table td:last-child {
                border-right: none;
              }
              
              .items-table td:first-child {
                text-align: right;
                font-weight: bold;
              }
              
              .items-table td:last-child {
                text-align: right;
                font-weight: bold;
              }
              
              .totals {
                border-top: 1px dashed #000;
                padding: 10px;
                font-size: 12px;
              }
              
              .total-row {
                display: flex;
                justify-content: space-between;
                margin-bottom: 4px;
                border-bottom: 1px solid #000;
                padding-bottom: 4px;
              }
              
              .final-total {
                display: flex;
                justify-content: space-between;
                font-weight: bold;
                font-size: 14px;
                margin-top: 8px;
                padding-top: 8px;
                border-top: 2px solid #000;
              }
              
              @media print {
                body { margin: 0; padding: 0; font-size: 9px; }
                .bill-container { 
                  border: none; 
                  width: 80mm; 
                  min-height: 120mm;
                  max-width: none; 
                  page-break-after: always;
                  font-size: 9px;
                }
                .customer-info div {
                  font-size: 8px !important;
                  white-space: nowrap !important;
                  overflow: hidden !important;
                  text-overflow: ellipsis !important;
                }
                @page {
                  size: 80mm 120mm;
                  margin: 0;
                }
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
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-semibold">
            {t("Bill Preview", "பில் முன்னோட்டம்")}
          </h3>
          <div className="flex space-x-2">
            <Button variant="outline" size="sm" onClick={printBill}>
              <Printer className="h-4 w-4 mr-2" />
              {t("Print", "அச்சிடு")}
            </Button>
            {customer && customer.mobile && billNo && (
              <Button 
                variant="outline" 
                size="sm" 
                onClick={() => whatsappMutation.mutate()}
                disabled={whatsappMutation.isPending}
                className="bg-green-50 hover:bg-green-100 border-green-300"
              >
                <MessageCircle className="h-4 w-4 mr-2" />
                {whatsappMutation.isPending 
                  ? (language === 'tamil' ? "அனுப்புகிறது..." : "Sending...") 
                  : (language === 'tamil' ? "WhatsApp" : "WhatsApp")
                }
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={onClose}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div id="print-bill-content" className="bill-container border border-black bg-white" style={{ width: '80mm', minHeight: '120mm' }}>
          {/* Bill Header */}
          <div className="header text-center border-b border-black p-2">
            <div className="company-name text-xl font-bold tracking-wide">KMM</div>
            <div className="company-address text-xs">மீன் மார்க்கெட், திண்டுக்கல்</div>
          </div>

          {/* Bill Info */}
          <div className="bill-info flex justify-between p-1 border-b border-black text-xs">
            <div>எண் {generateBillNo()}</div>
            <div>தேதி {formatDate(new Date())}</div>
          </div>

          {/* Customer Info */}
          <div className="customer-info p-1 border-b border-black text-xs">
            <div style={{ fontSize: '10px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              பெயர் <strong>{customer?.name || "நாளைக் மீன்"} - {customer ? places.find(p => p.id === customer.placeId)?.tamilName || "" : ""}</strong>
            </div>
            <div className="text-center">-</div>
          </div>

          {/* Items Table */}
          <table className="items-table w-full border-collapse text-xs">
            <thead>
              <tr>
                <th className="p-1 text-center border-b border-r border-black font-bold bg-gray-50">விலை</th>
                <th className="p-1 text-center border-b border-r border-black font-bold bg-gray-50">பொருள் விபரம்</th>
                <th className="p-1 text-center border-b border-r border-black font-bold bg-gray-50">அளவு</th>
                <th className="p-1 text-center border-b border-black font-bold bg-gray-50">தொகை</th>
              </tr>
            </thead>
            <tbody>
              {billItems.map((item, index) => (
                <tr key={index}>
                  <td className="p-1 text-right border-r border-black font-bold text-xs">₹{item.price.toFixed(2)}</td>
                  <td className="p-1 text-left border-r border-black text-xs">
                    <div>{item.product.tamilName}</div>
                  </td>
                  <td className="p-1 text-center border-r border-black text-xs">{item.quantity.toFixed(2)}</td>
                  <td className="p-1 text-right border-black font-bold text-xs">₹{item.total.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Totals */}
          <div className="totals border-t border-dashed border-black p-2 text-xs">
            <div className="flex justify-between mb-1 border-b border-black pb-1">
              <span>பில் தொகை</span>
              <span className="font-bold">₹{total.toFixed(2)}</span>
            </div>
            
            <div className="flex justify-between mb-1 text-xs">
              <span>{formatDate(new Date(Date.now() - 86400000))} தேதி வரை உள்ள முன் பாக்கி</span>
              <span>₹{getPreviousBalance().toFixed(2)}</span>
            </div>
            
            <div className="flex justify-between font-bold text-sm mt-2 pt-2 border-t-2 border-black">
              <span>மொத்தம்</span>
              <span>₹{(total + getPreviousBalance()).toFixed(2)}</span>
            </div>
            
            <div className="mt-2 text-xs border-t border-black pt-2">
              <div className="flex justify-between mb-1">
                <span>{formatDate(new Date())} தேதி வந்த வரவு தொகை</span>
                <span>₹{getCurrentDayCollection().toFixed(2)}</span>
              </div>
              <div className="flex justify-between font-bold border-b-2 border-black pb-1">
                <span>{formatDate(new Date())} தேதி வந்த வரவு நீக்கி பாக்கி</span>
                <span>₹{((total + getPreviousBalance()) - getCurrentDayCollection()).toFixed(2)}</span>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}