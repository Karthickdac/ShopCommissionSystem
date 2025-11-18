import { useState } from "react";
import { useLanguage } from "@/lib/language-context";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download, X, Printer } from "lucide-react";
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { setupTamilFont, prepareTextWithFont, containsTamilText } from "@/utils/tamil-font";
import { formatDateShort } from "@/utils/date-formatter";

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

  const handlePrint = () => {
    // Create a new window for printing
    const printWindow = window.open('', '_blank', 'width=800,height=600');
    if (!printWindow) return;

    const printContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>${title}</title>
          <style>
            @page {
              size: A4;
              margin: 20mm;
            }
            body {
              font-family: Arial, sans-serif;
              font-size: 12px;
              line-height: 1.4;
              margin: 0;
              color: #333;
            }
            .header {
              text-align: center;
              margin-bottom: 30px;
              border-bottom: 2px solid #333;
              padding-bottom: 20px;
            }
            .company-name {
              font-size: 18px;
              font-weight: bold;
              margin-bottom: 5px;
              color: #2563eb;
            }
            .report-title {
              font-size: 16px;
              font-weight: bold;
              margin: 10px 0;
              color: #333;
            }
            .report-info {
              font-size: 10px;
              color: #666;
              margin-bottom: 10px;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              margin-top: 20px;
            }
            th, td {
              border: 1px solid #ddd;
              padding: 8px;
              text-align: left;
              font-size: 10px;
            }
            th {
              background-color: #f8f9fa;
              font-weight: bold;
              color: #2563eb;
            }
            tr:nth-child(even) {
              background-color: #f8f9fa;
            }
            .footer {
              margin-top: 30px;
              text-align: center;
              font-size: 10px;
              color: #666;
              border-top: 1px solid #ddd;
              padding-top: 10px;
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div class="company-name">K.M.M. FISH TRADERS</div>
            <div style="font-size: 10px; color: #666;">Fresh Fish Commission Agent</div>
            <div style="font-size: 10px; color: #666;">No. 11, Solai Hall Theatre (Opp), Fish Market, Dindigul - 624001</div>
            <div style="font-size: 10px; color: #666;">Ph: +91 98765 43210 / +91 87654 32109</div>
            <div class="report-title">${title}</div>
            <div class="report-info">
              Generated on: ${new Date().toLocaleDateString('en-GB')} at ${new Date().toLocaleTimeString()} | 
              Total Records: ${data.length}
            </div>
          </div>
          
          <table>
            <thead>
              <tr>
                ${columns.map(col => `<th>${col.label}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${data.map(row => `
                <tr>
                  ${columns.map(col => `<td>${formatValue(row[col.key], col.key)}</td>`).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
          
          <div class="footer">
            <p>This is a computer generated report from K.M.M. FISH TRADERS management system.</p>
          </div>
        </body>
      </html>
    `;

    printWindow.document.write(printContent);
    printWindow.document.close();
    
    // Wait for content to load then print
    printWindow.onload = () => {
      printWindow.focus();
      printWindow.print();
      printWindow.onafterprint = () => {
        printWindow.close();
      };
    };
  };

  const generatePDF = () => {
    const doc = new jsPDF();
    
    // Setup Tamil Unicode font support
    const tamilFontLoaded = setupTamilFont(doc);
    
    // Set font for better Unicode support
    doc.setFont('helvetica', 'normal');
    
    // Title
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text(title, 20, 20);
    
    // Date
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text(`Date: ${formatDate(new Date())}`, 20, 30);
    
    // Table headers - Use English for better PDF compatibility
    const headers = columns.map(col => col.label);
    
    // Table data - Convert Tamil text using improved transliteration
    const tableData = data.map(row => 
      columns.map(col => {
        const value = row[col.key];
        if (col.key.includes('Date') || col.key.includes('date')) {
          return formatDate(value);
        }
        if (typeof value === 'number') {
          return value.toFixed(2);
        }
        // Use Tamil Unicode font or transliteration fallback
        if (typeof value === 'string' && containsTamilText(value)) {
          return prepareTextWithFont(doc, value);
        }
        // For Tamil product names, prefer English if available, otherwise transliterate
        if (col.key === 'productTamil' && row['productEnglish']) {
          return row['productEnglish'];
        }
        return value || '';
      })
    );
    
    autoTable(doc, {
      head: [headers],
      body: tableData,
      startY: 40,
      styles: { 
        fontSize: 8,
        cellPadding: 2,
        font: 'helvetica'
      },
      headStyles: { 
        fillColor: [41, 128, 185],
        textColor: 255,
        fontSize: 9,
        fontStyle: 'bold'
      },
      bodyStyles: {
        fontSize: 8
      }
    });
    
    doc.save(`${title.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.pdf`);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex justify-between items-center">
            <DialogTitle className="text-xl font-bold">
              {t("Report Preview", "அறிக்கை முன்னோட்டம்")}: {title}
            </DialogTitle>
            <div className="flex space-x-2">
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
                        {language === 'tamil' ? col.labelTamil : col.label}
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