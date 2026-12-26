import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/lib/language-context";
import { Plus, Trash2, Upload, FileDown, Scan } from "lucide-react";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { insertPurchaseSchema, type Party, type Product } from "@shared/schema";

interface PurchaseItem {
  productId: number;
  product: Product;
  quantity: string;
  price: string;
  total: string;
}

export function PurchaseSection() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [selectedParty, setSelectedParty] = useState<Party | null>(null);
  const [purchaseItems, setPurchaseItems] = useState<PurchaseItem[]>([]);
  const [purchaseDate, setPurchaseDate] = useState<Date>(new Date());
  const [showAddProduct, setShowAddProduct] = useState(false);

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const form = useForm({
    resolver: zodResolver(insertPurchaseSchema.omit({ partyId: true, purchaseDate: true })),
    defaultValues: {
      productId: undefined,
      quantity: "",
      price: "",
      total: "",
    },
  });

  const createBulkPurchaseMutation = useMutation({
    mutationFn: async (items: PurchaseItem[]) => {
      if (!selectedParty) {
        throw new Error("Please select a party first");
      }
      
      const promises = items.map(item => 
        fetch("/api/purchases", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            partyId: selectedParty.id,
            productId: item.productId,
            quantity: item.quantity,
            price: item.price,
            total: item.total,
            purchaseDate: purchaseDate,
          }),
        }).then(res => res.json())
      );
      
      return Promise.all(promises);
    },
    onSuccess: () => {
      toast({ 
        title: t("Success", "வெற்றி"), 
        description: t("Purchase orders created successfully", "கொள்முதல் ஆர்டர்கள் வெற்றிகரமாக உருவாக்கப்பட்டன") 
      });
      queryClient.invalidateQueries({ queryKey: ["/api/purchases"] });
      // Reset form
      setPurchaseItems([]);
      setSelectedParty(null);
      setShowAddProduct(false);
      form.reset();
    },
    onError: (error: Error) => {
      toast({
        title: t("Error", "பிழை"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: any) => {
    const selectedProduct = products.find(p => p.id === parseInt(data.productId));
    if (!selectedProduct) return;
    
    const quantity = parseFloat(data.quantity);
    const price = parseFloat(data.price);
    const total = quantity * price;
    
    const newItem: PurchaseItem = {
      productId: selectedProduct.id,
      product: selectedProduct,
      quantity: quantity.toString(),
      price: price.toString(),
      total: total.toString(),
    };
    
    // Add item to purchase list
    setPurchaseItems(prev => [...prev, newItem]);
    form.reset();
    setShowAddProduct(false);
    
    toast({
      title: t("Product Added", "பொருள் சேர்க்கப்பட்டது"),
      description: t(`${selectedProduct.tamilName} added to purchase list`, `${selectedProduct.tamilName} கொள்முதல் பட்டியலில் சேர்க்கப்பட்டது`),
    });
  };

  const removeItem = (index: number) => {
    setPurchaseItems(prev => prev.filter((_, i) => i !== index));
  };

  const getTotalAmount = () => {
    return purchaseItems.reduce((sum, item) => sum + parseFloat(item.total), 0);
  };

  const handleSavePurchase = () => {
    if (!selectedParty) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please select a party first", "முதலில் ஒரு கட்சியைத் தேர்ந்தெடுக்கவும்"),
        variant: "destructive",
      });
      return;
    }
    
    if (purchaseItems.length === 0) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please add at least one product", "குறைந்தபட்சம் ஒரு பொருளைச் சேர்க்கவும்"),
        variant: "destructive",
      });
      return;
    }
    
    createBulkPurchaseMutation.mutate(purchaseItems);
  };

  return (
    <div className="bg-white rounded-lg shadow-md p-6">
      <h2 className="text-2xl font-bold text-gray-800 mb-6">
        {t("Purchase Management", "கொள்முதல் மேலாண்மை")}
      </h2>

      {/* Party Selection */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>{t("Select Party", "கட்சி தேர்வு")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
                  <SelectValue placeholder={t("Select Party", "கட்சி தேர்வு")} />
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
            <div>
              <Label>{t("Purchase Date", "கொள்முதல் தேதி")}</Label>
              <Input
                type="date"
                value={purchaseDate.toISOString().split('T')[0]}
                onChange={(e) => setPurchaseDate(new Date(e.target.value))}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Product Selection */}
      {selectedParty && (
        <Card className="mb-6">
          <CardHeader>
            <div className="flex justify-between items-center">
              <CardTitle>{t("Products", "பொருட்கள்")}</CardTitle>
              <Button 
                onClick={() => setShowAddProduct(true)}
                disabled={!selectedParty}
              >
                <Plus className="h-4 w-4 mr-2" />
                {t("Add Product", "பொருள் சேர்க்கவும்")}
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {/* Products Table */}
            {purchaseItems.length > 0 ? (
              <div className="space-y-4">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse border border-gray-300">
                    <thead>
                      <tr className="bg-gray-50">
                        <th className="border border-gray-300 p-2 text-left">{t("Product", "பொருள்")}</th>
                        <th className="border border-gray-300 p-2 text-left">{t("Quantity", "அளவு")}</th>
                        <th className="border border-gray-300 p-2 text-left">{t("Price", "விலை")}</th>
                        <th className="border border-gray-300 p-2 text-left">{t("Total", "மொத்தம்")}</th>
                        <th className="border border-gray-300 p-2 text-left">{t("Action", "செயல்")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {purchaseItems.map((item, index) => (
                        <tr key={index}>
                          <td className="border border-gray-300 p-2">
                            {item.product.tamilName} / {item.product.englishName}
                          </td>
                          <td className="border border-gray-300 p-2">{item.quantity} {item.product.unit}</td>
                          <td className="border border-gray-300 p-2">₹{item.price}</td>
                          <td className="border border-gray-300 p-2">₹{item.total}</td>
                          <td className="border border-gray-300 p-2">
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={() => removeItem(index)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-gray-50 font-bold">
                        <td colSpan={3} className="border border-gray-300 p-2 text-right">
                          {t("Total Amount", "மொத்த தொகை")}:
                        </td>
                        <td className="border border-gray-300 p-2">₹{getTotalAmount().toFixed(2)}</td>
                        <td className="border border-gray-300 p-2"></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                
                <div className="flex justify-end">
                  <Button 
                    onClick={handleSavePurchase}
                    disabled={createBulkPurchaseMutation.isPending || purchaseItems.length === 0}
                    className="bg-green-600 hover:bg-green-700"
                  >
                    {createBulkPurchaseMutation.isPending ? t("Saving...", "சேமிக்கிறது...") : t("Save Purchase", "கொள்முதலைச் சேமிக்கவும்")}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="text-center py-8 text-gray-500">
                {t("No products added yet", "இன்னும் பொருட்கள் சேர்க்கப்படவில்லை")}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Add Product Dialog */}
      <Dialog open={showAddProduct} onOpenChange={setShowAddProduct}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("Add Product", "பொருள் சேர்க்கவும்")}</DialogTitle>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField
                control={form.control}
                name="productId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("Product", "தயாரிப்பு")}</FormLabel>
                    <Select onValueChange={(value) => field.onChange(parseInt(value))} value={(field.value as number | undefined)?.toString()}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder={t("Select Product", "தயாரிப்பு தேர்வு")} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {products.map((product) => (
                          <SelectItem key={product.id} value={product.id.toString()}>
                            {product.tamilName} / {product.englishName}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="quantity"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Quantity", "அளவு")}</FormLabel>
                      <FormControl>
                        <Input 
                          type="number" 
                          step="0.01" 
                          placeholder="0.00" 
                          {...field}
                          onChange={(e) => {
                            field.onChange(e.target.value);
                            const price = form.getValues("price");
                            if (price) {
                              const total = parseFloat(e.target.value || "0") * parseFloat(price);
                              form.setValue("total", total.toString());
                            }
                          }}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="price"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Price per unit", "ஒன்றுக்கு விலை")}</FormLabel>
                      <FormControl>
                        <Input 
                          type="number" 
                          step="0.01" 
                          placeholder="0.00" 
                          {...field}
                          onChange={(e) => {
                            field.onChange(e.target.value);
                            const quantity = form.getValues("quantity");
                            if (quantity) {
                              const total = parseFloat(quantity) * parseFloat(e.target.value || "0");
                              form.setValue("total", total.toString());
                            }
                          }}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name="total"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("Total Amount", "மொத்த தொகை")}</FormLabel>
                    <FormControl>
                      <Input type="number" step="0.01" placeholder="0.00" {...field} readOnly />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setShowAddProduct(false)}>
                  {t("Cancel", "ரத்து")}
                </Button>
                <Button type="submit">
                  {t("Add Product", "பொருள் சேர்க்கவும்")}
                </Button>
              </div>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </div>
  );
}