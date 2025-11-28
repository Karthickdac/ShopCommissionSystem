import { objectStorageService } from './objectStorage';
import sharp from 'sharp';

export interface BillImageData {
  customer: any;
  billItems: any[];
  total: number;
  billNo: string;
  date: string;
  previousBalance?: number;
  currentBalance?: number;
  todayCollections?: number;
  shop?: {
    name?: string;
    tamilName?: string;
    phone?: string;
    address?: string;
    email?: string;
    proprietorName?: string;
    gstNumber?: string;
  };
}

export class BillImageService {
  
  // Generate bill HTML for image capture
  private generateBillHTML(data: BillImageData): string {
    const { customer, billItems, total, billNo, date, previousBalance = 0, currentBalance = 0 } = data;
    const shopName = data.shop?.name || 'Fish Trading';
    const shopAddress = data.shop?.address || '';
    const shopPhone = data.shop?.phone ? data.shop.phone.split(',')[0].trim() : 'Contact';
    const shopEmail = data.shop?.email || '';
    const proprietor = data.shop?.proprietorName || '';
    const gstNumber = data.shop?.gstNumber || '';
    
    const itemsHTML = billItems.map(item => `
      <tr>
        <td class="item-name">${item.product?.tamilName || item.product?.englishName || 'Unknown'}</td>
        <td class="quantity">${item.quantity}kg</td>
        <td class="price">₹${item.price.toFixed(2)}</td>
        <td class="total">₹${item.total.toFixed(2)}</td>
      </tr>
    `).join('');

    return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <style>
        @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Tamil:wght@400;700&display=swap');
        
        * {
          margin: 0;
          padding: 0;
          box-sizing: border-box;
        }
        
        body {
          font-family: 'Noto Sans Tamil', Arial, sans-serif;
          background: white;
          color: #000;
          width: 400px;
          margin: 0 auto;
          padding: 20px;
        }
        
        .bill-container {
          border: 2px solid #2563eb;
          border-radius: 8px;
          padding: 20px;
          background: white;
        }
        
        .header {
          text-align: center;
          border-bottom: 2px solid #2563eb;
          padding-bottom: 15px;
          margin-bottom: 20px;
        }
        
        .company-name {
          font-size: 24px;
          font-weight: bold;
          color: #2563eb;
          margin-bottom: 5px;
        }
        
        .bill-title {
          font-size: 18px;
          font-weight: bold;
          color: #16a34a;
          margin-bottom: 10px;
        }
        
        .bill-info {
          display: flex;
          justify-content: space-between;
          margin-bottom: 20px;
          font-size: 14px;
        }
        
        .customer-info {
          margin-bottom: 20px;
        }
        
        .customer-name {
          font-size: 18px;
          font-weight: bold;
          color: #1f2937;
          margin-bottom: 5px;
        }
        
        .items-table {
          width: 100%;
          border-collapse: collapse;
          margin-bottom: 20px;
        }
        
        .items-table th,
        .items-table td {
          border: 1px solid #d1d5db;
          padding: 8px;
          text-align: left;
          font-size: 12px;
        }
        
        .items-table th {
          background-color: #f3f4f6;
          font-weight: bold;
        }
        
        .item-name {
          max-width: 120px;
          word-wrap: break-word;
        }
        
        .quantity, .price, .total {
          text-align: right;
          width: 60px;
        }
        
        .totals-section {
          border-top: 2px solid #2563eb;
          padding-top: 15px;
        }
        
        .total-row {
          display: flex;
          justify-content: space-between;
          margin-bottom: 8px;
          font-size: 14px;
        }
        
        .total-row.final {
          font-size: 18px;
          font-weight: bold;
          color: #dc2626;
          border-top: 1px solid #d1d5db;
          padding-top: 8px;
        }
        
        .footer {
          text-align: center;
          margin-top: 20px;
          padding-top: 15px;
          border-top: 1px solid #d1d5db;
          font-size: 12px;
          color: #6b7280;
        }
        
        .thank-you {
          font-size: 16px;
          font-weight: bold;
          color: #16a34a;
          margin-bottom: 5px;
        }
      </style>
    </head>
    <body>
      <div class="bill-container">
        <div class="header">
          <div class="company-name">🐟 ${shopName} 🐟</div>
          <div class="bill-title">Sales Bill / விற்பனை பில்</div>
          ${proprietor ? `<div style="font-size: 12px; margin-top: 5px;">Proprietor: ${proprietor}</div>` : ''}
          ${shopAddress ? `<div style="font-size: 11px; color: #666;">${shopAddress}</div>` : ''}
          ${gstNumber ? `<div style="font-size: 11px;">GST: ${gstNumber}</div>` : ''}
        </div>
        
        <div class="bill-info">
          <div><strong>Bill No:</strong> ${billNo}</div>
          <div><strong>Date:</strong> ${date}</div>
        </div>
        ${shopEmail || shopPhone ? `<div class="bill-info"><div>${shopPhone}</div><div>${shopEmail}</div></div>` : ''}
        
        <div class="customer-info">
          <div class="customer-name">👤 ${customer.name}</div>
          <div style="font-size: 12px; color: #6b7280;">Customer / வாடிக்கையாளர்</div>
        </div>
        
        <table class="items-table">
          <thead>
            <tr>
              <th>Item / பொருள்</th>
              <th>Qty / அளவு</th>
              <th>Price / விலை</th>
              <th>Total / மொத்தம்</th>
            </tr>
          </thead>
          <tbody>
            ${itemsHTML}
          </tbody>
        </table>
        
        <div class="totals-section">
          ${previousBalance > 0 ? `
          <div class="total-row">
            <span>Previous Balance / முந்தைய மொத்தம்:</span>
            <span>₹${previousBalance.toFixed(2)}</span>
          </div>` : ''}
          <div class="total-row">
            <span>Bill Amount / பில் தொகை:</span>
            <span>₹${total.toFixed(2)}</span>
          </div>
          <div class="total-row final">
            <span>Current Balance / தற்போதைய மொத்தம்:</span>
            <span>₹${currentBalance.toFixed(2)}</span>
          </div>
        </div>
        
        <div class="footer">
          <div class="thank-you">Thank You! / நன்றி!</div>
          <div>📞 Contact: 7010923391</div>
          <div>🏪 KMM FISH TRADERS</div>
        </div>
      </div>
    </body>
    </html>
    `;
  }

  // Generate a readable bill image with actual text content using canvas-like approach
  async generateBillImage(data: BillImageData): Promise<string> {
    console.log(`=== Starting text-based bill image generation for ${data.billNo} ===`);
    
    try {
      // Generate a text-rendered bill image using Sharp with SVG text overlay
      const billImageBuffer = await this.generateTextBillImage(data);
      
      console.log(`✓ Text-based bill image generated: ${billImageBuffer.length} bytes`);
      
      // Upload to object storage
      const imageUrl = await objectStorageService.uploadBillImage(billImageBuffer, data.billNo);
      
      console.log(`✓ Bill image uploaded successfully: ${imageUrl}`);
      console.log(`=== Bill image generation complete for ${data.billNo} ===`);
      
      return imageUrl;

    } catch (error) {
      console.error(`❌ Error generating text bill image for ${data.billNo}:`, error);
      
      // Fallback to simple visual if text generation fails
      console.log(`Falling back to simple visual for ${data.billNo}`);
      return this.generateSimpleBillVisual(data);
    }
  }

  // Generate simple readable bill visual with text overlay 
  private async generateSimpleBillVisual(data: BillImageData): Promise<string> {
    const { customer, billItems, total, billNo, date, previousBalance = 0, currentBalance = 0, todayCollections = 0 } = data;
    const width = 400;
    const height = 520;
    
    // Create simple SVG with text that Sharp can handle
    const simpleSvg = `
      <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
        <!-- Background -->
        <rect width="${width}" height="${height}" fill="white"/>
        
        <!-- Header -->
        <rect x="10" y="10" width="${width-20}" height="60" fill="#2563eb" rx="8"/>
        <text x="${width/2}" y="35" text-anchor="middle" fill="white" font-family="Arial, sans-serif" font-size="18" font-weight="bold">KMM FISH TRADERS</text>
        <text x="${width/2}" y="55" text-anchor="middle" fill="white" font-family="Arial, sans-serif" font-size="11">Sales Bill</text>
        
        <!-- Bill Info -->
        <rect x="10" y="80" width="${width-20}" height="50" fill="#f8fafc" rx="4"/>
        <text x="20" y="100" fill="#1f2937" font-family="Arial, sans-serif" font-size="12" font-weight="bold">Bill: ${billNo}</text>
        <text x="20" y="118" fill="#1f2937" font-family="Arial, sans-serif" font-size="12">Date: ${new Date(date).toLocaleDateString('en-GB').replace(/\//g, '/')}</text>
        
        <!-- Customer -->
        <rect x="10" y="140" width="${width-20}" height="30" fill="#fef3c7" rx="4"/>
        <text x="20" y="158" fill="#92400e" font-family="Arial, sans-serif" font-size="12" font-weight="bold">Customer: ${customer.englishName || customer.name}</text>
        
        <!-- Items Header -->
        <text x="20" y="190" fill="#1f2937" font-family="Arial, sans-serif" font-size="12" font-weight="bold">Items:</text>
        
        ${billItems.slice(0, 6).map((item, index) => {
          const y = 210 + (index * 20);
          // Use English name for display as Tamil fonts may not render properly in SVG
          const itemName = (item.product?.englishName || item.product?.tamilName || 'Item').substring(0, 15);
          return `
            <text x="20" y="${y}" fill="#374151" font-family="Arial, sans-serif" font-size="10">${itemName}</text>
            <text x="180" y="${y}" fill="#374151" font-family="Arial, sans-serif" font-size="10">${item.quantity}kg</text>
            <text x="240" y="${y}" fill="#374151" font-family="Arial, sans-serif" font-size="10">₹${item.price.toFixed(0)}</text>
            <text x="300" y="${y}" fill="#059669" font-family="Arial, sans-serif" font-size="10" font-weight="bold">₹${item.total.toFixed(0)}</text>
          `;
        }).join('')}
        
        <!-- Total Section -->
        <rect x="10" y="${320 + Math.min(billItems.length, 6) * 20}" width="${width-20}" height="120" fill="#f0fdf4" rx="4"/>
        ${previousBalance > 0 ? `
        <text x="20" y="${340 + Math.min(billItems.length, 6) * 20}" fill="#dc2626" font-family="Arial, sans-serif" font-size="12">Previous Balance: ₹${previousBalance.toFixed(2)}</text>
        ` : ''}
        <text x="20" y="${360 + Math.min(billItems.length, 6) * 20}" fill="#059669" font-family="Arial, sans-serif" font-size="14" font-weight="bold">Bill Amount: ₹${total.toFixed(2)}</text>
        <text x="20" y="${380 + Math.min(billItems.length, 6) * 20}" fill="#1d4ed8" font-family="Arial, sans-serif" font-size="12" font-weight="bold">Today Collected: ₹${todayCollections.toFixed(2)}</text>
        <text x="20" y="${400 + Math.min(billItems.length, 6) * 20}" fill="#059669" font-family="Arial, sans-serif" font-size="16" font-weight="bold">Current Balance: ₹${currentBalance.toFixed(2)}</text>
        
        <!-- Footer -->
        <rect x="10" y="${height-50}" width="${width-20}" height="40" fill="#1f2937" rx="4"/>
        <text x="${width/2}" y="${height-25}" text-anchor="middle" fill="white" font-family="Arial, sans-serif" font-size="10">Thank You! Contact: 7010923391</text>
      </svg>
    `;
    
    try {
      const svgBuffer = Buffer.from(simpleSvg, 'utf-8');
      
      const billImage = await sharp(svgBuffer)
        .resize(width, height)
        .jpeg({
          quality: 95,
          progressive: false,
          mozjpeg: true
        })
        .toBuffer();

      return await objectStorageService.uploadBillImage(billImage, data.billNo);
      
    } catch (error) {
      console.error('SVG generation failed, using basic colored blocks:', error);
      
      // Ultimate fallback - colored blocks only
      const basicImage = await sharp({
        create: {
          width,
          height: 400,
          channels: 3,
          background: { r: 255, g: 255, b: 255 }
        }
      })
      .composite([
        {
          input: await sharp({
            create: {
              width: width - 20,
              height: 60,
              channels: 3,
              background: { r: 37, g: 99, b: 235 }
            }
          }).png().toBuffer(),
          top: 10,
          left: 10
        },
        {
          input: await sharp({
            create: {
              width: width - 20,
              height: 40,
              channels: 3,
              background: { r: 243, g: 244, b: 246 }
            }
          }).png().toBuffer(),
          top: 80,
          left: 10
        },
        {
          input: await sharp({
            create: {
              width: width - 20,
              height: 180,
              channels: 3,
              background: { r: 249, g: 250, b: 251 }
            }
          }).png().toBuffer(),
          top: 130,
          left: 10
        },
        {
          input: await sharp({
            create: {
              width: width - 20,
              height: 50,
              channels: 3,
              background: { r: 34, g: 197, b: 94 }
            }
          }).png().toBuffer(),
          top: 320,
          left: 10
        }
      ])
      .jpeg({
        quality: 95,
        progressive: false,
        mozjpeg: true
      })
      .toBuffer();

      return await objectStorageService.uploadBillImage(basicImage, data.billNo);
    }
  }

  // Generate bill image with actual readable text using SVG text rendering
  private async generateTextBillImage(data: BillImageData): Promise<Buffer> {
    const { customer, billItems, total, billNo, date, previousBalance = 0, currentBalance = 0 } = data;
    
    const width = 400;
    const height = 600;
    
    // Create SVG with readable text content
    const svgText = `
      <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <style>
            .header-bg { fill: #2563eb; }
            .header-text { fill: white; font-family: Arial, sans-serif; font-weight: bold; }
            .company-name { font-size: 20px; }
            .subtitle { font-size: 12px; }
            .section-bg { fill: #f8fafc; }
            .bill-text { fill: #1f2937; font-family: Arial, sans-serif; font-size: 12px; }
            .item-text { fill: #374151; font-family: Arial, sans-serif; font-size: 10px; }
            .total-text { fill: #059669; font-family: Arial, sans-serif; font-size: 14px; font-weight: bold; }
            .border { fill: none; stroke: #e5e7eb; stroke-width: 1; }
          </style>
        </defs>
        
        <!-- Background -->
        <rect width="${width}" height="${height}" fill="white"/>
        
        <!-- Header Section -->
        <rect x="10" y="10" width="${width-20}" height="70" class="header-bg" rx="8"/>
        <text x="${width/2}" y="35" text-anchor="middle" class="header-text company-name">🐟 KMM FISH TRADERS</text>
        <text x="${width/2}" y="55" text-anchor="middle" class="header-text subtitle">Quality Fish Trading</text>
        
        <!-- Bill Info Section -->
        <rect x="10" y="90" width="${width-20}" height="60" class="section-bg" rx="4"/>
        <text x="20" y="110" class="bill-text" font-weight="bold">Bill No: ${billNo}</text>
        <text x="20" y="130" class="bill-text" font-weight="bold">Date: ${new Date(date).toLocaleDateString()}</text>
        
        <!-- Customer Section -->
        <rect x="10" y="160" width="${width-20}" height="40" fill="#fef3c7" rx="4"/>
        <text x="20" y="180" class="bill-text" font-weight="bold">Customer: ${customer.name}</text>
        
        <!-- Items Header -->
        <rect x="10" y="210" width="${width-20}" height="30" class="section-bg"/>
        <text x="20" y="228" class="bill-text" font-weight="bold">Items Purchased:</text>
        
        ${billItems.map((item, index) => {
          const y = 250 + (index * 25);
          const itemName = item.product?.tamilName || item.product?.englishName || 'Unknown';
          return `
            <text x="20" y="${y}" class="item-text">${itemName}</text>
            <text x="200" y="${y}" class="item-text">${item.quantity}kg</text>
            <text x="260" y="${y}" class="item-text">₹${item.price.toFixed(2)}</text>
            <text x="320" y="${y}" class="item-text">₹${item.total.toFixed(2)}</text>
            <line x1="10" y1="${y+5}" x2="${width-10}" y2="${y+5}" class="border"/>
          `;
        }).join('')}
        
        <!-- Totals Section -->
        <rect x="10" y="${250 + billItems.length * 25 + 20}" width="${width-20}" height="80" fill="#f0fdf4" rx="4"/>
        ${previousBalance > 0 ? `
        <text x="20" y="${250 + billItems.length * 25 + 40}" class="bill-text">Previous Balance: ₹${previousBalance.toFixed(2)}</text>
        ` : ''}
        <text x="20" y="${250 + billItems.length * 25 + 60}" class="bill-text">Bill Amount: ₹${total.toFixed(2)}</text>
        <text x="20" y="${250 + billItems.length * 25 + 85}" class="total-text">Total: ₹${currentBalance.toFixed(2)}</text>
        
        <!-- Footer -->
        <rect x="10" y="${height-60}" width="${width-20}" height="50" fill="#1f2937" rx="4"/>
        <text x="${width/2}" y="${height-35}" text-anchor="middle" fill="white" font-family="Arial" font-size="11px">Thank You! • நன்றி!</text>
        <text x="${width/2}" y="${height-20}" text-anchor="middle" fill="#fbbf24" font-family="Arial" font-size="10px" font-weight="bold">📞 Contact: 7010923391</text>
      </svg>
    `;
    
    // Convert SVG to image buffer using Sharp
    const svgBuffer = Buffer.from(svgText, 'utf-8');
    
    const imageBuffer = await sharp(svgBuffer)
      .resize(width, height)
      .jpeg({
        quality: 95,
        progressive: false,
        mozjpeg: true
      })
      .toBuffer();
      
    return imageBuffer;
  }

  // Generate simple text representation
  private generateBillText(data: BillImageData): string {
    const { customer, billItems, total, billNo, date, previousBalance = 0, currentBalance = 0 } = data;
    
    let text = `\n🐟 KMM FISH TRADERS 🐟\n`;
    text += `Sales Bill / விற்பனை பில்\n\n`;
    text += `Bill No: ${billNo} | Date: ${date}\n`;
    text += `Customer: ${customer.name}\n`;
    text += `------------------------\n`;
    
    billItems.forEach(item => {
      const itemName = item.product?.tamilName || item.product?.englishName || 'Unknown';
      text += `${itemName}\n`;
      text += `  ${item.quantity}kg × ₹${item.price.toFixed(2)} = ₹${item.total.toFixed(2)}\n`;
    });
    
    text += `------------------------\n`;
    if (previousBalance > 0) {
      text += `Previous Balance: ₹${previousBalance.toFixed(2)}\n`;
    }
    text += `Bill Amount: ₹${total.toFixed(2)}\n`;
    text += `Current Balance: ₹${currentBalance.toFixed(2)}\n`;
    text += `\nThank You! / நன்றி!\n`;
    text += `📞 Contact: 7010923391\n`;
    
    return text;
  }

  // Generate SVG content for the bill
  private generateBillSVG(data: BillImageData): string {
    const { customer, billItems, total, billNo, date, previousBalance = 0, currentBalance = 0 } = data;
    
    let yPos = 50;
    const itemRows = billItems.map((item, index) => {
      const itemName = item.product?.tamilName || item.product?.englishName || 'Unknown';
      const y = 180 + (index * 20);
      return `
        <text x="30" y="${y}" font-size="11" fill="#000">${itemName}</text>
        <text x="200" y="${y}" font-size="11" fill="#000">${item.quantity}kg</text>
        <text x="250" y="${y}" font-size="11" fill="#000">₹${item.price.toFixed(2)}</text>
        <text x="320" y="${y}" font-size="11" fill="#000">₹${item.total.toFixed(2)}</text>
      `;
    }).join('');

    const totalsY = 200 + (billItems.length * 20);
    
    return `
    <svg width="400" height="600" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <style>
          .title { font-family: Arial, sans-serif; font-weight: bold; text-anchor: middle; }
          .header { font-family: Arial, sans-serif; font-weight: bold; }
          .text { font-family: Arial, sans-serif; }
          .customer { font-family: Arial, sans-serif; font-weight: bold; }
          .total { font-family: Arial, sans-serif; font-weight: bold; }
        </style>
      </defs>
      
      <!-- Background -->
      <rect x="0" y="0" width="400" height="600" fill="white"/>
      
      <!-- Border -->
      <rect x="10" y="10" width="380" height="580" fill="none" stroke="#2563eb" stroke-width="3"/>
      
      <!-- Header -->
      <text x="200" y="40" class="title" font-size="20" fill="#2563eb">🐟 KMM FISH TRADERS 🐟</text>
      <text x="200" y="65" class="title" font-size="16" fill="#16a34a">Sales Bill / விற்பனை பில்</text>
      
      <!-- Bill Info -->
      <text x="30" y="95" class="text" font-size="12" fill="#000">Bill No: ${billNo}</text>
      <text x="370" y="95" class="text" font-size="12" fill="#000" text-anchor="end">Date: ${date}</text>
      
      <!-- Customer Info -->
      <text x="30" y="125" class="customer" font-size="16" fill="#1f2937">👤 ${customer.name}</text>
      <text x="30" y="140" class="text" font-size="10" fill="#6b7280">Customer / வாடிக்கையாளர்</text>
      
      <!-- Items Header -->
      <text x="30" y="165" class="header" font-size="12" fill="#000">Item / பொருள்</text>
      <text x="200" y="165" class="header" font-size="12" fill="#000">Qty</text>
      <text x="250" y="165" class="header" font-size="12" fill="#000">Price</text>
      <text x="320" y="165" class="header" font-size="12" fill="#000">Total</text>
      
      <!-- Header Line -->
      <line x1="30" y1="170" x2="370" y2="170" stroke="#d1d5db" stroke-width="1"/>
      
      <!-- Items -->
      ${itemRows}
      
      <!-- Totals Line -->
      <line x1="30" y1="${totalsY}" x2="370" y2="${totalsY}" stroke="#2563eb" stroke-width="2"/>
      
      <!-- Totals -->
      ${previousBalance > 0 ? `
      <text x="30" y="${totalsY + 25}" class="text" font-size="12" fill="#000">Previous Balance:</text>
      <text x="320" y="${totalsY + 25}" class="text" font-size="12" fill="#000">₹${previousBalance.toFixed(2)}</text>
      <text x="30" y="${totalsY + 45}" class="text" font-size="12" fill="#000">Bill Amount:</text>
      <text x="320" y="${totalsY + 45}" class="text" font-size="12" fill="#000">₹${total.toFixed(2)}</text>
      <text x="30" y="${totalsY + 65}" class="total" font-size="14" fill="#dc2626">Current Balance:</text>
      <text x="320" y="${totalsY + 65}" class="total" font-size="14" fill="#dc2626">₹${currentBalance.toFixed(2)}</text>
      ` : `
      <text x="30" y="${totalsY + 25}" class="text" font-size="12" fill="#000">Bill Amount:</text>
      <text x="320" y="${totalsY + 25}" class="text" font-size="12" fill="#000">₹${total.toFixed(2)}</text>
      <text x="30" y="${totalsY + 45}" class="total" font-size="14" fill="#dc2626">Total:</text>
      <text x="320" y="${totalsY + 45}" class="total" font-size="14" fill="#dc2626">₹${currentBalance.toFixed(2)}</text>
      `}
      
      <!-- Footer -->
      <text x="200" y="${totalsY + 100}" class="title" font-size="14" fill="#16a34a">Thank You! / நன்றி!</text>
      <text x="200" y="${totalsY + 120}" class="text" font-size="10" fill="#6b7280">📞 Contact: 7010923391</text>
      <text x="200" y="${totalsY + 135}" class="text" font-size="10" fill="#6b7280">🏪 KMM FISH TRADERS</text>
    </svg>
    `;
  }
}

export const billImageService = new BillImageService();