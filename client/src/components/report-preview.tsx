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
      <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex justify-between items-center">
            <DialogTitle className="text-xl font-bold">
              {t("Report Preview", "அறிக்கை முன்னோட்டம்")}: {title}
            </DialogTitle>
            <div className="flex flex-wrap items-center gap-2">
              <PrintLanguageSelector compact />
              <Button onClick={handlePrint} variant="outline" size="sm">
                <Printer className="h-4 w-4 mr-2" />
                {t("Print", "அச்சிடுக")}
              </Button>
              <Button onClick={handleDownload} size="sm">
                <Download className="h-4 w-4 mr-2" />
                {t("Download PDF", "PDF பதிவிறக்குக")}
              </Button>
              <Button variant="ghost" size="sm" onClick={onClose}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="mt-4">
          <div className="mb-4 text-sm text-gray-600">
            {t("Total Records", "மொத்த பதிவுகள்")}: {data.length}
          </div>

          {data.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse border border-gray-300">
                <thead>
                  <tr className="bg-gray-100">
                    {columns.map((col) => (
                      <th key={col.key} className="border border-gray-300 px-4 py-2 text-left">
                        {language === 'ta' ? col.labelTamil : col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.map((row, index) => (
                    <tr key={index} className="hover:bg-gray-50">
                      {columns.map((col) => (
                        <td key={col.key} className="border border-gray-300 px-4 py-2">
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