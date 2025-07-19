// Client-side Tamil PDF generation using server-side Puppeteer
// Generate Tamil PDF report with proper Unicode support
export const generateTamilPDFReport = async (reportType, data, title, filename = null) => {
  try {
    // Send request to server for PDF generation using fetch directly
    const response = await fetch('/api/generate-tamil-pdf', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      credentials: 'include', // Include session cookies for authentication
      body: JSON.stringify({
        reportType,
        data,
        title
      })
    });

    // Handle the PDF response
    if (response.ok) {
      const blob = await response.blob();
      
      // Create download link
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename || `${reportType}-report.pdf`;
      document.body.appendChild(link);
      link.click();
      
      // Cleanup
      window.URL.revokeObjectURL(url);
      document.body.removeChild(link);
      
      return true;
    } else {
      const errorText = await response.text();
      let errorMessage = 'PDF generation failed';
      
      try {
        const errorData = JSON.parse(errorText);
        errorMessage = errorData.message || errorMessage;
      } catch (e) {
        errorMessage = errorText || errorMessage;
      }
      
      throw new Error(errorMessage);
    }
    
  } catch (error) {
    console.error('Tamil PDF generation failed:', error);
    throw error;
  }
};

// Generate Net Balance Report with Tamil Unicode
export const generateNetBalanceTamilPDF = async (filteredData, summary) => {
  const reportData = {
    customers: filteredData,
    summary: summary,
    totalCustomers: filteredData.length
  };
  
  return generateTamilPDFReport(
    'net-balance',
    reportData,
    'Net Balance Report',
    'net-balance-tamil-unicode.pdf'
  );
};

// Generate Customer Report with Tamil Unicode
export const generateCustomerTamilPDF = async (customers, title) => {
  const reportData = {
    customers: customers,
    totalCustomers: customers.length
  };
  
  return generateTamilPDFReport(
    'customer',
    reportData,
    title,
    'customer-report-tamil-unicode.pdf'
  );
};