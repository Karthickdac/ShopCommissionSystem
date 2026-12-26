import React, { useState, useEffect, useMemo } from 'react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { useLanguage } from "@/lib/language-context";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { queryClient, newIdempotencyKey } from "@/lib/queryClient";
import { type Place, type Customer, type Party, type Product, type PurchaseVoucher, type InsertSale } from "@shared/schema";
import { ShoppingCart, Plus, Trash2, Printer, Eye } from "lucide-react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { BillTemplate } from "@/components/bill-template";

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

interface SaleItem {
  id: string;
  voucherId: string;
  productId: string;
  productName: string;
  quantity: string;
  price: string;
  total: number;
}

export default function IndividualSaleEntryPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  
  const [selectedPlace, setSelectedPlace] = useState<string>("");
  const [selectedCustomer, setSelectedCustomer] = useState<string>("");
  const [selectedParty, setSelectedParty] = useState<string>("");
  const [selectedVoucher, setSelectedVoucher] = useState<string>("");
  const [quantity, setQuantity] = useState<string>("");
  const [price, setPrice] = useState<string>("");
  const [saleDate, setSaleDate] = useState<string>(new Date().toISOString().split('T')[0]);
  
  // Customer autocomplete states
  const [customerSearchOpen, setCustomerSearchOpen] = useState(false);
  const [customerSearchValue, setCustomerSearchValue] = useState("");
  
  // Multiple items state
  const [saleItems, setSaleItems] = useState<SaleItem[]>([]);

  // Print preview state
  const [showPreview, setShowPreview] = useState(false);
  const [lastSavedBill, setLastSavedBill] = useState<string>("");
  
  // Store data for preview (before form reset)
  const [previewData, setPreviewData] = useState<{
    customer: string;
    items: SaleItem[];
    billNo: string;
  } | null>(null);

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
      const response = await fetch('/api/sales/generate-bill-no', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!response.ok) throw new Error('Failed to generate bill number');
      const data = await response.json();
      return data.billNo;
    },
  });

  // Create sale mutation
  const createSaleMutation = useMutation({
    mutationFn: async (salesData: (InsertSale & { deferWhatsApp?: boolean })[]) => {
      // Process each sale item sequentially to avoid race conditions
      const results = [];
      const attemptKey = newIdempotencyKey();
      for (let index = 0; index < salesData.length; index++) { const saleData = salesData[index];
        const response = await fetch('/api/sales', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': `${attemptKey}-${index}` },
          body: JSON.stringify(saleData),
        });
        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(`Failed to create sale: ${errorText}`);
        }
        const result = await response.json();
        results.push(result);
      }
      return results;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/sales'] });
    },
  });

  // Filter customers by place and search terms
  const filteredCustomers = useMemo(() => {
    let filtered = customers;
    
    // Filter by selected place
    if (selectedPlace) {
      filtered = filtered.filter(customer => customer.placeId === parseInt(selectedPlace));
    }
    
    // Filter by search term (both Tamil and English names)
    if (customerSearchValue) {
      const searchTerm = customerSearchValue.toLowerCase();
      filtered = filtered.filter(customer => 
        customer.name.toLowerCase().includes(searchTerm) ||
        (customer.englishName && customer.englishName.toLowerCase().includes(searchTerm))
      );
    }
    
    return filtered;
  }, [customers, selectedPlace, customerSearchValue]);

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

  // Get product from selected voucher
  const getVoucherProduct = () => {
    if (!selectedVoucher) return null;
    const voucher = purchaseVouchers.find((v: any) => v.id === parseInt(selectedVoucher));
    if (!voucher) return null;
    return products.find(p => p.id === voucher.productId);
  };

  // Auto-fill price when voucher is selected
  useEffect(() => {
    const voucher = purchaseVouchers.find((v: any) => v.id === parseInt(selectedVoucher));
    if (voucher) {
      const product = products.find(p => p.id === voucher.productId);
      if (product) {
        setPrice(voucher.estimatedPrice || "");
      }
    }
  }, [selectedVoucher, purchaseVouchers, products]);

  // Calculate total for current item
  const calculateCurrentTotal = () => {
    const qty = parseFloat(quantity) || 0;
    const prc = parseFloat(price) || 0;
    return (qty * prc).toFixed(2);
  };

  // Calculate grand total of all items
  const calculateGrandTotal = () => {
    return saleItems.reduce((total, item) => total + item.total, 0).toFixed(2);
  };

  // Add item to sale
  const addItemToSale = () => {
    if (!selectedVoucher || !quantity || !price) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please fill all fields", "அனைத்து புலங்களையும் நிரப்பவும்"),
        variant: "destructive",
      });
      return;
    }

    const product = getVoucherProduct();
    if (!product) return;

    const newItem: SaleItem = {
      id: Date.now().toString(),
      voucherId: selectedVoucher,
      productId: product.id.toString(),
      productName: `${product.tamilName} (${product.englishName})`,
      quantity,
      price,
      total: parseFloat(calculateCurrentTotal()),
    };

    setSaleItems([...saleItems, newItem]);
    
    // Reset item fields
    setSelectedVoucher("");
    setQuantity("");
    setPrice("");
  };

  // Remove item from sale
  const removeItem = (itemId: string) => {
    setSaleItems(saleItems.filter(item => item.id !== itemId));
  };

  // Submit sale
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!selectedPlace || !selectedCustomer || saleItems.length === 0) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please select place, customer and add at least one item", "இடம், வாடிக்கையாளர் தேர்ந்தெடுத்து குறைந்தது ஒரு பொருளாவது சேர்க்கவும்"),
        variant: "destructive",
      });
      return;
    }

    try {
      // Generate bill number
      const billNumber = await generateBillMutation.mutateAsync();

      // Get party ID from the first item's voucher
      const firstVoucher = purchaseVouchers.find(v => v.id === parseInt(saleItems[0].voucherId));
      const partyId = firstVoucher?.partyId || 4; // Fallback to default party

      // Create sales data for each item — ALL lines share the one bill
      // number (previously suffixed -01/-02 per item, splitting the bill).
      const salesData: (InsertSale & { deferWhatsApp: boolean })[] = saleItems.map((item) => ({
        shopId: 1,
        billNo: billNumber,
        // Suppress per-line WhatsApp; one confirmation after all lines save.
        deferWhatsApp: true,
        customerId: parseInt(selectedCustomer),
        productId: parseInt(item.productId),
        partyId: partyId,
        quantity: item.quantity,
        price: item.price,
        total: item.total.toString(),
        saleDate: new Date(saleDate),
        voucherId: parseInt(item.voucherId),
        paid: false, // Add the missing paid field
      }));

      await createSaleMutation.mutateAsync(salesData);

      // ONE WhatsApp confirmation for the complete bill (best-effort,
      // awaited so the send completes on serverless).
      const customerMobile = customers.find(c => c.id === parseInt(selectedCustomer))?.mobile;
      const whatsAppError = customerMobile
        ? await sendBillWhatsAppConfirmation(billNumber)
        : null;

      toast({
        title: t("Sales Created", "விற்பனைகள் உருவாக்கப்பட்டன"),
        description: t(`${saleItems.length} items saved with bill number: ${billNumber}`, `${saleItems.length} பொருட்கள் பில் எண்ணுடன் சேமிக்கப்பட்டன: ${billNumber}`),
      });

      if (whatsAppError) {
        toast({
          title: t("Bill saved — WhatsApp not sent", "பில் சேமிக்கப்பட்டது — WhatsApp அனுப்பப்படவில்லை"),
          description: whatsAppError,
          variant: "destructive",
        });
      }

      // Store preview data before resetting form
      setPreviewData({
        customer: selectedCustomer,
        items: [...saleItems],
        billNo: billNumber
      });
      
      // Set last saved bill for print preview
      setLastSavedBill(billNumber);
      
      // Show preview
      setShowPreview(true);
      
      // Reset form
      resetForm();

    } catch (error) {
      console.error("Sale creation error:", error);
      toast({
        title: t("Error", "பிழை"),
        description: t("Failed to create sales: " + (error as Error).message, "விற்பனைகளை உருவாக்க முடியவில்லை: " + (error as Error).message),
        variant: "destructive",
      });
    }
  };

  const resetForm = () => {
    setSelectedPlace("");
    setSelectedCustomer("");
    setSelectedParty("");
    setSelectedVoucher("");
    setQuantity("");
    setPrice("");
    setSaleDate(new Date().toISOString().split('T')[0]);
    setSaleItems([]);
    setCustomerSearchValue("");
  };

  // Get bill items for print preview
  const getPreviewBillItems = () => {
    if (!previewData) return [];
    
    return previewData.items.map(item => ({
      productId: parseInt(item.productId),
      product: products.find(p => p.id === parseInt(item.productId)) || products[0],
      quantity: parseFloat(item.quantity),
      price: parseFloat(item.price),
      total: item.total
    }));
  };

  // Get customer for preview
  const getPreviewCustomer = () => {
    if (!previewData) return null;
    return customers.find(c => c.id.toString() === previewData.customer) || null;
  };

  // Get total for preview
  const getPreviewTotal = () => {
    if (!previewData) return 0;
    return previewData.items.reduce((total, item) => total + item.total, 0);
  };

  return (
    <div className="p-4 space-y-4 max-w-6xl mx-auto">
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
        {/* Place and Customer selection */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <Label className="text-sm font-medium">{t("Place", "இடம்")}</Label>
            <Select value={selectedPlace} onValueChange={setSelectedPlace}>
              <SelectTrigger>
                <SelectValue placeholder={t("Select Place", "இடம் தேர்ந்தெடுக்கவும்")} />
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
            <Label className="text-sm font-medium">{t("Customer", "வாடிக்கையாளர்")}</Label>
            <Popover open={customerSearchOpen} onOpenChange={setCustomerSearchOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  aria-expanded={customerSearchOpen}
                  className="w-full justify-between"
                  disabled={!selectedPlace}
                >
                  {selectedCustomer
                    ? customers.find((customer) => customer.id.toString() === selectedCustomer)?.name
                    : selectedPlace 
                      ? t("Search customer...", "வாடிக்கையாளரைத் தேடுங்கள்...")
                      : t("Select place first", "முதலில் இடம் தேர்ந்தெடுக்கவும்")
                  }
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-full p-0">
                <Command>
                  <CommandInput 
                    placeholder={t("Search customer...", "வாடிக்கையாளரைத் தேடுங்கள்...")}
                    value={customerSearchValue}
                    onValueChange={setCustomerSearchValue}
                  />
                  <CommandList>
                    <CommandEmpty>{t("No customer found", "வாடிக்கையாளர் காணப்படவில்லை")}</CommandEmpty>
                    <CommandGroup>
                      {filteredCustomers.map((customer) => (
                        <CommandItem
                          key={customer.id}
                          value={`${customer.name} ${customer.englishName || ''}`}
                          onSelect={() => {
                            setSelectedCustomer(customer.id.toString());
                            setCustomerSearchOpen(false);
                            setCustomerSearchValue("");
                          }}
                        >
                          <div>
                            <div className="font-medium">{customer.name}</div>
                            {customer.englishName && (
                              <div className="text-sm text-gray-500">{customer.englishName}</div>
                            )}
                          </div>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {/* Item addition section */}
        <div className="border rounded-lg p-4 bg-gray-50">
          <h3 className="text-lg font-medium mb-4">{t("Add Items", "பொருட்களைச் சேர்க்கவும்")}</h3>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
            <div>
              <Label className="text-sm">{t("Party", "கட்சி")}</Label>
              <Select value={selectedParty} onValueChange={setSelectedParty}>
                <SelectTrigger>
                  <SelectValue placeholder={t("Select Party", "கட்சி")} />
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
              <Label className="text-sm">{t("Voucher", "வவுச்சர்")}</Label>
              <Select 
                value={selectedVoucher} 
                onValueChange={setSelectedVoucher}
                disabled={!selectedParty}
              >
                <SelectTrigger>
                  <SelectValue placeholder={
                    selectedParty ? t("Select Voucher", "வவுச்சர்") : t("Select Party First", "முதலில் கட்சி")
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

            <div>
              <Label className="text-sm">{t("Quantity (kg)", "அளவு (கிலோ)")}</Label>
              <Input
                type="number"
                step="0.01"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder="0.00"
              />
            </div>

            <div>
              <Label className="text-sm">{t("Price per kg", "விலை/கிலோ")}</Label>
              <Input
                type="number"
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0.00"
              />
            </div>

            <div>
              <Button
                type="button"
                onClick={addItemToSale}
                disabled={!selectedVoucher || !quantity || !price}
                className="w-full"
              >
                <Plus className="h-4 w-4 mr-2" />
                {t("Add", "சேர்க்கவும்")}
              </Button>
            </div>
          </div>

          {/* Product display */}
          {getVoucherProduct() && (
            <div className="mt-4 p-3 bg-white border rounded-md">
              <div className="font-medium text-sm">
                {getVoucherProduct()?.tamilName} ({getVoucherProduct()?.englishName})
              </div>
              {quantity && price && (
                <div className="text-sm text-green-600 font-medium">
                  {t("Total", "மொத்தம்")}: ₹{calculateCurrentTotal()}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Items list */}
        {saleItems.length > 0 && (
          <div className="border rounded-lg p-4">
            <h3 className="text-lg font-medium mb-4">{t("Sale Items", "விற்பனை பொருட்கள்")}</h3>
            
            <div className="space-y-2">
              {saleItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between bg-white p-3 border rounded-md"
                >
                  <div className="flex-1">
                    <div className="font-medium">{item.productName}</div>
                    <div className="text-sm text-gray-600">
                      {item.quantity} kg × ₹{item.price} = ₹{item.total.toFixed(2)}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => removeItem(item.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>

            <div className="mt-4 pt-4 border-t">
              <div className="text-xl font-bold text-green-600">
                {t("Grand Total", "மொத்த தொகை")}: ₹{calculateGrandTotal()}
              </div>
            </div>
          </div>
        )}

        {/* Submit section */}
        <div className="flex items-center justify-between pt-4 border-t">
          <div className="text-lg">
            {saleItems.length > 0 && (
              <span className="text-gray-600">
                {saleItems.length} {t("items", "பொருட்கள்")} - ₹{calculateGrandTotal()}
              </span>
            )}
          </div>
          
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={resetForm}
            >
              {t("Reset", "மீட்டமை")}
            </Button>
            
            {previewData && (
              <Dialog open={showPreview} onOpenChange={setShowPreview}>
                <DialogTrigger asChild>
                  <Button type="button" variant="outline">
                    <Eye className="h-4 w-4 mr-2" />
                    {t("Preview", "முன்னோட்டம்")}
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-w-4xl max-h-[90vh] overflow-auto">
                  <DialogHeader>
                    <DialogTitle>{t("Bill Preview", "பில் முன்னோட்டம்")}</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4">
                    <BillTemplate 
                      isOpen={true}
                      onClose={() => {
                        setShowPreview(false);
                        setPreviewData(null); // Clear preview data when closing
                      }}
                      billItems={getPreviewBillItems()}
                      customer={getPreviewCustomer()}
                      total={getPreviewTotal()}
                      billNo={previewData?.billNo || lastSavedBill}
                    />
                  </div>
                </DialogContent>
              </Dialog>
            )}
            
            <Button
              type="submit"
              disabled={createSaleMutation.isPending || generateBillMutation.isPending || saleItems.length === 0}
            >
              {createSaleMutation.isPending || generateBillMutation.isPending
                ? t("Saving...", "சேமிக்கிறது...")
                : t("Save Sales", "விற்பனைகளை சேமிக்கவும்")
              }
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}