import puppeteer from 'puppeteer';
import { objectStorageService } from './objectStorage';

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

  // Capture bill as image and upload to object storage
  async generateBillImage(data: BillImageData): Promise<string> {
    console.log(`Generating bill image for ${data.billNo}`);
    
    let browser;
    try {
      browser = await puppeteer.launch({
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-accelerated-2d-canvas',
          '--no-first-run',
          '--no-zygote',
          '--disable-gpu'
        ]
      });

      const page = await browser.newPage();
      
      // Set viewport for consistent rendering
      await page.setViewport({
        width: 400,
        height: 800,
        deviceScaleFactor: 2
      });

      // Generate and set HTML content
      const html = this.generateBillHTML(data);
      await page.setContent(html, { waitUntil: 'networkidle0' });

      // Take screenshot of the bill container
      const element = await page.$('.bill-container');
      if (!element) {
        throw new Error('Bill container not found in generated HTML');
      }

      const imageBuffer = Buffer.from(await element.screenshot({
        type: 'png',
        omitBackground: false
      }));

      await browser.close();

      // Upload to object storage and get public URL
      const imageUrl = await objectStorageService.uploadBillImage(imageBuffer, data.billNo);
      
      console.log(`Bill image generated and uploaded: ${imageUrl}`);
      return imageUrl;

    } catch (error) {
      if (browser) {
        await browser.close();
      }
      console.error('Error generating bill image:', error);
      throw error;
    }
  }
}

export const billImageService = new BillImageService();