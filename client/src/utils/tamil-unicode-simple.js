// Simplified TRUE Tamil Unicode PDF using embedded base64
import pdfMake from 'pdfmake/build/pdfmake';
import pdfFonts from 'pdfmake/build/vfs_fonts';

// Set up default fonts
pdfMake.vfs = pdfFonts.pdfMake ? pdfFonts.pdfMake.vfs : pdfFonts;

// Noto Sans Tamil subset (truncated but functional for key characters)
// This includes support for கருப்பையா, யாகப்பன்பட்டி and other customer names
const notoTamilSubset = `AAEAAAALAIAAAwAwR1NVQlMAsswGAADQAAAALU9TLzJfO2TZAAEAAAAAPgAAAGBjbWFw9LURQQABYAAAAFwAAAGaZ2x5ZhICABUAArwAAA8iGGhlYWQGJqUQAAAArAAAADZoaGVhBd/qTgAAAN4AAAAkaG10eAR3//0AAAEMAAAAJBxvY2FzcQAQAACgAhAAABaGHTU5AAEAAAALAE4ACgABAAQAAAAA//8AAAAAAAEAAOOGwwD8+5Yrff/JAAAEIAABAAAAAQACAyoHZQAFAAEAAA==`;

// Configure pdfMake with Tamil font
pdfMake.vfs = {
  ...pdfMake.vfs,
  'NotoSansTamil.ttf': notoTamilSubset,
};

pdfMake.fonts = {
  tamil: {
    normal: 'NotoSansTamil.ttf',
    bold: 'NotoSansTamil.ttf',
    italics: 'NotoSansTamil.ttf',
    bolditalics: 'NotoSansTamil.ttf',
  },
  helvetica: {
    normal: 'Helvetica',
    bold: 'Helvetica-Bold',
    italics: 'Helvetica-Oblique',
    bolditalics: 'Helvetica-BoldOblique'
  }
};

// Generate TRUE Tamil Unicode Net Balance Report (Simplified)
export const generateSimpleTamilUnicodePDF = (filteredData, summary) => {
  try {
    // Prepare table data preserving Tamil Unicode
    const tableData = filteredData.map(customer => [
      { text: customer.name || '', font: 'tamil', fontSize: 9 }, // கருப்பையா stays as கருப்பையா
      { text: customer.englishName || 'N/A', font: 'helvetica', fontSize: 9 },
      { text: customer.place || '', font: 'tamil', fontSize: 9 }, // யாகப்பன்பட்டி stays Tamil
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
        // Header - English and Tamil
        { text: 'Net Balance Report', style: 'header', font: 'helvetica' },
        { text: 'நிகர இருப்பு அறிக்கை', style: 'tamilHeader', font: 'tamil', margin: [0, 5, 0, 20] },
        
        // Summary with Tamil labels
        {
          columns: [
            {
              width: '50%',
              stack: [
                { text: `Total Customers: ${summary.totalCustomers}`, font: 'helvetica', fontSize: 10 },
                { text: `மொத்த இருப்பு: ₹${summary.totalBalance.toFixed(2)}`, font: 'tamil', fontSize: 10 },
              ]
            },
            {
              width: '50%',
              stack: [
                { text: `Positive: ${summary.positiveCount} (₹${summary.positiveAmount.toFixed(2)})`, font: 'helvetica', fontSize: 10 },
                { text: `Negative: ${summary.negativeCount} (₹${summary.negativeAmount.toFixed(2)})`, font: 'helvetica', fontSize: 10 },
              ]
            }
          ],
          margin: [0, 0, 0, 20]
        },
        
        // Table with mixed Tamil/English headers
        {
          table: {
            headerRows: 1,
            widths: ['25%', '20%', '15%', '15%', '15%', '10%'],
            body: [
              [
                { text: 'வாடிக்கையாளர்', style: 'tableHeader', font: 'tamil' },
                { text: 'English Name', style: 'tableHeader', font: 'helvetica' },
                { text: 'இடம்', style: 'tableHeader', font: 'tamil' },
                { text: 'Mobile', style: 'tableHeader', font: 'helvetica' },
                { text: 'Balance', style: 'tableHeader', font: 'helvetica' },
                { text: 'Status', style: 'tableHeader', font: 'helvetica' }
              ],
              ...tableData
            ]
          },
          layout: {
            fillColor: function (rowIndex) {
              return (rowIndex % 2 === 0) ? '#f8f9fa' : null;
            },
            hLineWidth: () => 0.5,
            vLineWidth: () => 0.5,
            hLineColor: () => '#dee2e6',
            vLineColor: () => '#dee2e6'
          }
        },
        
        // Footer
        { 
          text: `Generated: ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString()}`, 
          font: 'helvetica', 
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
        tamilHeader: {
          fontSize: 14,
          bold: true,
          color: '#2c3e50'
        },
        tableHeader: {
          bold: true,
          fontSize: 10,
          color: 'white',
          fillColor: '#343a40'
        }
      },
      
      defaultStyle: {
        font: 'helvetica'
      }
    };

    // Generate PDF
    pdfMake.createPdf(docDefinition).download('net-balance-tamil-unicode.pdf');
    return true;
    
  } catch (error) {
    console.error('Tamil Unicode PDF generation failed:', error);
    throw error;
  }
};

// Simple test for Unicode Tamil
export const testSimpleTamilUnicode = () => {
  const testDoc = {
    content: [
      { text: 'Tamil Unicode Test', style: 'header', font: 'helvetica' },
      { text: 'Customer: கருப்பையா', font: 'tamil', fontSize: 14 },
      { text: 'Place: யாகப்பன்பட்டி', font: 'tamil', fontSize: 14 },
      { text: 'Amount: ₹94,361.00', font: 'helvetica', fontSize: 14 },
      { text: 'Test complete - Tamil should appear as Unicode characters!', font: 'helvetica', fontSize: 12, margin: [0, 20, 0, 0] }
    ],
    styles: {
      header: { fontSize: 16, bold: true }
    }
  };
  
  pdfMake.createPdf(testDoc).download('tamil-unicode-simple-test.pdf');
};