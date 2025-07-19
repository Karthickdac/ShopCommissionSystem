import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { SidebarLayout } from "@/components/sidebar-layout";
import { queryClient } from "@/lib/queryClient";
import { 
  Plus, 
  Save, 
  Trash2, 
  Receipt,
  ShoppingCart,
  Calculator
} from "lucide-react";
import type { Customer, Product, Party, Sale, InsertSale } from "@shared/schema";

interface SaleLineItem {
  id?: number;
  productId: number;
  product: Product;
  quantity: string;
  price: string;
  total: number;
}

export default function CombinedSalesPage() {
  const { t } = useLanguage();
  const { toast } = useToast();

  // Form state
  const [selectedCustomer, setSelectedCustomer] = useState<string>("");
  const [selectedParty, setSelectedParty] = useState<string>("");
  const [selectedProduct, setSelectedProduct] = useState<string>("");
  const [basePrice, setBasePrice] = useState<string>("");
  const [currentQuantity, setCurrentQuantity] = useState<string>("");
  
  // Bill state
  const [billItems, setBillItems] = useState<SaleLineItem[]>([]);
  const [saleDate, setSaleDate] = useState<string>(new Date().toISOString().split('T')[0]);

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: ["/api/customers"],
  });

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: existingSales = [] } = useQuery<Sale[]>({
    queryKey: ["/api/sales"],
  });

  const createSaleMutation = useMutation({
    mutationFn: async (sale: InsertSale) => {
      const response = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sale),
      });
      if (!response.ok) throw new Error("Failed to create sale");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales"] });
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
    },
  });

  // Check if customer already has sales today
  const customerHasSalesToday = () => {
    if (!selectedCustomer || !saleDate) return false;
    const today = new Date(saleDate).toDateString();
    return existingSales.some(sale => 
      sale.customerId === parseInt(selectedCustomer) && 
      new Date(sale.saleDate).toDateString() === today
    );
  };

  // Add item to bill
  const addItemToBill = () => {
    if (!selectedProduct || !currentQuantity || !basePrice) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please fill all fields", "அனைத்து புலங்களையும் நிரப்பவும்"),
        variant: "destructive",
      });
      return;
    }

    const product = products.find(p => p.id === parseInt(selectedProduct));
    if (!product) return;

    const quantity = parseFloat(currentQuantity);
    const price = parseFloat(basePrice);
    const total = quantity * price;

    const newItem: SaleLineItem = {
      productId: product.id,
      product,
      quantity: currentQuantity,
      price: basePrice,
      total,
    };

    setBillItems([...billItems, newItem]);
    setCurrentQuantity(""); // Clear only quantity
    
    toast({
      title: t("Item Added", "பொருள் சேர்க்கப்பட்டது"),
      description: `${product.tamilName} - ${quantity}kg @ ₹${price}`,
    });
  };

  // Remove item from bill
  const removeItem = (index: number) => {
    setBillItems(billItems.filter((_, i) => i !== index));
  };

  // Calculate bill total
  const billTotal = billItems.reduce((sum, item) => sum + item.total, 0);

  // Generate bill number
  const generateBillNumber = async (): Promise<string> => {
    try {
      const response = await fetch("/api/sales/generate-bill-no", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!response.ok) throw new Error("Failed to generate bill number");
      const data = await response.json();
      return data.billNo;
    } catch (error) {
      // Fallback bill number generation
      const timestamp = Date.now();
      return `CB-${timestamp}`;
    }
  };

  // Save entire bill
  const saveBill = async () => {
    if (!selectedCustomer || !selectedParty || billItems.length === 0) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please add items to the bill", "பில்லில் பொருட்களைச் சேர்க்கவும்"),
        variant: "destructive",
      });
      return;
    }

    if (customerHasSalesToday()) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Customer already has a bill today", "வாடிக்கையாளருக்கு இன்று ஏற்கனவே பில் உள்ளது"),
        variant: "destructive",
      });
      return;
    }

    try {
      // Generate a single bill number for all items
      const billNumber = await generateBillNumber();

      // Create sales for each item in the bill with the same bill number
      for (const item of billItems) {
        const saleData: InsertSale = {
          shopId: 1,
          billNo: billNumber,
          customerId: parseInt(selectedCustomer),
          partyId: parseInt(selectedParty),
          productId: item.productId,
          quantity: item.quantity,
          price: item.price,
          total: item.total.toString(),
          saleDate: new Date(saleDate),
        };

        await createSaleMutation.mutateAsync(saleData);
      }

      toast({
        title: t("Bill Saved", "பில் சேமிக்கப்பட்டது"),
        description: t(`Bill ${billNumber} saved with ${billItems.length} items`, `பில் ${billNumber} ${billItems.length} பொருட்களுடன் சேமிக்கப்பட்டது`),
      });

      // Clear the bill
      setBillItems([]);
      setCurrentQuantity("");
      
    } catch (error) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Failed to save bill", "பில் சேமிக்க முடியவில்லை"),
        variant: "destructive",
      });
    }
  };

  // Reset form when customer changes
  const handleCustomerChange = (customerId: string) => {
    setSelectedCustomer(customerId);
    setBillItems([]);
    setCurrentQuantity("");
  };

  const selectedCustomerData = customers.find(c => c.id === parseInt(selectedCustomer || "0"));
  const selectedPartyData = parties.find(p => p.id === parseInt(selectedParty || "0"));
  const selectedProductData = products.find(p => p.id === parseInt(selectedProduct || "0"));

  return (
    <SidebarLayout currentPage="combined-sales">
      <div className="space-y-6">
        {/* Header */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Receipt className="h-5 w-5" />
              <span>{t("Combined Sales Entry", "ஒருங்கிணைந்த விற்பனை நுழைவு")}</span>
            </CardTitle>
          </CardHeader>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Bill Setup */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <ShoppingCart className="h-4 w-4" />
                <span>{t("Bill Setup", "பில் அமைப்பு")}</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Customer Selection */}
              <div>
                <Label>{t("Customer", "வாடிக்கையாளர்")} *</Label>
                <Select value={selectedCustomer} onValueChange={handleCustomerChange}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("Select Customer", "வாடிக்கையாளரைத் தேர்ந்தெடுக்கவும்")} />
                  </SelectTrigger>
                  <SelectContent>
                    {customers.map((customer) => (
                      <SelectItem key={customer.id} value={customer.id.toString()}>
                        {customer.name} {customer.englishName && `(${customer.englishName})`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {customerHasSalesToday() && (
                  <p className="text-sm text-orange-600 mt-1">
                    {t("Customer already has a bill today", "வாடிக்கையாளருக்கு இன்று ஏற்கனவே பில் உள்ளது")}
                  </p>
                )}
              </div>

              {/* Party Selection */}
              <div>
                <Label>{t("Supplier/Party", "விநியோகஸ்தர்/கட்சி")} *</Label>
                <Select value={selectedParty} onValueChange={setSelectedParty}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("Select Party", "கட்சியைத் தேர்ந்தெடுக்கவும்")} />
                  </SelectTrigger>
                  <SelectContent>
                    {parties.map((party) => (
                      <SelectItem key={party.id} value={party.id.toString()}>
                        {party.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Sale Date */}
              <div>
                <Label>{t("Sale Date", "விற்பனை தேதி")}</Label>
                <Input
                  type="date"
                  value={saleDate}
                  onChange={(e) => setSaleDate(e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          {/* Item Entry */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Plus className="h-4 w-4" />
                <span>{t("Add Items", "பொருட்களைச் சேர்க்கவும்")}</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Product Selection */}
              <div>
                <Label>{t("Product", "தயாரிப்பு")} *</Label>
                <Select value={selectedProduct} onValueChange={setSelectedProduct}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("Select Product", "தயாரிப்பைத் தேர்ந்தெடுக்கவும்")} />
                  </SelectTrigger>
                  <SelectContent>
                    {products.map((product) => (
                      <SelectItem key={product.id} value={product.id.toString()}>
                        {product.tamilName} ({product.englishName})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Price */}
              <div>
                <Label>{t("Price per KG", "கிலோ விலை")} (₹) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={basePrice}
                  onChange={(e) => setBasePrice(e.target.value)}
                  placeholder="0.00"
                />
              </div>

              {/* Quantity */}
              <div>
                <Label>{t("Quantity", "அளவு")} (kg) *</Label>
                <Input
                  type="number"
                  step="0.1"
                  value={currentQuantity}
                  onChange={(e) => setCurrentQuantity(e.target.value)}
                  placeholder="0.0"
                />
              </div>

              {/* Total Preview */}
              {currentQuantity && basePrice && (
                <div className="p-3 bg-blue-50 rounded-lg">
                  <Label className="text-sm text-blue-700">
                    {t("Item Total", "பொருள் மொத்தம்")}: ₹{(parseFloat(currentQuantity || "0") * parseFloat(basePrice || "0")).toFixed(2)}
                  </Label>
                </div>
              )}

              <Button 
                onClick={addItemToBill}
                className="w-full"
                disabled={!selectedProduct || !currentQuantity || !basePrice}
              >
                <Plus className="h-4 w-4 mr-2" />
                {t("Add to Bill", "பில்லில் சேர்க்கவும்")}
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Bill Items */}
        {billItems.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Calculator className="h-4 w-4" />
                  <span>{t("Bill Items", "பில் பொருட்கள்")}</span>
                </div>
                <Badge variant="secondary">
                  {billItems.length} {t("items", "பொருட்கள்")}
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("Product", "தயாரிப்பு")}</TableHead>
                    <TableHead>{t("Quantity", "அளவு")}</TableHead>
                    <TableHead>{t("Price", "விலை")}</TableHead>
                    <TableHead>{t("Total", "மொத்தம்")}</TableHead>
                    <TableHead>{t("Action", "செயல்")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {billItems.map((item, index) => (
                    <TableRow key={index}>
                      <TableCell>
                        <div>
                          <div className="font-medium">{item.product.tamilName}</div>
                          <div className="text-sm text-gray-500">{item.product.englishName}</div>
                        </div>
                      </TableCell>
                      <TableCell>{item.quantity} kg</TableCell>
                      <TableCell>₹{item.price}</TableCell>
                      <TableCell className="font-medium">₹{item.total.toFixed(2)}</TableCell>
                      <TableCell>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => removeItem(index)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              {/* Bill Summary */}
              <div className="mt-6 p-4 bg-green-50 rounded-lg">
                <div className="flex justify-between items-center">
                  <div>
                    <p className="text-sm text-gray-600">
                      {t("Customer", "வாடிக்கையாளர்")}: {selectedCustomerData?.name}
                    </p>
                    <p className="text-sm text-gray-600">
                      {t("Party", "கட்சி")}: {selectedPartyData?.name}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-bold text-green-700">
                      {t("Total", "மொத்தம்")}: ₹{billTotal.toFixed(2)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex gap-3 mt-4">
                <Button 
                  onClick={saveBill}
                  className="flex-1"
                  disabled={billItems.length === 0 || !selectedCustomer || !selectedParty || createSaleMutation.isPending}
                >
                  <Save className="h-4 w-4 mr-2" />
                  {createSaleMutation.isPending ? t("Saving...", "சேமிக்கிறது...") : t("Save Bill", "பில் சேமிக்கவும்")}
                </Button>
                <Button 
                  variant="outline"
                  onClick={() => setBillItems([])}
                  disabled={billItems.length === 0}
                >
                  <Trash2 className="h-4 w-4 mr-2" />
                  {t("Clear Bill", "பில் அழிக்கவும்")}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </SidebarLayout>
  );
}