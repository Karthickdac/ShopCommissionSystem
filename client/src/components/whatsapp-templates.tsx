import { useState } from 'react';
import React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useLanguage } from '@/lib/language-context';
import { useAuth } from '@/hooks/use-auth';
import { useShop } from '@/hooks/use-shop';
import { apiRequest } from '@/lib/queryClient';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { toast } from '@/hooks/use-toast';
import { MessageSquare, Save, Eye, Send, FileText, DollarSign, Bell, Calendar, Settings } from 'lucide-react';

interface WhatsAppTemplate {
  id: string;
  name: string;
  category: 'bill_confirmation' | 'payment_reminder' | 'collection_receipt' | 'daily_report' | 'supplier_bill' | 'supplier_payment_reminder';
  englishTemplate: string;
  tamilTemplate: string;
  variables: string[];
  description: string;
}

const defaultTemplates: WhatsAppTemplate[] = [
  {
    id: 'bill_confirmation',
    name: 'Bill Confirmation',
    category: 'bill_confirmation',
    description: 'Sent automatically after each sale to confirm bill details',
    variables: ['customer_name', 'bill_no', 'date', 'items_list', 'total_amount', 'shop_name', 'branch_name', 'shop_address', 'shop_phone'],
    englishTemplate: `🐟 *{{shop_name}}* 🐟
🧾 *Bill Confirmation*

👤 Dear *{{customer_name}}*,

📋 *Bill No:* {{bill_no}}
📅 *Date:* {{date}}

🛒 *Items Purchased:*
{{items_list}}

💰 *Total Amount:* ₹{{total_amount}}

🙏 Thank you for your business!

📞 *Contact:* {{shop_phone}}
🏪 *{{shop_name}}*`,
    tamilTemplate: `🐟 *{{shop_name}}* 🐟
🧾 *பில் உறுதிப்படுத்தல்*

👤 அன்புள்ள *{{customer_name}}*,

📋 *பில் எண்:* {{bill_no}}
📅 *தேதி:* {{date}}

🛒 *வாங்கிய பொருட்கள்:*
{{items_list}}

💰 *மொத்த தொகை:* ₹{{total_amount}}

🙏 எங்கள் சேவையைப் பயன்படுத்தியதற்கு நன்றி!

📞 *தொடர்பு:* {{shop_phone}}
🏪 *{{shop_name}}*`
  },
  {
    id: 'payment_reminder',
    name: 'Payment Reminder',
    category: 'payment_reminder',
    description: 'Sent manually to remind customers about outstanding payments',
    variables: ['customer_name', 'place', 'outstanding_amount', 'days_overdue', 'shop_name', 'branch_name', 'shop_address', 'shop_phone'],
    englishTemplate: `🐟 *{{shop_name}}* 🐟
⏰ *Payment Reminder*

👤 Dear *{{customer_name}}*,

💰 *Outstanding Amount:* ₹{{outstanding_amount}}
{{#if days_overdue}}
📅 *Days Overdue:* {{days_overdue}} days
{{/if}}

Kindly settle your payment at the earliest. Thank you for your cooperation.

💳 *Quick UPI Payment:*
Click here to pay instantly:
upi://pay?pa=kmmtradersdgl-2@okhdfcbank&pn={{shop_name}}&am={{outstanding_amount}}&cu=INR&tn=Payment%20for%20{{customer_name}}%20{{place}}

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

💳 *உடனடி UPI பணம் செலுத்துதல்:*
உடனடியாக செலுத்த இங்கே கிளிக் செய்யவும்:
upi://pay?pa=kmmtradersdgl-2@okhdfcbank&pn={{shop_name}}&am={{outstanding_amount}}&cu=INR&tn=Payment%20for%20{{customer_name}}%20{{place}}

📞 *தொடர்பு:* {{shop_phone}}
🏪 *{{shop_name}}*`
  },
  {
    id: 'collection_receipt',
    name: 'Payment Receipt',
    category: 'collection_receipt',
    description: 'Sent automatically after payment collection',
    variables: ['customer_name', 'amount_received', 'remaining_balance', 'payment_method', 'receipt_no', 'shop_name', 'branch_name', 'shop_address', 'shop_phone'],
    englishTemplate: `🐟 *{{shop_name}}* 🐟
🧾 *Payment Receipt*

👤 Dear *{{customer_name}}*,

💰 *Amount Received:* ₹{{amount_received}}
💳 *Payment Method:* {{payment_method}}
🧾 *Receipt No:* {{receipt_no}}
💸 *Remaining Balance:* ₹{{remaining_balance}}

✅ Payment received successfully. Thank you!

📞 *Contact:* {{shop_phone}}
🏪 *{{shop_name}}*`,
    tamilTemplate: `🐟 *{{shop_name}}* 🐟
🧾 *பணம் செலுத்துதல் ரசீது*

👤 அன்புள்ள *{{customer_name}}*,

💰 *பெறப்பட்ட தொகை:* ₹{{amount_received}}
💳 *பணம் செலுத்தும் முறை:* {{payment_method}}
🧾 *ரசீது எண்:* {{receipt_no}}
💸 *மீதமுள்ள இருப்பு:* ₹{{remaining_balance}}

✅ பணம் வெற்றிகரமாக பெறப்பட்டது. நன்றி!

📞 *தொடர்பு:* {{shop_phone}}
🏪 *{{shop_name}}*`
  },
  {
    id: 'daily_report',
    name: 'Daily Sales Report',
    category: 'daily_report',
    description: 'Sent daily to admin with sales summary',
    variables: ['date', 'sales_count', 'total_sales', 'collections_count', 'total_collections', 'total_outstanding', 'shop_name', 'branch_name', 'shop_address', 'shop_phone'],
    englishTemplate: `🐟 *{{shop_name}}* 🐟
📊 *Daily Sales Report*

📅 *Date:* {{date}}

📈 *Today's Performance:*
• Sales: {{sales_count}} bills (₹{{total_sales}})
• Collections: {{collections_count}} payments (₹{{total_collections}})
• Outstanding: ₹{{total_outstanding}}

📞 *Contact:* {{shop_phone}}
🏪 *{{shop_name}}*`,
    tamilTemplate: `🐟 *{{shop_name}}* 🐟
📊 *தினசரி விற்பனை அறிக்கை*

📅 *தேதி:* {{date}}

📈 *இன்றைய செயல்திறன்:*
• விற்பனை: {{sales_count}} பில்கள் (₹{{total_sales}})
• வசூல்: {{collections_count}} பணம் செலுத்துதல் (₹{{total_collections}})
• நிலுவை: ₹{{total_outstanding}}

📞 *தொடர்பு:* {{shop_phone}}
🏪 *{{shop_name}}*`
  },
  {
    id: 'supplier_bill',
    name: 'Supplier Bill',
    category: 'supplier_bill',
    description: 'Sent to suppliers with their bill details after sales',
    variables: ['supplier_name', 'bill_number', 'date', 'items_list', 'sales_total', 'commission_percent', 'commission_amount', 'market_fee', 'transport', 'ice_charges', 'box_charges', 'net_amount', 'shop_name', 'branch_name', 'shop_address', 'shop_phone'],
    englishTemplate: `🐟 *{{shop_name}}* 🐟
📋 *Supplier Bill*

👤 Dear *{{supplier_name}}*,

📄 *Bill No:* {{bill_number}}
📅 *Date:* {{date}}

🛒 *Items Sold:*
{{items_list}}

💰 *Sales Total:* ₹{{sales_total}}

📊 *Deductions:*
• Commission ({{commission_percent}}%): ₹{{commission_amount}}
• Market Fee: ₹{{market_fee}}
• Transport: ₹{{transport}}
• Ice Charges: ₹{{ice_charges}}
• Box Charges: ₹{{box_charges}}

✅ *Net Amount Payable:* ₹{{net_amount}}

🙏 Thank you for your business!

📞 *Contact:* {{shop_phone}}
🏪 *{{shop_name}}*`,
    tamilTemplate: `🐟 *{{shop_name}}* 🐟
📋 *சப்ளையர் பில்*

👤 அன்புள்ள *{{supplier_name}}*,

📄 *பில் எண்:* {{bill_number}}
📅 *தேதி:* {{date}}

🛒 *விற்கப்பட்ட பொருட்கள்:*
{{items_list}}

💰 *விற்பனை மொத்தம்:* ₹{{sales_total}}

📊 *கழிவுகள்:*
• கமிஷன் ({{commission_percent}}%): ₹{{commission_amount}}
• சந்தை கட்டணம்: ₹{{market_fee}}
• போக்குவரத்து: ₹{{transport}}
• ஐஸ் கட்டணம்: ₹{{ice_charges}}
• பெட்டி கட்டணம்: ₹{{box_charges}}

✅ *செலுத்த வேண்டிய நிகர தொகை:* ₹{{net_amount}}

🙏 உங்கள் வியாபாரத்திற்கு நன்றி!

📞 *தொடர்பு:* {{shop_phone}}
🏪 *{{shop_name}}*`
  },
  {
    id: 'supplier_payment_reminder',
    name: 'Supplier Payment Reminder',
    category: 'supplier_payment_reminder',
    description: 'Sent to suppliers to remind about pending payments',
    variables: ['supplier_name', 'total_purchases', 'payments_made', 'balance_due', 'last_bill_date', 'last_bill_number', 'shop_name', 'branch_name', 'shop_address', 'shop_phone'],
    englishTemplate: `🐟 *{{shop_name}}* 🐟
💰 *Payment Update*

👤 Dear *{{supplier_name}}*,

📊 *Account Summary:*
• Total Net Amount (after deductions): ₹{{total_purchases}}
• Payments Made: ₹{{payments_made}}
• Balance Due to You: ₹{{balance_due}}

📅 *Last Bill:* {{last_bill_number}} ({{last_bill_date}})

We will process your payment shortly. Thank you for your continued partnership.

📞 *Contact:* {{shop_phone}}
🏪 *{{shop_name}}*`,
    tamilTemplate: `🐟 *{{shop_name}}* 🐟
💰 *பணம் செலுத்துதல் புதுப்பிப்பு*

👤 அன்புள்ள *{{supplier_name}}*,

📊 *கணக்கு சுருக்கம்:*
• மொத்த நிகர தொகை (கழிவுகளுக்குப் பிறகு): ₹{{total_purchases}}
• செலுத்திய பணம்: ₹{{payments_made}}
• உங்களுக்கு நிலுவைத் தொகை: ₹{{balance_due}}

📅 *கடைசி பில்:* {{last_bill_number}} ({{last_bill_date}})

உங்கள் பணம் விரைவில் செலுத்தப்படும். உங்கள் தொடர்ச்சியான கூட்டாண்மைக்கு நன்றி.

📞 *தொடர்பு:* {{shop_phone}}
🏪 *{{shop_name}}*`
  }
];

export function WhatsAppTemplates() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { shop } = useShop();
  const queryClient = useQueryClient();
  
  const [selectedTemplate, setSelectedTemplate] = useState<WhatsAppTemplate | null>(null);
  const [activeLanguage, setActiveLanguage] = useState<'english' | 'tamil'>('english');
  const [editedTemplate, setEditedTemplate] = useState('');
  const [defaultLanguage, setDefaultLanguage] = useState<'english' | 'tamil'>('english');
  const [previewData, setPreviewData] = useState({
    customer_name: 'செல்வராஜ்',
    bill_no: 'BILL-001234',
    date: new Date().toLocaleDateString(),
    items_list: '• மாதிரி பொருள் 1 - 2kg @ ₹150.00 = ₹300.00\n• மாதிரி பொருள் 2 - 1kg @ ₹120.00 = ₹120.00',
    total_amount: '420.00',
    previous_balance: '2500.00',
    current_balance: '2920.00',
    outstanding_amount: '1500.00',
    days_overdue: '3',
    amount_received: '500.00',
    remaining_balance: '1000.00',
    payment_method: 'Cash',
    receipt_no: 'RCP-000456',
    sales_count: '15',
    total_sales: '8500.00',
    collections_count: '8',
    total_collections: '6200.00',
    total_outstanding: '12300.00',
    supplier_name: 'ராஜன்',
    bill_number: 'SUP-001234',
    sales_total: '5000.00',
    commission_percent: '10',
    commission_amount: '500.00',
    market_fee: '50.00',
    transport: '100.00',
    ice_charges: '75.00',
    box_charges: '25.00',
    net_amount: '4250.00',
    total_purchases: '15000.00',
    payments_made: '10000.00',
    balance_due: '5000.00',
    last_bill_date: new Date().toLocaleDateString(),
    last_bill_number: 'SUP-001233'
  });

  // Load default language from localStorage
  React.useEffect(() => {
    const savedDefaultLanguage = localStorage.getItem('whatsapp-default-language');
    if (savedDefaultLanguage === 'english' || savedDefaultLanguage === 'tamil') {
      setDefaultLanguage(savedDefaultLanguage);
      setActiveLanguage(savedDefaultLanguage);
    }
  }, []);

  // Save default language to localStorage
  const saveDefaultLanguage = (language: 'english' | 'tamil') => {
    setDefaultLanguage(language);
    localStorage.setItem('whatsapp-default-language', language);
    toast({
      title: t('Default Language Updated', 'இயல்புநிலை மொழி புதுப்பிக்கப்பட்டது'),
      description: t(
        `Default language set to ${language === 'english' ? 'English' : 'Tamil'}`,
        `இயல்புநிலை மொழி ${language === 'english' ? 'ஆங்கிலம்' : 'தமிழ்'} ஆக அமைக்கப்பட்டது`
      ),
    });
  };

  // Fetch templates from API
  const { data: templates = defaultTemplates, isLoading: templatesLoading } = useQuery<WhatsAppTemplate[]>({
    queryKey: ['/api/whatsapp-templates'],
    queryFn: async () => {
      const response = await fetch('/api/whatsapp-templates', {
        credentials: 'include'
      });
      if (!response.ok) {
        throw new Error('Failed to fetch templates');
      }
      return response.json();
    }
  });

  // Save template mutation
  const saveTemplateMutation = useMutation({
    mutationFn: async ({ templateId, language, content }: { templateId: string, language: 'english' | 'tamil', content: string }) => {
      const response = await apiRequest('POST', '/api/whatsapp-templates/save', {
        templateId,
        language,
        content
      });
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: t('Template Saved', 'டெம்ப்ளேட் சேமிக்கப்பட்டது'),
        description: t('WhatsApp template updated successfully', 'WhatsApp டெம்ப்ளேட் வெற்றிகரமாக புதுப்பிக்கப்பட்டது'),
      });
      
      // Invalidate and refetch templates
      queryClient.invalidateQueries({ queryKey: ['/api/whatsapp-templates'] });
      
      // Manually update the local state to reflect changes immediately
      const updatedTemplate = { ...selectedTemplate };
      if (activeLanguage === 'english') {
        updatedTemplate.englishTemplate = editedTemplate;
      } else {
        updatedTemplate.tamilTemplate = editedTemplate;
      }
      setSelectedTemplate(updatedTemplate as WhatsAppTemplate);
    },
    onError: (error: Error) => {
      toast({
        title: t('Save Failed', 'சேமிப்பு தோல்வி'),
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  // Test template mutation
  const testTemplateMutation = useMutation({
    mutationFn: async ({ template, language, mobile }: { template: string, language: 'english' | 'tamil', mobile: string }) => {
      const response = await apiRequest('POST', '/api/whatsapp-templates/test', {
        template,
        language,
        mobile,
        testData: previewData
      });
      return response.json();
    },
    onSuccess: (data) => {
      toast({
        title: t('Test Message Sent', 'சோதனை செய்தி அனுப்பப்பட்டது'),
        description: data.message,
      });
    },
    onError: (error: Error) => {
      toast({
        title: t('Test Failed', 'சோதனை தோல்வி'),
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  // Replace template variables with preview data
  const renderPreview = (template: string) => {
    let preview = template;
    // shop_name = business name, branch/address separate (never branch as shop).
    const businessName = (shop as any)?.businessName || shop?.name || '';
    const vars: Record<string,string> = { ...previewData,
      shop_name: businessName, shop_name_url: encodeURIComponent(businessName),
      branch_name: shop?.branchName || '', shop_address: shop?.address || '',
      branch_address: shop?.address || '',
      shop_phone: Array.isArray(shop?.phone) ? String(shop.phone[0] ?? '') : String(shop?.phone ?? '') };
    Object.entries(vars).forEach(([key, value]) => {
      const regex = new RegExp(`{{${key}}}`, 'g');
      preview = preview.replace(regex, value);
    });
    
    // Handle conditional blocks (simple implementation)
    preview = preview.replace(/{{#if days_overdue}}[\s\S]*?{{\/if}}/g, (match) => {
      if (previewData.days_overdue && parseInt(previewData.days_overdue) > 0) {
        return match.replace(/{{#if days_overdue}}/, '').replace(/{{\/if}}/, '');
      }
      return '';
    });
    
    return preview;
  };

  const handleTemplateChange = (template: WhatsAppTemplate) => {
    setSelectedTemplate(template);
    setEditedTemplate(activeLanguage === 'english' ? template.englishTemplate : template.tamilTemplate);
  };

  // Initialize selected template when templates are loaded
  React.useEffect(() => {
    if (templates && templates.length > 0 && !selectedTemplate) {
      setSelectedTemplate(templates[0]);
    }
  }, [templates, selectedTemplate]);

  // Update edited template when selected template or language changes
  React.useEffect(() => {
    if (selectedTemplate) {
      setEditedTemplate(activeLanguage === 'english' ? selectedTemplate.englishTemplate : selectedTemplate.tamilTemplate);
    }
  }, [selectedTemplate, activeLanguage]);

  // Update template content after successful save
  React.useEffect(() => {
    if (templates && selectedTemplate) {
      const updatedTemplate = templates.find(t => t.id === selectedTemplate.id);
      if (updatedTemplate) {
        setSelectedTemplate(updatedTemplate);
      }
    }
  }, [templates]);

  const handleLanguageChange = (language: 'english' | 'tamil') => {
    setActiveLanguage(language);
    if (selectedTemplate) {
      setEditedTemplate(language === 'english' ? selectedTemplate.englishTemplate : selectedTemplate.tamilTemplate);
    }
  };

  const handleSave = () => {
    if (!selectedTemplate) return;
    
    saveTemplateMutation.mutate({
      templateId: selectedTemplate.id,
      language: activeLanguage,
      content: editedTemplate
    });
  };

  const handleTest = () => {
    const mobile = prompt(t('Enter mobile number for test:', 'சோதனைக்கான மொபைல் எண்ணை உள்ளிடவும்:'));
    if (mobile) {
      testTemplateMutation.mutate({
        template: editedTemplate,
        language: activeLanguage,
        mobile
      });
    }
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'bill_confirmation': return <FileText className="h-4 w-4" />;
      case 'payment_reminder': return <Bell className="h-4 w-4" />;
      case 'collection_receipt': return <DollarSign className="h-4 w-4" />;
      case 'daily_report': return <Calendar className="h-4 w-4" />;
      default: return <MessageSquare className="h-4 w-4" />;
    }
  };

  if (!user) {
    return <div>Please log in to access WhatsApp templates.</div>;
  }

  if (templatesLoading || !selectedTemplate) {
    return <div className="p-6 text-center">Loading templates...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center space-x-2">
        <MessageSquare className="h-6 w-6 text-blue-600" />
        <h2 className="text-2xl font-bold text-gray-800">
          {t('WhatsApp Message Templates', 'WhatsApp செய்தி டெம்ப்ளேட்கள்')}
        </h2>
      </div>

      {/* Default Language Settings */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Settings className="h-5 w-5" />
            {t('Default Language Settings', 'இயல்புநிலை மொழி அமைப்புகள்')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-4">
            <Label htmlFor="default-language">
              {t('Default Template Language:', 'இயல்புநிலை டெம்ப்ளேட் மொழி:')}
            </Label>
            <Select 
              value={defaultLanguage} 
              onValueChange={(value: 'english' | 'tamil') => saveDefaultLanguage(value)}
            >
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="english">English</SelectItem>
                <SelectItem value="tamil">தமிழ்</SelectItem>
              </SelectContent>
            </Select>
            <div className="text-sm text-gray-600">
              {t(
                'This will be the default language for all new WhatsApp messages',
                'இது அனைத்து புதிய WhatsApp செய்திகளுக்கும் இயல்புநிலை மொழியாக இருக்கும்'
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Template List */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">
              {t('Template Categories', 'டெம்ப்ளேட் வகைகள்')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {templates.map((template) => (
              <div
                key={template.id}
                className={`p-3 rounded-lg border cursor-pointer transition-colors ${
                  selectedTemplate?.id === template.id
                    ? 'bg-blue-50 border-blue-200'
                    : 'hover:bg-gray-50'
                }`}
                onClick={() => handleTemplateChange(template)}
              >
                <div className="flex items-center space-x-2 mb-1">
                  {getCategoryIcon(template.category)}
                  <span className="font-medium text-sm">{template.name}</span>
                </div>
                <div className="text-xs text-gray-600 mb-2">
                  {template.description}
                </div>
                <div className="flex flex-wrap gap-1">
                  {template.variables.map((variable) => (
                    <Badge key={variable} variant="secondary" className="text-xs">
                      {variable}
                    </Badge>
                  ))}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Template Editor */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex justify-between items-center">
              <CardTitle className="text-lg">
                {t('Edit Template:', 'டெம்ப்ளேட் திருத்தவும்:')} {selectedTemplate.name}
              </CardTitle>
              <div className="flex items-center space-x-2">
                <Select value={activeLanguage} onValueChange={handleLanguageChange}>
                  <SelectTrigger className="w-32">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="english">English</SelectItem>
                    <SelectItem value="tamil">தமிழ்</SelectItem>
                  </SelectContent>
                </Select>
                {activeLanguage === defaultLanguage && (
                  <Badge variant="secondary" className="text-xs">
                    {t('Default', 'இயல்புநிலை')}
                  </Badge>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="edit" className="w-full">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="edit" className="flex items-center space-x-2">
                  <MessageSquare className="h-4 w-4" />
                  <span>{t('Edit', 'திருத்தவும்')}</span>
                </TabsTrigger>
                <TabsTrigger value="preview" className="flex items-center space-x-2">
                  <Eye className="h-4 w-4" />
                  <span>{t('Preview', 'முன்னோட்டம்')}</span>
                </TabsTrigger>
              </TabsList>
              
              <TabsContent value="edit" className="space-y-4">
                <div className="space-y-2">
                  <Label>{t('Template Content', 'டெம்ப்ளேட் உள்ளடக்கம்')}</Label>
                  <Textarea
                    value={editedTemplate}
                    onChange={(e) => setEditedTemplate(e.target.value)}
                    rows={12}
                    className="font-mono text-sm"
                    placeholder={t('Enter your template content...', 'உங்கள் டெம்ப்ளேட் உள்ளடக்கத்தை உள்ளிடவும்...')}
                  />
                </div>
                
                <div className="bg-blue-50 p-3 rounded-lg">
                  <div className="text-sm font-medium text-blue-800 mb-2">
                    {t('Available Variables:', 'கிடைக்கும் மாறிகள்:')}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {selectedTemplate.variables.map((variable) => (
                      <Badge key={variable} variant="outline" className="text-xs">
                        {`{{${variable}}}`}
                      </Badge>
                    ))}
                  </div>
                </div>
                
                <div className="flex space-x-2">
                  <Button
                    onClick={handleSave}
                    disabled={saveTemplateMutation.isPending}
                    className="flex-1"
                  >
                    <Save className="h-4 w-4 mr-2" />
                    {t('Save Template', 'டெம்ப்ளேட் சேமிக்கவும்')}
                  </Button>
                  <Button
                    onClick={handleTest}
                    disabled={testTemplateMutation.isPending}
                    variant="outline"
                  >
                    <Send className="h-4 w-4 mr-2" />
                    {t('Test', 'சோதனை')}
                  </Button>
                </div>
              </TabsContent>
              
              <TabsContent value="preview" className="space-y-4">
                <div className="space-y-2">
                  <Label>{t('Preview with Sample Data', 'மாதிரி தரவுகளுடன் முன்னோட்டம்')}</Label>
                  <div className="bg-gray-50 p-4 rounded-lg border min-h-[300px]">
                    <div className="bg-white p-3 rounded-lg shadow-sm border">
                      <div className="whitespace-pre-wrap text-sm font-mono">
                        {renderPreview(editedTemplate)}
                      </div>
                    </div>
                  </div>
                </div>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>
      
      {/* Template Usage Info */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            {t('Template Usage Information', 'டெம்ப்ளேட் பயன்பாட்டு தகவல்')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="text-center p-4 bg-green-50 rounded-lg">
              <FileText className="h-8 w-8 text-green-600 mx-auto mb-2" />
              <div className="font-medium text-green-800">
                {t('Bill Confirmation', 'பில் உறுதிப்படுத்தல்')}
              </div>
              <div className="text-sm text-green-600 mt-1">
                {t('Auto-sent after sales', 'விற்பனைக்குப் பிறகு தானாக அனுப்பப்படும்')}
              </div>
            </div>
            
            <div className="text-center p-4 bg-orange-50 rounded-lg">
              <Bell className="h-8 w-8 text-orange-600 mx-auto mb-2" />
              <div className="font-medium text-orange-800">
                {t('Payment Reminder', 'பணம் செலுத்துதல் நினைவூட்டல்')}
              </div>
              <div className="text-sm text-orange-600 mt-1">
                {t('Manual send to customers', 'வாடிக்கையாளர்களுக்கு கைமுறையாக அனுப்பவும்')}
              </div>
            </div>
            
            <div className="text-center p-4 bg-blue-50 rounded-lg">
              <DollarSign className="h-8 w-8 text-blue-600 mx-auto mb-2" />
              <div className="font-medium text-blue-800">
                {t('Payment Receipt', 'பணம் செலுத்துதல் ரசீது')}
              </div>
              <div className="text-sm text-blue-600 mt-1">
                {t('Auto-sent after collection', 'வசூலுக்குப் பிறகு தானாக அனுப்பப்படும்')}
              </div>
            </div>
            
            <div className="text-center p-4 bg-purple-50 rounded-lg">
              <Calendar className="h-8 w-8 text-purple-600 mx-auto mb-2" />
              <div className="font-medium text-purple-800">
                {t('Daily Report', 'தினசரி அறிக்கை')}
              </div>
              <div className="text-sm text-purple-600 mt-1">
                {t('Sent to admin daily', 'தினமும் நிர்வாகிக்கு அனுப்பப்படும்')}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}