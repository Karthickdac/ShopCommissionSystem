import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Upload, Download, Eye } from "lucide-react";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { insertPurchaseSchema, type Party, type Product } from "@shared/schema";

export function PurchaseSection() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [bulkFile, setBulkFile] = useState<File | null>(null);

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const form = useForm({
    resolver: zodResolver(insertPurchaseSchema),
    defaultValues: {
      partyId: undefined,
      productId: undefined,
      quantity: "",
      price: "",
      total: "",
      purchaseDate: new Date(),
    },
  });

  const createPurchaseMutation = useMutation({
    mutationFn: async (data: any) => {
      const response = await fetch("/api/purchases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return response.json();
    },
    onSuccess: () => {
      toast({ 
        title: t("Success", "வெற்றி"), 
        description: t("Purchase added successfully", "கொள்முதல் வெற்றிகரமாக சேர்க்கப்பட்டது") 
      });
      queryClient.invalidateQueries({ queryKey: ["/api/purchases"] });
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
    const quantity = parseFloat(data.quantity);
    const price = parseFloat(data.price);
    const total = quantity * price;
    
    createPurchaseMutation.mutate({
      ...data,
      quantity: quantity.toString(),
      price: price.toString(),
      total: total.toString(),
    });
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      setBulkFile(file);
      // TODO: Implement bulk upload processing
      toast({
        title: t("File uploaded", "ஃபைல் பதிவேற்றப்பட்டது"),
        description: t("Bulk purchase processing not yet implemented", "மொத்த கொள்முதல் செயலாக்கம் இன்னும் செயல்படுத்தப்படவில்லை"),
      });
    }
  };

  const downloadTemplate = () => {
    // TODO: Generate and download Excel template
    toast({
      title: t("Template download", "வார்ப்புரு பதிவிறக்கம்"),
      description: t("Template download not yet implemented", "வார்ப்புரு பதிவிறக்கம் இன்னும் செயல்படுத்தப்படவில்லை"),
    });
  };

  const openOCRScanner = () => {
    // TODO: Implement OCR scanning
    toast({
      title: t("OCR Scanner", "OCR ஸ்கேனர்"),
      description: t("OCR scanning not yet implemented", "OCR ஸ்கேனிங் இன்னும் செயல்படுத்தப்படவில்லை"),
    });
  };

  return (
    <div className="bg-white rounded-lg shadow-md p-6">
      <h2 className="text-2xl font-bold text-gray-800 mb-6">
        {t("Purchase Management", "கொள்முதல் மேலாண்மை")}
      </h2>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Single Entry */}
        <Card>
          <CardHeader>
            <CardTitle>
              {t("Single Purchase Entry", "ஒற்றை கொள்முதல் பதிவு")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <FormField
                  control={form.control}
                  name="partyId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Party Name", "கட்சி பெயர்")}</FormLabel>
                      <Select onValueChange={(value) => field.onChange(parseInt(value))} value={field.value?.toString()}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder={t("Select Party", "கட்சி தேர்வு")} />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {parties.map((party) => (
                            <SelectItem key={party.id} value={party.id.toString()}>
                              {party.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="productId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Product", "தயாரிப்பு")}</FormLabel>
                      <Select onValueChange={(value) => field.onChange(parseInt(value))} value={field.value?.toString()}>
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
                        <FormLabel>{t("Quantity (kg)", "அளவு (கிலோ)")}</FormLabel>
                        <FormControl>
                          <Input {...field} type="number" step="0.1" />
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
                        <FormLabel>{t("Price/kg", "விலை/கிலோ")}</FormLabel>
                        <FormControl>
                          <Input {...field} type="number" step="0.01" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name="purchaseDate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Purchase Date", "கொள்முதல் தேதி")}</FormLabel>
                      <FormControl>
                        <Input 
                          {...field} 
                          type="date" 
                          value={field.value instanceof Date ? field.value.toISOString().split('T')[0] : ''}
                          onChange={(e) => field.onChange(new Date(e.target.value))}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <Button 
                  type="submit" 
                  className="w-full"
                  disabled={createPurchaseMutation.isPending}
                >
                  {t("Add Purchase", "கொள்முதல் சேர்")}
                </Button>
              </form>
            </Form>
          </CardContent>
        </Card>

        {/* Bulk Upload */}
        <Card>
          <CardHeader>
            <CardTitle>
              {t("Bulk Purchase Upload", "மொத்த கொள்முதல் பதிவேற்றம்")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center">
              <Upload className="h-12 w-12 text-gray-400 mx-auto mb-2" />
              <p className="text-sm text-gray-600 mb-2">
                {t("Drop Excel file here or click to browse", "எக்ஸல் ஃபைல் போடுங்கள் அல்லது தேர்வு செய்யுங்கள்")}
              </p>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileUpload}
                className="hidden"
                id="bulk-purchase-file"
              />
              <Label htmlFor="bulk-purchase-file" className="cursor-pointer">
                <Button variant="outline" className="inline-flex">
                  {t("Choose File", "ஃபைல் தேர்வு")}
                </Button>
              </Label>
              {bulkFile && (
                <p className="text-sm text-green-600 mt-2">
                  {t("Selected", "தேர்ந்தெடுக்கப்பட்டது")}: {bulkFile.name}
                </p>
              )}
            </div>

            <div className="flex space-x-2">
              <Button 
                variant="secondary" 
                className="flex-1"
                onClick={downloadTemplate}
              >
                <Download className="h-4 w-4 mr-2" />
                {t("Download Template", "வார்ப்புரு பதிவிறக்கம்")}
              </Button>
              <Button 
                variant="outline" 
                className="flex-1"
                onClick={openOCRScanner}
              >
                <Eye className="h-4 w-4 mr-2" />
                {t("OCR Scan", "OCR ஸ்கேன்")}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
