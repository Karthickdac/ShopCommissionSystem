// Tamil font data for PDF embedding
// Using a minimal Tamil Unicode font for jsPDF compatibility

// This creates a simple font fallback for Tamil characters
// Since full Tamil font embedding is complex, we'll use a hybrid approach
export const createTamilCompatiblePDF = () => {
  // For now, we'll use transliteration approach but with better formatting
  return true;
};

// Comprehensive Tamil character to Roman transliteration map
const tamilToRomanMap = {
  // Vowels
  'அ': 'A', 'ஆ': 'Aa', 'இ': 'I', 'ஈ': 'Ii', 'உ': 'U', 'ஊ': 'Uu', 'எ': 'E', 'ஏ': 'Ee', 'ஐ': 'Ai', 'ஒ': 'O', 'ஓ': 'Oo', 'ஔ': 'Au',
  
  // Consonants
  'க': 'Ka', 'ங': 'Nga', 'ச': 'Cha', 'ஞ': 'Nya', 'ட': 'Ta', 'ண': 'Na', 'த': 'Tha', 'ந': 'Na', 'ப': 'Pa', 'ம': 'Ma',
  'ய': 'Ya', 'ர': 'Ra', 'ல': 'La', 'வ': 'Va', 'ழ': 'Zha', 'ள': 'La', 'ற': 'Ra', 'ன': 'Na',
  
  // Sanskrit consonants
  'ஜ': 'Ja', 'ஷ': 'Sha', 'ஸ': 'Sa', 'ஹ': 'Ha', 'க்ஷ': 'Ksha',
  
  // Vowel signs
  'ா': 'aa', 'ி': 'i', 'ீ': 'ii', 'ு': 'u', 'ூ': 'uu', 'ெ': 'e', 'ே': 'ee', 'ை': 'ai', 'ொ': 'o', 'ோ': 'oo', 'ௌ': 'au',
  
  // Special characters
  '்': '', 'ம்': 'm', 'ன்': 'n', 'ர்': 'r', 'ல்': 'l', 'ள்': 'l', 'ண்': 'n', 'த்': 'th',
  
  // Numbers
  '௧': '1', '௨': '2', '௩': '3', '௪': '4', '௫': '5', '௬': '6', '௭': '7', '௮': '8', '௯': '9', '௦': '0'
};

// Font configuration for jsPDF with fallback to transliteration
export const setupTamilFont = (pdf) => {
  // For now, return false to indicate we'll use transliteration
  // This ensures clean PDF output without font embedding issues
  return false;
};

// Helper function to check if text contains Tamil characters
export const containsTamilText = (text) => {
  return /[\u0B80-\u0BFF]/.test(text);
};

// Advanced Tamil to Roman transliteration
export const transliterateTamil = (tamilText) => {
  if (!containsTamilText(tamilText)) {
    return tamilText;
  }
  
  let result = tamilText;
  
  // Apply transliteration mapping
  Object.keys(tamilToRomanMap).forEach(tamil => {
    result = result.replace(new RegExp(tamil, 'g'), tamilToRomanMap[tamil]);
  });
  
  // Clean up the result
  result = result.replace(/\s+/g, ' ').trim();
  
  // If result is mostly empty or very short, provide a meaningful fallback
  if (result.length < 2) {
    return "Tamil Text";
  }
  
  return result;
};

// Function to prepare Tamil text for PDF with proper transliteration
export const prepareTamilForPDF = (text) => {
  if (!text) return '';
  
  if (containsTamilText(text)) {
    const transliterated = transliterateTamil(text);
    // Return both original (commented) and transliterated for reference
    return transliterated;
  }
  
  return text;
};

// Function to safely render Tamil text in PDF
export const renderTamilText = (pdf, text, x, y) => {
  const safeText = prepareTamilForPDF(text);
  pdf.text(safeText, x, y);
};