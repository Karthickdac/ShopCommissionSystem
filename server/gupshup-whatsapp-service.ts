import axios from 'axios';
import { WhatsAppProvider } from './whatsapp-manager';
import { templateStorage } from './template-storage';

export class GupshupWhatsAppService implements WhatsAppProvider {
  private readonly baseUrl = 'https://api.gupshup.io/sm/api/v1';
  
  constructor(
    private apiKey: string,
    private appName: string,
    private source: string,
    private wabaId?: string,
    private bmId?: string
  ) {}

  private isConfigured(): boolean {
    const configured = !!(this.apiKey && this.appName && this.source);
    if (!configured) {
      console.log('Gupshup WhatsApp configuration check:', {
        hasApiKey: !!this.apiKey,
        hasAppName: !!this.appName,
        hasSource: !!this.source
      });
    }
    return configured;
  }

  private formatPhoneNumber(mobile: string): string {
    // Remove any non-digit characters
    const digits = mobile.replace(/\D/g, '');
    
    console.log(`Gupshup WhatsApp - Formatting phone number: ${mobile} -> digits: ${digits}`);
    
    // For Gupshup API, we need international format with country code
    if (digits.length === 10) {
      const formatted = `91${digits}`;
      console.log(`Gupshup WhatsApp - Formatted 10-digit to international: ${formatted}`);
      return formatted;
    } else if (digits.length === 12 && digits.startsWith('91')) {
      console.log(`Gupshup WhatsApp - Already in international format: ${digits}`);
      return digits;
    } else if (digits.length === 11 && digits.startsWith('91')) {
      const formatted = `91${digits.substring(2)}`;
      console.log(`Gupshup WhatsApp - Fixed 11-digit to 12-digit: ${formatted}`);
      return formatted;
    }
    
    console.log(`Gupshup WhatsApp - Using number as-is: ${digits}`);
    return digits;
  }

  async sendMessage(to: string, message: string): Promise<boolean> {
    if (!this.isConfigured()) {
      console.log('Gupshup WhatsApp not configured. Would send message to', to);
      return false;
    }

    const formattedNumber = this.formatPhoneNumber(to);
    
    try {
      console.log(`Gupshup WhatsApp - Sending message to ${formattedNumber}`);
      console.log(`Gupshup WhatsApp - Message preview: ${message.substring(0, 100)}...`);

      const response = await axios.post(
        `${this.baseUrl}/msg`,
        new URLSearchParams({
          channel: 'whatsapp',
          source: this.source,
          destination: formattedNumber,
          message: JSON.stringify({
            type: 'text',
            text: message
          }),
          'src.name': this.appName
        }),
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'apikey': this.apiKey
          },
          timeout: 15000
        }
      );

      console.log('Gupshup WhatsApp - Response status:', response.status);
      console.log('Gupshup WhatsApp - Response data:', response.data);

      if (response.status === 202 && response.data.status === 'submitted') {
        console.log(`Gupshup WhatsApp - Message sent successfully to ${formattedNumber}`);
        return true;
      } else {
        console.error(`Gupshup WhatsApp - Unexpected response:`, response.data);
        return false;
      }

    } catch (error: any) {
      console.error('Gupshup WhatsApp - Send error:', error.response?.data || error.message);
      return false;
    }
  }

  async sendBillNotification(to: string, billData: any, language: string = 'tamil'): Promise<boolean> {
    if (!to) {
      console.log('Customer has no mobile number for Gupshup WhatsApp bill notification');
      return false;
    }

    const template = templateStorage.getTemplate('bill_confirmation', language as 'tamil' | 'english');
    const whatsappMessage = templateStorage.processTemplate(template, {
      customer_name: billData.customerName || 'Customer',
      bill_no: billData.billNo || 'N/A',
      date: new Date().toLocaleDateString('en-GB'),
      total_amount: billData.total?.toFixed(2) || '0.00',
      current_balance: billData.currentBalance?.toFixed(2) || '0.00'
    });

    return await this.sendMessage(to, whatsappMessage);
  }

  async sendCollectionConfirmation(to: string, collectionData: any, language: string = 'tamil'): Promise<boolean> {
    if (!to) {
      console.log('Customer has no mobile number for Gupshup WhatsApp collection confirmation');
      return false;
    }

    const template = templateStorage.getTemplate('collection_confirmation', language as 'tamil' | 'english');
    const whatsappMessage = templateStorage.processTemplate(template, {
      customer_name: collectionData.customerName || 'Customer',
      amount: collectionData.amount?.toFixed(2) || '0.00',
      payment_type: collectionData.paymentType || 'Cash',
      date: new Date().toLocaleDateString('en-GB'),
      remaining_balance: collectionData.remainingBalance?.toFixed(2) || '0.00'
    });

    return await this.sendMessage(to, whatsappMessage);
  }

  async testConnection(): Promise<{ success: boolean; message: string }> {
    try {
      if (!this.isConfigured()) {
        return { success: false, message: 'Gupshup WhatsApp API not configured' };
      }

      // Test with a simple API call to check account status
      const response = await axios.get(
        `${this.baseUrl}/users/${this.source}`,
        {
          headers: {
            'apikey': this.apiKey
          },
          timeout: 10000
        }
      );

      if (response.status === 200 && response.data.status === 'enabled') {
        return { success: true, message: 'Gupshup WhatsApp API connection successful' };
      } else {
        return { success: false, message: `Gupshup API response: ${response.data.status || 'Unknown status'}` };
      }
    } catch (error: any) {
      console.error('Gupshup connection test error:', error);
      return { 
        success: false, 
        message: error.response?.data?.message || error.message || 'Connection test failed'
      };
    }
  }
}

export const gupshupWhatsAppService = new GupshupWhatsAppService(
  process.env.GUPSHUP_API_KEY || '',
  process.env.GUPSHUP_APP_NAME || '',
  process.env.GUPSHUP_SOURCE || ''
);