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

export class GupshupService {
  private isConfigured(): boolean {
    const configured = !!(GUPSHUP_API_KEY && GUPSHUP_APP_NAME);
    if (!configured) {
      console.log('Gupshup configuration check:', {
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
    
    console.log(`Gupshup - Formatting phone number: ${mobile} -> digits: ${digits}`);
    
    // For Gupshup, we need international format with country code
    if (digits.length === 10) {
      const formatted = `91${digits}`;
      console.log(`Gupshup - Formatted 10-digit to international: ${formatted}`);
      return formatted;
    } else if (digits.length === 12 && digits.startsWith('91')) {
      console.log(`Gupshup - Already in international format: ${digits}`);
      return digits;
    } else if (digits.length === 11 && digits.startsWith('91')) {
      const formatted = `9${digits}`;
      console.log(`Gupshup - Fixed 11-digit to 12-digit: ${formatted}`);
      return formatted;
    }
    
    console.log(`Gupshup - Using number as-is: ${digits}`);
    return digits;
  }

  private async checkRateLimit(phoneNumber: string): Promise<void> {
    const lastTime = lastMessageTime.get(phoneNumber) || 0;
    const timeSinceLastMessage = Date.now() - lastTime;
    
    if (timeSinceLastMessage < MESSAGE_INTERVAL) {
      const waitTime = MESSAGE_INTERVAL - timeSinceLastMessage;
      console.log(`Gupshup rate limiting: Waiting ${waitTime}ms before sending to ${phoneNumber}`);
      await new Promise(resolve => setTimeout(resolve, waitTime));
    }
    
    lastMessageTime.set(phoneNumber, Date.now());
  }

  private async sendSMS(to: string, message: string): Promise<boolean> {
    if (!this.isConfigured()) {
      console.log('Gupshup not configured. Would send SMS to', to);
      console.log('Message:', message);
      return false;
    }

    try {
      const formattedNumber = this.formatPhoneNumber(to);
      await this.checkRateLimit(formattedNumber);
      
      // Gupshup SMS API endpoint
      const apiUrl = 'https://api.gupshup.io/sm/api/v1/msg';
      
      const params = new URLSearchParams({
        channel: 'sms',
        source: GUPSHUP_SOURCE,
        destination: formattedNumber,
        message: message,
        'src.name': GUPSHUP_APP_NAME || 'KMFISH'
      });

      const response = await axios.post(apiUrl, params, {
        headers: {
          'apikey': GUPSHUP_API_KEY!,
          'Content-Type': 'application/x-www-form-urlencoded'
        }
      });
      
      console.log(`Gupshup SMS sent to ${formattedNumber} - Response:`, response.data);
      
      // Gupshup success response format: {"status":"submitted","messageId":"..."}
      if (response.data && (response.data.status === 'submitted' || response.data.status === 'success')) {
        return true;
      } else {
        console.error('Gupshup SMS error response:', response.data);
        return false;
      }
    } catch (error: any) {
      console.error('Failed to send SMS via Gupshup:', error.response?.data || error.message);
      return false;
    }
  }

  private async sendWhatsApp(to: string, message: string): Promise<boolean> {
    if (!this.isConfigured()) {
      console.log('Gupshup not configured. Would send WhatsApp to', to);
      console.log('Message:', message);
      return false;
    }

    try {
      const formattedNumber = this.formatPhoneNumber(to);
      await this.checkRateLimit(`whatsapp_${formattedNumber}`);
      
      // Gupshup WhatsApp API endpoint - using new endpoint format
      const apiUrl = 'https://api.gupshup.io/wa/api/v1/msg';
      
      const params = new URLSearchParams({
        channel: 'whatsapp',
        source: GUPSHUP_SOURCE,
        destination: formattedNumber,
        'src.name': GUPSHUP_APP_NAME || 'KMFISH',
        message: JSON.stringify({
          isHSM: 'false',
          type: 'text',
          text: message
        })
      });

      const response = await axios.post(apiUrl, params, {
        headers: {
          'apikey': GUPSHUP_API_KEY!,
          'Content-Type': 'application/x-www-form-urlencoded'
        }
      });
      
      console.log(`Gupshup WhatsApp sent to ${formattedNumber} - Response:`, response.data);
      
      if (response.data && (response.data.status === 'submitted' || response.data.status === 'success')) {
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
  ): Promise<{sms: boolean, whatsapp: boolean}> {
    if (!customer.mobile) {
      console.log('Customer has no mobile number for Gupshup sale notification');
      return {sms: false, whatsapp: false};
    }

    const itemsList = billItems.map(item => 
      `${item.product.tamilName || item.product.name} - ${item.quantity}kg @ ₹${item.price.toFixed(2)}`
    ).join('\n');

    const smsMessage = language === 'tamil' ? 
      `KMM FISH TRADERS
விற்பனை உறுதிப்படுத்தல்

வாடிக்கையாளர்: ${customer.name}
பில் எண்: ${billNo}
தேதி: ${new Date().toLocaleDateString('ta-IN')}

வாங்கிய பொருட்கள்:
${itemsList}

மொத்தம்: ₹${total.toFixed(2)}

வாங்குதலுக்கு நன்றி!` :

      `KMM FISH TRADERS
Sale Confirmation

Customer: ${customer.name}
Bill No: ${billNo}
Date: ${new Date().toLocaleDateString()}

Items Purchased:
${itemsList}

Total: ₹${total.toFixed(2)}

Thank you for your purchase!`;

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

    const [smsResult, whatsappResult] = await Promise.allSettled([
      this.sendSMS(customer.mobile, smsMessage),
      this.sendWhatsApp(customer.mobile, whatsappMessage)
    ]);

    return {
      sms: smsResult.status === 'fulfilled' && smsResult.value,
      whatsapp: whatsappResult.status === 'fulfilled' && whatsappResult.value
    };
  }

  async sendPaymentReceipt(
    customer: Customer,
    collectionAmount: number,
    remainingBalance: number,
    receiptNo: string,
    paymentMethod: string = 'Cash',
    language: 'english' | 'tamil' = 'english'
  ): Promise<{sms: boolean, whatsapp: boolean}> {
    if (!customer.mobile) {
      console.log('Customer has no mobile number for Gupshup payment receipt');
      return {sms: false, whatsapp: false};
    }

    const smsMessage = language === 'tamil' ? 
      `KMM FISH TRADERS
பணம் செலுத்துதல் உறுதிப்படுத்தல்

அன்புள்ள ${customer.name},

பெறப்பட்ட தொகை: ₹${collectionAmount.toFixed(2)}
பணம் செலுத்தும் முறை: ${paymentMethod}
ரசீது எண்: ${receiptNo}
தேதி: ${new Date().toLocaleDateString('ta-IN')}

${remainingBalance > 0 ? 
  `மீதமுள்ள நிலுவை: ₹${remainingBalance.toFixed(2)}` : 
  `அனைத்து நிலுவைகளும் முடிக்கப்பட்டது!`}

பணம் செலுத்தியதற்கு நன்றி!` :

      `KMM FISH TRADERS
Payment Received Confirmation

Dear ${customer.name},

Amount Received: ₹${collectionAmount.toFixed(2)}
Payment Method: ${paymentMethod}
Receipt No: ${receiptNo}
Date: ${new Date().toLocaleDateString()}

${remainingBalance > 0 ? 
  `Remaining Balance: ₹${remainingBalance.toFixed(2)}` : 
  `All dues cleared!`}

Thank you for the payment!`;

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

    const [smsResult, whatsappResult] = await Promise.allSettled([
      this.sendSMS(customer.mobile, smsMessage),
      this.sendWhatsApp(customer.mobile, whatsappMessage)
    ]);

    return {
      sms: smsResult.status === 'fulfilled' && smsResult.value,
      whatsapp: whatsappResult.status === 'fulfilled' && whatsappResult.value
    };
  }

  async sendPaymentReminder(
    customer: Customer,
    outstandingAmount: number,
    daysOverdue: number = 0,
    language: 'english' | 'tamil' = 'english'
  ): Promise<{sms: boolean, whatsapp: boolean}> {
    if (!customer.mobile) {
      console.log('Customer has no mobile number for Gupshup payment reminder');
      return {sms: false, whatsapp: false};
    }

    const smsMessage = language === 'tamil' ? 
      `KMM FISH TRADERS
பணம் செலுத்துதல் நினைவூட்டல்

அன்புள்ள ${customer.name},

உங்கள் நிலுவைத் தொகை: ₹${outstandingAmount.toFixed(2)}
${daysOverdue > 0 ? `${daysOverdue} நாட்கள் காலாவதியாகியுள்ளது` : ''}

தயவுசெய்து விரைவில் பணம் செலுத்தவும்.

நன்றி,
KMM FISH TRADERS` :

      `KMM FISH TRADERS
Payment Reminder

Dear ${customer.name},

Your outstanding amount: ₹${outstandingAmount.toFixed(2)}
${daysOverdue > 0 ? `Overdue by ${daysOverdue} days` : ''}

Please make payment at your earliest convenience.

Thank you,
KMM FISH TRADERS`;

    const whatsappMessage = language === 'tamil' ? 
      `🐟 *KMM FISH TRADERS* 🐟
⏰ *பணம் செலுத்துதல் நினைவூட்டல்*

👤 அன்புள்ள *${customer.name}*,

💰 *உங்கள் நிலுவைத் தொகை:* ₹${outstandingAmount.toFixed(2)}
${daysOverdue > 0 ? `⚠️ *${daysOverdue} நாட்கள் காலாவதியாகியுள்ளது*` : ''}

🙏 தயவுசெய்து விரைவில் பணம் செலுத்தவும்.

நன்றி,
*KMM FISH TRADERS*` :

      `🐟 *KMM FISH TRADERS* 🐟
⏰ *Payment Reminder*

👤 Dear *${customer.name}*,

💰 *Your outstanding amount:* ₹${outstandingAmount.toFixed(2)}
${daysOverdue > 0 ? `⚠️ *Overdue by ${daysOverdue} days*` : ''}

🙏 Please make payment at your earliest convenience.

Thank you,
*KMM FISH TRADERS*`;

    const [smsResult, whatsappResult] = await Promise.allSettled([
      this.sendSMS(customer.mobile, smsMessage),
      this.sendWhatsApp(customer.mobile, whatsappMessage)
    ]);

    return {
      sms: smsResult.status === 'fulfilled' && smsResult.value,
      whatsapp: whatsappResult.status === 'fulfilled' && whatsappResult.value
    };
  }

  async sendBulkPaymentReminders(
    customers: Array<{customer: Customer, amount: number, daysOverdue: number}>,
    language: 'english' | 'tamil' = 'english'
  ): Promise<{success: number, failed: number, details: {sms: number, whatsapp: number}}> {
    let smsSuccess = 0;
    let whatsappSuccess = 0;
    let failed = 0;

    console.log(`Gupshup - Sending payment reminders to ${customers.length} customers...`);

    for (const {customer, amount, daysOverdue} of customers) {
      try {
        const result = await this.sendPaymentReminder(customer, amount, daysOverdue, language);
        if (result.sms) smsSuccess++;
        if (result.whatsapp) whatsappSuccess++;
        if (!result.sms && !result.whatsapp) failed++;
      } catch (error) {
        console.error(`Gupshup - Failed to send reminder to ${customer.name}:`, error);
        failed++;
      }
    }

    const success = Math.max(smsSuccess, whatsappSuccess);
    console.log(`Gupshup payment reminders sent: SMS(${smsSuccess}) WhatsApp(${whatsappSuccess}) Failed(${failed})`);
    
    return {
      success,
      failed,
      details: { sms: smsSuccess, whatsapp: whatsappSuccess }
    };
  }

  async sendDailySalesReport(
    adminMobile: string,
    salesCount: number,
    totalSales: number,
    collectionsCount: number,
    totalCollections: number,
    outstandingAmount: number,
    language: 'english' | 'tamil' = 'english'
  ): Promise<{sms: boolean, whatsapp: boolean}> {
    const smsMessage = language === 'tamil' ? 
      `KMM FISH TRADERS
இன்றைய வியாபார அறிக்கை

தேதி: ${new Date().toLocaleDateString('ta-IN')}

விற்பனை:
மொத்த விற்பனை: ${salesCount}
மொத்த தொகை: ₹${totalSales.toFixed(2)}

வசூல்:
மொத்த வசூல்: ${collectionsCount}
மொத்த தொகை: ₹${totalCollections.toFixed(2)}

நிலுவை:
மொத்த நிலுவை: ₹${outstandingAmount.toFixed(2)}` :

      `KMM FISH TRADERS
Daily Business Report

Date: ${new Date().toLocaleDateString()}

Sales:
Total Sales: ${salesCount}
Total Amount: ₹${totalSales.toFixed(2)}

Collections:
Total Collections: ${collectionsCount}
Total Amount: ₹${totalCollections.toFixed(2)}

Outstanding:
Total Outstanding: ₹${outstandingAmount.toFixed(2)}`;

    const whatsappMessage = language === 'tamil' ? 
      `🐟 *KMM FISH TRADERS* 🐟
📊 *இன்றைய வியாபார அறிக்கை*

📅 *தேதி:* ${new Date().toLocaleDateString('ta-IN')}

💰 *விற்பனை:*
• மொத்த விற்பனை: ${salesCount}
• மொத்த தொகை: ₹${totalSales.toFixed(2)}

💳 *வசூல்:*
• மொத்த வசூல்: ${collectionsCount}
• மொத்த தொகை: ₹${totalCollections.toFixed(2)}

⚠️ *நிலுவை:*
• மொத்த நிலுவை: ₹${outstandingAmount.toFixed(2)}

🙏 *KMM FISH TRADERS*` :

      `🐟 *KMM FISH TRADERS* 🐟
📊 *Daily Business Report*

📅 *Date:* ${new Date().toLocaleDateString()}

💰 *Sales:*
• Total Sales: ${salesCount}
• Total Amount: ₹${totalSales.toFixed(2)}

💳 *Collections:*
• Total Collections: ${collectionsCount}
• Total Amount: ₹${totalCollections.toFixed(2)}

⚠️ *Outstanding:*
• Total Outstanding: ₹${outstandingAmount.toFixed(2)}

🙏 *KMM FISH TRADERS*`;

    const [smsResult, whatsappResult] = await Promise.allSettled([
      this.sendSMS(adminMobile, smsMessage),
      this.sendWhatsApp(adminMobile, whatsappMessage)
    ]);

    return {
      sms: smsResult.status === 'fulfilled' && smsResult.value,
      whatsapp: whatsappResult.status === 'fulfilled' && whatsappResult.value
    };
  }

  // Public method for testing SMS and WhatsApp delivery
  async sendTest(to: string, message: string = "Test message from KMM Fish Trading System via Gupshup"): Promise<{sms: boolean, whatsapp: boolean}> {
    const [smsResult, whatsappResult] = await Promise.allSettled([
      this.sendSMS(to, `SMS: ${message}`),
      this.sendWhatsApp(to, `WhatsApp: ${message}`)
    ]);

    return {
      sms: smsResult.status === 'fulfilled' && smsResult.value,
      whatsapp: whatsappResult.status === 'fulfilled' && whatsappResult.value
    };
  }
}

export const gupshupService = new GupshupService();