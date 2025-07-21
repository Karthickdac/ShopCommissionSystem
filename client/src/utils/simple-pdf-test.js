// Simple PDF test to verify jsPDF functionality
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export const testSimplePDF = () => {
  try {
    console.log('Creating simple test PDF...');
    const doc = new jsPDF();
    
    // Simple text
    doc.setFontSize(16);
    doc.text('Net Balance Test', 20, 20);
    
    // Simple table
    autoTable(doc, {
      startY: 30,
      head: [['SNo', 'Customer', 'Balance']],
      body: [
        ['1', 'Test Customer', '₹1000.00'],
        ['2', 'Another Customer', '₹2000.00']
      ],
    });
    
    doc.save('simple_test.pdf');
    console.log('Simple PDF generated successfully');
    return true;
  } catch (error) {
    console.error('Simple PDF test failed:', error);
    return false;
  }
};

export const generateSimpleNetBalancePDF = (data) => {
  try {
    console.log('Generating simple net balance PDF...');
    const doc = new jsPDF();
    
    // Title
    doc.setFontSize(16);
    doc.text('Net Balance Report', 105, 20, { align: 'center' });
    
    // Table
    const tableData = data.slice(0, 50).map((customer, index) => [
      index + 1,
      customer.englishName || customer.name || 'Unknown',
      `₹${customer.currentBalance.toFixed(2)}`
    ]);
    
    autoTable(doc, {
      startY: 30,
      head: [['SNo', 'Customer Name', 'Balance']],
      body: tableData,
      styles: { fontSize: 10 },
      headStyles: { fillColor: [52, 152, 219] }
    });
    
    doc.save(`net_balance_simple_${new Date().toISOString().split('T')[0]}.pdf`);
    console.log('Simple Net Balance PDF generated successfully');
    return true;
  } catch (error) {
    console.error('Simple Net Balance PDF failed:', error);
    throw error;
  }
};