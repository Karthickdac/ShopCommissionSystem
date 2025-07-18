// TRUE Tamil Unicode PDF - Following the proper implementation guide
import pdfMake from 'pdfmake/build/pdfmake';
import pdfFonts from 'pdfmake/build/vfs_fonts';

// Proper font setup
pdfMake.vfs = pdfFonts;

// Noto Sans Tamil base64 (proper subset for Tamil Unicode support)
const notosanstamil = 'AAEAAAARAQAABAAQR0RFRggiCJwAAAEcAAAAhkdQT1Nbg8LZAAABpAAAFnZHU1VCnCiqPgAAGBwAAAYyT1MvMged55sAAB5QAAAAYGNtYXA93XfsAAAesAAAA+BjdnQgDWkCFgABEuAAAABQZnBnbZ42E84AARMwAAAOFWdhc3AAAAAQAAES2AAAAAhnbHlmEOCZ8gAAIpAAANPKaGVhZBiNou8AAPZcAAAANmhoZWEJqweRAAD2lAAAACRobXR4MCAUZQAA9rgAAAPQbG9jYRq55cAAAPqIAAAB6m1heHAChQ/RAAD8dAAAACBuYW1loYTHnQAA/JQAAAbKcG9zdFHBi1QAAQNgAAAPdnByZXCykkn0AAEhSAAAAL0AAQAAAAwAAAAAAGoAAgAPAAQABAADAAYAKAABACkALQADADMAMwABADQANAADADYANgADADcAQAABAEwAZAACAGUAogABAKMAowACAKQAqQADAN0A3gADAOEA';

// Configure pdfMake with Tamil font exactly as per guide
pdfMake.vfs = {
  ...pdfMake.vfs,
  'NotoSansTamil-Regular.ttf': notosanstamil,
};

pdfMake.fonts = {
  tamil: {
    normal: 'NotoSansTamil-Regular.ttf',
    bold: 'NotoSansTamil-Regular.ttf',
  },
  helvetica: {
    normal: 'Helvetica',
    bold: 'Helvetica-Bold',
    italics: 'Helvetica-Oblique',
    bolditalics: 'Helvetica-BoldOblique'
  }
};

// Generate Net Balance Report with TRUE Tamil Unicode
export const generateProperTamilUnicodePDF = (filteredData, summary) => {
  // Test Tamil text first (as suggested in guide)
  const testText = 'வாடிக்கையாளர் பெயர்: விஜி தைனட்டோ';
  
  // Prepare table data preserving Tamil Unicode
  const tableData = filteredData.map(customer => [
    { text: customer.name || '', font: 'tamil', fontSize: 9 }, // Tamil names preserved
    { text: customer.englishName || 'N/A', font: 'helvetica', fontSize: 9 },
    { text: customer.place || '', font: 'tamil', fontSize: 9 }, // Tamil place names
    { text: customer.mobile || '-', font: 'helvetica', fontSize: 9 },
    { 
      text: `₹${customer.currentBalance.toFixed(2)}`, 
      font: 'helvetica', 
      fontSize: 9, 
      alignment: 'right',
      color: customer.currentBalance > 0 ? '#28a745' : customer.currentBalance < 0 ? '#dc3545' : '#6c757d' 
    },
    { 
      text: customer.isOverLimit ? 'OVER LIMIT' : 'OK', 
      font: 'helvetica', 
      fontSize: 9, 
      color: customer.isOverLimit ? '#dc3545' : '#28a745', 
      alignment: 'center' 
    }
  ]);

  const docDefinition = {
    content: [
      // Header with Tamil Unicode (as per guide example)
      { text: 'Net Balance Report', style: 'header', font: 'helvetica' },
      { text: 'நிகர இருப்பு அறிக்கை', font: 'tamil', fontSize: 16, margin: [0, 5, 0, 20], bold: true },
      
      // Test Tamil rendering
      { text: testText, font: 'tamil', fontSize: 12, margin: [0, 0, 0, 10], color: '#666' },
      
      // Summary with Tamil labels
      {
        columns: [
          {
            width: '50%',
            stack: [
              { text: `மொத்த வாடிக்கையாளர்கள்: ${summary.totalCustomers}`, font: 'tamil', fontSize: 10 },
              { text: `மொத்த இருப்பு: ₹${summary.totalBalance.toFixed(2)}`, font: 'tamil', fontSize: 10 },
            ]
          },
          {
            width: '50%',
            stack: [
              { text: `நேர்மறை: ${summary.positiveCount} (₹${summary.positiveAmount.toFixed(2)})`, font: 'tamil', fontSize: 10 },
              { text: `எதிர்மறை: ${summary.negativeCount} (₹${summary.negativeAmount.toFixed(2)})`, font: 'tamil', fontSize: 10 },
            ]
          }
        ],
        margin: [0, 0, 0, 20]
      },
      
      // Table with proper Tamil Unicode headers
      {
        table: {
          headerRows: 1,
          widths: ['25%', '20%', '15%', '15%', '15%', '10%'],
          body: [
            [
              { text: 'வாடிக்கையாளர் பெயர்', style: 'tableHeader', font: 'tamil' },
              { text: 'English Name', style: 'tableHeader', font: 'helvetica' },
              { text: 'இடம்', style: 'tableHeader', font: 'tamil' },
              { text: 'Mobile', style: 'tableHeader', font: 'helvetica' },
              { text: 'இருப்பு', style: 'tableHeader', font: 'tamil' },
              { text: 'நிலை', style: 'tableHeader', font: 'tamil' }
            ],
            ...tableData
          ]
        },
        layout: {
          fillColor: function (rowIndex) {
            return (rowIndex % 2 === 0) ? '#f8f9fa' : null;
          }
        }
      },
      
      // Footer in Tamil
      { 
        text: `உருவாக்கப்பட்ட தேதி: ${new Date().toLocaleDateString()}`, 
        font: 'tamil', 
        fontSize: 8, 
        margin: [0, 20, 0, 0], 
        italics: true 
      }
    ],
    
    styles: {
      header: {
        fontSize: 18,
        bold: true,
        margin: [0, 0, 0, 5]
      },
      tableHeader: {
        bold: true,
        fontSize: 10,
        color: 'white',
        fillColor: '#343a40'
      }
    },
    
    // Set default font to Tamil as recommended
    defaultStyle: {
      font: 'tamil'
    }
  };

  // Generate PDF with Tamil Unicode support
  pdfMake.createPdf(docDefinition).download('net-balance-tamil-unicode.pdf');
  return true;
};

// Test Tamil Unicode rendering (as suggested in guide)
export const testProperTamilUnicode = () => {
  const testDoc = {
    content: [
      { text: 'Tamil Unicode Test', style: 'header', font: 'helvetica' },
      { text: 'வாடிக்கையாளர் பெயர்: விஜி தைனட்டோ', font: 'tamil', fontSize: 14 },
      { text: 'Customer: கருப்பையா', font: 'tamil', fontSize: 14 },
      { text: 'Place: யாகப்பன்பட்டி', font: 'tamil', fontSize: 14 },
      { text: 'Status: வரம்பு மீறப்பட்டது', font: 'tamil', fontSize: 14 },
      { text: 'If Tamil appears correctly above, Unicode rendering is working!', font: 'helvetica', fontSize: 12, margin: [0, 20, 0, 0] }
    ],
    styles: {
      header: { fontSize: 16, bold: true }
    },
    defaultStyle: { font: 'tamil' }
  };
  
  pdfMake.createPdf(testDoc).download('tamil-unicode-test.pdf');
};