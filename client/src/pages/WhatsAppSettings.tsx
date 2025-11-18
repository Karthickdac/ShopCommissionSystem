import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/queryClient';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/use-auth';
import { Shield, MessageSquare, Settings, TestTube, Smartphone } from 'lucide-react';

interface WhatsAppConfig {
  provider: 'mtech' | 'gupshup';
  isEnabled: boolean;
  isTestMode: boolean;
  defaultLanguage: 'tamil' | 'english';
  // MTech config
  mtechInstanceId?: string;
  mtechAccessToken?: string;
  mtechApiUrl?: string;
  // Gupshup config
  gupshupApiKey?: string;
  gupshupAppName?: string;
  gupshupSource?: string;
  gupshupWabaId?: string;
  gupshupBmId?: string;
}

export default function WhatsAppSettings() {
  const { toast } = useToast();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [testMessage, setTestMessage] = useState('');
  const [testMobile, setTestMobile] = useState('');

  // Get current WhatsApp settings
  const { data: settings, isLoading } = useQuery({
    queryKey: ['whatsapp-settings', user?.shopId],
    queryFn: async () => {
      const res = await fetch(`/api/whatsapp/settings/${user?.shopId}`);
      if (!res.ok) throw new Error('Failed to fetch settings');
      return res.json();
    }
  });

  // Save settings mutation
  const saveSettingsMutation = useMutation({
    mutationFn: async (data: Partial<WhatsAppConfig>) => {
      const res = await apiRequest('POST', `/api/whatsapp/settings/${user?.shopId}`, data);
      return res.json();
    },
    onSuccess: () => {
      toast({ description: 'WhatsApp settings saved successfully!' });
      queryClient.invalidateQueries({ queryKey: ['whatsapp-settings'] });
    },
    onError: (error: any) => {
      toast({ 
        variant: 'destructive',
        description: error.message || 'Failed to save WhatsApp settings'
      });
    }
  });

  // Test connection mutation
  const testConnectionMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest('POST', `/api/whatsapp/test/${user?.shopId}`);
      return res.json();
    },
    onSuccess: (data: any) => {
      toast({ 
        variant: data.success ? 'default' : 'destructive',
        description: data.message 
      });
    }
  });

  // Send test message mutation
  const sendTestMessageMutation = useMutation({
    mutationFn: async (data: { mobile: string; message: string }) => {
      const res = await apiRequest('POST', `/api/whatsapp/send-message/${user?.shopId}`, data);
      return res.json();
    },
    onSuccess: (data: any) => {
      toast({ 
        variant: data.success ? 'default' : 'destructive',
        description: data.message 
      });
      setTestMessage('');
      setTestMobile('');
    }
  });

  // Clear cache mutation
  const clearCacheMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest('POST', `/api/whatsapp/clear-cache/${user?.shopId}`);
      return res.json();
    },
    onSuccess: () => {
      toast({ description: 'WhatsApp cache cleared successfully!' });
    }
  });

  const handleSaveSettings = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    
    const data: Partial<WhatsAppConfig> = {
      provider: formData.get('provider') as 'mtech' | 'gupshup',
      isEnabled: formData.get('isEnabled') === 'on',
      isTestMode: formData.get('isTestMode') === 'on',
      defaultLanguage: formData.get('defaultLanguage') as 'tamil' | 'english',
    };

    // Add provider-specific fields
    if (data.provider === 'mtech') {
      data.mtechInstanceId = formData.get('mtechInstanceId') as string;
      data.mtechAccessToken = formData.get('mtechAccessToken') as string;
      data.mtechApiUrl = formData.get('mtechApiUrl') as string;
    } else if (data.provider === 'gupshup') {
      data.gupshupApiKey = formData.get('gupshupApiKey') as string;
      data.gupshupAppName = formData.get('gupshupAppName') as string;
      data.gupshupSource = formData.get('gupshupSource') as string;
      data.gupshupWabaId = formData.get('gupshupWabaId') as string;
      data.gupshupBmId = formData.get('gupshupBmId') as string;
    }

    saveSettingsMutation.mutate(data);
  };

  if (isLoading) {
    return (
      <div className="container mx-auto p-6 space-y-6">
        <div className="animate-pulse space-y-4">
          <div className="h-8 bg-gray-200 rounded w-1/4"></div>
          <div className="h-64 bg-gray-200 rounded"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center gap-3 mb-6">
        <MessageSquare className="h-8 w-8 text-green-600" />
        <div>
          <h1 className="text-2xl font-bold">WhatsApp Settings</h1>
          <p className="text-muted-foreground">Configure WhatsApp integration for your shop</p>
        </div>
      </div>

      <Tabs defaultValue="configuration" className="space-y-6">
        <TabsList>
          <TabsTrigger value="configuration" className="flex items-center gap-2">
            <Settings className="h-4 w-4" />
            Configuration
          </TabsTrigger>
          <TabsTrigger value="testing" className="flex items-center gap-2">
            <TestTube className="h-4 w-4" />
            Testing
          </TabsTrigger>
          <TabsTrigger value="status" className="flex items-center gap-2">
            <Shield className="h-4 w-4" />
            Status
          </TabsTrigger>
        </TabsList>

        <TabsContent value="configuration" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>WhatsApp Provider Configuration</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveSettings} className="space-y-6">
                {/* Basic Settings */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="provider">Provider</Label>
                    <Select name="provider" defaultValue={settings?.provider || 'mtech'}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="mtech">MTech WhatsApp</SelectItem>
                        <SelectItem value="gupshup">Gupshup</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="defaultLanguage">Default Language</Label>
                    <Select name="defaultLanguage" defaultValue={settings?.defaultLanguage || 'tamil'}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="tamil">Tamil</SelectItem>
                        <SelectItem value="english">English</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Switches */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="flex items-center space-x-2">
                    <Switch name="isEnabled" defaultChecked={settings?.isEnabled} />
                    <Label htmlFor="isEnabled">Enable WhatsApp</Label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <Switch name="isTestMode" defaultChecked={settings?.isTestMode} />
                    <Label htmlFor="isTestMode">Test Mode</Label>
                  </div>
                </div>

                {/* MTech Configuration */}
                <div className="space-y-4">
                  <h3 className="text-lg font-semibold">MTech Configuration</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="mtechInstanceId">Instance ID</Label>
                      <Input 
                        name="mtechInstanceId" 
                        defaultValue={settings?.mtechInstanceId}
                        placeholder="688C69DADB1E2"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="mtechAccessToken">Access Token / API Key</Label>
                      <Input 
                        name="mtechAccessToken" 
                        type="password"
                        defaultValue={settings?.mtechAccessToken}
                        placeholder="Enter your MTech access token"
                      />
                      <p className="text-xs text-muted-foreground">Keep this secure - it's encrypted in the database</p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="mtechApiUrl">API URL</Label>
                      <Input 
                        name="mtechApiUrl" 
                        defaultValue={settings?.mtechApiUrl}
                        placeholder="https://wa.mtechlivedemo.com/api/send"
                      />
                    </div>
                  </div>
                </div>

                {/* Gupshup Configuration */}
                <div className="space-y-4">
                  <h3 className="text-lg font-semibold">Gupshup Configuration</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="gupshupApiKey">API Key</Label>
                      <Input 
                        name="gupshupApiKey" 
                        type="password"
                        defaultValue={settings?.gupshupApiKey}
                        placeholder="Enter your Gupshup API key"
                      />
                      <p className="text-xs text-muted-foreground">Keep this secure - it's encrypted in the database</p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="gupshupAppName">App Name</Label>
                      <Input 
                        name="gupshupAppName" 
                        defaultValue={settings?.gupshupAppName}
                        placeholder="Your Gupshup App Name"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="gupshupSource">Source Number</Label>
                      <Input 
                        name="gupshupSource" 
                        defaultValue={settings?.gupshupSource}
                        placeholder="919876543210"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="gupshupWabaId">WABA ID</Label>
                      <Input 
                        name="gupshupWabaId" 
                        defaultValue={settings?.gupshupWabaId}
                        placeholder="WhatsApp Business Account ID"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="gupshupBmId">Business Manager ID</Label>
                      <Input 
                        name="gupshupBmId" 
                        defaultValue={settings?.gupshupBmId}
                        placeholder="Business Manager ID"
                      />
                    </div>
                  </div>
                </div>

                <Button 
                  type="submit" 
                  disabled={saveSettingsMutation.isPending}
                  className="w-full md:w-auto"
                >
                  {saveSettingsMutation.isPending ? 'Saving...' : 'Save Settings'}
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="testing" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Connection Test</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground mb-4">
                  Test if your WhatsApp API configuration is working correctly.
                </p>
                <Button 
                  onClick={() => testConnectionMutation.mutate()}
                  disabled={testConnectionMutation.isPending}
                  variant="outline"
                  className="w-full"
                >
                  {testConnectionMutation.isPending ? 'Testing...' : 'Test Connection'}
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Send Test Message</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="testMobile">Mobile Number</Label>
                  <Input 
                    value={testMobile}
                    onChange={(e) => setTestMobile(e.target.value)}
                    placeholder="919876543210"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="testMessage">Test Message</Label>
                  <Input 
                    value={testMessage}
                    onChange={(e) => setTestMessage(e.target.value)}
                    placeholder="Hello! This is a test message."
                  />
                </div>
                <Button 
                  onClick={() => sendTestMessageMutation.mutate({ mobile: testMobile, message: testMessage })}
                  disabled={sendTestMessageMutation.isPending || !testMobile || !testMessage}
                  className="w-full"
                >
                  {sendTestMessageMutation.isPending ? 'Sending...' : 'Send Test Message'}
                </Button>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="status" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>System Status</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="text-center">
                  <Badge variant={settings?.isEnabled ? "default" : "secondary"}>
                    {settings?.isEnabled ? 'Enabled' : 'Disabled'}
                  </Badge>
                  <p className="text-sm text-muted-foreground mt-1">WhatsApp Status</p>
                </div>
                <div className="text-center">
                  <Badge variant={settings?.isTestMode ? "outline" : "default"}>
                    {settings?.isTestMode ? 'Test Mode' : 'Production'}
                  </Badge>
                  <p className="text-sm text-muted-foreground mt-1">Environment</p>
                </div>
                <div className="text-center">
                  <Badge variant="outline">
                    {settings?.provider?.toUpperCase() || 'Not Set'}
                  </Badge>
                  <p className="text-sm text-muted-foreground mt-1">Provider</p>
                </div>
              </div>

              <div className="pt-4 border-t">
                <Button 
                  onClick={() => clearCacheMutation.mutate()}
                  disabled={clearCacheMutation.isPending}
                  variant="outline"
                  size="sm"
                >
                  {clearCacheMutation.isPending ? 'Clearing...' : 'Clear Cache'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}