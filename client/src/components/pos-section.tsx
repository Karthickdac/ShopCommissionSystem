import { useRef, useState } from "react";
import { productMatchesQuery } from "@shared/product-aliases";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { useTrade } from "@/hooks/use-trade";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Plus, Trash2, Save, Printer, Search, MapPin, Package, ShoppingBasket, Check } from "lucide-react";
import { queryClient, newIdempotencyKey } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { BillTemplate } from "./bill-template";
import type { Place, Customer, Party, Product, Sale, Purchase } from "@shared/schema";
import type { CustomerWithBalance } from "@/types/api";
import { cleanQty, cleanMoney, cleanINR } from "@shared/number-format";

/** Vibrant tile gradients (original colorful POS look). Deterministic per
 *  tile so a place/customer/product always keeps its colour. */
const TILE_GRADIENTS = [
  "linear-gradient(135deg,#f97316,#dc2626)", // orange-red
  "linear-gradient(135deg,#06b6d4,#2563eb)", // cyan-blue
  "linear-gradient(135deg,#22c55e,#15803d)", // green
  "linear-gradient(135deg,#a855f7,#6d28d9)", // purple
  "linear-gradient(135deg,#ec4899,#be123c)", // pink-rose
  "linear-gradient(135deg,#eab308,#ea580c)", // yellow-orange
  "linear-gradient(135deg,#14b8a6,#0f766e)", // teal
  "linear-gradient(135deg,#3b82f6,#1e40af)", // blue
  "linear-gradient(135deg,#f43f5e,#9f1239)", // rose
  "linear-gradient(135deg,#84cc16,#3f6212)", // lime
  "linear-gradient(135deg,#8b5cf6,#4338ca)", // violet-indigo
  "linear-gradient(135deg,#0ea5e9,#0369a1)", // sky
  "linear-gradient(135deg,#d946ef,#86198f)", // fuchsia
  "linear-gradient(135deg,#10b981,#065f46)", // emerald
  "linear-gradient(135deg,#fb7185,#e11d48)", // coral
  "linear-gradient(135deg,#6366f1,#312e81)", // indigo
];
function tileStyle(seed: string | number): React.CSSProperties {
  const s = String(seed);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return { background: TILE_GRADIENTS[h % TILE_GRADIENTS.length] };
}

/** One WhatsApp confirmation for a whole multi-item bill, after every line
 *  is saved (lines are posted with deferWhatsApp:true). Best-effort: returns
 *  an error string only for a genuine send failure worth warning about —
 *  WhatsApp simply not configured (501) or the sale-bill activity switched
 *  off (409) stays silent, matching the old per-line auto-notify. */
async function sendBillWhatsAppConfirmation(billNo: string): Promise<string | null> {
  try {
    const res = await fetch("/api/sales/whatsapp-confirmation", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ billNo }),
    });
    if (res.ok) return null; // 200 sent / 202 queued
    if (res.status === 501 || res.status === 409) return null;
    const body = await res.json().catch(() => null);
    return body?.error || `WhatsApp confirmation failed (${res.status})`;
  } catch (error) {
    return error instanceof Error ? error.message : "WhatsApp confirmation failed";
  }
}

interface BillItem {
  productId: number;
  product: Product;
  quantity: number;
  price: number;
  total: number;
  voucherId?: number; // Track which voucher this item comes from
  partyId?: number; // Supplier for THIS line (multi-supplier bill)
  partyName?: string;
}

export function POSSection() {
  const { t } = useLanguage();
  const { productName } = useTrade();
  const { toast } = useToast();
  const [selectedPlace, setSelectedPlace] = useState<Place | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerWithBalance | null>(null);
  const [selectedParty, setSelectedParty] = useState<Party | null>(null);
  const [billItems, setBillItems] = useState<BillItem[]>([]);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);
  const [lastBillNo, setLastBillNo] = useState<string | null>(null);
  const [isCashSale, setIsCashSale] = useState(false);
  const [placeSearchTerm, setPlaceSearchTerm] = useState("");
  const [customerSearchTerm, setCustomerSearchTerm] = useState("");
  const [productSearchTerm, setProductSearchTerm] = useState("");
  // One idempotency key per bill attempt; reused if the same save is retried.
  const billAttemptKeyRef = useRef<string | null>(null);
  // The ONE bill number for the current attempt, generated before saving and
  // reused on retry (generate-bill-no reserves/increments the counter, so
  // re-generating on retry would split the bill / burn numbers).
  const billAttemptBillNoRef = useRef<{ attemptKey: string; billNo: string } | null>(null);
  const [whatsAppSending, setWhatsAppSending] = useState(false);

  const { data: places = [] } = useQuery<Place[]>({
    queryKey: ["/api/places"],
  });

  const { data: allParties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const { data: allProducts = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: purchases = [] } = useQuery<Purchase[]>({
    queryKey: ["/api/purchases"],
  });

  const { data: purchaseVouchers = [] } = useQuery<any[]>({
    queryKey: ["/api/purchase-vouchers"],
    staleTime: 0, // Always fetch fresh data
    refetchOnWindowFocus: true, // Refresh when window gains focus
  });

  // Filter parties that have ACTIVE vouchers only
  const availableParties = allParties.filter(party => 
    purchaseVouchers.some(voucher => voucher.partyId === party.id && voucher.isActive)
  );

  // Get available voucher-product combinations (each voucher is treated as separate inventory)
  const getAvailableVoucherProducts = () => {
    if (!selectedParty) return [];
    
    // Only include ACTIVE vouchers - when a voucher is closed, its products become unavailable
    return purchaseVouchers
      .filter(voucher => voucher.partyId === selectedParty.id && voucher.isActive)
      .map(voucher => {
        const product = allProducts.find(p => p.id === voucher.productId);
        return product ? { product, voucher, key: `${voucher.id}-${product.id}` } : null;
      })
      .filter(item => item !== null);
  };

  const availableVoucherProducts = getAvailableVoucherProducts();
  
  // For display purposes, show unique products (but track voucher internally)
  const availableProducts = availableVoucherProducts
    .reduce<Array<{ product: Product; voucher: any; key: string }>>((unique, item) => {
      if (!unique.find(u => u.product.id === item!.product.id)) {
        unique.push(item!);
      }
      return unique;
    }, [])
    .map(item => item.product);

  const { data: customers = [] } = useQuery<CustomerWithBalance[]>({
    queryKey: ["/api/customers", selectedPlace?.id],
    queryFn: async () => {
      if (!selectedPlace) return [];
      const response = await fetch(`/api/customers?placeId=${selectedPlace.id}`, { credentials: "include" });
      if (!response.ok) throw new Error('Failed to fetch customers');
      return response.json();
    },
    enabled: !!selectedPlace,
  });

  const { data: sales = [] } = useQuery<Sale[]>({
    queryKey: ["/api/sales"],
  });

  const saveBillMutation = useMutation({
    mutationFn: async () => {
      // For cash sales, we don't need a customer (it will be handled by creating a default cash customer)
      if (!isCashSale && !selectedCustomer) {
        throw new Error("Please select a customer");
      }
      
      if (billItems.length === 0 || billItems.some((i) => !(i.partyId ?? selectedParty?.id))) {
        throw new Error("Please complete all bill details");
      }

      // For cash sales, find or create a "Cash Sales" customer for the selected place
      let customerId = selectedCustomer?.id;
      
      if (isCashSale && !selectedCustomer) {
        // Find existing "Cash Sales" customer for this place
        const cashCustomerResponse = await fetch(`/api/customers?placeId=${selectedPlace?.id}`, { credentials: "include" });
        if (!cashCustomerResponse.ok) throw new Error("Failed to load cash sales customer");
        const cashCustomers = await cashCustomerResponse.json();
        // The list is every customer at the place — pick Cash Sales by
        // name, never [0] (the cash collection would credit a real
        // customer's ledger).
        const cashCustomer = (Array.isArray(cashCustomers) ? cashCustomers : [])
          .find((c: any) => c.name === "Cash Sales" || c.englishName === "Cash Sales");

        if (cashCustomer) {
          customerId = cashCustomer.id;
        } else {
          // Create a new Cash Sales customer
          const newCustomerResponse = await fetch("/api/customers", {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: "Cash Sales",
              englishName: "Cash Sales",
              placeId: selectedPlace?.id,
              mobile: "",
              creditLimit: "0",
              openingBalance: "0",
            }),
          });
          const newCustomer = await newCustomerResponse.json();
          customerId = newCustomer.id;
        }
      }

      if (!billAttemptKeyRef.current) billAttemptKeyRef.current = newIdempotencyKey();
      const attemptKey = billAttemptKeyRef.current;

      // ONE bill number for the whole cart, generated up front. Without it
      // the server allocates a fresh number per line and a 2-item bill saves
      // as two bills. Reused verbatim if this save is retried.
      let billNo = billAttemptBillNoRef.current?.attemptKey === attemptKey
        ? billAttemptBillNoRef.current.billNo
        : null;
      if (!billNo) {
        const billNoRes = await fetch("/api/sales/generate-bill-no", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        if (!billNoRes.ok) {
          throw new Error((await billNoRes.text()) || `Failed to generate bill number (${billNoRes.status})`);
        }
        billNo = (await billNoRes.json()).billNo as string;
        billAttemptBillNoRef.current = { attemptKey, billNo };
      }

      const salesPromises = billItems.map((item, index) => {
        const saleData = {
          billNo,
          // Suppress per-line WhatsApp; one confirmation for the full bill
          // is sent below after every line is saved.
          deferWhatsApp: true,
          customerId: customerId!,
          partyId: item.partyId ?? selectedParty!.id,
          productId: item.productId,
          voucherId: item.voucherId, // Include voucher ID
          quantity: item.quantity.toString(),
          price: item.price.toString(),
          total: item.total.toString(),
          saleDate: new Date(),
        };

        return fetch("/api/sales", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json", "Idempotency-Key": `${attemptKey}-${index}` },
          body: JSON.stringify(saleData),
        }).then(async (res) => {
          if (!res.ok) throw new Error((await res.text()) || `Sale failed (${res.status})`);
          return res.json();
        });
      });

      const sales = await Promise.all(salesPromises);

      // Cash sale = money already received. Without a collection the
      // "Cash Sales" customer balance grows forever and today's
      // collections miss the cash. Record the full bill total (server
      // totals, not cart math) as a cash collection; the attempt key
      // makes a retry after a failure here reuse the same collection
      // instead of duplicating it (sales above are idempotent too).
      if (isCashSale) {
        const cashTotal = Math.round(
          sales.reduce((sum: number, row: any) => sum + (parseFloat(row.total) || 0), 0) * 100) / 100;
        if (cashTotal > 0) {
          const collRes = await fetch("/api/collections", {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json", "Idempotency-Key": `${attemptKey}-collection` },
            body: JSON.stringify({
              customerId: customerId!,
              placeId: selectedPlace?.id ?? null,
              amount: String(cashTotal),
              paymentType: "cash",
              collectionDate: new Date(),
              notes: `Cash sale ${billNo}`,
            }),
          });
          if (!collRes.ok) {
            throw new Error(
              `Bill ${billNo} saved, but cash collection failed (${collRes.status}). Tap Save again — it will not duplicate the bill.`);
          }
        }
      }

      // Single WhatsApp confirmation for the complete bill. Awaited so the
      // send finishes inside this request on serverless, but best-effort:
      // a WhatsApp failure never unsaves or blocks the bill/print modal.
      let whatsAppError: string | null = null;
      if (selectedCustomer?.mobile) {
        setWhatsAppSending(true);
        try {
          whatsAppError = await sendBillWhatsAppConfirmation(billNo);
        } finally {
          setWhatsAppSending(false);
        }
      }
      return { sales, billNo, whatsAppError };
    },
    onSuccess: ({ billNo, whatsAppError }) => {
      billAttemptKeyRef.current = null; // next bill is a new attempt
      billAttemptBillNoRef.current = null;
      // Single bill number shared by every line — print modal shows this.
      setLastBillNo(billNo);

      toast({
        title: t("Success", "வெற்றி"),
        description: t("Bill saved successfully", "பில் வெற்றிகரமாக சேமிக்கப்பட்டது"),
      });
      if (whatsAppError) {
        toast({
          title: t("Bill saved — WhatsApp not sent", "பில் சேமிக்கப்பட்டது — WhatsApp அனுப்பப்படவில்லை"),
          description: whatsAppError,
          variant: "destructive",
        });
      }
      
      queryClient.invalidateQueries({ queryKey: ["/api/sales"] });
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
      queryClient.invalidateQueries({ queryKey: ["/api/collections"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/summary"] });
      
      // Show bill preview after successful save - don't clear immediately
      setShowPrintModal(true);
    },
    onError: (error: Error) => {
      toast({
        title: t("Error", "பிழை"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const addProduct = (product: Product) => {
    // Find the FIRST available active voucher for this product and party
    const productVoucherInfo = availableVoucherProducts.find(item => item.product.id === product.id);
    
    if (!productVoucherInfo) {
      toast({
        title: t("Error", "பிழை"),
        description: t("No active voucher available for this product", "இந்த தயாரிப்பிற்கு செயலில் உள்ள வௌச்சர் இல்லை"),
        variant: "destructive",
      });
      return;
    }
    
    const voucher = productVoucherInfo.voucher;
    
    // Check if there's already an item from the same voucher
    const existingItem = billItems.find(item => 
      item.productId === product.id && 
      item.voucherId === voucher.id
    );
    
    if (existingItem) {
      updateQuantity(product.id, existingItem.quantity + 1, voucher.id);
    } else {
      const newItem: BillItem = {
        productId: product.id,
        product,
        quantity: 1,
        price: parseFloat(product.price),
        total: parseFloat(product.price),
        voucherId: voucher.id,
        partyId: selectedParty?.id,
        partyName: selectedParty?.name,
      };
      setBillItems([...billItems, newItem]);
    }
  };

  const addProductWithQuantity = (product: Product, quantity: number) => {
    // Find the FIRST available active voucher for this product and party
    const productVoucherInfo = availableVoucherProducts.find(item => item.product.id === product.id);
    
    if (!productVoucherInfo) {
      toast({
        title: t("Error", "பிழை"),
        description: t("No active voucher available for this product", "இந்த தயாரிப்பிற்கு செயலில் உள்ள வௌச்சர் இல்லை"),
        variant: "destructive",
      });
      return;
    }
    
    const voucher = productVoucherInfo.voucher;
    
    // Check if there's already an item from the same voucher
    const existingItem = billItems.find(item => 
      item.productId === product.id && 
      item.voucherId === voucher.id
    );
    
    if (existingItem) {
      updateQuantity(product.id, existingItem.quantity + quantity, voucher.id);
    } else {
      const newItem: BillItem = {
        productId: product.id,
        product,
        quantity: quantity,
        price: parseFloat(product.price),
        total: parseFloat(product.price) * quantity,
        voucherId: voucher.id,
        partyId: selectedParty?.id,
        partyName: selectedParty?.name,
      };
      setBillItems([...billItems, newItem]);
    }
  };

  const updateQuantity = (productId: number, quantity: number, voucherId?: number) => {
    setBillItems(items =>
      items.map(item =>
        item.productId === productId && item.voucherId === voucherId
          ? { ...item, quantity, total: quantity * item.price }
          : item
      )
    );
  };

  const updatePrice = (productId: number, price: number, voucherId?: number) => {
    setBillItems(items =>
      items.map(item =>
        item.productId === productId && item.voucherId === voucherId
          ? { ...item, price, total: item.quantity * price }
          : item
      )
    );
  };

  const removeItem = (productId: number, voucherId?: number) => {
    setBillItems(items => items.filter(item => 
      !(item.productId === productId && item.voucherId === voucherId)
    ));
  };

  const clearBill = () => {
    setBillItems([]);
    setSelectedPlace(null);
    setSelectedCustomer(null);
    setSelectedParty(null);
    setIsCashSale(false);
    setCurrentStep(1);
    setPlaceSearchTerm("");
    setCustomerSearchTerm("");
    setProductSearchTerm("");
    billAttemptKeyRef.current = null;
    billAttemptBillNoRef.current = null;
  };

  // Filter places by search term
  const getFilteredPlaces = () => {
    if (!placeSearchTerm) return places;
    
    const searchTermLower = placeSearchTerm.toLowerCase();
    return places.filter(place => {
      const tamilName = (place.tamilName || "").toLowerCase();
      const englishName = (place.englishName || "").toLowerCase();
      return tamilName.includes(searchTermLower) || englishName.includes(searchTermLower);
    });
  };

  // Get customer activity score (based on recent sales)
  const getCustomerActivityScore = (customerId: number) => {
    const customerSales = sales.filter(sale => sale.customerId === customerId);
    if (customerSales.length === 0) return 0;

    // Sort sales by date (most recent first)
    const sortedSales = [...customerSales].sort((a, b) => 
      new Date(b.saleDate).getTime() - new Date(a.saleDate).getTime()
    );

    // Calculate score: recent sales count more than older ones
    let score = 0;
    const now = new Date().getTime();
    sortedSales.forEach((sale, index) => {
      const daysAgo = (now - new Date(sale.saleDate).getTime()) / (1000 * 60 * 60 * 24);
      // Recent sales (last 7 days) get 10 points, declining over time
      const recencyBonus = Math.max(0, 10 - (daysAgo / 7));
      // Frequency: each sale adds 1 point
      score += recencyBonus + 1;
    });

    return score;
  };

  // Filter and sort customers by search term and recent activity
  const getFilteredAndSortedCustomers = () => {
    let filtered = customers;

    // Apply search filter
    if (customerSearchTerm) {
      const searchTermLower = customerSearchTerm.toLowerCase();
      filtered = customers.filter(customer => {
        const customerName = (customer.name || "").toLowerCase();
        const englishName = (customer.englishName || "").toLowerCase();
        return customerName.includes(searchTermLower) || englishName.includes(searchTermLower);
      });
    }

    // Sort by activity score (highest first), then by name
    return filtered.sort((a, b) => {
      const scoreA = getCustomerActivityScore(a.id);
      const scoreB = getCustomerActivityScore(b.id);
      
      if (scoreB !== scoreA) {
        return scoreB - scoreA; // Higher activity score first
      }
      
      // If same activity, sort alphabetically
      const nameA = a.name || a.englishName || '';
      const nameB = b.name || b.englishName || '';
      return nameA.localeCompare(nameB);
    });
  };

  const handlePlaceSelect = (place: Place) => {
    setIsCashSale(false);
    setSelectedPlace(place);
    setSelectedCustomer(null);
    setSelectedParty(null);
    setBillItems([]);
    setCustomerSearchTerm(""); // Clear customer search when changing place
    setCurrentStep(2);
  };

  const handleCashSales = async () => {
    // Use selected place or first available place
    let targetPlace = selectedPlace;
    
    if (!targetPlace && places.length > 0) {
      targetPlace = places[0];
    }
    
    if (!targetPlace) {
      toast({
        title: t("Error", "பிழை"),
        description: t("No place available", "இடம் கிடைக்கவில்லை"),
        variant: "destructive",
      });
      return;
    }

    // Set place
    setSelectedPlace(targetPlace);
    setIsCashSale(true);

    // Find or create Cash Sales customer for the selected place
    try {
      const response = await fetch(`/api/customers?placeId=${targetPlace.id}`, { credentials: "include" });
      const customers = await response.json();
      
      let cashCustomer = customers.find((c: CustomerWithBalance) => 
        c.name === "Cash Sales" || c.englishName === "Cash Sales"
      );

      if (!cashCustomer) {
        // Create Cash Sales customer
        const createResponse = await fetch("/api/customers", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "Cash Sales",
            englishName: "Cash Sales",
            placeId: targetPlace.id,
            mobile: "",
            creditLimit: "0",
            openingBalance: "0",
          }),
        });
        cashCustomer = await createResponse.json();
      }

      setSelectedCustomer(cashCustomer);
      setSelectedParty(null);
      setBillItems([]);
      setCurrentStep(3); // Go directly to party selection
      
      toast({
        title: t("Cash Sales Mode", "பண விற்பனை முறை"),
        description: t("Ready for party selection", "கட்சி தேர்வுக்கு தயார்"),
      });
    } catch (error) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Failed to setup cash sales", "பண விற்பனையை அமைக்க முடியவில்லை"),
        variant: "destructive",
      });
    }
  };

  const handleCustomerSelect = (customer: CustomerWithBalance) => {
    // A named customer is a credit sale unless Cash Sales was tapped —
    // never auto-collect their bill in full.
    setIsCashSale(false);
    setSelectedCustomer(customer);
    setSelectedParty(null);
    setBillItems([]);
    setCurrentStep(3);
  };

  const handlePartySelect = (party: Party) => {
    // Keep the cart: one customer bill can hold items from several
    // suppliers; each line remembers its own party/voucher.
    setSelectedParty(party);
    setCurrentStep(4);
  };

  const changeItemParty = (item: BillItem, partyId: number) => {
    const party = allParties.find((p) => p.id === partyId);
    const voucher = purchaseVouchers.find((v: any) =>
      v.partyId === partyId && v.productId === item.productId && v.isActive);
    if (!party || !voucher) {
      toast({ title: t("Error", "பிழை"),
        description: t("That supplier has no active stock of this item", "அந்த சப்ளையரிடம் இந்த பொருள் இருப்பு இல்லை"),
        variant: "destructive" });
      return;
    }
    setBillItems((items) => items.map((i) =>
      i.productId === item.productId && i.voucherId === item.voucherId
        ? { ...i, partyId: party.id, partyName: party.name, voucherId: voucher.id }
        : i));
  };

  const getTotalAmount = () => {
    return billItems.reduce((sum, item) => sum + item.total, 0);
  };

  return (
    <div className="ent-card mb-6 p-3 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="ent-page-title">{t("Point of Sale", "விற்பனை பில்லிங்")}</h2>
        <span className="ent-chip-info">{t("Tile POS — tap to add", "டைல் POS — தட்டி சேர்")}</span>
      </div>
      {/* Step progress: tap a completed step to go back */}
      <ol className="mb-4 grid grid-cols-4 gap-1.5 sm:mb-5" aria-label="POS steps">
        {[t("Place", "இடம்"), t("Customer", "வாடிக்கையாளர்"), t("Party", "கட்சி"), t("Products", "பொருட்கள்")].map((label, i) => {
          const step = (i + 1) as 1 | 2 | 3 | 4;
          const state = step === currentStep ? "bg-teal-600 text-white" : step < currentStep ? "bg-teal-100 text-teal-800" : "bg-slate-100 text-slate-500";
          return (
            <li key={label}>
              <button type="button" disabled={step > currentStep} onClick={() => setCurrentStep(step)}
                aria-current={step === currentStep ? "step" : undefined}
                className={`min-h-[44px] w-full truncate rounded-xl px-1 text-[11px] font-bold sm:text-sm ${state}`}>
                {step}. {label}
              </button>
            </li>
          );
        })}
      </ol>

      {/* Current Step Display */}
      <div className="mb-6">
        <div className="flex items-center justify-between">
          <h3 className="text-lg sm:text-xl font-bold" style={{ color: "#0B1F3A" }}>
            {currentStep === 1 && t("Select a Place", "இடம் தேர்வு செய்யவும்")}
            {currentStep === 2 && t("Select a Customer", "வாடிக்கையாளர் தேர்வு செய்யவும்")}
            {currentStep === 3 && t("Select a Party", "கட்சி தேர்வு செய்யவும்")}
            {currentStep === 4 && t("Select Products", "தயாரிப்பு தேர்வு செய்யவும்")}
          </h3>
          <div className="flex space-x-2">
            {selectedPlace && (
              <span className="bg-green-100 text-green-800 px-2 py-1 rounded text-sm">
                {selectedPlace.tamilName}
              </span>
            )}
            {isCashSale && currentStep >= 3 && (
              <span className="bg-emerald-100 text-emerald-800 px-2 py-1 rounded text-sm">
                {t("Cash Sales", "பண விற்பனை")}
              </span>
            )}
            {selectedCustomer && !isCashSale && (
              <span className="bg-blue-100 text-blue-800 px-2 py-1 rounded text-sm">
                {selectedCustomer.name}
              </span>
            )}
            {selectedParty && (
              <span className="bg-orange-100 text-orange-800 px-2 py-1 rounded text-sm">
                {selectedParty.name}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Place Selection */}
      {currentStep === 1 && (
        <>
          {/* Search and Cash Sales Button */}
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                value={placeSearchTerm}
                onChange={(e) => setPlaceSearchTerm(e.target.value)}
                placeholder={t("Search place by name...", "பெயரின் மூலம் இடத்தைத் தேடுங்கள்...")}
                className="pl-10"
              />
            </div>
            <button
              onClick={handleCashSales}
              className="touch-48 rounded-xl bg-teal-600 px-6 py-3 font-bold text-base text-white shadow-md transition-all hover:bg-teal-700 active:scale-95 whitespace-nowrap"
              data-testid="button-cash-sales"
            >
              {t("Cash Sales", "பண விற்பனை")}
            </button>
          </div>
          
          {places.length === 0 && (
            <div className="ent-empty mb-6">
              <MapPin className="h-7 w-7" aria-hidden />
              {t("No places yet — add your places in Masters, then they appear here as tiles.", "இன்னும் இடங்கள் இல்லை — Masters-இல் உங்கள் இடங்களைச் சேருங்கள்.")}
            </div>
          )}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4 mb-6">
            {getFilteredPlaces().map((place, index) => {
            return (
              <div key={place.id} className="flex">
                <button
                  onClick={() => handlePlaceSelect(place)}
                  className="pos-tile min-h-[104px] items-center justify-center text-center sm:min-h-[112px]"
                  style={tileStyle(`place-${place.id}-${place.englishName}`)}
                  data-testid={`button-select-place-${place.id}`}
                >
                  <div className="max-w-full text-lg font-extrabold leading-snug [overflow-wrap:anywhere] md:text-xl">
                    {place.tamilName}
                  </div>
                  {place.englishName && place.englishName !== place.tamilName && (
                    <div className="pos-tile-sub max-w-full truncate">{place.englishName}</div>
                  )}
                </button>
              </div>
            );
          })}
          </div>
        </>
      )}

      {/* Customer Selection */}
      {currentStep === 2 && (
        <>
          {/* Customer Search */}
          <div className="mb-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                value={customerSearchTerm}
                onChange={(e) => setCustomerSearchTerm(e.target.value)}
                placeholder={t("Search customer by name...", "பெயரின் மூலம் வாடிக்கையாளரைத் தேடுங்கள்...")}
                className="pl-10"
              />
            </div>
          </div>
          
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4 mb-6">
            {getFilteredAndSortedCustomers().map((customer, index) => {
            return (
              <div key={customer.id} className="flex">
                <button
                  onClick={() => handleCustomerSelect(customer)}
                  className="pos-tile min-h-[104px] sm:min-h-[112px]"
                  style={tileStyle(`customer-${customer.id}-${customer.englishName || customer.name}`)}
                  data-testid={`button-select-customer-${customer.id}`}
                >
                  <div className="text-center flex-1 flex flex-col items-center justify-center gap-0.5 min-w-0">
                    <div className="max-w-full text-lg font-extrabold leading-snug [overflow-wrap:anywhere] md:text-xl">{customer.name}</div>
                    {customer.englishName && customer.englishName !== customer.name && (
                      <div className="pos-tile-sub max-w-full truncate">{customer.englishName}</div>
                    )}
                  </div>
                  <div className="flex justify-center">
                    <span className="pos-tile-balance">
                      {t("Balance:", "நிலுவை:")} ₹{customer.currentBalance || "0"}
                    </span>
                  </div>
                </button>
              </div>
            );
          })}
          {getFilteredAndSortedCustomers().length === 0 && (
            <div className="col-span-full text-center py-8 text-gray-500">
              {t("No customers found", "வாடிக்கையாளர்கள் கிடைக்கவில்லை")}
            </div>
          )}
        </div>
        </>
      )}

      {/* Party Selection */}
      {currentStep === 3 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 md:gap-4 mb-6">
          {availableParties.map((party, index) => {
            return (
              <button
                key={party.id}
                onClick={() => handlePartySelect(party)}
                className="pos-tile items-center justify-center text-center min-h-[104px]"
                style={tileStyle(`party-${party.id}-${party.name}`)}
                data-testid={`button-select-party-${party.id}`}
              >
                <div className="max-w-full text-lg font-extrabold leading-snug [overflow-wrap:anywhere] md:text-xl">
                  {party.name}
                </div>
                {(party as any).englishName && (party as any).englishName !== party.name && (
                  <div className="pos-tile-sub max-w-full truncate">{(party as any).englishName}</div>
                )}
              </button>
            );
          })}
          {availableParties.length === 0 && (
            <div className="col-span-full text-center py-8 text-gray-500">
              {t("No parties with purchased items", "வாங்கிய பொருட்கள் உள்ள கட்சிகள் இல்லை")}
            </div>
          )}
        </div>
      )}

      {/* Product Selection + Cart: tile grid left, sticky bill panel right (desktop);
          cart stacks below tiles with a sticky total bar on mobile. */}
      {currentStep === 4 && (
        <div className="mb-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
          <div>
            <div className="relative mb-3">
              <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
              <Input value={productSearchTerm} onChange={(e) => setProductSearchTerm(e.target.value)}
                placeholder={t(`Search ${productName} by name (English / Tamil)…`, `${productName} பெயரால் தேடுங்கள்…`)}
                className="touch-48 pl-11 text-base" aria-label={t("Search products", "பொருட்களைத் தேடு")} />
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {availableProducts
                .filter((product) => {
                  const q = productSearchTerm.trim().toLowerCase();
                  return !q || productMatchesQuery(product, q);
                })
                .map((product) => {
                  const inCart = billItems.filter((i) => i.productId === product.id)
                    .reduce((sum, i) => sum + i.quantity, 0);
                  return (
                    <div key={product.id} role="button" tabIndex={0}
                      aria-label={`${product.englishName} ${product.tamilName}`}
                      className={`pos-tile ${inCart > 0 ? "pos-tile-selected" : ""}`}
                      style={tileStyle(`product-${product.id}-${product.englishName}`)}
                      onClick={() => addProduct(product)}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); addProduct(product); } }}
                      data-testid={`button-select-product-${product.id}`}>
                      {inCart > 0 && <span className="pos-tile-badge" aria-label={`In cart: ${inCart}`}><Check className="inline h-3.5 w-3.5" /> {inCart}</span>}
                      <div className="flex items-start gap-2.5">
                        <span className="pos-tile-initial" aria-hidden><Package className="h-6 w-6" /></span>
                        <span className="min-w-0">
                          <span className="block text-lg font-extrabold leading-tight [overflow-wrap:anywhere]">{product.tamilName}</span>
                          <span className="pos-tile-sub block truncate">{product.englishName}</span>
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="pos-tile-chip">● {t("Available", "கிடைக்கும்")}</span>
                        <span className="text-xs font-bold text-white/90">/ {product.unit || "kg"}</span>
                      </div>
                      <div className="flex items-center gap-1 rounded-xl bg-white p-1" onClick={(e) => e.stopPropagation()}>
                        <span className="pl-1.5 font-extrabold text-teal-700" style={{ textShadow: "none" }}>₹</span>
                        <Input type="text" inputMode="numeric" pattern="[0-9]*"
                          defaultValue={Math.floor(parseFloat(product.price))}
                          aria-label={`${product.englishName} price`}
                          className="touch-48 h-12 w-full border-0 bg-white text-lg font-extrabold text-center tabular-nums shadow-none" style={{ color: "#0B1F3A", textShadow: "none" }}
                          onClick={(e) => (e.target as HTMLInputElement).select()}
                          onBlur={(e) => {
                            const value = e.target.value.replace(/[^0-9]/g, '');
                            const newPrice = parseInt(value) || Math.floor(parseFloat(product.price));
                            e.target.value = newPrice.toString();
                            product.price = newPrice.toString();
                            billItems.filter((i) => i.productId === product.id)
                              .forEach((i) => updatePrice(i.productId, newPrice, i.voucherId));
                          }}
                          onChange={(e) => { e.target.value = e.target.value.replace(/[^0-9]/g, ''); }}
                          data-testid={`input-price-${product.id}`} />
                      </div>
                    </div>
                  );
                })}
              {availableProducts.length === 0 && (
                <div className="ent-empty col-span-full">
                  {selectedParty
                    ? t("No products purchased from this party", "இந்த கட்சியிடமிருந்து வாங்கிய பொருட்கள் இல்லை")
                    : t("No purchased products available", "வாங்கிய பொருட்கள் இல்லை")}
                </div>
              )}
            </div>
          </div>

          {/* Cart / bill panel */}
          <aside className="pos-cart p-4 lg:sticky lg:top-4" aria-label={t("Bill items", "பில் பொருட்கள்")}>
            <h4 className="mb-1 text-base font-extrabold" style={{ color: "#0B1F3A" }}>
              {t("Bill Items", "பில் பொருட்கள்")}
              {billItems.length > 0 && <span className="ent-chip-info ml-2">{billItems.length}</span>}
            </h4>
            {selectedCustomer && (
              <p className="mb-3 truncate text-sm text-slate-500">
                {isCashSale ? t("Cash Sales", "பண விற்பனை") : selectedCustomer.name}
                {selectedParty ? ` · ${selectedParty.name}` : ""}
              </p>
            )}
            {billItems.length === 0 ? (
              <div className="ent-empty py-8">
                <ShoppingBasket className="h-7 w-7" aria-hidden />
                {t(`Tap a ${productName} tile to add it to the bill`, `பில்லில் சேர்க்க ${productName} டைலைத் தட்டுங்கள்`)}
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  {billItems.map((item) => (
                    <div key={`${item.productId}-${item.voucherId}`} className="rounded-xl border bg-slate-50/60 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-bold">{item.product.tamilName}</div>
                          <div className="truncate text-sm text-slate-500">{item.product.englishName}</div>
                          <select aria-label={t("Supplier", "சப்ளையர்")}
                            className="mt-1 h-9 w-full min-w-0 rounded-md border border-slate-300 bg-white px-1.5 text-sm"
                            value={item.partyId ?? selectedParty?.id ?? ""}
                            onChange={(e) => changeItemParty(item, parseInt(e.target.value))}>
                            {availableParties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                          </select>
                        </div>
                        <Button variant="ghost" onClick={() => removeItem(item.productId, item.voucherId)}
                          className="touch-48 -mr-2 -mt-2 shrink-0 text-red-500 hover:text-red-700"
                          aria-label={t("Remove item", "பொருளை நீக்கு")} data-testid={`button-remove-${item.productId}`}>
                          <Trash2 className="h-5 w-5" />
                        </Button>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <label className="text-sm font-medium text-slate-500">{t("Qty", "அளவு")}</label>
                        <Input type="text" inputMode="decimal" pattern="[0-9]*\.?[0-9]*"
                          value={item.quantity || ''} aria-label={`${item.product.englishName} quantity`}
                          onClick={(e) => (e.target as HTMLInputElement).select()}
                          onChange={(e) => {
                            const value = e.target.value.replace(/[^0-9.]/g, '');
                            updateQuantity(item.productId, parseFloat(value) || 0, item.voucherId);
                          }}
                          onBlur={(e) => {
                            const value = parseFloat(e.target.value);
                            if (!value || value <= 0) updateQuantity(item.productId, 0.01, item.voucherId);
                          }}
                          className="touch-48 h-12 w-24 text-xl font-extrabold text-center tabular-nums"
                          placeholder="0" data-testid={`input-quantity-${item.productId}`} />
                        <span className="text-sm text-slate-500">{item.product.unit || t("kg", "கிலோ")}</span>
                        <span className="ml-auto text-sm tabular-nums text-slate-600">
                          ₹{item.price} × {item.quantity} = <span className="font-extrabold" style={{ color: "#0B1F3A" }}>{cleanINR(item.total)}</span>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                <Button type="button" variant="outline" className="mt-3 h-11 w-full"
                  onClick={() => setCurrentStep(3)}>
                  <Plus className="mr-1 h-4 w-4" />
                  {t("Add items from another supplier", "வேறு சப்ளையரிடமிருந்து பொருட்கள் சேர்")}
                </Button>
                <div className="mt-4 border-t pt-3">
                  <div className="mb-3 flex items-center justify-between text-lg font-extrabold tabular-nums">
                    <span>{t("Total:", "மொத்தம்:")}</span>
                    <span style={{ color: "#0B1F3A" }}>{cleanINR(getTotalAmount())}</span>
                  </div>
                  <div className="flex gap-2">
                    <Button onClick={() => saveBillMutation.mutate()}
                      disabled={saveBillMutation.isPending || billItems.length === 0}
                      className="touch-48 h-14 flex-1 bg-teal-600 text-base font-bold text-white hover:bg-teal-700" size="lg">
                      <Save className="mr-2 h-5 w-5" />
                      {whatsAppSending
                        ? t("Sending WhatsApp…", "WhatsApp அனுப்புகிறது…")
                        : saveBillMutation.isPending ? t("Saving…", "சேமிக்கிறது…") : t("Save Bill", "பில் சேமி")}
                    </Button>
                    <Button variant="secondary" onClick={() => setShowPrintModal(true)}
                      disabled={billItems.length === 0} className="touch-48 h-14 w-14" size="lg"
                      aria-label={t("Print bill", "பில் அச்சிடு")}>
                      <Printer className="h-5 w-5" />
                    </Button>
                  </div>
                </div>
              </>
            )}
          </aside>
        </div>
      )}

      {/* Mobile sticky total bar */}
      {currentStep === 4 && billItems.length > 0 && (
        <div className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-30 -mx-3 mb-3 flex items-center gap-3 border-t bg-white/95 px-4 pb-[calc(0.625rem+env(safe-area-inset-bottom))] pt-2.5 shadow-[0_-4px_16px_rgba(11,31,58,0.12)] backdrop-blur lg:hidden">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-slate-500">{billItems.length} {t("items", "பொருட்கள்")}</div>
            <div className="truncate text-lg font-extrabold tabular-nums" style={{ color: "#0B1F3A" }}>{cleanINR(getTotalAmount())}</div>
          </div>
          <Button onClick={() => saveBillMutation.mutate()} disabled={saveBillMutation.isPending}
            className="touch-48 h-12 bg-teal-600 px-6 font-bold text-white hover:bg-teal-700">
            {whatsAppSending
              ? t("Sending WhatsApp…", "WhatsApp அனுப்புகிறது…")
              : saveBillMutation.isPending ? t("Saving…", "சேமிக்கிறது…") : t("Save Bill", "பில் சேமி")}
          </Button>
        </div>
      )}

      {/* Navigation Buttons */}
      <div className="flex justify-between">
        <Button
          variant="outline" className="touch-48 px-5"
          onClick={() => {
            if (currentStep > 1) {
              setCurrentStep((prev) => (prev - 1) as 1 | 2 | 3 | 4);
            }
          }}
          disabled={currentStep === 1}
        >
          {t("Previous", "முந்தைய")}
        </Button>
        
        <Button
          variant="outline"
          onClick={clearBill}
          className="touch-48 px-5 text-red-600 hover:text-red-700"
        >
          <Trash2 className="h-4 w-4 mr-1" />
          {t("Clear All", "அனைத்தையும் அழி")}
        </Button>
      </div>

      {/* Print Modal */}
      {showPrintModal && (
        <BillTemplate
          isOpen={showPrintModal}
          onClose={() => {
            setShowPrintModal(false);
            // Clear bill only after closing print modal
            clearBill();
          }}
          billItems={billItems}
          customer={selectedCustomer || { id: 0, name: t("Cash Sales", "பண விற்பனை"), englishName: "Cash Sales" } as CustomerWithBalance}
          total={getTotalAmount()}
          billNo={lastBillNo || undefined}
        />
      )}
    </div>
  );
}
