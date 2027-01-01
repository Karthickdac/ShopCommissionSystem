import React, { useState, useEffect, useRef } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useLanguage } from "@/lib/language-context";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { type Sale, type Product, type Customer, type Party } from "@shared/schema";
import { Receipt, Edit, Trash2, Eye, Calendar, Filter, FileText, Plus, MessageCircle, Printer, ArrowLeft, Save } from "lucide-react";
import { BillTemplate } from "@/components/bill-template";
import { ProductSelect } from "@/components/product-select";
import { validateSaleBillEdit, saleBillEditTotal, saleBillEditLineTotal } from "@shared/sale-bill-edit";
import { format } from "date-fns";
import { cleanINR, inputQty, inputMoney, parseClean } from "@shared/number-format";

interface SaleBillGroup {
  billNo: string;
  customerId: number;
  customer: Customer;
  partyId: number;
  party: Party;
  saleDate: string;
  sales: Sale[];
  totalAmount: number;
  isPrinted: boolean;
}

export default function SalesBillsManagementPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  
  const [selectedCustomer, setSelectedCustomer] = useState<string>("all");
  const [customerSearchTerm, setCustomerSearchTerm] = useState<string>("");
  const [showCustomerDropdown, setShowCustomerDropdown] = useState<boolean>(false);
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [selectedBillForEdit, setSelectedBillForEdit] = useState<SaleBillGroup | null>(null);
  const [editedSales, setEditedSales] = useState<Array<Sale & { tempKey?: string }>>([]);
  const [savingEdit, setSavingEdit] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [selectedBillForPreview, setSelectedBillForPreview] = useState<SaleBillGroup | null>(null);
  const [showPreviewDialog, setShowPreviewDialog] = useState(false);
  const customerDropdownRef = useRef<HTMLDivElement>(null);

  // Click outside handler for customer dropdown
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (customerDropdownRef.current && !customerDropdownRef.current.contains(event.target as Node)) {
        setShowCustomerDropdown(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const { data: sales = [], refetch: refetchSales } = useQuery<Sale[]>({
    queryKey: ["/api/sales"],
  });

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: ["/api/customers"],
  });

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products?includeInactive=1"],
  });

  // Delete sale mutation
  const deleteSaleMutation = useMutation({
    mutationFn: async (id: number) => {
      const response = await fetch(`/api/sales/${id}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        const errorText = await response.text();
        console.error(`Failed to delete sale ${id}:`, errorText);
        throw new Error(`Failed to delete sale: ${response.status} ${errorText}`);
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales"] });
    },
    onError: (error) => {
      console.error("Delete sale mutation error:", error);
    },
  });

  // WhatsApp consolidated bill confirmation mutation
  const whatsappMutation = useMutation({
    mutationFn: async ({ customerId, date }: { customerId: number; date: string }) => {
      // Get default language from localStorage
      const defaultLanguage = localStorage.getItem('whatsapp-default-language') || 'tamil';
      
      const response = await fetch('/api/sales/whatsapp-confirmation-consolidated', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customerId, date, language: defaultLanguage }),
      });
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to send WhatsApp confirmation: ${errorText}`);
      }
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: t("WhatsApp Sent", "WhatsApp அனுப்பப்பட்டது"),
        description: t("Consolidated bill confirmation sent successfully", "ஒருங்கிணைந்த பில் உறுதிப்படுத்தல் வெற்றிகரமாக அனுப்பப்பட்டது"),
      });
    },
    onError: (error) => {
      toast({
        title: t("WhatsApp Failed", "WhatsApp தோல்வி"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Helper function to get customer display name
  const getCustomerDisplayName = (customer: Customer) => {
    return `${customer.name} (${customer.englishName})`;
  };

  // Filter customers based on search term
  const filteredCustomers = customers.filter(customer => {
    const displayName = getCustomerDisplayName(customer);
    return displayName.toLowerCase().includes(customerSearchTerm.toLowerCase());
  });

  // Handle customer selection
  const handleCustomerSelect = (customerId: string) => {
    setSelectedCustomer(customerId);
    if (customerId === "all") {
      setCustomerSearchTerm("");
    } else {
      const customer = customers.find(c => c.id.toString() === customerId);
      if (customer) {
        setCustomerSearchTerm(getCustomerDisplayName(customer));
      }
    }
    setShowCustomerDropdown(false);
  };

  // Group sales by customer and date for consolidated daily bills
  const groupedSales: SaleBillGroup[] = React.useMemo(() => {
    const grouped = sales.reduce((acc, sale) => {
      const dateKey = format(new Date(sale.saleDate), 'yyyy-MM-dd');
      const key = `${sale.customerId}-${dateKey}`; // Group by customer and date only
      
      if (!acc[key]) {
        const customer = customers.find(c => c.id === sale.customerId);
        const party = parties.find(p => p.id === sale.partyId);
        
        if (customer && party) {
          // Generate consolidated bill number from the first sale's bill number
          const baseBillNo = sale.billNo.includes('-') 
            ? sale.billNo.split('-').slice(0, 2).join('-') // BILL-000004 from BILL-000004-01
            : sale.billNo;
          
          acc[key] = {
            billNo: baseBillNo, // Consolidated bill number
            customerId: sale.customerId,
            customer,
            partyId: sale.partyId,
            party,
            saleDate: dateKey,
            sales: [],
            totalAmount: 0,
            isPrinted: sale.isPrinted || false,
          };
        }
      }
      
      if (acc[key]) {
        acc[key].sales.push(sale);
        acc[key].totalAmount += parseFloat(sale.total);
        // Mark as printed if any sale in the group is printed
        acc[key].isPrinted = acc[key].isPrinted || (sale.isPrinted || false);
      }
      
      return acc;
    }, {} as Record<string, SaleBillGroup>);

    return Object.values(grouped).sort((a, b) => 
      new Date(b.saleDate).getTime() - new Date(a.saleDate).getTime()
    );
  }, [sales, customers, parties]);

  // Filter bills
  const filteredBills = groupedSales.filter(bill => {
    const customerMatch = selectedCustomer === "all" || bill.customerId.toString() === selectedCustomer;
    const dateMatch = !selectedDate || bill.saleDate === selectedDate;
    return customerMatch && dateMatch;
  });

  const clearFilters = () => {
    setSelectedCustomer("all");
    setSelectedDate("");
  };

  const handleEditBill = (bill: SaleBillGroup) => {
    setSelectedBillForEdit(bill);
    setEditedSales(bill.sales.map((sale) => ({ ...sale, quantity: inputQty(sale.quantity), price: inputMoney(sale.price), total: inputMoney(sale.total) })));
    setShowEditDialog(true);
  };

  const handleDeleteBill = (bill: SaleBillGroup) => {
    if (confirm(t("Are you sure you want to delete this entire bill?", "இந்த முழு பில்லையும் நிச்சயமாக நீக்க விரும்புகிறீர்களா?"))) {
      // Delete all sales in this bill
      bill.sales.forEach(sale => {
        deleteSaleMutation.mutate(sale.id);
      });
    }
  };

  const updateSaleItem = (index: number, field: keyof Sale, value: any) => {
    const updated = [...editedSales];
    updated[index] = { ...updated[index], [field]: value };
    updated[index].total = inputMoney(saleBillEditLineTotal({ quantity: parseClean(updated[index].quantity), price: parseClean(updated[index].price) }));
    setEditedSales(updated);
  };

  const removeSaleItem = (index: number) => {
    setEditedSales(editedSales.filter((_, i) => i !== index));
  };

  // Add a NEW item line to this bill (same customer/date/bill number).
  const addSaleItem = () => {
    if (!selectedBillForEdit) return;
    const template = selectedBillForEdit.sales[0];
    setEditedSales([...editedSales, {
      ...template,
      id: 0,
      tempKey: `new-${Date.now()}-${editedSales.length}`,
      productId: 0,
      partyId: selectedBillForEdit.partyId,
      quantity: "",
      price: "",
      total: "0",
      wastageQuantity: "0",
      voucherId: null,
    } as Sale & { tempKey?: string }]);
  };

  const saveChanges = async () => {
    if (!selectedBillForEdit || savingEdit) return;
    const items = editedSales.map((sale) => ({
      id: sale.id > 0 ? sale.id : null,
      productId: sale.productId,
      partyId: sale.partyId,
      quantity: parseClean(sale.quantity),
      price: parseClean(sale.price),
    }));
    const invalid = validateSaleBillEdit(selectedBillForEdit.sales.map((s) => s.id), items);
    if (invalid) {
      toast({ title: t("Check bill items", "பில் பொருட்களைச் சரிபார்க்கவும்"), description: invalid, variant: "destructive" });
      return;
    }
    setSavingEdit(true);
    try {
      // One atomic save: updates + removals + new items together.
      const response = await fetch("/api/sales/bill-edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          originalIds: selectedBillForEdit.sales.map((s) => s.id),
          items,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.message || `Failed to update bill (${response.status})`);
      await queryClient.invalidateQueries({ queryKey: ["/api/sales"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/stock/summary"] });
      toast({
        title: t("Success", "வெற்றி"),
        description: t("Bill updated successfully", "பில் வெற்றிகரமாக புதுப்பிக்கப்பட்டது"),
      });
      setShowEditDialog(false);
      setSelectedBillForEdit(null);
    } catch (error) {
      toast({
        title: t("Error", "பிழை"),
        description: error instanceof Error ? error.message : t("Failed to update bill", "பில்லை புதுப்பிக்க முடியவில்லை"),
        variant: "destructive",
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const getProductName = (productId: number) => {
    const product = products.find(p => p.id === productId);
    return product ? `${product.tamilName} (${product.englishName})` : 'Unknown Product';
  };

  const handlePreviewBill = (bill: SaleBillGroup) => {
    setSelectedBillForPreview(bill);
    setShowPreviewDialog(true);
  };

  const getConsolidatedBillItems = (bill: SaleBillGroup) => {
    return bill.sales.map(sale => ({
      productId: sale.productId,
      product: products.find(p => p.id === sale.productId) || ({ id: sale.productId, tamilName: "பொருள்", englishName: "Item", unit: sale.unit || "kg" } as Product),
      quantity: parseFloat(sale.quantity),
      price: parseFloat(sale.price),
      total: parseFloat(sale.total)
    }));
  };


  // Edit opens as a full sales-bill form (same layout as Individual Sale
  // Entry), not a small dialog: header card, item rows, sticky total footer.
  if (showEditDialog && selectedBillForEdit) {
    const editItems = editedSales.map((sale) => ({
      productId: sale.productId, partyId: sale.partyId,
      quantity: parseClean(sale.quantity), price: parseClean(sale.price),
    }));
    const editTotal = saleBillEditTotal(editItems);
    const numCls = "h-11 w-full min-w-0 rounded-md border border-input bg-background px-2 text-right text-base tabular-nums outline-none focus:ring-2 focus:ring-teal-600";
    return (
      <div className="mx-auto w-full max-w-5xl space-y-3 p-2 pb-28 sm:space-y-4 sm:p-6 lg:pb-6">
        <div className="flex items-center gap-3">
          <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0"
            aria-label={t("Back to sale bills", "விற்பனை பில்களுக்குத் திரும்பு")}
            onClick={() => { setShowEditDialog(false); setSelectedBillForEdit(null); }}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-xl font-bold sm:text-2xl">{t("Edit Bill", "பில்லைத் திருத்தவும்")} - {selectedBillForEdit.billNo}</h1>
            <p className="text-sm text-muted-foreground">{t("One customer, many items, one bill.", "ஒரு வாடிக்கையாளர், பல பொருட்கள், ஒரு பில்.")}</p>
          </div>
        </div>

        <Card>
          <CardContent className="grid grid-cols-2 gap-3 pt-6 sm:grid-cols-4">
            <div><span className="mb-1 block text-sm font-medium">{t("Customer", "வாடிக்கையாளர்")}</span>
              <div className="flex h-11 items-center rounded-md border border-input bg-muted/40 px-3 font-medium">{selectedBillForEdit.customer.name}</div></div>
            <div><span className="mb-1 block text-sm font-medium">{t("Date", "தேதி")}</span>
              <div className="flex h-11 items-center rounded-md border border-input bg-muted/40 px-3 tabular-nums">{selectedBillForEdit.saleDate}</div></div>
            <div><span className="mb-1 block text-sm font-medium">{t("Bill No", "பில் எண்")}</span>
              <div className="flex h-11 items-center rounded-md border border-input bg-muted/40 px-3 font-medium">{selectedBillForEdit.billNo}</div></div>
            <div><span className="mb-1 block text-sm font-medium">{t("Items", "பொருட்கள்")}</span>
              <div className="flex h-11 items-center rounded-md border border-input bg-muted/40 px-3 tabular-nums">{editedSales.length}</div></div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">{t("Items", "பொருட்கள்")}</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            <div className="hidden grid-cols-[1fr_170px_110px_110px_120px_44px] gap-2 text-xs font-medium text-muted-foreground sm:grid">
              <span>{t("Product", "பொருள்")}</span><span>{t("Supplier", "சப்ளையர்")}</span>
              <span className="text-right">{t("Qty", "அளவு")}</span><span className="text-right">{t("Rate", "விலை")}</span>
              <span className="text-right">{t("Amount", "தொகை")}</span><span />
            </div>
            {editedSales.map((sale, index) => (
              <div key={sale.tempKey ?? sale.id} className="grid grid-cols-[minmax(0,1fr)_76px_76px_40px] items-center gap-1.5 sm:gap-2 sm:grid-cols-[1fr_170px_110px_110px_120px_44px]">
                <div className="min-w-0">
                  <ProductSelect
                    products={products.filter((pr) => (pr as any).isActive !== false || pr.id === sale.productId)}
                    value={sale.productId > 0 ? String(sale.productId) : ""}
                    onValueChange={(v) => updateSaleItem(index, 'productId', parseInt(v))}
                    placeholder={t("Select product", "பொருளைத் தேர்ந்தெடுக்கவும்")} />
                  {sale.id === 0 && <div className="mt-0.5 text-xs font-medium text-green-700">{t("New item", "புதிய பொருள்")}</div>}
                </div>
                <select aria-label={t("Supplier", "சப்ளையர்")}
                  className="order-5 col-span-4 h-11 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-teal-600 sm:order-none sm:col-span-1"
                  value={String(sale.partyId)}
                  onChange={(e) => updateSaleItem(index, 'partyId', parseInt(e.target.value))}>
                  {parties.map((party) => <option key={party.id} value={party.id}>{party.name}</option>)}
                </select>
                <input className={numCls} inputMode="decimal" type="number" min="0" step="any" aria-label={t("Quantity", "அளவு")}
                  value={sale.quantity} onChange={(e) => updateSaleItem(index, 'quantity', e.target.value)} />
                <input className={numCls} inputMode="decimal" type="number" min="0" step="any" aria-label={t("Rate", "விலை")}
                  value={sale.price} onChange={(e) => updateSaleItem(index, 'price', e.target.value)} />
                <div className="order-5 col-span-4 -mt-1 text-right text-sm font-semibold tabular-nums sm:order-none sm:col-span-1 sm:mt-0">
                  {cleanINR(saleBillEditLineTotal(editItems[index]))}
                </div>
                <Button type="button" variant="ghost" size="icon" className="order-4 h-11 w-10 min-w-0 text-red-600 sm:order-none sm:w-11"
                  aria-label={t("Remove item", "பொருளை நீக்கவும்")} onClick={() => removeSaleItem(index)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
            <Button type="button" variant="outline" className="h-11" onClick={addSaleItem}>
              <Plus className="mr-2 h-4 w-4" />{t("Add item", "பொருள் சேர்")}
            </Button>
            <div className="flex items-center justify-between border-t pt-4 text-base tabular-nums">
              <span className="font-medium">{t("Total Amount", "மொத்த தொகை")}</span>
              <strong className="text-lg">{cleanINR(editTotal)}</strong>
            </div>
          </CardContent>
        </Card>

        <div className="flex flex-wrap gap-2">
          <Button className="h-12 flex-1 text-base sm:flex-none sm:px-10" disabled={savingEdit} onClick={saveChanges}>
            <Save className="mr-2 h-5 w-5" />{savingEdit ? t("Saving...", "சேமிக்கிறது...") : t("Save Changes", "மாற்றங்களைச் சேமிக்கவும்")}
          </Button>
          <Button type="button" variant="outline" className="h-12 px-8"
            onClick={() => { setShowEditDialog(false); setSelectedBillForEdit(null); }}>
            {t("Cancel", "ரத்துசெய்")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="sales-management-container">
      <div className="sales-management-scrollable space-y-3 p-1 pb-6 sm:space-y-6 sm:p-6">
        {/* Header */}
        <Card className="flex-shrink-0">
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Receipt className="h-5 w-5" />
              <span>{t("Sales Bills Management", "விற்பனை பில் மேலாண்மை")}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="relative" ref={customerDropdownRef}>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t("Customer", "வாடிக்கையாளர்")}
                </label>
                <Input
                  type="text"
                  placeholder={t("Type to search customers...", "வாடிக்கையாளர்களைத் தேட டைப் செய்க...")}
                  value={customerSearchTerm}
                  onChange={(e) => {
                    setCustomerSearchTerm(e.target.value);
                    setShowCustomerDropdown(true);
                    if (e.target.value === "") {
                      setSelectedCustomer("all");
                    }
                  }}
                  onFocus={() => setShowCustomerDropdown(true)}
                  className="w-full"
                />
                {showCustomerDropdown && (
                  <div className="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-md shadow-lg max-h-60 overflow-auto">
                    <div
                      className="px-3 py-2 hover:bg-blue-50 cursor-pointer border-b"
                      onClick={() => handleCustomerSelect("all")}
                    >
                      {t("All Customers", "அனைத்து வாடிக்கையாளர்கள்")}
                    </div>
                    {filteredCustomers.map((customer) => (
                      <div
                        key={customer.id}
                        className="px-3 py-2 hover:bg-blue-50 cursor-pointer"
                        onClick={() => handleCustomerSelect(customer.id.toString())}
                      >
                        {getCustomerDisplayName(customer)}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t("Date", "தேதி")}
                </label>
                <Input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                />
              </div>

              <div className="flex items-end">
                <Button variant="outline" onClick={clearFilters} className="w-full">
                  <Filter className="h-4 w-4 mr-2" />
                  {t("Clear Filters", "வடிகட்டிகளை அழிக்கவும்")}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Statistics */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-4 flex-shrink-0">
          <Card>
            <CardContent className="p-3 sm:p-4">
              <div className="text-sm text-gray-600">{t("Total Bills", "மொத்த பில்கள்")}</div>
              <div className="text-xl font-bold tabular-nums sm:text-2xl text-blue-600">{filteredBills.length}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3 sm:p-4">
              <div className="text-sm text-gray-600">{t("Total Amount", "மொத்த தொகை")}</div>
              <div className="text-xl font-bold tabular-nums sm:text-2xl text-green-600">
                {cleanINR(filteredBills.reduce((sum, bill) => sum + bill.totalAmount, 0))}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3 sm:p-4">
              <div className="text-sm text-gray-600">{t("Printed Bills", "அச்சிடப்பட்ட பில்கள்")}</div>
              <div className="text-xl font-bold tabular-nums sm:text-2xl text-purple-600">
                {filteredBills.filter(bill => bill.isPrinted).length}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3 sm:p-4">
              <div className="text-sm text-gray-600">{t("Total Items", "மொத்த பொருட்கள்")}</div>
              <div className="text-xl font-bold tabular-nums sm:text-2xl text-orange-600">
                {filteredBills.reduce((sum, bill) => sum + bill.sales.length, 0)}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Bills Table - Now properly scrollable */}
        <Card>
          <CardHeader>
            <CardTitle>{t("Sales Bills", "விற்பனை பில்கள்")}</CardTitle>
          </CardHeader>
          <CardContent>
                        <div className="grid gap-2 sm:grid-cols-2 lg:hidden">
              {filteredBills.map((bill, index) => (
                <div key={index} className="rounded-xl border bg-white p-3 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900">{bill.billNo}</div>
                      <div className="break-words font-medium">{bill.customer.name}</div>
                      <div className="text-xs text-slate-500">{bill.saleDate} · {bill.party.name} · {bill.sales.length} {t("items", "பொருட்கள்")}</div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-base font-bold tabular-nums">{cleanINR(bill.totalAmount)}</div>
                      <Badge variant={bill.isPrinted ? "default" : "secondary"}>{bill.isPrinted ? t("Printed", "அச்சிடப்பட்டது") : t("Saved", "சேமிக்கப்பட்டது")}</Badge>
                    </div>
                  </div>
                  <div className="mt-2 grid grid-cols-4 gap-1.5">
                    <Button variant="outline" size="sm" onClick={() => handlePreviewBill(bill)} className="h-10 min-h-[40px] min-w-0 gap-1 whitespace-normal px-0.5 text-[11px] leading-tight text-blue-700 border-blue-300"><Eye className="h-4 w-4" />{t("View", "பார்")}</Button>
                    <Button variant="outline" size="sm" onClick={() => handleEditBill(bill)} className="h-10 min-h-[40px] min-w-0 gap-1 whitespace-normal px-0.5 text-[11px] leading-tight"><Edit className="h-4 w-4" />{t("Edit", "திருத்து")}</Button>
                    <Button variant="outline" size="sm" onClick={() => whatsappMutation.mutate({ customerId: bill.customerId, date: bill.saleDate })} disabled={whatsappMutation.isPending || !bill.customer.mobile} className="h-10 min-h-[40px] min-w-0 gap-1 whitespace-normal px-0.5 text-[11px] leading-tight text-green-700 border-green-300"><MessageCircle className="h-4 w-4" />WhatsApp</Button>
                    <Button variant="outline" size="sm" onClick={() => handleDeleteBill(bill)} className="h-10 min-h-[40px] min-w-0 gap-1 whitespace-normal px-0.5 text-[11px] leading-tight text-red-600 border-red-300"><Trash2 className="h-4 w-4" />{t("Delete", "அழி")}</Button>
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden overflow-x-auto lg:block">
              <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("Bill No", "பில் எண்")}</TableHead>
                  <TableHead>{t("Date", "தேதி")}</TableHead>
                  <TableHead>{t("Customer", "வாடிக்கையாளர்")}</TableHead>
                  <TableHead>{t("Party", "கட்சி")}</TableHead>
                  <TableHead>{t("Items", "பொருட்கள்")}</TableHead>
                  <TableHead>{t("Amount", "தொகை")}</TableHead>
                  <TableHead>{t("Status", "நிலை")}</TableHead>
                  <TableHead>{t("Actions", "செயல்கள்")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredBills.map((bill, index) => (
                  <TableRow key={index}>
                    <TableCell className="font-medium">{bill.billNo}</TableCell>
                    <TableCell>{bill.saleDate}</TableCell>
                    <TableCell>{bill.customer.name}</TableCell>
                    <TableCell>{bill.party.name}</TableCell>
                    <TableCell>
                    <Badge variant="outline">
                      {bill.sales.length} {t("items", "பொருட்கள்")}
                    </Badge>
                  </TableCell>
                    <TableCell className="font-bold">{cleanINR(bill.totalAmount)}</TableCell>
                    <TableCell>
                      <Badge variant={bill.isPrinted ? "default" : "secondary"}>
                        {bill.isPrinted ? t("Printed", "அச்சிடப்பட்டது") : t("Saved", "சேமிக்கப்பட்டது")}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex space-x-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handlePreviewBill(bill)}
                          className="text-blue-600 border-blue-600 hover:bg-blue-50"
                        >
                          <Eye className="h-4 w-4" />{t("View", "பார்")}</Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleEditBill(bill)}
                        >
                          <Edit className="h-4 w-4" />{t("Edit", "திருத்து")}</Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => whatsappMutation.mutate({ 
                            customerId: bill.customerId, 
                            date: bill.saleDate 
                          })}
                          disabled={whatsappMutation.isPending || !bill.customer.mobile}
                          className="text-green-600 border-green-600 hover:bg-green-50"
                        >
                          <MessageCircle className="h-4 w-4" />WhatsApp</Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDeleteBill(bill)}
                          className="text-red-600 border-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" />{t("Delete", "அழி")}</Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {filteredBills.length === 0 && (
            <div className="text-center py-8 px-6">
              <p className="text-gray-500">
                {t("No bills found", "பில்கள் எதுவும் கிடைக்கவில்லை")}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Consolidated Bill Preview Dialog */}
      <Dialog open={showPreviewDialog} onOpenChange={setShowPreviewDialog}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-auto">
          <DialogHeader>
            <DialogTitle>
              {t("Consolidated Bill Preview", "ஒருங்கிணைந்த பில் முன்னோட்டம்")} - {selectedBillForPreview?.billNo}
            </DialogTitle>
          </DialogHeader>
          {selectedBillForPreview && (
            <div className="space-y-4">
              <div className="p-3 md:p-4 bg-blue-50 rounded-lg">
                <h4 className="font-semibold text-blue-800 mb-2">
                  {t("Daily Summary", "தினசரி சுருக்கம்")}
                </h4>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <strong>{t("Customer", "வாடிக்கையாளர்")}:</strong> {selectedBillForPreview.customer.name}
                  </div>
                  <div>
                    <strong>{t("Date", "தேதி")}:</strong> {selectedBillForPreview.saleDate}
                  </div>
                  <div>
                    <strong>{t("Total Items", "மொத்த பொருட்கள்")}:</strong> {selectedBillForPreview.sales.length}
                  </div>
                  <div>
                    <strong>{t("Total Amount", "மொத்த தொகை")}:</strong> {cleanINR(selectedBillForPreview.totalAmount)}
                  </div>
                </div>
              </div>
              
              <BillTemplate 
                isOpen={true}
                onClose={() => setShowPreviewDialog(false)}
                billItems={getConsolidatedBillItems(selectedBillForPreview)}
                customer={selectedBillForPreview.customer}
                total={selectedBillForPreview.totalAmount}
                billNo={selectedBillForPreview.billNo}
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
      </div>
    </div>
  );
}