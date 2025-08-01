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
}

export class BillImageService {
  
  // Generate bill HTML for image capture
  private generateBillHTML(data: BillImageData): string {
    const { customer, billItems, total, billNo, date, previousBalance = 0, currentBalance = 0 } = data;
    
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
          <div class="company-name">🐟 KMM FISH TRADERS 🐟</div>
          <div class="bill-title">Sales Bill / விற்பனை பில்</div>
        </div>
        
        <div class="bill-info">
          <div><strong>Bill No:</strong> ${billNo}</div>
          <div><strong>Date:</strong> ${date}</div>
        </div>
        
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

  // Generate a readable bill image with actual text content
  async generateBillImage(data: BillImageData): Promise<string> {
    console.log(`=== Starting enhanced bill image generation for ${data.billNo} ===`);
    
    try {
      const { customer, billItems, total, billNo, date, previousBalance = 0, currentBalance = 0 } = data;
      
      // Create an HTML representation that we can convert to image
      const htmlContent = this.generateBillHTML(data);
      
      // Use Puppeteer to generate the image from HTML
      const billImageBuffer = await this.generateImageFromHTML(htmlContent);
      
      console.log(`✓ Bill image generated: ${billImageBuffer.length} bytes`);
      
      // Upload to object storage
      const imageUrl = await objectStorageService.uploadBillImage(billImageBuffer, billNo);
      
      console.log(`✓ Bill image uploaded successfully: ${imageUrl}`);
      console.log(`=== Bill image generation complete for ${data.billNo} ===`);
      
      return imageUrl;

    } catch (error) {
      console.error(`❌ Error generating bill image for ${data.billNo}:`, error);
      
      // Fallback to simple visual if HTML generation fails
      console.log(`Falling back to simple visual for ${data.billNo}`);
      return this.generateSimpleBillVisual(data);
    }
  }

  // Generate simple fallback visual 
  private async generateSimpleBillVisual(data: BillImageData): Promise<string> {
    const width = 400;
    const height = 400;
    
    const billImage = await sharp({
      create: {
        width,
        height,
        channels: 3,
        background: { r: 255, g: 255, b: 255 }
      }
    })
    .composite([
      // Header section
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
      // Customer info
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
      // Items section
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
      // Total section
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

    return await objectStorageService.uploadBillImage(billImage, data.billNo);
  }

  // Generate image from HTML using Puppeteer
  private async generateImageFromHTML(htmlContent: string): Promise<Buffer> {
    const puppeteer = require('puppeteer');
    
    const browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
    });
    
    try {
      const page = await browser.newPage();
      await page.setViewport({ width: 400, height: 600, deviceScaleFactor: 2 });
      await page.setContent(htmlContent, { waitUntil: 'networkidle0' });
      
      const imageBuffer = await page.screenshot({
        type: 'jpeg',
        quality: 95,
        fullPage: true,
        omitBackground: false
      });
      
      await browser.close();
      return imageBuffer;
      
    } catch (error) {
      await browser.close();
      throw error;
    }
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