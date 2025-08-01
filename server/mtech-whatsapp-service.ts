import axios from 'axios';
import { Customer } from '@shared/schema';

const MTECH_INSTANCE_ID = process.env.MTECH_INSTANCE_ID || '688C69DADB1E2';
const MTECH_ACCESS_TOKEN = process.env.MTECH_ACCESS_TOKEN || '688c6784c9183';
const MTECH_API_URL = 'https://wa.mtechlivedemo.com/api/send';

interface BillItem {
  product: any;
  quantity: number;
  price: number;
  total: number;
}

// Rate limiting to prevent message blocking
const lastMessageTime = new Map<string, number>();
const MESSAGE_INTERVAL = 5000; // 5 seconds between messages to same number

export class MtechWhatsAppService {
  private isConfigured(): boolean {
    const configured = !!(MTECH_INSTANCE_ID && MTECH_ACCESS_TOKEN);
    if (!configured) {
      console.log('MTech WhatsApp configuration check:', {
        hasInstanceId: !!MTECH_INSTANCE_ID,
        hasAccessToken: !!MTECH_ACCESS_TOKEN,
        apiUrl: MTECH_API_URL
      });
    }
    return configured;
  }

  private formatPhoneNumber(mobile: string): string {
    // Remove any non-digit characters
    const digits = mobile.replace(/\D/g, '');
    
    console.log(`MTech WhatsApp - Formatting phone number: ${mobile} -> digits: ${digits}`);
    
    // For MTech API, we need international format with country code
    if (digits.length === 10) {
      const formatted = `91${digits}`;
      console.log(`MTech WhatsApp - Formatted 10-digit to international: ${formatted}`);
      return formatted;
    } else if (digits.length === 12 && digits.startsWith('91')) {
      console.log(`MTech WhatsApp - Already in international format: ${digits}`);
      return digits;
    } else if (digits.length === 11 && digits.startsWith('91')) {
      const formatted = `91${digits.substring(2)}`;
      console.log(`MTech WhatsApp - Fixed 11-digit to 12-digit: ${formatted}`);
      return formatted;
    }
    
    console.log(`MTech WhatsApp - Using number as-is: ${digits}`);
    return digits;
  }

  private async checkRateLimit(phoneNumber: string): Promise<void> {
    const lastTime = lastMessageTime.get(phoneNumber);
    if (lastTime) {
      const timeSince = Date.now() - lastTime;
      if (timeSince < MESSAGE_INTERVAL) {
        const waitTime = MESSAGE_INTERVAL - timeSince;
        console.log(`MTech WhatsApp - Rate limiting: waiting ${waitTime}ms before sending to ${phoneNumber}`);
        await new Promise(resolve => setTimeout(resolve, waitTime));
      }
    }
    
    lastMessageTime.set(phoneNumber, Date.now());
  }

  private async sendWhatsApp(to: string, message: string): Promise<boolean> {
    if (!this.isConfigured()) {
      console.log('MTech WhatsApp not configured. Would send message to', to);
      return false;
    }

    const formattedNumber = this.formatPhoneNumber(to);
    
    try {
      await this.checkRateLimit(formattedNumber);
      
      console.log(`MTech WhatsApp - Sending message to ${formattedNumber}`);
      console.log(`MTech WhatsApp - Message preview: ${message.substring(0, 100)}...`);

      const payload = {
        number: formattedNumber,
        type: "text",
        message: message,
        instance_id: MTECH_INSTANCE_ID,
        access_token: MTECH_ACCESS_TOKEN
      };

      console.log('MTech WhatsApp - Payload:', {
        ...payload,
        access_token: '[HIDDEN]'
      });

      const response = await axios.post(MTECH_API_URL, payload, {
        headers: {
          'Content-Type': 'application/json'
        },
        timeout: 30000
      });

      console.log('MTech WhatsApp - Response status:', response.status);
      console.log('MTech WhatsApp - Response data:', response.data);

      // Check for API errors in response
      if (response.data && response.data.status === 'error') {
        console.error(`MTech WhatsApp API Error: ${response.data.message}`);
        return false;
      }

      if (response.status === 200 && response.data && response.data.status !== 'error') {
        console.log(`MTech WhatsApp - Message sent successfully to ${formattedNumber}`);
        return true;
      } else {
        console.error(`MTech WhatsApp - Unexpected response status: ${response.status}`, response.data);
        return false;
      }

    } catch (error: any) {
      console.error('MTech WhatsApp - Send error:', error.response?.data || error.message);
      return false;
    }
  }

  async sendBillConfirmation(
    customer: Customer,
    billItems: BillItem[],
    total: number,
    billNo: string,
    language: 'english' | 'tamil' = 'english'
  ): Promise<boolean> {
    if (!customer.mobile) {
      console.log('Customer has no mobile number for MTech WhatsApp bill confirmation');
      return false;
    }

    console.log(`Sending bill confirmation to ${customer.name} (${customer.mobile}) for bill ${billNo}`);

    const itemsList = billItems.map(item => 
      `• ${item.product?.tamilName || item.product?.englishName || 'Unknown'} - ${item.quantity}kg @ ₹${item.price.toFixed(2)} = ₹${item.total.toFixed(2)}`
    ).join('\n');

    const whatsappMessage = language === 'tamil' ? 
      `🐟 *KMM FISH TRADERS* 🐟
🧾 *பில் உறுதிப்படுத்தல்*

👤 அன்புள்ள *${customer.name}*,

📋 *பில் எண்:* ${billNo}
📅 *தேதி:* ${new Date().toLocaleDateString()}

🛒 *வாங்கிய பொருட்கள்:*
${itemsList}

💰 *மொத்த தொகை:* ₹${total.toFixed(2)}

🙏 எங்கள் சேவையைப் பயன்படுத்தியதற்கு நன்றி!` :

      `🐟 *KMM FISH TRADERS* 🐟
🧾 *Bill Confirmation*

👤 Dear *${customer.name}*,

📋 *Bill No:* ${billNo}
📅 *Date:* ${new Date().toLocaleDateString()}

🛒 *Items Purchased:*
${itemsList}

💰 *Total Amount:* ₹${total.toFixed(2)}

🙏 Thank you for your business!`;

    return await this.sendWhatsApp(customer.mobile, whatsappMessage);
  }

  async sendCollectionConfirmation(
    customer: Customer,
    collectionAmount: number,
    remainingBalance: number,
    paymentMethod: string = 'Cash',
    receiptNo: string = '',
    language: 'english' | 'tamil' = 'english'
  ): Promise<boolean> {
    if (!customer.mobile) {
      console.log('Customer has no mobile number for MTech WhatsApp collection confirmation');
      return false;
    }

    console.log(`Sending collection confirmation to ${customer.name} (${customer.mobile}) for amount ₹${collectionAmount}`);

    const whatsappMessage = language === 'tamil' ? 
      `🐟 *KMM FISH TRADERS* 🐟
💳 *பணம் வசூல் உறுதிப்படுத்தல்*

👤 அன்புள்ள *${customer.name}*,

💰 *வசூலான தொகை:* ₹${collectionAmount.toFixed(2)}
💳 *கட்டணம் முறை:* ${paymentMethod}
📄 *ரசீது எண்:* ${receiptNo}
📅 *தேதி:* ${new Date().toLocaleDateString()}

${remainingBalance > 0 ? 
  `⚠️ *மீதமுள்ள இருப்பு:* ₹${remainingBalance.toFixed(2)}` : 
  `✅ *அனைத்து கடன்களும் முடிக்கப்பட்டன!*`}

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
      console.log('Customer has no mobile number for MTech WhatsApp payment reminder');
      return false;
    }

    console.log(`Sending payment reminder to ${customer.name} (${customer.mobile}) for amount ₹${outstandingAmount}`);

    const whatsappMessage = language === 'tamil' ? 
      `🐟 *KMM FISH TRADERS* 🐟
⏰ *கட்டணம் நினைவூட்டல்*

👤 அன்புள்ள *${customer.name}*,

💰 *நிலுவையில் உள்ள தொகை:* ₹${outstandingAmount.toFixed(2)}
${daysOverdue > 0 ? `📅 *தாமதமான நாட்கள்:* ${daysOverdue} நாட்கள்` : ''}

கயமாக கட்டணத்தை செலுத்தவும். உங்கள் ஒத்துழைப்புக்கு நன்றி.

📞 *தொடர்புக்கு:* 7010923391
🏪 *KMM FISH TRADERS*` :

      `🐟 *KMM FISH TRADERS* 🐟
⏰ *Payment Reminder*

👤 Dear *${customer.name}*,

💰 *Outstanding Amount:* ₹${outstandingAmount.toFixed(2)}
${daysOverdue > 0 ? `📅 *Days Overdue:* ${daysOverdue} days` : ''}

Kindly settle your payment at the earliest. Thank you for your cooperation.

📞 *Contact:* 7010923391
🏪 *KMM FISH TRADERS*`;

    return await this.sendWhatsApp(customer.mobile, whatsappMessage);
  }

  async sendTest(mobile: string, message: string = "Hello! This is a test message from KMM Fish Trading System."): Promise<boolean> {
    console.log(`MTech WhatsApp - Sending test message to ${mobile}`);
    return await this.sendWhatsApp(mobile, message);
  }

  // Template getter methods for API
  async getBillTemplate(language: 'english' | 'tamil'): Promise<string> {
    return language === 'tamil' ? 
      `🐟 *KMM FISH TRADERS* 🐟
🧾 *பில் உறுதிப்படுத்தல்*

👤 அன்புள்ள *{{customer_name}}*,

📋 *பில் எண்:* {{bill_no}}
📅 *தேதி:* {{date}}

🛒 *வாங்கிய பொருட்கள்:*
{{items_list}}

💰 *மொத்த தொகை:* ₹{{total_amount}}

🙏 எங்கள் சேவையைப் பயன்படுத்தியதற்கு நன்றி!

📞 *தொடர்பு:* 7010923391
🏪 *KMM FISH TRADERS*` :

      `🐟 *KMM FISH TRADERS* 🐟
🧾 *Bill Confirmation*

👤 Dear *{{customer_name}}*,

📋 *Bill No:* {{bill_no}}
📅 *Date:* {{date}}

🛒 *Items Purchased:*
{{items_list}}

💰 *Total Amount:* ₹{{total_amount}}

🙏 Thank you for your business!

📞 *Contact:* 7010923391
🏪 *KMM FISH TRADERS*`;
  }

  async getPaymentReminderTemplate(language: 'english' | 'tamil'): Promise<string> {
    return language === 'tamil' ? 
      `🐟 *KMM FISH TRADERS* 🐟
⏰ *பணம் செலுத்துதல் நினைவூட்டல்*

👤 அன்புள்ள *{{customer_name}}*,

💰 *நிலுவைத் தொகை:* ₹{{outstanding_amount}}
{{#if days_overdue}}
📅 *தாமதமான நாட்கள்:* {{days_overdue}} நாட்கள்
{{/if}}

தயவுசெய்து உங்கள் பணத்தை விரைவில் செலுத்தவும். உங்கள் ஒத்துழைப்புக்கு நன்றி.

📞 *தொடர்பு:* 7010923391
🏪 *KMM FISH TRADERS*` :

      `🐟 *KMM FISH TRADERS* 🐟
⏰ *Payment Reminder*

👤 Dear *{{customer_name}}*,

💰 *Outstanding Amount:* ₹{{outstanding_amount}}
{{#if days_overdue}}
📅 *Days Overdue:* {{days_overdue}} days
{{/if}}

Kindly settle your payment at the earliest. Thank you for your cooperation.

📞 *Contact:* 7010923391
🏪 *KMM FISH TRADERS*`;
  }

  async getCollectionTemplate(language: 'english' | 'tamil'): Promise<string> {
    return language === 'tamil' ? 
      `🐟 *KMM FISH TRADERS* 🐟
🧾 *பணம் செலுத்துதல் ரசீது*

👤 அன்புள்ள *{{customer_name}}*,

💰 *பெறப்பட்ட தொகை:* ₹{{amount_received}}
💳 *பணம் செலுத்தும் முறை:* {{payment_method}}
🧾 *ரசீது எண்:* {{receipt_no}}
💸 *மீதமுள்ள இருப்பு:* ₹{{remaining_balance}}

✅ பணம் வெற்றிகரமாக பெறப்பட்டது. நன்றி!

📞 *தொடர்பு:* 7010923391
🏪 *KMM FISH TRADERS*` :

      `🐟 *KMM FISH TRADERS* 🐟
🧾 *Payment Receipt*

👤 Dear *{{customer_name}}*,

💰 *Amount Received:* ₹{{amount_received}}
💳 *Payment Method:* {{payment_method}}
🧾 *Receipt No:* {{receipt_no}}
💸 *Remaining Balance:* ₹{{remaining_balance}}

✅ Payment received successfully. Thank you!

📞 *Contact:* 7010923391
🏪 *KMM FISH TRADERS*`;
  }
}

export const mtechWhatsAppService = new MtechWhatsAppService();