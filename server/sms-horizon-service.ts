import axios from 'axios';
import { Customer } from '@shared/schema';

const SMS_HORIZON_USERNAME = process.env.SMS_HORIZON_USERNAME;
const SMS_HORIZON_API_KEY = process.env.SMS_HORIZON_API_KEY;
const SMS_HORIZON_SENDER_ID = process.env.SMS_HORIZON_SENDER_ID;

interface BillItem {
  product: any;
  quantity: number;
  price: number;
  total: number;
}

export class SMSHorizonService {
  private isConfigured(): boolean {
    return !!(SMS_HORIZON_USERNAME && SMS_HORIZON_API_KEY && SMS_HORIZON_SENDER_ID);
  }

  private formatPhoneNumber(mobile: string): string {
    // Remove any non-digit characters
    const digits = mobile.replace(/\D/g, '');
    
    console.log(`SMS Horizon - Formatting phone number: ${mobile} -> digits: ${digits}`);
    
    // For SMS Horizon, we need 10-digit number without country code or 12-digit with country code
    if (digits.length === 10) {
      console.log(`SMS Horizon - Formatted 10-digit number: ${digits}`);
      return digits; // SMS Horizon accepts 10-digit format
    } else if (digits.length === 12 && digits.startsWith('91')) {
      const tenDigit = digits.substring(2);
      console.log(`SMS Horizon - Formatted 12-digit to 10-digit: ${tenDigit}`);
      return tenDigit;
    } else if (digits.length === 11 && digits.startsWith('91')) {
      const tenDigit = digits.substring(1);
      console.log(`SMS Horizon - Formatted 11-digit to 10-digit: ${tenDigit}`);
      return tenDigit;
    }
    
    console.log(`SMS Horizon - Returning number as-is: ${mobile}`);
    return digits; // Return as-is if format is unclear
  }

  private async sendSMS(to: string, message: string): Promise<boolean> {
    if (!this.isConfigured()) {
      console.log('SMS Horizon not configured. Would send SMS to', to);
      console.log('Message:', message);
      return false;
    }

    try {
      const formattedNumber = this.formatPhoneNumber(to);
      
      // SMS Horizon HTTP API endpoint
      const apiUrl = 'https://www.smshorizon.in/api/sendsms.php';
      
      const params = {
        user: SMS_HORIZON_USERNAME,
        apikey: SMS_HORIZON_API_KEY,
        senderid: SMS_HORIZON_SENDER_ID,
        message: message,
        mobile: formattedNumber,
        response: 'json'
      };

      const response = await axios.get(apiUrl, { params });
      
      console.log(`SMS Horizon sent to ${formattedNumber} - Response:`, response.data);
      
      // SMS Horizon success response format: {"status":"success","message":"SMS sent successfully"}
      if (response.data && response.data.status === 'success') {
        return true;
      } else {
        console.error('SMS Horizon error response:', response.data);
        return false;
      }
    } catch (error: any) {
      console.error('Failed to send SMS via SMS Horizon:', error.response?.data || error.message);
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
      console.log('Customer has no mobile number for SMS Horizon sale notification');
      return false;
    }

    const itemsList = billItems.map(item => 
      `${item.product.tamilName || item.product.name} - ${item.quantity}kg @ Rs${item.price.toFixed(2)}`
    ).join('\n');

    const message = language === 'tamil' ? 
      `KMM FISH TRADERS
விற்பனை உறுதிப்படுத்தல்

வாடிக்கையாளர்: ${customer.name}
பில் எண்: ${billNo}
தேதி: ${new Date().toLocaleDateString('ta-IN')}

வாங்கிய பொருட்கள்:
${itemsList}

மொத்தம்: Rs${total.toFixed(2)}

வாங்குதலுக்கு நன்றி!
${SMS_HORIZON_SENDER_ID || 'KMFISH'}` :

      `KMM FISH TRADERS
Sale Confirmation

Customer: ${customer.name}
Bill No: ${billNo}
Date: ${new Date().toLocaleDateString()}

Items Purchased:
${itemsList}

Total: Rs${total.toFixed(2)}

Thank you for your purchase!
${SMS_HORIZON_SENDER_ID || 'KMFISH'}`;

    return await this.sendSMS(customer.mobile, message);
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
      console.log('Customer has no mobile number for SMS Horizon payment receipt');
      return false;
    }

    const message = language === 'tamil' ? 
      `KMM FISH TRADERS
பணம் செலுத்துதல் உறுதிப்படுத்தல்

அன்புள்ள ${customer.name},

பெறப்பட்ட தொகை: Rs${collectionAmount.toFixed(2)}
பணம் செலுத்தும் முறை: ${paymentMethod}
ரசீது எண்: ${receiptNo}
தேதி: ${new Date().toLocaleDateString('ta-IN')}

${remainingBalance > 0 ? 
  `மீதமுள்ள நிலுவை: Rs${remainingBalance.toFixed(2)}` : 
  `அனைத்து நிலுவைகளும் முடிக்கப்பட்டது!`}

பணம் செலுத்தியதற்கு நன்றி!
KMM FISH TRADERS` :

      `KMM FISH TRADERS
Payment Received Confirmation

Dear ${customer.name},

Amount Received: Rs${collectionAmount.toFixed(2)}
Payment Method: ${paymentMethod}
Receipt No: ${receiptNo}
Date: ${new Date().toLocaleDateString()}

${remainingBalance > 0 ? 
  `Remaining Balance: Rs${remainingBalance.toFixed(2)}` : 
  `All dues cleared!`}

Thank you for the payment!
KMM FISH TRADERS`;

    return await this.sendSMS(customer.mobile, message);
  }

  async sendPaymentReminder(
    customer: Customer,
    outstandingAmount: number,
    daysOverdue: number = 0,
    language: 'english' | 'tamil' = 'english'
  ): Promise<boolean> {
    if (!customer.mobile) {
      console.log('Customer has no mobile number for SMS Horizon payment reminder');
      return false;
    }

    const message = language === 'tamil' ? 
      `KMM FISH TRADERS
பணம் செலுத்துதல் நினைவூட்டல்

அன்புள்ள ${customer.name},

உங்கள் நிலுவைத் தொகை: Rs${outstandingAmount.toFixed(2)}
${daysOverdue > 0 ? `${daysOverdue} நாட்கள் காலாவதியாகியுள்ளது` : ''}

தயவுசெய்து விரைவில் பணம் செலுத்தவும்.

நன்றி,
KMM FISH TRADERS` :

      `KMM FISH TRADERS
Payment Reminder

Dear ${customer.name},

Your outstanding amount: Rs${outstandingAmount.toFixed(2)}
${daysOverdue > 0 ? `Overdue by ${daysOverdue} days` : ''}

Please make payment at your earliest convenience.

Thank you,
KMM FISH TRADERS`;

    return await this.sendSMS(customer.mobile, message);
  }

  async sendBulkPaymentReminders(
    customers: Array<{customer: Customer, amount: number, daysOverdue: number}>,
    language: 'english' | 'tamil' = 'english'
  ): Promise<{success: number, failed: number}> {
    let success = 0;
    let failed = 0;

    console.log(`SMS Horizon - Sending payment reminders to ${customers.length} customers...`);

    for (const {customer, amount, daysOverdue} of customers) {
      try {
        const sent = await this.sendPaymentReminder(customer, amount, daysOverdue, language);
        if (sent) {
          success++;
        } else {
          failed++;
        }
        
        // Add delay to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 2000));
      } catch (error) {
        console.error(`SMS Horizon - Failed to send reminder to ${customer.name}:`, error);
        failed++;
      }
    }

    console.log(`SMS Horizon payment reminders sent: ${success} success, ${failed} failed`);
    return {success, failed};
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
    const message = language === 'tamil' ? 
      `KMM FISH TRADERS
இன்றைய வியாபார அறிக்கை

தேதி: ${new Date().toLocaleDateString('ta-IN')}

விற்பனை:
மொத்த விற்பனை: ${salesCount}
மொத்த தொகை: Rs${totalSales.toFixed(2)}

வசூல்:
மொத்த வசூல்: ${collectionsCount}
மொத்த தொகை: Rs${totalCollections.toFixed(2)}

நிலுவை:
மொத்த நிலுவை: Rs${outstandingAmount.toFixed(2)}

KMM FISH TRADERS` :

      `KMM FISH TRADERS
Daily Business Report

Date: ${new Date().toLocaleDateString()}

Sales:
Total Sales: ${salesCount}
Total Amount: Rs${totalSales.toFixed(2)}

Collections:
Total Collections: ${collectionsCount}
Total Amount: Rs${totalCollections.toFixed(2)}

Outstanding:
Total Outstanding: Rs${outstandingAmount.toFixed(2)}

KMM FISH TRADERS`;

    return await this.sendSMS(adminMobile, message);
  }

  // Public method for testing SMS delivery
  async sendTestSMS(to: string, message: string): Promise<boolean> {
    return this.sendSMS(to, message);
  }
}

export const smsHorizonService = new SMSHorizonService();