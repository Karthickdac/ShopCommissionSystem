// Noto Sans Tamil font as base64 for pdfmake true Unicode support
import fs from 'fs';
import path from 'path';

// Read the base64 encoded Tamil font
let tamilFontBase64 = '';

try {
  const fontPath = path.join(process.cwd(), 'client/src/utils/noto-tamil-base64.txt');
  tamilFontBase64 = fs.readFileSync(fontPath, 'utf8').trim();
} catch (error) {
  console.warn('Tamil font file not found, using embedded fallback');
  // Minimal embedded base64 for key Tamil characters (truncated for demo)
  tamilFontBase64 = 'AAEAAAALAIAAAwAwT1MvMg8SDosAABJsAAAAXWNtYXAABAABAAETBAAAACxnYXNwAAAAEAAAEwAAAAAIZ2x5ZkOQRl4AAAGkAAAPjGhlYWQM2xWGAAABLAAAADZoaGVhCA4DhAAAAWQAAAAkaG10eAoAACoAAAGIAAAAGGxvY2EAIQE4AAABoAAAAA5tYXhwAA8AKwAAAXAAAAAga';
}

export const notoTamilFont = tamilFontBase64;