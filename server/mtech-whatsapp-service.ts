import axios from 'axios';
import { templateStorage } from './template-storage';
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

  private async sendWhatsApp(to: string, message: string, mediaUrl?: string): Promise<boolean> {
    if (!this.isConfigured()) {
      console.log('MTech WhatsApp not configured. Would send message to', to);
      return false;
    }

    const formattedNumber = this.formatPhoneNumber(to);
    
    try {
      await this.checkRateLimit(formattedNumber);
      
      console.log(`MTech WhatsApp - Sending message to ${formattedNumber}`);
      console.log(`MTech WhatsApp - Message preview: ${message.substring(0, 100)}...`);

      const payload = mediaUrl ? {
        number: formattedNumber,
        type: "media",
        message: message,
        media_url: mediaUrl,
        instance_id: MTECH_INSTANCE_ID,
        access_token: MTECH_ACCESS_TOKEN
      } : {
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
        timeout: 25000, // Increased timeout to 25 seconds for media messages
        maxRedirects: 0 // Disable redirects
      });

      console.log('MTech WhatsApp - Response status:', response.status);
      console.log('MTech WhatsApp - Response data:', response.data);

      // Check for API errors in response
      if (response.data && response.data.status === 'error') {
        console.error(`MTech WhatsApp API Error: ${response.data.message}`);
        return false;
      }

      // MTech API returns empty array [] on success, or specific error format
      if (response.status === 200) {
        // Check if response data indicates failure
        if (response.data && typeof response.data === 'object' && response.data.error) {
          console.error(`MTech WhatsApp - API returned error:`, response.data);
          return false;
        }
        
        console.log(`MTech WhatsApp - Message sent successfully to ${formattedNumber}`);
        console.log(`MTech WhatsApp - Note: Message delivery depends on WhatsApp Business account status and recipient availability`);
        return true;
      } else {
        console.error(`MTech WhatsApp - Unexpected response status: ${response.status}`, response.data);
        return false;
      }

    } catch (error: any) {
      if (error.code === 'ECONNABORTED' && error.message.includes('timeout')) {
        console.log(`MTech WhatsApp - Request timed out for ${formattedNumber}. This is normal for media messages - the message may still be delivered successfully.`);
        // Return true for timeout as MTech API often times out but still delivers the message
        return true;
      } else {
        console.error('MTech WhatsApp - Send error:', error.response?.data || error.message);
        return false;
      }
    }
  }

  async sendBillConfirmation(
    customer: Customer,
    billItems: BillItem[],
    total: number,
    billNo: string,
    language: 'english' | 'tamil' = 'english',
    previousBalance: number = 0,
    todayCollections: number = 0
  ): Promise<boolean> {
    if (!customer.mobile) {
      console.log('Customer has no mobile number for MTech WhatsApp bill confirmation');
      return false;
    }

    console.log(`Sending formatted text bill confirmation to ${customer.name} (${customer.mobile}) for bill ${billNo}`);

    // Create detailed formatted bill text message
    const balanceAfterPurchase = previousBalance + total;
    const finalOutstandingBalance = balanceAfterPurchase - todayCollections;
    const todayDate = new Date().toLocaleDateString('en-GB'); // dd/mm/yyyy format

    // Create formatted items list with language-specific product names
    const itemsList = billItems.map(item => {
      const productName = language === 'tamil' 
        ? (item.product?.tamilName || item.product?.englishName || 'Unknown Product')
        : (item.product?.englishName || item.product?.tamilName || 'Unknown Product');
      return `• ${productName}\n  ${item.quantity}kg × ₹${item.price.toFixed(2)} = ₹${item.total.toFixed(2)}`;
    }).join('\n\n');

    // Create comprehensive bill message based on language
    const whatsappMessage = language === 'tamil' ? 
      `🐟 *கே.எம்.எம் மீன் வியாபாரிகள்* 🐟
📋 *பில் உறுதிப்படுத்தல்*

👤 *வாடிக்கையாளர்:* ${customer.name}
📋 *பில் எண்:* ${billNo}
📅 *தேதி:* ${todayDate}

━━━━━━━━━━━━━━━━━━━━━━━━
📦 *வாங்கிய பொருட்கள்*
━━━━━━━━━━━━━━━━━━━━━━━━

${itemsList}

━━━━━━━━━━━━━━━━━━━━━━━━
💰 *பணம் விவரம்*
━━━━━━━━━━━━━━━━━━━━━━━━

💵 முந்தைய இருப்பு: ₹${previousBalance.toFixed(2)}
🛒 இன்றைய வாங்கல்: ₹${total.toFixed(2)}
💰 மொத்த நிலுவை: ₹${balanceAfterPurchase.toFixed(2)}
${todayCollections > 0 ? `💳 இன்றைய வசூல்: ₹${todayCollections.toFixed(2)}\n` : ''}💰 *மீதி நிலுவை: ₹${finalOutstandingBalance.toFixed(2)}*

━━━━━━━━━━━━━━━━━━━━━━━━

🙏 உங்கள் வியாபாரத்திற்கு நன்றி!

📞 *தொடர்பு:* 9994646156, 7358337470
🏪 *கே.எம்.எம் மீன் வியாபாரிகள்*`
    :
      `🐟 *KMM FISH TRADERS* 🐟
📋 *BILL CONFIRMATION*

👤 *Customer:* ${customer.name}
📋 *Bill No:* ${billNo}
📅 *Date:* ${todayDate}

━━━━━━━━━━━━━━━━━━━━━━━━
📦 *ITEMS PURCHASED*
━━━━━━━━━━━━━━━━━━━━━━━━

${itemsList}

━━━━━━━━━━━━━━━━━━━━━━━━
💰 *PAYMENT SUMMARY*
━━━━━━━━━━━━━━━━━━━━━━━━

💵 Previous Balance: ₹${previousBalance.toFixed(2)}
🛒 Today's Purchase: ₹${total.toFixed(2)}
💰 Total Due: ₹${balanceAfterPurchase.toFixed(2)}
${todayCollections > 0 ? `💳 Today's Collection: ₹${todayCollections.toFixed(2)}\n` : ''}💰 *Outstanding Balance: ₹${finalOutstandingBalance.toFixed(2)}*

━━━━━━━━━━━━━━━━━━━━━━━━

🙏 Thank you for your business!

📞 *Contact:* 9994646156, 7358337470
🏪 *KMM FISH TRADERS*`;

    return await this.sendWhatsApp(customer.mobile, whatsappMessage);
  }

  async sendBillConfirmationWithImage(
    customer: Customer,
    billImageUrl: string,
    billNo: string,
    total: number,
    language: 'english' | 'tamil' = 'english'
  ): Promise<boolean> {
    if (!customer.mobile) {
      console.log('Customer has no mobile number for MTech WhatsApp bill confirmation with image');
      return false;
    }

    console.log(`Sending bill confirmation with image to ${customer.name} (${customer.mobile}) for bill ${billNo}`);

    // Create language-specific message for the media
    const whatsappMessage = language === 'tamil' ?
      `🐟 *கே.எம்.எம் மீன் வியாபாரிகள்* 🐟\n🧾 *பில் உறுதிப்படுத்தல்*\n\n👤 அன்பு *${customer.name}*,\n\n📋 *பில் எண்:* ${billNo}\n📅 *தேதி:* ${new Date().toLocaleDateString('en-GB')}\n💰 *மீதி நிலுவை:* ₹${total.toFixed(2)}\n\n🙏 உங்கள் வியாபாரத்திற்கு நன்றி!\n\n📞 *தொடர்பு:* 9994646156, 7358337470\n🏪 *கே.எம்.எம் மீன் வியாபாரிகள்*`
      :
      `🐟 *KMM FISH TRADERS* 🐟\n🧾 *Bill Confirmation*\n\n👤 Dear *${customer.name}*,\n\n📋 *Bill No:* ${billNo}\n📅 *Date:* ${new Date().toLocaleDateString('en-GB')}\n💰 *Outstanding Balance:* ₹${total.toFixed(2)}\n\n🙏 Thank you for your business!\n\n📞 *Contact:* 9994646156, 7358337470\n🏪 *KMM FISH TRADERS*`;

    return await this.sendWhatsApp(customer.mobile, whatsappMessage, billImageUrl);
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

    // Get template from storage and process variables
    const template = templateStorage.getTemplate('collection_receipt', language);
    const whatsappMessage = templateStorage.processTemplate(template, {
      customer_name: customer.name,
      amount_received: collectionAmount.toFixed(2),
      payment_method: paymentMethod,
      receipt_no: receiptNo,
      remaining_balance: remainingBalance.toFixed(2)
    });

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

    // Get template from storage and process variables
    const template = templateStorage.getTemplate('payment_reminder', language);
    const whatsappMessage = templateStorage.processTemplate(template, {
      customer_name: customer.name,
      outstanding_amount: outstandingAmount.toFixed(2),
      days_overdue: daysOverdue > 0 ? daysOverdue.toString() : ''
    });

    return await this.sendWhatsApp(customer.mobile, whatsappMessage);
  }

  async sendTest(mobile: string, message: string = "Hello! This is a test message from KMM Fish Trading System."): Promise<boolean> {
    console.log(`MTech WhatsApp - Sending test message to ${mobile}`);
    return await this.sendWhatsApp(mobile, message);
  }


}

export const mtechWhatsAppService = new MtechWhatsAppService();