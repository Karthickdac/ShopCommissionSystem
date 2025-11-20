import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Plus, Trash2, Save, Printer, Search } from "lucide-react";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { BillTemplate } from "./bill-template";
import type { Place, Customer, Party, Product, Sale, Purchase } from "@shared/schema";

interface BillItem {
  productId: number;
  product: Product;
  quantity: number;
  price: number;
  total: number;
  voucherId?: number; // Track which voucher this item comes from
}

export function POSSection() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [selectedPlace, setSelectedPlace] = useState<Place | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [selectedParty, setSelectedParty] = useState<Party | null>(null);
  const [billItems, setBillItems] = useState<BillItem[]>([]);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);
  const [lastBillNo, setLastBillNo] = useState<string | null>(null);
  const [isCashSale, setIsCashSale] = useState(false);
  const [placeSearchTerm, setPlaceSearchTerm] = useState("");
  const [customerSearchTerm, setCustomerSearchTerm] = useState("");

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

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: ["/api/customers", selectedPlace?.id],
    queryFn: async () => {
      if (!selectedPlace) return [];
      const response = await fetch(`/api/customers?placeId=${selectedPlace.id}`);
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
      
      if (!selectedParty || billItems.length === 0) {
        throw new Error("Please complete all bill details");
      }

      // For cash sales, find or create a "Cash Sales" customer for the selected place
      let customerId = selectedCustomer?.id;
      
      if (isCashSale && !selectedCustomer) {
        // Find existing "Cash Sales" customer for this place
        const cashCustomerResponse = await fetch(`/api/customers?placeId=${selectedPlace?.id}&name=Cash Sales`);
        const cashCustomers = await cashCustomerResponse.json();
        
        if (cashCustomers.length > 0) {
          customerId = cashCustomers[0].id;
        } else {
          // Create a new Cash Sales customer
          const newCustomerResponse = await fetch("/api/customers", {
            method: "POST",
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

      const salesPromises = billItems.map((item) => {
        const saleData = {
          customerId: customerId!,
          partyId: selectedParty.id,
          productId: item.productId,
          voucherId: item.voucherId, // Include voucher ID
          quantity: item.quantity.toString(),
          price: item.price.toString(),
          total: item.total.toString(),
          saleDate: new Date(),
        };

        return fetch("/api/sales", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(saleData),
        }).then(res => res.json());
      });

      return Promise.all(salesPromises);
    },
    onSuccess: (sales) => {
      // Capture the bill number from the first sale (all sales in the same bill will have the same billNo)
      if (sales && sales.length > 0 && sales[0].billNo) {
        setLastBillNo(sales[0].billNo);
      }
      
      toast({
        title: t("Success", "வெற்றி"),
        description: t("Bill saved successfully", "பில் வெற்றிகரமாக சேமிக்கப்பட்டது"),
      });
      
      queryClient.invalidateQueries({ queryKey: ["/api/sales"] });
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
      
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
      // Item already exists, don't add again - user can edit quantity in grid
      return;
    } else {
      const newItem: BillItem = {
        productId: product.id,
        product,
        quantity: 0,
        price: parseFloat(product.price),
        total: 0,
        voucherId: voucher.id,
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
    setSelectedPlace(place);
    setSelectedCustomer(null);
    setSelectedParty(null);
    setBillItems([]);
    setCustomerSearchTerm(""); // Clear customer search when changing place
    setCurrentStep(2);
  };

  const handleCashSales = async () => {
    // Find Dindigul place
    const dindigulPlace = places.find(p => 
      p.tamilName.toLowerCase().includes('dindigul') || 
      p.tamilName.toLowerCase().includes('திண்டுக்கல்')
    );
    
    if (!dindigulPlace) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Dindigul place not found", "திண்டுக்கல் இடம் கிடைக்கவில்லை"),
        variant: "destructive",
      });
      return;
    }

    // Set place
    setSelectedPlace(dindigulPlace);
    setIsCashSale(true);

    // Find or create Cash Sales customer for Dindigul
    try {
      const response = await fetch(`/api/customers?placeId=${dindigulPlace.id}`);
      const customers = await response.json();
      
      let cashCustomer = customers.find((c: Customer) => 
        c.name === "Cash Sales" || c.englishName === "Cash Sales"
      );

      if (!cashCustomer) {
        // Create Cash Sales customer
        const createResponse = await fetch("/api/customers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "Cash Sales",
            englishName: "Cash Sales",
            placeId: dindigulPlace.id,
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

  const handleCustomerSelect = (customer: Customer) => {
    setSelectedCustomer(customer);
    setSelectedParty(null);
    setBillItems([]);
    setCurrentStep(3);
  };

  const handlePartySelect = (party: Party) => {
    setSelectedParty(party);
    setBillItems([]);
    setCurrentStep(4);
  };

  const getTotalAmount = () => {
    return billItems.reduce((sum, item) => sum + item.total, 0);
  };

  return (
    <div className="bg-white rounded-lg shadow-md p-6 mb-6">
      <h2 className="text-2xl font-bold text-gray-800 mb-6">
        {t("Point of Sale", "விற்பனை பில்லிங்")}
      </h2>

      {/* Current Step Display */}
      <div className="mb-6">
        <div className="flex items-center justify-between">
          <h3 className="text-xl font-semibold text-blue-600">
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
              className="bg-gradient-to-br from-green-500 to-green-700 hover:from-green-600 hover:to-green-800 text-white rounded-xl px-6 py-3 font-bold text-base transition-all duration-300 shadow-lg hover:shadow-xl active:scale-95 touch-target whitespace-nowrap"
              data-testid="button-cash-sales"
            >
              {t("Cash Sales", "பண விற்பனை")}
            </button>
          </div>
          
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4 mb-6">
            {getFilteredPlaces().map((place, index) => {
            const colorClasses = [
              "bg-gradient-to-br from-blue-400 to-blue-600 hover:from-blue-500 hover:to-blue-700",
              "bg-gradient-to-br from-green-400 to-green-600 hover:from-green-500 hover:to-green-700", 
              "bg-gradient-to-br from-purple-400 to-purple-600 hover:from-purple-500 hover:to-purple-700",
              "bg-gradient-to-br from-orange-400 to-orange-600 hover:from-orange-500 hover:to-orange-700",
              "bg-gradient-to-br from-pink-400 to-pink-600 hover:from-pink-500 hover:to-pink-700",
              "bg-gradient-to-br from-teal-400 to-teal-600 hover:from-teal-500 hover:to-teal-700"
            ];
            const colorClass = colorClasses[index % colorClasses.length];
            
            return (
              <div key={place.id} className="flex">
                <button
                  onClick={() => handlePlaceSelect(place)}
                  className={`${colorClass} text-white border-2 border-transparent rounded-xl p-4 md:p-5 w-full h-28 md:h-24 transition-all duration-300 text-center shadow-lg hover:shadow-xl active:scale-95 flex items-center justify-center touch-target`}
                  data-testid={`button-select-place-${place.id}`}
                >
                  <div className="text-lg md:text-base font-bold text-white break-words leading-tight px-1" style={{ wordWrap: 'break-word', overflowWrap: 'break-word' }}>
                    {place.tamilName}
                  </div>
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
            const colorClasses = [
              "bg-gradient-to-br from-indigo-400 to-indigo-600 hover:from-indigo-500 hover:to-indigo-700",
              "bg-gradient-to-br from-emerald-400 to-emerald-600 hover:from-emerald-500 hover:to-emerald-700",
              "bg-gradient-to-br from-rose-400 to-rose-600 hover:from-rose-500 hover:to-rose-700",
              "bg-gradient-to-br from-amber-400 to-amber-600 hover:from-amber-500 hover:to-amber-700",
              "bg-gradient-to-br from-cyan-400 to-cyan-600 hover:from-cyan-500 hover:to-cyan-700"
            ];
            const colorClass = colorClasses[index % colorClasses.length];
            
            return (
              <div key={customer.id} className="flex">
                <button
                  onClick={() => handleCustomerSelect(customer)}
                  className={`${colorClass} text-white border-2 border-transparent rounded-xl p-4 md:p-3 w-full h-24 md:h-20 transition-all duration-300 shadow-lg hover:shadow-xl active:scale-95 flex flex-col justify-between touch-target`}
                  data-testid={`button-select-customer-${customer.id}`}
                >
                  <div className="text-center">
                    <div className="text-base md:text-sm font-bold text-white break-words leading-tight px-1" style={{ wordWrap: 'break-word', overflowWrap: 'break-word' }}>{customer.name}</div>
                  </div>
                  <div className="text-xs text-white/90 text-center">
                    {t("Balance:", "நிலுவை:")} ₹{customer.currentBalance || "0"}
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
            const colorClasses = [
              "bg-gradient-to-br from-violet-400 to-violet-600 hover:from-violet-500 hover:to-violet-700",
              "bg-gradient-to-br from-red-400 to-red-600 hover:from-red-500 hover:to-red-700",
              "bg-gradient-to-br from-blue-400 to-blue-600 hover:from-blue-500 hover:to-blue-700",
              "bg-gradient-to-br from-green-400 to-green-600 hover:from-green-500 hover:to-green-700",
              "bg-gradient-to-br from-yellow-400 to-yellow-600 hover:from-yellow-500 hover:to-yellow-700"
            ];
            const colorClass = colorClasses[index % colorClasses.length];
            
            return (
              <button
                key={party.id}
                onClick={() => handlePartySelect(party)}
                className={`${colorClass} text-white border-2 border-transparent rounded-xl p-4 min-h-[100px] md:min-h-[80px] transition-all duration-300 text-center shadow-lg hover:shadow-xl active:scale-95 touch-target`}
                data-testid={`button-select-party-${party.id}`}
              >
                <div className="text-lg md:text-base font-bold text-white break-words leading-tight px-1" style={{ wordWrap: 'break-word', overflowWrap: 'break-word' }}>
                  {party.name}
                </div>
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

      {/* Product Selection */}
      {currentStep === 4 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 md:gap-4 mb-6">
          {availableProducts.map((product, index) => {
            const colorClasses = [
              "bg-gradient-to-br from-emerald-400 to-emerald-600",
              "bg-gradient-to-br from-blue-400 to-blue-600",
              "bg-gradient-to-br from-purple-400 to-purple-600",
              "bg-gradient-to-br from-pink-400 to-pink-600",
              "bg-gradient-to-br from-indigo-400 to-indigo-600",
              "bg-gradient-to-br from-teal-400 to-teal-600",
              "bg-gradient-to-br from-orange-400 to-orange-600",
              "bg-gradient-to-br from-red-400 to-red-600"
            ];
            const colorClass = colorClasses[index % colorClasses.length];
            
            return (
              <div 
                key={product.id} 
                className={`${colorClass} text-white rounded-xl p-3 md:p-4 h-36 md:h-32 shadow-lg flex flex-col justify-between cursor-pointer hover:shadow-xl active:scale-95 transition-all duration-300 touch-target`}
                onClick={() => addProduct(product)}
                data-testid={`button-select-product-${product.id}`}
              >
                <div className="text-center flex-1 flex items-center justify-center">
                  <div className="text-base md:text-sm font-bold text-white leading-tight line-clamp-2">
                    {product.tamilName}
                  </div>
                </div>
                
                <div className="flex items-center justify-center space-x-1">
                  <span className="text-sm text-white/80">₹</span>
                  <Input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    defaultValue={Math.floor(parseFloat(product.price))}
                    className="w-20 h-10 md:h-9 text-lg md:text-base font-bold text-center bg-white/20 border-white/30 text-white placeholder-white/60"
                    onClick={(e) => {
                      e.stopPropagation();
                      (e.target as HTMLInputElement).select();
                    }}
                    onBlur={(e) => {
                      const value = e.target.value.replace(/[^0-9]/g, '');
                      const newPrice = parseInt(value) || Math.floor(parseFloat(product.price));
                      e.target.value = newPrice.toString();
                      product.price = newPrice.toString();
                    }}
                    onChange={(e) => {
                      e.target.value = e.target.value.replace(/[^0-9]/g, '');
                    }}
                    data-testid={`input-price-${product.id}`}
                  />
                </div>
              </div>
            );
          })}
          {availableProducts.length === 0 && (
            <div className="col-span-full text-center py-8 text-gray-500">
              {selectedParty 
                ? t("No products purchased from this party", "இந்த கட்சியிடமிருந்து வாங்கிய பொருட்கள் இல்லை")
                : t("No purchased products available", "வாங்கிய பொருட்கள் இல்லை")
              }
            </div>
          )}
        </div>
      )}

      {/* Bill Items (only show when products are selected) */}
      {currentStep === 4 && billItems.length > 0 && (
        <div className="bg-gray-50 rounded-lg p-4 mb-6">
          <h4 className="font-semibold text-gray-700 mb-3">
            {t("Bill Items", "பில் பொருட்கள்")}
          </h4>
          <div className="space-y-2 mb-4">
            {billItems.map((item) => (
              <div key={`${item.productId}-${item.voucherId}`} className="bg-white border border-gray-200 rounded p-3">
                <div className="flex justify-between items-center">
                  <div className="flex-1">
                    <div className="font-medium text-base">
                      {item.product.tamilName}
                    </div>
                    <div className="text-sm text-gray-600">
                      {item.product.englishName}
                    </div>
                  </div>
                  <div className="flex items-center space-x-2">
                    <span className="text-sm text-gray-500">{t("Qty", "அளவு")}</span>
                    <Input
                      type="text"
                      inputMode="decimal"
                      pattern="[0-9]*\.?[0-9]*"
                      value={item.quantity || ''}
                      onClick={(e) => {
                        (e.target as HTMLInputElement).select();
                      }}
                      onChange={(e) => {
                        const value = e.target.value.replace(/[^0-9.]/g, '');
                        const numValue = parseFloat(value) || 0;
                        updateQuantity(item.productId, numValue, item.voucherId);
                      }}
                      onBlur={(e) => {
                        const value = parseFloat(e.target.value);
                        if (!value || value <= 0) {
                          updateQuantity(item.productId, 0.01, item.voucherId);
                        }
                      }}
                      className="w-24 h-12 text-xl font-bold text-center"
                      placeholder="0"
                      data-testid={`input-quantity-${item.productId}`}
                    />
                    <span className="text-sm text-gray-500">{t("kg", "கிலோ")}</span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => removeItem(item.productId, item.voucherId)}
                    className="text-red-500 hover:text-red-700 ml-2"
                    data-testid={`button-remove-${item.productId}`}
                  >
                    <Trash2 className="h-5 w-5" />
                  </Button>
                </div>
                <div className="flex justify-end mt-2 text-sm text-gray-600">
                  ₹{item.price} × {item.quantity} {t("kg", "கிலோ")} = <span className="font-bold ml-1">₹{item.total.toFixed(2)}</span>
                </div>
              </div>
            ))}
          </div>
          
          {/* Total and Save */}
          <div className="border-t border-gray-200 pt-4">
            <div className="flex justify-between items-center text-lg font-bold mb-4">
              <span>{t("Total:", "மொத்தம்:")}</span>
              <span>₹{getTotalAmount().toFixed(2)}</span>
            </div>
            <div className="flex space-x-2">
              <Button
                onClick={() => saveBillMutation.mutate()}
                disabled={saveBillMutation.isPending || billItems.length === 0}
                className="flex-1 bg-green-600 hover:bg-green-700 text-white"
                size="lg"
              >
                <Save className="h-4 w-4 mr-2" />
                {t("Save Bill", "பில் சேமி")}
              </Button>
              <Button
                variant="secondary"
                onClick={() => setShowPrintModal(true)}
                disabled={billItems.length === 0}
                size="lg"
              >
                <Printer className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Navigation Buttons */}
      <div className="flex justify-between">
        <Button
          variant="outline"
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
          className="text-red-600 hover:text-red-700"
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
          customer={selectedCustomer || { id: 0, name: t("Cash Sales", "பண விற்பனை"), englishName: "Cash Sales" } as Customer}
          total={getTotalAmount()}
          billNo={lastBillNo || undefined}
        />
      )}
    </div>
  );
}
