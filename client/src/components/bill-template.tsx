import { useLanguage } from "@/lib/language-context";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer, X, MessageCircle } from "lucide-react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Customer, Product, Collection, Sale, Place, Shop } from "@shared/schema";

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

  const { data: shops = [] } = useQuery<Shop[]>({
    queryKey: ["/api/shops"],
  });

  const currentShop = shops[0]; // Get the first shop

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
    if (!customer || !sales || sales.length === 0) return 0;
    
    const today = new Date().toISOString().split('T')[0];
    
    // Get today's sales for this customer
    const todaysSales = sales.filter(sale => {
      const saleDate = new Date(sale.saleDate).toISOString().split('T')[0];
      return saleDate === today && sale.customerId === customer.id;
    });
    
    // Get today's collections for this customer
    const todaysCollections = collections.filter(collection => {
      const collectionDate = new Date(collection.collectionDate).toISOString().split('T')[0];
      return collectionDate === today && collection.customerId === customer.id;
    });
    
    const todaysSalesTotal = todaysSales.reduce((sum, sale) => sum + parseFloat(sale.total || "0"), 0);
    const todaysCollectionsTotal = todaysCollections.reduce((sum, collection) => sum + parseFloat(collection.amount || "0"), 0);
    
    // Previous balance = balance at start of today (yesterday's closing balance)
    // Formula: Current Balance - Today's Sales + Today's Collections
    // This excludes today's collections from reducing the previous balance
    const currentBalance = parseFloat(customer.currentBalance || "0");
    return currentBalance - todaysSalesTotal + todaysCollectionsTotal;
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
      if (!billNo) {
        throw new Error("Bill number missing");
      }

      // Get default language from localStorage if current language is not set
      const defaultLanguage = localStorage.getItem('whatsapp-default-language') || 'tamil';
      const finalLanguage = language || defaultLanguage;

      const response = await apiRequest('POST', '/api/sales/whatsapp-confirmation-legacy', {
        customer,
        billItems,
        total,
        billNo,
        language: finalLanguage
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
                font-size: 9px;
                max-width: 80mm;
              }
              
              .header {
                text-align: center;
                border-bottom: 2px solid #000;
                padding: 15px;
                background: linear-gradient(135deg, #f8f9fa 0%, #e9ecef 100%);
              }
              
              .company-name {
                font-size: 14px;
                font-weight: bold;
                margin-bottom: 3px;
                letter-spacing: 1px;
                color: #2c5aa0;
                text-shadow: 1px 1px 2px rgba(0,0,0,0.1);
              }
              
              .tagline {
                font-size: 10px;
                margin-bottom: 5px;
                color: #e67e22;
                font-weight: 600;
              }
              
              .company-address {
                font-size: 8px;
                margin-bottom: 3px;
                color: #333;
                line-height: 1.1;
              }
              
              .contact-info {
                font-size: 8px;
                color: #666;
                margin-top: 3px;
                line-height: 1.1;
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
      <DialogContent className="max-w-sm max-h-[90vh] overflow-y-auto p-2">
        <div className="flex justify-between items-center mb-2">
          <h3 className="text-sm font-semibold">
            {t("Bill Preview", "பில் முன்னோட்டம்")}
          </h3>
          <div className="flex space-x-1">
            <Button variant="outline" size="sm" onClick={printBill}>
              <Printer className="h-3 w-3 mr-1" />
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
                <MessageCircle className="h-3 w-3 mr-1" />
                {whatsappMutation.isPending 
                  ? (language === 'tamil' ? "भेजा जा रहा..." : "Sending...") 
                  : "WhatsApp"
                }
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={onClose}>
              <X className="h-3 w-3" />
            </Button>
          </div>
        </div>

        <div id="print-bill-content" className="bill-container border border-black bg-white" style={{ width: '80mm', minHeight: '120mm', fontSize: '9px' }}>
          {/* Thermal Bill Header */}
          <div className="header text-center border-b-2 border-black p-2 bg-gradient-to-b from-blue-50 to-white">
            <div className="company-name font-bold tracking-wide text-green-700 mb-1" style={{ fontSize: '14px' }}>
              {currentShop?.name || "K.M.M. FISH TRADERS"}
            </div>
            <div className="tagline font-semibold text-orange-600 mb-1" style={{ fontSize: '10px' }}>
              {t("Fresh Fish Commission Agent", "புதிய மீன் கமிஷன் ஏஜென்ட்")}
            </div>
            <div className="company-address text-gray-700 mb-1" style={{ fontSize: '8px', lineHeight: '1.1' }}>
              அண்ணா மீன் மார்க்கெட், சேலம் ஹாலுக<br />ஓரும், திருவேடுகல்
            </div>
            <div className="contact-info text-blue-600" style={{ fontSize: '8px', lineHeight: '1.1' }}>
              📱 9994646156 / 7358337470
            </div>
            <div className="contact-info text-purple-600" style={{ fontSize: '8px', lineHeight: '1.1' }}>
              📧 kmmtradersdgl@gmail.com
            </div>
            {currentShop?.gstNumber && (
              <div className="contact-info text-xs text-gray-600 mt-1">
                GST: {currentShop.gstNumber}
              </div>
            )}
          </div>

          {/* Thermal Bill Info */}
          <div className="bill-info flex justify-between p-1 border-b border-black bg-gray-50" style={{ fontSize: '8px' }}>
            <div className="flex items-center">
              <span className="font-bold text-blue-700">📄 {t("Bill No:", "பில் எண்:")} </span>
              <span className="font-bold">{billNo || `B-${generateBillNo()}`}</span>
            </div>
            <div className="flex items-center">
              <span className="font-bold text-green-700">📅 {t("Date:", "தேதி:")} </span>
              <span className="font-bold">{formatDate(new Date())}</span>
            </div>
          </div>

          {/* Thermal Customer Info */}
          <div className="customer-info p-1 border-b border-black bg-blue-50" style={{ fontSize: '8px' }}>
            <div className="font-bold text-blue-700">👤 {t("Customer:", "வாடிக்கையாளர்:")}</div>
            <div className="font-bold">{customer?.name || t("Walk-in Customer", "நாளைக் வாடிக்கையாளர்")}</div>
            {customer && places.find(p => p.id === customer.placeId) && (
              <div className="text-gray-600">
                📍 {places.find(p => p.id === customer.placeId)?.tamilName}
              </div>
            )}
          </div>

          {/* Thermal Items Table */}
          <div className="mb-1">
            <div className="text-center bg-blue-600 text-white p-1 font-bold" style={{ fontSize: '9px' }}>
              🐟 {t("FISH ITEMS", "மீன் பொருட்கள்")}
            </div>
            <table className="items-table w-full border-collapse" style={{ fontSize: '8px' }}>
              <thead>
                <tr className="bg-gray-100">
                  <th className="p-1 text-center border-b border-r border-black font-bold">{t("Rate", "விலை")}</th>
                  <th className="p-1 text-center border-b border-r border-black font-bold">{t("Fish Type", "மீன் வகை")}</th>
                  <th className="p-1 text-center border-b border-r border-black font-bold">{t("Qty", "அளவு")}</th>
                  <th className="p-1 text-center border-b border-black font-bold">{t("Amount", "தொகை")}</th>
                </tr>
              </thead>
              <tbody>
                {billItems.map((item, index) => (
                  <tr key={index} className="hover:bg-blue-50">
                    <td className="p-1 text-right border-r border-black font-bold text-xs">₹{item.price.toFixed(2)}</td>
                    <td className="p-1 text-left border-r border-black text-xs">
                      <div className="font-semibold text-blue-700">{item.product.tamilName}</div>
                      <div className="text-xs text-gray-600">{item.product.englishName}</div>
                    </td>
                    <td className="p-1 text-center border-r border-black text-xs font-semibold">{item.quantity.toFixed(2)} kg</td>
                    <td className="p-1 text-right border-black font-bold text-xs text-green-700">₹{item.total.toFixed(2)}</td>
                  </tr>
                ))}
                <tr className="bg-blue-100 font-bold">
                  <td colSpan={3} className="p-2 text-right border-r border-black text-sm">{t("Bill Total:", "பில் மொத்தம்:")}</td>
                  <td className="p-2 text-right border-black text-sm text-blue-700">₹{total.toFixed(2)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Totals */}
          <div className="totals border-t border-dashed border-black p-2 text-xs">
            <div className="flex justify-between mb-1 border-b border-black pb-1">
              <span>பில் தொகை</span>
              <span className="font-bold">₹{total.toFixed(2)}</span>
            </div>
            
            <div className="flex justify-between mb-1 text-xs">
              <span>முன் பாக்கி (Previous Balance)</span>
              <span>₹{getPreviousBalance().toFixed(2)}</span>
            </div>
            
            <div className="flex justify-between font-bold text-sm mt-2 pt-2 border-t-2 border-black">
              <span>மொத்த பாக்கி (Total Balance)</span>
              <span>₹{parseFloat(customer?.currentBalance || "0").toFixed(2)}</span>
            </div>
            
            <div className="mt-2 text-xs border-t border-black pt-2">
              <div className="flex justify-between mb-1">
                <span>இன்றைய வசூல் ({formatDate(new Date())})</span>
                <span>₹{getCurrentDayCollection().toFixed(2)}</span>
              </div>
              <div className="flex justify-between font-bold border-b-2 border-black pb-1">
                <span>வசூல் நீக்கி நிலுவை (Balance after collection)</span>
                <span>₹{(parseFloat(customer?.currentBalance || "0") - getCurrentDayCollection()).toFixed(2)}</span>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}