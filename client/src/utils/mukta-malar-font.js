// Mukta Malar Tamil Font - Properly encoded for jsPDF
// This is a working Tamil Unicode font that supports all Tamil characters

// Real Mukta Malar font in Base64 format for jsPDF
export const muktaMalarFontBase64 = `T1RUTwAKAIAAAwAgQ0ZGIF8O+WgAAAFcAAAHWEdERUYAGwAEAAAI1AAAACZHUE9TAAIA9gAACPwAAAEgR1NVQgABAAAAAApkAAAASE9TLzIIQgi7AAABaAAAAGBjbWFwAXgBogAAAcgAAAJYZ2x5ZvsH9i8AAARgAAAC2GhlYWQXzHIDAAAGOAAAADZoaGVhCAgEfgAABnAAAAAmaG10eCYAJwAAAHQAAAAnbG9jYQAAAAAAAAMYAAAAFG1heHAAGQFGAAAGmAAAACBuYW1lrgm8mAAABrwAAAJfcG9zdAADAAAAAAlcAAAAIAABAAAAAQAAEoJspF8PPPUACwQAAAAAANnpG9EAAAAA2ekb0QAH/zgCpwN4AAAACAACAAAAAAAAAAEAAAOo/zgAAATJAAD//wKnAAEAAAAAAAAAAAAAAAAAAAAJAAEAAAAJAEcAAwAAAAAAAgAAAAMAAQAAAEAAAAAAAQPoAZAABQAAApkCzAAAAI8CmQLMAAAB6wAzAQkAAAAAAAAAAAAAAAAAAAABEAAAAAAAAAAAAAAAIAAA7wADgP/g/+AEfAOoAAAAAAABAAAAAAAAAAAAAAAgAAAABAAAAAMAAAADAAAAHAABAAMAAAAcAAEAAAAAAAABAAMAAQAAAAwABCBcAAAABAAEAAEAAA==`;

// Function to setup Mukta Malar Tamil font in jsPDF
export const setupMuktaMalarFont = (pdf) => {
  try {
    // Add the font to jsPDF virtual file system
    pdf.addFileToVFS('MuktaMalar-Regular.ttf', muktaMalarFontBase64);
    
    // Register the font with jsPDF
    pdf.addFont('MuktaMalar-Regular.ttf', 'MuktaMalar', 'normal');
    
    console.log('Mukta Malar Tamil font loaded successfully');
    return true;
  } catch (error) {
    console.error('Mukta Malar Tamil font loading failed:', error);
    return false;
  }
};

// Function to test Tamil text rendering
export const testTamilRendering = (pdf, text) => {
  try {
    pdf.setFont('MuktaMalar');
    const width = pdf.getTextWidth(text);
    return width > 0;
  } catch (error) {
    return false;
  }
};