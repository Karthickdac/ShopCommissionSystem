import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { insertShopSchema, type Shop, type InsertShop } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, Building2, Users } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";

export default function ShopManagementPage() {
  const { language } = useLanguage();
  const { toast } = useToast();
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);

  const { data: shops, isLoading } = useQuery<Shop[]>({
    queryKey: ["/api/shops"],
  });

  const createShopMutation = useMutation({
    mutationFn: async (shop: InsertShop) => {
      const res = await apiRequest("POST", "/api/shops", shop);
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/shops"] });
      setIsCreateDialogOpen(false);
      toast({
        title: language === "tamil" ? "கடை உருவாக்கப்பட்டது" : "Shop Created",
        description: language === "tamil" ? "புதிய கடை வெற்றிகரமாக உருவாக்கப்பட்டது" : "New shop created successfully",
      });
    },
    onError: (error: Error) => {
      toast({
        title: language === "tamil" ? "பிழை" : "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const form = useForm<InsertShop>({
    resolver: zodResolver(insertShopSchema),
    defaultValues: {
      name: "",
      tamilName: "",
      address: "",
      phone: "",
      gstNumber: "",
      isActive: true,
    },
  });

  const onSubmit = (data: InsertShop) => {
    createShopMutation.mutate(data);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p>{language === "tamil" ? "ஏற்றுகிறது..." : "Loading..."}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto py-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">
            {language === "tamil" ? "கடை மேலாண்மை" : "Shop Management"}
          </h1>
          <p className="text-muted-foreground mt-2">
            {language === "tamil" 
              ? "கடைகளை உருவாக்குங்கள் மற்றும் நிர்வகிக்கவும்" 
              : "Create and manage shops"}
          </p>
        </div>
        
        <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="h-4 w-4 mr-2" />
              {language === "tamil" ? "புதிய கடை" : "New Shop"}
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-[600px]">
            <DialogHeader>
              <DialogTitle>
                {language === "tamil" ? "புதிய கடை உருவாக்கவும்" : "Create New Shop"}
              </DialogTitle>
            </DialogHeader>
            
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="name"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          {language === "tamil" ? "கடையின் பெயர் (ஆங்கிலம்)" : "Shop Name (English)"}
                        </FormLabel>
                        <FormControl>
                          <Input placeholder="Fish Trading Co." {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  
                  <FormField
                    control={form.control}
                    name="tamilName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          {language === "tamil" ? "கடையின் பெயர் (தமிழ்)" : "Shop Name (Tamil)"}
                        </FormLabel>
                        <FormControl>
                          <Input placeholder="மீன் வர்த்தகம்" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name="address"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        {language === "tamil" ? "முகவரி" : "Address"}
                      </FormLabel>
                      <FormControl>
                        <Textarea 
                          placeholder={language === "tamil" 
                            ? "கடையின் முழு முகவரி..." 
                            : "Full shop address..."} 
                          {...field} 
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="phone"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          {language === "tamil" ? "தொலைபேசி எண்" : "Phone Number"}
                        </FormLabel>
                        <FormControl>
                          <Input placeholder="+91 98765 43210" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  
                  <FormField
                    control={form.control}
                    name="gstNumber"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          {language === "tamil" ? "GST எண்" : "GST Number"}
                        </FormLabel>
                        <FormControl>
                          <Input placeholder="29ABCDE1234F1Z5" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name="isActive"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                      <div className="space-y-0.5">
                        <FormLabel className="text-base">
                          {language === "tamil" ? "செயலில் உள்ளது" : "Active"}
                        </FormLabel>
                        <div className="text-sm text-muted-foreground">
                          {language === "tamil" 
                            ? "கடை செயல்பாடுகளை அனுமதிக்கவும்" 
                            : "Enable shop operations"}
                        </div>
                      </div>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />

                <div className="flex justify-end space-x-2 pt-4">
                  <Button 
                    type="button" 
                    variant="outline" 
                    onClick={() => setIsCreateDialogOpen(false)}
                  >
                    {language === "tamil" ? "ரத்து" : "Cancel"}
                  </Button>
                  <Button type="submit" disabled={createShopMutation.isPending}>
                    {createShopMutation.isPending 
                      ? (language === "tamil" ? "உருவாக்குகிறது..." : "Creating...")
                      : (language === "tamil" ? "உருவாக்கு" : "Create")
                    }
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid gap-6">
        {shops?.map((shop) => (
          <Card key={shop.id} className="relative">
            <CardHeader>
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <div className="p-2 bg-primary/10 rounded-lg">
                    <Building2 className="h-6 w-6 text-primary" />
                  </div>
                  <div>
                    <CardTitle className="text-xl">
                      {language === "tamil" ? shop.tamilName : shop.name}
                    </CardTitle>
                    <p className="text-sm text-muted-foreground">
                      {language === "tamil" ? shop.name : shop.tamilName}
                    </p>
                  </div>
                </div>
                <div className="flex items-center space-x-2">
                  <div className={`px-2 py-1 rounded-full text-xs font-medium ${
                    shop.isActive 
                      ? "bg-green-100 text-green-800" 
                      : "bg-red-100 text-red-800"
                  }`}>
                    {shop.isActive 
                      ? (language === "tamil" ? "செயலில்" : "Active")
                      : (language === "tamil" ? "செயலில் இல்லை" : "Inactive")
                    }
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <h4 className="font-medium text-sm text-muted-foreground mb-1">
                    {language === "tamil" ? "முகவரி" : "Address"}
                  </h4>
                  <p className="text-sm">{shop.address}</p>
                </div>
                {shop.phone && (
                  <div>
                    <h4 className="font-medium text-sm text-muted-foreground mb-1">
                      {language === "tamil" ? "தொலைபேசி" : "Phone"}
                    </h4>
                    <p className="text-sm">{shop.phone}</p>
                  </div>
                )}
                {shop.gstNumber && (
                  <div>
                    <h4 className="font-medium text-sm text-muted-foreground mb-1">
                      {language === "tamil" ? "GST எண்" : "GST Number"}
                    </h4>
                    <p className="text-sm">{shop.gstNumber}</p>
                  </div>
                )}
              </div>
              <div className="mt-4 pt-4 border-t">
                <div className="flex items-center text-sm text-muted-foreground">
                  <Users className="h-4 w-4 mr-1" />
                  <span>{language === "tamil" ? "உருவாக்கப்பட்டது: " : "Created: "}</span>
                  <span>{new Date(shop.createdAt).toLocaleDateString()}</span>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {shops?.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Building2 className="h-12 w-12 text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium mb-2">
              {language === "tamil" ? "கடைகள் இல்லை" : "No Shops Found"}
            </h3>
            <p className="text-muted-foreground text-center mb-4">
              {language === "tamil" 
                ? "தொடங்க புதிய கடையை உருவாக்கவும்" 
                : "Create a new shop to get started"}
            </p>
            <Button onClick={() => setIsCreateDialogOpen(true)}>
              <Plus className="h-4 w-4 mr-2" />
              {language === "tamil" ? "முதல் கடையை உருவாக்கவும்" : "Create First Shop"}
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}