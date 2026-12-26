import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { Shop } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Building2, Phone, Mail, User, Edit3, X, Users, Lock, ShieldCheck } from "lucide-react";
import { Link } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { useAuth } from "@/hooks/use-auth";
import { useEntitlements } from "@/hooks/use-entitlements";
import { ApiError } from "@/lib/queryClient";
import { normalizeList } from "@/types/api";
import { z } from "zod";

// Custom schema for shop form with phone numbers as array
const shopFormSchema = z.object({
  name: z.string().min(1, "Branch name is required"),
  tamilName: z.string().min(1, "Tamil name is required"),
  city: z.string().optional(),
  proprietorName: z.string().optional(),
  address: z.string().min(1, "Address is required"),
  email: z.string().email("Invalid email").optional().or(z.literal("")),
  gstNumber: z.string().optional(),
  isActive: z.boolean().default(true),
  phoneNumbers: z.array(z.string()).min(1, "At least one phone number is required"),
});

type ShopFormData = z.infer<typeof shopFormSchema>;

export default function ShopManagementPage() {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const { user, isPlatformAdmin, isTenantAdmin } = useAuth();
  const ent = useEntitlements();
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [editingShop, setEditingShop] = useState<Shop | null>(null);
  const [phoneNumbers, setPhoneNumbers] = useState<string[]>([""]);

  const { data: shopsData, isLoading } = useQuery({
    queryKey: ["/api/shops"],
    queryFn: async (): Promise<Shop[]> => {
      const res = await apiRequest("GET", "/api/shops");
      return normalizeList<Shop>(await res.json().catch(() => []), "shops");
    },
  });
  // Backend returns tenant-scoped shops (platform: all / support context).
  const shops = shopsData ?? [];

  const { data: cities = [] } = useQuery<any[]>({
    queryKey: ["/api/cities"],
  });

  const shopLimit = ent.limitState("shops");
  const multiShopBlocked = !isPlatformAdmin && !ent.hasFeature("multiShop") && shops.length >= 1;
  const atShopLimit = !isPlatformAdmin && (shopLimit.overLimit || multiShopBlocked);
  const platformNeedsContext = isPlatformAdmin && !user?.selectedShopId;
  const createBlocked = atShopLimit || platformNeedsContext;

  const createShopMutation = useMutation({
    mutationFn: async (shop: Record<string, unknown>) => {
      const res = await apiRequest("POST", "/api/shops", shop);
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/shops"] });
      setIsCreateDialogOpen(false);
      resetForm();
      toast({
        title: t("Shop Created", "கடை உருவாக்கப்பட்டது"),
        description: t("New shop created successfully", "புதிய கடை வெற்றிகரமாக உருவாக்கப்பட்டது"),
      });
    },
    onError: (error: Error) => {
      toast({
        title: t("Error", "பிழை"),
        description: error instanceof ApiError && error.upgradeUrl
          ? `${error.message} ${t("See Billing to upgrade.", "மேம்படுத்த பில்லிங்கைப் பார்க்கவும்.")}`
          : error.message,
        variant: "destructive",
      });
    },
  });

  const updateShopMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: Record<string, unknown> }) => {
      const res = await apiRequest("PUT", `/api/shops/${id}`, data);
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/shops"] });
      setEditingShop(null);
      resetForm();
      toast({
        title: t("Shop Updated", "கடை புதுப்பிக்கப்பட்டது"),
        description: t("Shop details updated successfully", "கடை விவரங்கள் வெற்றிகரமாக புதுப்பிக்கப்பட்டன"),
      });
    },
    onError: (error: Error) => {
      toast({
        title: t("Error", "பிழை"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const form = useForm<ShopFormData>({
    resolver: zodResolver(shopFormSchema),
    defaultValues: {
      name: "",
      tamilName: "",
      city: "",
      proprietorName: "",
      address: "",
      email: "",
      gstNumber: "",
      isActive: true,
      phoneNumbers: [""],
    },
  });

  const resetForm = () => {
    form.reset();
    setPhoneNumbers([""]);
    setEditingShop(null);
  };

  const addPhoneNumber = () => {
    setPhoneNumbers([...phoneNumbers, ""]);
  };

  const removePhoneNumber = (index: number) => {
    if (phoneNumbers.length > 1) {
      const newPhones = phoneNumbers.filter((_, i) => i !== index);
      setPhoneNumbers(newPhones);
      form.setValue("phoneNumbers", newPhones);
    }
  };

  const updatePhoneNumber = (index: number, value: string) => {
    const newPhones = [...phoneNumbers];
    newPhones[index] = value;
    setPhoneNumbers(newPhones);
    form.setValue("phoneNumbers", newPhones);
  };

  const editShop = (shop: Shop) => {
    setEditingShop(shop);
    const phones = shop.phone ? shop.phone.split(",").map(p => p.trim()) : [""];
    setPhoneNumbers(phones);
    form.reset({
      name: shop.name,
      tamilName: shop.tamilName,
      city: shop.city || "",
      proprietorName: shop.proprietorName || "",
      address: shop.address,
      email: shop.email || "",
      gstNumber: shop.gstNumber || "",
      isActive: shop.isActive,
      phoneNumbers: phones,
    });
    setIsCreateDialogOpen(true);
  };

  const onSubmit = (data: ShopFormData) => {
    const shopData: Record<string, unknown> = {
      name: data.name,
      tamilName: data.tamilName,
      city: data.city || null,
      proprietorName: data.proprietorName || null,
      address: data.address,
      phone: data.phoneNumbers.filter(p => p.trim() !== "").join(",") || null,
      email: data.email || null,
      gstNumber: data.gstNumber || null,
      isActive: data.isActive,
    };

    if (editingShop) {
      updateShopMutation.mutate({ id: editingShop.id, data: shopData });
    } else if (createBlocked) {
      toast({
        title: t("Shop limit reached", "கடை வரம்பு எட்டப்பட்டது"),
        description: platformNeedsContext
          ? t("Select a business shop in support view first, from the Platform console.", "முதலில் பிளாட்ஃபார்ம் கன்சோலில் ஆதரவு பார்வையில் கடையைத் தேர்ந்தெடுக்கவும்.")
          : t("Upgrade your plan in Billing to add more shops.", "மேலும் கடைகளைச் சேர்க்க பில்லிங்கில் திட்டத்தை மேம்படுத்தவும்."),
        variant: "destructive",
      });
    } else {
      createShopMutation.mutate(shopData);
    }
  };

  if (!user || (!isTenantAdmin && !isPlatformAdmin)) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-red-600 mb-4">
            {t("Access Denied", "அனுமதி மறுக்கப்பட்டது")}
          </h1>
          <p className="text-muted-foreground">
            {t("Branch management is for the Shop Admin.", "கிளை மேலாண்மை கடை நிர்வாகிக்கு மட்டும்.")}
          </p>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p>{language === "ta" ? "ஏற்றுகிறது..." : "Loading..."}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 overflow-x-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="ent-page-title">
            {t("Branch Management", "கிளை மேலாண்மை")}
          </h1>
          <p className="ent-page-subtitle mt-1">
            {t("Shops in your business, with print-header details for bills.", "உங்கள் வணிகத்தின் கடைகள், பில்களுக்கான தலைப்பு விவரங்களுடன்.")}
          </p>
          {!isPlatformAdmin && (
            <p className="mt-2 text-sm font-medium">
              {t("Branches", "கிளைகள்")}: {shops.length}
              {shopLimit.limit !== null
                ? ` / ${shopLimit.limit} ${t("in your plan", "உங்கள் திட்டத்தில்")}`
                : ` (${t("unlimited in your plan", "திட்டத்தில் வரம்பற்றது")})`}
              {ent.plan ? ` · ${ent.plan.name}` : ""}
            </p>
          )}
        </div>
        
        <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
          <DialogTrigger asChild>
            <Button
              className="touch-48 bg-teal-600 text-white hover:bg-teal-700"
              disabled={createBlocked}
              title={createBlocked ? t("Shop limit reached for your plan", "உங்கள் திட்டத்தின் கடை வரம்பு எட்டப்பட்டது") : undefined}
              onClick={() => {
                resetForm();
                setIsCreateDialogOpen(true);
              }}
            >
              {createBlocked ? <Lock className="h-4 w-4 mr-2" /> : <Plus className="h-4 w-4 mr-2" />}
              {t("New Branch", "புதிய கிளை")}
            </Button>
          </DialogTrigger>
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[600px]">
            <DialogHeader>
              <DialogTitle>
                {editingShop 
                  ? t("Edit Branch Details", "கிளை விவரங்களைத் திருத்தவும்")
                  : t("Create New Branch", "புதிய கிளை உருவாக்கவும்")
                }
              </DialogTitle>
            </DialogHeader>
            
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="name"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          {language === "ta" ? "கடையின் பெயர் (ஆங்கிலம்)" : "Shop Name (English)"}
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
                          {language === "ta" ? "கடையின் பெயர் (தமிழ்)" : "Shop Name (Tamil)"}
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
                  name="city"
                  render={({ field }) => {
                    const selectedCity = cities.find(c => c.name === field.value);
                    return (
                      <FormItem>
                        <FormLabel>
                          {language === "ta" ? "நகரம்" : "City"}
                        </FormLabel>
                        <Select value={field.value || ""} onValueChange={field.onChange}>
                          <FormControl>
                            <SelectTrigger data-testid="select-city">
                              <SelectValue placeholder={language === "ta" ? "நகரத்தைத் தேர்ந்தெடுக்கவும்" : "Select a city"}>
                                {selectedCity && (language === "ta" ? selectedCity.tamilName : selectedCity.name)}
                              </SelectValue>
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {cities.map((city) => (
                              <SelectItem key={city.id} value={city.name} data-testid={`city-option-${city.id}`}>
                                {language === "ta" ? city.tamilName : city.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    );
                  }}
                />

                <FormField
                  control={form.control}
                  name="address"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        {language === "ta" ? "முகவரி" : "Address"}
                      </FormLabel>
                      <FormControl>
                        <Textarea 
                          placeholder={language === "ta" 
                            ? "கடையின் முழு முகவரி..." 
                            : "Full shop address..."} 
                          {...field} 
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="proprietorName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        {t("Proprietor Name", "உரிமையாளர் பெயர்")}
                      </FormLabel>
                      <FormControl>
                        <Input placeholder={t("Enter proprietor name", "உரிமையாளர் பெயரை உள்ளிடவும்")} {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Phone Numbers Section */}
                <div>
                  <FormLabel className="text-sm font-medium">
                    {t("Phone Numbers", "தொலைபேசி எண்கள்")}
                  </FormLabel>
                  <div className="space-y-2 mt-2">
                    {phoneNumbers.map((phone, index) => (
                      <div key={index} className="flex items-center space-x-2">
                        <Phone className="h-4 w-4 text-muted-foreground" />
                        <Input
                          value={phone}
                          onChange={(e) => updatePhoneNumber(index, e.target.value)}
                          placeholder="+91 98765 43210"
                          className="flex-1"
                        />
                        {phoneNumbers.length > 1 && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => removePhoneNumber(index)}
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    ))}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={addPhoneNumber}
                      className="w-full"
                    >
                      <Plus className="h-4 w-4 mr-2" />
                      {t("Add Phone Number", "தொலைபேசி எண் சேர்க்கவும்")}
                    </Button>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          {t("Email", "மின்னஞ்சல்")}
                        </FormLabel>
                        <FormControl>
                          <Input placeholder="shop@example.com" {...field} />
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
                          {t("GST Number", "GST எண்")}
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
                          {language === "ta" ? "செயலில் உள்ளது" : "Active"}
                        </FormLabel>
                        <div className="text-sm text-muted-foreground">
                          {language === "ta" 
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
                    {language === "ta" ? "ரத்து" : "Cancel"}
                  </Button>
                  <Button type="submit" disabled={createShopMutation.isPending || updateShopMutation.isPending}>
                    {(createShopMutation.isPending || updateShopMutation.isPending)
                      ? t("Processing...", "செயலாக்கப்படுகிறது...")
                      : editingShop 
                        ? t("Update", "புதுப்பிக்கவும்")
                        : t("Create", "உருவாக்கு")
                    }
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      {platformNeedsContext && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-purple-200 bg-purple-50 px-4 py-3 text-sm text-purple-900" role="status">
          <ShieldCheck className="h-5 w-5 shrink-0" />
          <span className="min-w-0 flex-1">
            <strong>{t("Platform Admin:", "பிளாட்ஃபார்ம் நிர்வாகி:")}</strong>{" "}
            {t("shops belong to a business. To add or edit a shop, open the business in the Platform console and enter support view for one of its shops — a shop is never created without a business.", "கடைகள் ஒரு வணிகத்திற்கு உரியவை. கடையைச் சேர்க்க அல்லது திருத்த, பிளாட்ஃபார்ம் கன்சோலில் வணிகத்தைத் திறந்து ஆதரவு பார்வையில் நுழையவும்.")}
          </span>
          <Button asChild size="sm" variant="outline" className="border-purple-300 bg-white">
            <Link href="/platform">{t("Platform console", "பிளாட்ஃபார்ம் கன்சோல்")}</Link>
          </Button>
        </div>
      )}
      {atShopLimit && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
          <Lock className="h-5 w-5 shrink-0" />
          <span className="min-w-0 flex-1">
            {multiShopBlocked && shopLimit.limit === null
              ? t("Your plan includes one branch. Upgrade to a multi-branch plan to add branches.", "உங்கள் திட்டத்தில் ஒரு கிளை உள்ளது. கிளைகளைச் சேர்க்க பல-கிளை திட்டத்திற்கு மேம்படுத்தவும்.")
              : t(`You have reached your plan's shop limit (${shops.length}/${shopLimit.limit}). Upgrade to add more shops.`, `உங்கள் திட்டத்தின் கடை வரம்பை எட்டிவிட்டீர்கள் (${shops.length}/${shopLimit.limit}). மேலும் கடைகளுக்கு மேம்படுத்தவும்.`)}
          </span>
          <Button asChild size="sm" className="bg-teal-600 text-white hover:bg-teal-700">
            <Link href="/billing">{t("Upgrade in Billing", "பில்லிங்கில் மேம்படுத்து")}</Link>
          </Button>
        </div>
      )}

      <div className="grid gap-4">
        {shops?.map((shop) => (
          <Card key={shop.id} className="relative">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center space-x-3">
                  <div className="p-2 bg-primary/10 rounded-lg">
                    <Building2 className="h-6 w-6 text-primary" />
                  </div>
                  <div>
                    <CardTitle className="text-xl">
                      {t(shop.name, shop.tamilName)}
                    </CardTitle>
                    <p className="text-sm text-muted-foreground">
                      {t(shop.tamilName, shop.name)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center space-x-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => editShop(shop)}
                  >
                    <Edit3 className="h-4 w-4 mr-2" />
                    {t("Edit", "திருத்து")}
                  </Button>
                  <div className={`px-2 py-1 rounded-full text-xs font-medium ${
                    shop.isActive 
                      ? "bg-green-100 text-green-800" 
                      : "bg-red-100 text-red-800"
                  }`}>
                    {shop.isActive 
                      ? t("Active", "செயலில்")
                      : t("Inactive", "செயலில் இல்லை")
                    }
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {shop.proprietorName && (
                  <div>
                    <h4 className="font-medium text-sm text-muted-foreground mb-1 flex items-center">
                      <User className="h-4 w-4 mr-1" />
                      {t("Proprietor", "உரிமையாளர்")}
                    </h4>
                    <p className="text-sm">{shop.proprietorName}</p>
                  </div>
                )}
                <div>
                  <h4 className="font-medium text-sm text-muted-foreground mb-1">
                    {t("Address", "முகவரி")}
                  </h4>
                  <p className="text-sm">{shop.address}</p>
                </div>
                {shop.phone && shop.phone.length > 0 && (
                  <div>
                    <h4 className="font-medium text-sm text-muted-foreground mb-1 flex items-center">
                      <Phone className="h-4 w-4 mr-1" />
                      {t("Phone Numbers", "தொலைபேசி எண்கள்")}
                    </h4>
                    <div className="space-y-1">
                      {shop.phone.split(",").map((phoneNumber, index) => (
                        <p key={index} className="text-sm">{phoneNumber.trim()}</p>
                      ))}
                    </div>
                  </div>
                )}
                {shop.email && (
                  <div>
                    <h4 className="font-medium text-sm text-muted-foreground mb-1 flex items-center">
                      <Mail className="h-4 w-4 mr-1" />
                      {t("Email", "மின்னஞ்சல்")}
                    </h4>
                    <p className="text-sm">{shop.email}</p>
                  </div>
                )}
                {shop.gstNumber && (
                  <div>
                    <h4 className="font-medium text-sm text-muted-foreground mb-1">
                      {t("GST Number", "GST எண்")}
                    </h4>
                    <p className="text-sm">{shop.gstNumber}</p>
                  </div>
                )}
              </div>
              <div className="mt-4 pt-4 border-t">
                <div className="flex items-center text-sm text-muted-foreground">
                  <Users className="h-4 w-4 mr-1" />
                  <span>{language === "ta" ? "உருவாக்கப்பட்டது: " : "Created: "}</span>
                  <span>{shop.createdAt ? new Date(shop.createdAt).toLocaleDateString() : '-'}</span>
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
              {language === "ta" ? "கடைகள் இல்லை" : "No Shops Found"}
            </h3>
            <p className="text-muted-foreground text-center mb-4">
              {language === "ta" 
                ? "தொடங்க புதிய கடையை உருவாக்கவும்" 
                : "Create a new shop to get started"}
            </p>
            <Button disabled={createBlocked} onClick={() => setIsCreateDialogOpen(true)}>
              <Plus className="h-4 w-4 mr-2" />
              {language === "ta" ? "முதல் கடையை உருவாக்கவும்" : "Create First Shop"}
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}