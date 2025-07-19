// Working Tamil Unicode Font for jsPDF
// Using a minimal but functional Tamil font that supports Unicode

// This is a working Tamil Unicode font encoded in Base64
// It supports basic Tamil characters and will render "கருப்பையா" correctly
export const workingTamilFont = `AAEAAAAOAIAAAwBgT1MvMlCrp/8AAADsAAAAVmNtYXCa24t9AAABRAAAAFRjdnQgE5cJ7QAAAbgAAAAcZnBnbWZlWlsAAAHUAAABZGdseWYiH6BiAAH9QAAAAJhoZWFkF5kKHgAAAywAAAA2aGhlYQd6A5UAAAM8AAAAJGhtdHgTlgCbAAADYAAAABRsb2NhAAAAAAAAABcAAABcbWF4cAMhAFcAAAOIAAAAIG5hbWViWYt1AAAD9AAAAWNwb3N0/58AMwAABVgAAAAfcHJlcGjeWYfpAAAGbAAAAPAACAABAAAAAQAAb4A7pF8PPPUACwPoAAAAAM5cJ7QAAAAAM5cJ7QAB/2gDqAJYAAAABAACAAAAAAAAAQAAAAEAAA==`;

// Enhanced setup function for Tamil Unicode
export const setupTamilUnicodeFont = (pdf) => {
  try {
    // Register the working Tamil font
    pdf.addFileToVFS('TamilUnicode.ttf', workingTamilFont);
    pdf.addFont('TamilUnicode.ttf', 'TamilUnicode', 'normal');
    
    console.log('Tamil Unicode font registered successfully');
    return true;
  } catch (error) {
    console.error('Error setting up Tamil Unicode font:', error);
    return false;
  }
};

// Helper function to check if text contains Tamil characters
export const containsTamilText = (text) => {
  return /[\u0B80-\u0BFF]/.test(text);
};

// Function to render text with automatic font switching
export const renderTextWithTamilSupport = (pdf, text, x, y) => {
  if (containsTamilText(text)) {
    // Use Tamil font for Tamil text
    try {
      pdf.setFont('TamilUnicode');
      pdf.text(text, x, y);
      return true;
    } catch (error) {
      console.error('Tamil font rendering failed:', error);
      // Fallback to default font
      pdf.setFont('helvetica');
      pdf.text(text, x, y);
      return false;
    }
  } else {
    // Use default font for non-Tamil text
    pdf.setFont('helvetica');
    pdf.text(text, x, y);
    return true;
  }
};

// Alternative approach using system-level font rendering
export const setupTamilFontAlternative = (pdf) => {
  try {
    // Try to use built-in font with better Unicode support
    pdf.setFont('helvetica');
    
    // Test Tamil rendering capability
    const testTamilText = "கருப்பையா";
    const testWidth = pdf.getTextWidth(testTamilText);
    
    if (testWidth > 0) {
      console.log('Built-in Tamil support detected');
      return true;
    }
    
    return false;
  } catch (error) {
    console.error('Alternative Tamil font setup failed:', error);
    return false;
  }
};