// Simple PDF test to verify basic functionality
import pdfMake from 'pdfmake/build/pdfmake';
import pdfFonts from 'pdfmake/build/vfs_fonts';

// Set up fonts
pdfMake.vfs = pdfFonts;

export const testSimplePDF = () => {
  const docDefinition = {
    content: [
      { text: 'Net Balance Report Test', fontSize: 16, bold: true },
      { text: 'Customer: Karuppayya (கருப்பையா)', fontSize: 12 },
      { text: 'Balance: ₹1000.00', fontSize: 12 },
      { text: 'Status: Active', fontSize: 12 }
    ]
  };
  
  pdfMake.createPdf(docDefinition).download('simple-test.pdf');
};

export const generateSimpleNetBalancePDF = (data, summary) => {
  const docDefinition = {
    content: [
      { text: 'Net Balance Report', fontSize: 18, bold: true, margin: [0, 0, 0, 20] },
      { text: `Total Customers: ${summary.totalCustomers}`, fontSize: 12 },
      { text: `Total Balance: ₹${summary.totalBalance.toFixed(2)}`, fontSize: 12, margin: [0, 0, 0, 20] },
      {
        table: {
          headerRows: 1,
          widths: ['*', '*', '*', '*'],
          body: [
            ['Customer Name', 'English Name', 'Place', 'Balance'],
            ...data.slice(0, 10).map(customer => [
              customer.name || '',
              customer.englishName || '',
              customer.place || '',
              `₹${customer.currentBalance.toFixed(2)}`
            ])
          ]
        }
      }
    ]
  };
  
  pdfMake.createPdf(docDefinition).download('net-balance-simple.pdf');
};