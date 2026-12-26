import React, { useState } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Plus, Save, FileText, Trash2, ShoppingCart, Calculator, Upload, FileImage, RotateCcw } from "lucide-react";
import { useLanguage } from "@/lib/language-context";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { type Product, type Party, type Purchase } from "@shared/schema";
import { PurchaseBillTemplate } from "../components/purchase-bill-template";

interface PurchaseItem {
  id: string;
  productId: number | undefined;
  product?: Product;
  quantity: string;
  rate: string;
  amount: string;
}

interface PurchaseFormData {
  commissionPercent: string;
  marketFee: string;
  transport: string;
  otherCharges: string;
}

interface OCRPurchaseResult {
  items: ParsedPurchaseItem[];
  supplierInfo?: string;
  billNumber?: string;
  date?: string;
  totalAmount?: string;
  rawText: string;
}

interface ParsedPurchaseItem {
  productName: string;
  quantity: string;
  rate: string;
  amount: string;
  productId?: number;
  confidence?: number;
}

export default function PurchasePage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [selectedPartyId, setSelectedPartyId] = useState<number | undefined>();
  const [purchaseDate, setPurchaseDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [items, setItems] = useState<PurchaseItem[]>([
    { id: '1', productId: undefined, quantity: '', rate: '', amount: '' }
  ]);
  const [showBillPreview, setShowBillPreview] = useState(false);
  const [savedPurchases, setSavedPurchases] = useState<Purchase[]>([]);
  const [isProcessingOCR, setIsProcessingOCR] = useState(false);
  const [ocrResult, setOcrResult] = useState<OCRPurchaseResult | null>(null);
  const [purchaseForm, setPurchaseForm] = useState<PurchaseFormData>({
    commissionPercent: "0",
    marketFee: "0",
    transport: "0",
    otherCharges: "0"
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const savePurchasesMutation = useMutation({
    mutationFn: async (purchases: any[]) => {
      console.log("Saving purchases:", purchases);
      const results = await Promise.all(
        purchases.map(async purchase => {
          const response = await fetch("/api/purchases", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(purchase),
          });
          
          if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error || errorData.message || "Failed to save purchase");
          }
          
          return response.json();
        })
      );
      return results;
    },
    onSuccess: (results) => {
      console.log("Purchase save success:", results);
      setSavedPurchases(results);
      toast({
        title: t("Success", "வெற்றி"),
        description: t("Purchases saved successfully", "கொள்முதல்கள் வெற்றிகரமாக சேமிக்கப்பட்டது"),
      });
      queryClient.invalidateQueries({ queryKey: ["/api/purchases"] });
      setShowBillPreview(true);
    },
    onError: (error: Error) => {
      console.error("Purchase save error:", error);
      toast({
        title: t("Error", "பிழை"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const addNewRow = () => {
    const newId = (Math.max(...items.map(item => parseInt(item.id))) + 1).toString();
    setItems([...items, { id: newId, productId: undefined, quantity: '', rate: '', amount: '' }]);
  };

  const removeRow = (id: string) => {
    if (items.length > 1) {
      setItems(items.filter(item => item.id !== id));
    }
  };

  const updateItem = (id: string, field: keyof PurchaseItem, value: string | number) => {
    setItems(prev => 
      prev.map(item => {
        if (item.id !== id) return item;
        
        const updatedItem = { ...item, [field]: value };
        
        // Auto-populate rate when product is selected
        if (field === 'productId' && value) {
          const selectedProduct = products.find(p => p.id === parseInt(value.toString()));
          if (selectedProduct) {
            updatedItem.rate = selectedProduct.price.toString();
            updatedItem.product = selectedProduct;
          }
        }
        
        // Auto-calculate amount when quantity or rate changes
        if (field === 'quantity' || field === 'rate' || field === 'productId') {
          const quantity = parseFloat(field === 'quantity' ? value.toString() : updatedItem.quantity);
          const rate = parseFloat(field === 'rate' ? value.toString() : updatedItem.rate);
          
          if (!isNaN(quantity) && !isNaN(rate)) {
            updatedItem.amount = (quantity * rate).toFixed(2);
          }
        }
        
        return updatedItem;
      })
    );
  };

  const validateAndSave = () => {
    if (!selectedPartyId) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please select a supplier", "தயவுசெய்து ஒரு விநியோகஸ்தரைத் தேர்ந்தெடுக்கவும்"),
        variant: "destructive",
      });
      return;
    }

    const validItems = items.filter(item => 
      item.productId && 
      parseFloat(item.quantity) > 0 && 
      parseFloat(item.rate) > 0
    );

    if (validItems.length === 0) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please add at least one valid item", "தயவுசெய்து குறைந்தபட்சம் ஒரு சரியான பொருளைச் சேர்க்கவும்"),
        variant: "destructive",
      });
      return;
    }

    const purchases = validItems.map(item => ({
      partyId: selectedPartyId,
      productId: item.productId!,
      quantity: item.quantity,
      price: item.rate,
      total: item.amount,
      commissionPercent: String(commissionPercent),
      // commission amount derived server-side from commissionPercent
      marketFee: (marketFee / validItems.length).toFixed(2),
      transport: (transport / validItems.length).toFixed(2),
      otherCharges: (otherCharges / validItems.length).toFixed(2),
      netAmount: (parseFloat(item.amount) + (commission + marketFee + transport + otherCharges) / validItems.length).toFixed(2),
      purchaseDate: purchaseDate, // Send as string, server will parse
    }));

    savePurchasesMutation.mutate(purchases);
  };

  const previewBill = () => {
    if (!selectedPartyId || items.length === 0) return;

    const selectedParty = parties.find(p => p.id === selectedPartyId);
    if (!selectedParty) return;

    const validItems = items.filter(item => 
      item.productId && 
      parseFloat(item.quantity) > 0 && 
      parseFloat(item.rate) > 0
    );

    if (validItems.length === 0) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please add at least one valid item", "தயவுசெய்து குறைந்தபட்சம் ஒரு சரியான பொருளைச் சேர்க்கவும்"),
        variant: "destructive",
      });
      return;
    }

    const mockPurchases = validItems.map((item, index) => ({
      id: index + 1,
      shopId: 1,
      partyId: selectedPartyId,
      productId: item.productId!,
      quantity: item.quantity,
      price: item.rate,
      total: item.amount,
      commissionPercent: String(commissionPercent),
      commission: (parseFloat(item.amount) * commissionPercent / 100).toFixed(2),
      marketFee: (marketFee / validItems.length).toFixed(2),
      transport: (transport / validItems.length).toFixed(2),
      iceCharges: "0",
      boxCharges: "0",
      netAmount: item.amount,
      billNumber: null,
      purchaseDate: new Date(purchaseDate),
      createdAt: new Date(),
      product: products.find(p => p.id === item.productId)!,
      party: selectedParty
    }));

    setSavedPurchases(mockPurchases as any);
    setShowBillPreview(true);
  };

  const clearAll = () => {
    setItems([{ id: '1', productId: undefined, quantity: '', rate: '', amount: '' }]);
    setSelectedPartyId(undefined);
    setPurchaseDate(new Date().toISOString().split('T')[0]);
    setOcrResult(null);
    setPurchaseForm({
      commissionPercent: "0",
      marketFee: "0",
      transport: "0",
      otherCharges: "0"
    });
  };

  // OCR Processing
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
        const populatedItems = data.items.map((item, index) => {
          const matchedProduct = findMatchingProduct(item.productName);
          console.log(`Matching product for "${item.productName}":`, matchedProduct);
          
          return {
            id: (index + 1).toString(),
            productId: matchedProduct?.id,
            product: matchedProduct,
            quantity: item.quantity?.toString() || "0",
            rate: item.rate?.toString() || "0", 
            amount: item.amount?.toString() || "0"
          };
        });
        
        setItems(populatedItems);
        console.log("Populated items:", populatedItems);
      } else {
        console.log("No items found in OCR result");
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

    setIsProcessingOCR(true);
    try {
      const base64 = await fileToBase64(file);
      await processImageMutation.mutateAsync(base64);
    } catch (error) {
      console.error("Error processing image:", error);
    } finally {
      setIsProcessingOCR(false);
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

  // Calculate summary statistics  
  const validItems = items.filter(item => 
    item.productId && parseFloat(item.quantity) > 0 && parseFloat(item.rate) > 0
  );
  const validItemsCount = validItems.length;
  const totalQuantity = validItems.reduce((sum, item) => sum + parseFloat(item.quantity), 0);
  const totalAmount = validItems.reduce((sum, item) => sum + parseFloat(item.amount), 0);

  // Calculate business charges
  const commissionPercent = parseFloat(purchaseForm.commissionPercent) || 0;
  const commission = (totalAmount * commissionPercent) / 100;
  const marketFee = parseFloat(purchaseForm.marketFee) || 0;
  const transport = parseFloat(purchaseForm.transport) || 0;
  const otherCharges = parseFloat(purchaseForm.otherCharges) || 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <ShoppingCart className="h-5 w-5" />
            <span>{t("Purchase Entry", "கொள்முதல் பதிவு")}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {/* OCR Upload Section */}
          <div className="mb-6 p-4 bg-blue-50 rounded-lg border border-blue-200">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-lg font-semibold text-blue-800">
                {t("OCR Auto-Fill", "OCR தானியங்கி நிரப்புதல்")}
              </h3>
              {isProcessingOCR && (
                <div className="flex items-center space-x-2 text-blue-600">
                  <RotateCcw className="h-4 w-4 animate-spin" />
                  <span className="text-sm">{t("Processing...", "செயலாக்கப்படுகிறது...")}</span>
                </div>
              )}
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
              <div className="flex-1">
                <Input
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  disabled={isProcessingOCR}
                  className="file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                />
              </div>
              <p className="text-sm text-blue-600">
                {t("Upload purchase receipt/bill to auto-fill form", "படிவத்தை தானியாக நிரப்ப கொள்முதல் ரசீதை பதிவேற்றவும்")}
              </p>
            </div>
            {ocrResult && (
              <div className="mt-3 p-3 bg-white rounded border">
                <div className="text-sm">
                  <span className="font-medium">{t("Extracted", "பிரித்தெடுக்கப்பட்டது")}: </span>
                  {ocrResult.supplierInfo && <span className="text-green-600 mr-4">{ocrResult.supplierInfo}</span>}
                  {ocrResult.billNumber && <span className="text-blue-600 mr-4">#{ocrResult.billNumber}</span>}
                  {ocrResult.date && <span className="text-purple-600">{ocrResult.date}</span>}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            <div>
              <label className="block text-sm font-medium mb-2">
                {t("Supplier", "விநியோகஸ்தர்")} <span className="text-red-500">*</span>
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
                {t("Purchase Date", "கொள்முதல் தேதி")} <span className="text-red-500">*</span>
              </label>
              <Input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="bg-white"
              />
            </div>
          </div>

          {/* Business Charges Section */}
          <Card className="mb-6">
            <CardHeader>
              <CardTitle className="text-lg">
                {t("Business Charges", "வணிக கட்டணங்கள்")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-2">
                    {t("Commission (%)", "கமிஷன் (%)")}
                  </label>
                  <Input
                    type="number"
                    step="0.1"
                    placeholder="0.0"
                    value={purchaseForm.commissionPercent}
                    onChange={(e) => setPurchaseForm(prev => ({ ...prev, commissionPercent: e.target.value }))}
                    className="bg-white"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">
                    {t("Market Fee (₹)", "சந்தை கட்டணம் (₹)")}
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={purchaseForm.marketFee}
                    onChange={(e) => setPurchaseForm(prev => ({ ...prev, marketFee: e.target.value }))}
                    className="bg-white"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">
                    {t("Transport (₹)", "போக்குவரத்து (₹)")}
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={purchaseForm.transport}
                    onChange={(e) => setPurchaseForm(prev => ({ ...prev, transport: e.target.value }))}
                    className="bg-white"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">
                    {t("Other Charges (₹)", "மற்ற கட்டணங்கள் (₹)")}
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={purchaseForm.otherCharges}
                    onChange={(e) => setPurchaseForm(prev => ({ ...prev, otherCharges: e.target.value }))}
                    className="bg-white"
                  />
                </div>
              </div>
              <div className="mt-4 p-3 bg-gray-50 rounded-lg">
                <div className="flex justify-between items-center text-sm">
                  <span>{t("Items Total:", "பொருட்கள் மொத்தம்:")}</span>
                  <span className="font-semibold">₹{totalAmount.toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center text-sm mt-1">
                  <span>{t("Commission:", "கமிஷன்:")}</span>
                  <span className="font-semibold">₹{commission.toFixed(2)} ({commissionPercent}%)</span>
                </div>
                <div className="flex justify-between items-center text-sm mt-1">
                  <span>{t("Other Charges:", "மற்ற கட்டணங்கள்:")}</span>
                  <span className="font-semibold">₹{(marketFee + transport + otherCharges).toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center text-lg font-bold mt-2 pt-2 border-t">
                  <span>{t("Net Amount:", "நிகர தொகை:")}</span>
                  <span className="text-green-600">₹{(totalAmount + commission + marketFee + transport + otherCharges).toFixed(2)}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 mb-6">
            <Card className="bg-gradient-to-r from-blue-50 to-blue-100 border-blue-200">
              <CardContent className="p-4 text-center">
                <div className="text-sm text-blue-600">{t("Total Items", "மொத்த பொருட்கள்")}</div>
                <div className="text-2xl font-bold text-blue-800">{items.length}</div>
              </CardContent>
            </Card>
            <Card className="bg-gradient-to-r from-green-50 to-green-100 border-green-200">
              <CardContent className="p-4 text-center">
                <div className="text-sm text-green-600">{t("Valid Items", "சரியான பொருட்கள்")}</div>
                <div className="text-2xl font-bold text-green-800">{validItemsCount}</div>
              </CardContent>
            </Card>
            <Card className="bg-gradient-to-r from-purple-50 to-purple-100 border-purple-200">
              <CardContent className="p-4 text-center">
                <div className="text-sm text-purple-600">{t("Total Quantity", "மொத்த அளவு")}</div>
                <div className="text-2xl font-bold text-purple-800">{totalQuantity.toFixed(3)}</div>
              </CardContent>
            </Card>
            <Card className="bg-gradient-to-r from-orange-50 to-orange-100 border-orange-200">
              <CardContent className="p-4 text-center">
                <div className="text-sm text-orange-600">{t("Total Amount", "மொத்த தொகை")}</div>
                <div className="text-2xl font-bold text-orange-800">₹{totalAmount.toFixed(2)}</div>
              </CardContent>
            </Card>
          </div>

          {/* Items Table */}
          <Card>
            <CardHeader>
              <div className="flex justify-between items-center">
                <CardTitle className="text-lg">
                  {t("Purchase Items", "கொள்முதல் பொருட்கள்")}
                </CardTitle>
                <Button onClick={addNewRow} size="sm">
                  <Plus className="h-4 w-4 mr-2" />
                  {t("Add Row", "வரிசையைச் சேர்க்கவும்")}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12">#</TableHead>
                      <TableHead className="min-w-[200px]">{t("Product", "தயாரிப்பு")}</TableHead>
                      <TableHead className="w-32">{t("Quantity (KG)", "அளவு (கிலோ)")}</TableHead>
                      <TableHead className="w-32">{t("Rate (₹/KG)", "விலை (₹/கிலோ)")}</TableHead>
                      <TableHead className="w-32">{t("Amount (₹)", "தொகை (₹)")}</TableHead>
                      <TableHead className="w-16">{t("Action", "செயல்")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((item, index) => (
                      <TableRow key={item.id} className="hover:bg-gray-50">
                        <TableCell className="font-medium">{index + 1}</TableCell>
                        <TableCell>
                          <Select 
                            value={item.productId?.toString() || ""} 
                            onValueChange={(value) => updateItem(item.id, 'productId', parseInt(value))}
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue placeholder={t("Select product", "தயாரிப்பைத் தேர்ந்தெடுக்கவும்")} />
                            </SelectTrigger>
                            <SelectContent>
                              {products.map((product) => (
                                <SelectItem key={product.id} value={product.id.toString()}>
                                  <div className="flex flex-col">
                                    <span className="font-medium">{product.tamilName}</span>
                                    <span className="text-xs text-gray-500">{product.englishName}</span>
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
                            placeholder="0.000"
                            value={item.quantity}
                            onChange={(e) => updateItem(item.id, 'quantity', e.target.value)}
                            className="w-full"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            step="0.01"
                            placeholder="0.00"
                            value={item.rate}
                            onChange={(e) => updateItem(item.id, 'rate', e.target.value)}
                            className="w-full"
                          />
                        </TableCell>
                        <TableCell>
                          <div className="font-medium">
                            {item.amount ? `₹${parseFloat(item.amount).toFixed(2)}` : '₹0.00'}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => removeRow(item.id)}
                            disabled={items.length === 1}
                            className="h-8 w-8 p-0 hover:bg-red-50 hover:text-red-600"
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

          {/* Action Buttons */}
          <div className="flex justify-between items-center pt-6">
            <div className="space-x-2">
              <Button variant="outline" onClick={clearAll}>
                <Trash2 className="h-4 w-4 mr-2" />
                {t("Clear All", "அனைத்தையும் அழிக்கவும்")}
              </Button>
              {ocrResult && (
                <Button 
                  variant="outline" 
                  onClick={() => setOcrResult(null)}
                  className="text-orange-600 border-orange-200 hover:bg-orange-50"
                >
                  <FileImage className="h-4 w-4 mr-2" />
                  {t("Clear OCR", "OCR அழிக்கவும்")}
                </Button>
              )}
            </div>
            <div className="space-x-2">
              <Button
                variant="outline"
                onClick={previewBill}
                disabled={!selectedPartyId || validItemsCount === 0}
              >
                <FileText className="h-4 w-4 mr-2" />
                {t("Preview Bill", "பில் முன்னோட்டம்")}
              </Button>
              <Button
                onClick={validateAndSave}
                disabled={!selectedPartyId || validItemsCount === 0 || savePurchasesMutation.isPending}
                className="bg-green-600 hover:bg-green-700"
              >
                <Save className="h-4 w-4 mr-2" />
                {savePurchasesMutation.isPending 
                  ? t("Saving...", "சேமிக்கப்படுகிறது...") 
                  : t("Save Purchase", "கொள்முதலை சேமிக்கவும்")}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Bill Preview Dialog */}
      {showBillPreview && selectedPartyId && (
        <PurchaseBillTemplate
          isOpen={showBillPreview}
          onClose={() => {
            setShowBillPreview(false);
            // Reset form after bill preview
            clearAll();
            setSavedPurchases([]);
          }}
          purchases={savedPurchases as any}
          party={parties.find(p => p.id === selectedPartyId)!}
          billNumber={`BILL-${Date.now()}`}
          totalAmount={totalAmount}
        />
      )}
    </div>
  );
}