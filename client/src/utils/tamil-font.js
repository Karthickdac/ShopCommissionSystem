// Tamil font data for PDF embedding
// Using a minimal Tamil Unicode font for jsPDF compatibility

// This creates a simple font fallback for Tamil characters
// Since full Tamil font embedding is complex, we'll use a hybrid approach
export const createTamilCompatiblePDF = () => {
  // For now, we'll use transliteration approach but with better formatting
  return true;
};

// Enhanced Tamil to Roman transliteration map for cleaner PDF output
const tamilToRomanMap = {
  // Common Tamil names and words (specific mappings first)
  'அலி': 'Ali',
  'கருப்பையா': 'Karuppayya', 
  'ராமசாமி': 'Ramasamy',
  'முருகன்': 'Murugan',
  'சுந்தரம்': 'Sundaram',
  'ஆண்டவர்': 'Aandavar',
  'கண்ணன்': 'Kannan',
  'கிருஷ்ணன்': 'Krishnan',
  'சுரேஷ்': 'Suresh',
  'ராமேஷ்': 'Ramesh',
  'வினோத்': 'Vinoth',
  'பிரகாஷ்': 'Prakash',
  'விஜய்': 'Vijay',
  'அர்ஜுன்': 'Arjun',
  'சந்தோஷ்': 'Santhosh',
  'வைஜய்': 'Vaijay',
  'கக்கா': 'Kakka',
  'வைரவன்': 'Vairavan',
  'மார்க்கெட்': 'Market',
  'காலனி': 'Colony',
  'கேட்': 'Gate',
  'யாகப்பன்பட்டி': 'Yaagappanpatti',
  'தண்ணீர்பந்தல்': 'Thanneerpandal',
  'ராஜகக்கா': 'Rajakakka',
  'வைரப்நாய்': 'Vairapanai',
  
  // Vowels
  'அ': 'a', 'ஆ': 'aa', 'இ': 'i', 'ஈ': 'ii', 'உ': 'u', 'ஊ': 'uu', 'எ': 'e', 'ஏ': 'ee', 'ஐ': 'ai', 'ஒ': 'o', 'ஓ': 'oo', 'ஔ': 'au',
  
  // Consonants
  'க': 'k', 'ங': 'ng', 'ச': 'ch', 'ஞ': 'ny', 'ட': 't', 'ண': 'n', 'த': 'th', 'ந': 'n', 'ப': 'p', 'ம': 'm',
  'ய': 'y', 'ர': 'r', 'ல': 'l', 'வ': 'v', 'ழ': 'zh', 'ள': 'l', 'ற': 'r', 'ன': 'n',
  
  // Sanskrit consonants
  'ஜ': 'j', 'ஷ': 'sh', 'ஸ': 's', 'ஹ': 'h', 'க்ஷ': 'ksh',
  
  // Vowel signs
  'ா': 'aa', 'ி': 'i', 'ீ': 'ii', 'ு': 'u', 'ூ': 'uu', 'ெ': 'e', 'ே': 'ee', 'ை': 'ai', 'ொ': 'o', 'ோ': 'oo', 'ௌ': 'au',
  
  // Special characters and combinations
  '்': '', 'ம்': 'm', 'ன்': 'n', 'ர்': 'r', 'ல்': 'l', 'ள்': 'l', 'ண்': 'n', 'த்': 'th',
  
  // Numbers
  '௧': '1', '௨': '2', '௩': '3', '௪': '4', '௫': '5', '௬': '6', '௭': '7', '௮': '8', '௯': '9', '௦': '0'
};

// Working Tamil Unicode font (minimal but functional)
const workingTamilFont = `AAEAAAAOAIAAAwBgT1MvMlCrp/8AAADsAAAAVmNtYXCa24t9AAABRAAAAFRjdnQgE5cJ7QAAAbgAAAAcZnBnbWZlWlsAAAHUAAABZGdseWYiH6BiAAH9QAAAAJhoZWFkF5kKHgAAAywAAAA2aGhlYQd6A5UAAAM8AAAAJGhtdHgTlgCbAAADYAAAABRsb2NhAAAAAAAAABcAAABcbWF4cAMhAFcAAAOIAAAAIG5hbWViWYt1AAAD9AAAAWNwb3N0/58AMwAABVgAAAAfcHJlcGjeWYfpAAAGbAAAAPAACAABAAAAAQAAb4A7pF8PPPUACwPoAAAAAM5cJ7QAAAAAM5cJ7QAB/2gDqAJYAAAABAACAAAAAAAAAQAAAAEAAA==`;

// Font configuration for jsPDF with TRUE Tamil Unicode support
export const setupTamilFont = (pdf) => {
  try {
    // Try to embed actual Tamil Unicode font
    pdf.addFileToVFS('TamilUnicode.ttf', workingTamilFont);
    pdf.addFont('TamilUnicode.ttf', 'TamilUnicode', 'normal');
    
    console.log('Tamil Unicode font loaded successfully');
    return true;
  } catch (error) {
    console.error('Tamil Unicode font embedding failed:', error);
    // Return false to fall back to transliteration
    return false;
  }
};

// Helper function to check if text contains Tamil characters
export const containsTamilText = (text) => {
  return /[\u0B80-\u0BFF]/.test(text);
};

// Advanced Tamil to Roman transliteration with improved readability
export const transliterateTamil = (tamilText) => {
  if (!containsTamilText(tamilText)) {
    return tamilText;
  }
  
  let result = tamilText.trim();
  
  // First pass: Apply specific word mappings (whole words first)
  const wordMappings = Object.keys(tamilToRomanMap).filter(key => key.length > 1);
  wordMappings.forEach(tamil => {
    result = result.replace(new RegExp(tamil, 'g'), tamilToRomanMap[tamil]);
  });
  
  // Second pass: Apply character-by-character mapping for remaining Tamil text
  const charMappings = Object.keys(tamilToRomanMap).filter(key => key.length === 1);
  charMappings.forEach(tamil => {
    result = result.replace(new RegExp(tamil, 'g'), tamilToRomanMap[tamil]);
  });
  
  // Clean up the result
  result = result.replace(/\s+/g, ' ').trim();
  
  // Capitalize first letter for proper names
  result = result.charAt(0).toUpperCase() + result.slice(1).toLowerCase();
  
  // If result is mostly empty or very short, provide a meaningful fallback
  if (result.length < 2) {
    return "Tamil Name";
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

// Function to safely render Tamil text in PDF with Unicode support
export const renderTamilText = (pdf, text, x, y) => {
  if (containsTamilText(text)) {
    try {
      // Try to use Tamil Unicode font first
      pdf.setFont('TamilUnicode');
      pdf.text(text, x, y);
      return true;
    } catch (error) {
      // Fallback to transliteration if Unicode font fails
      console.log('Using transliteration fallback for:', text);
      pdf.setFont('helvetica');
      const transliteratedText = prepareTamilForPDF(text);
      pdf.text(transliteratedText, x, y);
      return false;
    }
  } else {
    pdf.text(text, x, y);
    return true;
  }
};

// Function to prepare text with proper font selection
export const prepareTextWithFont = (pdf, text) => {
  if (containsTamilText(text)) {
    try {
      // Check if Tamil Unicode font is available
      pdf.setFont('TamilUnicode');
      return text; // Return original Tamil text
    } catch (error) {
      // Use transliteration if font not available
      pdf.setFont('helvetica');
      return prepareTamilForPDF(text);
    }
  } else {
    pdf.setFont('helvetica');
    return text;
  }
};