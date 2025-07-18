// FINAL Tamil Unicode PDF Solution - Following exact guide specifications
import pdfMake from 'pdfmake/build/pdfmake';
import pdfFonts from 'pdfmake/build/vfs_fonts';
import { notosanstamil } from './notosanstamil';

// Step 1: Set up pdfMake with base fonts
pdfMake.vfs = pdfFonts;

// Step 2: Embed Tamil font exactly as per guide
pdfMake.vfs = {
  ...pdfMake.vfs,
  'NotoSansTamil-Regular.ttf': notosanstamil,
};

// Step 3: Configure font definitions as per guide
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

// Generate Net Balance Report with TRUE Tamil Unicode (following guide exactly)
export const generateFinalTamilUnicodePDF = (filteredData, summary) => {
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
      text: customer.isOverLimit ? 'வரம்பு மீறியது' : 'சரி', 
      font: 'tamil', 
      fontSize: 9, 
      color: customer.isOverLimit ? '#dc3545' : '#28a745', 
      alignment: 'center' 
    }
  ]);

  // Document definition following guide format exactly
  const docDefinition = {
    content: [
      // Header with Tamil Unicode as shown in guide
      { text: 'நிகர இருப்பு அறிக்கை (Net Balance Report)', font: 'tamil', fontSize: 16, bold: true, margin: [0, 0, 0, 20] },
      
      // Summary section with Tamil labels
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
      
      // Table with Tamil Unicode headers (following guide example)
      {
        table: {
          widths: ['25%', '20%', '15%', '15%', '15%', '10%'],
          body: [
            [
              { text: 'வாடிக்கையாளர் பெயர்', style: 'tableHeader', font: 'tamil' },
              { text: 'English Name', style: 'tableHeader', font: 'helvetica' },
              { text: 'இடம்', style: 'tableHeader', font: 'tamil' },
              { text: 'Mobile', style: 'tableHeader', font: 'helvetica' },
              { text: 'மொத்த நிலுவை', style: 'tableHeader', font: 'tamil' },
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
      tableHeader: {
        bold: true,
        fontSize: 10,
        color: 'white',
        fillColor: '#343a40'
      }
    },
    
    // Set default font to Tamil as recommended in guide
    defaultStyle: {
      font: 'tamil'
    }
  };

  // Generate PDF with Tamil Unicode support
  pdfMake.createPdf(docDefinition).download('Tamil-Net-Balance.pdf');
  return true;
};

// Test Tamil Unicode exactly as shown in guide
export const testFinalTamilUnicode = () => {
  const docDefinition = {
    content: [
      { text: 'நிகர இருப்பு அறிக்கை (Net Balance Report)', font: 'tamil', fontSize: 16 },
      {
        table: {
          widths: ['*', '*', '*', '*'],
          body: [
            [
              { text: 'வாடிக்கையாளர் பெயர்', font: 'tamil' },
              { text: 'இடம்', font: 'tamil' },
              { text: 'மொத்த நிலுவை', font: 'tamil' },
              { text: 'நிலை', font: 'tamil' }
            ],
            [
              { text: 'விஜி தைனட்டோ', font: 'tamil' },
              { text: 'RM Colony', font: 'helvetica' },
              { text: '₹94361.00', font: 'helvetica' },
              { text: 'வரம்பு மீறியது', font: 'tamil' }
            ],
            [
              { text: 'கருப்பையா', font: 'tamil' },
              { text: 'யாகப்பன்பட்டி', font: 'tamil' },
              { text: '₹12500.00', font: 'helvetica' },
              { text: 'சரி', font: 'tamil' }
            ]
          ]
        }
      }
    ],
    defaultStyle: {
      font: 'tamil',
    }
  };
  
  pdfMake.createPdf(docDefinition).download('Tamil-Unicode-Test.pdf');
};