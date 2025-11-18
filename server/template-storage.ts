// Simple in-memory template storage
// In production, this should be stored in database or config files

interface TemplateData {
  englishTemplate: string;
  tamilTemplate: string;
}

class TemplateStorage {
  private templates: Map<string, TemplateData> = new Map();

  constructor() {
    // Initialize with default templates
    this.templates.set('bill_confirmation', {
      englishTemplate: `🐟 *KMM FISH TRADERS* 🐟
🧾 *Bill Confirmation*

👤 Dear *{{customer_name}}*,

📋 *Bill No:* {{bill_no}}
📅 *Date:* {{date}}

🛒 *Items Purchased:*
{{items_list}}

💰 *Bill Amount:* ₹{{total_amount}}
💳 *Previous Balance:* ₹{{previous_balance}}
📊 *Current Balance:* ₹{{current_balance}}

🙏 Thank you for your business!

📞 *Contact:* 9994646156, 7358337470
🏪 *KMM FISH TRADERS*`,
      tamilTemplate: `🐟 *KMM FISH TRADERS* 🐟
🧾 *பில் உறுதிப்படுத்தல்*

👤 அன்புள்ள *{{customer_name}}*,

📋 *பில் எண்:* {{bill_no}}
📅 *தேதி:* {{date}}

🛒 *வாங்கிய பொருட்கள்:*
{{items_list}}

💰 *பில் தொகை:* ₹{{total_amount}}
💳 *முந்தைய இருப்பு:* ₹{{previous_balance}}
📊 *தற்போதைய இருப்பு:* ₹{{current_balance}}

🙏 எங்கள் சேவையைப் பயன்படுத்தியதற்கு நன்றி!

📞 *தொடர்பு:* 9994646156, 7358337470
🏪 *KMM FISH TRADERS*`
    });

    this.templates.set('payment_reminder', {
      englishTemplate: `🐟 *KMM FISH TRADERS* 🐟
⏰ *Payment Reminder*

👤 Dear *{{customer_name}}*,

💰 *Outstanding Amount:* ₹{{outstanding_amount}}
{{#if days_overdue}}
📅 *Days Overdue:* {{days_overdue}} days
{{/if}}

Kindly settle your payment at the earliest. Thank you for your cooperation.

💳 *Quick UPI Payment:*
Click here to pay instantly:
upi://pay?pa=kmmtradersdgl-2@okhdfcbank&pn=KMM%20FISH%20TRADERS&am={{outstanding_amount}}&cu=INR&tn=Payment%20for%20{{customer_name}}

📞 *Contact:* 9994646156, 7358337470
🏪 *KMM FISH TRADERS*`,
      tamilTemplate: `🐟 *KMM FISH TRADERS* 🐟
⏰ *பணம் செலுத்துதல் நினைவூட்டல்*

👤 அன்புள்ள *{{customer_name}}*,

💰 *நிலுவைத் தொகை:* ₹{{outstanding_amount}}
{{#if days_overdue}}
📅 *தாமதமான நாட்கள்:* {{days_overdue}} நாட்கள்
{{/if}}

தயவுசெய்து உங்கள் பணத்தை விரைவில் செலுத்தவும். உங்கள் ஒத்துழைப்புக்கு நன்றி.

💳 *உடனடி UPI பணம் செலுத்துதல்:*
உடனடியாக செலுத்த இங்கே கிளிக் செய்யவும்:
upi://pay?pa=kmmtradersdgl-2@okhdfcbank&pn=KMM%20FISH%20TRADERS&am={{outstanding_amount}}&cu=INR&tn=Payment%20for%20{{customer_name}}

📞 *தொடர்பு:* 9994646156, 7358337470
🏪 *KMM FISH TRADERS*`
    });

    this.templates.set('collection_confirmation', {
      englishTemplate: `🐟 *KMM FISH TRADERS* 🐟
🧾 *Payment Receipt*

👤 Dear *{{customer_name}}*,

💰 *Amount Received:* ₹{{amount}}
💳 *Payment Method:* {{payment_type}}
🧾 *Receipt No:* {{receipt_no}}
📅 *Date:* {{date}}
💸 *Remaining Balance:* ₹{{remaining_balance}}

✅ Payment received successfully. Thank you!

📞 *Contact:* 9994646156, 7358337470
🏪 *KMM FISH TRADERS*`,
      tamilTemplate: `🐟 *KMM FISH TRADERS* 🐟
🧾 *பணம் செலுத்துதல் ரசீது*

👤 அன்புள்ள *{{customer_name}}*,

💰 *பெறப்பட்ட தொகை:* ₹{{amount}}
💳 *பணம் செலுத்தும் முறை:* {{payment_type}}
🧾 *ரசீது எண்:* {{receipt_no}}
📅 *தேதி:* {{date}}
💸 *தர வேண்டிய பாக்கி தொகை:* ₹{{remaining_balance}}

✅ பணம் வெற்றிகரமாக பெறப்பட்டது. நன்றி!

📞 *தொடர்பு:* 9994646156, 7358337470
🏪 *KMM FISH TRADERS*`
    });

    this.templates.set('daily_report', {
      englishTemplate: `🐟 *KMM FISH TRADERS* 🐟
📊 *Daily Sales Report*

📅 *Date:* {{date}}

📈 *Today's Performance:*
• Sales: {{sales_count}} bills (₹{{total_sales}})
• Collections: {{collections_count}} payments (₹{{total_collections}})
• Outstanding: ₹{{total_outstanding}}

📞 *Contact:* 9994646156, 7358337470
🏪 *KMM FISH TRADERS*`,
      tamilTemplate: `🐟 *KMM FISH TRADERS* 🐟
📊 *தினசரி விற்பனை அறிக்கை*

📅 *தேதி:* {{date}}

📈 *இன்றைய செயல்திறன்:*
• விற்பனை: {{sales_count}} பில்கள் (₹{{total_sales}})
• வசூல்: {{collections_count}} பணம் செலுத்துதல் (₹{{total_collections}})
• நிலுவை: ₹{{total_outstanding}}

📞 *தொடர்பு:* 9994646156, 7358337470
🏪 *KMM FISH TRADERS*`
    });
  }

  getTemplate(templateId: string, language: 'english' | 'tamil'): string {
    const template = this.templates.get(templateId);
    if (!template) {
      console.warn(`Template ${templateId} not found, using default`);
      return this.getDefaultTemplate(templateId, language);
    }
    const selectedTemplate = language === 'tamil' ? template.tamilTemplate : template.englishTemplate;
    console.log(`Retrieved template ${templateId} (${language}): ${selectedTemplate.substring(0, 100)}...`);
    return selectedTemplate;
  }

  saveTemplate(templateId: string, language: 'english' | 'tamil', content: string): void {
    const existing = this.templates.get(templateId) || { englishTemplate: '', tamilTemplate: '' };
    
    if (language === 'tamil') {
      existing.tamilTemplate = content;
    } else {
      existing.englishTemplate = content;
    }
    
    this.templates.set(templateId, existing);
    console.log(`Template ${templateId} (${language}) saved successfully`);
  }

  getAllTemplates() {
    const result: any[] = [];
    
    const templateInfo = [
      {
        id: 'bill_confirmation',
        name: 'Bill Confirmation',
        category: 'bill_confirmation',
        description: 'Sent automatically after each sale to confirm bill details',
        variables: ['customer_name', 'bill_no', 'date', 'items_list', 'total_amount', 'previous_balance', 'current_balance']
      },
      {
        id: 'payment_reminder',
        name: 'Payment Reminder',
        category: 'payment_reminder',
        description: 'Sent manually to remind customers about outstanding payments',
        variables: ['customer_id', 'customer_name', 'customer_english_name', 'outstanding_amount', 'days_overdue']
      },
      {
        id: 'collection_receipt',
        name: 'Payment Receipt',
        category: 'collection_receipt',
        description: 'Sent automatically after payment collection',
        variables: ['customer_name', 'amount_received', 'remaining_balance', 'payment_method', 'receipt_no']
      },
      {
        id: 'daily_report',
        name: 'Daily Sales Report',
        category: 'daily_report',
        description: 'Sent daily to admin with sales summary',
        variables: ['date', 'sales_count', 'total_sales', 'collections_count', 'total_collections', 'total_outstanding']
      }
    ];

    templateInfo.forEach(info => {
      const template = this.templates.get(info.id);
      result.push({
        ...info,
        englishTemplate: template?.englishTemplate || this.getDefaultTemplate(info.id, 'english'),
        tamilTemplate: template?.tamilTemplate || this.getDefaultTemplate(info.id, 'tamil')
      });
    });

    return result;
  }

  private getDefaultTemplate(templateId: string, language: 'english' | 'tamil'): string {
    // Fallback default template
    return language === 'tamil' ? 
      `🐟 *KMM FISH TRADERS* 🐟\n\nவணக்கம் *{{customer_name}}*,\n\nதகவல்: {{message}}\n\n📞 *தொடர்பு:* 7010923391\n🏪 *KMM FISH TRADERS*` :
      `🐟 *KMM FISH TRADERS* 🐟\n\nHello *{{customer_name}}*,\n\nMessage: {{message}}\n\n📞 *Contact:* 7010923391\n🏪 *KMM FISH TRADERS*`;
  }

  // Helper method to process template variables
  processTemplate(template: string, variables: Record<string, any>): string {
    let processed = template;
    
    // Replace simple variables
    Object.entries(variables).forEach(([key, value]) => {
      const regex = new RegExp(`{{${key}}}`, 'g');
      processed = processed.replace(regex, String(value));
    });

    // Handle conditional blocks (simple implementation)
    processed = processed.replace(/{{#if (\w+)}}([\s\S]*?){{\/if}}/g, (match, condition, content) => {
      if (variables[condition] && variables[condition] !== '0' && variables[condition] !== 0) {
        return content;
      }
      return '';
    });

    return processed;
  }
}

export const templateStorage = new TemplateStorage();