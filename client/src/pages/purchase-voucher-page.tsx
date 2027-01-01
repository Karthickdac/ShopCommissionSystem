import React, { useState } from 'react';
import { istToday } from "@/lib/date";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useLanguage } from "@/lib/language-context";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { type Product, type Party, type PurchaseVoucher } from "@shared/schema";
import { Plus, Trash2, Save, FileText } from "lucide-react";
import { OcrBillUpload, type OcrApplied } from "@/components/ocr-bill-upload";

interface VoucherItem {
  id: string;
  productId?: number;
  estimatedQuantity: string;
  estimatedPrice: string;
  estimatedTotal: string;
  product?: Product;
}

export default function PurchaseVoucherPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  
  const [selectedPartyId, setSelectedPartyId] = useState<number | undefined>();
  const [voucherDate, setVoucherDate] = useState(istToday());
  const [items, setItems] = useState<VoucherItem[]>([
    { id: '1', productId: undefined, estimatedQuantity: '', estimatedPrice: '', estimatedTotal: '' }
  ]);

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const saveVoucherMutation = useMutation({
    mutationFn: async (vouchers: any[]) => {
      console.log("Saving vouchers:", vouchers);
      const results = await Promise.all(
        vouchers.map(async voucher => {
          const response = await fetch("/api/purchase-vouchers", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(voucher),
          });
          
          if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error || errorData.message || "Failed to save voucher");
          }
          
          return response.json();
        })
      );
      return results;
    },
    onSuccess: (results) => {
      console.log("Voucher save success:", results);
      toast({
        title: t("Success", "வெற்றி"),
        description: t("Purchase vouchers saved successfully", "கொள்முதல் வௌச்சர்கள் வெற்றிகரமாக சேமிக்கப்பட்டது"),
      });
      queryClient.invalidateQueries({ queryKey: ["/api/purchase-vouchers"] });
      clearAll();
    },
    onError: (error: Error) => {
      console.error("Voucher save error:", error);
      toast({
        title: t("Error", "பிழை"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const addNewRow = () => {
    const newId = (Math.max(...items.map(item => parseInt(item.id))) + 1).toString();
    setItems([...items, { id: newId, productId: undefined, estimatedQuantity: '', estimatedPrice: '', estimatedTotal: '' }]);
  };

  const removeRow = (id: string) => {
    if (items.length > 1) {
      setItems(items.filter(item => item.id !== id));
    }
  };

  const updateItem = (id: string, field: keyof VoucherItem, value: string | number) => {
    setItems(prev => 
      prev.map(item => {
        if (item.id !== id) return item;
        
        const updatedItem = { ...item, [field]: value };
        
        // Auto-populate price when product is selected
        if (field === 'productId' && value) {
          const selectedProduct = products.find(p => p.id === parseInt(value.toString()));
          if (selectedProduct) {
            updatedItem.estimatedPrice = selectedProduct.price.toString();
            updatedItem.product = selectedProduct;
          }
        }
        
        // Auto-calculate total when quantity or price changes
        if (field === 'estimatedQuantity' || field === 'estimatedPrice' || field === 'productId') {
          const quantity = parseFloat(field === 'estimatedQuantity' ? value.toString() : updatedItem.estimatedQuantity);
          const price = parseFloat(field === 'estimatedPrice' ? value.toString() : updatedItem.estimatedPrice);
          
          if (!isNaN(quantity) && !isNaN(price)) {
            updatedItem.estimatedTotal = (quantity * price).toFixed(2);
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
      parseFloat(item.estimatedQuantity) > 0 && 
      parseFloat(item.estimatedPrice) > 0
    );

    if (validItems.length === 0) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please add at least one valid item", "தயவுசெய்து குறைந்தபட்சம் ஒரு சரியான பொருளைச் சேர்க்கவும்"),
        variant: "destructive",
      });
      return;
    }

    const vouchers = validItems.map(item => ({
      partyId: selectedPartyId,
      productId: item.productId!,
      estimatedQuantity: item.estimatedQuantity,
      estimatedPrice: item.estimatedPrice,
      estimatedTotal: item.estimatedTotal,
      voucherDate: voucherDate,
    }));

    saveVoucherMutation.mutate(vouchers);
  };

  const clearAll = () => {
    setItems([{ id: '1', productId: undefined, estimatedQuantity: '', estimatedPrice: '', estimatedTotal: '' }]);
    setSelectedPartyId(undefined);
    setVoucherDate(istToday());
  };

  // OCR apply: fill the form only — user checks and presses Save Voucher.
  const applyOcr = (applied: OcrApplied) => {
    if (applied.partyId) setSelectedPartyId(applied.partyId);
    if (applied.date) setVoucherDate(applied.date);
    setItems(applied.items.map((i, idx) => ({
      id: String(idx + 1),
      productId: i.productId,
      estimatedQuantity: String(i.totalKg),
      estimatedPrice: String(i.rate),
      estimatedTotal: String(i.amount),
      product: i.product,
    })));
  };

  // Calculate summary statistics  
  const validItems = items.filter(item => 
    item.productId && parseFloat(item.estimatedQuantity) > 0 && parseFloat(item.estimatedPrice) > 0
  );
  const validItemsCount = validItems.length;
  const totalQuantity = validItems.reduce((sum, item) => sum + parseFloat(item.estimatedQuantity), 0);
  const totalAmount = validItems.reduce((sum, item) => sum + parseFloat(item.estimatedTotal), 0);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <FileText className="h-5 w-5" />
            <span>{t("Purchase Voucher Entry", "கொள்முதல் வௌச்சர் பதிவு")}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <OcrBillUpload products={products} parties={parties} onApply={applyOcr} />

          {/* Form Fields */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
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
                      <div className="flex flex-col">
                        <span className="font-medium">{party.name}</span>
                        <span className="text-xs text-gray-500">{party.mobile}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-2">
                {t("Voucher Date", "வௌச்சர் தேதி")} <span className="text-red-500">*</span>
              </label>
              <Input
                type="date"
                value={voucherDate}
                onChange={(e) => setVoucherDate(e.target.value)}
                className="bg-white"
              />
            </div>
          </div>

          {/* Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 mb-6">
            <Card className="bg-white border-slate-200">
              <CardContent className="p-4 text-center">
                <div className="text-sm text-blue-600">{t("Total Items", "மொத்த பொருட்கள்")}</div>
                <div className="text-2xl font-bold text-blue-800">{items.length}</div>
              </CardContent>
            </Card>
            <Card className="bg-white border-slate-200">
              <CardContent className="p-4 text-center">
                <div className="text-sm text-green-600">{t("Valid Items", "சரியான பொருட்கள்")}</div>
                <div className="text-2xl font-bold text-green-800">{validItemsCount}</div>
              </CardContent>
            </Card>
            <Card className="bg-white border-slate-200">
              <CardContent className="p-4 text-center">
                <div className="text-sm text-purple-600">{t("Total Quantity", "மொத்த அளவு")}</div>
                <div className="text-2xl font-bold text-purple-800">{totalQuantity.toFixed(3)}</div>
              </CardContent>
            </Card>
            <Card className="bg-white border-slate-200">
              <CardContent className="p-4 text-center">
                <div className="text-sm text-orange-600">{t("Estimated Total", "மதிப்பிடப்பட்ட மொத்தம்")}</div>
                <div className="text-2xl font-bold text-orange-800">₹{totalAmount.toFixed(2)}</div>
              </CardContent>
            </Card>
          </div>

          {/* Items Table */}
          <Card>
            <CardHeader>
              <div className="flex justify-between items-center">
                <CardTitle className="text-lg">
                  {t("Voucher Items", "வௌச்சர் பொருட்கள்")}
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
                      <TableHead className="w-32">{t("Est. Qty (KG)", "மதிப்பீட்டு அளவு (கிலோ)")}</TableHead>
                      <TableHead className="w-32">{t("Est. Price (₹/KG)", "மதிப்பீட்டு விலை (₹/கிலோ)")}</TableHead>
                      <TableHead className="w-32">{t("Est. Total (₹)", "மதிப்பீட்டு மொத்தம் (₹)")}</TableHead>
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
                            value={item.estimatedQuantity}
                            onChange={(e) => updateItem(item.id, 'estimatedQuantity', e.target.value)}
                            className="w-full"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            step="0.01"
                            placeholder="0.00"
                            value={item.estimatedPrice}
                            onChange={(e) => updateItem(item.id, 'estimatedPrice', e.target.value)}
                            className="w-full"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            step="0.01"
                            placeholder="0.00"
                            value={item.estimatedTotal}
                            onChange={(e) => updateItem(item.id, 'estimatedTotal', e.target.value)}
                            className="w-full bg-gray-50"
                            readOnly
                          />
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => removeRow(item.id)}
                            disabled={items.length === 1}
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
          <div className="flex justify-between pt-6">
            <Button variant="outline" onClick={clearAll}>
              {t("Clear All", "அனைத்தையும் அழி")}
            </Button>
            <div className="space-x-3">
              <Button 
                onClick={validateAndSave}
                disabled={saveVoucherMutation.isPending}
                className="bg-green-600 hover:bg-green-700"
              >
                <Save className="h-4 w-4 mr-2" />
                {saveVoucherMutation.isPending ? t("Saving...", "சேமிக்கப்படுகிறது...") : t("Save Voucher", "வௌச்சரை சேமிக்கவும்")}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}