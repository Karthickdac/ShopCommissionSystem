// Noto Sans Tamil font as base64 for pdfmake
import fs from 'fs';
import path from 'path';

// Function to load the base64 font data
export const getNotoTamilFont = () => {
  try {
    const fontPath = path.join(__dirname, 'noto-tamil-base64.txt');
    const base64Font = fs.readFileSync(fontPath, 'utf8');
    return `data:font/truetype;base64,${base64Font}`;
  } catch (error) {
    console.error('Error loading Tamil font:', error);
    return null;
  }
};

// Export the font configuration for pdfmake
export const tamilFontConfig = {
  tamil: {
    normal: 'NotoSansTamil-Regular.ttf',
    bold: 'NotoSansTamil-Regular.ttf',
    italics: 'NotoSansTamil-Regular.ttf',
    bolditalics: 'NotoSansTamil-Regular.ttf',
  }
};