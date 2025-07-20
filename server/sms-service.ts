import twilio from 'twilio';
import { Customer, Sale, Collection, Product } from '@shared/schema';

const accountSid = process.env.TWILIO_ACCOUNT_SID;
const authToken = process.env.TWILIO_AUTH_TOKEN;
const twilioPhoneNumber = process.env.TWILIO_PHONE_NUMBER;

if (!accountSid || !authToken || !twilioPhoneNumber) {
  console.warn('Twilio credentials not configured. SMS notifications will be disabled.');
}

const client = accountSid && authToken ? twilio(accountSid, authToken) : null;

interface BillItem {
  product: Product;
  quantity: number;
  price: number;
  total: number;
}

export class SMSService {
  private lastSentTime: Map<string, number> = new Map();
  private readonly MIN_INTERVAL = 5000; // 5 seconds between SMS to same number
  
  // Public method for testing SMS delivery
  async sendTestSMS(to: string, message: string): Promise<boolean> {
    return this.sendSMS(to, message);
  }

  private canSendToNumber(mobile: string): boolean {
    const now = Date.now();
    const lastSent = this.lastSentTime.get(mobile) || 0;
    const timeDiff = now - lastSent;
    
    if (timeDiff < this.MIN_INTERVAL) {
      console.log(`Rate limiting: ${this.MIN_INTERVAL - timeDiff}ms remaining for ${mobile}`);
      return false;
    }
    
    this.lastSentTime.set(mobile, now);
    return true;
  }

  private formatPhoneNumber(mobile: string): string {
    // Remove any non-digit characters
    const digits = mobile.replace(/\D/g, '');
    
    console.log(`Formatting phone number: ${mobile} -> digits: ${digits}`);
    
    // Add country code if not present (assuming India +91)
    if (digits.length === 10) {
      const formatted = `+91${digits}`;
      console.log(`Formatted 10-digit number: ${formatted}`);
      return formatted;
    } else if (digits.length === 12 && digits.startsWith('91')) {
      const formatted = `+${digits}`;
      console.log(`Formatted 12-digit number: ${formatted}`);
      return formatted;
    } else if (digits.length === 13 && digits.startsWith('91')) {
      const formatted = `+${digits.substring(0, 12)}`;
      console.log(`Formatted 13-digit number (truncated): ${formatted}`);
      return formatted;
    }
    
    console.log(`Returning number as-is: ${mobile}`);
    return mobile; // Return as-is if format is unclear
  }

  private async sendSMS(to: string, message: string): Promise<boolean> {
    if (!client) {
      console.log('Twilio not configured. Would send SMS to', to);
      console.log('Message:', message);
      return false;
    }

    const formattedNumber = this.formatPhoneNumber(to);
    
    // Check rate limiting
    if (!this.canSendToNumber(formattedNumber)) {
      console.log(`SMS rate limited for ${formattedNumber}`);
      return false;
    }

    try {
      const messageResponse = await client.messages.create({
        body: message,
        from: twilioPhoneNumber,
        to: formattedNumber
      });
      
      console.log(`SMS sent to ${formattedNumber} - Message SID: ${messageResponse.sid} - Status: ${messageResponse.status}`);
      
      // Check message status after a short delay
      setTimeout(async () => {
        try {
          const message = await client.messages(messageResponse.sid).fetch();
          console.log(`SMS Status Update - ${formattedNumber}: ${message.status} (SID: ${messageResponse.sid})`);
          if (message.status === 'failed' || message.status === 'undelivered') {
            console.error(`SMS delivery failed for ${formattedNumber}: ${message.errorMessage || 'Unknown error'}`);
          }
        } catch (error) {
          console.error(`Failed to check SMS status for ${messageResponse.sid}:`, error);
        }
      }, 5000); // Check status after 5 seconds
      
      // Add small delay to prevent rapid succession
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      return true;
    } catch (error: any) {
      console.error('Failed to send SMS:', error);
      
      // Provide specific error guidance for common Twilio SMS issues
      if (error?.code === 21608) {
        console.error(`Twilio Trial Account: Phone number ${formattedNumber} needs verification`);
      } else if (error?.code === 21614) {
        console.error('Twilio Error: Invalid "To" phone number format');
      } else if (error?.code === 21408) {
        console.error('Twilio Error: Permission denied or account issue');
      } else if (error?.code === 20003) {
        console.error('Twilio Error: Authentication issue - check credentials');
      } else if (error?.code === 21211) {
        console.error('Twilio Error: Invalid "From" phone number');
      }
      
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
      console.log('Customer has no mobile number for SMS notification');
      return false;
    }

    const itemsList = billItems.map(item => {
      const productName = language === 'tamil' ? item.product.tamilName : item.product.englishName;
      return `${productName}: ${item.quantity}kg x Rs${item.price} = Rs${item.total.toFixed(2)}`;
    }).join('\n');

    const message = language === 'tamil' ? 
      `KMM FISH TRADERS
மீன் வியாபாரம் - பில் உறுதிப்படுத்தல்

வாடிக்கையாளர்: ${customer.name}
பில் எண்: ${billNo}
தேதி: ${new Date().toLocaleDateString('ta-IN')}

வாங்கிய பொருட்கள்:
${itemsList}

மொத்தம்: Rs${total.toFixed(2)}

உங்கள் வாங்குதலுக்கு நன்றி!
கேள்விகளுக்கு ${twilioPhoneNumber?.replace('whatsapp:', '') || ''} தொடர்பு கொள்ளவும்.` :

      `KMM FISH TRADERS
Fish Trading - Bill Confirmation

Customer: ${customer.name}
Bill No: ${billNo}
Date: ${new Date().toLocaleDateString()}

Items Purchased:
${itemsList}

Total: Rs${total.toFixed(2)}

Thank you for your purchase!
Contact ${twilioPhoneNumber?.replace('whatsapp:', '') || ''} for queries.`;

    return await this.sendSMS(customer.mobile, message);
  }

  async sendPaymentReminder(
    customer: Customer, 
    outstandingAmount: number,
    daysOverdue: number = 0,
    language: 'english' | 'tamil' = 'english'
  ): Promise<boolean> {
    if (!customer.mobile) {
      console.log('Customer has no mobile number for payment reminder');
      return false;
    }

    const urgencyText = daysOverdue > 30 ? 'URGENT: ' : daysOverdue > 15 ? 'REMINDER: ' : '';

    const message = language === 'tamil' ? 
      `${urgencyText}KMM FISH TRADERS
பணம் செலுத்துதல் நினைவூட்டல்

அன்புள்ள ${customer.name},

உங்கள் நிலுவைத் தொகை: Rs${outstandingAmount.toFixed(2)}
${daysOverdue > 0 ? `${daysOverdue} நாட்கள் தாமதம்` : ''}

தயவுசெய்து விரைவில் பணம் செலுத்தவும்.

தொடர்புக்கு: ${twilioPhoneNumber?.replace('whatsapp:', '') || ''}
நன்றி!` :

      `${urgencyText}KMM FISH TRADERS
Payment Reminder

Dear ${customer.name},

Outstanding Amount: Rs${outstandingAmount.toFixed(2)}
${daysOverdue > 0 ? `${daysOverdue} days overdue` : ''}

Please make payment at your earliest convenience.

Contact: ${twilioPhoneNumber?.replace('whatsapp:', '') || ''}
Thank you!`;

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
      console.log('Customer has no mobile number for payment receipt');
      return false;
    }

    const message = language === 'tamil' ? 
      `KMM FISH TRADERS
பணம் பெறப்பட்டது உறுதிப்படுத்தல்

அன்புள்ள ${customer.name},

பெறப்பட்ட தொகை: Rs${collectionAmount.toFixed(2)}
பணம் செலுத்தும் முறை: ${paymentMethod}
ரசீது எண்: ${receiptNo}
தேதி: ${new Date().toLocaleDateString('ta-IN')}

${remainingBalance > 0 ? 
  `மீதமுள்ள நிலுவை: Rs${remainingBalance.toFixed(2)}` : 
  `அனைத்து நிலுவைகளும் முடிக்கப்பட்டது!`}

பணம் செலுத்தியதற்கு நன்றி!
${twilioPhoneNumber?.replace('whatsapp:', '') || ''}` :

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
${twilioPhoneNumber?.replace('whatsapp:', '') || ''}`;

    return await this.sendSMS(customer.mobile, message);
  }

  async sendBulkPaymentReminders(
    customers: Array<{customer: Customer, amount: number, daysOverdue: number}>,
    language: 'english' | 'tamil' = 'english'
  ): Promise<{success: number, failed: number}> {
    let success = 0;
    let failed = 0;

    console.log(`Sending payment reminders to ${customers.length} customers...`);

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
        console.error(`Failed to send reminder to ${customer.name}:`, error);
        failed++;
      }
    }

    console.log(`Payment reminders sent: ${success} success, ${failed} failed`);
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
விற்பனை தொகை: Rs${totalSales.toFixed(2)}

பணம் வசூல்:
மொத்த வசூல்: ${collectionsCount}
வசூல் தொகை: Rs${totalCollections.toFixed(2)}

மொத்த நிலுவை: Rs${outstandingAmount.toFixed(2)}

வெற்றிகரமான நாள்!` :

      `KMM FISH TRADERS
Daily Business Report

Date: ${new Date().toLocaleDateString()}

Sales:
Total Sales: ${salesCount}
Sales Amount: Rs${totalSales.toFixed(2)}

Collections:
Total Collections: ${collectionsCount}
Collection Amount: Rs${totalCollections.toFixed(2)}

Total Outstanding: Rs${outstandingAmount.toFixed(2)}

Great day!`;

    return await this.sendSMS(adminMobile, message);
  }

  async sendLowStockAlert(
    adminMobile: string,
    lowStockProducts: Array<{product: Product, remainingQty: number}>,
    language: 'english' | 'tamil' = 'english'
  ): Promise<boolean> {
    if (lowStockProducts.length === 0) return false;

    const productList = lowStockProducts.map(item => {
      const productName = language === 'tamil' ? item.product.tamilName : item.product.englishName;
      return `${productName}: ${item.remainingQty}kg`;
    }).join('\n');

    const message = language === 'tamil' ? 
      `KMM FISH TRADERS
குறைந்த பொருள் எச்சரிக்கை

பின்வரும் பொருட்களின் இருப்பு குறைவு:

${productList}

புதிய பொருட்களை வாங்கவும்.` :

      `KMM FISH TRADERS
Low Stock Alert

Following products are running low:

${productList}

Please restock soon.`;

    return await this.sendSMS(adminMobile, message);
  }
}

export const smsService = new SMSService();