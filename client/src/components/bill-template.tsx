import { useLanguage } from "@/lib/language-context";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer, X } from "lucide-react";
import type { Customer, Product } from "@shared/schema";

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
}

export function BillTemplate({ isOpen, onClose, billItems, customer, total }: BillTemplateProps) {
  const { t } = useLanguage();

  const generateBillNo = () => {
    return Math.floor(Math.random() * 9000) + 1000;
  };

  const formatDate = (date: Date) => {
    return date.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: '2-digit'
    });
  };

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
                font-family: 'Noto Sans Tamil', monospace;
                font-size: 12px;
                line-height: 1.3;
                margin: 0;
                padding: 20px;
                background: white;
              }
              
              .bill-container {
                max-width: 300px;
                margin: 0 auto;
                border: 1px solid #000;
                padding: 15px;
              }
              
              .header {
                text-align: center;
                border-bottom: 1px solid #000;
                padding-bottom: 8px;
                margin-bottom: 8px;
              }
              
              .company-name {
                font-size: 18px;
                font-weight: bold;
                margin-bottom: 4px;
              }
              
              .company-address {
                font-size: 12px;
                margin-bottom: 4px;
              }
              
              .bill-info {
                display: flex;
                justify-content: space-between;
                margin-bottom: 8px;
                font-size: 10px;
              }
              
              .customer-info {
                margin-bottom: 8px;
                font-size: 10px;
              }
              
              .items-table {
                width: 100%;
                border-collapse: collapse;
                margin-bottom: 8px;
                font-size: 10px;
              }
              
              .items-table th,
              .items-table td {
                padding: 2px 4px;
                text-align: left;
                border-bottom: 1px solid #ddd;
              }
              
              .items-table th {
                border-bottom: 1px solid #000;
                font-weight: bold;
              }
              
              .amount-col {
                text-align: right;
              }
              
              .totals {
                border-top: 1px dashed #000;
                padding-top: 8px;
                font-size: 11px;
              }
              
              .total-row {
                display: flex;
                justify-content: space-between;
                margin-bottom: 4px;
              }
              
              .grand-total {
                font-weight: bold;
                border-top: 1px solid #000;
                padding-top: 4px;
              }
              
              .footer {
                text-align: center;
                margin-top: 12px;
                font-size: 10px;
                border-top: 1px solid #000;
                padding-top: 8px;
              }
              
              @media print {
                body { margin: 0; padding: 0; }
                .bill-container { border: none; max-width: none; }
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
            <Button variant="ghost" size="sm" onClick={onClose}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div id="print-bill-content" className="bill-container">
          {/* Bill Header */}
          <div className="header">
            <div className="company-name">KMM</div>
            <div className="company-address tamil-text">மீன் மார்க்கெட், தின்னக்களக்</div>
          </div>

          {/* Bill Info */}
          <div className="bill-info">
            <div>எண் {generateBillNo()}</div>
            <div>தேதி {formatDate(new Date())}</div>
          </div>

          {/* Customer Info */}
          <div className="customer-info">
            <div>பெயர் {customer?.name || t("Cash Customer", "பணம் வாடிக்கையாளர்")}</div>
            <div style={{ textAlign: 'center' }}>-</div>
          </div>

          {/* Items Table */}
          <table className="items-table">
            <thead>
              <tr>
                <th>விலை</th>
                <th>பொருள் விபரம்</th>
                <th className="amount-col">அளவு</th>
                <th className="amount-col">தொகை</th>
              </tr>
            </thead>
            <tbody>
              {billItems.map((item, index) => (
                <tr key={index}>
                  <td>{item.price.toFixed(2)}</td>
                  <td>
                    {item.product.tamilName}<br />
                    <span style={{ fontSize: '8px' }}>{item.product.englishName}</span>
                  </td>
                  <td className="amount-col">{item.quantity.toFixed(2)}</td>
                  <td className="amount-col">{item.total.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Totals */}
          <div className="totals">
            <div className="total-row">
              <span>பில் தொகை</span>
              <span>{total.toFixed(2)}</span>
            </div>
            
            {customer && (
              <>
                <div className="total-row" style={{ fontSize: '9px' }}>
                  <span>{formatDate(new Date())} தேதி வரை உள्ळ முன் பাकை</span>
                  <span>{parseFloat(customer.currentBalance || "0").toFixed(2)}</span>
                </div>
                
                <div className="total-row grand-total">
                  <span>மொत्तम्</span>
                  <span>{(total + parseFloat(customer.currentBalance || "0")).toFixed(2)}</span>
                </div>
                
                <div style={{ marginTop: '8px', fontSize: '9px' }}>
                  <div className="total-row">
                    <span>{formatDate(new Date())} தेति वने वारू தোकै</span>
                    <span></span>
                  </div>
                  <div className="total-row" style={{ fontWeight: 'bold' }}>
                    <span>{formatDate(new Date())} தेति वने वारू نीكை પत্रు</span>
                    <span>{(total + parseFloat(customer.currentBalance || "0")).toFixed(2)}</span>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Footer */}
          <div className="footer">
            <div>{t("Thank you for your business", "உங்கள் வியாபாரத்திற்கு நன்றி")}</div>
            <div style={{ fontSize: '8px', marginTop: '4px' }}>
              {t("Union: Meenakshi Traders", "சங்கம்: மீனாட்சி வியாபாரிகள்")}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
