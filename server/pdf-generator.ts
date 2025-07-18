// Server-side PDF generation with proper Tamil Unicode support
import puppeteer from 'puppeteer';
import fs from 'fs';
import path from 'path';

// Generate PDF from HTML with proper Tamil font support
export const generateTamilPDF = async (htmlContent: string, filename: string = 'tamil-report.pdf') => {
  let browser;
  
  try {
    // Launch browser with specific settings for Tamil fonts
    browser = await puppeteer.launch({
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--no-first-run',
        '--disable-default-apps',
        '--disable-extensions'
      ]
    });

    const page = await browser.newPage();
    
    // Set content with proper Tamil Unicode support
    await page.setContent(htmlContent, {
      waitUntil: 'networkidle0'
    });
    
    // Generate PDF with proper settings
    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: {
        top: '20mm',
        right: '15mm',
        bottom: '20mm',
        left: '15mm'
      }
    });
    
    await browser.close();
    
    return pdfBuffer;
    
  } catch (error) {
    if (browser) {
      await browser.close();
    }
    console.error('PDF generation failed:', error);
    throw error;
  }
};

// Create HTML template for Net Balance Report with Tamil support
export const createNetBalanceReportHTML = (data: any) => {
  const customers = data.customers || [];
  const summary = data.summary || {};
  
  return `
<!DOCTYPE html>
<html lang="ta">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Net Balance Report</title>
    <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Tamil:wght@400;700&display=swap" rel="stylesheet">
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        
        body {
            font-family: 'Noto Sans Tamil', 'Arial Unicode MS', Arial, sans-serif;
            font-size: 12px;
            line-height: 1.4;
            color: #333;
            padding: 20px;
        }
        
        .header {
            text-align: center;
            margin-bottom: 25px;
            border-bottom: 2px solid #2c3e50;
            padding-bottom: 15px;
        }
        
        .main-title {
            font-size: 22px;
            font-weight: bold;
            color: #2c3e50;
            margin-bottom: 5px;
        }
        
        .tamil-title {
            font-size: 18px;
            color: #e74c3c;
            font-weight: 600;
            margin-bottom: 10px;
        }
        
        .summary {
            background: #f8f9fa;
            padding: 15px;
            border-radius: 5px;
            margin-bottom: 20px;
            border-left: 4px solid #3498db;
        }
        
        .summary p {
            margin: 5px 0;
            font-weight: 500;
        }
        
        .summary .tamil-text {
            color: #2c3e50;
        }
        
        table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 10px;
            box-shadow: 0 2px 4px rgba(0,0,0,0.1);
        }
        
        th {
            background: linear-gradient(135deg, #2c3e50, #34495e);
            color: white;
            font-weight: bold;
            padding: 12px 8px;
            text-align: left;
            border: 1px solid #2c3e50;
            font-size: 11px;
        }
        
        td {
            padding: 10px 8px;
            border: 1px solid #ddd;
            font-size: 10px;
        }
        
        tr:nth-child(even) {
            background-color: #f8f9fa;
        }
        
        tr:hover {
            background-color: #e8f4fd;
        }
        
        .tamil-text {
            font-family: 'Noto Sans Tamil', 'Arial Unicode MS', Arial, sans-serif;
            direction: ltr;
            font-weight: 500;
        }
        
        .number {
            text-align: right;
            font-family: 'Courier New', monospace;
            font-weight: 600;
        }
        
        .positive {
            color: #27ae60;
        }
        
        .negative {
            color: #e74c3c;
        }
        
        .status-ok {
            color: #27ae60;
            font-weight: bold;
            text-align: center;
        }
        
        .status-over {
            color: #e74c3c;
            font-weight: bold;
            text-align: center;
        }
        
        .footer {
            margin-top: 20px;
            text-align: center;
            font-size: 10px;
            color: #7f8c8d;
            border-top: 1px solid #ddd;
            padding-top: 10px;
        }
        
        @media print {
            body { 
                padding: 0; 
                font-size: 11px;
            }
            .header { 
                margin-bottom: 20px; 
            }
        }
    </style>
</head>
<body>
    <div class="header">
        <div class="main-title">Net Balance Report</div>
        <div class="tamil-title">நிகர இருப்பு அறிக்கை</div>
        <div style="font-size: 11px; color: #7f8c8d; margin-top: 5px;">
            Generated on ${new Date().toLocaleDateString('en-GB')} at ${new Date().toLocaleTimeString()}
        </div>
    </div>
    
    <div class="summary">
        <p><span class="tamil-text">மொத்த வாடிக்கையாளர்கள்:</span> ${summary.totalCustomers || 0}</p>
        <p><span class="tamil-text">மொத்த நிகர இருப்பு:</span> ₹${(summary.totalBalance || 0).toFixed(2)}</p>
        <p><span class="tamil-text">நேர்மறை இருப்பு:</span> ${summary.positiveCount || 0} customers (₹${(summary.positiveAmount || 0).toFixed(2)})</p>
        <p><span class="tamil-text">எதிர்மறை இருப்பு:</span> ${summary.negativeCount || 0} customers (₹${(summary.negativeAmount || 0).toFixed(2)})</p>
    </div>
    
    <table>
        <thead>
            <tr>
                <th style="width: 25%;">வாடிக்கையாளர் பெயர்<br><small>(Customer Name)</small></th>
                <th style="width: 20%;">English Name</th>
                <th style="width: 15%;">இடம்<br><small>(Place)</small></th>
                <th style="width: 12%;">Mobile</th>
                <th style="width: 12%;">இருப்பு<br><small>(Balance)</small></th>
                <th style="width: 10%;">நிலை<br><small>(Status)</small></th>
            </tr>
        </thead>
        <tbody>
            ${customers.map((customer: any) => `
                <tr>
                    <td class="tamil-text">${customer.name || 'N/A'}</td>
                    <td>${customer.englishName || 'N/A'}</td>
                    <td class="tamil-text">${customer.place || 'N/A'}</td>
                    <td style="text-align: center;">${customer.mobile || '-'}</td>
                    <td class="number ${(customer.currentBalance || 0) >= 0 ? 'positive' : 'negative'}">
                        ₹${(customer.currentBalance || 0).toFixed(2)}
                    </td>
                    <td class="${customer.isOverLimit ? 'status-over' : 'status-ok'}">
                        ${customer.isOverLimit ? 'OVER LIMIT' : 'OK'}
                    </td>
                </tr>
            `).join('')}
        </tbody>
    </table>
    
    <div class="footer">
        <p><strong>K.M.M. Fish Trading System</strong> - Professional Tamil Unicode Report</p>
        <p class="tamil-text">கே.எம்.எம். மீன் வர்த்தக அமைப்பு - தமிழ் யூனிகோடு அறிக்கை</p>
    </div>
</body>
</html>`;
};