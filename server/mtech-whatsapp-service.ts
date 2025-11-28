import axios from 'axios';
import { templateStorage } from './template-storage';
import { Customer } from '@shared/schema';
import { WhatsAppProvider } from "./whatsapp-manager";

interface BillItem {
  product: any;
  quantity: number;
  price: number;
  total: number;
}

// Rate limiting to prevent message blocking
const lastMessageTime = new Map<string, number>();
const MESSAGE_INTERVAL = 5000; // 5 seconds between messages to same number

export class MTechWhatsAppService implements WhatsAppProvider {
  constructor(
    private instanceId: string,
    private accessToken: string,
    private apiUrl: string = 'https://wa.mtechlivedemo.com/api/send'
  ) {}

  private isConfigured(): boolean {
    const configured = !!(this.instanceId && this.accessToken);
    if (!configured) {
      console.log('MTech WhatsApp configuration check:', {
        hasInstanceId: !!this.instanceId,
        hasAccessToken: !!this.accessToken,
        apiUrl: this.apiUrl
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

  private async sendWhatsApp(to: string, message: string, mediaUrl?: string, filename?: string): Promise<boolean> {
    if (!this.isConfigured()) {
      console.log('MTech WhatsApp not configured. Would send message to', to);
      return false;
    }

    const formattedNumber = this.formatPhoneNumber(to);
    
    try {
      await this.checkRateLimit(formattedNumber);
      
      console.log(`MTech WhatsApp - Sending message to ${formattedNumber}`);
      console.log(`MTech WhatsApp - Message preview: ${message.substring(0, 100)}...`);

      const payload: any = {
        number: formattedNumber,
        type: mediaUrl ? "media" : "text",
        message: message,
        instance_id: this.instanceId,
        access_token: this.accessToken
      };

      if (mediaUrl) {
        payload.media_url = mediaUrl;
        if (filename) {
          payload.filename = filename;
        }
      }

      console.log('MTech WhatsApp - Payload:', {
        ...payload,
        access_token: '[HIDDEN]'
      });

      const response = await axios.post(this.apiUrl, payload, {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Accept': 'application/json; charset=utf-8'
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
    todayCollections: number = 0,
    shop?: any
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

    // Get template from storage and process variables
    const template = templateStorage.getTemplate('bill_confirmation', language);
    const shopPhone = shop?.phone ? shop.phone.split(',')[0].trim() : '9994646156';
    const whatsappMessage = templateStorage.processTemplate(template, {
      customer_name: customer.name,
      bill_no: billNo,
      date: todayDate,
      items_list: itemsList,
      total_amount: total.toFixed(2),
      previous_balance: previousBalance.toFixed(2),
      current_balance: finalOutstandingBalance.toFixed(2),
      balance_after_purchase: balanceAfterPurchase.toFixed(2),
      today_collections: todayCollections.toFixed(2),
      final_outstanding_balance: finalOutstandingBalance.toFixed(2),
      shop_name: shop?.name || 'Fish Trading',
      shop_phone: shopPhone,
      shop_address: shop?.address || ''
    });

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
    to: string,
    collectionData: any,
    language: string = 'tamil'
  ): Promise<boolean> {
    if (!to) {
      console.log('Customer has no mobile number for MTech WhatsApp collection confirmation');
      return false;
    }

    const template = templateStorage.getTemplate('collection_confirmation', language as 'tamil' | 'english');
    const whatsappMessage = templateStorage.processTemplate(template, {
      customer_name: collectionData.customer?.name || collectionData.customer?.englishName || 'Customer',
      amount: collectionData.amount?.toFixed(2) || '0.00',
      payment_type: collectionData.paymentType || 'Cash',
      date: new Date().toLocaleDateString('en-GB'),
      remaining_balance: collectionData.remainingBalance?.toFixed(2) || '0.00',
      receipt_no: collectionData.receiptNo || ''
    });

    return await this.sendWhatsApp(to, whatsappMessage);
  }

  async sendBillNotification(
    to: string,
    billData: any,
    language: string = 'tamil'
  ): Promise<boolean> {
    if (!to) {
      console.log('Customer has no mobile number for MTech WhatsApp bill notification');
      return false;
    }

    // Build items list from billItems
    const itemsList = billData.billItems?.map((item: any, index: number) => {
      const productName = language === 'tamil' 
        ? (item.product?.tamilName || item.product?.englishName || 'Product')
        : (item.product?.englishName || item.product?.tamilName || 'Product');
      return `${index + 1}. ${productName} - ${item.quantity} ${item.product?.unit || 'kg'} @ ₹${item.price?.toFixed(2)} = ₹${item.total?.toFixed(2)}`;
    }).join('\n') || '';

    // Calculate current balance (previous balance + bill total - collections)
    const previousBalance = billData.previousBalance || 0;
    const billTotal = billData.total || 0;
    const totalCollected = billData.totalCollected || 0;
    const currentBalance = previousBalance + billTotal - totalCollected;

    const template = templateStorage.getTemplate('bill_confirmation', language as 'tamil' | 'english');
    const whatsappMessage = templateStorage.processTemplate(template, {
      customer_name: billData.customer?.name || billData.customer?.englishName || 'Customer',
      bill_no: billData.billNo || 'N/A',
      date: new Date().toLocaleDateString('en-GB'),
      items_list: itemsList,
      total_amount: billTotal.toFixed(2),
      previous_balance: previousBalance.toFixed(2),
      current_balance: currentBalance.toFixed(2),
      today_collections: totalCollected.toFixed(2)
    });

    return await this.sendWhatsApp(to, whatsappMessage);
  }

  async sendPaymentReminder(
    to: string,
    customerName: string,
    customerEnglishName: string,
    placeEnglishName: string,
    outstandingAmount: number,
    language: string = 'tamil'
  ): Promise<boolean> {
    if (!to) {
      console.log('Customer has no mobile number for MTech WhatsApp payment reminder');
      return false;
    }

    const template = templateStorage.getTemplate('payment_reminder', language as 'tamil' | 'english');
    const whatsappMessage = templateStorage.processTemplate(template, {
      customer_name: customerName,
      customer_english_name: customerEnglishName,
      place_english_name: placeEnglishName,
      outstanding_amount: outstandingAmount.toFixed(2),
      date: new Date().toLocaleDateString('en-GB')
    });

    return await this.sendWhatsApp(to, whatsappMessage);
  }

  async testConnection(): Promise<{ success: boolean; message: string }> {
    try {
      if (!this.isConfigured()) {
        return { success: false, message: 'MTech WhatsApp API not configured' };
      }

      // Test with a simple API call (we'll use a minimal message to test)
      const testPayload = {
        number: '919999999999', // Test number
        type: 'text',
        message: 'API Test',
        instance_id: this.instanceId,
        access_token: this.accessToken
      };

      const response = await axios.post(this.apiUrl, testPayload, {
        headers: { 'Content-Type': 'application/json' },
        timeout: 10000
      });

      if (response.status === 200) {
        return { success: true, message: 'MTech WhatsApp API connection successful' };
      } else {
        return { success: false, message: `MTech API returned status: ${response.status}` };
      }
    } catch (error: any) {
      console.error('MTech connection test error:', error);
      return { 
        success: false, 
        message: error.response?.data?.message || error.message || 'Connection test failed'
      };
    }
  }

  async sendCollectionConfirmationLegacy(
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

  async sendTest(mobile: string, message: string = "Hello! This is a test message from KMM Fish Trading System."): Promise<boolean> {
    console.log(`MTech WhatsApp - Sending test message to ${mobile}`);
    return await this.sendWhatsApp(mobile, message);
  }

  // Generic message sending method
  async sendMessage(mobile: string, message: string): Promise<boolean> {
    console.log(`MTech WhatsApp - Sending message to ${mobile}`);
    return await this.sendWhatsApp(mobile, message);
  }

  // Send media message with PDF or image
  async sendMediaMessage(mobile: string, message: string, mediaUrl: string, filename?: string): Promise<boolean> {
    console.log(`MTech WhatsApp - Sending media message to ${mobile} with URL: ${mediaUrl}`);
    return await this.sendWhatsApp(mobile, message, mediaUrl, filename);
  }

  // Send supplier bill with PDF
  async sendSupplierBillWithPdf(
    supplierMobile: string,
    supplierName: string,
    billNumber: string,
    pdfUrl: string,
    netAmount: number
  ): Promise<boolean> {
    if (!supplierMobile) {
      console.log('Supplier has no mobile number for WhatsApp bill PDF');
      return false;
    }

    console.log(`Sending supplier bill PDF to ${supplierName} (${supplierMobile}) for bill ${billNumber}`);

    const message = `🐟 *KMM FISH TRADERS* 🐟\n📋 *Supplier Bill*\n\n👤 Dear *${supplierName}*,\n\n📄 *Bill No:* ${billNumber}\n📅 *Date:* ${new Date().toLocaleDateString('en-GB')}\n💰 *Net Amount:* ₹${netAmount.toFixed(2)}\n\n📎 Please find your bill attached.\n\n🙏 Thank you for your business!\n\n📞 *Contact:* 9994646156, 7358337470\n🏪 *KMM FISH TRADERS*`;

    return await this.sendWhatsApp(supplierMobile, message, pdfUrl, `supplier_bill_${billNumber}.pdf`);
  }
}

// Legacy export for backward compatibility - uses environment variables only (no hardcoded defaults)
// New code should use whatsAppManager instead
export const mtechWhatsAppService = new MTechWhatsAppService(
  process.env.MTECH_INSTANCE_ID || '',
  process.env.MTECH_ACCESS_TOKEN || '',
  process.env.MTECH_API_URL || 'https://wa.mtechlivedemo.com/api/send'
);