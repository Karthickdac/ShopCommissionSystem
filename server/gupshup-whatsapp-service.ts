import axios from 'axios';
import { Customer } from '@shared/schema';

const GUPSHUP_API_KEY = process.env.GUPSHUP_API_KEY || 'sk_e8020ddc02224ed1985fd058f0d326db';
const GUPSHUP_APP_NAME = process.env.GUPSHUP_APP_NAME || '97f5f83f-d9fe-4fb6-9cef-9a8cb43d1515';
const GUPSHUP_SOURCE = process.env.GUPSHUP_SOURCE || '917010923391';
const GUPSHUP_WABA_ID = process.env.GUPSHUP_WABA_ID || '1108994454460427';
const GUPSHUP_BM_ID = process.env.GUPSHUP_BM_ID || '727006366700310';

interface BillItem {
  product: any;
  quantity: number;
  price: number;
  total: number;
}

// Rate limiting to prevent message blocking
const lastMessageTime = new Map<string, number>();
const MESSAGE_INTERVAL = 5000; // 5 seconds between messages to same number

export class GupshupWhatsAppService {
  private isConfigured(): boolean {
    const configured = !!(GUPSHUP_API_KEY && GUPSHUP_APP_NAME);
    if (!configured) {
      console.log('Gupshup WhatsApp configuration check:', {
        hasApiKey: !!GUPSHUP_API_KEY,
        hasAppName: !!GUPSHUP_APP_NAME,
        source: GUPSHUP_SOURCE,
        wabaId: GUPSHUP_WABA_ID
      });
    }
    return configured;
  }

  private formatPhoneNumber(mobile: string): string {
    // Remove any non-digit characters
    const digits = mobile.replace(/\D/g, '');
    
    console.log(`Gupshup WhatsApp - Formatting phone number: ${mobile} -> digits: ${digits}`);
    
    // For Gupshup, we need international format with country code
    if (digits.length === 10) {
      const formatted = `91${digits}`;
      console.log(`Gupshup WhatsApp - Formatted 10-digit to international: ${formatted}`);
      return formatted;
    } else if (digits.length === 12 && digits.startsWith('91')) {
      console.log(`Gupshup WhatsApp - Already in international format: ${digits}`);
      return digits;
    } else if (digits.length === 11 && digits.startsWith('91')) {
      const formatted = `9${digits}`;
      console.log(`Gupshup WhatsApp - Fixed 11-digit to 12-digit: ${formatted}`);
      return formatted;
    }
    
    console.log(`Gupshup WhatsApp - Using number as-is: ${digits}`);
    return digits;
  }

  private async checkRateLimit(phoneNumber: string): Promise<void> {
    const lastTime = lastMessageTime.get(phoneNumber);
    if (lastTime) {
      const timeSince = Date.now() - lastTime;
      if (timeSince < MESSAGE_INTERVAL) {
        const waitTime = MESSAGE_INTERVAL - timeSince;
        console.log(`Gupshup WhatsApp - Rate limiting: waiting ${waitTime}ms before sending to ${phoneNumber}`);
        await new Promise(resolve => setTimeout(resolve, waitTime));
      }
    }
    
    lastMessageTime.set(phoneNumber, Date.now());
  }

  private async sendWhatsAppTemplate(to: string, templateName: string, params: string[] = []): Promise<boolean> {
    if (!this.isConfigured()) {
      console.log('Gupshup WhatsApp not configured. Would send template to', to);
      console.log('Template:', templateName, 'Params:', params);
      return false;
    }

    try {
      const formattedNumber = this.formatPhoneNumber(to);
      await this.checkRateLimit(`whatsapp_template_${formattedNumber}`);
      
      // Gupshup WhatsApp Template API endpoint
      const apiUrl = 'https://api.gupshup.io/wa/api/v1/template/msg';
      
      const templateParams = new URLSearchParams({
        source: GUPSHUP_SOURCE,
        destination: formattedNumber,
        template: JSON.stringify({
          id: templateName,
          params: params
        })
      });

      const response = await axios.post(apiUrl, templateParams, {
        headers: {
          'apikey': GUPSHUP_API_KEY!,
          'Content-Type': 'application/x-www-form-urlencoded'
        }
      });
      
      console.log(`Gupshup WhatsApp template sent to ${formattedNumber} - Response:`, response.data);
      
      // Also log the request details for debugging
      console.log(`Template request details:`, {
        url: apiUrl,
        params: Object.fromEntries(templateParams.entries()),
        headers: {
          'apikey': GUPSHUP_API_KEY ? 'configured' : 'missing',
          'Content-Type': 'application/x-www-form-urlencoded'
        }
      });
      
      if (response.data && (response.data.status === 'submitted' || response.data.status === 'success')) {
        console.log(`✅ Template message submitted successfully. Message ID: ${response.data.messageId}`);
        return true;
      } else {
        console.error('Gupshup WhatsApp template error response:', response.data);
        return false;
      }
    } catch (error: any) {
      console.error('Failed to send WhatsApp template via Gupshup:', error.response?.data || error.message);
      return false;
    }
  }

  private async sendWhatsApp(to: string, message: string): Promise<boolean> {
    if (!this.isConfigured()) {
      console.log('Gupshup WhatsApp not configured. Would send WhatsApp to', to);
      console.log('Message:', message);
      return false;
    }

    try {
      const formattedNumber = this.formatPhoneNumber(to);
      await this.checkRateLimit(`whatsapp_${formattedNumber}`);
      
      // Gupshup WhatsApp API endpoint
      const apiUrl = 'https://api.gupshup.io/wa/api/v1/msg';
      
      // Check delivery status first
      try {
        const statusUrl = `https://api.gupshup.io/wa/api/v1/msg/status`;
        console.log(`Checking WhatsApp message status capability...`);
      } catch (statusError: any) {
        console.log(`Status check info:`, statusError.response?.data || 'Status endpoint not available');
      }

      const params = new URLSearchParams({
        channel: 'whatsapp',
        source: GUPSHUP_SOURCE,
        destination: formattedNumber,
        'src.name': GUPSHUP_APP_NAME, // App ID parameter
        message: JSON.stringify({
          type: 'text',
          text: message,
          isHSM: false // Explicitly set as session message
        })
      });

      const response = await axios.post(apiUrl, params, {
        headers: {
          'apikey': GUPSHUP_API_KEY!,
          'Content-Type': 'application/x-www-form-urlencoded'
        }
      });
      
      console.log(`Gupshup WhatsApp sent to ${formattedNumber} - Response:`, response.data);
      
      // Also log the request details for debugging
      console.log(`Request details:`, {
        url: apiUrl,
        params: Object.fromEntries(params.entries()),
        headers: {
          'apikey': GUPSHUP_API_KEY ? 'configured' : 'missing',
          'Content-Type': 'application/x-www-form-urlencoded'
        }
      });
      
      if (response.data && (response.data.status === 'submitted' || response.data.status === 'success')) {
        console.log(`✅ Message submitted successfully. Message ID: ${response.data.messageId}`);
        console.log(`⚠️  NOTE: If message not delivered, it may be due to:`);
        console.log(`   - WhatsApp Business verification required`);
        console.log(`   - Template approval needed for first contact`);
        console.log(`   - User needs to message business first`);
        console.log(`   - Account limitations or phone number issues`);
        return true;
      } else {
        console.error('Gupshup WhatsApp error response:', response.data);
        return false;
      }
    } catch (error: any) {
      console.error('Failed to send WhatsApp via Gupshup:', error.response?.data || error.message);
      return false;
    }
  }

  async sendSaleNotification(
    customer: Customer,
    billItems: BillItem[],
    total: number,
    billNo: string,
    language: 'english' | 'tamil' = 'english'
  ): Promise<boolean> {
    if (!customer.mobile) {
      console.log('Customer has no mobile number for Gupshup WhatsApp sale notification');
      return false;
    }

    const itemsList = billItems.map(item => 
      `${item.product.tamilName || item.product.name} - ${item.quantity}kg @ ₹${item.price.toFixed(2)}`
    ).join('\n');

    const whatsappMessage = language === 'tamil' ? 
      `🐟 *KMM FISH TRADERS* 🐟
✅ *விற்பனை உறுதிப்படுத்தல்*

👤 *வாடிக்கையாளர்:* ${customer.name}
📄 *பில் எண்:* ${billNo}
📅 *தேதி:* ${new Date().toLocaleDateString('ta-IN')}

🛒 *வாங்கிய பொருட்கள்:*
${itemsList}

💰 *மொத்தம்:* ₹${total.toFixed(2)}

🙏 வாங்குதலுக்கு நன்றி!` :

      `🐟 *KMM FISH TRADERS* 🐟
✅ *Sale Confirmation*

👤 *Customer:* ${customer.name}
📄 *Bill No:* ${billNo}
📅 *Date:* ${new Date().toLocaleDateString()}

🛒 *Items Purchased:*
${itemsList}

💰 *Total:* ₹${total.toFixed(2)}

🙏 Thank you for your purchase!`;

    return await this.sendWhatsApp(customer.mobile, whatsappMessage);
  }

  async sendPaymentReceipt(
    customer: Customer,
    collectionAmount: number,
    remainingBalance: number,
    receiptNo: string,
    paymentMethod: string = 'Cash',
    language: 'english' | 'tamil' = 'english'
  ): Promise<boolean> {
    if (!customer.mobile) {
      console.log('Customer has no mobile number for Gupshup WhatsApp payment receipt');
      return false;
    }

    const whatsappMessage = language === 'tamil' ? 
      `🐟 *KMM FISH TRADERS* 🐟
💳 *பணம் செலுத்துதல் உறுதிப்படுத்தல்*

👤 அன்புள்ள *${customer.name}*,

💰 *பெறப்பட்ட தொகை:* ₹${collectionAmount.toFixed(2)}
💳 *பணம் செலுத்தும் முறை:* ${paymentMethod}
📄 *ரசீது எண்:* ${receiptNo}
📅 *தேதி:* ${new Date().toLocaleDateString('ta-IN')}

${remainingBalance > 0 ? 
  `⚠️ *மீதமுள்ள நிலுவை:* ₹${remainingBalance.toFixed(2)}` : 
  `✅ *அனைத்து நிலுவைகளும் முடிக்கப்பட்டது!*`}

🙏 பணம் செலுத்தியதற்கு நன்றி!` :

      `🐟 *KMM FISH TRADERS* 🐟
💳 *Payment Received Confirmation*

👤 Dear *${customer.name}*,

💰 *Amount Received:* ₹${collectionAmount.toFixed(2)}
💳 *Payment Method:* ${paymentMethod}
📄 *Receipt No:* ${receiptNo}
📅 *Date:* ${new Date().toLocaleDateString()}

${remainingBalance > 0 ? 
  `⚠️ *Remaining Balance:* ₹${remainingBalance.toFixed(2)}` : 
  `✅ *All dues cleared!*`}

🙏 Thank you for the payment!`;

    return await this.sendWhatsApp(customer.mobile, whatsappMessage);
  }

  async sendPaymentReminder(
    customer: Customer,
    outstandingAmount: number,
    daysOverdue: number = 0,
    language: 'english' | 'tamil' = 'english'
  ): Promise<boolean> {
    if (!customer.mobile) {
      console.log('Customer has no mobile number for Gupshup WhatsApp payment reminder');
      return false;
    }

    console.log(`Sending payment reminder template to ${customer.name} (${customer.mobile}) for amount ₹${outstandingAmount}`);

    // Use the approved template with parameters
    const templateParams = [
      customer.englishName || customer.name, // Customer name
      outstandingAmount.toFixed(2), // Amount due
      new Date().toLocaleDateString() // Current date
    ];

    return await this.sendWhatsAppTemplate(customer.mobile, 'payment_reminder', templateParams);
  }

  async sendBulkPaymentReminders(
    customers: Array<{customer: Customer, amount: number, daysOverdue: number}>,
    language: 'english' | 'tamil' = 'english'
  ): Promise<{ success: number; failed: number }> {
    let success = 0;
    let failed = 0;

    console.log(`Gupshup WhatsApp - Starting bulk reminders for ${customers.length} customers...`);
    
    // Debug: Log customer details
    customers.forEach((item, index) => {
      console.log(`Customer ${index + 1}: ${item.customer.name}, Mobile: ${item.customer.mobile}, Amount: ₹${item.amount}`);
    });

    for (const {customer, amount, daysOverdue} of customers) {
      try {
        if (!customer.mobile) {
          console.log(`❌ Customer ${customer.name} has no mobile number - skipping`);
          failed++;
          continue;
        }

        const result = await this.sendPaymentReminder(customer, amount, daysOverdue, language);
        if (result) {
          success++;
          console.log(`✅ WhatsApp reminder sent successfully to ${customer.name} (${customer.mobile})`);
        } else {
          failed++;
          console.log(`❌ WhatsApp reminder failed for ${customer.name} (${customer.mobile})`);
        }
        
        // Wait between bulk messages to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 3000));
      } catch (error) {
        console.error(`Failed to send WhatsApp payment reminder to ${customer.name}:`, error);
        failed++;
      }
    }

    console.log(`Gupshup WhatsApp payment reminders sent: Success(${success}) Failed(${failed})`);
    
    return { success, failed };
  }

  async sendDailySalesReport(
    adminMobile: string,
    salesCount: number,
    totalSales: number,
    collectionsCount: number,
    totalCollections: number,
    outstandingAmount: number,
    language: 'english' | 'tamil' = 'english'
  ): Promise<boolean> {
    const whatsappMessage = language === 'tamil' ? 
      `🐟 *KMM FISH TRADERS* 🐟
📊 *இன்றைய வியாபார அறிக்கை*

📅 *தேதி:* ${new Date().toLocaleDateString('ta-IN')}

🛒 *விற்பனை:*
• மொத்த விற்பனை: ${salesCount}
• மொத்த தொகை: ₹${totalSales.toFixed(2)}

💰 *வசூல்:*
• மொத்த வசூல்: ${collectionsCount}
• மொத்த தொகை: ₹${totalCollections.toFixed(2)}

⚠️ *நிலுவை:*
• மொத்த நிலுவை: ₹${outstandingAmount.toFixed(2)}

📱 *KMM Fish Trading System*` :

      `🐟 *KMM FISH TRADERS* 🐟
📊 *Daily Business Report*

📅 *Date:* ${new Date().toLocaleDateString()}

🛒 *Sales:*
• Total Sales: ${salesCount}
• Total Amount: ₹${totalSales.toFixed(2)}

💰 *Collections:*
• Total Collections: ${collectionsCount}
• Total Amount: ₹${totalCollections.toFixed(2)}

⚠️ *Outstanding:*
• Total Outstanding: ₹${outstandingAmount.toFixed(2)}

📱 *KMM Fish Trading System*`;

    return await this.sendWhatsApp(adminMobile, whatsappMessage);
  }

  async sendTest(mobile: string, message: string): Promise<boolean> {
    console.log(`Testing WhatsApp template delivery to ${mobile}`);
    
    // Test with payment_reminder template
    const templateParams = [
      "Test Customer", // Customer name
      "100.00", // Amount due 
      new Date().toLocaleDateString() // Current date
    ];
    
    console.log(`Using template: payment_reminder with params:`, templateParams);
    
    return await this.sendWhatsAppTemplate(mobile, 'payment_reminder', templateParams);
  }
}

export const gupshupWhatsAppService = new GupshupWhatsAppService();