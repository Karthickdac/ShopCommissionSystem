import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Plus, Trash2, Save, Printer } from "lucide-react";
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
    .reduce((unique, item) => {
      if (!unique.find(u => u.product.id === item.product.id)) {
        unique.push(item);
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

  const saveBillMutation = useMutation({
    mutationFn: async () => {
      if (!selectedCustomer || !selectedParty || billItems.length === 0) {
        throw new Error("Please complete all bill details");
      }

      const salesPromises = billItems.map((item) => {
        const saleData = {
          customerId: selectedCustomer.id,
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
      updateQuantity(product.id, existingItem.quantity + 1, voucher.id);
    } else {
      const newItem: BillItem = {
        productId: product.id,
        product,
        quantity: 1,
        price: parseFloat(product.price),
        total: parseFloat(product.price),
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
    setCurrentStep(1);
  };

  const handlePlaceSelect = (place: Place) => {
    setSelectedPlace(place);
    setSelectedCustomer(null);
    setSelectedParty(null);
    setBillItems([]);
    setCurrentStep(2);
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
            {selectedCustomer && (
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
        <div className="grid grid-cols-4 gap-4 mb-6">
          {places.map((place, index) => {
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
                  className={`${colorClass} text-white border-2 border-transparent rounded-xl p-4 w-full h-24 transition-all duration-300 text-center shadow-lg hover:shadow-xl transform hover:-translate-y-1 flex items-center justify-center`}
                >
                  <div className="text-base font-bold text-white break-words leading-tight px-1" style={{ wordWrap: 'break-word', overflowWrap: 'break-word' }}>
                    {t(place.englishName, place.tamilName)}
                  </div>
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Customer Selection */}
      {currentStep === 2 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 mb-6">
          {customers.map((customer, index) => {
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
                  className={`${colorClass} text-white border-2 border-transparent rounded-xl p-4 w-full h-20 transition-all duration-300 shadow-lg hover:shadow-xl transform hover:-translate-y-1 flex flex-col justify-between`}
                >
                  <div className="text-center">
                    <div className="text-lg font-bold text-white break-words leading-tight px-1" style={{ wordWrap: 'break-word', overflowWrap: 'break-word' }}>{customer.name}</div>
                  </div>
                  <div className="text-xs text-white/90 text-center">
                    {t("Balance:", "நிலுவை:")} ₹{customer.currentBalance || "0"}
                  </div>
                </button>
              </div>
            );
          })}
          {customers.length === 0 && (
            <div className="col-span-full text-center py-8 text-gray-500">
              {t("No customers found for this place", "இந்த இடத்தில் வாடிக்கையாளர்கள் இல்லை")}
            </div>
          )}
        </div>
      )}

      {/* Party Selection */}
      {currentStep === 3 && (
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-4 mb-6">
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
                className={`${colorClass} text-white border-2 border-transparent rounded-xl p-4 min-h-[80px] transition-all duration-300 text-center shadow-lg hover:shadow-xl transform hover:-translate-y-1`}
              >
                <div className="text-xl font-bold text-white break-words leading-tight px-1" style={{ wordWrap: 'break-word', overflowWrap: 'break-word' }}>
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
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 mb-6">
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
                className={`${colorClass} text-white rounded-xl p-4 h-40 shadow-lg flex flex-col justify-between transition-all duration-300`}
              >
                <div className="text-center flex-1 flex items-center justify-center">
                  <div className="text-lg font-bold text-white leading-tight line-clamp-2">
                    {product.tamilName}
                  </div>
                </div>
                
                <div className="space-y-2">
                  <div className="flex items-center justify-center space-x-1">
                    <span className="text-sm text-white/80">₹</span>
                    <Input
                      type="number"
                      defaultValue={product.price}
                      className="w-20 h-7 text-sm text-center bg-white/20 border-white/30 text-white placeholder-white/60"
                      step="0.01"
                      min="1"
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => {
                        const newPrice = parseFloat(e.target.value) || parseFloat(product.price);
                        product.price = newPrice.toString();
                      }}
                    />
                  </div>
                  
                  <div className="flex items-center justify-center space-x-1">
                    <span className="text-sm text-white/80">{t("Qty:", "அளவு:")}</span>
                    <Input
                      type="number"
                      defaultValue="0"
                      className="w-16 h-7 text-sm text-center bg-white/20 border-white/30 text-white placeholder-white/60"
                      step="0.01"
                      min="0"
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => {
                        const quantity = parseFloat(e.target.value) || 0;
                        const input = e.target as HTMLInputElement;
                        input.setAttribute('data-quantity', quantity.toString());
                      }}
                    />
                    <Button
                      onClick={(e) => {
                        e.stopPropagation();
                        const qtyInput = e.currentTarget.parentElement?.querySelector('input[type="number"]:last-of-type') as HTMLInputElement;
                        const quantity = parseFloat(qtyInput?.getAttribute('data-quantity') || qtyInput?.value || '0');
                        if (quantity > 0) {
                          addProductWithQuantity(product, quantity);
                          qtyInput.value = '0';
                          qtyInput.removeAttribute('data-quantity');
                        }
                      }}
                      className="h-7 w-12 text-xs bg-white/20 hover:bg-white/30 border-white/30"
                      size="sm"
                    >
                      {t("Add", "சேர்")}
                    </Button>
                  </div>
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
              <div key={item.productId} className="bg-white border border-gray-200 rounded p-3">
                <div className="flex justify-between items-start">
                  <div className="flex-1">
                    <div className="font-medium text-sm">
                      {item.product.tamilName}
                    </div>
                    <div className="text-xs text-gray-600">
                      {item.product.englishName}
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => removeItem(item.productId)}
                    className="text-red-500 hover:text-red-700 ml-2"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <div className="flex justify-between items-center mt-2">
                  <div className="flex items-center space-x-2">
                    <div className="flex items-center border rounded">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => updateQuantity(item.productId, Math.max(1, item.quantity - 1))}
                        className="h-8 w-8 p-0"
                      >
                        -
                      </Button>
                      <Input
                        type="number"
                        value={item.quantity}
                        onChange={(e) =>
                          updateQuantity(item.productId, Math.max(0.01, parseFloat(e.target.value) || 1))
                        }
                        className="w-16 h-8 text-sm text-center border-0"
                        min="0.01"
                        step="0.01"
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                        className="h-8 w-8 p-0"
                      >
                        +
                      </Button>
                    </div>
                    <span className="text-xs text-gray-500">{item.product.unit}</span>
                  </div>
                  <div className="flex items-center space-x-2">
                    <span className="text-xs">₹</span>
                    <Input
                      type="number"
                      value={item.price}
                      onChange={(e) =>
                        updatePrice(item.productId, parseFloat(e.target.value) || 0)
                      }
                      className="w-20 h-8 text-sm"
                      min="1"
                    />
                    <span className="text-xs">/ {item.product.unit}</span>
                  </div>
                  <div className="font-medium text-sm">
                    ₹{item.total.toFixed(2)}
                  </div>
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
          customer={selectedCustomer}
          total={getTotalAmount()}
          billNo={lastBillNo || undefined}
        />
      )}
    </div>
  );
}
