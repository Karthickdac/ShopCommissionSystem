// Utility function to handle various date formats safely
export const formatCollectionDate = (dateValue: any): string => {
  if (!dateValue) {
    return '—';
  }
  
  try {
    // Convert to Date object
    const dateObj = new Date(dateValue);
    
    // Check if date is valid
    if (isNaN(dateObj.getTime())) {
      return '—';
    }
    
    // Return formatted date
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