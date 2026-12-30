import React, { useState, useEffect, useRef } from 'react';
import { istToday } from "@/lib/date";
import { useShop } from "@/hooks/use-shop";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useLanguage } from "@/lib/language-context";
import { useTrade } from "@/hooks/use-trade";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { type Product, type Party, type Sale, type Purchase } from "@shared/schema";
import { Receipt, Save, Calculator, FileText, Plus, Trash2, CreditCard } from "lucide-react";
import { PurchaseBillTemplate } from "@/components/purchase-bill-template";
import { CompactPurchaseBill } from "@/components/compact-purchase-bill";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

interface SupplierBillItem {
  id: string;
  productId: number;
  product: Product;
  soldQuantity: number;
  averagePrice: number;
  editedQuantity: string;
  editedPrice: string;
  total: number;
}

interface StockBillItem {
  id: string;
  productId: number;
  product: Product;
  quantity: string;
  unit: string;
}

interface BillCharges {
  commissionPercent: string;
  commission: number;
  marketFee: string;
  transport: string;
  iceCharges: string;
  boxCharges: string;
}

export default function SupplierBillPage() {
  const { shop } = useShop();
  const { t } = useLanguage();
  const { tradeType, charges: tradeCharges } = useTrade();
  const { toast } = useToast();
  
  // Get URL parameters for editing existing bills
  const urlParams = new URLSearchParams(window.location.search);
  const urlPartyId = urlParams.get('partyId');
  const urlDate = urlParams.get('date');
  
  const [selectedPartyId, setSelectedPartyId] = useState<number | undefined>(
    urlPartyId ? parseInt(urlPartyId) : undefined
  );
  const [billDate, setBillDate] = useState(
    urlDate || istToday()
  );
  const [billItems, setBillItems] = useState<SupplierBillItem[]>([]);
  const [stockItems, setStockItems] = useState<StockBillItem[]>([]);
  const [hasTransferredStock, setHasTransferredStock] = useState(false);
  const [newStockItem, setNewStockItem] = useState({ productId: "", quantity: "", unit: "" });
  const [charges, setCharges] = useState<BillCharges>({
    commissionPercent: "10.0",
    commission: 0,
    marketFee: "0",
    transport: "0",
    iceCharges: "0",
    boxCharges: "0"
  });
  const [showBillPreview, setShowBillPreview] = useState(false);
  const [showCompactBill, setShowCompactBill] = useState(false);
  const [savedPurchases, setSavedPurchases] = useState<any[]>([]);
  const [existingBill, setExistingBill] = useState<any>(null);
  const [isEditingBill, setIsEditingBill] = useState(false);
  const [showAddItemDialog, setShowAddItemDialog] = useState(false);
  const [newItem, setNewItem] = useState({
    productId: "",
    quantity: "",
    price: ""
  });
  const [showPaymentDialog, setShowPaymentDialog] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentType, setPaymentType] = useState("cash");
  const [paymentNotes, setPaymentNotes] = useState("");

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const { data: purchaseVouchers = [] } = useQuery<any[]>({
    queryKey: ["/api/purchase-vouchers"],
    staleTime: 0, // Always fetch fresh data
    refetchOnWindowFocus: true, // Refresh when window gains focus
  });

  // Fetch sales data for selected party (only unbilled sales)
  const { data: salesData = [], refetch: refetchSales } = useQuery<Sale[]>({
    queryKey: ["/api/sales/party/unbilled", selectedPartyId],
    queryFn: async () => {
      if (!selectedPartyId) return [];
      const response = await fetch(`/api/sales/party/${selectedPartyId}/unbilled`);
      if (!response.ok) throw new Error("Failed to fetch unbilled sales");
      return response.json();
    },
    enabled: !!selectedPartyId,
  });

  // Fetch supplier payments for selected party
  const { data: supplierPayments = [], refetch: refetchPayments } = useQuery<any[]>({
    queryKey: ["/api/supplier-payments/party", selectedPartyId],
    queryFn: async () => {
      if (!selectedPartyId) return [];
      const response = await fetch(`/api/supplier-payments/party/${selectedPartyId}`);
      if (!response.ok) throw new Error("Failed to fetch supplier payments");
      return response.json();
    },
    enabled: !!selectedPartyId,
  });

  // This party's purchase bills with allocated payments (paid/balance),
  // plus any advance waiting to settle a future bill.
  const { data: partyPurchaseBills } = useQuery<{ bills: any[]; totals: any }>({
    queryKey: ["/api/purchase-bills", selectedPartyId],
    queryFn: async () => {
      const response = await fetch(`/api/purchase-bills?partyId=${selectedPartyId}`);
      if (!response.ok) throw new Error("Failed to fetch purchase bills");
      return response.json();
    },
    enabled: !!selectedPartyId,
  });

  // Check for existing bill when party or date changes
  const checkExistingBill = async (partyId: number, date: string) => {
    try {
      const response = await fetch(`/api/purchases/check-bill/${partyId}/${date}`);
      if (response.ok) {
        const data = await response.json();
        if (data.exists && data.bill) {
          setExistingBill(data.bill);
          setIsEditingBill(true);
          
          // When editing existing bill, we need to merge:
          // 1. Existing bill items (from the saved bill)
          // 2. New sales data (sales made after bill creation)
          populateBillFromSalesWithExisting(data.bill);
          
          // Set charges from first item (they should be the same for all items)
          setHasTransferredStock(data.bill.some((b: any) => b.lineType === "transferred_stock"));
          if (data.bill.length > 0) {
            const firstItem = data.bill.find((b: any) => b.lineType !== "stock") ?? data.bill[0];
            setCharges({
              commissionPercent: firstItem.commissionPercent || "0",
              commission: parseFloat(firstItem.commission || "0"),
              marketFee: firstItem.marketFee || "0",
              transport: firstItem.transport || "0",
              iceCharges: firstItem.iceCharges || "0",
              boxCharges: firstItem.boxCharges || "0"
            });
          }
          
          toast({
            title: t("Existing Bill Found", "இருக்கும் பில் கண்டறியப்பட்டது"),
            description: t("Opening existing bill for editing. New sales have been added.", "இருக்கும் பில் திருத்தப்படுகிறது. புதிய விற்பனைகள் சேர்க்கப்பட்டுள்ளன."),
          });
        } else {
          setExistingBill(null);
          setIsEditingBill(false);
          setHasTransferredStock(false);
        }
      }
    } catch (error) {
      console.error("Error checking existing bill:", error);
    }
  };

  useEffect(() => {
    if (selectedPartyId && billDate) {
      checkExistingBill(selectedPartyId, billDate);
    }
  }, [selectedPartyId, billDate, products]);

  // Get available parties/suppliers that have CLOSED vouchers only (for billing)
  const getAvailablePartiesForBilling = () => {
    // Only show parties that have at least one closed voucher
    const closedVouchers = purchaseVouchers.filter((v: any) => v.isActive === false);
    const partiesWithClosedVouchers = Array.from(new Set(closedVouchers.map((v: any) => v.partyId)));
    
    console.log("Closed vouchers:", closedVouchers);
    console.log("Parties with closed vouchers:", partiesWithClosedVouchers);
    console.log("All parties:", parties);
    
    const availableParties = parties.filter(party => partiesWithClosedVouchers.includes(party.id));
    console.log("Available parties for billing:", availableParties);
    
    return availableParties;
  };

  // Reset selected party if it's no longer available (has no closed vouchers)
  useEffect(() => {
    if (selectedPartyId && purchaseVouchers.length > 0 && parties.length > 0) {
      const availableParties = getAvailablePartiesForBilling();
      const isSelectedPartyAvailable = availableParties.some(p => p.id === selectedPartyId);
      
      if (!isSelectedPartyAvailable) {
        console.log("Resetting selected party because no closed vouchers found for billing");
        setSelectedPartyId(undefined);
        setBillItems([]);
        setIsEditingBill(false);
        setExistingBill(null);
      }
    }
  }, [purchaseVouchers, selectedPartyId, parties]);

  // Auto-populate bill items when party changes (only if no existing bill)
  useEffect(() => {
    if (selectedPartyId && salesData.length > 0 && !isEditingBill) {
      populateBillFromSales();
    }
  }, [selectedPartyId, salesData, products]);

  const populateBillFromSales = () => {
    // Group sales by product and calculate totals
    const productSalesMap = new Map<number, { totalQuantity: number; totalAmount: number; sales: Sale[] }>();
    
    salesData.forEach(sale => {
      const productId = sale.productId;
      const quantity = parseFloat(sale.quantity);
      const amount = parseFloat(sale.total);
      
      if (productSalesMap.has(productId)) {
        const existing = productSalesMap.get(productId)!;
        existing.totalQuantity += quantity;
        existing.totalAmount += amount;
        existing.sales.push(sale);
      } else {
        productSalesMap.set(productId, {
          totalQuantity: quantity,
          totalAmount: amount,
          sales: [sale]
        });
      }
    });

    // Convert to bill items
    const items: SupplierBillItem[] = Array.from(productSalesMap.entries()).map(([productId, data]) => {
      const product = products.find(p => p.id === productId);
      if (!product) return null;
      
      const averagePrice = data.totalAmount / data.totalQuantity;
      
      return {
        id: productId.toString(),
        productId,
        product,
        soldQuantity: data.totalQuantity,
        averagePrice,
        editedQuantity: data.totalQuantity.toFixed(3),
        editedPrice: averagePrice.toFixed(2),
        total: data.totalAmount
      };
    }).filter(Boolean) as SupplierBillItem[];

    setBillItems(items);
    calculateCharges(items);
  };

  const populateBillFromSalesWithExisting = (existingBill: any[]) => {
    // When editing existing bill, just show existing bill items without duplicating
    // The salesData now only contains unbilled sales, so no duplication
    const productSalesMap = new Map<number, { totalQuantity: number; totalAmount: number; sales: Sale[] }>();
    
    setStockItems(existingBill.filter((b: any) => b.lineType === "stock").map((b: any) => {
      const product = products.find(p => p.id === b.productId);
      return product ? {
        id: `stock-${b.id}`, productId: b.productId, product,
        quantity: String(b.quantity), unit: b.unit || product.unit || "kg",
      } : null;
    }).filter(Boolean) as StockBillItem[]);
    // First, add existing bill items (sold + transferred; stock is separate)
    existingBill.filter((b: any) => b.lineType !== "stock").forEach(billItem => {
      const productId = billItem.productId;
      const quantity = parseFloat(billItem.quantity);
      const amount = parseFloat(billItem.total);
      
      productSalesMap.set(productId, {
        totalQuantity: quantity,
        totalAmount: amount,
        sales: []
      });
    });
    
    // Then, add only new unbilled sales
    salesData.forEach(sale => {
      const productId = sale.productId;
      const quantity = parseFloat(sale.quantity);
      const amount = parseFloat(sale.total);
      
      if (productSalesMap.has(productId)) {
        const existing = productSalesMap.get(productId)!;
        existing.totalQuantity += quantity;
        existing.totalAmount += amount;
        existing.sales.push(sale);
      } else {
        productSalesMap.set(productId, {
          totalQuantity: quantity,
          totalAmount: amount,
          sales: [sale]
        });
      }
    });

    // Convert to bill items
    const items: SupplierBillItem[] = Array.from(productSalesMap.entries()).map(([productId, data]) => {
      const product = products.find(p => p.id === productId);
      if (!product) return null;
      
      const averagePrice = data.totalAmount / data.totalQuantity;
      
      return {
        id: productId.toString(),
        productId,
        product,
        soldQuantity: data.totalQuantity,
        averagePrice,
        editedQuantity: data.totalQuantity.toFixed(3),
        editedPrice: averagePrice.toFixed(2),
        total: data.totalAmount
      };
    }).filter(Boolean) as SupplierBillItem[];

    setBillItems(items);
    calculateCharges(items);
  };

  const updateBillItem = (id: string, field: 'editedQuantity' | 'editedPrice', value: string) => {
    setBillItems(prev => 
      prev.map(item => {
        if (item.id !== id) return item;
        
        const updatedItem = { ...item, [field]: value };
        
        // Validate values
        const quantity = parseFloat(updatedItem.editedQuantity) || 0;
        const price = parseFloat(updatedItem.editedPrice) || 0;
        
        // Show warning for invalid values but allow input for editing
        if (field === 'editedPrice' && price <= 0 && value !== '') {
          toast({
            title: t("Invalid Price", "தவறான விலை"),
            description: t("Price must be greater than ₹0", "விலை ₹0-க்கு மேல் இருக்க வேண்டும்"),
            variant: "destructive",
          });
        }
        
        if (field === 'editedQuantity' && quantity <= 0 && value !== '') {
          toast({
            title: t("Invalid Quantity", "தவறான அளவு"),
            description: t("Quantity must be greater than 0", "அளவு 0-க்கு மேல் இருக்க வேண்டும்"),
            variant: "destructive",
          });
        }
        
        // Recalculate total only if both values are valid
        updatedItem.total = quantity > 0 && price > 0 ? quantity * price : 0;
        
        return updatedItem;
      })
    );
  };

  const calculateCharges = (items: SupplierBillItem[]) => {
    const subtotal = items.reduce((sum, item) => sum + item.total, 0);
    const commissionPercent = parseFloat(charges.commissionPercent) || 0;
    
    // Commission is percentage of total sale amount
    const commission = subtotal * (commissionPercent / 100);
    
    setCharges(prev => ({
      ...prev,
      commission
    }));
  };

  const updateCharges = (field: keyof BillCharges, value: string) => {
    setCharges(prev => {
      const updated = { ...prev, [field]: value };
      
      if (field === 'commissionPercent') {
        const subtotal = billItems.reduce((sum, item) => sum + item.total, 0);
        const commissionPercent = parseFloat(value) || 0;
        updated.commission = subtotal * (commissionPercent / 100);
      }
      
      return updated;
    });
  };

  // Recalculate charges when bill items change
  useEffect(() => {
    calculateCharges(billItems);
  }, [billItems]);

  // Stable draft identity: retrying the same bill reuses its number and
  // idempotency keys instead of creating a duplicate bill (SB-0001/SB-0002).
  const draftRef = useRef<{ signature: string; billNumber?: string; keyBase: string } | null>(null);
  const savePurchaseBillMutation = useMutation({
    mutationFn: async (billData: any[]) => {
      console.log("Sending bill data:", billData);
      
      const signature = JSON.stringify(billData.map((b: any) => [b.partyId, b.productId, b.quantity, b.price, b.purchaseDate, b.lineType || 'sold']));
      if (!draftRef.current || draftRef.current.signature !== signature) {
        draftRef.current = { signature, keyBase: `sb-${Date.now()}-${Math.random().toString(36).slice(2, 10)}` };
      }
      if (!draftRef.current.billNumber) {
        const billNumberResponse = await fetch(`/api/bill-number/supplier_bill`, {
          method: "GET", credentials: "include",
        });
        if (!billNumberResponse.ok) {
          throw new Error("Failed to generate bill number");
        }
        draftRef.current.billNumber = (await billNumberResponse.json()).billNumber;
      }
      const billNumber = draftRef.current.billNumber;
      console.log("Generated bill number:", billNumber);
      
      if (isEditingBill && existingBill) {
        // Delete existing bill first, then create new one
        const deleteResponse = await fetch(`/api/purchases/bill/${selectedPartyId}/${billDate}`, {
          method: "DELETE",
        });
        
        if (!deleteResponse.ok) {
          throw new Error("Failed to delete existing bill");
        }
      }
      
      const results = await Promise.all(
        billData.map(async purchase => {
          console.log("Processing purchase:", purchase);
          const response = await fetch("/api/purchases", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...purchase,
              billNumber: billNumber,
              idempotencyKey: `${draftRef.current!.keyBase}-${purchase.productId}-${purchase.lineType || 'sold'}`,
            }),
          });
          
          if (!response.ok) {
            const errorData = await response.json();
            console.error("API Error:", errorData);
            throw new Error(errorData.error || errorData.details || "Failed to save purchase bill");
          }
          
          return response.json();
        })
      );

      // Mark sales as billed to prevent duplication
      if (salesData.length > 0) {
        const saleIds = salesData.map(sale => sale.id);
        await fetch("/api/sales/mark-billed", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ saleIds, billDate }),
        });
      }

      return results;
    },
    onSuccess: (results) => {
      draftRef.current = null;
      toast({
        title: t("Sale Completed Successfully", "விற்பனை வெற்றிகரமாக முடிவடைந்தது"),
        description: isEditingBill 
          ? t("Supplier bill updated and sales workflow completed", "விநியோகஸ்தர் பில் புதுப்பிக்கப்பட்டு விற்பனை வர்க்ஃபுளோ முடிவடைந்தது")
          : t("Supplier bill saved, sales marked as billed, and vouchers closed", "விநியோகஸ்தர் பில் சேமிக்கப்பட்டு விற்பனைகள் பில்லிங் செய்யப்பட்டு வௌச்சர்கள் மூடப்பட்டன"),
      });
      queryClient.invalidateQueries({ queryKey: ["/api/purchases"] });
      queryClient.invalidateQueries({ queryKey: ["/api/purchase-bills"] });
      queryClient.invalidateQueries({ queryKey: ["/api/supplier-payments"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stock/summary"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stock/unsold"] });
      
      // Enrich saved purchases with product data for bill preview
      const selectedParty = parties.find(p => p.id === selectedPartyId);
      const enrichedPurchases = results.map(purchase => ({
        ...purchase,
        product: products.find(p => p.id === purchase.productId),
        party: selectedParty
      }));
      
      setSavedPurchases(enrichedPurchases);
      setShowBillPreview(true);
    },
    onError: (error: Error) => {
      toast({
        title: t("Error", "பிழை"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const generateBill = () => {
    if (!selectedPartyId || (billItems.length === 0 && stockItems.length === 0)) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please select a supplier and ensure items are available", "தயவுசெய்து ஒரு விநியோகஸ்தரைத் தேர்ந்தெடுத்து பொருட்கள் கிடைக்கக் கூடியதா என்பதை உறுதிப்படுத்தவும்"),
        variant: "destructive",
      });
      return;
    }
    if (stockItems.some((i) => !(parseFloat(i.quantity) > 0))) {
      toast({
        title: t("Validation Error", "சரிபார்ப்பு பிழை"),
        description: t("Stock item quantity must be > 0", "இருப்பு பொருள் அளவு > 0 இருக்க வேண்டும்"),
        variant: "destructive",
      });
      return;
    }

    // Validate all bill items for positive quantities and prices
    const invalidItems = billItems.filter(item => {
      const quantity = parseFloat(item.editedQuantity) || 0;
      const price = parseFloat(item.editedPrice) || 0;
      return quantity <= 0 || price <= 0;
    });

    if (invalidItems.length > 0) {
      toast({
        title: t("Validation Error", "சரிபார்ப்பு பிழை"),
        description: t("All items must have quantity > 0 and price > ₹0", "அனைத்து பொருட்களும் அளவு > 0 மற்றும் விலை > ₹0 இருக்க வேண்டும்"),
        variant: "destructive",
      });
      return;
    }

    try {
      // Force ensure commissionPercent is always the percentage string
      const pct = parseFloat(charges.commissionPercent);
      const safeCommissionPercent = Number.isFinite(pct) && pct >= 0 && pct <= 100 ? String(pct) : "0";
      
      const totalCharges = charges.commission + parseFloat(charges.marketFee) + parseFloat(charges.transport) + parseFloat(charges.iceCharges) + parseFloat(charges.boxCharges);
      const totalChargesPerItem = totalCharges / billItems.length;
      
      // Bill-level charges are split across lines in paise (sum = bill charge,
      // never deducted once per line).
      const splitCharge = (v: string) => {
        const totalPaise = Math.round((parseFloat(v) || 0) * 100);
        const weights = billItems.map((i) => Math.max(i.total, 0));
        const wsum = weights.reduce((a, b) => a + b, 0) || billItems.length;
        let used = 0;
        return billItems.map((_, idx) => {
          const paise = idx === billItems.length - 1 ? totalPaise - used
            : Math.round(totalPaise * ((weights[idx] || 1) / wsum));
          used += paise; return (paise / 100).toFixed(2);
        });
      };
      const mf = splitCharge(charges.marketFee), tr = splitCharge(charges.transport),
        ic = splitCharge(charges.iceCharges), bx = splitCharge(charges.boxCharges);
      const soldData = billItems.map((item, idx) => ({
        partyId: selectedPartyId,
        productId: item.productId,
        quantity: item.editedQuantity,
        price: item.editedPrice,
        total: item.total.toFixed(2),
        commissionPercent: safeCommissionPercent,
        marketFee: mf[idx], transport: tr[idx], iceCharges: ic[idx], boxCharges: bx[idx],
        netAmount: (item.total - totalChargesPerItem).toFixed(2),
        purchaseDate: billDate,
        billNumber: `PB-${Date.now()}`,
        lineType: "sold",
      }));
      // Unsold stock lines: quantity only, zero value, payment not due now.
      const stockData = stockItems.map((item) => ({
        partyId: selectedPartyId,
        productId: item.productId,
        quantity: item.quantity,
        price: "0",
        total: "0.00",
        commissionPercent: "0",
        marketFee: "0", transport: "0", iceCharges: "0", boxCharges: "0",
        netAmount: "0.00",
        purchaseDate: billDate,
        billNumber: `PB-${Date.now()}`,
        unit: item.unit,
        lineType: "stock",
      }));
      const billData = [...soldData, ...stockData];

      console.log("Generated bill data:", billData);
      savePurchaseBillMutation.mutate(billData);
    } catch (error) {
      console.error("Error generating bill:", error);
      toast({
        title: t("Error", "பிழை"),
        description: t("Error generating bill data", "பில் தரவு உருவாக்குவதில் பிழை"),
        variant: "destructive",
      });
    }
  };

  const previewBill = () => {
    if (!selectedPartyId || (billItems.length === 0 && stockItems.length === 0)) return;

    const selectedParty = parties.find(p => p.id === selectedPartyId);
    if (!selectedParty) return;

    console.log("Debug - charges object:", charges);
    console.log("Debug - commissionPercent TYPE:", typeof charges.commissionPercent, "VALUE:", charges.commissionPercent);
    console.log("Debug - calculated commission:", charges.commission);
    
    // Force ensure commissionPercent is always the percentage string
    const pct = parseFloat(charges.commissionPercent);
    const safeCommissionPercent = Number.isFinite(pct) && pct >= 0 && pct <= 100 ? String(pct) : "0";
    
    const mockPurchases = billItems.map((item, index) => ({
      shopId: shop?.id ?? 0,
      id: index + 1,
      partyId: selectedPartyId,
      productId: item.productId,
      quantity: item.editedQuantity,
      price: item.editedPrice,
      total: item.total.toFixed(2),
      commissionPercent: safeCommissionPercent,
      commission: (item.total * (parseFloat(safeCommissionPercent) / 100)).toFixed(2),
      netAmount: item.total.toFixed(2),
      marketFee: charges.marketFee,
      transport: charges.transport,
      iceCharges: charges.iceCharges,
      boxCharges: charges.boxCharges,
      purchaseDate: new Date(billDate),
      createdAt: new Date(),
      product: item.product,
      party: selectedParty
    }));

    const mockStock = stockItems.map((item, index) => ({
      shopId: shop?.id ?? 0, id: 10000 + index, partyId: selectedPartyId,
      productId: item.productId, quantity: item.quantity, price: "0",
      total: "0", commissionPercent: "0", commission: "0", netAmount: "0",
      marketFee: "0", transport: "0", iceCharges: "0", boxCharges: "0",
      purchaseDate: new Date(billDate), createdAt: new Date(),
      unit: item.unit, lineType: "stock",
      product: item.product, party: selectedParty,
    }));
    setSavedPurchases([...mockPurchases, ...mockStock] as any);
    setShowBillPreview(true);
  };

  const clearAll = () => {
    setBillItems([]);
    setStockItems([]);
    setHasTransferredStock(false);
    setSelectedPartyId(undefined);
    setBillDate(istToday());
    setCharges({
      commissionPercent: "10.0",
      commission: 0,
      marketFee: "0",
      transport: "0",
      iceCharges: "0",
      boxCharges: "0"
    });
    setExistingBill(null);
    setIsEditingBill(false);
  };

  const addManualItem = () => {
    if (!newItem.productId || !newItem.quantity || !newItem.price) {
      toast({
        title: t("Missing Information", "தகவல் குறைபாடு"),
        description: t("Please fill all fields", "அனைத்து புலங்களையும் நிரப்பவும்"),
        variant: "destructive",
      });
      return;
    }

    const product = products.find(p => p.id === parseInt(newItem.productId));
    if (!product) return;

    const quantity = parseFloat(newItem.quantity);
    const price = parseFloat(newItem.price);
    const total = quantity * price;

    const manualItem: SupplierBillItem = {
      id: `manual-${Date.now()}`,
      productId: product.id,
      product,
      soldQuantity: quantity,
      averagePrice: price,
      editedQuantity: quantity.toFixed(3),
      editedPrice: price.toFixed(2),
      total
    };

    setBillItems(prev => [...prev, manualItem]);
    setNewItem({ productId: "", quantity: "", price: "" });
    setShowAddItemDialog(false);
    
    toast({
      title: t("Item Added", "பொருள் சேர்க்கப்பட்டது"),
      description: t("Manual item added to bill", "கைமுறை பொருள் பில்லில் சேர்க்கப்பட்டது"),
    });
  };

  const removeItem = (itemId: string) => {
    setBillItems(prev => prev.filter(item => item.id !== itemId));
  };

  const addStockItem = () => {
    const product = products.find(p => p.id === parseInt(newStockItem.productId));
    const quantity = parseFloat(newStockItem.quantity);
    if (!product || !(quantity > 0)) {
      toast({
        title: t("Missing Information", "தகவல் குறைபாடு"),
        description: t("Select stock product and quantity", "இருப்பு பொருள் மற்றும் அளவைத் தேர்ந்தெடுக்கவும்"),
        variant: "destructive",
      });
      return;
    }
    setStockItems(prev => [...prev, {
      id: `stock-${Date.now()}-${product.id}`, productId: product.id, product,
      quantity: String(quantity), unit: newStockItem.unit || product.unit || "kg",
    }]);
    setNewStockItem({ productId: "", quantity: "", unit: "" });
  };

  const makePaymentMutation = useMutation({
    mutationFn: async (paymentData: any) => {
      const response = await fetch("/api/supplier-payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(paymentData),
      });
      
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Failed to save payment");
      }
      
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: t("Payment Recorded", "பணம் பதிவு செய்யப்பட்டது"),
        description: t("Supplier payment saved successfully", "சப்ளையர் பணம் வெற்றிகரமாக சேமிக்கப்பட்டது"),
      });
      setShowPaymentDialog(false);
      setPaymentAmount("");
      setPaymentType("cash");
      setPaymentNotes("");
      refetchPayments(); // Refresh payment data to update balance
      queryClient.invalidateQueries({ queryKey: ["/api/supplier-payments"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stock/summary"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stock/unsold"] });
      queryClient.invalidateQueries({ queryKey: ["/api/purchase-bills"] });
      queryClient.invalidateQueries({ queryKey: ["/api/purchases"] });
      queryClient.invalidateQueries({ queryKey: ["/api/supplier-ledger"] });
    },
    onError: (error: Error) => {
      toast({
        title: t("Payment Failed", "பணம் தோல்வி"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const makePayment = () => {
    if (!paymentAmount || !selectedPartyId) {
      toast({
        title: t("Missing Information", "தகவல் குறைபாடு"),
        description: t("Please enter payment amount", "பணத் தொகையை உள்ளிடவும்"),
        variant: "destructive",
      });
      return;
    }

    const amount = parseFloat(paymentAmount);
    if (amount <= 0) {
      toast({
        title: t("Invalid Amount", "தவறான தொகை"),
        description: t("Payment amount must be greater than zero", "பணத் தொகை பூஜ்ஜியத்தை விட அதிகமாக இருக்க வேண்டும்"),
        variant: "destructive",
      });
      return;
    }

    makePaymentMutation.mutate({
      shopId: shop?.id ?? 0,
      partyId: selectedPartyId,
      amount: amount,
      paymentMethod: paymentType,
      paymentDate: new Date().toISOString(),
      notes: paymentNotes || null,
    });
  };

  // Calculate totals
  const subtotal = billItems.reduce((sum, item) => sum + item.total, 0);
  const totalCharges = charges.commission + parseFloat(charges.marketFee) + parseFloat(charges.transport) + parseFloat(charges.iceCharges) + parseFloat(charges.boxCharges);
  const supplierPayment = subtotal - totalCharges; // Amount to pay supplier = Sales Total - (Commission + Charges)
  
  // Payment tracking for THIS bill: money already allocated to the saved
  // bill for this party+date, or (bill not saved yet) the party's advance
  // that will settle it. Never all payments the party ever received.
  const currentSavedBill = (partyPurchaseBills?.bills ?? []).find(
    (b: any) => b.billDate === billDate,
  );
  const totalPaymentsMade = Math.min(
    currentSavedBill ? currentSavedBill.paidAmount : (partyPurchaseBills?.totals.advanceAmount ?? 0),
    Math.max(supplierPayment, 0),
  );
  const outstandingBalance = supplierPayment - totalPaymentsMade;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center space-x-2">
              <Receipt className="h-5 w-5 shrink-0" />
              <span className="text-base md:text-lg">{t("Post-Sale Supplier Bill", "விநியோகஸ்தர் பில்")}</span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {isEditingBill && (
                <div className="bg-orange-100 text-orange-800 px-2 py-1 rounded-full text-xs font-medium">
                  {t("Editing", "திருத்துதல்")}
                </div>
              )}
              <Button 
                variant="outline" 
                size="sm"
                onClick={() => window.location.href = '/supplier-bills-management'}
                data-testid="button-view-all-bills"
                className="text-xs h-8"
              >
                <FileText className="h-3 w-3 mr-1" />
                {t("All Bills", "அனைத்து பில்கள்")}
              </Button>
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {/* Form Controls */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            <div>
              <label className="block text-sm font-medium mb-2">
                {t("Supplier", "விநியோகஸ்தர்")} <span className="text-red-500">*</span>
              </label>
              <Select value={selectedPartyId?.toString() || ""} onValueChange={(value) => setSelectedPartyId(parseInt(value))}>
                <SelectTrigger className="bg-white">
                  <SelectValue placeholder={t("Select supplier", "விநியோகஸ்தரைத் தேர்ந்தெடுக்கவும்")} />
                </SelectTrigger>
                <SelectContent>
                  {getAvailablePartiesForBilling().map((party) => (
                    <SelectItem key={party.id} value={party.id.toString()}>
                      <div className="flex flex-col">
                        <span className="font-medium">{party.name}</span>
                        <span className="text-xs text-gray-500">{party.mobile}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-2">
                {t("Bill Date", "பில் தேதி")} <span className="text-red-500">*</span>
              </label>
              <Input
                type="date"
                value={billDate}
                onChange={(e) => setBillDate(e.target.value)}
                className="bg-white"
              />
            </div>
          </div>

          {/* Sales Summary Info */}
          {selectedPartyId && salesData.length > 0 && (
            <div className="mb-6 p-4 bg-blue-50 rounded-lg border border-blue-200">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-3">
                <div>
                  <h3 className="text-base font-semibold text-blue-800 mb-2">
                    {t("Sales Summary", "விற்பனை சுருக்கம்")}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-sm">
                    <div>
                      <span className="text-blue-600">{t("Total Sales", "மொத்த விற்பனை")}: </span>
                      <span className="font-semibold">{salesData.length}</span>
                    </div>
                    <div>
                      <span className="text-blue-600">{t("Products", "தயாரிப்புகள்")}: </span>
                      <span className="font-semibold">{new Set(salesData.map(s => s.productId)).size}</span>
                    </div>
                    <div>
                      <span className="text-blue-600">{t("Total Amount", "மொத்த தொகை")}: </span>
                      <span className="font-semibold">₹{salesData.reduce((sum, s) => sum + parseFloat(s.total), 0).toFixed(2)}</span>
                    </div>
                  </div>
                </div>
                <Button 
                  onClick={isEditingBill ? () => populateBillFromSalesWithExisting(existingBill) : populateBillFromSales}
                  className="w-full sm:w-auto shrink-0"
                  disabled={!selectedPartyId || salesData.length === 0}
                  size="sm"
                >
                  <Calculator className="h-4 w-4 mr-2" />
                  {isEditingBill 
                    ? t("Update Bill", "பில் புதுப்பி")
                    : t("Generate Bill", "பில் உருவாக்கு")}
                </Button>
              </div>
            </div>
          )}

          {/* Add Item Button (always available if party is selected) */}
          {selectedPartyId && (
            <div className="mb-4 flex justify-end">
              <Dialog open={showAddItemDialog} onOpenChange={setShowAddItemDialog}>
                <DialogTrigger asChild>
                  <Button size="sm">
                    <Plus className="h-4 w-4 mr-2" />
                    {t("Add Manual Item", "கைமுறை பொருள் சேர்க்கவும்")}
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>{t("Add Manual Item", "கைமுறை பொருள் சேர்க்கவும்")}</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium mb-2">
                        {t("Product", "தயாரிப்பு")}
                      </label>
                      <Select value={newItem.productId} onValueChange={(value) => setNewItem(prev => ({ ...prev, productId: value }))}>
                        <SelectTrigger>
                          <SelectValue placeholder={t("Select product", "தயாரிப்பைத் தேர்ந்தெடுக்கவும்")} />
                        </SelectTrigger>
                        <SelectContent>
                          {products.map((product) => (
                            <SelectItem key={product.id} value={product.id.toString()}>
                              <div className="flex flex-col">
                                <span className="font-medium">{product.tamilName}</span>
                                <span className="text-xs text-gray-500">{product.englishName}</span>
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium mb-2">
                          {t("Quantity (kg)", "அளவு (கிலோ)")}
                        </label>
                        <Input
                          type="number"
                          step="0.001"
                          min="0.001"
                          value={newItem.quantity}
                          onChange={(e) => setNewItem(prev => ({ ...prev, quantity: e.target.value }))}
                          placeholder="0.000"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium mb-2">
                          {t("Price (₹/kg)", "விலை (₹/கிலோ)")}
                        </label>
                        <Input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={newItem.price}
                          onChange={(e) => setNewItem(prev => ({ ...prev, price: e.target.value }))}
                          placeholder="0.00"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end space-x-2">
                      <Button variant="outline" onClick={() => setShowAddItemDialog(false)}>
                        {t("Cancel", "ரத்து")}
                      </Button>
                      <Button onClick={addManualItem}>
                        {t("Add Item", "பொருள் சேர்க்கவும்")}
                      </Button>
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
            </div>
          )}

          {/* Bill Items Table */}
          {billItems.length > 0 && (
            <Card className="mb-6">
              <CardHeader>
                <CardTitle className="text-lg">
                  {t("Bill Items (Editable)", "பில் பொருட்கள் (திருத்தக்கூடியது)")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-12">#</TableHead>
                        <TableHead className="min-w-[200px]">{t("Product", "தயாரிப்பு")}</TableHead>
                        <TableHead className="w-32">{t("Sold Qty", "விற்ற அளவு")}</TableHead>
                        <TableHead className="w-32">{t("Avg Price", "சராசரி விலை")}</TableHead>
                        <TableHead className="w-32">{t("Edit Qty", "அளவு திருத்து")}</TableHead>
                        <TableHead className="w-32">{t("Edit Price", "விலை திருத்து")}</TableHead>
                        <TableHead className="w-32">{t("Total", "மொத்தம்")}</TableHead>
                        <TableHead className="w-16">{t("Action", "செயல்")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {billItems.map((item, index) => (
                        <TableRow key={item.id} className="hover:bg-gray-50">
                          <TableCell className="font-medium">{index + 1}</TableCell>
                          <TableCell>
                            <div className="flex flex-col">
                              <span className="font-medium">{item.product.tamilName}</span>
                              <span className="text-xs text-gray-500">{item.product.englishName}</span>
                            </div>
                          </TableCell>
                          <TableCell className="font-mono text-sm">
                            {item.soldQuantity.toFixed(3)} kg
                          </TableCell>
                          <TableCell className="font-mono text-sm">
                            ₹{item.averagePrice.toFixed(2)}
                          </TableCell>
                          <TableCell>
                            <Input
                              type="number"
                              step="0.001"
                              min="0.001"
                              value={item.editedQuantity}
                              onChange={(e) => updateBillItem(item.id, 'editedQuantity', e.target.value)}
                              className={`w-full ${parseFloat(item.editedQuantity) <= 0 ? 'border-red-500 bg-red-50' : ''}`}
                            />
                          </TableCell>
                          <TableCell>
                            <Input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={item.editedPrice}
                              onChange={(e) => updateBillItem(item.id, 'editedPrice', e.target.value)}
                              className={`w-full ${parseFloat(item.editedPrice) <= 0 ? 'border-red-500 bg-red-50' : ''}`}
                            />
                          </TableCell>
                          <TableCell className={`font-mono font-semibold ${item.total <= 0 ? 'text-red-600' : ''}`}>
                            ₹{item.total.toFixed(2)}
                          </TableCell>
                          <TableCell>
                            {item.id.startsWith('manual-') && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => removeItem(item.id)}
                                className="text-red-600 hover:text-red-800"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Stock Items (unsold) — payment not due now */}
          {selectedPartyId && (
            <Card className="mb-6 border-amber-200">
              <CardHeader>
                <CardTitle className="text-lg">
                  {t("Stock Items (Not Sold)", "இருப்பு பொருட்கள் (விற்பனையாகவில்லை)")}
                </CardTitle>
                <p className="text-sm text-amber-700">
                  {t("Unsold quantity shown on the bill for the supplier. No payment is due now for these items.",
                     "விற்பனையாகாத அளவு சப்ளையருக்கு பில்லில் காட்டப்படும். இந்த பொருட்களுக்கு இப்போது பணம் செலுத்த வேண்டியதில்லை.")}
                </p>
              </CardHeader>
              <CardContent>
                {stockItems.length > 0 && (
                  <div className="mb-4 overflow-x-auto">
                    <Table>
                      <TableHeader><TableRow>
                        <TableHead>{t("Product", "பொருள்")}</TableHead>
                        <TableHead>{t("Stock Qty", "இருப்பு அளவு")}</TableHead>
                        <TableHead>{t("Unit", "அலகு")}</TableHead>
                        <TableHead>{t("Amount", "தொகை")}</TableHead>
                        <TableHead>{t("Action", "செயல்")}</TableHead>
                      </TableRow></TableHeader>
                      <TableBody>
                        {stockItems.map((item) => (
                          <TableRow key={item.id}>
                            <TableCell>
                              <div className="flex flex-col">
                                <span className="font-medium">{item.product.tamilName}</span>
                                <span className="text-xs text-gray-500">{item.product.englishName}</span>
                              </div>
                            </TableCell>
                            <TableCell>
                              <Input type="number" step="0.001" min="0.001" className="w-28"
                                value={item.quantity}
                                onChange={(e) => setStockItems(prev => prev.map(x =>
                                  x.id === item.id ? { ...x, quantity: e.target.value } : x))} />
                            </TableCell>
                            <TableCell>
                              <Input className="w-20" value={item.unit}
                                onChange={(e) => setStockItems(prev => prev.map(x =>
                                  x.id === item.id ? { ...x, unit: e.target.value } : x))} />
                            </TableCell>
                            <TableCell className="font-semibold text-amber-700">
                              {t("Not due now", "இப்போது இல்லை")}
                            </TableCell>
                            <TableCell>
                              <Button variant="outline" size="sm" className="text-red-600"
                                onClick={() => setStockItems(prev => prev.filter(x => x.id !== item.id))}>
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <Select value={newStockItem.productId}
                    onValueChange={(v) => setNewStockItem(prev => ({ ...prev, productId: v }))}>
                    <SelectTrigger><SelectValue placeholder={t("Select product", "பொருளைத் தேர்ந்தெடுக்கவும்")} /></SelectTrigger>
                    <SelectContent>
                      {products.map((product) => (
                        <SelectItem key={product.id} value={product.id.toString()}>
                          {product.tamilName} · {product.englishName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input type="number" step="0.001" min="0.001" placeholder={t("Stock quantity", "இருப்பு அளவு")}
                    value={newStockItem.quantity}
                    onChange={(e) => setNewStockItem(prev => ({ ...prev, quantity: e.target.value }))} />
                  <Input placeholder={t("Unit (kg/box)", "அலகு (கிலோ/பெட்டி)")}
                    value={newStockItem.unit}
                    onChange={(e) => setNewStockItem(prev => ({ ...prev, unit: e.target.value }))} />
                  <Button variant="outline" onClick={addStockItem}>
                    <Plus className="mr-2 h-4 w-4" />
                    {t("Add Stock Item", "இருப்பு பொருள் சேர்")}
                  </Button>
                </div>
                {hasTransferredStock && (
                  <p className="mt-3 rounded-lg bg-purple-50 p-3 text-sm text-purple-800">
                    {t("This bill has stock transferred to your own supplier (shown as sold above). Reverse the transfer from Stock before editing this bill.",
                       "இந்த பில்லில் உங்கள் சொந்த சப்ளையருக்கு மாற்றிய இருப்பு உள்ளது (மேலே விற்றதாக காட்டப்படும்). பில்லைத் திருத்தும் முன் இருப்பு பக்கத்தில் மாற்றத்தை திரும்பப் பெறவும்.")}
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          {/* Business Charges */}
          {billItems.length > 0 && (
            <Card className="mb-6">
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <Calculator className="h-5 w-5" />
                  <span>{t("Business Charges", "வணிக கட்டணங்கள்")}</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-2">
                      {t("Commission %", "கமிஷன் %")}
                    </label>
                    <Input
                      type="number"
                      step="0.1"
                      value={charges.commissionPercent}
                      onChange={(e) => updateCharges('commissionPercent', e.target.value)}
                      className="bg-white"
                    />
                    <div className="text-xs text-gray-500 mt-1">
                      = ₹{charges.commission.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-2">
                      {t("Market Fee", "சந்தை கட்டணம்")}
                    </label>
                    <Input
                      type="number"
                      step="0.01"
                      value={charges.marketFee}
                      onChange={(e) => updateCharges('marketFee', e.target.value)}
                      className="bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-2">
                      {t("Transport", "போக்குவரத்து")}
                    </label>
                    <Input
                      type="number"
                      step="0.01"
                      value={charges.transport}
                      onChange={(e) => updateCharges('transport', e.target.value)}
                      className="bg-white"
                    />
                  </div>
                  {tradeType === "fish_market" && (
                  <div>
                    <label className="block text-sm font-medium mb-2">
                      {t("ICE Charges", "ஐஸ் கட்டணம்")}
                    </label>
                    <Input
                      type="number"
                      step="0.01"
                      value={charges.iceCharges}
                      onChange={(e) => updateCharges('iceCharges', e.target.value)}
                      className="bg-white"
                    />
                  </div>
                  )}
                  <div>
                    <label className="block text-sm font-medium mb-2">
                      {t("Packing / Box / Crate Charges", "பேக்கிங் / பெட்டி / கிரேட் கட்டணம்")}
                    </label>
                    <Input
                      type="number"
                      step="0.01"
                      value={charges.boxCharges}
                      onChange={(e) => updateCharges('boxCharges', e.target.value)}
                      className="bg-white"
                    />
                  </div>
                </div>

                {/* Totals Summary */}
                <div className="mt-6 p-4 bg-gray-50 rounded-lg">
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div className="space-y-2">
                      <div className="flex justify-between">
                        <span>{t("Sales Total", "விற்பனை மொத்தம்")}:</span>
                        <span className="font-semibold">₹{subtotal.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-red-600">
                        <span>{t("(-) Commission & Charges", "(-) கமிஷன் & கட்டணங்கள்")}:</span>
                        <span className="font-semibold">₹{totalCharges.toFixed(2)}</span>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-lg font-bold text-green-600">
                        {t("Supplier Payment", "விநியோகஸ்தர் பணம்")}: ₹{supplierPayment.toFixed(2)}
                      </div>
                    </div>
                  </div>

                  {/* Payment Tracking Section */}
                  {selectedPartyId && (
                    <div className="mt-4 pt-4 border-t border-gray-200">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-sm">
                        <div className="space-y-1">
                          <div className="text-xs text-gray-500 uppercase">{t("Total Payable", "மொத்த செலுத்த வேண்டிய தொகை")}</div>
                          <div className="font-bold text-lg text-blue-600">₹{supplierPayment.toFixed(2)}</div>
                        </div>
                        <div className="space-y-1">
                          <div className="text-xs text-gray-500 uppercase">{t("Payments Made", "செலுத்திய தொகை")}</div>
                          <div className="font-bold text-lg text-green-600">₹{totalPaymentsMade.toFixed(2)}</div>
                        </div>
                        <div className="space-y-1">
                          <div className="text-xs text-gray-500 uppercase">{t("Outstanding Balance", "நிலுவைத் தொகை")}</div>
                          <div className={`font-bold text-lg ${outstandingBalance > 0 ? 'text-red-600' : outstandingBalance < 0 ? 'text-orange-600' : 'text-green-600'}`}>
                            ₹{outstandingBalance.toFixed(2)}
                          </div>
                        </div>
                      </div>
                      
                      {/* Payment History */}
                      {supplierPayments.length > 0 && (
                        <div className="mt-4 pt-4 border-t border-gray-200">
                          <div className="text-sm font-medium mb-2">{t("Recent Payments", "சமீபத்திய பணம் செலுத்துதல்")}</div>
                          <div className="space-y-2 max-h-32 overflow-y-auto">
                            {supplierPayments.slice(0, 5).map((payment: any, index: number) => (
                              <div key={payment.id} className="flex justify-between items-center text-xs p-2 bg-white rounded border">
                                <div className="flex items-center space-x-2">
                                  <span className="bg-blue-100 text-blue-800 px-2 py-1 rounded-full text-xs">
                                    {payment.paymentMethod === 'cash' ? t("Cash", "பணம்") : t("Bank", "வங்கி")}
                                  </span>
                                  <span className="text-gray-600">
                                    {payment.paymentDate ? new Date(payment.paymentDate).toLocaleDateString('en-GB') : 'N/A'}
                                  </span>
                                </div>
                                <div className="font-semibold text-green-600">
                                  ₹{parseFloat(payment.amount).toFixed(2)}
                                </div>
                              </div>
                            ))}
                            {supplierPayments.length > 5 && (
                              <div className="text-xs text-gray-500 text-center">
                                {t("And {count} more payments", "மேலும் {count} பணம் செலுத்துதல்கள்").replace('{count}', (supplierPayments.length - 5).toString())}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Workflow Information */}
          {billItems.length > 0 && (
            <div className="mb-4 p-4 bg-teal-50/60 rounded-lg border border-teal-100">
              <div className="flex items-start space-x-3">
                <div className="bg-green-100 p-2 rounded-full">
                  <Calculator className="h-5 w-5 text-green-600" />
                </div>
                <div>
                  <h3 className="font-semibold text-green-800 mb-2">
                    {t("Complete Sale Workflow", "முழு விற்பனை வர்க்ஃபுளோ")}
                  </h3>
                  <p className="text-sm text-green-700 mb-2">
                    {t("This will complete the entire sale process:", "இது முழு விற்பனை செயல்முறையை முடிக்கும்:")}
                  </p>
                  <ol className="text-xs text-green-600 space-y-1 list-decimal list-inside">
                    <li>{t("Generate supplier purchase bill", "சப்ளையர் கொள்முதல் பில் உருவாக்கு")}</li>
                    <li>{t("Mark sales as billed to prevent duplication", "நகல் ஏற்படுவதை தடுக்க விற்பனைகளை பில் செய்யப்பட்டதாக குறிக்கவும்")}</li>
                    <li>{t("Close all related purchase vouchers", "தொடர்புடைய அனைத்து கொள்முதல் வௌச்சர்களையும் மூடு")}</li>
                  </ol>
                </div>
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex justify-between pt-6">
            <Button variant="outline" onClick={clearAll}>
              {t("Clear All", "அனைத்தையும் அழி")}
            </Button>
            <div className="space-x-3">
              <Button 
                variant="outline"
                onClick={() => setShowCompactBill(true)}
                disabled={billItems.length === 0 && stockItems.length === 0}
              >
                <Receipt className="h-4 w-4 mr-2" />
                {t("Preview Bill", "பில் முன்னோட்டம்")}
              </Button>
              <Button
                onClick={() => setShowPaymentDialog(true)}
                disabled={!selectedPartyId}
                className="bg-blue-600 hover:bg-blue-700"
              >
                <CreditCard className="h-4 w-4 mr-2" />
                {t("Make Payment", "பணம் செலுத்தவும்")}
              </Button>
              <Button 
                onClick={generateBill}
                disabled={savePurchaseBillMutation.isPending || hasTransferredStock || (billItems.length === 0 && stockItems.length === 0)}
                className="bg-green-600 hover:bg-green-700 font-semibold px-6"
              >
                <Save className="h-4 w-4 mr-2" />
                {savePurchaseBillMutation.isPending 
                  ? t("Completing Sale...", "விற்பனை முடிக்கப்படுகிறது...") 
                  : isEditingBill 
                    ? t("Update & Close Sale", "புதுப்பித்து விற்பனையை மூடு")
                    : t("Complete Sale & Close Vouchers", "விற்பனை முடித்து வௌச்சர்களை மூடு")
                }
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Payment Dialog */}
      <Dialog open={showPaymentDialog} onOpenChange={setShowPaymentDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("Make Payment to Supplier", "சப்ளையருக்கு பணம் செலுத்தவும்")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-2">
                {t("Supplier", "சப்ளையர்")}
              </label>
              <div className="p-2 bg-gray-100 rounded border">
                {parties.find(p => p.id === selectedPartyId)?.name || t("No supplier selected", "சப்ளையர் தேர்ந்தெடுக்கப்படவில்லை")}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-2">
                  {t("Payment Amount (₹)", "பணத் தொகை (₹)")}
                </label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  placeholder="0.00"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-2">
                  {t("Payment Type", "பணம் செலுத்தும் வகை")}
                </label>
                <Select value={paymentType} onValueChange={setPaymentType}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">{t("Cash", "பணம்")}</SelectItem>
                    <SelectItem value="bank_account">{t("Bank Account", "வங்கிக் கணக்கு")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium mb-2">
                {t("Notes (Optional)", "குறிப்புகள் (விருப்பமானது)")}
              </label>
              <Input
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
                placeholder={t("Enter payment notes", "பணம் செலுத்துதல் குறிப்புகளை உள்ளிடவும்")}
              />
            </div>
            <div className="flex justify-end space-x-2">
              <Button variant="outline" onClick={() => setShowPaymentDialog(false)}>
                {t("Cancel", "ரத்து")}
              </Button>
              <Button 
                onClick={makePayment}
                disabled={makePaymentMutation.isPending}
                className="bg-blue-600 hover:bg-blue-700"
              >
                {makePaymentMutation.isPending ? t("Processing...", "செயலாக்கப்படுகிறது...") : t("Record Payment", "பணம் பதிவு")}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Compact Bill Template */}
      {showCompactBill && (billItems.length > 0 || stockItems.length > 0) && selectedPartyId && (
        <CompactPurchaseBill
          isOpen={showCompactBill}
          onClose={() => setShowCompactBill(false)}
          purchases={[...billItems.map(item => ({
            shopId: shop?.id ?? 0,
            id: parseInt(item.id.replace('manual-', '') || '0'),
            partyId: selectedPartyId,
            productId: item.productId,
            quantity: item.editedQuantity,
            price: item.editedPrice,
            total: item.total.toString(),
            billNumber: `SB-${selectedPartyId}-${billDate}`,
            commissionPercent: charges.commissionPercent,
            commission: (item.total * (parseFloat(charges.commissionPercent) || 0) / 100).toFixed(2),
            netAmount: item.total.toFixed(2),
            purchaseDate: new Date(billDate),
            voucherId: null,
            idempotencyKey: null,
            createdBy: null,
            marketFee: charges.marketFee,
            transport: charges.transport,
            iceCharges: charges.iceCharges,
            boxCharges: charges.boxCharges,
            otherCharges: "0",
            createdAt: new Date(),
            unit: item.product.unit || "kg",
            lineType: "sold" as const,
            product: item.product,
            party: parties.find(p => p.id === selectedPartyId)!
          })), ...stockItems.map((item, index) => ({
            shopId: shop?.id ?? 0, id: 20000 + index, partyId: selectedPartyId,
            productId: item.productId, quantity: item.quantity, price: "0",
            total: "0", billNumber: `SB-${selectedPartyId}-${billDate}`,
            commissionPercent: "0", commission: "0", netAmount: "0",
            purchaseDate: new Date(billDate), voucherId: null,
            idempotencyKey: null, createdBy: null,
            marketFee: "0", transport: "0", iceCharges: "0", boxCharges: "0",
            otherCharges: "0", createdAt: new Date(), unit: item.unit,
            lineType: "stock" as const,
            product: item.product,
            party: parties.find(p => p.id === selectedPartyId)!
          }))]}
          party={parties.find(p => p.id === selectedPartyId)!}
          billNumber={`SB-${selectedPartyId}-${billDate}`}
          totalAmount={subtotal}
          paymentInfo={{
            totalPaymentsMade,
            outstandingBalance
          }}
        />
      )}
    </div>
  );
}