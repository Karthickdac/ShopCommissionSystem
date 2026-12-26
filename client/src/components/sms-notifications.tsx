import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'wouter';
import { useLanguage } from '@/lib/language-context';
import { useAuth } from '@/hooks/use-auth';
import { apiRequest } from '@/lib/queryClient';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { toast } from '@/hooks/use-toast';
import { MessageSquare, Send, Users, AlertCircle, TrendingUp, Calendar, CheckCircle2, Settings } from 'lucide-react';
import type { CustomerWithBalance } from "@/types/api";

interface WebStatus {
  state: string;
  paired: boolean;
  connectedNumber: string | null;
  connectedName: string | null;
  lastError: string | null;
}

interface MessageLogRow {
  id: number;
  activity: string;
  recipient: string;
  status: string;
  error: string | null;
  createdAt: string;
}

/**
 * WhatsApp Notifications — everything sends through the shop's own
 * WhatsApp Web (QR-paired business number) queue: payment reminders to
 * selected known customers, daily summary to admin, and a test message.
 * Transactional only, paced one-by-one with the daily cap from settings.
 */
export function SMSNotifications() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const shopId = user?.shopId;

  const [selectedCustomers, setSelectedCustomers] = useState<number[]>([]);
  const [adminMobile, setAdminMobile] = useState('');
  const [language, setLanguage] = useState<'english' | 'tamil'>('tamil');
  const [minOutstanding, setMinOutstanding] = useState(100);

  useEffect(() => {
    if ((user as any)?.mobile && !adminMobile) setAdminMobile((user as any).mobile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(user as any)?.mobile]);

  const { data: whatsappSettings } = useQuery<{ defaultLanguage?: 'english' | 'tamil'; web?: WebStatus }>({
    queryKey: ['/api/whatsapp/settings', shopId],
    enabled: !!shopId,
    queryFn: async () => {
      const res = await fetch(`/api/whatsapp/settings/${shopId}`, { credentials: 'include' });
      if (!res.ok) throw new Error('Failed to fetch WhatsApp settings');
      return res.json();
    },
  });

  useEffect(() => {
    if (whatsappSettings?.defaultLanguage) setLanguage(whatsappSettings.defaultLanguage);
  }, [whatsappSettings]);

  const { data: webStatus } = useQuery<WebStatus>({
    queryKey: ['whatsapp-web-status', shopId],
    enabled: !!shopId,
    refetchInterval: 15000,
    queryFn: async () => {
      const res = await fetch(`/api/whatsapp/web/status/${shopId}`, { credentials: 'include' });
      if (!res.ok) throw new Error('Failed to fetch WhatsApp status');
      return res.json();
    },
  });
  const status = webStatus ?? whatsappSettings?.web;
  const connected = status?.state === 'connected';

  const { data: customers = [] } = useQuery<CustomerWithBalance[]>({
    queryKey: ['/api/customers'],
  });
  const customersWithBalance = customers.filter(
    (c) => parseFloat(String(c.currentBalance ?? '0')) > 0,
  );
  const eligible = customersWithBalance.filter(
    (c) => parseFloat(String(c.currentBalance ?? '0')) >= minOutstanding,
  );

  const { data: messages = [] } = useQuery<MessageLogRow[]>({
    queryKey: ['whatsapp-messages', shopId],
    enabled: !!shopId,
    refetchInterval: 15000,
    queryFn: async () => {
      const res = await fetch(`/api/whatsapp/messages/${shopId}?limit=15`, { credentials: 'include' });
      if (!res.ok) throw new Error('Failed to fetch messages');
      return res.json();
    },
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['whatsapp-messages', shopId] });
    queryClient.invalidateQueries({ queryKey: ['whatsapp-web-status', shopId] });
  };

  const singleReminderMutation = useMutation({
    mutationFn: async (customerId: number) => {
      const response = await apiRequest('POST', '/api/customers/payment-reminder', { customerId, language });
      return response.json();
    },
    onSuccess: (data: any) => {
      toast({
        title: data.sent ? t('Reminder sent', 'நினைவூட்டல் அனுப்பப்பட்டது') : t('Reminder queued', 'நினைவூட்டல் வரிசையில் உள்ளது'),
        description: data.message,
      });
      invalidate();
    },
    onError: (error: Error) => toast({ title: t('Reminder failed', 'நினைவூட்டல் தோல்வி'), description: error.message, variant: 'destructive' }),
  });

  const bulkReminderMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest('POST', '/api/customers/bulk-sms-reminders', {
        customerIds: selectedCustomers,
        language,
        minOutstanding,
      });
      return response.json();
    },
    onSuccess: (data: any) => {
      toast({
        title: data.success ? t('Reminders queued', 'நினைவூட்டல்கள் வரிசையில் உள்ளன') : t('Reminder issue', 'நினைவூட்டல் பிரச்சனை'),
        description: data.message,
        variant: data.success ? 'default' : 'destructive',
      });
      setSelectedCustomers([]);
      invalidate();
    },
    onError: (error: Error) => toast({ title: t('Reminders failed', 'நினைவூட்டல்கள் தோல்வி'), description: error.message, variant: 'destructive' }),
  });

  const dailyReportMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest('POST', '/api/reports/daily-sms', { adminMobile, language });
      return response.json();
    },
    onSuccess: (data: any) => {
      toast({ title: t('Daily report queued', 'தினசரி அறிக்கை வரிசையில் உள்ளது'), description: data.message });
      invalidate();
    },
    onError: (error: Error) => toast({ title: t('Daily report failed', 'தினசரி அறிக்கை தோல்வி'), description: error.message, variant: 'destructive' }),
  });

  const testMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest('POST', `/api/whatsapp/send-message/${shopId}`, {
        mobile: adminMobile,
        message: t(
          'Hello! This is a test message from your shop. WhatsApp sending is working.',
          'வணக்கம்! இது உங்கள் கடையிலிருந்து சோதனை செய்தி. WhatsApp அனுப்புதல் வேலை செய்கிறது.',
        ),
      });
      return response.json();
    },
    onSuccess: (data: any) => {
      toast({
        title: data.sent ? t('Test message sent', 'சோதனை செய்தி அனுப்பப்பட்டது') : t('Test message queued', 'சோதனை செய்தி வரிசையில் உள்ளது'),
        description: data.message,
      });
      invalidate();
    },
    onError: (error: Error) => toast({ title: t('Test message failed', 'சோதனை செய்தி தோல்வி'), description: error.message, variant: 'destructive' }),
  });

  const handleCustomerToggle = (customerId: number) =>
    setSelectedCustomers((prev) =>
      prev.includes(customerId) ? prev.filter((id) => id !== customerId) : [...prev, customerId],
    );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center space-x-2">
          <MessageSquare className="h-6 w-6 text-emerald-600" />
          <h2 className="text-2xl font-bold">{t('WhatsApp Notifications', 'WhatsApp அறிவிப்புகள்')}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {connected ? (
            <Badge className="bg-emerald-600 hover:bg-emerald-600">
              <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
              {t('Connected', 'இணைக்கப்பட்டது')}{status?.connectedNumber ? ` · ${status.connectedNumber}` : ''}
            </Badge>
          ) : (
            <Badge variant="outline">{status?.paired ? t('Paired — reconnecting', 'இணைக்கப்பட்டது — மீண்டும் இணைக்கிறது') : t('Not connected', 'இணைக்கப்படவில்லை')}</Badge>
          )}
          <Button asChild variant="outline" size="sm">
            <Link href="/whatsapp-settings">
              <Settings className="mr-1 h-4 w-4" />
              {t('WhatsApp Settings', 'WhatsApp அமைப்புகள்')}
            </Link>
          </Button>
        </div>
      </div>

      {!connected && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          {t(
            'Your shop WhatsApp is not connected right now. Messages will stay queued until it reconnects — connect by QR in WhatsApp Settings.',
            'உங்கள் கடை WhatsApp தற்போது இணைக்கப்படவில்லை. மீண்டும் இணையும் வரை செய்திகள் வரிசையில் இருக்கும் — WhatsApp அமைப்புகளில் QR மூலம் இணைக்கவும்.',
          )}
          {status?.lastError ? <div className="mt-1 text-destructive">{status.lastError}</div> : null}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Payment reminders */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <AlertCircle className="h-5 w-5 text-orange-600" />
              <span>{t('Payment Reminders', 'பணம் செலுத்துதல் நினைவூட்டல்கள்')}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>{t('Language', 'மொழி')}</Label>
              <Select value={language} onValueChange={(value: 'english' | 'tamil') => setLanguage(value)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="english">English</SelectItem>
                  <SelectItem value="tamil">தமிழ்</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>{t('Minimum Outstanding Amount', 'குறைந்தபட்ச நிலுவைத் தொகை')}</Label>
              <Input type="number" value={minOutstanding} onChange={(e) => setMinOutstanding(parseFloat(e.target.value) || 0)} placeholder="100" />
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <Label>{t('Select Customers', 'வாடிக்கையாளர்களைத் தேர்ந்தெடுக்கவும்')} ({eligible.length})</Label>
                <div className="space-x-2">
                  <Button variant="outline" size="sm" onClick={() => setSelectedCustomers(eligible.map((c) => c.id))}>
                    {t('Select All', 'அனைத்தையும் தேர்ந்தெடுக்கவும்')}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setSelectedCustomers([])}>
                    {t('Clear', 'அழிக்கவும்')}
                  </Button>
                </div>
              </div>

              <div className="max-h-64 overflow-y-auto border rounded-lg p-3 space-y-2">
                {eligible.length === 0 && (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    {t('No customers with outstanding balance above the minimum.', 'குறைந்தபட்சத்திற்கு மேல் நிலுவை உள்ள வாடிக்கையாளர்கள் இல்லை.')}
                  </p>
                )}
                {eligible.map((customer) => (
                  <div key={customer.id} className="flex items-center justify-between gap-2 p-2 border rounded">
                    <div className="flex items-center space-x-2 min-w-0">
                      <Checkbox
                        checked={selectedCustomers.includes(customer.id)}
                        onCheckedChange={() => handleCustomerToggle(customer.id)}
                      />
                      <div className="min-w-0">
                        <div className="font-medium text-sm truncate">{customer.name}</div>
                        <div className="text-xs text-muted-foreground">{customer.mobile || t('No mobile', 'மொபைல் இல்லை')}</div>
                      </div>
                    </div>
                    <div className="flex items-center shrink-0">
                      <Badge variant="destructive">
                        ₹{parseFloat(String(customer.currentBalance ?? '0')).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        className="ml-2"
                        onClick={() => singleReminderMutation.mutate(customer.id)}
                        disabled={singleReminderMutation.isPending || !customer.mobile}
                        aria-label={t('Send reminder', 'நினைவூட்டல் அனுப்பு')}
                      >
                        <Send className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <Button
              onClick={() => {
                if (window.confirm(t(
                  `Send payment reminders on WhatsApp to ${selectedCustomers.length} selected customer(s)? They are sent one-by-one with pacing.`,
                  `தேர்ந்தெடுக்கப்பட்ட ${selectedCustomers.length} வாடிக்கையாளர்களுக்கு WhatsApp-இல் நினைவூட்டல் அனுப்பவா? ஒவ்வொன்றாக இடைவெளியுடன் அனுப்பப்படும்.`,
                ))) bulkReminderMutation.mutate();
              }}
              disabled={selectedCustomers.length === 0 || bulkReminderMutation.isPending}
              className="w-full bg-emerald-600 hover:bg-emerald-700"
            >
              <Users className="h-4 w-4 mr-2" />
              {t(`Send via WhatsApp (${selectedCustomers.length})`, `WhatsApp மூலம் அனுப்பவும் (${selectedCustomers.length})`)}
            </Button>
            <p className="text-xs text-muted-foreground">
              {t('Reminders to your known customers only — no bulk marketing. Pacing and daily cap apply from WhatsApp Settings.',
                 'உங்கள் வாடிக்கையாளர்களுக்கு மட்டும் — மொத்த சந்தைப்படுத்தல் இல்லை. இடைவெளி மற்றும் தினசரி வரம்பு பொருந்தும்.')}
            </p>
          </CardContent>
        </Card>

        {/* Daily report + test */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <TrendingUp className="h-5 w-5 text-emerald-600" />
              <span>{t('Daily Report & Test', 'தினசரி அறிக்கை & சோதனை')}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>{t('Admin Mobile Number', 'நிர்வாக மொபைல் எண்')}</Label>
              <Input type="tel" value={adminMobile} onChange={(e) => setAdminMobile(e.target.value)} placeholder="98765 43210" inputMode="tel" />
            </div>

            <Button
              onClick={() => dailyReportMutation.mutate()}
              disabled={!adminMobile || dailyReportMutation.isPending}
              className="w-full bg-emerald-600 hover:bg-emerald-700"
            >
              <Calendar className="h-4 w-4 mr-2" />
              {t('Send Daily Report on WhatsApp', 'தினசரி அறிக்கையை WhatsApp-இல் அனுப்பவும்')}
            </Button>

            <Button
              onClick={() => testMutation.mutate()}
              disabled={!adminMobile || testMutation.isPending || !connected}
              variant="outline"
              className="w-full"
            >
              <Send className="h-4 w-4 mr-2" />
              {t('Send Test WhatsApp Message', 'சோதனை WhatsApp செய்தி அனுப்பவும்')}
            </Button>
            {!connected && (
              <p className="text-sm text-amber-600">
                {t('Test sending unlocks when WhatsApp shows Connected.', 'WhatsApp Connected என்று காட்டும்போது சோதனை அனுப்பலாம்.')}
              </p>
            )}

            <div className="text-sm bg-muted/50 p-3 rounded">
              <strong>{t('Daily report includes:', 'தினசரி அறிக்கையில் அடங்கியுள்ளவை:')}</strong>
              <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                <li>• {t('Total sales count and amount', 'மொத்த விற்பனை எண்ணிக்கை மற்றும் தொகை')}</li>
                <li>• {t('Total collections count and amount', 'மொத்த வசூல் எண்ணிக்கை மற்றும் தொகை')}</li>
                <li>• {t('Total outstanding amount', 'மொத்த நிலுவைத் தொகை')}</li>
              </ul>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent message log */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <MessageSquare className="h-5 w-5 text-emerald-600" />
            <span>{t('Recent WhatsApp Messages', 'சமீபத்திய WhatsApp செய்திகள்')}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {messages.length > 0 ? (
            <ul className="divide-y">
              {messages.map((row) => (
                <li key={row.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {row.activity.replace(/_/g, ' ')}
                      <span className="ml-2 font-normal text-muted-foreground">{row.recipient}</span>
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {new Date(row.createdAt).toLocaleString('en-IN')}
                      {row.error ? ` · ${row.error}` : ''}
                    </p>
                  </div>
                  <Badge
                    variant={row.status === 'sent' ? 'default' : row.status === 'failed' ? 'destructive' : 'secondary'}
                    className={row.status === 'sent' ? 'bg-emerald-600 hover:bg-emerald-600' : ''}
                  >
                    {row.status}
                  </Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {t('No WhatsApp messages yet. Bills, receipts and reminders will appear here.', 'இன்னும் WhatsApp செய்திகள் இல்லை. பில்கள், ரசீதுகள், நினைவூட்டல்கள் இங்கே தோன்றும்.')}
            </p>
          )}
          <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="text-center p-4 bg-emerald-600/5 rounded-lg">
              <div className="text-lg font-bold text-emerald-700">WhatsApp Web</div>
              <div className="text-sm text-muted-foreground">{t('Your business number, QR-paired', 'உங்கள் வணிக எண், QR இணைப்பு')}</div>
            </div>
            <div className="text-center p-4 bg-blue-600/5 rounded-lg">
              <div className="text-lg font-bold text-blue-700">{t('Auto', 'தானியங்கி')}</div>
              <div className="text-sm text-muted-foreground">{t('Sale bills & collection receipts', 'விற்பனை பில்கள் & வசூல் ரசீதுகள்')}</div>
            </div>
            <div className="text-center p-4 bg-orange-600/5 rounded-lg">
              <div className="text-lg font-bold text-orange-700">{t('Manual', 'கைமுறை')}</div>
              <div className="text-sm text-muted-foreground">{t('Payment reminders from this page', 'இந்தப் பக்கத்திலிருந்து நினைவூட்டல்கள்')}</div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
