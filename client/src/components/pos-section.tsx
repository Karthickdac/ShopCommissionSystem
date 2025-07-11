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
import type { Place, Customer, Party, Product, Sale } from "@shared/schema";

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

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: ["/api/customers", selectedPlace?.id],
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
      clearBill();
      queryClient.invalidateQueries({ queryKey: ["/api/sales"] });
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Selection Panel */}
        <div className="space-y-4">
          {/* Step Progress Indicator */}
          <div className="flex justify-between items-center bg-blue-50 p-3 rounded-lg">
            {[
              { step: 1, label: t("Place", "இடம்"), key: "place" },
              { step: 2, label: t("Customer", "வாடிக்கையாளர்"), key: "customer" },
              { step: 3, label: t("Party", "கட்சி"), key: "party" },
              { step: 4, label: t("Products", "தயாரிப்பு"), key: "products" }
            ].map(({ step, label }) => (
              <div key={step} className={`flex items-center ${step === currentStep ? 'text-blue-600 font-bold' : step < currentStep ? 'text-green-600' : 'text-gray-400'}`}>
                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm ${
                  step === currentStep 
                    ? 'bg-blue-600 text-white' 
                    : step < currentStep 
                      ? 'bg-green-600 text-white' 
                      : 'bg-gray-200'
                }`}>
                  {step}
                </div>
                <span className="ml-2 text-sm">{label}</span>
              </div>
            ))}
          </div>

          {/* Place Selection */}
          <div className={`p-4 rounded-lg transition-all ${currentStep === 1 ? 'bg-blue-50 border-2 border-blue-200' : 'bg-gray-50 opacity-60'}`}>
            <h3 className="font-semibold text-gray-700 mb-3">
              {t("1. Select Place", "1. இடம் தேர்வு")}
              {selectedPlace && <span className="text-green-600 ml-2">✓</span>}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {places.map((place) => (
                <button
                  key={place.id}
                  onClick={() => handlePlaceSelect(place)}
                  disabled={currentStep !== 1}
                  className={`place-tile ${
                    selectedPlace?.id === place.id ? "selected" : ""
                  } ${currentStep !== 1 ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  {place.tamilName}
                </button>
              ))}
            </div>
          </div>

          {/* Customer Selection */}
          <div className={`p-4 rounded-lg transition-all ${currentStep === 2 ? 'bg-blue-50 border-2 border-blue-200' : currentStep > 2 ? 'bg-gray-50' : 'bg-gray-50 opacity-60'}`}>
            <h3 className="font-semibold text-gray-700 mb-3">
              {t("2. Select Customer", "2. வாடிக்கையாளர் தேர்வு")}
              {selectedCustomer && <span className="text-green-600 ml-2">✓</span>}
            </h3>
            {selectedPlace ? (
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {customers.map((customer) => (
                  <button
                    key={customer.id}
                    onClick={() => handleCustomerSelect(customer)}
                    disabled={currentStep !== 2}
                    className={`customer-tile w-full ${
                      selectedCustomer?.id === customer.id ? "selected" : ""
                    } ${currentStep !== 2 ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    <div className="font-medium">{customer.name}</div>
                    <div className="text-sm opacity-75">
                      {t("Mobile", "மொபைல்")}: {customer.mobile}
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-gray-500 text-sm">{t("Please select a place first", "முதலில் இடம் தேர்வு செய்யவும்")}</p>
            )}
          </div>

          {/* Party Selection */}
          <div className={`p-4 rounded-lg transition-all ${currentStep === 3 ? 'bg-blue-50 border-2 border-blue-200' : currentStep > 3 ? 'bg-gray-50' : 'bg-gray-50 opacity-60'}`}>
            <h3 className="font-semibold text-gray-700 mb-3">
              {t("3. Select Party (Supplier)", "3. கட்சி தேர்வு (சப்ளையர்)")}
              {selectedParty && <span className="text-green-600 ml-2">✓</span>}
            </h3>
            {selectedCustomer ? (
              <div className="grid grid-cols-2 gap-2">
                {parties.map((party) => (
                  <button
                    key={party.id}
                    onClick={() => handlePartySelect(party)}
                    disabled={currentStep !== 3}
                    className={`party-tile ${
                      selectedParty?.id === party.id ? "selected" : ""
                    } ${currentStep !== 3 ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    {party.name}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-gray-500 text-sm">{t("Please select a customer first", "முதலில் வாடிக்கையாளர் தேர்வு செய்யவும்")}</p>
            )}
          </div>

          {/* Product Selection */}
          <div className={`p-4 rounded-lg transition-all ${currentStep === 4 ? 'bg-blue-50 border-2 border-blue-200' : 'bg-gray-50 opacity-60'}`}>
            <h3 className="font-semibold text-gray-700 mb-3">
              {t("4. Select Products", "4. தயாரிப்பு தேர்வு")}
              {billItems.length > 0 && <span className="text-green-600 ml-2">✓</span>}
            </h3>
            {selectedParty ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {products.map((product) => (
                  <button
                    key={product.id}
                    onClick={() => addProduct(product)}
                    disabled={currentStep !== 4}
                    className={`product-tile ${currentStep !== 4 ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    <div className="font-medium">{product.tamilName}</div>
                    <div className="text-xs">{product.englishName}</div>
                    <div className="text-xs mt-1">₹{product.price}/{product.unit}</div>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-gray-500 text-sm">{t("Please select a party first", "முதலில் கட்சி தேர்வு செய்யவும்")}</p>
            )}
          </div>
        </div>

        {/* Bill Panel */}
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="flex justify-between items-center mb-4">
            <h3 className="font-semibold text-gray-700">
              {t("Current Bill", "தற்போதைய பில்")}
            </h3>
            <Button
              variant="outline"
              size="sm"
              onClick={clearBill}
              className="text-red-600 hover:text-red-700"
            >
              <Trash2 className="h-4 w-4 mr-1" />
              {t("Clear", "அழி")}
            </Button>
          </div>

          {/* Bill Header */}
          <div className="text-sm text-gray-600 mb-4 space-y-1">
            <div>
              {t("Place:", "இடம்:")}{" "}
              <span className="font-medium">
                {selectedPlace?.tamilName || "-"}
              </span>
            </div>
            <div>
              {t("Customer:", "வாடிக்கையாளர்:")}{" "}
              <span className="font-medium">
                {selectedCustomer?.name || "-"}
              </span>
            </div>
            <div>
              {t("Party:", "கட்சி:")}{" "}
              <span className="font-medium">
                {selectedParty?.name || "-"}
              </span>
            </div>
          </div>

          {/* Bill Items */}
          <div className="space-y-2 mb-4">
            {billItems.map((item) => (
              <div key={item.productId} className="bill-item">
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
                    <Input
                      type="number"
                      value={item.quantity}
                      onChange={(e) =>
                        updateQuantity(item.productId, parseFloat(e.target.value) || 0)
                      }
                      className="w-20 h-8 text-sm"
                      step="0.1"
                      min="0.1"
                    />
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

          {/* Bill Total */}
          <div className="border-t border-gray-200 pt-4">
            <div className="flex justify-between items-center text-lg font-bold">
              <span>{t("Total:", "மொத்தம்:")}</span>
              <span>₹{getTotalAmount().toFixed(2)}</span>
            </div>
            <div className="flex space-x-2 mt-4">
              <Button
                onClick={() => saveBillMutation.mutate()}
                disabled={saveBillMutation.isPending || billItems.length === 0}
                className="flex-1"
              >
                <Save className="h-4 w-4 mr-2" />
                {t("Save Bill", "பில் சேமி")}
              </Button>
              <Button
                variant="secondary"
                onClick={() => setShowPrintModal(true)}
                disabled={billItems.length === 0}
              >
                <Printer className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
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
