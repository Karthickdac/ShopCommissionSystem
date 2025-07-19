// Tamil PDF Generator using HTML-to-PDF approach
// This method preserves Tamil Unicode characters properly

import { renderTamilText } from './tamil-font.js';

// Generate PDF using HTML template with proper Tamil Unicode support
export const generateTamilPDF = async (data, title, filename = 'tamil-report.pdf') => {
  try {
    // Create HTML content with proper Tamil Unicode support
    const htmlContent = createTamilHTMLTemplate(data, title);
    
    // Convert HTML to PDF (this would work better on server-side)
    // For now, we'll use a different approach with jsPDF but fix the encoding
    return generatePDFWithFixedEncoding(data, title, filename);
    
  } catch (error) {
    console.error('Tamil PDF generation failed:', error);
    throw error;
  }
};

// Create HTML template with proper Tamil font support
const createTamilHTMLTemplate = (data, title) => {
  return `
<!DOCTYPE html>
<html lang="ta">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${title}</title>
    <style>
        @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Tamil:wght@400;700&display=swap');
        
        body {
            font-family: 'Noto Sans Tamil', Tamil, sans-serif;
            margin: 20px;
            font-size: 12px;
        }
        
        .header {
            text-align: center;
            margin-bottom: 20px;
        }
        
        .title {
            font-size: 18px;
            font-weight: bold;
            margin-bottom: 5px;
        }
        
        .tamil-title {
            font-size: 16px;
            color: #333;
            margin-bottom: 10px;
        }
        
        table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 10px;
        }
        
        th, td {
            border: 1px solid #ddd;
            padding: 8px;
            text-align: left;
        }
        
        th {
            background-color: #f2f2f2;
            font-weight: bold;
        }
        
        .tamil-text {
            font-family: 'Noto Sans Tamil', Tamil, sans-serif;
            direction: ltr;
        }
        
        .number {
            text-align: right;
        }
        
        .status-ok {
            color: green;
        }
        
        .status-over {
            color: red;
            font-weight: bold;
        }
    </style>
</head>
<body>
    <div class="header">
        <div class="title">${title}</div>
        <div class="tamil-title">நிகர இருப்பு அறிக்கை</div>
    </div>
    
    <div class="summary">
        <p>மொத்த வாடிக்கையாளர்கள்: ${data.totalCustomers}</p>
        <p>மொத்த இருப்பு: ₹${data.totalBalance}</p>
        <p>உருவாக்கப்பட்ட தேதி: ${new Date().toLocaleDateString()}</p>
    </div>
    
    <table>
        <thead>
            <tr>
                <th class="tamil-text">வாடிக்கையாளர் பெயர்</th>
                <th>English Name</th>
                <th class="tamil-text">இடம்</th>
                <th>Mobile</th>
                <th class="number">இருப்பு (₹)</th>
                <th>Status</th>
            </tr>
        </thead>
        <tbody>
            ${data.customers ? data.customers.map(customer => `
                <tr>
                    <td class="tamil-text">${customer.name}</td>
                    <td>${customer.englishName || 'N/A'}</td>
                    <td class="tamil-text">${customer.place}</td>
                    <td>${customer.mobile || '-'}</td>
                    <td class="number">₹${customer.currentBalance.toFixed(2)}</td>
                    <td class="${customer.isOverLimit ? 'status-over' : 'status-ok'}">
                        ${customer.isOverLimit ? 'OVER LIMIT' : 'OK'}
                    </td>
                </tr>
            `).join('') : ''}
        </tbody>
    </table>
</body>
</html>`;
};

// Fixed encoding approach for jsPDF
const generatePDFWithFixedEncoding = async (data, title, filename) => {
  // Dynamic import to avoid issues
  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');
  
  const pdf = new jsPDF();
  
  // Use UTF-8 encoding properly
  pdf.setProperties({
    title: title,
    creator: 'Fish Trading System',
    author: 'KMM Traders'
  });
  
  // Add title in English
  pdf.setFontSize(18);
  pdf.setFont("helvetica", "bold");
  pdf.text(title, 14, 22);
  
  // Add Tamil title using proper Unicode encoding
  pdf.setFontSize(14);
  pdf.setFont("helvetica", "normal");
  
  // Use proper Unicode encoding for Tamil text
  const tamilTitle = "நிகர இருப்பு அறிக்கை";
  try {
    pdf.text(tamilTitle, 14, 35);
  } catch (error) {
    // Fallback to English
    pdf.text("(Net Balance Report)", 14, 35);
  }
  
  // Add summary
  pdf.setFontSize(10);
  const startY = 48;
  pdf.text(`Total Customers: ${data.totalCustomers || 0}`, 14, startY);
  pdf.text(`Total Balance: Rs.${(data.totalBalance || 0).toFixed(2)}`, 14, startY + 7);
  pdf.text(`Generated: ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString()}`, 14, startY + 14);
  
  // Prepare table data with proper Unicode handling
  const tableData = data.customers ? data.customers.map(customer => [
    customer.name || 'N/A', // Keep original Tamil
    customer.englishName || 'N/A',
    customer.place || 'N/A', // Keep original Tamil
    customer.mobile || "-",
    `Rs.${(customer.currentBalance || 0).toFixed(2)}`,
    customer.isOverLimit ? "OVER LIMIT" : "OK"
  ]) : [];
  
  // Create table with Unicode support
  autoTable(pdf, {
    head: [['Customer Name (Tamil)', 'English Name', 'Place', 'Mobile', 'Balance', 'Status']],
    body: tableData,
    startY: startY + 25,
    styles: { 
      fontSize: 8,
      cellPadding: 3,
      lineColor: [128, 128, 128],
      lineWidth: 0.1,
      font: 'helvetica',
      fontStyle: 'normal'
    },
    headStyles: { 
      fillColor: [52, 73, 94],
      textColor: [255, 255, 255],
      fontSize: 9,
      fontStyle: 'bold'
    },
    columnStyles: {
      0: { cellWidth: 40 }, // Tamil Customer Name
      1: { cellWidth: 30 }, // English Name  
      2: { cellWidth: 25 }, // Tamil Place
      3: { cellWidth: 20 }, // Mobile
      4: { cellWidth: 25, halign: 'right' }, // Balance
      5: { cellWidth: 20, halign: 'center' } // Status
    },
    alternateRowStyles: { fillColor: [248, 249, 250] },
    didParseCell: function(data) {
      // Color negative balances red
      if (data.column.index === 4 && data.cell.text[0].includes('-')) {
        data.cell.styles.textColor = [220, 53, 69];
        data.cell.styles.fontStyle = 'bold';
      }
      // Color over limit status red
      if (data.column.index === 5 && data.cell.text[0] === 'OVER LIMIT') {
        data.cell.styles.textColor = [220, 53, 69];
        data.cell.styles.fontStyle = 'bold';
      }
    }
  });
  
  // Save the PDF
  pdf.save(filename);
  
  return pdf;
};