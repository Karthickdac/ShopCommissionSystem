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
    <div className="p-4 space-y-4 max-w-4xl mx-auto">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <ShoppingCart className="h-6 w-6" />
          {t("Individual Sale Entry", "தனி விற்பனை பதிவு")}
        </h1>
        <Input
          type="date"
          value={saleDate}
          onChange={(e) => setSaleDate(e.target.value)}
          className="w-40"
        />
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Main selection row */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <Select value={selectedPlace} onValueChange={setSelectedPlace}>
              <SelectTrigger>
                <SelectValue placeholder={t("Select Place", "இடம்")} />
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

          <div>
            <Select 
              value={selectedCustomer} 
              onValueChange={setSelectedCustomer}
              disabled={!selectedPlace}
            >
              <SelectTrigger>
                <SelectValue placeholder={
                  selectedPlace ? t("Customer", "வாடிக்கையாளர்") : t("Select Place First", "முதலில் இடம்")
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

          <div>
            <Select value={selectedParty} onValueChange={setSelectedParty}>
              <SelectTrigger>
                <SelectValue placeholder={t("Party", "கட்சி")} />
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
            <Select 
              value={selectedVoucher} 
              onValueChange={setSelectedVoucher}
              disabled={!selectedParty}
            >
              <SelectTrigger>
                <SelectValue placeholder={
                  selectedParty ? t("Voucher", "வவுச்சர்") : t("Select Party First", "முதலில் கட்சி")
                } />
              </SelectTrigger>
              <SelectContent>
                {getAvailableVouchers().map((voucher: any) => {
                  const product = products.find(p => p.id === voucher.productId);
                  return (
                    <SelectItem key={voucher.id} value={voucher.id.toString()}>
                      V{voucher.id.toString().padStart(3, '0')} - {product?.tamilName}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Product and quantity row */}
        {getVoucherProduct() && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
            <div className="md:col-span-2">
              <div className="p-3 bg-gray-50 rounded-md border text-sm">
                <div className="font-medium">
                  {getVoucherProduct()?.tamilName} ({getVoucherProduct()?.englishName})
                </div>
              </div>
            </div>
            
            <div>
              <Label htmlFor="quantity" className="text-sm">{t("Quantity (kg)", "அளவு (கிலோ)")}</Label>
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
              <Label htmlFor="price" className="text-sm">{t("Price per kg", "விலை/கிலோ")}</Label>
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
        )}

        {/* Total and actions */}
        {quantity && price && (
          <div className="flex items-center justify-between pt-4 border-t">
            <div className="text-2xl font-bold text-green-600">
              {t("Total", "மொத்தம்")}: ₹{calculateTotal()}
            </div>
            
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={resetForm}
                size="sm"
              >
                {t("Reset", "மீட்டமை")}
              </Button>
              <Button
                type="submit"
                disabled={createSaleMutation.isPending || generateBillMutation.isPending}
                size="sm"
              >
                {createSaleMutation.isPending || generateBillMutation.isPending
                  ? t("Saving...", "சேமிக்கிறது...")
                  : t("Save Sale", "சேமிக்கவும்")
                }
              </Button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}