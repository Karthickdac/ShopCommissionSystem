// Simple Net Balance Report PDF matching the exact format shown in the image
import pdfMake from 'pdfmake/build/pdfmake';
import pdfFonts from 'pdfmake/build/vfs_fonts';

// Set up fonts
pdfMake.vfs = pdfFonts;

export const generateSimpleNetBalancePDF = (filteredData, summary) => {
  // Get today's date in the format shown
  const today = new Date();
  const formattedDate = `${today.getDate()}/${today.toLocaleString('default', { month: 'short' })}/${today.getFullYear()}`;
  
  // Prepare table data - only customers with non-zero balances
  const nonZeroCustomers = filteredData.filter(customer => customer.currentBalance !== 0);
  
  const tableData = nonZeroCustomers.map((customer, index) => {
    const balance = customer.currentBalance;
    const customerName = customer.englishName || customer.name || '';
    const customerPlace = customer.place || '';
    
    // Format: Place - Name (if place exists)
    const displayName = customerPlace ? `${customerPlace} - ${customerName}` : customerName;
    
    return [
      { text: (index + 1).toString(), fontSize: 10, alignment: 'center' }, // SNo
      { text: displayName, fontSize: 10 }, // விபரம் (Place - Customer Name)
      { text: balance > 0 ? balance.toFixed(2) : '', fontSize: 10, alignment: 'right' }, // பற்று (Debit)
      { text: balance < 0 ? Math.abs(balance).toFixed(2) : '', fontSize: 10, alignment: 'right' } // வரவு (Credit)
    ];
  });

  // Calculate totals
  const totalDebit = nonZeroCustomers.reduce((sum, customer) => {
    return sum + (customer.currentBalance > 0 ? customer.currentBalance : 0);
  }, 0);
  
  const totalCredit = nonZeroCustomers.reduce((sum, customer) => {
    return sum + (customer.currentBalance < 0 ? Math.abs(customer.currentBalance) : 0);
  }, 0);

  // Add total row
  tableData.push([
    { text: '', fontSize: 10 }, // Empty SNo
    { text: '', fontSize: 10 }, // Empty விபரம்
    { text: totalDebit.toFixed(2), fontSize: 10, alignment: 'right', bold: true }, // Total Debit
    { text: totalCredit.toFixed(2), fontSize: 10, alignment: 'right', bold: true } // Total Credit
  ]);

  const docDefinition = {
    pageSize: 'A4',
    pageMargins: [40, 60, 40, 40],
    content: [
      // Header
      {
        text: `Net Balance as on - ${formattedDate}`,
        fontSize: 16,
        bold: true,
        alignment: 'center',
        margin: [0, 0, 0, 20]
      },
      
      // Page number (top right)
      {
        text: '1',
        fontSize: 10,
        alignment: 'right',
        margin: [0, -30, 0, 10]
      },
      
      // Table
      {
        table: {
          headerRows: 1,
          widths: ['8%', '67%', '12.5%', '12.5%'],
          body: [
            // Header row
            [
              { text: 'SNo', fontSize: 11, bold: true, alignment: 'center' },
              { text: 'விபரம்', fontSize: 11, bold: true, alignment: 'center' },
              { text: 'பற்று', fontSize: 11, bold: true, alignment: 'center' },
              { text: 'வரவு', fontSize: 11, bold: true, alignment: 'center' }
            ],
            ...tableData
          ]
        },
        layout: {
          hLineWidth: function (i, node) {
            return (i === 0 || i === 1 || i === node.table.body.length) ? 1 : 0.5;
          },
          vLineWidth: function (i, node) {
            return 1;
          },
          hLineColor: function (i, node) {
            return 'black';
          },
          vLineColor: function (i, node) {
            return 'black';
          },
          paddingLeft: function(i, node) { return 8; },
          paddingRight: function(i, node) { return 8; },
          paddingTop: function(i, node) { return 6; },
          paddingBottom: function(i, node) { return 6; }
        }
      }
    ]
  };

  pdfMake.createPdf(docDefinition).download(`Net-Balance-${formattedDate.replace(/\//g, '-')}.pdf`);
};

export const testSimpleNetBalancePDF = () => {
  // Test data matching the format
  const testData = [
    { name: 'அன்வர் மாமா', englishName: 'ANVAR MAMA', place: 'யாகப்பன்பட்டி', currentBalance: 1750.00 },
    { name: 'அஜீ', englishName: 'AJ', place: 'மதுரை', currentBalance: 4150.00 },
    { name: 'அலிஸ்', englishName: 'ALICE', place: 'வக்கம்பட்டி', currentBalance: -0.50 },
    { name: 'அம்சா', englishName: 'AMSA', place: 'வக்கம்பட்டி', currentBalance: 2.50 },
    { name: 'ஆண்டவர்', englishName: 'AANDAVAR', place: 'வக்கம்பட்டி', currentBalance: 8.00 }
  ];
  
  const testSummary = {
    totalCustomers: testData.length,
    totalBalance: testData.reduce((sum, c) => sum + c.currentBalance, 0)
  };
  
  generateSimpleNetBalancePDF(testData, testSummary);
};