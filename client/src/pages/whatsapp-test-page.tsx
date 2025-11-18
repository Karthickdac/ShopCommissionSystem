import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { apiRequest } from '@/lib/queryClient';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/use-auth';
import { Loader2, MessageCircle, Phone, CheckCircle, XCircle } from 'lucide-react';

export default function WhatsAppTestPage() {
  const { user } = useAuth();
  const [mobile, setMobile] = useState('');
  const [message, setMessage] = useState('🐟 *KMM FISH TRADERS* 🐟\n\nTest message from Fish Trading System!\n\n📞 Contact: 9994646156, 7358337470\n🏪 KMM FISH TRADERS');
  const [isImageTestLoading, setIsImageTestLoading] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [testResults, setTestResults] = useState<Array<{
    mobile: string;
    success: boolean;
    timestamp: string;
    error?: string;
  }>>([]);
  const { toast } = useToast();

  // Fetch WhatsApp settings
  const { data: settings } = useQuery({
    queryKey: ['whatsapp-settings', user?.shopId],
    queryFn: async () => {
      const res = await fetch(`/api/whatsapp/settings/${user?.shopId}`);
      if (!res.ok) return null;
      return res.json();
    }
  });

  const sendTestMessage = async () => {
    if (!mobile.trim()) {
      toast({
        title: "Error",
        description: "Please enter a mobile number",
        variant: "destructive",
      });
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetch('/api/test-whatsapp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mobile: mobile.trim(),
          message: message.trim()
        }),
      });

      const result = await response.json();

      const newResult = {
        mobile: mobile.trim(),
        success: result.success,
        timestamp: new Date().toLocaleString(),
        error: result.success ? undefined : result.message
      };

      setTestResults(prev => [newResult, ...prev]);

      if (result.success) {
        toast({
          title: "Success",
          description: `Test WhatsApp message sent to ${mobile}`,
        });
      } else {
        toast({
          title: "Failed",
          description: result.message || "Failed to send test message",
          variant: "destructive",
        });
      }
    } catch (error: any) {
      const errorResult = {
        mobile: mobile.trim(),
        success: false,
        timestamp: new Date().toLocaleString(),
        error: error.message || 'Network error'
      };
      
      setTestResults(prev => [errorResult, ...prev]);
      
      toast({
        title: "Error",
        description: error.message || "Failed to send test message",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const sendImageTestMessage = async () => {
    setIsImageTestLoading(true);
    try {
      const response = await fetch('/api/test/whatsapp-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      const result = await response.json();

      const newResult = {
        mobile: "917010923391",
        success: result.success,
        timestamp: new Date().toLocaleString(),
        error: result.success ? undefined : result.error
      };

      setTestResults(prev => [newResult, ...prev]);

      if (result.success) {
        toast({
          title: "Success",
          description: "Image-based WhatsApp bill notification sent!",
        });
      } else {
        toast({
          title: "Failed",
          description: result.error || "Failed to send image notification",
          variant: "destructive",
        });
      }
    } catch (error: any) {
      const errorResult = {
        mobile: "917010923391",
        success: false,
        timestamp: new Date().toLocaleString(),
        error: error.message || 'Network error'
      };
      
      setTestResults(prev => [errorResult, ...prev]);
      
      toast({
        title: "Error",
        description: error.message || "Failed to send image notification",
        variant: "destructive",
      });
    } finally {
      setIsImageTestLoading(false);
    }
  };

  const clearResults = () => {
    setTestResults([]);
  };

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center space-x-2">
        <MessageCircle className="h-8 w-8" />
        <div>
          <h1 className="text-3xl font-bold">WhatsApp Service Test</h1>
          <p className="text-muted-foreground">
            Test the MTech WhatsApp integration to verify message delivery
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Test Form */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Phone className="h-5 w-5" />
              <span>Send Test Message</span>
            </CardTitle>
            <CardDescription>
              Send a test WhatsApp message to verify the service is working
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="mobile">Mobile Number</Label>
              <Input
                id="mobile"
                type="tel"
                placeholder="Enter mobile number (e.g., 9876543210)"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                className="font-mono"
              />
              <p className="text-sm text-muted-foreground">
                Enter 10-digit mobile number without country code
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="message">Test Message</Label>
              <Textarea
                id="message"
                placeholder="Enter test message..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={8}
                className="resize-none"
              />
            </div>

            <div className="space-y-3">
              <Button 
                onClick={sendTestMessage} 
                disabled={isLoading}
                className="w-full"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Sending...
                  </>
                ) : (
                  <>
                    <MessageCircle className="mr-2 h-4 w-4" />
                    Send Text Message
                  </>
                )}
              </Button>

              <Button 
                onClick={sendImageTestMessage} 
                disabled={isImageTestLoading}
                className="w-full bg-green-600 hover:bg-green-700"
                variant="secondary"
              >
                {isImageTestLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Generating Image...
                  </>
                ) : (
                  <>
                    📱 Send Bill Image Test
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Test Results */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Test Results</CardTitle>
                <CardDescription>
                  History of WhatsApp test messages
                </CardDescription>
              </div>
              {testResults.length > 0 && (
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={clearResults}
                >
                  Clear Results
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {testResults.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <MessageCircle className="h-12 w-12 mx-auto mb-4 opacity-50" />
                <p>No test results yet</p>
                <p className="text-sm">Send a test message to see results here</p>
              </div>
            ) : (
              <div className="space-y-3 max-h-96 overflow-y-auto">
                {testResults.map((result, index) => (
                  <div
                    key={index}
                    className={`p-3 rounded-lg border ${
                      result.success 
                        ? 'bg-green-50 border-green-200 dark:bg-green-950 dark:border-green-800'
                        : 'bg-red-50 border-red-200 dark:bg-red-950 dark:border-red-800'
                    }`}
                  >
                    <div className="flex items-center space-x-2 mb-2">
                      {result.success ? (
                        <CheckCircle className="h-4 w-4 text-green-600" />
                      ) : (
                        <XCircle className="h-4 w-4 text-red-600" />
                      )}
                      <span className="font-medium">{result.mobile}</span>
                      <span className="text-sm text-muted-foreground ml-auto">
                        {result.timestamp}
                      </span>
                    </div>
                    {result.error && (
                      <p className="text-sm text-red-600 dark:text-red-400">
                        {result.error}
                      </p>
                    )}
                    {result.success && (
                      <p className="text-sm text-green-600 dark:text-green-400">
                        Message sent successfully
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Service Information */}
      <Card>
        <CardHeader>
          <CardTitle>Service Information</CardTitle>
          <CardDescription>
            MTech WhatsApp API configuration details
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div>
              <strong>Instance ID:</strong> {settings?.mtechInstanceId || 'Not configured'}
            </div>
            <div>
              <strong>API Endpoint:</strong> {settings?.mtechApiUrl ? new URL(settings.mtechApiUrl).host : 'Not configured'}
            </div>
            <div>
              <strong>Message Format:</strong> Text messages with Unicode support
            </div>
            <div>
              <strong>Rate Limiting:</strong> 5 seconds between messages to same number
            </div>
            <div>
              <strong>Status:</strong> {settings?.isEnabled ? <span className="text-green-600">Enabled</span> : <span className="text-red-600">Disabled</span>}
            </div>
            <div>
              <strong>Provider:</strong> {settings?.provider?.toUpperCase() || 'Not configured'}
            </div>
          </div>
          
          <div className="mt-4 p-4 bg-yellow-50 dark:bg-yellow-950 rounded-lg">
            <h4 className="font-medium mb-2">Important Notes:</h4>
            <ul className="text-sm space-y-1 text-muted-foreground">
              <li>• Messages are sent via MTech WhatsApp Business API</li>
              <li>• Delivery depends on recipient's WhatsApp status and availability</li>
              <li>• API returns status 200 for successful submissions</li>
              <li>• Network timeouts may occur but messages may still be delivered</li>
            </ul>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}