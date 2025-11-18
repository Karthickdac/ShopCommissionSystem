// Utility function to safely parse any date value into a Date object
export const parseDate = (dateValue: any): Date | null => {
  if (!dateValue) {
    return null;
  }
  
  try {
    // Handle PostgreSQL timestamp format (YYYY-MM-DD HH:mm:ss)
    let dateString = dateValue;
    if (typeof dateValue === 'string' && dateValue.includes(' ')) {
      // Convert PostgreSQL format to ISO format by replacing space with 'T'
      dateString = dateValue.replace(' ', 'T');
    }
    
    const dateObj = new Date(dateString);
    
    // Check if date is valid
    if (isNaN(dateObj.getTime())) {
      return null;
    }
    
    return dateObj;
  } catch (error) {
    console.error('Date parsing error:', error, dateValue);
    return null;
  }
};

// Format date in DD/MM/YYYY format (British format)
export const formatDate = (dateValue: any): string => {
  const dateObj = parseDate(dateValue);
  
  if (!dateObj) {
    return '—';
  }
  
  try {
    return dateObj.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
  } catch (error) {
    console.error('Date formatting error:', error, dateValue);
    return '—';
  }
};

// Format date in short format (DD-MMM-YY)
export const formatDateShort = (dateValue: any): string => {
  const dateObj = parseDate(dateValue);
  
  if (!dateObj) {
    return '—';
  }
  
  try {
    return dateObj.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: '2-digit'
    });
  } catch (error) {
    console.error('Date formatting error:', error, dateValue);
    return '—';
  }
};

// Legacy name for backward compatibility
export const formatCollectionDate = formatDate;