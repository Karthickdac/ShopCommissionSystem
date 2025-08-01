import React, { useState, useEffect } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { useLanguage } from "@/lib/language-context";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { type Place, type Customer, type Party, type Product, type PurchaseVoucher, type InsertSale } from "@shared/schema";
import { ShoppingCart, Plus, Save } from "lucide-react";
import { format } from "date-fns";

export default function IndividualSaleEntryPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  
  const [selectedPlace, setSelectedPlace] = useState<string>("");
  const [selectedCustomer, setSelectedCustomer] = useState<string>("");
  const [selectedParty, setSelectedParty] = useState<string>("");
  const [selectedProduct, setSelectedProduct] = useState<string>("");
  const [selectedVoucher, setSelectedVoucher] = useState<string>("");
  const [quantity, setQuantity] = useState<string>("");
  const [price, setPrice] = useState<string>("");
  const [saleDate, setSaleDate] = useState<string>(new Date().toISOString().split('T')[0]);

  // Fetch data
  const { data: places = [] } = useQuery<Place[]>({
    queryKey: ["/api/places"],
  });

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: ["/api/customers"],
  });

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: purchaseVouchers = [] } = useQuery<PurchaseVoucher[]>({
    queryKey: ["/api/purchase-vouchers"],
  });

  // Generate bill number mutation
  const generateBillMutation = useMutation({
    mutationFn: async () => {
      const response = await fetch('/api/sales/generate-bill-number', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!response.ok) throw new Error('Failed to generate bill number');
      const data = await response.json();
      return data.billNumber;
    },
  });

  // Create sale mutation
  const createSaleMutation = useMutation({
    mutationFn: async (saleData: InsertSale) => {
      const response = await fetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(saleData),
      });
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to create sale: ${errorText}`);
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales"] });
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
      queryClient.invalidateQueries({ queryKey: ["/api/purchase-vouchers"] });
    },
  });

  // Get customers filtered by selected place
  const getCustomersByPlace = () => {
    if (!selectedPlace) return [];
    return customers.filter(customer => customer.placeId === parseInt(selectedPlace));
  };

  // Get parties that have active purchase vouchers
  const getAvailableParties = () => {
    const activePurchaseVouchers = purchaseVouchers.filter((v: any) => v.isActive === true);
    const partiesWithActiveVouchers = Array.from(new Set(activePurchaseVouchers.map((v: any) => v.partyId)));
    return parties.filter(party => partiesWithActiveVouchers.includes(party.id));
  };

  // Get available vouchers for selected party
  const getAvailableVouchers = () => {
    if (!selectedParty) return [];
    return purchaseVouchers.filter((v: any) => 
      v.partyId === parseInt(selectedParty) && v.isActive === true
    );
  };

  // Get product details for selected voucher
  const getVoucherProduct = () => {
    if (!selectedVoucher) return null;
    const voucher = purchaseVouchers.find((v: any) => v.id === parseInt(selectedVoucher));
    if (!voucher) return null;
    return products.find(p => p.id === voucher.productId);
  };

  // Reset downstream selections when upstream changes
  useEffect(() => {
    setSelectedCustomer("");
  }, [selectedPlace]);

  useEffect(() => {
    setSelectedProduct("");
    setSelectedVoucher("");
    setPrice("");
  }, [selectedParty]);

  useEffect(() => {
    setSelectedProduct("");
    const voucher = purchaseVouchers.find((v: any) => v.id === parseInt(selectedVoucher));
    if (voucher) {
      const product = products.find(p => p.id === voucher.productId);
      if (product) {
        setSelectedProduct(product.id.toString());
        setPrice(voucher.estimatedPrice || "");
      }
    }
  }, [selectedVoucher, purchaseVouchers, products]);

  // Calculate total
  const calculateTotal = () => {
    const qty = parseFloat(quantity) || 0;
    const unitPrice = parseFloat(price) || 0;
    return (qty * unitPrice).toFixed(2);
  };

  // Handle form submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!selectedPlace || !selectedCustomer || !selectedParty || !selectedVoucher || !quantity || !price) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please fill all required fields", "அனைத்து தேவையான புலங்களையும் நிரப்பவும்"),
        variant: "destructive",
      });
      return;
    }

    try {
      // Generate bill number
      const billNumber = await generateBillMutation.mutateAsync();
      
      // Get voucher details
      const voucher = purchaseVouchers.find((v: any) => v.id === parseInt(selectedVoucher));
      if (!voucher) {
        throw new Error("Selected voucher not found");
      }

      // Create sale data
      const saleData: InsertSale = {
        shopId: 1,
        billNo: billNumber,
        customerId: parseInt(selectedCustomer),
        partyId: parseInt(selectedParty),
        productId: voucher.productId,
        quantity: quantity,
        price: price,
        total: calculateTotal(),
        saleDate: new Date(saleDate),
      };

      await createSaleMutation.mutateAsync(saleData);

      toast({
        title: t("Sale Created", "விற்பனை உருவாக்கப்பட்டது"),
        description: t(`Sale saved with bill number: ${billNumber}`, `பில் எண்ணுடன் விற்பனை சேமிக்கப்பட்டது: ${billNumber}`),
      });

      // Reset form
      resetForm();

    } catch (error) {
      console.error("Sale creation error:", error);
      toast({
        title: t("Error", "பிழை"),
        description: t("Failed to create sale: " + (error as Error).message, "விற்பனையை உருவாக்க முடியவில்லை: " + (error as Error).message),
        variant: "destructive",
      });
    }
  };

  const resetForm = () => {
    setSelectedPlace("");
    setSelectedCustomer("");
    setSelectedParty("");
    setSelectedProduct("");
    setSelectedVoucher("");
    setQuantity("");
    setPrice("");
    setSaleDate(new Date().toISOString().split('T')[0]);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <ShoppingCart className="h-5 w-5" />
            <span>{t("Individual Sale Entry", "தனி விற்பனை பதிவு")}</span>
          </CardTitle>
        </CardHeader>
      </Card>

      {/* Sale Entry Form */}
      <Card>
        <CardHeader>
          <CardTitle>{t("Sale Details", "விற்பனை விவரங்கள்")}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Date */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="saleDate">{t("Sale Date", "விற்பனை தேதி")}</Label>
                <Input
                  id="saleDate"
                  type="date"
                  value={saleDate}
                  onChange={(e) => setSaleDate(e.target.value)}
                />
              </div>
            </div>

            {/* Place Selection */}
            <div>
              <Label>{t("Place", "இடம்")}</Label>
              <Select value={selectedPlace} onValueChange={setSelectedPlace}>
                <SelectTrigger>
                  <SelectValue placeholder={t("Select Place", "இடத்தைத் தேர்ந்தெடுக்கவும்")} />
                </SelectTrigger>
                <SelectContent>
                  {places.map((place) => (
                    <SelectItem key={place.id} value={place.id.toString()}>
                      {place.tamilName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Customer Selection (filtered by place) */}
            <div>
              <Label>{t("Customer", "வாடிக்கையாளர்")}</Label>
              <Select 
                value={selectedCustomer} 
                onValueChange={setSelectedCustomer}
                disabled={!selectedPlace}
              >
                <SelectTrigger>
                  <SelectValue placeholder={
                    selectedPlace 
                      ? t("Select Customer", "வாடிக்கையாளரைத் தேர்ந்தெடுக்கவும்")
                      : t("Select Place First", "முதலில் இடத்தைத் தேர்ந்தெடுக்கவும்")
                  } />
                </SelectTrigger>
                <SelectContent>
                  {getCustomersByPlace().map((customer) => (
                    <SelectItem key={customer.id} value={customer.id.toString()}>
                      {customer.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Party Selection */}
            <div>
              <Label>{t("Party/Supplier", "கட்சி/சப்ளையர்")}</Label>
              <Select value={selectedParty} onValueChange={setSelectedParty}>
                <SelectTrigger>
                  <SelectValue placeholder={t("Select Party", "கட்சியைத் தேர்ந்தெடுக்கவும்")} />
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

            {/* Purchase Voucher Selection */}
            <div>
              <Label>{t("Purchase Voucher", "கொள்முதல் வவுச்சர்")}</Label>
              <Select 
                value={selectedVoucher} 
                onValueChange={setSelectedVoucher}
                disabled={!selectedParty}
              >
                <SelectTrigger>
                  <SelectValue placeholder={
                    selectedParty 
                      ? t("Select Voucher", "வவுச்சரைத் தேர்ந்தெடுக்கவும்")
                      : t("Select Party First", "முதலில் கட்சியைத் தேர்ந்தெடுக்கவும்")
                  } />
                </SelectTrigger>
                <SelectContent>
                  {getAvailableVouchers().map((voucher: any) => {
                    const product = products.find(p => p.id === voucher.productId);
                    return (
                      <SelectItem key={voucher.id} value={voucher.id.toString()}>
                        V{voucher.id.toString().padStart(3, '0')} - {product?.tamilName} ({product?.englishName})
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            {/* Product Display (auto-filled from voucher) */}
            {getVoucherProduct() && (
              <div>
                <Label>{t("Product", "தயாரிப்பு")}</Label>
                <div className="p-3 bg-gray-50 rounded-md border">
                  <div className="font-medium">
                    {getVoucherProduct()?.tamilName} ({getVoucherProduct()?.englishName})
                  </div>
                  <div className="text-sm text-gray-600">
                    {t("Selected from voucher", "வவுச்சரிலிருந்து தேர்ந்தெடுக்கப்பட்டது")}
                  </div>
                </div>
              </div>
            )}

            {/* Quantity and Price */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="quantity">{t("Quantity (kg)", "அளவு (கிலோ)")}</Label>
                <Input
                  id="quantity"
                  type="number"
                  step="0.01"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder="0.00"
                />
              </div>
              <div>
                <Label htmlFor="price">{t("Price per kg", "ஒரு கிலோவிற்கு விலை")}</Label>
                <Input
                  id="price"
                  type="number"
                  step="0.01"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="0.00"
                />
              </div>
            </div>

            {/* Total Display */}
            {quantity && price && (
              <div>
                <Label>{t("Total Amount", "மொத்த தொகை")}</Label>
                <div className="p-3 bg-green-50 rounded-md border border-green-200">
                  <div className="text-2xl font-bold text-green-700">
                    ₹{calculateTotal()}
                  </div>
                </div>
              </div>
            )}

            {/* Submit Button */}
            <div className="flex justify-end space-x-2">
              <Button
                type="button"
                variant="outline"
                onClick={resetForm}
              >
                {t("Reset", "மீட்டமை")}
              </Button>
              <Button
                type="submit"
                disabled={createSaleMutation.isPending || generateBillMutation.isPending}
              >
                <Save className="h-4 w-4 mr-2" />
                {createSaleMutation.isPending || generateBillMutation.isPending
                  ? t("Saving...", "சேமிக்கிறது...")
                  : t("Save Sale", "விற்பனையை சேமிக்கவும்")
                }
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}