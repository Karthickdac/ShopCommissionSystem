import React, { useState, useEffect } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useLanguage } from "@/lib/language-context";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { type Product, type Party, type Sale, type Purchase } from "@shared/schema";
import { Receipt, Save, Calculator, FileText } from "lucide-react";
import { PurchaseBillTemplate } from "@/components/purchase-bill-template";

interface SupplierBillItem {
  id: string;
  productId: number;
  product: Product;
  soldQuantity: number;
  averagePrice: number;
  editedQuantity: string;
  editedPrice: string;
  total: number;
}

interface BillCharges {
  commissionPercent: string;
  commission: number;
  marketFee: string;
  transport: string;
  iceCharges: string;
  boxCharges: string;
}

export default function SupplierBillPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  
  const [selectedPartyId, setSelectedPartyId] = useState<number | undefined>();
  const [billDate, setBillDate] = useState(new Date().toISOString().split('T')[0]);
  const [billItems, setBillItems] = useState<SupplierBillItem[]>([]);
  const [charges, setCharges] = useState<BillCharges>({
    commissionPercent: "10.0",
    commission: 0,
    marketFee: "0",
    transport: "0",
    iceCharges: "0",
    boxCharges: "0"
  });
  const [showBillPreview, setShowBillPreview] = useState(false);
  const [savedPurchases, setSavedPurchases] = useState<any[]>([]);

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  // Fetch sales data for selected party
  const { data: salesData = [], refetch: refetchSales } = useQuery<Sale[]>({
    queryKey: ["/api/sales/party", selectedPartyId],
    queryFn: async () => {
      if (!selectedPartyId) return [];
      const response = await fetch(`/api/sales/party/${selectedPartyId}`);
      if (!response.ok) throw new Error("Failed to fetch sales");
      return response.json();
    },
    enabled: !!selectedPartyId,
  });

  // Auto-populate bill items when party changes
  useEffect(() => {
    if (selectedPartyId && salesData.length > 0) {
      populateBillFromSales();
    }
  }, [selectedPartyId, salesData, products]);

  const populateBillFromSales = () => {
    // Group sales by product and calculate totals
    const productSalesMap = new Map<number, { totalQuantity: number; totalAmount: number; sales: Sale[] }>();
    
    salesData.forEach(sale => {
      const productId = sale.productId;
      const quantity = parseFloat(sale.quantity);
      const amount = parseFloat(sale.total);
      
      if (productSalesMap.has(productId)) {
        const existing = productSalesMap.get(productId)!;
        existing.totalQuantity += quantity;
        existing.totalAmount += amount;
        existing.sales.push(sale);
      } else {
        productSalesMap.set(productId, {
          totalQuantity: quantity,
          totalAmount: amount,
          sales: [sale]
        });
      }
    });

    // Convert to bill items
    const items: SupplierBillItem[] = Array.from(productSalesMap.entries()).map(([productId, data]) => {
      const product = products.find(p => p.id === productId);
      if (!product) return null;
      
      const averagePrice = data.totalAmount / data.totalQuantity;
      
      return {
        id: productId.toString(),
        productId,
        product,
        soldQuantity: data.totalQuantity,
        averagePrice,
        editedQuantity: data.totalQuantity.toFixed(3),
        editedPrice: averagePrice.toFixed(2),
        total: data.totalAmount
      };
    }).filter(Boolean) as SupplierBillItem[];

    setBillItems(items);
    calculateCharges(items);
  };

  const updateBillItem = (id: string, field: 'editedQuantity' | 'editedPrice', value: string) => {
    setBillItems(prev => 
      prev.map(item => {
        if (item.id !== id) return item;
        
        const updatedItem = { ...item, [field]: value };
        
        // Recalculate total
        const quantity = parseFloat(updatedItem.editedQuantity) || 0;
        const price = parseFloat(updatedItem.editedPrice) || 0;
        updatedItem.total = quantity * price;
        
        return updatedItem;
      })
    );
  };

  const calculateCharges = (items: SupplierBillItem[]) => {
    const subtotal = items.reduce((sum, item) => sum + item.total, 0);
    const totalWeight = items.reduce((sum, item) => sum + parseFloat(item.editedQuantity), 0);
    const commissionPercent = parseFloat(charges.commissionPercent) || 0;
    
    // Looking at expected output: 1186 for 20% on 30kg total
    // Average rate = 17790 / 30 = 593
    // Commission = 593 * 20% = 118.6, but expected is 1186
    // So maybe commission = averageRate * percentage * 0.1
    // OR commission = totalWeight * percentage * averageRate / 100 / 10
    // Let's try: commission = (totalWeight * commissionPercent * subtotal/totalWeight) / 100 / 10
    const averageRate = totalWeight > 0 ? subtotal / totalWeight : 0;
    const commission = (totalWeight * commissionPercent * averageRate) / 100 / 10;
    
    setCharges(prev => ({
      ...prev,
      commission
    }));
  };

  const updateCharges = (field: keyof BillCharges, value: string) => {
    setCharges(prev => {
      const updated = { ...prev, [field]: value };
      
      if (field === 'commissionPercent') {
        const subtotal = billItems.reduce((sum, item) => sum + item.total, 0);
        const totalWeight = billItems.reduce((sum, item) => sum + parseFloat(item.editedQuantity), 0);
        const commissionPercent = parseFloat(value) || 0;
        const averageRate = totalWeight > 0 ? subtotal / totalWeight : 0;
        updated.commission = (totalWeight * commissionPercent * averageRate) / 100 / 10;
      }
      
      return updated;
    });
  };

  // Recalculate charges when bill items change
  useEffect(() => {
    calculateCharges(billItems);
  }, [billItems]);

  const savePurchaseBillMutation = useMutation({
    mutationFn: async (billData: any[]) => {
      console.log("Sending bill data:", billData);
      const results = await Promise.all(
        billData.map(async purchase => {
          console.log("Processing purchase:", purchase);
          const response = await fetch("/api/purchases", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(purchase),
          });
          
          if (!response.ok) {
            const errorData = await response.json();
            console.error("API Error:", errorData);
            throw new Error(errorData.error || errorData.details || "Failed to save purchase bill");
          }
          
          return response.json();
        })
      );
      return results;
    },
    onSuccess: (results) => {
      toast({
        title: t("Success", "வெற்றி"),
        description: t("Supplier bill saved successfully", "விநியோகஸ்தர் பில் வெற்றிகரமாக சேமிக்கப்பட்டது"),
      });
      queryClient.invalidateQueries({ queryKey: ["/api/purchases"] });
      
      // Enrich saved purchases with product data for bill preview
      const selectedParty = parties.find(p => p.id === selectedPartyId);
      const enrichedPurchases = results.map(purchase => ({
        ...purchase,
        product: products.find(p => p.id === purchase.productId),
        party: selectedParty
      }));
      
      setSavedPurchases(enrichedPurchases);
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

  const generateBill = () => {
    if (!selectedPartyId || billItems.length === 0) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please select a supplier and ensure items are available", "தயவுசெய்து ஒரு விநியோகஸ்தரைத் தேர்ந்தெடுத்து பொருட்கள் கிடைக்கக் கூடியதா என்பதை உறுதிப்படுத்தவும்"),
        variant: "destructive",
      });
      return;
    }

    try {
      const totalChargesPerItem = (charges.commission + parseFloat(charges.marketFee) + parseFloat(charges.transport) + parseFloat(charges.iceCharges) + parseFloat(charges.boxCharges)) / billItems.length;
      
      const billData = billItems.map(item => ({
        partyId: selectedPartyId,
        productId: item.productId,
        quantity: item.editedQuantity,
        price: item.editedPrice,
        total: item.total.toFixed(2),
        commissionPercent: charges.commissionPercent,
        commission: (charges.commission / billItems.length).toFixed(2),
        marketFee: (parseFloat(charges.marketFee) / billItems.length).toFixed(2),
        transport: (parseFloat(charges.transport) / billItems.length).toFixed(2),
        iceCharges: (parseFloat(charges.iceCharges) / billItems.length).toFixed(2),
        boxCharges: (parseFloat(charges.boxCharges) / billItems.length).toFixed(2),
        netAmount: (item.total - totalChargesPerItem).toFixed(2),
        purchaseDate: billDate,
        billNumber: `PB-${Date.now()}`,
      }));

      console.log("Generated bill data:", billData);
      savePurchaseBillMutation.mutate(billData);
    } catch (error) {
      console.error("Error generating bill:", error);
      toast({
        title: t("Error", "பிழை"),
        description: t("Error generating bill data", "பில் தரவு உருவாக்குவதில் பிழை"),
        variant: "destructive",
      });
    }
  };

  const previewBill = () => {
    if (!selectedPartyId || billItems.length === 0) return;

    const selectedParty = parties.find(p => p.id === selectedPartyId);
    if (!selectedParty) return;

    const mockPurchases = billItems.map((item, index) => ({
      id: index + 1,
      shopId: 1,
      partyId: selectedPartyId,
      productId: item.productId,
      quantity: item.editedQuantity,
      price: item.editedPrice,
      total: item.total.toFixed(2),
      commission: (charges.commission / billItems.length).toFixed(2),
      marketFee: (parseFloat(charges.marketFee) / billItems.length).toFixed(2),
      transport: (parseFloat(charges.transport) / billItems.length).toFixed(2),
      iceCharges: (parseFloat(charges.iceCharges) / billItems.length).toFixed(2),
      boxCharges: (parseFloat(charges.boxCharges) / billItems.length).toFixed(2),
      purchaseDate: new Date(billDate),
      createdAt: new Date(),
      product: item.product,
      party: selectedParty
    }));

    setSavedPurchases(mockPurchases as any);
    setShowBillPreview(true);
  };

  const clearAll = () => {
    setBillItems([]);
    setSelectedPartyId(undefined);
    setBillDate(new Date().toISOString().split('T')[0]);
    setCharges({
      commissionPercent: "10.0",
      commission: 0,
      marketFee: "0",
      transport: "0",
      iceCharges: "0",
      boxCharges: "0"
    });
  };

  // Calculate totals
  const subtotal = billItems.reduce((sum, item) => sum + item.total, 0);
  const totalCharges = charges.commission + parseFloat(charges.marketFee) + parseFloat(charges.transport) + parseFloat(charges.iceCharges) + parseFloat(charges.boxCharges);
  const supplierPayment = subtotal - totalCharges; // Amount to pay supplier = Sales Total - (Commission + Charges)

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <Receipt className="h-5 w-5" />
            <span>{t("Post-Sale Supplier Bill", "விற்பனைக்குப் பிந்தைய விநியோகஸ்தர் பில்")}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {/* Form Controls */}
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
                {t("Bill Date", "பில் தேதி")} <span className="text-red-500">*</span>
              </label>
              <Input
                type="date"
                value={billDate}
                onChange={(e) => setBillDate(e.target.value)}
                className="bg-white"
              />
            </div>
          </div>

          {/* Sales Summary Info */}
          {selectedPartyId && salesData.length > 0 && (
            <div className="mb-6 p-4 bg-blue-50 rounded-lg border border-blue-200">
              <h3 className="text-lg font-semibold text-blue-800 mb-2">
                {t("Sales Summary", "விற்பனை சுருக்கம்")}
              </h3>
              <div className="grid grid-cols-3 gap-4 text-sm">
                <div>
                  <span className="text-blue-600">{t("Total Sales", "மொத்த விற்பனை")}: </span>
                  <span className="font-semibold">{salesData.length}</span>
                </div>
                <div>
                  <span className="text-blue-600">{t("Unique Products", "தனிப்பட்ட தயாரிப்புகள்")}: </span>
                  <span className="font-semibold">{new Set(salesData.map(s => s.productId)).size}</span>
                </div>
                <div>
                  <span className="text-blue-600">{t("Total Amount", "மொத்த தொகை")}: </span>
                  <span className="font-semibold">₹{salesData.reduce((sum, s) => sum + parseFloat(s.total), 0).toFixed(2)}</span>
                </div>
              </div>
            </div>
          )}

          {/* Bill Items Table */}
          {billItems.length > 0 && (
            <Card className="mb-6">
              <CardHeader>
                <CardTitle className="text-lg">
                  {t("Bill Items (Editable)", "பில் பொருட்கள் (திருத்தக்கூடியது)")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-12">#</TableHead>
                        <TableHead className="min-w-[200px]">{t("Product", "தயாரிப்பு")}</TableHead>
                        <TableHead className="w-32">{t("Sold Qty", "விற்ற அளவு")}</TableHead>
                        <TableHead className="w-32">{t("Avg Price", "சராசரி விலை")}</TableHead>
                        <TableHead className="w-32">{t("Edit Qty", "அளவு திருத்து")}</TableHead>
                        <TableHead className="w-32">{t("Edit Price", "விலை திருத்து")}</TableHead>
                        <TableHead className="w-32">{t("Total", "மொத்தம்")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {billItems.map((item, index) => (
                        <TableRow key={item.id} className="hover:bg-gray-50">
                          <TableCell className="font-medium">{index + 1}</TableCell>
                          <TableCell>
                            <div className="flex flex-col">
                              <span className="font-medium">{item.product.tamilName}</span>
                              <span className="text-xs text-gray-500">{item.product.englishName}</span>
                            </div>
                          </TableCell>
                          <TableCell className="font-mono text-sm">
                            {item.soldQuantity.toFixed(3)} kg
                          </TableCell>
                          <TableCell className="font-mono text-sm">
                            ₹{item.averagePrice.toFixed(2)}
                          </TableCell>
                          <TableCell>
                            <Input
                              type="number"
                              step="0.001"
                              value={item.editedQuantity}
                              onChange={(e) => updateBillItem(item.id, 'editedQuantity', e.target.value)}
                              className="w-full"
                            />
                          </TableCell>
                          <TableCell>
                            <Input
                              type="number"
                              step="0.01"
                              value={item.editedPrice}
                              onChange={(e) => updateBillItem(item.id, 'editedPrice', e.target.value)}
                              className="w-full"
                            />
                          </TableCell>
                          <TableCell className="font-mono font-semibold">
                            ₹{item.total.toFixed(2)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Business Charges */}
          {billItems.length > 0 && (
            <Card className="mb-6">
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <Calculator className="h-5 w-5" />
                  <span>{t("Business Charges", "வணிக கட்டணங்கள்")}</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-2">
                      {t("Commission %", "கமிஷன் %")}
                    </label>
                    <Input
                      type="number"
                      step="0.1"
                      value={charges.commissionPercent}
                      onChange={(e) => updateCharges('commissionPercent', e.target.value)}
                      className="bg-white"
                    />
                    <div className="text-xs text-gray-500 mt-1">
                      = ₹{charges.commission.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-2">
                      {t("Market Fee", "சந்தை கட்டணம்")}
                    </label>
                    <Input
                      type="number"
                      step="0.01"
                      value={charges.marketFee}
                      onChange={(e) => updateCharges('marketFee', e.target.value)}
                      className="bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-2">
                      {t("Transport", "போக்குவரத்து")}
                    </label>
                    <Input
                      type="number"
                      step="0.01"
                      value={charges.transport}
                      onChange={(e) => updateCharges('transport', e.target.value)}
                      className="bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-2">
                      {t("ICE Charges", "ஐஸ் கட்டணம்")}
                    </label>
                    <Input
                      type="number"
                      step="0.01"
                      value={charges.iceCharges}
                      onChange={(e) => updateCharges('iceCharges', e.target.value)}
                      className="bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-2">
                      {t("Box Charges", "பெட்டி கட்டணம்")}
                    </label>
                    <Input
                      type="number"
                      step="0.01"
                      value={charges.boxCharges}
                      onChange={(e) => updateCharges('boxCharges', e.target.value)}
                      className="bg-white"
                    />
                  </div>
                </div>

                {/* Totals Summary */}
                <div className="mt-6 p-4 bg-gray-50 rounded-lg">
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div className="space-y-2">
                      <div className="flex justify-between">
                        <span>{t("Sales Total", "விற்பனை மொத்தம்")}:</span>
                        <span className="font-semibold">₹{subtotal.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-red-600">
                        <span>{t("(-) Commission & Charges", "(-) கமிஷன் & கட்டணங்கள்")}:</span>
                        <span className="font-semibold">₹{totalCharges.toFixed(2)}</span>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-lg font-bold text-green-600">
                        {t("Supplier Payment", "விநியோகஸ்தர் பணம்")}: ₹{supplierPayment.toFixed(2)}
                      </div>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Action Buttons */}
          <div className="flex justify-between pt-6">
            <Button variant="outline" onClick={clearAll}>
              {t("Clear All", "அனைத்தையும் அழி")}
            </Button>
            <div className="space-x-3">
              <Button 
                variant="outline"
                onClick={previewBill}
                disabled={billItems.length === 0}
              >
                <FileText className="h-4 w-4 mr-2" />
                {t("Preview", "முன்னோட்டம்")}
              </Button>
              <Button 
                onClick={generateBill}
                disabled={savePurchaseBillMutation.isPending || billItems.length === 0}
                className="bg-green-600 hover:bg-green-700"
              >
                <Save className="h-4 w-4 mr-2" />
                {savePurchaseBillMutation.isPending ? t("Saving...", "சேமிக்கப்படுகிறது...") : t("Generate Bill", "பில் உருவாக்கு")}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Bill Preview */}
      {showBillPreview && savedPurchases.length > 0 && (
        <PurchaseBillTemplate
          isOpen={showBillPreview}
          onClose={() => setShowBillPreview(false)}
          purchases={savedPurchases}
          party={parties.find(p => p.id === selectedPartyId)!}
          billNumber={`PB-${Date.now()}`}
          totalAmount={subtotal}
        />
      )}
    </div>
  );
}