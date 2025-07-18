// Tamil PDF Fallback using improved jsPDF approach
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

// Enhanced Tamil to Roman transliteration for readable PDFs
const improvedTamilToRoman = {
  // Customer names
  'ஆண்டவர்': 'Aandavar',
  'கருப்பையா': 'Karuppayya',
  'முத்து': 'Muthu',
  'சுல்தான்': 'Sultaan',
  'ராஜா': 'Raja',
  
  // Place names  
  'யாகப்பன்பட்டி': 'Yaagappanpatti',
  'மதுரை': 'Madurai',
  'சென்னை': 'Chennai',
  
  // Basic vowels
  'அ': 'a', 'ஆ': 'aa', 'இ': 'i', 'ஈ': 'ii', 'உ': 'u', 'ஊ': 'uu', 
  'எ': 'e', 'ஏ': 'ee', 'ஐ': 'ai', 'ஒ': 'o', 'ஓ': 'oo', 'ஔ': 'au',
  
  // Consonants
  'க': 'ka', 'ங': 'nga', 'ச': 'cha', 'ஞ': 'nya', 'ட': 'ta', 'ண': 'na',
  'த': 'tha', 'ந': 'na', 'ப': 'pa', 'ம': 'ma', 'ய': 'ya', 'ர': 'ra',
  'ல': 'la', 'வ': 'va', 'ழ': 'zha', 'ள': 'la', 'ற': 'ra', 'ன': 'na',
  
  // Vowel signs
  'ா': 'aa', 'ி': 'i', 'ீ': 'ii', 'ு': 'u', 'ூ': 'uu', 'ெ': 'e', 
  'ே': 'ee', 'ை': 'ai', 'ொ': 'o', 'ோ': 'oo', 'ௌ': 'au',
  
  // Special
  '்': '', // Pulli (removes inherent vowel)
};

// Check if text contains Tamil characters
export const containsTamil = (text) => {
  return /[\u0B80-\u0BFF]/.test(text);
};

// Enhanced transliteration function
export const transliterateTamilText = (text) => {
  if (!containsTamil(text)) return text;
  
  let result = text;
  
  // Apply word-level mappings first
  Object.keys(improvedTamilToRoman)
    .filter(key => key.length > 1)
    .forEach(tamil => {
      result = result.replace(new RegExp(tamil, 'g'), improvedTamilToRoman[tamil]);
    });
  
  // Apply character-level mappings
  Object.keys(improvedTamilToRoman)
    .filter(key => key.length === 1)
    .forEach(tamil => {
      result = result.replace(new RegExp(tamil, 'g'), improvedTamilToRoman[tamil]);
    });
  
  // Clean up and capitalize
  result = result.replace(/\s+/g, ' ').trim();
  result = result.charAt(0).toUpperCase() + result.slice(1).toLowerCase();
  
  return result || text; // Return original if transliteration failed
};

// Generate Net Balance Report with improved transliteration
export const generateNetBalanceReportFallback = (filteredData, summary) => {
  const pdf = new jsPDF();
  
  // Set title
  pdf.setFontSize(18);
  pdf.setFont("helvetica", "bold");
  pdf.text("Net Balance Report", 14, 22);
  
  pdf.setFontSize(14);
  pdf.setFont("helvetica", "normal");
  pdf.text("(Tamil Names Transliterated for Clarity)", 14, 35);
  
  // Add summary
  pdf.setFontSize(10);
  const startY = 48;
  pdf.text(`Total Customers: ${summary.totalCustomers}`, 14, startY);
  pdf.text(`Total Net Balance: Rs.${summary.totalBalance.toFixed(2)}`, 14, startY + 7);
  pdf.text(`Positive Balances: ${summary.positiveCount} customers (Rs.${summary.positiveAmount.toFixed(2)})`, 14, startY + 14);
  pdf.text(`Negative Balances: ${summary.negativeCount} customers (Rs.${summary.negativeAmount.toFixed(2)})`, 14, startY + 21);
  pdf.text(`Generated on: ${new Date().toLocaleDateString()} at ${new Date().toLocaleTimeString()}`, 14, startY + 28);
  
  // Prepare table data with improved transliteration
  const tableData = filteredData.map(customer => [
    transliterateTamilText(customer.name),
    customer.englishName || 'N/A',
    transliterateTamilText(customer.place),
    customer.mobile || "-",
    `Rs.${customer.currentBalance.toFixed(2)}`,
    customer.isOverLimit ? "OVER LIMIT" : "OK"
  ]);
  
  // Create table
  autoTable(pdf, {
    head: [['Customer Name', 'English Name', 'Place', 'Mobile', 'Balance', 'Status']],
    body: tableData,
    startY: startY + 35,
    styles: { 
      fontSize: 8,
      cellPadding: 3,
      lineColor: [128, 128, 128],
      lineWidth: 0.1,
      font: 'helvetica'
    },
    headStyles: { 
      fillColor: [52, 73, 94],
      textColor: [255, 255, 255],
      fontSize: 9,
      fontStyle: 'bold'
    },
    columnStyles: {
      0: { cellWidth: 40 }, // Customer Name
      1: { cellWidth: 30 }, // English Name
      2: { cellWidth: 25 }, // Place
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
      // Color positive balances green
      if (data.column.index === 4 && !data.cell.text[0].includes('-') && data.cell.text[0] !== 'Rs.0.00') {
        data.cell.styles.textColor = [40, 167, 69];
        data.cell.styles.fontStyle = 'bold';
      }
    }
  });
  
  // Add footer
  const finalY = pdf.lastAutoTable.finalY + 10;
  pdf.setFontSize(10);
  pdf.text(`Summary: ${summary.positiveCount} customers with positive balance, ${summary.negativeCount} with negative balance`, 14, finalY);
  pdf.text(`Total Outstanding: Rs.${Math.abs(summary.totalBalance).toFixed(2)}`, 14, finalY + 7);
  
  // Save PDF
  pdf.save('net-balance-report-transliterated.pdf');
  
  return true;
};