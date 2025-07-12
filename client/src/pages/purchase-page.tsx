import React, { useState } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Plus, Save, FileText, Trash2, ShoppingCart, Calculator } from "lucide-react";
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

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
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
      quantity: parseFloat(item.quantity).toFixed(3),
      price: parseFloat(item.rate).toFixed(2),
      total: parseFloat(item.amount).toFixed(2),
      purchaseDate: new Date(purchaseDate).toISOString(),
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
  };

  const totalAmount = items.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0);
  const totalQuantity = items.reduce((sum, item) => sum + (parseFloat(item.quantity) || 0), 0);
  const validItemsCount = items.filter(item => 
    item.productId && parseFloat(item.quantity) > 0 && parseFloat(item.rate) > 0
  ).length;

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

          {/* Summary Cards */}
          <div className="grid grid-cols-4 gap-4 mb-6">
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
            <Button variant="outline" onClick={clearAll}>
              <Trash2 className="h-4 w-4 mr-2" />
              {t("Clear All", "அனைத்தையும் அழிக்கவும்")}
            </Button>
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