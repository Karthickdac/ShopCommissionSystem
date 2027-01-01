import React, { useState } from 'react';
import { productMatchesQuery } from "@shared/product-aliases";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLanguage } from "@/lib/language-context";
import { useTrade } from "@/hooks/use-trade";
import { UNITS, UNIT_LABELS } from "@shared/trade-types";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Plus, Pencil, Trash2, Search, Camera, CreditCard, Eye } from "lucide-react";
import { type Place, type Party, type Customer, type Product } from "@shared/schema";
import { useToast } from "@/hooks/use-toast";
import { TamilInput } from "@/components/tamil-input";
import { EnhancedCustomerForm } from "@/components/enhanced-customer-form";
import { CustomerIdCard } from "@/components/customer-id-card";

interface MastersSectionProps {
  type: "places" | "parties" | "customers" | "products";
}

export function MastersSection({ type }: MastersSectionProps) {
  const { t, language } = useLanguage();
  const { productName, defaultUnit } = useTrade();
  const { toast } = useToast();
  const [searchTerm, setSearchTerm] = useState("");
  const [editingItem, setEditingItem] = useState<any>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [formData, setFormData] = useState<any>({});
  const [viewingCustomer, setViewingCustomer] = useState<Customer | null>(null);
  const [isIdCardOpen, setIsIdCardOpen] = useState(false);

  const { data: items = [], isLoading } = useQuery<any[]>({
    queryKey: [`/api/${type}`],
  });

  const { data: places = [] } = useQuery<Place[]>({
    queryKey: ['/api/places'],
    enabled: type === 'customers',
  });

  // Mutations
  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      const response = await apiRequest('POST', `/api/${type}`, data);
      return response.json();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [`/api/${type}`] });
      await queryClient.refetchQueries({ queryKey: [`/api/${type}`] });
      setIsCreateDialogOpen(false);
      setFormData({});
      toast({
        title: t("Success", "வெற்றி"),
        description: t("Record created successfully", "பதிவு வெற்றிகரமாக உருவாக்கப்பட்டது"),
      });
    },
    onError: (error: any) => {
      toast({
        title: t("Error", "பிழை"),
        description: error.message || t("Failed to create record", "பதிவை உருவாக்க முடியவில்லை"),
        variant: "destructive",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: any }) => {
      const response = await apiRequest('PATCH', `/api/${type}/${id}`, data);
      return response.json();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [`/api/${type}`] });
      await queryClient.refetchQueries({ queryKey: [`/api/${type}`] });
      setIsEditDialogOpen(false);
      setEditingItem(null);
      setFormData({});
      toast({
        title: t("Success", "வெற்றி"),
        description: t("Record updated successfully", "பதிவு வெற்றிகரமாக புதுப்பிக்கப்பட்டது"),
      });
    },
    onError: (error: any) => {
      toast({
        title: t("Error", "பிழை"),
        description: error.message || t("Failed to update record", "பதிவை புதுப்பிக்க முடியவில்லை"),
        variant: "destructive",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest('DELETE', `/api/${type}/${id}`);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [`/api/${type}`] });
      await queryClient.refetchQueries({ queryKey: [`/api/${type}`] });
      toast({
        title: t("Success", "வெற்றி"),
        description: t("Record deleted successfully", "பதிவு வெற்றிகரமாக நீக்கப்பட்டது"),
      });
    },
    onError: (error: any) => {
      toast({
        title: t("Error", "பிழை"),
        description: error.message || t("Failed to delete record", "பதிவை நீக்க முடியவில்லை"),
        variant: "destructive",
      });
    },
  });

  const filteredItems = items.filter((item: any) => {
    const searchValue = searchTerm.toLowerCase();
    return (
      item.name?.toLowerCase().includes(searchValue) ||
      item.tamilName?.toLowerCase().includes(searchValue) ||
      item.englishName?.toLowerCase().includes(searchValue) ||
      item.mobile?.includes(searchValue) ||
      (type === "products" && productMatchesQuery(item, searchValue))
    );
  });

  const getColumns = () => {
    switch (type) {
      case "places":
        return [
          { key: "tamilName", label: t("Tamil Name", "தமிழ் பெயர்") },
          { key: "englishName", label: t("English Name", "ஆங்கில பெயர்") },
          { key: "pincode", label: t("Pincode", "பின்கோடு") },
        ];
      case "parties":
        return [
          { key: "name", label: t("Name", "பெயர்") },
          { key: "mobile", label: t("Mobile", "மொபைல்") },
          { key: "openingBalance", label: t("Opening Balance", "தொடக்க இருப்பு") },
        ];
      case "customers":
        return [
          { key: "name", label: t("Tamil Name", "தமிழ் பெயர்") },
          { key: "englishName", label: t("English Name", "ஆங்கில பெயர்") },
          { key: "mobile", label: t("Mobile", "மொபைல்") },
          { key: "place", label: t("Place", "இடம்") },
          { key: "currentBalance", label: t("Balance", "நிலுவை") },
          { key: "creditLimit", label: t("Credit Limit", "கடன் வரம்பு") },
        ];
      case "products":
        return [
          { key: "tamilName", label: t("Tamil Name", "தமிழ் பெயர்") },
          { key: "englishName", label: t("English Name", "ஆங்கில பெயர்") },
          { key: "price", label: t("Price", "விலை") },
          { key: "unit", label: t("Unit", "அலகு") },
        ];
      default:
        return [];
    }
  };

  const getTitle = () => {
    switch (type) {
      case "places":
        return t("Places Management", "இடங்கள் மேலாண்மை");
      case "parties":
        return t("Suppliers Management", "விநியோகஸ்தர்கள் மேலாண்மை");
      case "customers":
        return t("Customers Management", "வாடிக்கையாளர்கள் மேலாண்மை");
      case "products":
        return t("Products Management", "தயாரிப்புகள் மேலாண்மை");
      default:
        return "";
    }
  };

  const renderCellValue = (item: any, columnKey: string) => {
    const value = item[columnKey];
    if (columnKey === "currentBalance" || columnKey === "creditLimit" || columnKey === "price" || columnKey === "openingBalance") {
      return value ? `₹${parseFloat(value).toFixed(2)}` : "₹0.00";
    }
    if (columnKey === "place" && type === "customers") {
      const place = places.find((p: Place) => p.id === item.placeId);
      return place ? `${place.tamilName} (${place.englishName})` : "-";
    }
    return value || "-";
  };

  const handleEdit = (item: any) => {
    setEditingItem(item);
    const opening = Number(item.openingBalance) || 0;
    setFormData({ ...item, openingBalance: String(Math.abs(opening)),
      openingDirection: opening < 0 ? "advance" : "payable" });
    setIsEditDialogOpen(true);
  };

  const handleDelete = (id: number) => {
    if (window.confirm(t("Are you sure you want to delete this record?", "இந்த பதிவை நீக்க விரும்புகிறீர்களா?"))) {
      deleteMutation.mutate(id);
    }
  };

  const handleCreate = () => {
    setFormData(getDefaultFormData());
    setIsCreateDialogOpen(true);
  };

  const getDefaultFormData = () => {
    switch (type) {
      case "places":
        return { tamilName: "", englishName: "" };
      case "parties":
        return { name: "", mobile: "", address: "", bankName: "", accountNumber: "", ifscCode: "", openingBalance: "0", openingDirection: "payable", isOwnSupplier: false };
      case "customers":
        return { 
          name: "", 
          englishName: "",
          mobile: "", 
          address: "", 
          placeId: null, 
          openingBalance: "0", 
          creditLimit: "0",
          aadhaar: "",
          dateOfBirth: "",
          fatherName: "",
          gender: null,
          profilePhoto: "",
          aadhaarFrontPhoto: "",
          aadhaarBackPhoto: ""
        };
      case "products":
        return { tamilName: "", englishName: "", price: "0", unit: defaultUnit, category: "" };
      default:
        return {};
    }
  };

  const sanitizePayload = (data: any) => {
    const fields: Record<string, string[]> = {
      places: ["tamilName", "englishName", "cityId"],
      parties: ["name", "mobile", "address", "bankName", "accountNumber", "ifscCode", "openingBalance", "isOwnSupplier"],
      customers: ["name", "englishName", "placeId", "aadhaar", "mobile", "address", "referredBy",
        "creditLimit", "openingBalance", "profilePhoto", "aadhaarFrontPhoto", "aadhaarBackPhoto",
        "dateOfBirth", "fatherName", "gender"],
      products: ["tamilName", "englishName", "price", "unit"],
    };
    const out: any = {};
    for (const field of fields[type] ?? []) {
      if (!(field in data)) continue;
      let value = data[field];
      if (typeof value === "string") value = value.trim();
      if (field === "placeId" || field === "cityId") value = value === "" || value == null ? null : parseInt(String(value), 10);
      else if (value === "" && !["tamilName", "englishName", "name", "price", "unit"].includes(field)) value = null;
      out[field] = value;
    }
    return out;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    // For customers, ensure photo fields are included
    if (type === 'customers') {
    }
    
    const payload = sanitizePayload(formData);
    if (type === "parties") {
      const amt = Math.abs(Number(formData.openingBalance) || 0);
      payload.openingBalance = String(formData.openingDirection === "advance" ? -amt : amt);
    }
    if (editingItem) {
      updateMutation.mutate({ id: editingItem.id, data: payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="p-6">
          <div className="flex items-center justify-center h-32">
            <div className="text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-2"></div>
              <p className="text-gray-600">{t("Loading...", "ஏற்றுகிறது...")}</p>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex justify-between items-center">
          <CardTitle>{getTitle()}</CardTitle>
          <div className="flex gap-2 flex-wrap">
          {type === "parties" && (<>
            <Button size="sm" variant="outline" onClick={() => {
              const csv = "name,mobile,address,openingBalance,direction\nExample Supplier,9876543210,Dindigul,5000,payable\nAdvance Supplier,9876543211,Dindigul,2000,advance\n";
              const a = document.createElement("a");
              a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
              a.download = "supplier-import-template.csv"; a.click();
            }}>{t("Import Template", "இறக்குமதி மாதிரி")}</Button>
            <label className="inline-flex items-center px-3 h-9 rounded-md border text-sm cursor-pointer">
              {t("Import CSV", "CSV இறக்குமதி")}
              <input type="file" accept=".csv" className="hidden" onChange={async (e) => {
                const file = e.target.files?.[0]; if (!file) return;
                const lines = (await file.text()).trim().split(/\r?\n/); const head = lines[0].split(",").map((h) => h.trim());
                let ok = 0, fail = 0;
                for (const line of lines.slice(1)) {
                  if (!line.trim()) continue;
                  const cells = line.split(",").map((c) => c.trim());
                  const row: any = {}; head.forEach((h, i) => row[h] = cells[i] ?? "");
                  const amt = Math.abs(Number(row.openingBalance) || 0);
                  try { await apiRequest('POST', '/api/parties', { name: row.name, mobile: row.mobile || null, address: row.address || null,
                    openingBalance: String(String(row.direction).toLowerCase() === "advance" ? -amt : amt) }); ok++; } catch { fail++; }
                }
                await queryClient.invalidateQueries({ queryKey: ['/api/parties'] });
                toast({ title: t("Import done", "இறக்குமதி முடிந்தது"), description: `${ok} imported, ${fail} failed` });
                e.target.value = "";
              }} />
            </label>
          </>)}
          <Button size="sm" onClick={handleCreate}>
            <Plus className="h-4 w-4 mr-2" />
            {t("Add New", "புதிதாக சேர்")}
          </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {/* Search */}
        <div className="flex items-center space-x-2 mb-6">
          <div className="relative flex-1">
            <Search className="h-4 w-4 absolute left-3 top-3 text-gray-400" />
            <Input
              placeholder={t("Search...", "தேடு...")}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                {getColumns().map((column) => (
                  <TableHead key={column.key}>{column.label}</TableHead>
                ))}
                <TableHead>{t("Actions", "செயல்கள்")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredItems.length > 0 ? (
                filteredItems.map((item: any) => (
                  <TableRow key={item.id}>
                    {getColumns().map((column) => (
                      <TableCell key={column.key}>
                        {renderCellValue(item, column.key)}
                      </TableCell>
                    ))}
                    <TableCell>
                      <div className="flex items-center space-x-2">
                        {type === "customers" ? (
                          <>
                            {/* View Photos button for customers */}
                            {(item.profilePhoto || item.aadhaarFrontPhoto || item.aadhaarBackPhoto) && (
                              <Button 
                                variant="outline" 
                                size="sm" 
                                onClick={() => {
                                  setViewingCustomer(item);
                                  setIsIdCardOpen(true);
                                }}
                                title={t("View Photos & Generate ID Card", "புகைப்படங்களைப் பார்த்து அடையாள அட்டை உருவாக்கவும்")}
                              >
                                <Camera className="h-3 w-3" />
                              </Button>
                            )}
                            {/* Generate ID Card button for customers */}
                            <Button 
                              variant="outline" 
                              size="sm" 
                              onClick={() => {
                                setViewingCustomer(item);
                                setIsIdCardOpen(true);
                              }}
                              title={t("Generate ID Card", "அடையாள அட்டை உருவாக்கு")}
                            >
                              <CreditCard className="h-3 w-3" />
                            </Button>
                          </>
                        ) : null}
                        <Button variant="outline" size="sm" onClick={() => handleEdit(item)}>
                          <Pencil className="h-3 w-3" />
                        </Button>
                        <Button 
                          variant="outline" 
                          size="sm" 
                          className="text-red-600 hover:text-red-700"
                          onClick={() => handleDelete(item.id)}
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={getColumns().length + 1} className="text-center py-8">
                    <div className="text-gray-500">
                      <p className="text-lg mb-2">{t("No records found", "பதிவுகள் இல்லை")}</p>
                      <p className="text-sm">
                        {searchTerm
                          ? t("Try adjusting your search terms", "உங்கள் தேடல் சொற்களை சரிசெய்ய முயற்சிக்கவும்")
                          : t("Click 'Add New' to create the first record", "முதல் பதிவை உருவாக்க 'புதிதாக சேர்' என்பதைக் கிளிக் செய்யவும்")
                        }
                      </p>
                    </div>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        {/* Summary */}
        {filteredItems.length > 0 && (
          <div className="mt-4 flex justify-between items-center text-sm text-gray-600">
            <p>
              {t("Showing", "காண்பிக்கும்")} {filteredItems.length} {t("of", "இல்")} {items.length} {t("records", "பதிவுகள்")}
            </p>
            {searchTerm && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSearchTerm("")}
              >
                {t("Clear Search", "தேடலை அழி")}
              </Button>
            )}
          </div>
        )}
      </CardContent>

      {/* Create/Edit Dialog */}
      <Dialog open={isCreateDialogOpen || isEditDialogOpen} onOpenChange={(open) => {
        if (!open) {
          setIsCreateDialogOpen(false);
          setIsEditDialogOpen(false);
          setEditingItem(null);
          setFormData({});
        }
      }}>
        <DialogContent className={type === "customers" ? "sm:max-w-4xl max-h-[90vh] overflow-y-auto" : "sm:max-w-[500px]"}>
          <DialogHeader>
            <DialogTitle>
              {editingItem 
                ? t("Edit Record", "பதிவை திருத்து")
                : t("Create New Record", "புதிய பதிவை உருவாக்கு")
              }
            </DialogTitle>
          </DialogHeader>
          
          <form onSubmit={handleSubmit} className="space-y-4">
            {type === "places" && (
              <>
                <div>
                  <Label htmlFor="tamilName">{t("Tamil Name", "தமிழ் பெயர்")}</Label>
                  <TamilInput
                    id="tamilName"
                    value={formData.tamilName || ""}
                    onChange={(value) => setFormData({ ...formData, tamilName: value })}
                    placeholder={t("Enter place name in Tamil", "தமிழில் இடப் பெயரை உள்ளிடவும்")}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="englishName">{t("English Name", "ஆங்கில பெயர்")}</Label>
                  <Input
                    id="englishName"
                    value={formData.englishName || ""}
                    onChange={(e) => setFormData({ ...formData, englishName: e.target.value })}
                    placeholder={t("Enter place name in English", "ஆங்கிலத்தில் இடப் பெயரை உள்ளிடவும்")}
                    required
                  />
                </div>
              </>
            )}

            {type === "parties" && (
              <>
                <div>
                  <Label htmlFor="name">{t("Name", "பெயர்")}</Label>
                  <TamilInput
                    id="name"
                    value={formData.name || ""}
                    onChange={(value) => setFormData({ ...formData, name: value })}
                    placeholder={t("Enter supplier name", "விநியோகஸ்தரின் பெயரை உள்ளிடவும்")}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="mobile">{t("Mobile", "மொபைல்")}</Label>
                  <Input
                    id="mobile"
                    value={formData.mobile || ""}
                    onChange={(e) => setFormData({ ...formData, mobile: e.target.value })}
                    placeholder={t("Enter mobile number", "மொபைல் எண்ணை உள்ளிடவும்")}
                  />
                </div>
                <div>
                  <Label htmlFor="address">{t("Address", "முகவரி")}</Label>
                  <TamilInput
                    id="address"
                    value={formData.address || ""}
                    onChange={(value) => setFormData({ ...formData, address: value })}
                    placeholder={t("Enter address", "முகவரியை உள்ளிடவும்")}
                  />
                </div>
                
                <div>
                  <Label htmlFor="openingBalance">{t("Opening Balance (₹)", "தொடக்க இருப்பு (₹)")}</Label>
                  <div className="flex gap-2">
                    <Input id="openingBalance" type="number" min="0" step="0.01" className="flex-1"
                      value={formData.openingBalance ?? "0"}
                      onChange={(e) => setFormData({ ...formData, openingBalance: e.target.value })} />
                    <Select value={formData.openingDirection || "payable"}
                      onValueChange={(value) => setFormData({ ...formData, openingDirection: value })}>
                      <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="payable">{t("Payable to supplier (we owe)", "சப்ளையருக்கு கொடுக்க வேண்டியது")}</SelectItem>
                        <SelectItem value="advance">{t("Advance paid to supplier", "சப்ளையருக்கு முன்பணம் கொடுத்தது")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">{t("Balance before using SandhaiBook. Shown in ledger/outstanding; not counted in profit & loss.", "SandhaiBook-க்கு முந்தைய இருப்பு. லெட்ஜர்/நிலுவையில் காட்டும்; லாப-நஷ்டத்தில் சேராது.")}</p>
                </div>
                <label className="flex items-start gap-2 rounded-lg bg-purple-50 p-3 text-sm">
                  <input type="checkbox" className="mt-1 h-4 w-4"
                    checked={!!formData.isOwnSupplier}
                    onChange={(e) => setFormData({ ...formData, isOwnSupplier: e.target.checked })} />
                  <span>
                    <span className="font-semibold">{t("Own-named supplier (our own stock)", "சொந்த பெயர் சப்ளையர் (நமது சொந்த இருப்பு)")}</span>
                    <span className="block text-xs text-muted-foreground">
                      {t("Unsold stock transferred here remains our stock. Its internal bill is not counted again in profit & loss.",
                         "இங்கு மாற்றிய விற்பனையாகாத இருப்பு நமது இருப்பாகவே இருக்கும். அதன் உள் பில் லாப-நஷ்டத்தில் மீண்டும் சேராது.")}
                    </span>
                  </span>
                </label>
                {/* Bank Details Section */}
                <div className="border-t pt-4 mt-4">
                  <h3 className="font-semibold text-sm mb-3 text-blue-700">{t("Bank Details", "வங்கி விவரங்கள்")}</h3>
                  
                  <div className="space-y-3">
                    <div>
                      <Label htmlFor="bankName">{t("Bank Name", "வங்கி பெயர்")}</Label>
                      <Select
                        value={formData.bankName || ""}
                        onValueChange={(value) => setFormData({ ...formData, bankName: value })}
                      >
                        <SelectTrigger data-testid="select-bank-name">
                          <SelectValue placeholder={t("Select Bank", "வங்கியைத் தேர்ந்தெடுக்கவும்")} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="State Bank of India">State Bank of India (SBI)</SelectItem>
                          <SelectItem value="HDFC Bank">HDFC Bank</SelectItem>
                          <SelectItem value="ICICI Bank">ICICI Bank</SelectItem>
                          <SelectItem value="Axis Bank">Axis Bank</SelectItem>
                          <SelectItem value="Kotak Mahindra Bank">Kotak Mahindra Bank</SelectItem>
                          <SelectItem value="Punjab National Bank">Punjab National Bank (PNB)</SelectItem>
                          <SelectItem value="Bank of Baroda">Bank of Baroda</SelectItem>
                          <SelectItem value="Canara Bank">Canara Bank</SelectItem>
                          <SelectItem value="Union Bank of India">Union Bank of India</SelectItem>
                          <SelectItem value="Indian Bank">Indian Bank</SelectItem>
                          <SelectItem value="Bank of India">Bank of India</SelectItem>
                          <SelectItem value="Central Bank of India">Central Bank of India</SelectItem>
                          <SelectItem value="Indian Overseas Bank">Indian Overseas Bank (IOB)</SelectItem>
                          <SelectItem value="UCO Bank">UCO Bank</SelectItem>
                          <SelectItem value="Bank of Maharashtra">Bank of Maharashtra</SelectItem>
                          <SelectItem value="Punjab and Sind Bank">Punjab and Sind Bank</SelectItem>
                          <SelectItem value="IDBI Bank">IDBI Bank</SelectItem>
                          <SelectItem value="Yes Bank">Yes Bank</SelectItem>
                          <SelectItem value="IndusInd Bank">IndusInd Bank</SelectItem>
                          <SelectItem value="Federal Bank">Federal Bank</SelectItem>
                          <SelectItem value="South Indian Bank">South Indian Bank</SelectItem>
                          <SelectItem value="Karur Vysya Bank">Karur Vysya Bank</SelectItem>
                          <SelectItem value="City Union Bank">City Union Bank</SelectItem>
                          <SelectItem value="Tamilnad Mercantile Bank">Tamilnad Mercantile Bank</SelectItem>
                          <SelectItem value="Lakshmi Vilas Bank">Lakshmi Vilas Bank</SelectItem>
                          <SelectItem value="Dhanlaxmi Bank">Dhanlaxmi Bank</SelectItem>
                          <SelectItem value="RBL Bank">RBL Bank</SelectItem>
                          <SelectItem value="Bandhan Bank">Bandhan Bank</SelectItem>
                          <SelectItem value="IDFC First Bank">IDFC First Bank</SelectItem>
                          <SelectItem value="AU Small Finance Bank">AU Small Finance Bank</SelectItem>
                          <SelectItem value="Equitas Small Finance Bank">Equitas Small Finance Bank</SelectItem>
                          <SelectItem value="Ujjivan Small Finance Bank">Ujjivan Small Finance Bank</SelectItem>
                          <SelectItem value="Jana Small Finance Bank">Jana Small Finance Bank</SelectItem>
                          <SelectItem value="Fincare Small Finance Bank">Fincare Small Finance Bank</SelectItem>
                          <SelectItem value="Suryoday Small Finance Bank">Suryoday Small Finance Bank</SelectItem>
                          <SelectItem value="Other">Other</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    
                    <div>
                      <Label htmlFor="accountNumber">{t("Account Number", "கணக்கு எண்")}</Label>
                      <Input
                        id="accountNumber"
                        value={formData.accountNumber || ""}
                        onChange={(e) => setFormData({ ...formData, accountNumber: e.target.value.replace(/\D/g, '') })}
                        placeholder={t("Enter account number", "கணக்கு எண்ணை உள்ளிடவும்")}
                        maxLength={18}
                        data-testid="input-account-number"
                      />
                    </div>
                    
                    <div>
                      <Label htmlFor="confirmAccountNumber">{t("Confirm Account Number", "கணக்கு எண்ணை உறுதிப்படுத்தவும்")}</Label>
                      <Input
                        id="confirmAccountNumber"
                        value={formData.confirmAccountNumber || ""}
                        onChange={(e) => setFormData({ ...formData, confirmAccountNumber: e.target.value.replace(/\D/g, '') })}
                        placeholder={t("Re-enter account number", "கணக்கு எண்ணை மீண்டும் உள்ளிடவும்")}
                        maxLength={18}
                        data-testid="input-confirm-account-number"
                      />
                      {formData.accountNumber && formData.confirmAccountNumber && formData.accountNumber !== formData.confirmAccountNumber && (
                        <p className="text-red-500 text-xs mt-1">{t("Account numbers do not match", "கணக்கு எண்கள் பொருந்தவில்லை")}</p>
                      )}
                      {formData.accountNumber && formData.confirmAccountNumber && formData.accountNumber === formData.confirmAccountNumber && (
                        <p className="text-green-500 text-xs mt-1">{t("Account numbers match", "கணக்கு எண்கள் பொருந்துகின்றன")}</p>
                      )}
                    </div>
                    
                    <div>
                      <Label htmlFor="ifscCode">{t("IFSC Code", "IFSC குறியீடு")}</Label>
                      <Input
                        id="ifscCode"
                        value={formData.ifscCode || ""}
                        onChange={(e) => setFormData({ ...formData, ifscCode: e.target.value.toUpperCase() })}
                        placeholder={t("Enter IFSC code (e.g., SBIN0001234)", "IFSC குறியீட்டை உள்ளிடவும்")}
                        maxLength={11}
                        data-testid="input-ifsc-code"
                      />
                      {formData.ifscCode && formData.ifscCode.length === 11 && /^[A-Z]{4}0[A-Z0-9]{6}$/.test(formData.ifscCode) && (
                        <p className="text-green-500 text-xs mt-1">{t("Valid IFSC format", "சரியான IFSC வடிவம்")}</p>
                      )}
                      {formData.ifscCode && formData.ifscCode.length > 0 && formData.ifscCode.length < 11 && (
                        <p className="text-orange-500 text-xs mt-1">{t("IFSC code must be 11 characters", "IFSC குறியீடு 11 எழுத்துக்கள் இருக்க வேண்டும்")}</p>
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}

            {type === "customers" && (
              <>
                <EnhancedCustomerForm
                  formData={formData}
                  setFormData={setFormData}
                  places={places}
                  onSubmit={handleSubmit}
                  isEditing={!!editingItem}
                  customer={editingItem}
                />
                <div className="flex justify-end">
                  <Button type="submit" disabled={createMutation.isPending || updateMutation.isPending}>
                    {editingItem ? t("Update Customer", "வாடிக்கையாளரைப் புதுப்பிக்கவும்") : t("Create Customer", "வாடிக்கையாளர் உருவாக்கு")}
                  </Button>
                </div>
              </>
            )}

            {type === "products" && (
              <>
                <div>
                  <Label htmlFor="tamilName">{t("Tamil Name", "தமிழ் பெயர்")}</Label>
                  <TamilInput
                    id="tamilName"
                    value={formData.tamilName || ""}
                    onChange={(value) => setFormData({ ...formData, tamilName: value })}
                    placeholder={t(`Enter ${productName} name in Tamil`, `தமிழில் ${productName} பெயரை உள்ளிடவும்`)}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="englishName">{t("English Name", "ஆங்கில பெயர்")}</Label>
                  <Input
                    id="englishName"
                    value={formData.englishName || ""}
                    onChange={(e) => setFormData({ ...formData, englishName: e.target.value })}
                    placeholder={t(`Enter ${productName} name in English`, `ஆங்கிலத்தில் ${productName} பெயரை உள்ளிடவும்`)}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="category">{t("Category", "வகை")}</Label>
                  <Input id="category" value={formData.category || ""}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    placeholder={t("e.g. Fruits", "எ.கா. பழங்கள்")} />
                </div>
                <div>
                  <Label htmlFor="price">{t("Price", "விலை")}</Label>
                  <Input
                    id="price"
                    type="number"
                    step="0.01"
                    value={formData.price || "0"}
                    onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                    placeholder="0.00"
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="unit">{t("Unit", "அலகு")}</Label>
                  <select id="unit" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={formData.unit || defaultUnit}
                    onChange={(e) => setFormData({ ...formData, unit: e.target.value })}>
                    {UNITS.map((u) => (
                      <option key={u} value={u}>{language === "ta" ? UNIT_LABELS[u].ta : UNIT_LABELS[u].en}</option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {type !== "customers" && (
              <div className="flex justify-end space-x-2 pt-4">
                <Button type="button" variant="outline" onClick={() => {
                  setIsCreateDialogOpen(false);
                  setIsEditDialogOpen(false);
                  setEditingItem(null);
                  setFormData({});
                }}>
                  {t("Cancel", "ரத்து")}
                </Button>
                <Button 
                  type="submit" 
                  disabled={createMutation.isPending || updateMutation.isPending}
                >
                  {editingItem ? t("Update", "புதுப்பிக்கு") : t("Create", "உருவாக்கு")}
                </Button>
              </div>
            )}
          </form>
        </DialogContent>
      </Dialog>

      {/* Customer ID Card Modal */}
      {viewingCustomer && (
        <CustomerIdCard
          isOpen={isIdCardOpen}
          onClose={() => {
            setIsIdCardOpen(false);
            setViewingCustomer(null);
          }}
          customer={viewingCustomer}
          place={places.find((p: Place) => p.id === viewingCustomer.placeId)}
        />
      )}
    </Card>
  );
}