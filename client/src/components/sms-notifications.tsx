import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useLanguage } from '@/lib/language-context';
import { useAuth } from '@/hooks/use-auth';
import { apiRequest } from '@/lib/queryClient';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { toast } from '@/hooks/use-toast';
import { MessageSquare, Send, Users, AlertCircle, TrendingUp, Calendar } from 'lucide-react';
import type { Customer } from '@shared/schema';
import type { CustomerWithBalance } from "@/types/api";

export function SMSNotifications() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  
  const [selectedCustomers, setSelectedCustomers] = useState<number[]>([]);
  const [adminMobile, setAdminMobile] = useState('');
  const [language, setLanguage] = useState<'english' | 'tamil'>('tamil'); // Default to tamil
  const [minOutstanding, setMinOutstanding] = useState(100);

  // Fetch WhatsApp settings to get default language
  const { data: whatsappSettings } = useQuery<{ defaultLanguage?: 'english' | 'tamil' }>({
    queryKey: ['/api/whatsapp/settings', user?.shopId],
    enabled: !!user?.shopId,
  });

  // Update language when WhatsApp settings load
  useEffect(() => {
    if (whatsappSettings?.defaultLanguage) {
      setLanguage(whatsappSettings.defaultLanguage);
    }
  }, [whatsappSettings]);

  // Fetch customers
  const { data: customers = [] } = useQuery<CustomerWithBalance[]>({
    queryKey: ['/api/customers'],
  });

  // Filter customers with outstanding balance
  const customersWithBalance = customers.filter(customer => 
    parseFloat(String(customer.currentBalance ?? '0')) > 0
  );

  // Single SMS reminder mutation
  const singleReminderMutation = useMutation({
    mutationFn: async (customerId: number) => {
      const response = await apiRequest('POST', '/api/customers/sms-payment-reminder', {
        customerId,
        language
      });
      return response.json();
    },
    onSuccess: (data) => {
      toast({
        title: t('SMS Sent', 'SMS அனுப்பப்பட்டது'),
        description: data.message,
      });
    },
    onError: (error: Error) => {
      toast({
        title: t('SMS Failed', 'SMS தோல்வி'),
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  // Bulk SMS reminder mutation
  const bulkReminderMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest('POST', '/api/customers/bulk-sms-reminders', {
        customerIds: selectedCustomers,
        language,
        minOutstanding
      });
      return response.json();
    },
    onSuccess: (data) => {
      toast({
        title: data.success ? 
          t('Bulk SMS Sent', 'மொத்த SMS அனுப்பப்பட்டது') : 
          t('SMS Issue', 'SMS பிரச்சனை'),
        description: data.message,
        variant: data.success ? 'default' : 'destructive',
      });
      setSelectedCustomers([]);
    },
    onError: (error: Error) => {
      toast({
        title: t('Bulk SMS Failed', 'மொத்த SMS தோல்வி'),
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  // Daily report SMS mutation
  const dailyReportMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest('POST', '/api/reports/daily-sms', {
        adminMobile,
        language
      });
      return response.json();
    },
    onSuccess: (data) => {
      toast({
        title: t('Daily Report Sent', 'தினசரி அறிக்கை அனுப்பப்பட்டது'),
        description: data.message,
      });
    },
    onError: (error: Error) => {
      toast({
        title: t('Report SMS Failed', 'அறிக்கை SMS தோல்வி'),
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  // Test SMS mutation
  const testSmsMutation = useMutation({
    mutationFn: async ({ mobile, message }: { mobile: string, message: string }) => {
      const response = await apiRequest('POST', '/api/test-sms', {
        mobile,
        message
      });
      return response.json();
    },
    onSuccess: (data) => {
      toast({
        title: t('Test SMS Sent', 'சோதனை SMS அனுப்பப்பட்டது'),
        description: `${data.message} to ${data.mobile}`,
      });
    },
    onError: (error: Error) => {
      toast({
        title: t('Test SMS Failed', 'சோதனை SMS தோல்வி'),
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  const handleCustomerToggle = (customerId: number) => {
    setSelectedCustomers(prev => 
      prev.includes(customerId)
        ? prev.filter(id => id !== customerId)
        : [...prev, customerId]
    );
  };

  const selectAllCustomers = () => {
    const eligibleCustomers = customersWithBalance
      .filter(c => parseFloat(c.currentBalance || '0') >= minOutstanding)
      .map(c => c.id);
    setSelectedCustomers(eligibleCustomers);
  };

  const clearSelection = () => {
    setSelectedCustomers([]);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center space-x-2">
        <MessageSquare className="h-6 w-6 text-blue-600" />
        <h2 className="text-2xl font-bold text-gray-800">
          {t('MTech WhatsApp Notifications', 'MTech WhatsApp அறிவிப்புகள்')}
        </h2>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Payment Reminders */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <AlertCircle className="h-5 w-5 text-orange-600" />
              <span>{t('MTech Payment Reminders', 'MTech பணம் செலுத்துதல் நினைவூட்டல்கள்')}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Language Selection */}
            <div className="space-y-2">
              <Label>{t('Language', 'மொழி')}</Label>
              <Select value={language} onValueChange={(value: 'english' | 'tamil') => setLanguage(value)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="english">English</SelectItem>
                  <SelectItem value="tamil">தமிழ்</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Minimum Outstanding Filter */}
            <div className="space-y-2">
              <Label>{t('Minimum Outstanding Amount', 'குறைந்தபட்ச நிலுவைத் தொகை')}</Label>
              <Input
                type="number"
                value={minOutstanding}
                onChange={(e) => setMinOutstanding(parseFloat(e.target.value) || 0)}
                placeholder="100"
              />
            </div>

            {/* Customer Selection */}
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <Label>{t('Select Customers', 'வாடிக்கையாளர்களைத் தேர்ந்தெடுக்கவும்')}</Label>
                <div className="space-x-2">
                  <Button variant="outline" size="sm" onClick={selectAllCustomers}>
                    {t('Select All', 'அனைத்தையும் தேர்ந்தெடுக்கவும்')}
                  </Button>
                  <Button variant="outline" size="sm" onClick={clearSelection}>
                    {t('Clear', 'அழிக்கவும்')}
                  </Button>
                </div>
              </div>
              
              <div className="max-h-64 overflow-y-auto border rounded-lg p-3 space-y-2">
                {customersWithBalance
                  .filter(customer => parseFloat(String(customer.currentBalance ?? '0')) >= minOutstanding)
                  .map(customer => (
                    <div key={customer.id} className="flex items-center justify-between space-x-2 p-2 border rounded">
                      <div className="flex items-center space-x-2">
                        <Checkbox
                          checked={selectedCustomers.includes(customer.id)}
                          onCheckedChange={() => handleCustomerToggle(customer.id)}
                        />
                        <div>
                          <div className="font-medium text-sm">{customer.name}</div>
                          <div className="text-xs text-gray-500">{customer.mobile}</div>
                        </div>
                      </div>
                      <div className="text-right">
                        <Badge variant="destructive">
                          ₹{parseFloat(String(customer.currentBalance ?? '0')).toFixed(2)}
                        </Badge>
                        <Button
                          size="sm"
                          variant="outline"
                          className="ml-2"
                          onClick={() => singleReminderMutation.mutate(customer.id)}
                          disabled={singleReminderMutation.isPending}
                        >
                          <Send className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>

            {/* Bulk Send Button */}
            <Button
              onClick={() => bulkReminderMutation.mutate()}
              disabled={selectedCustomers.length === 0 || bulkReminderMutation.isPending}
              className="w-full"
            >
              <Users className="h-4 w-4 mr-2" />
              {t(`Send via MTech (${selectedCustomers.length})`, `MTech மூலம் அனுப்பவும் (${selectedCustomers.length})`)}
            </Button>
          </CardContent>
        </Card>

        {/* Daily Reports */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <TrendingUp className="h-5 w-5 text-green-600" />
              <span>{t('Daily MTech Reports', 'தினசரி MTech அறிக்கைகள்')}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>{t('Admin Mobile Number', 'நிர்வாக மொபைல் எண்')}</Label>
              <Input
                type="tel"
                value={adminMobile}
                onChange={(e) => setAdminMobile(e.target.value)}
                placeholder="+91XXXXXXXXXX"
              />
            </div>

            <div className="space-y-2">
              <Label>{t('Report Language', 'அறிக்கை மொழி')}</Label>
              <Select value={language} onValueChange={(value: 'english' | 'tamil') => setLanguage(value)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="english">English</SelectItem>
                  <SelectItem value="tamil">தமிழ்</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Button
              onClick={() => dailyReportMutation.mutate()}
              disabled={!adminMobile || dailyReportMutation.isPending}
              className="w-full mb-4"
            >
              <Calendar className="h-4 w-4 mr-2" />
              {t('Send Daily Report', 'தினசரி அறிக்கையை அனுப்பவும்')}
            </Button>

            {/* Test MTech Button */}
            <Button
              onClick={() => {
                if (adminMobile) {
                  testSmsMutation.mutate({ mobile: adminMobile, message: "Test message from Fish Market PRO via MTech. Testing WhatsApp delivery!" });
                }
              }}
              disabled={!adminMobile || testSmsMutation.isPending}
              variant="outline"
              className="w-full"
            >
              <Send className="h-4 w-4 mr-2" />
              {t('Test MTech WhatsApp', 'MTech WhatsApp சோதிக்கவும்')}
            </Button>
            
            {/* MTech Configuration Display */}
            <div className="bg-purple-50 border border-purple-200 rounded-lg p-3">
              <div className="text-sm font-medium text-purple-800 mb-2">
                {t('MTech Configuration', 'MTech கட்டமைப்பு')}
              </div>
              <div className="text-xs text-purple-700 space-y-1">
                <div><strong>{t('API URL:', 'API URL:')}</strong> wa.mtechlivedemo.com</div>
                <div><strong>{t('Instance ID:', 'Instance ID:')}</strong> 688C69DADB1E2</div>
                <div><strong>{t('Access Token:', 'Access Token:')}</strong> 688c6784c9183</div>
                <div className="text-xs text-green-600 mt-2 font-medium">
                  ✅ {t('MTech fully configured - Ready for WhatsApp', 'MTech முழுமையாக கட்டமைக்கப்பட்டது - WhatsApp தயார்')}
                </div>
              </div>
            </div>

            <div className="text-sm text-gray-600 bg-blue-50 p-3 rounded">
              <strong>{t('Report includes:', 'அறிக்கையில் அடங்கியுள்ளவை:')}</strong>
              <ul className="mt-2 space-y-1 text-xs">
                <li>• {t('Total sales count and amount', 'மொத்த விற்பனை எண்ணிக்கை மற்றும் தொகை')}</li>
                <li>• {t('Total collections count and amount', 'மொத்த வசூல் எண்ணிக்கை மற்றும் தொகை')}</li>
                <li>• {t('Total outstanding amount', 'மொத்த நிலுவைத் தொகை')}</li>
              </ul>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* SMS Settings Info */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <MessageSquare className="h-5 w-5 text-green-600" />
            <span>{t('WhatsApp Notification Settings', 'WhatsApp அறிவிப்பு அமைப்புகள்')}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            <div className="text-center p-4 bg-green-50 rounded-lg">
              <div className="text-2xl font-bold text-green-600">WhatsApp</div>
              <div className="text-sm text-gray-600">{t('Sale Notifications', 'விற்பனை அறிவிப்புகள்')}</div>
              <div className="text-xs text-gray-500 mt-1">
                {t('Sent automatically after each sale via WhatsApp', 'ஒவ்வொரு விற்பனைக்குப் பிறகும் WhatsApp வழியாக தானாகவே அனுப்பப்படும்')}
              </div>
            </div>
            
            <div className="text-center p-4 bg-blue-50 rounded-lg">
              <div className="text-2xl font-bold text-blue-600">Auto</div>
              <div className="text-sm text-gray-600">{t('Payment Receipts', 'பணம் செலுத்துதல் ரசீதுகள்')}</div>
              <div className="text-xs text-gray-500 mt-1">
                {t('Sent automatically after payment collection', 'பணம் வசூலித்த பிறகு தானாகவே அனுப்பப்படும்')}
              </div>
            </div>
            
            <div className="text-center p-4 bg-orange-50 rounded-lg">
              <div className="text-2xl font-bold text-orange-600">Manual</div>
              <div className="text-sm text-gray-600">{t('Payment Reminders', 'பணம் செலுத்துதல் நினைவூட்டல்கள்')}</div>
              <div className="text-xs text-gray-500 mt-1">
                {t('Send manually using controls above', 'மேலே உள்ள கட்டுப்பாடுகளைப் பயன்படுத்தி கைமுறையாக அனுப்பவும்')}
              </div>
            </div>
          </div>
          
          {/* MTech Integration Notice */}
          <div className="bg-green-50 border border-green-200 rounded-lg p-4">
            <div className="flex items-start space-x-2">
              <AlertCircle className="h-5 w-5 text-green-600 mt-0.5" />
              <div>
                <div className="font-medium text-green-800">
                  {t('MTech WhatsApp Business Platform', 'MTech WhatsApp வணிக தளம்')}
                </div>
                <div className="text-sm text-green-700 mt-1 space-y-1">
                  <div>• <strong>{t('WhatsApp Focus:', 'WhatsApp கவனம்:')}</strong> {t('Specialized WhatsApp Business API provider', 'சிறப்பு WhatsApp வணிக API வழங்குநர்')}</div>
                  <div>• <strong>{t('Indian Networks:', 'இந்திய நெட்வொர்க்குகள்:')}</strong> {t('Optimized for Indian mobile networks with better delivery rates', 'சிறந்த டெலிவரி விகிதங்களுடன் இந்திய மொபைல் நெட்வொர்க்குகளுக்கு உகந்தது')}</div>
                  <div>• <strong>{t('Rich Messaging:', 'பணக்கார செய்தி:')}</strong> {t('Support for formatted text, emojis and structured messages', 'வடிவமைக்கப்பட்ட உரை, emojis மற்றும் கட்டமைக்கப்பட்ட செய்திகளுக்கான ஆதரவு')}</div>
                  <div>• <strong>{t('Rate Limiting:', 'வர்ணனம் வரம்பு:')}</strong> {t('5-second delay between messages prevents API blocking', 'செய்திகளுக்கு இடையே 5-வினாடி தாமதம் API தடுப்பைத் தடுக்கிறது')}</div>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}