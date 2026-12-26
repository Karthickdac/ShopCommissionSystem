import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Upload, Mic, MicOff, RotateCcw, Plus, Save, FileImage, AlertCircle, Trash2, FileText } from "lucide-react";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { type Product, type Party, type Purchase } from "@shared/schema";
import { PurchaseBillTemplate } from "./purchase-bill-template";

interface ParsedPurchaseItem {
  productName: string;
  productId?: number;
  quantity: string;
  rate: string;
  amount: string;
  confidence: number;
}

interface OCRPurchaseResult {
  items: ParsedPurchaseItem[];
  supplierInfo?: string;
  billNumber?: string;
  date?: string;
  totalAmount?: string;
  rawText: string;
}

export function OCRPurchaseEntry() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [isProcessing, setIsProcessing] = useState(false);
  const [ocrResult, setOcrResult] = useState<OCRPurchaseResult | null>(null);
  const [editableItems, setEditableItems] = useState<ParsedPurchaseItem[]>([]);
  const [selectedPartyId, setSelectedPartyId] = useState<number | undefined>();
  const [purchaseDate, setPurchaseDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [showBillPreview, setShowBillPreview] = useState(false);
  const [savedPurchases, setSavedPurchases] = useState<Purchase[]>([]);

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const processImageMutation = useMutation({
    mutationFn: async (imageData: string) => {
      const response = await fetch("/api/ocr/purchase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: imageData }),
      });
      if (!response.ok) throw new Error("OCR processing failed");
      return response.json();
    },
    onSuccess: (data: OCRPurchaseResult) => {
      console.log("OCR Purchase Result:", data);
      setOcrResult(data);
      
      // Auto-populate items with product matching
      if (data.items && data.items.length > 0) {
        const populatedItems = data.items.map(item => {
          const matchedProduct = findMatchingProduct(item.productName);
          console.log(`Matching product for "${item.productName}":`, matchedProduct);
          
          return {
            ...item,
            productId: matchedProduct?.id,
            // Ensure numeric values are strings for form inputs
            quantity: item.quantity?.toString() || "0",
            rate: item.rate?.toString() || "0", 
            amount: item.amount?.toString() || "0"
          };
        });
        
        setEditableItems(populatedItems);
        console.log("Populated items:", populatedItems);
      } else {
        console.log("No items found in OCR result");
        setEditableItems([]);
      }
      
      // Auto-populate supplier if detected
      if (data.supplierInfo && parties.length > 0) {
        const matchedParty = parties.find(party => 
          party.name.toLowerCase().includes(data.supplierInfo!.toLowerCase()) ||
          data.supplierInfo!.toLowerCase().includes(party.name.toLowerCase())
        );
        if (matchedParty) {
          setSelectedPartyId(matchedParty.id);
          console.log("Auto-matched supplier:", matchedParty);
        }
      }
      
      // Auto-populate date if detected
      if (data.date) {
        try {
          const parsedDate = new Date(data.date);
          if (!isNaN(parsedDate.getTime())) {
            setPurchaseDate(parsedDate.toISOString().split('T')[0]);
            console.log("Auto-set date:", parsedDate.toISOString().split('T')[0]);
          }
        } catch (e) {
          // Keep default date if parsing fails
        }
      }
      
      toast({
        title: t("Success", "வெற்றி"),
        description: t(`Purchase receipt processed. ${data.items?.length || 0} items extracted.`, `கொள்முதல் ரசீது செயலாக்கப்பட்டது. ${data.items?.length || 0} பொருட்கள் பிரித்தெடுக்கப்பட்டன.`),
      });
    },
    onError: (error: Error) => {
      toast({
        title: t("Error", "பிழை"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const savePurchasesMutation = useMutation({
    mutationFn: async (purchases: any[]) => {
      const results = await Promise.all(
        purchases.map(purchase =>
          fetch("/api/purchases", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(purchase),
          }).then(res => res.json())
        )
      );
      return results;
    },
    onSuccess: (results) => {
      setSavedPurchases(results);
      toast({
        title: t("Success", "வெற்றி"),
        description: t("Purchases saved successfully", "கொள்முதல்கள் வெற்றிகரமாக சேமிக்கப்பட்டது"),
      });
      queryClient.invalidateQueries({ queryKey: ["/api/purchases"] });
      // Don't reset form yet - show bill preview
      setShowBillPreview(true);
    },
    onError: (error: Error) => {
      toast({
        title: t("Error", "பிழை"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handleImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please select an image file", "தயவுசெய்து ஒரு படக் கோப்பைத் தேர்ந்தெடுக்கவும்"),
        variant: "destructive",
      });
      return;
    }

    setIsProcessing(true);
    try {
      const base64 = await fileToBase64(file);
      await processImageMutation.mutateAsync(base64);
    } catch (error) {
      console.error("Error processing image:", error);
    } finally {
      setIsProcessing(false);
    }
  };

  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        const result = reader.result as string;
        resolve(result.split(',')[1]);
      };
      reader.onerror = reject;
    });
  };

  const updateItem = (index: number, field: keyof ParsedPurchaseItem, value: string | number | undefined) => {
    setEditableItems(prev => 
      prev.map((item, i) => {
        if (i !== index) return item;
        
        const updatedItem = { ...item, [field]: value };
        
        // Auto-populate rate when product is selected
        if (field === 'productId' && value) {
          const selectedProduct = products.find(p => p.id === parseInt(value.toString()));
          if (selectedProduct) {
            updatedItem.rate = selectedProduct.price;
            updatedItem.productName = `${selectedProduct.tamilName} / ${selectedProduct.englishName}`;
          }
        }
        
        // Auto-calculate amount when quantity or rate changes
        if (field === 'quantity' || field === 'rate' || field === 'productId') {
          const quantity = parseFloat(field === 'quantity' ? String(value ?? '') : item.quantity);
          const rate = parseFloat(field === 'rate' ? String(value ?? '') : updatedItem.rate);
          
          if (!isNaN(quantity) && !isNaN(rate)) {
            updatedItem.amount = (quantity * rate).toFixed(2);
          }
        }
        
        return updatedItem;
      })
    );
  };

  const findMatchingProduct = (productName: string): Product | undefined => {
    if (!productName) return undefined;
    
    const name = productName.toLowerCase().trim();
    
    // Fish name mappings from bill format to our database
    const fishMappings: Record<string, string[]> = {
      'sankara': ['sankara', 'சங்கரா'],
      'raal': ['red snapper', 'ரால்'],
      'ooley': ['pomfret', 'ஊளை', 'வெள்ளை'],
      'ooli': ['pomfret', 'ஊளை', 'வெள்ளை'], 
      'nandu': ['crab', 'நண்டு'],
      'paarai': ['trevally', 'பாறை'],
      'aranna': ['kingfish', 'அரண்ணா', 'கானாங்கெளுத்தி'],
      'nethili': ['anchovy', 'நெத்திலி'],
      'vaaval': ['bat fish', 'வாவல்'],
      'kilaathi': ['small fish', 'கிளாத்தி'],
      'vanjiram': ['vanjiram', 'வஞ்சிரம்'],
      'aylay': ['mackerel', 'ஆயிரை'],
      'mathi': ['sardine', 'மத்தி']
    };
    
    // First try direct matching
    let matchedProduct = products.find(product => {
      const tamilName = product.tamilName.toLowerCase();
      const englishName = product.englishName.toLowerCase();
      
      // Direct matches
      if (name === tamilName || name === englishName) return true;
      if (name.includes(tamilName) || tamilName.includes(name)) return true;
      if (name.includes(englishName) || englishName.includes(name)) return true;
      
      return false;
    });
    
    // If no direct match, try fish mappings
    if (!matchedProduct) {
      for (const [billName, dbNames] of Object.entries(fishMappings)) {
        if (name.includes(billName)) {
          matchedProduct = products.find(product => {
            const tamilName = product.tamilName.toLowerCase();
            const englishName = product.englishName.toLowerCase();
            
            return dbNames.some(dbName => 
              tamilName.includes(dbName) || englishName.includes(dbName)
            );
          });
          if (matchedProduct) break;
        }
      }
    }
    
    return matchedProduct;
  };

  const validatePurchaseData = (items: ParsedPurchaseItem[]): { valid: ParsedPurchaseItem[], errors: string[] } => {
    const errors: string[] = [];
    const valid: ParsedPurchaseItem[] = [];

    items.forEach((item, index) => {
      const itemErrors: string[] = [];
      
      // Validate product selection
      if (!item.productId) {
        itemErrors.push(`Row ${index + 1}: Product not selected`);
      }
      
      // Validate quantity
      const quantity = parseFloat(item.quantity);
      if (isNaN(quantity) || quantity <= 0) {
        itemErrors.push(`Row ${index + 1}: Invalid quantity (${item.quantity})`);
      } else if (quantity > 10000) {
        itemErrors.push(`Row ${index + 1}: Quantity too large (${quantity}kg)`);
      }
      
      // Validate rate
      const rate = parseFloat(item.rate);
      if (isNaN(rate) || rate <= 0) {
        itemErrors.push(`Row ${index + 1}: Invalid rate (₹${item.rate})`);
      } else if (rate > 100000) {
        itemErrors.push(`Row ${index + 1}: Rate too high (₹${rate})`);
      }
      
      // Validate amount consistency
      const expectedAmount = quantity * rate;
      const actualAmount = parseFloat(item.amount);
      if (Math.abs(expectedAmount - actualAmount) > 0.01) {
        itemErrors.push(`Row ${index + 1}: Amount mismatch (Expected: ₹${expectedAmount.toFixed(2)}, Got: ₹${actualAmount})`);
      }
      
      if (itemErrors.length === 0) {
        valid.push(item);
      } else {
        errors.push(...itemErrors);
      }
    });

    return { valid, errors };
  };

  const handleSavePurchases = () => {
    // Basic validations
    if (!selectedPartyId) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please select a supplier", "தயவுசெய்து ஒரு விநியோகஸ்தரைத் தேர்ந்தெடுக்கவும்"),
        variant: "destructive",
      });
      return;
    }

    if (!purchaseDate) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please select purchase date", "தயவுசெய்து கொள்முதல் தேதியைத் தேர்ந்தெடுக்கவும்"),
        variant: "destructive",
      });
      return;
    }

    // Validate purchase date is not in future
    const selectedDate = new Date(purchaseDate);
    const today = new Date();
    today.setHours(23, 59, 59, 999); // End of today
    if (selectedDate > today) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Purchase date cannot be in the future", "கொள்முதல் தேதி எதிர்காலத்தில் இருக்க முடியாது"),
        variant: "destructive",
      });
      return;
    }

    // Detailed item validation
    const { valid: validItems, errors } = validatePurchaseData(editableItems);

    if (errors.length > 0) {
      toast({
        title: t("Validation Errors", "சரிபார்ப்பு பிழைகள்"),
        description: errors.slice(0, 3).join("; ") + (errors.length > 3 ? "..." : ""),
        variant: "destructive",
      });
      return;
    }

    if (validItems.length === 0) {
      toast({
        title: t("Error", "பிழை"),
        description: t("No valid items to save", "சேமிக்க சரியான பொருட்கள் இல்லை"),
        variant: "destructive",
      });
      return;
    }

    // Prepare sanitized purchase data
    const purchases = validItems.map(item => ({
      partyId: selectedPartyId,
      productId: item.productId!,
      quantity: parseFloat(item.quantity).toFixed(3), // Standardize precision
      price: parseFloat(item.rate).toFixed(2),
      total: (parseFloat(item.quantity) * parseFloat(item.rate)).toFixed(2),
      purchaseDate: new Date(purchaseDate).toISOString(),
    }));

    savePurchasesMutation.mutate(purchases);
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <FileImage className="h-5 w-5" />
            <span>{t("OCR Purchase Entry", "OCR கொள்முதல் பதிவு")}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="flex items-center space-x-4">
              <div className="flex-1">
                <label className="block text-sm font-medium mb-2">
                  {t("Upload Purchase Receipt", "கொள்முதல் ரசீதை பதிவேற்றவும்")}
                </label>
                <Input
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  disabled={isProcessing}
                  className="file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                />
              </div>
              {isProcessing && (
                <div className="flex items-center space-x-2 text-blue-600">
                  <RotateCcw className="h-4 w-4 animate-spin" />
                  <span className="text-sm">{t("Processing...", "செயலாக்கப்படுகிறது...")}</span>
                </div>
              )}
            </div>

            {ocrResult && (
              <div className="p-4 bg-gray-50 rounded-lg">
                <h4 className="font-medium mb-2">{t("Extracted Information", "பிரித்தெடுக்கப்பட்ட தகவல்")}</h4>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  {ocrResult.supplierInfo && (
                    <div>
                      <span className="font-medium">{t("Supplier", "விநியோகஸ்தர்")}:</span> {ocrResult.supplierInfo}
                    </div>
                  )}
                  {ocrResult.billNumber && (
                    <div>
                      <span className="font-medium">{t("Bill Number", "பில் எண்")}:</span> {ocrResult.billNumber}
                    </div>
                  )}
                  {ocrResult.date && (
                    <div>
                      <span className="font-medium">{t("Date", "தேதி")}:</span> {ocrResult.date}
                    </div>
                  )}
                  {ocrResult.totalAmount && (
                    <div>
                      <span className="font-medium">{t("Total Amount", "மொத்த தொகை")}:</span> ₹{ocrResult.totalAmount}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {editableItems.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t("Purchase Items", "கொள்முதல் பொருட்கள்")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-2">
                    {t("Supplier", "விநியோகஸ்தர்")} *
                  </label>
                  <Select value={selectedPartyId?.toString() || ""} onValueChange={(value) => setSelectedPartyId(parseInt(value))}>
                    <SelectTrigger className="bg-white">
                      <SelectValue placeholder={t("Select supplier", "விநியோகஸ்தரைத் தேர்ந்தெடுக்கவும்")} />
                    </SelectTrigger>
                    <SelectContent>
                      {parties.map((party) => (
                        <SelectItem key={party.id} value={party.id.toString()}>
                          <div>
                            <div className="font-medium">{party.name}</div>
                            <div className="text-xs text-gray-500">{party.address} • {party.mobile}</div>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">
                    {t("Purchase Date", "கொள்முதல் தேதி")} *
                  </label>
                  <Input
                    type="date"
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                    max={new Date().toISOString().split('T')[0]}
                    className="bg-white"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">
                    {t("Bill Number", "பில் எண்")}
                  </label>
                  <Input
                    type="text"
                    value={ocrResult?.billNumber || ""}
                    placeholder={t("Enter bill number", "பில் எண்ணை உள்ளிடவும்")}
                    className="bg-white"
                    readOnly={!!ocrResult?.billNumber}
                    title={ocrResult?.billNumber ? t("Extracted from receipt", "ரசீதில் இருந்து பிரித்தெடுக்கப்பட்டது") : ""}
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("Product Name", "தயாரிப்பு பெயர்")}</TableHead>
                      <TableHead>{t("Matched Product", "பொருத்தப்பட்ட தயாரிப்பு")}</TableHead>
                      <TableHead>{t("Quantity", "அளவு")}</TableHead>
                      <TableHead>{t("Rate", "விலை")}</TableHead>
                      <TableHead>{t("Amount", "தொகை")}</TableHead>
                      <TableHead>{t("Confidence / Actions", "நம்பகத்தன்மை / செயல்கள்")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {editableItems.map((item, index) => {
                      const matchedProduct = findMatchingProduct(item.productName);
                      return (
                        <TableRow key={index} className="hover:bg-gray-50">
                          <TableCell>
                            <Input
                              value={item.productName}
                              onChange={(e) => updateItem(index, 'productName', e.target.value)}
                              placeholder={t("Product name", "தயாரிப்பு பெயர்")}
                              className="min-w-32"
                            />
                          </TableCell>
                          <TableCell>
                            <Select
                              value={item.productId?.toString() || "none"}
                              onValueChange={(value) => updateItem(index, 'productId', value === "none" ? undefined : parseInt(value))}
                            >
                              <SelectTrigger className="min-w-40">
                                <SelectValue placeholder={t("Select product", "தயாரிப்பைத் தேர்ந்தெடுக்கவும்")} />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="none">
                                  <span className="text-gray-500">{t("-- Select Product --", "-- தயாரிப்பைத் தேர்ந்தெடுக்கவும் --")}</span>
                                </SelectItem>
                                {matchedProduct && (
                                  <SelectItem value={matchedProduct.id.toString()}>
                                    <div className="flex items-center space-x-2">
                                      <span className="text-green-600 font-bold">★</span>
                                      <div>
                                        <div className="font-medium">{matchedProduct.tamilName} / {matchedProduct.englishName}</div>
                                        <div className="text-xs text-gray-500">₹{matchedProduct.price}/{matchedProduct.unit} - {t("Auto-matched", "தானாக பொருத்தப்பட்டது")}</div>
                                      </div>
                                    </div>
                                  </SelectItem>
                                )}
                                {products
                                  .filter(p => !matchedProduct || p.id !== matchedProduct.id)
                                  .sort((a, b) => a.tamilName.localeCompare(b.tamilName))
                                  .map((product) => (
                                    <SelectItem key={product.id} value={product.id.toString()}>
                                      <div>
                                        <div className="font-medium">{product.tamilName} / {product.englishName}</div>
                                        <div className="text-xs text-gray-500">₹{product.price}/{product.unit}</div>
                                      </div>
                                    </SelectItem>
                                  ))}
                              </SelectContent>
                            </Select>
                          </TableCell>
                          <TableCell>
                            <Input
                              type="number"
                              step="0.001"
                              min="0"
                              max="10000"
                              value={item.quantity}
                              onChange={(e) => updateItem(index, 'quantity', e.target.value)}
                              placeholder="0.000"
                              className="w-24"
                            />
                          </TableCell>
                          <TableCell>
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              max="100000"
                              value={item.rate}
                              onChange={(e) => updateItem(index, 'rate', e.target.value)}
                              placeholder="0.00"
                              className="w-24"
                            />
                          </TableCell>
                          <TableCell>
                            <Input
                              type="number"
                              step="0.01"
                              value={item.amount}
                              onChange={(e) => updateItem(index, 'amount', e.target.value)}
                              placeholder="0.00"
                              className="w-24"
                              readOnly
                              title={t("Auto-calculated from quantity × rate", "அளவு × விலை என்ற கணக்கின் அடிப்படையில் தானாக கணக்கிடப்படுகிறது")}
                            />
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center space-x-2">
                              <div className={`text-sm font-medium ${item.confidence >= 0.8 ? 'text-green-600' : item.confidence >= 0.6 ? 'text-yellow-600' : 'text-red-600'}`}>
                                {Math.round(item.confidence * 100)}%
                              </div>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setEditableItems(prev => prev.filter((_, i) => i !== index));
                                }}
                                className="text-red-500 hover:text-red-700 h-6 w-6 p-0"
                                title={t("Remove item", "பொருளை அகற்றவும்")}
                              >
                                ×
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Summary Section */}
              <div className="mt-4 p-4 bg-gradient-to-r from-blue-50 to-green-50 rounded-lg border">
                <div className="grid grid-cols-4 gap-4">
                  <div className="text-center">
                    <div className="text-sm text-gray-600">{t("Total Items", "மொத்த பொருட்கள்")}</div>
                    <div className="text-2xl font-bold text-blue-600">{editableItems.length}</div>
                  </div>
                  <div className="text-center">
                    <div className="text-sm text-gray-600">{t("Valid Items", "சரியான பொருட்கள்")}</div>
                    <div className="text-2xl font-bold text-green-600">
                      {editableItems.filter(item => item.productId && parseFloat(item.quantity) > 0 && parseFloat(item.rate) > 0).length}
                    </div>
                  </div>
                  <div className="text-center">
                    <div className="text-sm text-gray-600">{t("Total Quantity", "மொத்த அளவு")}</div>
                    <div className="text-2xl font-bold text-purple-600">
                      {editableItems.reduce((sum, item) => sum + (parseFloat(item.quantity) || 0), 0).toFixed(3)}
                    </div>
                  </div>
                  <div className="text-center">
                    <div className="text-sm text-gray-600">{t("Total Amount", "மொத்த தொகை")}</div>
                    <div className="text-2xl font-bold text-red-600">
                      ₹{editableItems.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0).toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-between items-center pt-4">
                <div className="flex items-center space-x-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const newItem: ParsedPurchaseItem = {
                        productName: "",
                        quantity: "0",
                        rate: "0",
                        amount: "0",
                        confidence: 1.0
                      };
                      setEditableItems(prev => [...prev, newItem]);
                    }}
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    {t("Add Item", "பொருள் சேர்க்கவும்")}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setOcrResult(null);
                      setEditableItems([]);
                      setSelectedPartyId(undefined);
                    }}
                  >
                    {t("Clear All", "அனைத்தையும் அழிக்கவும்")}
                  </Button>
                </div>
                <div className="space-x-2">
                  <Button
                    variant="outline"
                    onClick={() => {
                      if (editableItems.length > 0 && selectedPartyId) {
                        // Create preview with current data
                        const selectedParty = parties.find(p => p.id === selectedPartyId);
                        if (selectedParty) {
                          const mockPurchases = editableItems
                            .filter(item => item.productId && parseFloat(item.quantity) > 0)
                            .map((item, index) => ({
                              id: index + 1,
                              shopId: 1,
                              partyId: selectedPartyId,
                              productId: item.productId!,
                              quantity: item.quantity,
                              price: item.rate,
                              total: item.amount,
                              purchaseDate: new Date(purchaseDate),
                              createdAt: new Date(),
                              product: products.find(p => p.id === item.productId)!,
                              party: selectedParty
                            }));
                          setSavedPurchases(mockPurchases as any);
                          setShowBillPreview(true);
                        }
                      }
                    }}
                    disabled={!selectedPartyId || editableItems.length === 0}
                  >
                    <FileText className="h-4 w-4 mr-2" />
                    {t("Preview Bill", "பில் முன்னோட்டம்")}
                  </Button>
                  <Button
                    onClick={handleSavePurchases}
                    disabled={savePurchasesMutation.isPending || !selectedPartyId || editableItems.length === 0}
                    className="bg-green-600 hover:bg-green-700"
                  >
                    <Save className="h-4 w-4 mr-2" />
                    {savePurchasesMutation.isPending ? t("Saving...", "சேமிக்கப்படுகிறது...") : t("Save Purchases", "கொள்முதல்களை சேமிக்கவும்")}
                  </Button>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Bill Preview Dialog */}
      {showBillPreview && selectedPartyId && (
        <PurchaseBillTemplate
          isOpen={showBillPreview}
          onClose={() => {
            setShowBillPreview(false);
            // Reset form after bill preview
            setOcrResult(null);
            setEditableItems([]);
            setSelectedPartyId(undefined);
            setSavedPurchases([]);
          }}
          purchases={savedPurchases as any}
          party={parties.find(p => p.id === selectedPartyId)!}
          billNumber={ocrResult?.billNumber || `BILL-${Date.now()}`}
          totalAmount={editableItems.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0)}
        />
      )}

      {ocrResult && (
        <Card>
          <CardHeader>
            <CardTitle>{t("Raw Extracted Text", "மூல பிரித்தெடுக்கப்பட்ட உரை")}</CardTitle>
          </CardHeader>
          <CardContent>
            <pre className="text-sm bg-gray-50 p-4 rounded-lg whitespace-pre-wrap">
              {ocrResult.rawText}
            </pre>
          </CardContent>
        </Card>
      )}
    </div>
  );
}