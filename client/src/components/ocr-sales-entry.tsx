import { useState, useCallback } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Camera, Upload, FileImage, Loader2, Plus, Trash2, Save } from "lucide-react";
import { useLanguage } from "@/lib/language-context";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { Product, Customer, Party } from "@shared/schema";

/** One WhatsApp confirmation for a whole multi-item bill, after every line
 *  is saved (lines are posted with deferWhatsApp:true). Best-effort: returns
 *  an error string only for a genuine send failure worth warning about —
 *  WhatsApp not configured (501) / activity off (409) stays silent. */
async function sendBillWhatsAppConfirmation(billNo: string): Promise<string | null> {
  try {
    const res = await fetch("/api/sales/whatsapp-confirmation", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ billNo }),
    });
    if (res.ok) return null; // 200 sent / 202 queued
    if (res.status === 501 || res.status === 409) return null;
    const body = await res.json().catch(() => null);
    return body?.error || `WhatsApp confirmation failed (${res.status})`;
  } catch (error) {
    return error instanceof Error ? error.message : "WhatsApp confirmation failed";
  }
}

interface ParsedSaleItem {
  productName: string;
  productId?: number;
  quantity: string;
  price: string;
  total: string;
  confidence: number;
}

interface OCRResult {
  items: ParsedSaleItem[];
  totalAmount?: string;
  customerInfo?: string;
  date?: string;
  rawText: string;
}

export function OCRSalesEntry() {
  const { language, t } = useLanguage();
  const { toast } = useToast();
  
  // State
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [ocrResult, setOcrResult] = useState<OCRResult | null>(null);
  const [parsedItems, setParsedItems] = useState<ParsedSaleItem[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [selectedParty, setSelectedParty] = useState<Party | null>(null);
  const [saleDate, setSaleDate] = useState(new Date().toISOString().split('T')[0]);

  // Data queries
  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: ["/api/customers"],
  });

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const { data: purchaseVouchers = [] } = useQuery<any[]>({
    queryKey: ["/api/purchase-vouchers"],
    staleTime: 0, // Always fetch fresh data
    refetchOnWindowFocus: true, // Refresh when window gains focus
  });

  // Get available voucher-product combinations (each voucher is treated as separate inventory)
  const getAvailableVoucherProducts = () => {
    if (!selectedParty) return [];
    
    // Only include ACTIVE vouchers - when a voucher is closed, its products become unavailable
    return purchaseVouchers
      .filter((v: any) => v.partyId === selectedParty.id && v.isActive === true)
      .map((voucher: any) => {
        const product = products.find(p => p.id === voucher.productId);
        return product ? { product, voucher, key: `${voucher.id}-${product.id}` } : null;
      })
      .filter(item => item !== null);
  };

  // Get available parties/suppliers that have ACTIVE vouchers only
  const getAvailableParties = () => {
    const partiesWithActiveVouchers = Array.from(new Set(
      purchaseVouchers
        .filter((v: any) => v.isActive === true)
        .map((v: any) => v.partyId)
    ));
    return parties.filter(party => partiesWithActiveVouchers.includes(party.id));
  };

  // Get available products from active purchase vouchers only  
  const getAvailableProducts = () => {
    const voucherProducts = getAvailableVoucherProducts();
    // Return unique products (but we'll track voucher internally)
    return voucherProducts
      .reduce<any[]>((unique, item) => {
        if (!unique.find(u => u.id === item.product.id)) {
          unique.push(item.product);
        }
        return unique;
      }, []);
  };

  // Create sales mutation
  const createSalesMutation = useMutation({
    mutationFn: async ({ salesData, billNo, customerMobile }: {
      salesData: any[];
      billNo: string;
      customerMobile?: string | null;
    }) => {
      const results = [];
      for (const sale of salesData) {
        const response = await apiRequest("POST", "/api/sales", sale);
        results.push(await response.json());
      }
      // ONE WhatsApp confirmation for the whole OCR bill (best-effort,
      // awaited so the send completes on serverless). No mobile = skip.
      const whatsAppError = customerMobile
        ? await sendBillWhatsAppConfirmation(billNo)
        : null;
      return { results, whatsAppError };
    },
    onSuccess: ({ whatsAppError }) => {
      toast({
        title: t("Sales created successfully", "விற்பனை வெற்றிகரமாக உருவாக்கப்பட்டது"),
        description: t("All sales entries have been added", "அனைத்து விற்பனை பதிவுகளும் சேர்க்கப்பட்டன"),
      });
      if (whatsAppError) {
        toast({
          title: t("Bill saved — WhatsApp not sent", "பில் சேமிக்கப்பட்டது — WhatsApp அனுப்பப்படவில்லை"),
          description: whatsAppError,
          variant: "destructive",
        });
      }
      queryClient.invalidateQueries({ queryKey: ["/api/sales"] });
      // Reset form
      setSelectedFile(null);
      setImagePreview(null);
      setOcrResult(null);
      setParsedItems([]);
      setSelectedCustomer(null);
      setSelectedParty(null);
    },
    onError: (error: Error) => {
      toast({
        title: t("Error creating sales", "விற்பனை உருவாக்குவதில் பிழை"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handleFileSelect = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      
      // Create preview
      const reader = new FileReader();
      reader.onload = (e) => {
        setImagePreview(e.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  }, []);

  const processImageWithOCR = async () => {
    if (!selectedFile) return;

    setIsProcessing(true);
    try {
      // Convert image to base64
      const base64 = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = (e) => {
          const result = e.target?.result as string;
          resolve(result.split(',')[1]); // Remove data:image/... prefix
        };
        reader.readAsDataURL(selectedFile);
      });

      // Send to OCR API
      const response = await apiRequest("POST", "/api/ocr/analyze-sales", {
        image: base64,
        language: language,
      });

      const result = await response.json();
      setOcrResult(result);
      setParsedItems(result.items || []);

      toast({
        title: t("OCR processing complete", "OCR செயலாக்கம் முடிந்தது"),
        description: t(`Found ${result.items?.length || 0} items`, `${result.items?.length || 0} பொருட்கள் கண்டறியப்பட்டன`),
      });
    } catch (error) {
      console.error("OCR processing error:", error);
      toast({
        title: t("OCR processing failed", "OCR செயலாக்கம் தோல்வியுற்றது"),
        description: t("Could not process the image", "படத்தை செயலாக்க முடியவில்லை"),
        variant: "destructive",
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const matchProductByName = (productName: string): Product | undefined => {
    const normalizedName = productName.toLowerCase().trim();
    // Use available products from active vouchers if party is selected
    const availableProducts = selectedParty ? getAvailableProducts() : products;
    
    return availableProducts.find(p => 
      p.englishName.toLowerCase().includes(normalizedName) ||
      p.tamilName.toLowerCase().includes(normalizedName) ||
      normalizedName.includes(p.englishName.toLowerCase()) ||
      normalizedName.includes(p.tamilName.toLowerCase())
    );
  };

  const updateParsedItem = (index: number, field: keyof ParsedSaleItem, value: string | number) => {
    setParsedItems(prev => prev.map((item, i) => 
      i === index ? { ...item, [field]: value } : item
    ));
  };

  const removeParsedItem = (index: number) => {
    setParsedItems(prev => prev.filter((_, i) => i !== index));
  };

  const addNewItem = () => {
    setParsedItems(prev => [...prev, {
      productName: "",
      quantity: "1",
      price: "0",
      total: "0",
      confidence: 1
    }]);
  };

  const calculateTotal = (quantity: string, price: string): string => {
    const qty = parseFloat(quantity) || 0;
    const prc = parseFloat(price) || 0;
    return (qty * prc).toFixed(2);
  };

  const createBulkSales = async () => {
    if (!selectedCustomer || !selectedParty || parsedItems.length === 0) {
      toast({
        title: t("Missing information", "தகவல் இல்லை"),
        description: t("Please select customer, party and add items", "வாடிக்கையாளர், கட்சி தேர்ந்தெடுத்து பொருட்களைச் சேர்க்கவும்"),
        variant: "destructive",
      });
      return;
    }

    // All OCR items belong to the one selected customer, so they form ONE
    // bill: generate a single bill number up front (without it the server
    // allocates a fresh number per line and splits the bill), defer the
    // per-line WhatsApp, and confirm once after every line is saved.
    let billNo: string;
    try {
      const billNoResponse = await apiRequest("POST", "/api/sales/generate-bill-no", {});
      billNo = (await billNoResponse.json()).billNo;
      if (!billNo) throw new Error("No bill number returned");
    } catch (error) {
      toast({
        title: t("Error creating sales", "விற்பனை உருவாக்குவதில் பிழை"),
        description: t("Could not generate a bill number; nothing was saved.", "பில் எண் உருவாக்க முடியவில்லை; எதுவும் சேமிக்கப்படவில்லை."),
        variant: "destructive",
      });
      return;
    }

    let salesData;
    try {
      salesData = parsedItems.map(item => {
        const product = matchProductByName(item.productName);
        if (!product) {
          throw new Error(`Product not found: ${item.productName}`);
        }

        return {
          billNo,
          deferWhatsApp: true,
          customerId: selectedCustomer.id,
          partyId: selectedParty.id,
          productId: product.id,
          quantity: item.quantity,
          price: item.price,
          total: calculateTotal(item.quantity, item.price),
          saleDate: new Date(saleDate),
          paid: false,
        };
      });
    } catch (error) {
      toast({
        title: t("Error creating sales", "விற்பனை உருவாக்குவதில் பிழை"),
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
      return;
    }

    createSalesMutation.mutate({
      salesData,
      billNo,
      customerMobile: selectedCustomer.mobile,
    });
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <FileImage className="h-5 w-5" />
            <span>{t("OCR Sales Entry", "OCR விற்பனை பதிவு")}</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* File Upload */}
          <div>
            <Label htmlFor="file-upload">
              {t("Upload sales document or receipt", "விற்பனை ஆவணம் அல்லது ரசீதை பதிவேற்றவும்")}
            </Label>
            <Input
              id="file-upload"
              type="file"
              accept="image/*"
              onChange={handleFileSelect}
              className="mt-2"
            />
          </div>

          {/* Image Preview */}
          {imagePreview && (
            <div className="space-y-2">
              <Label>{t("Preview", "முன்னோட்டம்")}</Label>
              <div className="border rounded-lg p-4">
                <img 
                  src={imagePreview} 
                  alt="Preview" 
                  className="max-w-full max-h-64 object-contain mx-auto"
                />
              </div>
              <Button 
                onClick={processImageWithOCR}
                disabled={isProcessing}
                className="w-full"
              >
                {isProcessing ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Camera className="h-4 w-4 mr-2" />
                )}
                {isProcessing 
                  ? t("Processing...", "செயலாக்கம்...") 
                  : t("Analyze Image", "படத்தை பகுப்பாய்வு செய்")
                }
              </Button>
            </div>
          )}

          {/* Raw OCR Text */}
          {ocrResult && (
            <div className="space-y-2">
              <Label>{t("Extracted Text", "பிரித்தெடுக்கப்பட்ட உரை")}</Label>
              <Textarea 
                value={ocrResult.rawText}
                readOnly
                className="min-h-24 text-sm"
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Parsed Items */}
      {parsedItems.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <span>{t("Extracted Sales Items", "பிரித்தெடுக்கப்பட்ட விற்பனை பொருட்கள்")}</span>
              <Button onClick={addNewItem} size="sm">
                <Plus className="h-4 w-4 mr-2" />
                {t("Add Item", "பொருள் சேர்")}
              </Button>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("Product", "தயாரிப்பு")}</TableHead>
                    <TableHead>{t("Quantity", "அளவு")}</TableHead>
                    <TableHead>{t("Price", "விலை")}</TableHead>
                    <TableHead>{t("Total", "மொத்தம்")}</TableHead>
                    <TableHead>{t("Confidence", "நம்பிக்கை")}</TableHead>
                    <TableHead>{t("Actions", "செயல்கள்")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {parsedItems.map((item, index) => (
                    <TableRow key={index}>
                      <TableCell>
                        <Select
                          value={item.productId?.toString() || ""}
                          onValueChange={(value) => {
                            const product = products.find(p => p.id === parseInt(value));
                            if (product) {
                              updateParsedItem(index, 'productId', product.id);
                              updateParsedItem(index, 'productName', product.englishName);
                            }
                          }}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder={item.productName || t("Select product", "தயாரிப்பை தேர்ந்தெடு")} />
                          </SelectTrigger>
                          <SelectContent>
                            {products.map((product) => (
                              <SelectItem key={product.id} value={product.id.toString()}>
                                {language === "ta" ? product.tamilName : product.englishName}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell>
                        <Input
                          value={item.quantity}
                          onChange={(e) => {
                            updateParsedItem(index, 'quantity', e.target.value);
                            updateParsedItem(index, 'total', calculateTotal(e.target.value, item.price));
                          }}
                          type="number"
                          step="0.01"
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          value={item.price}
                          onChange={(e) => {
                            updateParsedItem(index, 'price', e.target.value);
                            updateParsedItem(index, 'total', calculateTotal(item.quantity, e.target.value));
                          }}
                          type="number"
                          step="0.01"
                        />
                      </TableCell>
                      <TableCell>
                        ₹{calculateTotal(item.quantity, item.price)}
                      </TableCell>
                      <TableCell>
                        <div className={`text-sm px-2 py-1 rounded ${
                          item.confidence > 0.8 ? 'bg-green-100 text-green-800' :
                          item.confidence > 0.6 ? 'bg-yellow-100 text-yellow-800' :
                          'bg-red-100 text-red-800'
                        }`}>
                          {Math.round(item.confidence * 100)}%
                        </div>
                      </TableCell>
                      <TableCell>
                        <Button
                          onClick={() => removeParsedItem(index)}
                          variant="destructive"
                          size="sm"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Sale Details */}
      {parsedItems.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t("Sale Details", "விற்பனை விவரங்கள்")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <Label>{t("Customer", "வாடிக்கையாளர்")}</Label>
                <Select
                  value={selectedCustomer?.id.toString() || ""}
                  onValueChange={(value) => {
                    const customer = customers.find(c => c.id === parseInt(value));
                    setSelectedCustomer(customer || null);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t("Select customer", "வாடிக்கையாளரைத் தேர்ந்தெடு")} />
                  </SelectTrigger>
                  <SelectContent>
                    {customers.map((customer) => (
                      <SelectItem key={customer.id} value={customer.id.toString()}>
                        {customer.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label>{t("Party", "கட்சி")}</Label>
                <Select
                  value={selectedParty?.id.toString() || ""}
                  onValueChange={(value) => {
                    const party = parties.find(p => p.id === parseInt(value));
                    setSelectedParty(party || null);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t("Select party", "கட்சியைத் தேர்ந்தெடு")} />
                  </SelectTrigger>
                  <SelectContent>
                    {getAvailableParties().map((party) => (
                      <SelectItem key={party.id} value={party.id.toString()}>
                        {party.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label>{t("Sale Date", "விற்பனை தேதி")}</Label>
                <Input
                  type="date"
                  value={saleDate}
                  onChange={(e) => setSaleDate(e.target.value)}
                />
              </div>
            </div>

            <div className="flex justify-between items-center pt-4 border-t">
              <div className="text-lg font-semibold">
                {t("Total Amount:", "மொத்த தொகை:")} ₹
                {parsedItems.reduce((sum, item) => sum + parseFloat(calculateTotal(item.quantity, item.price)), 0).toFixed(2)}
              </div>
              <Button
                onClick={createBulkSales}
                disabled={createSalesMutation.isPending || !selectedCustomer || !selectedParty || parsedItems.length === 0}
                className="bg-green-600 hover:bg-green-700"
              >
                {createSalesMutation.isPending ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Save className="h-4 w-4 mr-2" />
                )}
                {t("Create Sales", "விற்பனையை உருவாக்கு")}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}