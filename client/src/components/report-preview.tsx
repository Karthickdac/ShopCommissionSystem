import { useState } from "react";
import { useLanguage } from "@/lib/language-context";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download, X, Printer } from "lucide-react";
import { generateReportPDF, printReportDocument } from "@/utils/document-print";
import { PrintLanguageSelector } from "./print-language-selector";
import { useShop } from "@/hooks/use-shop";
import { formatDateShort } from "@/utils/date-formatter";
import { formatDate } from "@/types/api";

interface ReportPreviewProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  data: any[];
  columns: { key: string; label: string; labelTamil: string }[];
  onDownload?: () => void;
}

export function ReportPreview({ 
  isOpen, 
  onClose, 
  title, 
  data, 
  columns,
  onDownload 
}: ReportPreviewProps) {
  const { t, language } = useLanguage();
  const { shop } = useShop();

  const formatValue = (value: any, columnKey: string) => {
    if (value === null || value === undefined) return '';
    
    // Handle dates - check if already formatted (DD/MM/YYYY pattern)
    if (columnKey.toLowerCase().includes('date')) {
      if (typeof value === 'string' && /^\d{2}\/\d{2}\/\d{4}$/.test(value)) {
        // Already formatted, return as-is
        return value;
      }
      // Use shared formatter for consistency
      return formatDateShort(value);
    }
    
    if (typeof value === 'number') {
      if (columnKey.toLowerCase().includes('amount') || 
          columnKey.toLowerCase().includes('price') || 
          columnKey.toLowerCase().includes('total') ||
          columnKey.toLowerCase().includes('balance') ||
          columnKey.toLowerCase().includes('sales') ||
          columnKey.toLowerCase().includes('purchases') ||
          columnKey.toLowerCase().includes('collections') ||
          columnKey.toLowerCase().includes('value') ||
          columnKey.toLowerCase().includes('profit') ||
          columnKey.toLowerCase().includes('loss')) {
        return `₹${value.toFixed(2)}`;
      }
      if (columnKey.toLowerCase().includes('quantity')) {
        return value.toFixed(3);
      }
      return value.toString();
    }
    
    // Handle string numbers (from CSV data format)
    if (typeof value === 'string' && !isNaN(parseFloat(value))) {
      const numValue = parseFloat(value);
      if (columnKey.toLowerCase().includes('amount') || 
          columnKey.toLowerCase().includes('price') || 
          columnKey.toLowerCase().includes('total') ||
          columnKey.toLowerCase().includes('balance') ||
          columnKey.toLowerCase().includes('sales') ||
          columnKey.toLowerCase().includes('purchases') ||
          columnKey.toLowerCase().includes('collections') ||
          columnKey.toLowerCase().includes('value') ||
          columnKey.toLowerCase().includes('profit') ||
          columnKey.toLowerCase().includes('loss')) {
        return `₹${numValue.toFixed(2)}`;
      }
      if (columnKey.toLowerCase().includes('quantity')) {
        return numValue.toFixed(3);
      }
    }
    
    return value.toString();
  };

  const handleDownload = () => {
    if (onDownload) {
      onDownload();
    } else {
      // Default PDF generation
      generatePDF();
    }
  };

  const reportDoc = () => ({
    shop: shop ?? {},
    titleEn: title,
    headers: columns.map((col) => `${col.label} / ${col.labelTamil}`),
    rows: data.map((row) => columns.map((col) => formatValue(row[col.key], col.key))),
  });

  const handlePrint = () => {
    printReportDocument(reportDoc());
  };

  const generatePDF = () => {
    const doc = reportDoc();
    void generateReportPDF(doc.rows, title.replace(/\s+/g, "_"), doc.headers, title, { shopInfo: shop ?? null });
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1rem)] max-w-6xl overflow-x-clip overflow-y-auto p-3 sm:p-6">
        <DialogHeader>
          <div className="flex flex-wrap items-start gap-3">
            <DialogTitle className="min-w-0 flex-1 break-words text-base font-bold leading-snug [overflow-wrap:anywhere] sm:text-xl">
              {t("Report Preview", "அறிக்கை முன்னோட்டம்")}: {title}
            </DialogTitle>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <PrintLanguageSelector compact />
              <Button onClick={handlePrint} variant="outline" size="sm" className="min-h-[44px] min-w-[120px] flex-1 whitespace-normal sm:flex-none">
                <Printer className="h-4 w-4 mr-2" />
                {t("Print", "அச்சிடுக")}
              </Button>
              <Button onClick={handleDownload} size="sm" className="min-h-[44px] min-w-[120px] flex-1 whitespace-normal sm:flex-none">
                <Download className="h-4 w-4 mr-2" />
                {t("Download PDF", "PDF பதிவிறக்குக")}
              </Button>
              <Button variant="ghost" size="sm" onClick={onClose} aria-label={t("Close", "மூடு")} className="min-h-[44px] min-w-[44px] shrink-0">
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="mt-2 min-w-0 sm:mt-4">
          <div className="mb-4 text-sm text-gray-600">
            {t("Total Records", "மொத்த பதிவுகள்")}: {data.length}
          </div>

          {data.length > 0 ? (
            <div className="max-h-[60dvh] max-w-full overflow-auto overscroll-contain rounded-lg border border-gray-300 [-webkit-overflow-scrolling:touch]">
              <table className="w-full min-w-[560px] border-collapse text-sm">
                <thead>
                  <tr className="sticky top-0 bg-gray-100">
                    {columns.map((col) => (
                      <th key={col.key} className="border-b border-gray-300 px-3 py-2.5 text-left font-semibold leading-snug [overflow-wrap:anywhere]">
                        {language === 'ta' ? col.labelTamil : col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.map((row, index) => (
                    <tr key={index} className="hover:bg-gray-50">
                      {columns.map((col) => (
                        <td key={col.key} className="border-b border-gray-300 px-3 py-2.5 tabular-nums [overflow-wrap:anywhere]">
                          {formatValue(row[col.key], col.key)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="text-center py-8 text-gray-500">
              {t("No data found", "தரவு கிடைக்கவில்லை")}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}