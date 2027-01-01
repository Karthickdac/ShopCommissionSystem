// WhatsApp message templates. Defaults live in code (below); per-shop
// overrides are stored in whatsapp_templates scoped by shop_id, so one
// tenant's wording can never leak into another tenant's messages.

interface TemplateData {
  englishTemplate: string;
  tamilTemplate: string;
}

interface ShopInfo {
  name: string;
  phone?: string;
}

class TemplateStorage {
  private templates: Map<string, TemplateData> = new Map();

  constructor() {
    // Initialize with default templates (placeholders for shop data)
    this.templates.set('bill_confirmation', {
      englishTemplate: `🐟 *{{shop_name}}* 🐟
🧾 *Bill Confirmation*

👤 Dear *{{customer_name}}*,

📋 *Bill No:* {{bill_no}}
📅 *Date:* {{date}}

📎 *Bill PDF with item details attached.*

💰 *Bill Amount:* ₹{{total_amount}}
💳 *Previous Balance:* ₹{{previous_balance}}
📊 *Current Balance:* ₹{{current_balance}}

🙏 Thank you for your business!

📞 *Contact:* {{shop_phone}}
📍 *Address:* {{shop_address}}
🏪 *{{shop_name}}*`,
      tamilTemplate: `🐟 *{{shop_name}}* 🐟
🧾 *பில் உறுதிப்படுத்தல்*

👤 அன்புள்ள *{{customer_name}}*,

📋 *பில் எண்:* {{bill_no}}
📅 *தேதி:* {{date}}

📎 *பொருள் விவரங்களுடன் பில் PDF இணைக்கப்பட்டுள்ளது.*

💰 *பில் தொகை:* ₹{{total_amount}}
💳 *முந்தைய இருப்பு:* ₹{{previous_balance}}
📊 *தற்போதைய இருப்பு:* ₹{{current_balance}}

🙏 எங்கள் சேவையைப் பயன்படுத்தியதற்கு நன்றி!

📞 *தொடர்பு:* {{shop_phone}}
📍 *முகவரி:* {{shop_address}}
🏪 *{{shop_name}}*`
    });

    this.templates.set('payment_reminder', {
      englishTemplate: `🐟 *{{shop_name}}* 🐟
⏰ *Payment Reminder*

👤 Dear *{{customer_name}}*,

💰 *Outstanding Amount:* ₹{{outstanding_amount}}
{{#if days_overdue}}
📅 *Days Overdue:* {{days_overdue}} days
{{/if}}

Kindly settle your payment at the earliest. Thank you for your cooperation.

{{#if upi_id}}💳 *Quick UPI Payment:*
Click here to pay instantly:
upi://pay?pa={{upi_id}}&pn={{shop_name_url}}&am={{outstanding_amount}}&cu=INR&tn=Payment%20for%20{{customer_english_name}}%20{{place_english_name}}
{{/if}}
📞 *Contact:* {{shop_phone}}
🏪 *{{shop_name}}*`,
      tamilTemplate: `🐟 *{{shop_name}}* 🐟
⏰ *பணம் செலுத்துதல் நினைவூட்டல்*

👤 அன்புள்ள *{{customer_name}}*,

💰 *நிலுவைத் தொகை:* ₹{{outstanding_amount}}
{{#if days_overdue}}
📅 *தாமதமான நாட்கள்:* {{days_overdue}} நாட்கள்
{{/if}}

தயவுசெய்து உங்கள் பணத்தை விரைவில் செலுத்தவும். உங்கள் ஒத்துழைப்புக்கு நன்றி.

{{#if upi_id}}💳 *உடனடி UPI பணம் செலுத்துதல்:*
உடனடியாக செலுத்த இங்கே கிளிக் செய்யவும்:
upi://pay?pa={{upi_id}}&pn={{shop_name_url}}&am={{outstanding_amount}}&cu=INR&tn=Payment%20for%20{{customer_english_name}}%20{{place_english_name}}
{{/if}}
📞 *தொடர்பு:* {{shop_phone}}
🏪 *{{shop_name}}*`
    });

    this.templates.set('collection_confirmation', {
      englishTemplate: `🐟 *{{shop_name}}* 🐟
🧾 *Payment Receipt*

👤 Dear *{{customer_name}}*,

💰 *Amount Received:* ₹{{amount}}
💳 *Payment Method:* {{payment_type}}
🧾 *Receipt No:* {{receipt_no}}
📅 *Date:* {{date}}
💸 *Remaining Balance:* ₹{{remaining_balance}}

✅ Payment received successfully. Thank you!

📞 *Contact:* {{shop_phone}}
🏪 *{{shop_name}}*`,
      tamilTemplate: `🐟 *{{shop_name}}* 🐟
🧾 *பணம் செலுத்துதல் ரசீது*

👤 அன்புள்ள *{{customer_name}}*,

💰 *பெறப்பட்ட தொகை:* ₹{{amount}}
💳 *பணம் செலுத்தும் முறை:* {{payment_type}}
🧾 *ரசீது எண்:* {{receipt_no}}
📅 *தேதி:* {{date}}
💸 *தர வேண்டிய பாக்கி தொகை:* ₹{{remaining_balance}}

✅ பணம் வெற்றிகரமாக பெறப்பட்டது. நன்றி!

📞 *தொடர்பு:* {{shop_phone}}
🏪 *{{shop_name}}*`
    });

    this.templates.set('daily_report', {
      englishTemplate: `🐟 *{{shop_name}}* 🐟
📊 *Daily Sales Report*

📅 *Date:* {{date}}

📈 *Today's Performance:*
• Sales: {{sales_count}} bills (₹{{total_sales}})
• Collections: {{collections_count}} payments (₹{{total_collections}})
• Outstanding: ₹{{total_outstanding}}
• Expenses: {{expenses_count}} (₹{{total_expenses}})

📞 *Contact:* {{shop_phone}}
🏪 *{{shop_name}}*`,
      tamilTemplate: `🐟 *{{shop_name}}* 🐟
📊 *தினசரி விற்பனை அறிக்கை*

📅 *தேதி:* {{date}}

📈 *இன்றைய செயல்திறன்:*
• விற்பனை: {{sales_count}} பில்கள் (₹{{total_sales}})
• வசூல்: {{collections_count}} பணம் செலுத்துதல் (₹{{total_collections}})
• நிலுவை: ₹{{total_outstanding}}
• செலவுகள்: {{expenses_count}} (₹{{total_expenses}})

📞 *தொடர்பு:* {{shop_phone}}
🏪 *{{shop_name}}*`
    });

    // Supplier Bill Template - for sending bills to suppliers (EN/Tamil)
    this.templates.set('supplier_bill', {
      englishTemplate: `🐟 *{{shop_name}}* 🐟
📋 *Supplier Bill*

👤 Dear *{{supplier_name}}*,

📋 *Bill No:* {{bill_number}}
📅 *Date:* {{date}}

📎 *Bill PDF with item details attached.*

💰 *Sales Total:* ₹{{sales_total}}
📊 *Commission ({{commission_percent}}%):* ₹{{commission_amount}}
🏪 *Market Fee:* ₹{{market_fee}}
🚚 *Transport:* ₹{{transport}}
❄️ *Ice Charges:* ₹{{ice_charges}}
📦 *Box Charges:* ₹{{box_charges}}

✅ *Net Amount Payable:* ₹{{net_amount}}

📎 Please find attached bill PDF for your records.

📞 *Contact:* {{shop_phone}}
🏪 *{{shop_name}}*`,
      tamilTemplate: `🐟 *{{shop_name}}* 🐟
📋 *சப்ளையர் பில்*

👤 அன்புள்ள *{{supplier_name}}*,

📋 *பில் எண்:* {{bill_number}}
📅 *தேதி:* {{date}}

📎 *பொருள் விவரங்களுடன் பில் PDF இணைக்கப்பட்டுள்ளது.*

💰 *விற்பனை மொத்தம்:* ₹{{sales_total}}
📊 *கமிஷன் ({{commission_percent}}%):* ₹{{commission_amount}}
🏪 *சந்தை கட்டணம்:* ₹{{market_fee}}
🚚 *போக்குவரத்து:* ₹{{transport}}
❄️ *பனிக்கட்டி கட்டணம்:* ₹{{ice_charges}}
📦 *பெட்டி கட்டணம்:* ₹{{box_charges}}

✅ *செலுத்த வேண்டிய நிகர தொகை:* ₹{{net_amount}}

📎 உங்கள் பதிவுகளுக்காக பில் PDF இணைக்கப்பட்டுள்ளது.

📞 *தொடர்பு:* {{shop_phone}}
🏪 *{{shop_name}}*`
    });

    // Supplier Payment Reminder Template - for reminding suppliers about balance to pay
    this.templates.set('supplier_payment_reminder', {
      englishTemplate: `🐟 *{{shop_name}}* 🐟
💰 *Payment Due Notification*

👤 Dear *{{supplier_name}}*,

📊 *Account Summary:*
━━━━━━━━━━━━━━━━━
💵 *Total Purchases:* ₹{{total_purchases}}
💳 *Payments Made:* ₹{{payments_made}}
━━━━━━━━━━━━━━━━━
💰 *Balance to Pay:* ₹{{balance_due}}

📅 *Last Bill Date:* {{last_bill_date}}
📋 *Last Bill No:* {{last_bill_number}}

🙏 We will process your payment soon. Thank you for your business partnership!

📞 *Contact:* {{shop_phone}}
🏪 *{{shop_name}}*`,
      tamilTemplate: `🐟 *{{shop_name}}* 🐟
💰 *பணம் செலுத்த வேண்டிய அறிவிப்பு*

👤 அன்புள்ள *{{supplier_name}}*,

📊 *கணக்கு சுருக்கம்:*
━━━━━━━━━━━━━━━━━
💵 *மொத்த கொள்முதல்:* ₹{{total_purchases}}
💳 *செலுத்திய தொகை:* ₹{{payments_made}}
━━━━━━━━━━━━━━━━━
💰 *செலுத்த வேண்டிய இருப்பு:* ₹{{balance_due}}

📅 *கடைசி பில் தேதி:* {{last_bill_date}}
📋 *கடைசி பில் எண்:* {{last_bill_number}}

🙏 உங்கள் பணத்தை விரைவில் செலுத்துவோம். உங்கள் வணிக கூட்டுறவுக்கு நன்றி!

📞 *தொடர்பு:* {{shop_phone}}
🏪 *{{shop_name}}*`
    });
  }

  getTemplate(templateId: string, language: 'english' | 'tamil'): string {
    const template = this.templates.get(templateId);
    if (!template) {
      console.warn(`Template ${templateId} not found, using default`);
      return this.getDefaultTemplate(templateId, language);
    }
    const selectedTemplate = language === 'tamil' ? template.tamilTemplate : template.englishTemplate;
    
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
    
  }

  getAllTemplates() {
    const result: any[] = [];
    
    const templateInfo = [
      {
        id: 'bill_confirmation',
        name: 'Bill Confirmation',
        category: 'bill_confirmation',
        description: 'Sent automatically after each sale to confirm bill details',
        variables: ['customer_name', 'bill_no', 'date', 'total_amount', 'previous_balance', 'current_balance']
      },
      {
        id: 'payment_reminder',
        name: 'Payment Reminder',
        category: 'payment_reminder',
        description: 'Sent manually to remind customers about outstanding payments',
        variables: ['customer_id', 'customer_name', 'customer_english_name', 'place', 'outstanding_amount', 'days_overdue']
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
        variables: ['date', 'sales_count', 'total_sales', 'collections_count', 'total_collections', 'total_outstanding', 'expenses_count', 'total_expenses']
      },
      {
        id: 'supplier_bill',
        name: 'Supplier Bill',
        category: 'supplier_bill',
        description: 'Sent to suppliers with bill details and PDF attachment',
        variables: ['supplier_name', 'bill_number', 'date', 'sales_total', 'commission_percent', 'commission_amount', 'market_fee', 'transport', 'ice_charges', 'box_charges', 'net_amount']
      },
      {
        id: 'supplier_payment_reminder',
        name: 'Supplier Payment Reminder',
        category: 'supplier_payment_reminder',
        description: 'Sent to suppliers with payment due details and balance',
        variables: ['supplier_name', 'total_purchases', 'payments_made', 'balance_due', 'last_bill_date', 'last_bill_number']
      }
    ];

    templateInfo.forEach(info => {
      const template = this.templates.get(info.id === 'collection_receipt' ? 'collection_confirmation' : info.id);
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
      `🐟 *{{shop_name}}* 🐟\n\nவணக்கம் *{{customer_name}}*,\n\nதகவல்: {{message}}\n\n📞 *தொடர்பு:* {{shop_phone}}\n🏪 *{{shop_name}}*` :
      `🐟 *{{shop_name}}* 🐟\n\nHello *{{customer_name}}*,\n\nMessage: {{message}}\n\n📞 *Contact:* {{shop_phone}}\n🏪 *{{shop_name}}*`;
  }


  /** Per-shop template (DB override, else code default). */
  async getTemplateForShop(shopId: number, templateIdRaw: string, language: 'english' | 'tamil'): Promise<string> {
    const templateId = templateIdRaw === 'collection_receipt' ? 'collection_confirmation' : templateIdRaw;
    try {
      const { db } = await import("./db");
      const { whatsappTemplates } = await import("@shared/schema");
      const { and, eq } = await import("drizzle-orm");
      const [row] = await db.select().from(whatsappTemplates)
        .where(and(eq(whatsappTemplates.shopId, shopId), eq(whatsappTemplates.templateId, templateId)))
        .limit(1);
      if (row) return language === 'tamil' ? row.tamilTemplate : row.englishTemplate;
    } catch { /* fall through to default */ }
    return this.getTemplate(templateId, language);
  }

  async saveTemplateForShop(shopId: number, templateIdRaw: string, language: 'english' | 'tamil', content: string): Promise<void> {
    const templateId = templateIdRaw === 'collection_receipt' ? 'collection_confirmation' : templateIdRaw;
    const { db } = await import("./db");
    const { whatsappTemplates } = await import("@shared/schema");
    const currentEn = await this.getTemplateForShop(shopId, templateId, 'english');
    const currentTa = await this.getTemplateForShop(shopId, templateId, 'tamil');
    await db.insert(whatsappTemplates).values({
      shopId, templateId,
      englishTemplate: language === 'english' ? content : currentEn,
      tamilTemplate: language === 'tamil' ? content : currentTa,
    }).onConflictDoUpdate({
      target: [whatsappTemplates.shopId, whatsappTemplates.templateId],
      set: language === 'english'
        ? { englishTemplate: content, updatedAt: new Date() }
        : { tamilTemplate: content, updatedAt: new Date() },
    });
  }

  /** Same shape as getAllTemplates(), with this shop's overrides applied. */
  async getAllTemplatesForShop(shopId: number) {
    const base = this.getAllTemplates();
    return Promise.all(base.map(async (t: any) => ({
      ...t,
      englishTemplate: await this.getTemplateForShop(shopId, t.id, 'english'),
      tamilTemplate: await this.getTemplateForShop(shopId, t.id, 'tamil'),
    })));
  }

  // Helper method to process template variables.
  // Order matters: conditionals first (so a value containing "{{#if …}}"
  // can't inject a block), then literal replacement (function replacer, so
  // "$&"/"$'"/"$$" in names/amounts are not treated as substitution
  // patterns), then strip any leftover {{variables}} so an unfilled
  // placeholder never reaches a customer.
  processTemplate(template: string, variables: Record<string, any>): string {
    let processed = template.replace(/{{#if (\w+)}}([\s\S]*?){{\/if}}/g, (match, condition, content) => {
      const value = variables[condition];
      return value && value !== '0' && value !== 0 ? content : '';
    });
    Object.entries(variables).forEach(([key, value]) => {
      processed = processed.replace(new RegExp(`{{${key}}}`, 'g'), () => String(value ?? ''));
    });
    return processed.replace(/{{[^{}]*}}/g, '');
  }
}

export const templateStorage = new TemplateStorage();