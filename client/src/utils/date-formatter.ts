// Utility function to handle various date formats safely
export const formatCollectionDate = (dateValue: any): string => {
  console.log('Formatting date:', dateValue, typeof dateValue);
  
  if (!dateValue) {
    console.log('No date value provided');
    return '—';
  }
  
  try {
    // Convert to Date object
    const dateObj = new Date(dateValue);
    console.log('Date object created:', dateObj);
    
    // Check if date is valid
    if (isNaN(dateObj.getTime())) {
      console.error('Invalid date created from:', dateValue);
      return '—';
    }
    
    // Return formatted date
    const formatted = dateObj.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
    console.log('Formatted date:', formatted);
    return formatted;
  } catch (error) {
    console.error('Date formatting error:', error, dateValue);
    return '—';
  }
};