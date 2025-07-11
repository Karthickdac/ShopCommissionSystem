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

  // Filter parties and products based on purchase history
  const availableParties = allParties.filter(party => 
    purchases.some(purchase => purchase.partyId === party.id)
  );

  const availableProducts = selectedParty 
    ? allProducts.filter(product => 
        purchases.some(purchase => 
          purchase.productId === product.id && 
          purchase.partyId === selectedParty.id
        )
      )
    : allProducts.filter(product => 
        purchases.some(purchase => purchase.productId === product.id)
      );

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
    onSuccess: () => {
      toast({
        title: t("Success", "வெற்றி"),
        description: t("Bill saved successfully", "பில் வெற்றிகரமாக சேமிக்கப்பட்டது"),
      });
      
      // Show bill preview after successful save
      setShowPrintModal(true);
      
      queryClient.invalidateQueries({ queryKey: ["/api/sales"] });
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
      
      // Reset form after delay
      setTimeout(() => {
        clearBill();
      }, 500);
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
    const existingItem = billItems.find(item => item.productId === product.id);
    
    if (existingItem) {
      updateQuantity(product.id, existingItem.quantity + 1);
    } else {
      const newItem: BillItem = {
        productId: product.id,
        product,
        quantity: 1,
        price: parseFloat(product.price),
        total: parseFloat(product.price),
      };
      setBillItems([...billItems, newItem]);
    }
  };

  const updateQuantity = (productId: number, quantity: number) => {
    setBillItems(items =>
      items.map(item =>
        item.productId === productId
          ? { ...item, quantity, total: quantity * item.price }
          : item
      )
    );
  };

  const updatePrice = (productId: number, price: number) => {
    setBillItems(items =>
      items.map(item =>
        item.productId === productId
          ? { ...item, price, total: item.quantity * price }
          : item
      )
    );
  };

  const removeItem = (productId: number) => {
    setBillItems(items => items.filter(item => item.productId !== productId));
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
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 mb-6">
          {places.map((place) => (
            <button
              key={place.id}
              onClick={() => handlePlaceSelect(place)}
              className="bg-white border-2 border-gray-200 rounded-lg p-4 min-h-[100px] hover:border-blue-500 hover:bg-blue-50 transition-all text-center shadow-sm"
            >
              <div className="font-medium text-gray-800">
                {place.tamilName}
              </div>
              <div className="text-sm text-gray-600 mt-1">
                {place.englishName}
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Customer Selection */}
      {currentStep === 2 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 mb-6">
          {customers.map((customer) => (
            <button
              key={customer.id}
              onClick={() => handleCustomerSelect(customer)}
              className="bg-white border-2 border-gray-200 rounded-lg p-4 min-h-[100px] hover:border-blue-500 hover:bg-blue-50 transition-all text-left shadow-sm"
            >
              <div className="font-medium text-gray-800">
                {customer.name}
              </div>
              <div className="text-sm text-gray-600 mt-1">
                {t("Mobile", "மொபைல்")}: {customer.mobile}
              </div>
              <div className="text-sm text-gray-600">
                {t("Balance", "பேலன்ஸ்")}: ₹{customer.currentBalance}
              </div>
            </button>
          ))}
          {customers.length === 0 && (
            <div className="col-span-full text-center py-8 text-gray-500">
              {t("No customers found for this place", "இந்த இடத்தில் வாடிக்கையாளர்கள் இல்லை")}
            </div>
          )}
        </div>
      )}

      {/* Party Selection */}
      {currentStep === 3 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 mb-6">
          {availableParties.map((party) => (
            <button
              key={party.id}
              onClick={() => handlePartySelect(party)}
              className="bg-white border-2 border-gray-200 rounded-lg p-4 min-h-[100px] hover:border-blue-500 hover:bg-blue-50 transition-all text-center shadow-sm"
            >
              <div className="font-medium text-gray-800">
                {party.name}
              </div>
              <div className="text-sm text-gray-600 mt-1">
                {party.mobile}
              </div>
            </button>
          ))}
          {availableParties.length === 0 && (
            <div className="col-span-full text-center py-8 text-gray-500">
              {t("No parties with purchased items", "வாங்கிய பொருட்கள் உள்ள கட்சிகள் இல்லை")}
            </div>
          )}
        </div>
      )}

      {/* Product Selection */}
      {currentStep === 4 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 mb-6">
          {availableProducts.map((product) => (
            <button
              key={product.id}
              onClick={() => addProduct(product)}
              className="bg-white border-2 border-gray-200 rounded-lg p-4 min-h-[120px] hover:border-blue-500 hover:bg-blue-50 transition-all text-center shadow-sm"
            >
              <div className="font-medium text-gray-800">
                {product.tamilName}
              </div>
              <div className="text-sm text-gray-600 mt-1">
                {product.englishName}
              </div>
              <div className="text-sm text-blue-600 mt-2 font-semibold">
                ₹{product.price}/{product.unit}
              </div>
            </button>
          ))}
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
                          updateQuantity(item.productId, Math.max(1, parseInt(e.target.value) || 1))
                        }
                        className="w-16 h-8 text-sm text-center border-0"
                        min="1"
                        step="1"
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
          onClose={() => setShowPrintModal(false)}
          billItems={billItems}
          customer={selectedCustomer}
          total={getTotalAmount()}
        />
      )}
    </div>
  );
}
