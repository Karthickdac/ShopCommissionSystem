import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Edit, Trash2, CreditCard, MessageCircle } from "lucide-react";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { 
  insertProductSchema, 
  insertCustomerSchema, 
  insertPartySchema, 
  insertPlaceSchema,
  type Product,
  type Customer,
  type Party,
  type Place
} from "@shared/schema";

export function MastersSection() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState("products");

  return (
    <div className="bg-white rounded-lg shadow-md p-6">
      <h2 className="text-2xl font-bold text-gray-800 mb-6">
        {t("Master Data Management", "மாஸ்டர் டேட்டா மேலாண்மை")}
      </h2>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="products">
            {t("Products", "தயாரிப்புகள்")}
          </TabsTrigger>
          <TabsTrigger value="customers">
            {t("Customers", "வாடிக்கையாளர்கள்")}
          </TabsTrigger>
          <TabsTrigger value="parties">
            {t("Parties", "கட்சிகள்")}
          </TabsTrigger>
          <TabsTrigger value="places">
            {t("Places", "இடங்கள்")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="products">
          <ProductsTab />
        </TabsContent>

        <TabsContent value="customers">
          <CustomersTab />
        </TabsContent>

        <TabsContent value="parties">
          <PartiesTab />
        </TabsContent>

        <TabsContent value="places">
          <PlacesTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ProductsTab() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const form = useForm({
    resolver: zodResolver(insertProductSchema),
    defaultValues: {
      tamilName: "",
      englishName: "",
      price: "",
      unit: "kg",
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      const response = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return response.json();
    },
    onSuccess: () => {
      toast({ title: t("Success", "வெற்றி"), description: t("Product created", "தயாரிப்பு உருவாக்கப்பட்டது") });
      queryClient.invalidateQueries({ queryKey: ["/api/products"] });
      setIsDialogOpen(false);
      form.reset();
      setEditingProduct(null);
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (data: any) => {
      const response = await fetch(`/api/products/${editingProduct?.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return response.json();
    },
    onSuccess: () => {
      toast({ title: t("Success", "வெற்றி"), description: t("Product updated", "தயாரிப்பு புதுப்பிக்கப்பட்டது") });
      queryClient.invalidateQueries({ queryKey: ["/api/products"] });
      setIsDialogOpen(false);
      form.reset();
      setEditingProduct(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await fetch(`/api/products/${id}`, { method: "DELETE" });
    },
    onSuccess: () => {
      toast({ title: t("Success", "வெற்றி"), description: t("Product deleted", "தயாரிப்பு நீக்கப்பட்டது") });
      queryClient.invalidateQueries({ queryKey: ["/api/products"] });
    },
  });

  const onSubmit = (data: any) => {
    if (editingProduct) {
      updateMutation.mutate(data);
    } else {
      createMutation.mutate(data);
    }
  };

  const handleEdit = (product: Product) => {
    setEditingProduct(product);
    form.reset({
      tamilName: product.tamilName,
      englishName: product.englishName,
      price: product.price,
      unit: product.unit,
    });
    setIsDialogOpen(true);
  };

  const handleCloseDialog = () => {
    setIsDialogOpen(false);
    setEditingProduct(null);
    form.reset();
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h3 className="text-lg font-semibold">
          {t("Products Management", "தயாரிப்புகள் மேலாண்மை")}
        </h3>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="h-4 w-4 mr-2" />
              {t("Add Product", "தயாரிப்பு சேர்")}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {editingProduct 
                  ? t("Edit Product", "தயாரிப்பு திருத்து") 
                  : t("Add Product", "தயாரிப்பு சேர்க்கவும்")}
              </DialogTitle>
            </DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <FormField
                  control={form.control}
                  name="tamilName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Tamil Name", "தமிழ் பெயர்")}</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="கிலாத்தி" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="englishName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("English Name", "ஆங்கில பெயர்")}</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="KILAATHI" />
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
                      <FormLabel>{t("Price per unit", "அலகு விலை")}</FormLabel>
                      <FormControl>
                        <Input {...field} type="number" step="0.01" placeholder="80.00" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="unit"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Unit", "அலகு")}</FormLabel>
                      <Select onValueChange={field.onChange} defaultValue={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="kg">kg</SelectItem>
                          <SelectItem value="piece">piece</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="flex space-x-2">
                  <Button type="button" variant="outline" onClick={() => setIsDialogOpen(false)}>
                    {t("Cancel", "ரத்து")}
                  </Button>
                  <Button type="submit" disabled={createMutation.isPending}>
                    {t("Save", "சேமி")}
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full table-auto border border-gray-200 rounded-lg">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">
                {t("Tamil Name", "தமிழ் பெயர்")}
              </th>
              <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">
                {t("English Name", "ஆங்கில பெயர்")}
              </th>
              <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">
                {t("Price/Unit", "விலை/அலகு")}
              </th>
              <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">
                {t("Actions", "செயல்கள்")}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {products.map((product) => (
              <tr key={product.id}>
                <td className="px-4 py-3 text-sm">{product.tamilName}</td>
                <td className="px-4 py-3 text-sm">{product.englishName}</td>
                <td className="px-4 py-3 text-sm">₹{product.price}/{product.unit}</td>
                <td className="px-4 py-3 text-sm">
                  <div className="flex space-x-2">
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      onClick={() => handleEdit(product)}
                      className="text-blue-600 hover:text-blue-800"
                    >
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => deleteMutation.mutate(product.id)}
                      className="text-red-600 hover:text-red-800"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CustomersTab() {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: ["/api/customers"],
  });

  const { data: places = [] } = useQuery<Place[]>({
    queryKey: ["/api/places"],
  });

  const form = useForm({
    resolver: zodResolver(insertCustomerSchema),
    defaultValues: {
      name: "",
      placeId: undefined,
      aadhaar: "",
      mobile: "",
      address: "",
      referredBy: "",
      openingBalance: "0",
      creditLimit: "0",
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      const response = await fetch("/api/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return response.json();
    },
    onSuccess: () => {
      toast({ title: t("Success", "வெற்றி"), description: t("Customer created", "வாடிக்கையாளர் உருவாக்கப்பட்டது") });
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
      setIsDialogOpen(false);
      form.reset();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await fetch(`/api/customers/${id}`, { method: "DELETE" });
    },
    onSuccess: () => {
      toast({ title: t("Success", "வெற்றி"), description: t("Customer deleted", "வாடிக்கையாளர் நீக்கப்பட்டது") });
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
    },
  });

  const paymentReminderMutation = useMutation({
    mutationFn: async (customerId: number) => {
      const response = await fetch("/api/customers/payment-reminder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerId, language }),
      });
      
      if (!response.ok) {
        throw new Error("Failed to send payment reminder");
      }
      
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: language === 'tamil' ? "WhatsApp நினைவூட்டல் அனுப்பப்பட்டது!" : "WhatsApp reminder sent!",
        description: language === 'tamil' ? "பணம் செலுத்துதல் நினைவூட்டல் அனுப்பப்பட்டது" : "Payment reminder sent to customer",
      });
    },
    onError: (error: Error) => {
      toast({
        title: language === 'tamil' ? "WhatsApp தோல்வி" : "WhatsApp failed",
        description: error.message || (language === 'tamil' ? "நினைவூட்டல் அனுப்ப முடியவில்லை" : "Could not send reminder"),
        variant: "destructive",
      });
    },
  });

  const getPlaceName = (placeId: number | null) => {
    const place = places.find(p => p.id === placeId);
    return place?.tamilName || "-";
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h3 className="text-lg font-semibold">
          {t("Customers Management", "வாடிக்கையாளர் மேலாண்மை")}
        </h3>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="h-4 w-4 mr-2" />
              {t("Add Customer", "வாடிக்கையாளர் சேர்")}
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{t("Add Customer", "வாடிக்கையாளர் சேர்க்கவும்")}</DialogTitle>
            </DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit((data) => createMutation.mutate(data))} className="space-y-4">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Customer Name", "வாடிக்கையாளர் பெயர்")}</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="ராஜு / Raju" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="placeId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Place", "இடம்")}</FormLabel>
                      <Select onValueChange={(value) => field.onChange(parseInt(value))} value={field.value?.toString()}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder={t("Select Place", "இடம் தேர்வு")} />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {places.map((place) => (
                            <SelectItem key={place.id} value={place.id.toString()}>
                              {place.tamilName}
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
                  name="mobile"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Mobile Number", "மொபைல் எண்")}</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="9876543210" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="aadhaar"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Aadhaar Number", "ஆதார் எண்")}</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="1234-5678-9012" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="openingBalance"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Opening Balance", "தொடக்க இருப்பு")}</FormLabel>
                      <FormControl>
                        <Input {...field} type="number" step="0.01" placeholder="0.00" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="flex space-x-2">
                  <Button type="button" variant="outline" onClick={() => setIsDialogOpen(false)}>
                    {t("Cancel", "ரத்து")}
                  </Button>
                  <Button type="submit" disabled={createMutation.isPending}>
                    {t("Save", "சேமி")}
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full table-auto border border-gray-200 rounded-lg">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">
                {t("Name", "பெயர்")}
              </th>
              <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">
                {t("Place", "இடம்")}
              </th>
              <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">
                {t("Mobile", "மொபைல்")}
              </th>
              <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">
                {t("Balance", "மீதம்")}
              </th>
              <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">
                {t("Actions", "செயல்கள்")}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {customers.map((customer) => (
              <tr key={customer.id}>
                <td className="px-4 py-3 text-sm">{customer.name}</td>
                <td className="px-4 py-3 text-sm">{getPlaceName(customer.placeId)}</td>
                <td className="px-4 py-3 text-sm">{customer.mobile}</td>
                <td className="px-4 py-3 text-sm">
                  <span className={parseFloat(customer.currentBalance || "0") < 0 ? "text-red-600" : "text-green-600"}>
                    ₹{parseFloat(customer.currentBalance || "0").toFixed(2)}
                  </span>
                </td>
                <td className="px-4 py-3 text-sm">
                  <div className="flex space-x-2">
                    <Button variant="ghost" size="sm" className="text-blue-600 hover:text-blue-800">
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="sm" className="text-green-600 hover:text-green-800">
                      <CreditCard className="h-4 w-4" />
                    </Button>
                    {customer.mobile && parseFloat(customer.outstandingBalance || "0") > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => paymentReminderMutation.mutate(customer.id)}
                        disabled={paymentReminderMutation.isPending}
                        className="text-orange-600 hover:text-orange-800"
                        title={t("Send Payment Reminder", "பணம் செலுத்துதல் நினைவூட்டல் அனுப்பு")}
                      >
                        <MessageCircle className="h-4 w-4" />
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => deleteMutation.mutate(customer.id)}
                      className="text-red-600 hover:text-red-800"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PartiesTab() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const form = useForm({
    resolver: zodResolver(insertPartySchema),
    defaultValues: {
      name: "",
      mobile: "",
      address: "",
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      const response = await fetch("/api/parties", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return response.json();
    },
    onSuccess: () => {
      toast({ title: t("Success", "வெற்றி"), description: t("Party created", "கட்சி உருவாக்கப்பட்டது") });
      queryClient.invalidateQueries({ queryKey: ["/api/parties"] });
      setIsDialogOpen(false);
      form.reset();
    },
  });

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h3 className="text-lg font-semibold">
          {t("Parties Management", "கட்சிகள் மேலாண்மை")}
        </h3>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="h-4 w-4 mr-2" />
              {t("Add Party", "கட்சி சேர்")}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("Add Party", "கட்சி சேர்க்கவும்")}</DialogTitle>
            </DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit((data) => createMutation.mutate(data))} className="space-y-4">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Party Name", "கட்சி பெயர்")}</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="Sea Fish Suppliers" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="mobile"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Mobile Number", "மொபைல் எண்")}</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="9876543210" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="address"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Address", "முகவரி")}</FormLabel>
                      <FormControl>
                        <Input {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="flex space-x-2">
                  <Button type="button" variant="outline" onClick={() => setIsDialogOpen(false)}>
                    {t("Cancel", "ரத்து")}
                  </Button>
                  <Button type="submit" disabled={createMutation.isPending}>
                    {t("Save", "சேமி")}
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full table-auto border border-gray-200 rounded-lg">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">
                {t("Name", "பெயர்")}
              </th>
              <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">
                {t("Mobile", "மொபைல்")}
              </th>
              <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">
                {t("Address", "முகவரி")}
              </th>
              <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">
                {t("Actions", "செயல்கள்")}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {parties.map((party) => (
              <tr key={party.id}>
                <td className="px-4 py-3 text-sm">{party.name}</td>
                <td className="px-4 py-3 text-sm">{party.mobile}</td>
                <td className="px-4 py-3 text-sm">{party.address}</td>
                <td className="px-4 py-3 text-sm">
                  <div className="flex space-x-2">
                    <Button variant="ghost" size="sm" className="text-blue-600 hover:text-blue-800">
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="sm" className="text-red-600 hover:text-red-800">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PlacesTab() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  const { data: places = [] } = useQuery<Place[]>({
    queryKey: ["/api/places"],
  });

  const form = useForm({
    resolver: zodResolver(insertPlaceSchema),
    defaultValues: {
      tamilName: "",
      englishName: "",
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      const response = await fetch("/api/places", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      return response.json();
    },
    onSuccess: () => {
      toast({ title: t("Success", "வெற்றி"), description: t("Place created", "இடம் உருவாக்கப்பட்டது") });
      queryClient.invalidateQueries({ queryKey: ["/api/places"] });
      setIsDialogOpen(false);
      form.reset();
    },
  });

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h3 className="text-lg font-semibold">
          {t("Places Management", "இடங்கள் மேலாண்மை")}
        </h3>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="h-4 w-4 mr-2" />
              {t("Add Place", "இடம் சேர்")}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("Add Place", "இடம் சேர்க்கவும்")}</DialogTitle>
            </DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit((data) => createMutation.mutate(data))} className="space-y-4">
                <FormField
                  control={form.control}
                  name="tamilName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Tamil Name", "தமிழ் பெயர்")}</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="கன்னியாகுமரி" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="englishName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("English Name", "ஆங்கில பெயர்")}</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="Kanyakumari" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="flex space-x-2">
                  <Button type="button" variant="outline" onClick={() => setIsDialogOpen(false)}>
                    {t("Cancel", "ரத்து")}
                  </Button>
                  <Button type="submit" disabled={createMutation.isPending}>
                    {t("Save", "சேமி")}
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full table-auto border border-gray-200 rounded-lg">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">
                {t("Tamil Name", "தமிழ் பெயர்")}
              </th>
              <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">
                {t("English Name", "ஆங்கில பெயர்")}
              </th>
              <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">
                {t("Actions", "செயல்கள்")}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {places.map((place) => (
              <tr key={place.id}>
                <td className="px-4 py-3 text-sm">{place.tamilName}</td>
                <td className="px-4 py-3 text-sm">{place.englishName}</td>
                <td className="px-4 py-3 text-sm">
                  <div className="flex space-x-2">
                    <Button variant="ghost" size="sm" className="text-blue-600 hover:text-blue-800">
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="sm" className="text-red-600 hover:text-red-800">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
