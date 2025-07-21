// Universal English PDF Generator for All Reports
// This ensures ALL reports download PDFs in English regardless of preview language

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

// English PDF Generator - Force English for all PDF downloads
export const generateEnglishPDF = (data, filename, headers, title, options = {}) => {
  try {
    if (!data || data.length === 0) {
      throw new Error("No data available for report generation");
    }

    const doc = new jsPDF();
    
    // Company Header in English
    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    doc.text("Sri Raja Karuppannasamy Tunai", 105, 15, { align: 'center' });
    
    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.text("K.M.M. FISH TRADERS", 105, 25, { align: 'center' });
    
    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text("Fresh Fish Commission Agent", 105, 35, { align: 'center' });
    
    doc.setFontSize(8);
    doc.text("No. 11, Solai Hall Theatre (Opp), Fish Market, Dindigul - 624001", 105, 45, { align: 'center' });
    doc.text("Ph: +91 98765 43210 / +91 87654 32109", 105, 52, { align: 'center' });
    
    // Add horizontal line
    doc.setLineWidth(0.5);
    doc.line(20, 58, 190, 58);
    
    // Report Title in English
    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text(title, 105, 68, { align: 'center' });
    
    // Date range
    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    const dateRange = options.dateRange;
    if (dateRange) {
      doc.text(`Report Period: ${dateRange.startDate} to ${dateRange.endDate}`, 20, 78);
    }
    
    // Generation info
    doc.setFontSize(8);
    doc.text(`Generated on: ${new Date().toLocaleDateString('en-GB')} at ${new Date().toLocaleTimeString()}`, 20, 85);
    doc.text(`Total Records: ${data.length}`, 150, 85);
    
    // Convert Tamil text to English transliteration for PDF
    const transliterateData = data.map(row => {
      const newRow = {};
      headers.forEach(header => {
        let value = row[header];
        
        // Handle null/undefined values first
        if (value === null || value === undefined || value === '') {
          newRow[header] = '';
          return;
        }
        
        // Format numbers properly - check for numeric columns
        const headerLower = header.toLowerCase();
        if (headerLower.includes('amount') || 
            headerLower.includes('price') || 
            headerLower.includes('total') ||
            headerLower.includes('balance') ||
            headerLower.includes('quantity')) {
          
          // Handle numeric string values from database
          let numericValue;
          if (typeof value === 'string') {
            // Database numeric fields come as strings, parse them directly
            numericValue = parseFloat(value);
          } else if (typeof value === 'number') {
            numericValue = value;
          } else {
            numericValue = 0; // Default for null/undefined
          }
          
          if (!isNaN(numericValue)) {
            if (headerLower.includes('quantity')) {
              // Quantities don't need currency symbol
              value = numericValue.toFixed(3);
            } else {
              // Amounts, prices, totals, balances need currency symbol
              value = `₹${numericValue.toFixed(2)}`;
            }
          } else {
            value = headerLower.includes('quantity') ? '0.000' : '₹0.00';
          }
        } else {
          // Convert Tamil names to English transliteration for text fields
          if (typeof value === 'string') {
            value = tamilToEnglish(value);
          }
        }
        
        newRow[header] = value;
      });
      return newRow;
    });
    
    // Create professional table
    autoTable(doc, {
      startY: 92,
      head: [headers],
      body: transliterateData.map(row => headers.map(header => String(row[header] || ''))),
      styles: {
        fontSize: 8,
        cellPadding: 3,
        font: "helvetica",
        lineColor: [100, 100, 100],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [52, 152, 219],
        textColor: [255, 255, 255],
        fontSize: 9,
        fontStyle: 'bold',
        halign: 'center',
        cellPadding: 4,
      },
      bodyStyles: {
        fontSize: 7,
        textColor: [30, 30, 30],
      },
      alternateRowStyles: {
        fillColor: [245, 245, 245],
      },
      margin: { top: 92, left: 14, right: 14 },
      theme: 'striped',
    });
    
    // Add total if specified
    if (options.showTotal && options.totalValue) {
      const finalY = doc.previousAutoTable.finalY + 10;
      
      // Add total row
      doc.setFontSize(10);
      doc.setFont("helvetica", "bold");
      doc.text(options.totalLabel || 'Total:', 120, finalY);
      doc.text(options.totalValue, 170, finalY, { align: 'right' });
    }
    
    // Save with English filename
    doc.save(`${filename}_${new Date().toISOString().split('T')[0]}.pdf`);
    
    return true;
  } catch (error) {
    console.error("Error generating English PDF:", error);
    throw error;
  }
};

// Tamil to English transliteration mapping
const tamilToEnglish = (text) => {
  if (!text || typeof text !== 'string') return text;
  
  // Common Tamil to English transliterations for fish trading
  const transliterations = {
    // Customer names
    'ராஜா': 'Raja',
    'கருப்பையா': 'Karuppayya', 
    'முருகன்': 'Murugan',
    'சிவா': 'Siva',
    'குமார்': 'Kumar',
    'சுரேஷ்': 'Suresh',
    'ராமன்': 'Raman',
    'கண்ணன்': 'Kannan',
    'பாலு': 'Balu',
    'மணி': 'Mani',
    'ஆட்டோ அருள்': 'Auto Arul',
    
    // Fish names
    'பெரிய காரல்': 'Big Carp',
    'கெண்டை': 'Rohu',
    'வஞ்சிரம்': 'King Fish',
    'நெத்திலி': 'Anchovy',
    'மத்தி': 'Sardine',
    'சூரை': 'Shark',
    'ஆயிரை': 'Mackerel',
    'வெள்ளை': 'Silver Pomfret',
    'கெலுத்தி': 'Tuna',
    
    // Places
    'யாகப்பன்பட்டி': 'Yakkapanpatti',
    'திண்டுக்கல்': 'Dindigul',
    'மதுரை': 'Madurai',
    'சென்னை': 'Chennai',
    
    // Common words
    'வாடிக்கையாளர்': 'Customer',
    'விற்பனை': 'Sales', 
    'கொள்முதல்': 'Purchase',
    'அறிக்கை': 'Report',
    'மொத்தம்': 'Total',
    'இருப்பு': 'Balance',
    'நிலுவை': 'Outstanding',
  };
  
  // Apply transliterations
  let result = text;
  for (const [tamil, english] of Object.entries(transliterations)) {
    result = result.replace(new RegExp(tamil, 'g'), english);
  }
  
  return result;
};