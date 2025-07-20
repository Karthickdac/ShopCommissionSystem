import twilio from 'twilio';
import { Customer, Sale, Collection, Product } from '@shared/schema';

const accountSid = process.env.TWILIO_ACCOUNT_SID;
const authToken = process.env.TWILIO_AUTH_TOKEN;
const twilioPhoneNumber = process.env.TWILIO_PHONE_NUMBER;

if (!accountSid || !authToken || !twilioPhoneNumber) {
  console.warn('Twilio credentials not configured. WhatsApp notifications will be disabled.');
}

const client = accountSid && authToken ? twilio(accountSid, authToken) : null;

interface BillItem {
  product: Product;
  quantity: number;
  price: number;
  total: number;
}

export class WhatsAppService {
  private formatPhoneNumber(mobile: string): string {
    // Remove any non-digit characters
    const digits = mobile.replace(/\D/g, '');
    
    // Add country code if not present (assuming India +91)
    if (digits.length === 10) {
      return `+91${digits}`;
    } else if (digits.length === 12 && digits.startsWith('91')) {
      return `+${digits}`;
    }
    
    return mobile; // Return as-is if format is unclear
  }

  private async sendWhatsAppMessage(to: string, message: string): Promise<boolean> {
    if (!client) {
      console.log('Twilio not configured. Would send WhatsApp message to', to);
      console.log('Message:', message);
      return false;
    }

    try {
      const formattedNumber = this.formatPhoneNumber(to);
      
      await client.messages.create({
        body: message,
        from: `whatsapp:${twilioPhoneNumber}`,
        to: `whatsapp:${formattedNumber}`
      });
      
      console.log(`WhatsApp message sent to ${formattedNumber}`);
      return true;
    } catch (error: any) {
      console.error('Failed to send WhatsApp message:', error);
      
      // Provide specific error guidance for common Twilio WhatsApp issues
      if (error?.code === 63007) {
        console.error('Twilio WhatsApp Channel Error: The phone number is not configured for WhatsApp.');
        console.error('Please ensure:');
        console.error('1. Your Twilio phone number is WhatsApp-enabled');
        console.error('2. For sandbox: Use the sandbox number format');
        console.error('3. For production: Verify your WhatsApp Business account');
      } else if (error?.code === 21614) {
        console.error('Twilio Error: Invalid "To" phone number format');
      } else if (error?.code === 21408) {
        console.error('Twilio Error: Permission denied or account issue');
      }
      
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
      console.log('Customer has no mobile number for WhatsApp notification');
      return false;
    }

    const itemsList = billItems.map(item => {
      const productName = language === 'tamil' ? item.product.tamilName : item.product.englishName;
      return `${productName}: ${item.quantity} kg × ₹${item.price} = ₹${item.total.toFixed(2)}`;
    }).join('\n');

    const message = language === 'tamil' ? 
      `🐟 *மீன் வியாபாரம் - பில் உறுதிப்படுத்தல்*

வாடிக்கையாளர்: ${customer.name}
பில் எண்: ${billNo}
தேதி: ${new Date().toLocaleDateString('ta-IN')}

*வாங்கிய பொருட்கள்:*
${itemsList}

*மொத்தம்: ₹${total.toFixed(2)}*

உங்கள் வாங்குதலுக்கு நன்றி! 🙏

கேள்விகளுக்கு தொடர்பு கொள்ளவும்.` :

      `🐟 *Fish Trading - Bill Confirmation*

Customer: ${customer.name}
Bill No: ${billNo}
Date: ${new Date().toLocaleDateString()}

*Items Purchased:*
${itemsList}

*Total: ₹${total.toFixed(2)}*

Thank you for your purchase! 🙏

Contact us for any queries.`;

    return await this.sendWhatsAppMessage(customer.mobile, message);
  }

  async sendPaymentReminder(
    customer: Customer, 
    outstandingAmount: number,
    language: 'english' | 'tamil' = 'english'
  ): Promise<boolean> {
    if (!customer.mobile) {
      console.log('Customer has no mobile number for payment reminder');
      return false;
    }

    const message = language === 'tamil' ? 
      `💰 *பணம் செலுத்துதல் நினைவூட்டல்*

அன்புள்ள ${customer.name},

உங்கள் நிலுவைத் தொகை: ₹${outstandingAmount.toFixed(2)}

தயவுசெய்து விரைவில் பணம் செலுத்தவும்.

தொடர்புக்கு: ${twilioPhoneNumber}

நன்றி! 🙏` :

      `💰 *Payment Reminder*

Dear ${customer.name},

Your outstanding amount: ₹${outstandingAmount.toFixed(2)}

Please make payment at your earliest convenience.

Contact: ${twilioPhoneNumber}

Thank you! 🙏`;

    return await this.sendWhatsAppMessage(customer.mobile, message);
  }

  async sendCollectionConfirmation(
    customer: Customer, 
    collectionAmount: number, 
    remainingBalance: number,
    language: 'english' | 'tamil' = 'english'
  ): Promise<boolean> {
    if (!customer.mobile) {
      console.log('Customer has no mobile number for collection confirmation');
      return false;
    }

    const message = language === 'tamil' ? 
      `💳 *பணம் பெறப்பட்டது உறுதிப்படுத்தல்*

அன்புள்ள ${customer.name},

பெறப்பட்ட தொகை: ₹${collectionAmount.toFixed(2)}
தேதி: ${new Date().toLocaleDateString('ta-IN')}

${remainingBalance > 0 ? 
  `மீதமுள்ள நிலுவை: ₹${remainingBalance.toFixed(2)}` : 
  `🎉 அனைத்து நிலுவைகளும் முடிக்கப்பட்டது!`}

பணம் செலுத்தியதற்கு நன்றி! 🙏` :

      `💳 *Payment Received Confirmation*

Dear ${customer.name},

Amount Received: ₹${collectionAmount.toFixed(2)}
Date: ${new Date().toLocaleDateString()}

${remainingBalance > 0 ? 
  `Remaining Balance: ₹${remainingBalance.toFixed(2)}` : 
  `🎉 All dues cleared!`}

Thank you for the payment! 🙏`;

    return await this.sendWhatsAppMessage(customer.mobile, message);
  }

  async sendDailyReport(
    adminMobile: string,
    salesCount: number,
    totalSales: number,
    collectionsCount: number,
    totalCollections: number,
    language: 'english' | 'tamil' = 'english'
  ): Promise<boolean> {
    const message = language === 'tamil' ? 
      `📊 *இன்றைய வியாபார அறிக்கை*

தேதி: ${new Date().toLocaleDateString('ta-IN')}

*விற்பனை:*
📦 மொத்த விற்பனை: ${salesCount}
💰 விற்பனை தொகை: ₹${totalSales.toFixed(2)}

*பணம் வசூல்:*
💳 மொத்த வசூல்: ${collectionsCount}
💰 வசூல் தொகை: ₹${totalCollections.toFixed(2)}

வெற்றிகரமான நாள்! 🎉` :

      `📊 *Daily Business Report*

Date: ${new Date().toLocaleDateString()}

*Sales:*
📦 Total Sales: ${salesCount}
💰 Sales Amount: ₹${totalSales.toFixed(2)}

*Collections:*
💳 Total Collections: ${collectionsCount}
💰 Collection Amount: ₹${totalCollections.toFixed(2)}

Great day! 🎉`;

    return await this.sendWhatsAppMessage(adminMobile, message);
  }

  // Alias for sendCollectionConfirmation to match SMS service
  async sendPaymentReceipt(
    customer: Customer,
    collectionAmount: number,
    remainingBalance: number,
    receiptNo: string,
    paymentMethod: string = 'Cash',
    language: 'english' | 'tamil' = 'english'
  ): Promise<boolean> {
    return await this.sendCollectionConfirmation(customer, collectionAmount, remainingBalance, language);
  }

  // Alias for sendDailyReport to match SMS service  
  async sendDailySalesReport(
    adminMobile: string,
    salesCount: number,
    totalSales: number,
    collectionsCount: number,
    totalCollections: number,
    outstandingAmount: number,
    language: 'english' | 'tamil' = 'english'
  ): Promise<boolean> {
    return await this.sendDailyReport(adminMobile, salesCount, totalSales, collectionsCount, totalCollections, language);
  }

  async sendBulkPaymentReminders(
    customers: Array<{customer: Customer, amount: number, daysOverdue: number}>,
    language: 'english' | 'tamil' = 'english'
  ): Promise<{success: number, failed: number}> {
    let success = 0;
    let failed = 0;

    console.log(`Sending WhatsApp payment reminders to ${customers.length} customers...`);

    for (const {customer, amount, daysOverdue} of customers) {
      try {
        const sent = await this.sendPaymentReminder(customer, amount, language);
        if (sent) {
          success++;
        } else {
          failed++;
        }
        
        // Add delay to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 2000));
      } catch (error) {
        console.error(`Failed to send WhatsApp reminder to ${customer.name}:`, error);
        failed++;
      }
    }

    console.log(`WhatsApp payment reminders sent: ${success} success, ${failed} failed`);
    return {success, failed};
  }
}

export const whatsappService = new WhatsAppService();