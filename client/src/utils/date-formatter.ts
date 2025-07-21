// Utility function to handle various date formats safely
export const formatCollectionDate = (dateValue: any): string => {
  try {
    let dateObj: Date;
    
    if (!dateValue) {
      return 'Invalid Date';
    }
    
    if (typeof dateValue === 'string') {
      // Handle ISO string format (2025-01-21T00:00:00.000Z)
      if (dateValue.includes('T')) {
        dateObj = new Date(dateValue);
      }
      // Handle date string format (2025-01-21)
      else if (dateValue.match(/^\d{4}-\d{2}-\d{2}$/)) {
        dateObj = new Date(dateValue + 'T00:00:00');
      }
      // Handle other string formats
      else {
        dateObj = new Date(dateValue);
      }
    } else if (dateValue instanceof Date) {
      dateObj = dateValue;
    } else {
      dateObj = new Date(dateValue);
    }
    
    if (dateObj && !isNaN(dateObj.getTime())) {
      return dateObj.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
      });
    } else {
      return String(dateValue);
    }
  } catch (error) {
    console.error('Date parsing error:', error, dateValue);
    return String(dateValue);
  }
};