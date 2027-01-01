import React, { useState, useEffect, useRef } from 'react';
import { ProductSelect } from "@/components/product-select";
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
import { splitBillCharges, chargesFromBillLines, aggregateBillLines, validateBillCharges, originalSupplierPrice, supplierMargin } from "@shared/supplier-bill";
import { cleanQty, cleanMoney, cleanINR, inputQty, inputMoney, cleanPercent, parseClean } from "@shared/number-format";
import { OcrBillUpload, type OcrApplied } from "@/components/ocr-bill-upload";

interface SupplierBillItem {
  id: string;
  productId: number;
  product: Product;
  soldQuantity: number;
  averagePrice: number;
  supplierPrice: number | null; // original supplier purchase price/unit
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

  // Incl. archived: voucher items may point at replaced products whose
  // names are needed to match supplier price to the sale product.
  const { data: allProducts = [] } = useQuery<Product[]>({
    queryKey: ["/api/products?includeInactive=1"],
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

  // Original supplier price: purchase voucher rate first, else last bill rate.
  const supplierPriceFor = (productId: number, soldQuantity?: number): number | null => {
    if (!selectedPartyId) return null;
    const earlierLines = (partyPurchaseBills?.bills ?? [])
      .filter((b: any) => String(b.billDate ?? "").slice(0, 10) < billDate)
      .flatMap((b: any) => (b.lines ?? []).map((l: any) => ({ ...l, partyId: selectedPartyId, billDate: b.billDate })));
    return originalSupplierPrice({ partyId: selectedPartyId, productId, vouchers: purchaseVouchers, billLines: earlierLines, products: allProducts.length ? allProducts : products, soldQuantity });
  };
  const checkSeqRef = useRef(0);
  // OCR-applied items must not be wiped by party/date auto-populate effects.
  const ocrGuardRef = useRef<{ partyId?: number; date: string; until: number } | null>(null);
  const ocrGuarded = () => !!ocrGuardRef.current && Date.now() < ocrGuardRef.current.until;
  const productsRef = useRef<Product[]>([]);
  productsRef.current = products;
  const salesRef = useRef<Sale[]>([]);
  salesRef.current = salesData;
  // Check for existing bill when party or date changes
  const checkExistingBill = async (partyId: number, date: string) => {
    const seq = ++checkSeqRef.current;
    try {
      const response = await fetch(`/api/purchases/check-bill/${partyId}/${date}`);
      if (response.ok) {
        const data = await response.json();
        if (seq !== checkSeqRef.current) return; // stale party/date response
        if (data.exists && data.bill) {
          if (ocrGuarded()) {
            toast({
              title: t("Existing bill for this supplier/date", "இந்த விநியோகஸ்தர்/தேதிக்கு பில் உள்ளது"),
              description: t("OCR items kept on screen. Saving will merge with the existing bill — check carefully.", "OCR பொருட்கள் திரையில் உள்ளன. சேமித்தால் இருக்கும் பில்லுடன் இணையும் — கவனமாகச் சரிபார்க்கவும்."),
            });
            return;
          }
          setExistingBill(data.bill);
          setIsEditingBill(true);
          
          // When editing existing bill, we need to merge:
          // 1. Existing bill items (from the saved bill)
          // 2. New sales data (sales made after bill creation)
          populateBillFromSalesWithExisting(data.bill);
          
          // Set charges from first item (they should be the same for all items)
          setHasTransferredStock(data.bill.some((b: any) => b.lineType === "transferred_stock"));
          // Charges are split per line in DB — SUM them, never first line only.
          const loaded = chargesFromBillLines(data.bill);
          setCharges((prev) => ({
            commissionPercent: loaded.commissionPercent ?? prev.commissionPercent,
            commission: 0,
            marketFee: loaded.marketFee, transport: loaded.transport,
            iceCharges: loaded.iceCharges, boxCharges: loaded.boxCharges,
          }));
          
          toast({
            title: t("Existing Bill Found", "இருக்கும் பில் கண்டறியப்பட்டது"),
            description: t("Opening existing bill for editing. New sales have been added.", "இருக்கும் பில் திருத்தப்படுகிறது. புதிய விற்பனைகள் சேர்க்கப்பட்டுள்ளன."),
          });
        } else if (ocrGuarded()) {
          setExistingBill(null);
          setIsEditingBill(false);
        } else {
          // No bill for this party/date: clear previous supplier's items so
          // they can never be saved against the newly selected supplier.
          setExistingBill(null);
          setIsEditingBill(false);
          setHasTransferredStock(false);
          setBillItems([]);
          setStockItems([]);
          setCharges((prev) => ({ ...prev, commission: 0, marketFee: "0", transport: "0", iceCharges: "0", boxCharges: "0" }));
        }
      }
    } catch (error) {
      console.error("Error checking existing bill:", error);
    }
  };

  useEffect(() => {
    if (selectedPartyId && billDate && productsRef.current.length) {
      checkExistingBill(selectedPartyId, billDate);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPartyId, billDate, products.length > 0]);

  // Every supplier can be billed — direct/stock-only bills must not require
  // a closed voucher first (that blocked new suppliers entirely).
  const getAvailablePartiesForBilling = () => parties;

  // Auto-populate bill items when party changes (only if no existing bill)
  useEffect(() => {
    if (selectedPartyId && salesData.length > 0 && !isEditingBill && !ocrGuarded()) {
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
      const supplierPrice = supplierPriceFor(productId, data.totalQuantity);
      // Edit price starts at the supplier's original price;
      // margin = Sold Avg - Edit Price.
      const initialPrice = supplierPrice ?? averagePrice;
      return {
        id: productId.toString(),
        productId,
        product,
        soldQuantity: data.totalQuantity,
        averagePrice,
        supplierPrice,
        editedQuantity: inputQty(data.totalQuantity),
        editedPrice: inputMoney(initialPrice),
        total: data.totalQuantity * initialPrice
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
      const product = productsRef.current.find(p => p.id === b.productId);
      return product ? {
        id: `stock-${b.id}`, productId: b.productId, product,
        quantity: String(b.quantity), unit: b.unit || product.unit || "kg",
      } : null;
    }).filter(Boolean) as StockBillItem[]);
    // First, add existing bill items (sold + transferred; stock is separate)
    for (const agg of aggregateBillLines(existingBill.filter((b: any) => b.lineType !== "stock" && b.lineType !== "waste_adjustment"))) {
      productSalesMap.set(agg.productId, {
        totalQuantity: agg.quantity, totalAmount: agg.amount, sales: [],
      });
    }
    
    const existingProductIds = new Set(productSalesMap.keys());
    // Then, add only new unbilled sales
    salesRef.current.forEach(sale => {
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
      const supplierPrice = supplierPriceFor(productId, data.totalQuantity);
      // Saved bill lines keep their saved Edit Price (averagePrice here
      // is the saved edit total / qty) — never reset it to the voucher
      // price on reopen. New unbilled items start at supplier price.
      const initialPrice = existingProductIds.has(productId)
        ? averagePrice
        : (supplierPrice ?? averagePrice);
      return {
        id: productId.toString(),
        productId,
        product,
        soldQuantity: data.totalQuantity,
        averagePrice,
        supplierPrice,
        editedQuantity: inputQty(data.totalQuantity),
        editedPrice: inputMoney(initialPrice),
        total: data.totalQuantity * initialPrice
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

  // Backfill original supplier price once vouchers/earlier bills arrive.
  useEffect(() => {
    if (!selectedPartyId) return;
    setBillItems((prev) => {
      if (!prev.some((i) => i.supplierPrice == null)) return prev;
      let changed = false;
      const next = prev.map((i) => {
        if (i.supplierPrice != null) return i;
        const sp = supplierPriceFor(i.productId, i.soldQuantity);
        if (sp == null) return i;
        changed = true;
        const untouched = Math.abs(parseClean(i.editedPrice) - i.averagePrice) < 0.005;
        return untouched
          ? { ...i, supplierPrice: sp, editedPrice: inputMoney(sp), total: parseClean(i.editedQuantity) * sp }
          : { ...i, supplierPrice: sp };
      });
      return changed ? next : prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPartyId, purchaseVouchers, partyPurchaseBills, allProducts]);

  // Recalculate charges when bill items change
  useEffect(() => {
    calculateCharges(billItems);
  }, [billItems]);

  // Atomic save: one server transaction creates/edits the whole bill.
  // Draft key makes a retry idempotent without duplicating lines.
  const draftRef = useRef<{ signature: string; keyBase: string } | null>(null);
  const savePurchaseBillMutation = useMutation({
    mutationFn: async (payload: any) => {
      const signature = JSON.stringify(payload);
      if (!draftRef.current || draftRef.current.signature !== signature) {
        draftRef.current = { signature, keyBase: `sb-${Date.now()}-${Math.random().toString(36).slice(2, 10)}` };
      }
      const response = await fetch("/api/purchase-bills/save", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, idempotencyKey: draftRef.current.keyBase }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || data.message || "Failed to save supplier bill");
      return data;
    },
    onSuccess: (result: any) => {
      draftRef.current = null;
      toast({
        title: t("Supplier Bill Saved", "சப்ளையர் பில் சேமிக்கப்பட்டது"),
        description: `${result.billNumber}${result.mergedBillNumbers?.length ? ` (${t("merged", "இணைக்கப்பட்டது")} ${result.mergedBillNumbers.join(", ")})` : ""} · ${t("sales marked billed, stock and payments updated", "விற்பனை, இருப்பு, பணம் புதுப்பிக்கப்பட்டது")}`,
      });
      for (const key of [["/api/purchases"], ["/api/purchase-bills"], ["/api/supplier-payments"],
        ["/api/stock/summary"], ["/api/stock/unsold"], ["/api/purchase-vouchers"],
        ["/api/sales/party/unbilled", selectedPartyId]]) {
        queryClient.invalidateQueries({ queryKey: key as any });
      }
      const selectedParty = parties.find(p => p.id === selectedPartyId);
      const enriched = (result.lines || []).map((purchase: any) => ({
        ...purchase,
        product: products.find(p => p.id === purchase.productId),
        party: selectedParty,
      }));
      setSavedPurchases(enriched);
      // Now editing the saved bill — a second tap updates it, never duplicates.
      setExistingBill(result.lines);
      setIsEditingBill(true);
      setShowCompactBill(true);
    },
    onError: (error: Error) => {
      toast({ title: t("Error", "பிழை"), description: error.message, variant: "destructive" });
    },
  });

  const generateBill = () => {
    if (!selectedPartyId || (billItems.length === 0 && stockItems.length === 0)) {
      toast({ title: t("Error", "பிழை"),
        description: t("Please select a supplier and ensure items are available", "தயவுசெய்து ஒரு விநியோகஸ்தரைத் தேர்ந்தெடுக்கவும்"),
        variant: "destructive" });
      return;
    }
    if (stockItems.some((i) => !(parseFloat(i.quantity) > 0))) {
      toast({ title: t("Validation Error", "சரிபார்ப்பு பிழை"),
        description: t("Stock item quantity must be > 0", "இருப்பு பொருள் அளவு > 0 இருக்க வேண்டும்"),
        variant: "destructive" });
      return;
    }
    const invalidItems = billItems.filter(item =>
      !((parseFloat(item.editedQuantity) || 0) > 0) || !((parseFloat(item.editedPrice) || 0) > 0));
    if (invalidItems.length > 0) {
      toast({ title: t("Validation Error", "சரிபார்ப்பு பிழை"),
        description: t("All items must have quantity > 0 and price > ₹0", "அனைத்து பொருட்களும் அளவு > 0 மற்றும் விலை > ₹0 இருக்க வேண்டும்"),
        variant: "destructive" });
      return;
    }
    const gross = billItems.reduce((sum, i) => sum + i.total, 0);
    const invalid = validateBillCharges({
      gross, commissionPercent: charges.commissionPercent,
      charges, hasSoldLines: billItems.length > 0,
    });
    if (invalid) {
      toast({ title: t("Validation Error", "சரிபார்ப்பு பிழை"), description: invalid, variant: "destructive" });
      return;
    }
    const editingLine = isEditingBill && existingBill?.length ? existingBill[0] : null;
    savePurchaseBillMutation.mutate({
      partyId: selectedPartyId,
      billDate,
      editingBillNumber: editingLine?.billNumber || null,
      // check-bill loaded every same-day bill merged into this form; send
      // all their numbers so the save retires them all (else double-count).
      editingBillNumbers: isEditingBill && existingBill?.length
        ? Array.from(new Set(existingBill.map((b: any) => b.billNumber).filter(Boolean)))
        : [],
      editingBillDate: editingLine ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(editingLine.purchaseDate)) : null,
      commissionPercent: charges.commissionPercent,
      charges: {
        marketFee: charges.marketFee || "0", transport: charges.transport || "0",
        iceCharges: charges.iceCharges || "0", boxCharges: charges.boxCharges || "0",
      },
      soldLines: billItems.map((item) => ({
        productId: item.productId, quantity: item.editedQuantity,
        price: item.editedPrice, unit: (item.product as any)?.unit || "kg",
      })),
      stockLines: stockItems.map((item) => ({
        productId: item.productId, quantity: item.quantity, unit: item.unit,
      })),
      saleIds: salesData.map((sale) => sale.id),
    });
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

  // OCR apply: fill supplier/date/items only — user checks and saves.
  const applyOcr = (applied: OcrApplied) => {
    ocrGuardRef.current = { partyId: applied.partyId, date: applied.date || billDate, until: Date.now() + 60_000 };
    if (applied.partyId) setSelectedPartyId(applied.partyId);
    if (applied.date) setBillDate(applied.date);
    const items: SupplierBillItem[] = applied.items.map((i, idx) => ({
      id: `ocr-${Date.now()}-${idx}`,
      productId: i.productId,
      product: i.product,
      soldQuantity: i.totalKg,
      averagePrice: i.rate,
      supplierPrice: i.rate,
      editedQuantity: inputQty(i.totalKg),
      editedPrice: inputMoney(i.rate),
      total: i.amount,
    }));
    setBillItems(items);
    calculateCharges(items);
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
      supplierPrice: supplierPriceFor(product.id, quantity),
      editedQuantity: inputQty(quantity),
      editedPrice: inputMoney(price),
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
  const num = (v: string) => parseFloat(v) || 0;
  const totalCharges = charges.commission + num(charges.marketFee) + num(charges.transport) + num(charges.iceCharges) + num(charges.boxCharges);
  const supplierPayment = subtotal - totalCharges; // Amount to pay supplier = Sales Total - (Commission + Charges)
  
  // Payment tracking for THIS bill: money already allocated to the saved
  // bill for this party+date, or (bill not saved yet) the party's advance
  // that will settle it. Never all payments the party ever received.
  const editingNumber = isEditingBill ? existingBill?.[0]?.billNumber : null;
  const currentSavedBill = (partyPurchaseBills?.bills ?? []).find(
    (b: any) => editingNumber ? b.billNumber === editingNumber : b.billDate === billDate,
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
          <OcrBillUpload products={products} parties={parties} onApply={applyOcr} />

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
                      <span className="font-semibold">{cleanINR(salesData.reduce((sum, s) => sum + parseFloat(s.total), 0))}</span>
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
                      <ProductSelect products={products} value={newItem.productId} onValueChange={(value) => setNewItem(prev => ({ ...prev, productId: value }))} />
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
                        <TableHead className="w-32">{t("Supplier Price", "சப்ளையர் விலை")}</TableHead>
                        <TableHead className="w-32">{t("Sold Avg", "விற்ற சராசரி")}</TableHead>
                        <TableHead className="w-36">{t("Margin", "லாபம்")}</TableHead>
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
                            {cleanQty(item.soldQuantity)} kg
                          </TableCell>
                          <TableCell className="font-mono text-sm">
                            {item.supplierPrice != null ? cleanINR(item.supplierPrice) : "—"}
                          </TableCell>
                          <TableCell className="font-mono text-sm">
                            {cleanINR(item.averagePrice)}
                          </TableCell>
                          <TableCell className="font-mono text-sm">
                            {(() => { const m = supplierMargin({ soldAvgPrice: item.averagePrice, editPrice: parseClean(item.editedPrice), quantity: parseClean(item.editedQuantity) });
                              return m ? <span className={m.perUnit >= 0 ? "text-green-700 font-semibold" : "text-red-600 font-semibold"}>{m.perUnit >= 0 ? "+" : ""}{cleanINR(m.perUnit)}/kg ({cleanPercent(m.percent)}%)<span className="block text-xs font-normal">{cleanINR(m.total)}</span></span> : "—"; })()}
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
                            {cleanINR(item.total)}
                          </TableCell>
                          <TableCell>
                            {true && (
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

          {billItems.length > 0 && (
            <div className="mb-6 flex flex-wrap gap-4 rounded-lg border bg-gray-50 px-4 py-3 text-sm">
              <span>{t("Supplier price total", "சப்ளையர் விலை மொத்தம்")}: <strong>{cleanINR(billItems.reduce((sum, i) => sum + (i.supplierPrice ?? 0) * parseClean(i.editedQuantity), 0))}</strong></span>
              <span>{t("Sold total", "விற்ற மொத்தம்")}: <strong>{cleanINR(billItems.reduce((sum, i) => sum + i.averagePrice * i.soldQuantity, 0))}</strong></span>
              {(() => { const mt = billItems.reduce((sum, i) => sum + (supplierMargin({ soldAvgPrice: i.averagePrice, editPrice: parseClean(i.editedPrice), quantity: parseClean(i.editedQuantity) })?.total ?? 0), 0);
                const commissionTotal = subtotal * (parseFloat(charges.commissionPercent) || 0) / 100;
                const otherChargesTotal = num(charges.marketFee) + num(charges.transport) + num(charges.iceCharges) + num(charges.boxCharges);
                const billProfit = mt + commissionTotal + otherChargesTotal;
                return <>
                  <span>{t("Total margin", "மொத்த மார்ஜின்")}: <strong className={mt >= 0 ? "text-green-700" : "text-red-600"}>{cleanINR(mt)}</strong></span>
                  <span>{t("Commission", "கமிஷன்")}: <strong>{cleanINR(commissionTotal)}</strong></span>
                  <span>{t("Other charges", "மற்ற கட்டணங்கள்")}: <strong>{cleanINR(otherChargesTotal)}</strong></span>
                  <span>{t("Bill profit", "பில் இலாபம்")}: <strong className={billProfit >= 0 ? "text-green-700" : "text-red-600"}>{cleanINR(billProfit)}</strong></span>
                </>; })()}
            </div>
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
                  <ProductSelect products={products} value={newStockItem.productId} onValueChange={(v) => setNewStockItem(prev => ({ ...prev, productId: v }))} />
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
                      = {cleanINR(charges.commission)}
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
                        <span className="font-semibold">{cleanINR(subtotal)}</span>
                      </div>
                      <div className="flex justify-between text-red-600">
                        <span>{t("(-) Commission & Charges", "(-) கமிஷன் & கட்டணங்கள்")}:</span>
                        <span className="font-semibold">{cleanINR(totalCharges)}</span>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-lg font-bold text-green-600">
                        {t("Supplier Payment", "விநியோகஸ்தர் பணம்")}: {cleanINR(supplierPayment)}
                      </div>
                    </div>
                  </div>

                  {/* Payment Tracking Section */}
                  {selectedPartyId && (
                    <div className="mt-4 pt-4 border-t border-gray-200">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-sm">
                        <div className="space-y-1">
                          <div className="text-xs text-gray-500 uppercase">{t("Total Payable", "மொத்த செலுத்த வேண்டிய தொகை")}</div>
                          <div className="font-bold text-lg text-blue-600">{cleanINR(supplierPayment)}</div>
                        </div>
                        <div className="space-y-1">
                          <div className="text-xs text-gray-500 uppercase">{t("Payments Made", "செலுத்திய தொகை")}</div>
                          <div className="font-bold text-lg text-green-600">{cleanINR(totalPaymentsMade)}</div>
                        </div>
                        <div className="space-y-1">
                          <div className="text-xs text-gray-500 uppercase">{t("Outstanding Balance", "நிலுவைத் தொகை")}</div>
                          <div className={`font-bold text-lg ${outstandingBalance > 0 ? 'text-red-600' : outstandingBalance < 0 ? 'text-orange-600' : 'text-green-600'}`}>
                            {cleanINR(outstandingBalance)}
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
                                  {cleanINR(parseFloat(payment.amount))}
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
      {showCompactBill && (billItems.length > 0 || stockItems.length > 0) && selectedPartyId && (() => {
        const splits = splitBillCharges(charges, billItems.map((i) => i.total));
        const pct = parseFloat(charges.commissionPercent) || 0;
        const realBillNumber = (isEditingBill && existingBill?.[0]?.billNumber) || savedPurchases[0]?.billNumber || null;
        const previewPurchases = [...billItems.map((item, idx) => {
          const commission = item.total * pct / 100;
          const lineCharges = Object.values(splits[idx]).reduce((a, v) => a + parseFloat(v), 0);
          return {
            shopId: shop?.id ?? 0, id: idx + 1, partyId: selectedPartyId,
            productId: item.productId, quantity: item.editedQuantity,
            price: item.editedPrice, total: cleanMoney(item.total),
            billNumber: realBillNumber || "DRAFT",
            commissionPercent: charges.commissionPercent,
            commission: cleanMoney(commission),
            netAmount: cleanMoney(item.total - commission - lineCharges),
            purchaseDate: new Date(billDate), voucherId: null,
            idempotencyKey: null, createdBy: null,
            ...splits[idx], otherCharges: "0", createdAt: new Date(),
            unit: item.product.unit || "kg", lineType: "sold" as const,
            product: item.product, party: parties.find(p => p.id === selectedPartyId)!,
          };
        }), ...stockItems.map((item, index) => ({
          shopId: shop?.id ?? 0, id: 20000 + index, partyId: selectedPartyId,
          productId: item.productId, quantity: item.quantity, price: "0",
          total: "0", billNumber: realBillNumber || "DRAFT",
          commissionPercent: "0", commission: "0", netAmount: "0",
          purchaseDate: new Date(billDate), voucherId: null,
          idempotencyKey: null, createdBy: null,
          marketFee: "0", transport: "0", iceCharges: "0", boxCharges: "0",
          otherCharges: "0", createdAt: new Date(), unit: item.unit,
          lineType: "stock" as const, remainingQuantity: parseFloat(item.quantity) || 0,
          product: item.product, party: parties.find(p => p.id === selectedPartyId)!,
        }))];
        return (
        <CompactPurchaseBill
          isOpen={showCompactBill}
          onClose={() => setShowCompactBill(false)}
          purchases={previewPurchases as any}
          party={parties.find(p => p.id === selectedPartyId)!}
          billNumber={realBillNumber || "DRAFT"}
          totalAmount={subtotal}
          paymentInfo={{ totalPaymentsMade, outstandingBalance }}
        />);
      })()}
    </div>
  );
}