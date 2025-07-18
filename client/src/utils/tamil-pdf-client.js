// Client-side Tamil PDF generation using server-side Puppeteer
import { apiRequest } from "@/lib/queryClient";

// Generate Tamil PDF report with proper Unicode support
export const generateTamilPDFReport = async (reportType, data, title, filename = null) => {
  try {
    // Send request to server for PDF generation
    const response = await apiRequest('/api/generate-tamil-pdf', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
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
      const errorData = await response.json();
      throw new Error(errorData.message || 'PDF generation failed');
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