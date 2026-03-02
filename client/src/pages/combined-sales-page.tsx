import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import { queryClient } from "@/lib/queryClient";
import { 
  Plus, 
  Save, 
  Trash2, 
  Receipt
} from "lucide-react";
import type { Customer, Product, Party, Sale, InsertSale } from "@shared/schema";

interface SaleLineItem {
  id?: number;
  productId: number;
  product: Product;
  quantity: string;
  price: string;
  total: number;
  // Store customer and party info with each item
  customerId: number;
  customerName: string;
  partyId: number;
  partyName: string;
  voucherId?: number; // Track which voucher this item comes from
}

export default function CombinedSalesPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const customerDropdownRef = useRef<HTMLDivElement>(null);

  // Form state with localStorage persistence
  const [selectedCustomer, setSelectedCustomer] = useState<string>(() => {
    return localStorage.getItem('combinedSales_selectedCustomer') || "";
  });
  const [customerSearchTerm, setCustomerSearchTerm] = useState<string>(() => {
    return localStorage.getItem('combinedSales_customerSearchTerm') || "";
  });
  const [showCustomerDropdown, setShowCustomerDropdown] = useState<boolean>(false);
  const [selectedParty, setSelectedParty] = useState<string>(() => {
    return localStorage.getItem('combinedSales_selectedParty') || "";
  });
  const [selectedProduct, setSelectedProduct] = useState<string>(() => {
    return localStorage.getItem('combinedSales_selectedProduct') || "";
  });
  const [basePrice, setBasePrice] = useState<string>(() => {
    return localStorage.getItem('combinedSales_basePrice') || "";
  });
  const [currentQuantity, setCurrentQuantity] = useState<string>(() => {
    return localStorage.getItem('combinedSales_currentQuantity') || "";
  });
  
  // Bill state with localStorage persistence
  const [billItems, setBillItems] = useState<SaleLineItem[]>(() => {
    // Load from localStorage on component mount
    const saved = localStorage.getItem('combinedSales_billItems');
    return saved ? JSON.parse(saved) : [];
  });
  const [saleDate, setSaleDate] = useState<string>(() => {
    const saved = localStorage.getItem('combinedSales_saleDate');
    return saved || new Date().toISOString().split('T')[0];
  });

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

  // Auto-save form data to localStorage whenever state changes
  useEffect(() => {
    localStorage.setItem('combinedSales_billItems', JSON.stringify(billItems));
  }, [billItems]);

  useEffect(() => {
    localStorage.setItem('combinedSales_saleDate', saleDate);
  }, [saleDate]);

  useEffect(() => {
    localStorage.setItem('combinedSales_selectedCustomer', selectedCustomer);
  }, [selectedCustomer]);

  useEffect(() => {
    localStorage.setItem('combinedSales_customerSearchTerm', customerSearchTerm);
  }, [customerSearchTerm]);

  useEffect(() => {
    localStorage.setItem('combinedSales_selectedParty', selectedParty);
  }, [selectedParty]);

  useEffect(() => {
    localStorage.setItem('combinedSales_selectedProduct', selectedProduct);
  }, [selectedProduct]);

  useEffect(() => {
    localStorage.setItem('combinedSales_basePrice', basePrice);
  }, [basePrice]);

  useEffect(() => {
    localStorage.setItem('combinedSales_currentQuantity', currentQuantity);
  }, [currentQuantity]);

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: ["/api/customers"],
  });

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: purchaseVouchers = [] } = useQuery({
    queryKey: ["/api/purchase-vouchers"],
    staleTime: 0, // Always fetch fresh data
    refetchOnWindowFocus: true, // Refresh when window gains focus
  });



  const { data: existingSales = [] } = useQuery<Sale[]>({
    queryKey: ["/api/sales"],
  });

  const { data: places = [] } = useQuery({ 
    queryKey: ["/api/places"] 
  });

  const createSaleMutation = useMutation({
    mutationFn: async (sale: InsertSale) => {
      const response = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sale),
      });
      if (!response.ok) throw new Error("Failed to create sale");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales"] });
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
    },
  });

  // Get existing bill number for customer today (if any)
  const getCustomerBillToday = (customerId: number) => {
    if (!saleDate) return null;
    const today = new Date(saleDate).toDateString();
    const customerSale = existingSales.find(sale => 
      sale.customerId === customerId && 
      new Date(sale.saleDate).toDateString() === today
    );
    return customerSale ? customerSale.billNo : null;
  };

  // Remove item from bill
  const removeItemFromBill = (indexToRemove: number) => {
    const updatedItems = billItems.filter((_, index) => index !== indexToRemove);
    setBillItems(updatedItems);
    
    toast({
      title: t("Item Removed", "பொருள் அகற்றப்பட்டது"),
      description: t("Item has been removed from the bill", "பில்லிலிருந்து பொருள் அகற்றப்பட்டது"),
    });
  };

  // Add item to bill
  const addItemToBill = () => {
    if (!selectedProduct || !currentQuantity || !basePrice || !selectedCustomer || !selectedParty) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please fill all fields", "அனைத்து புலங்களையும் நிரப்பவும்"),
        variant: "destructive",
      });
      return;
    }

    const product = products.find(p => p.id === parseInt(selectedProduct));
    const customer = customers.find(c => c.id === parseInt(selectedCustomer));
    const party = parties.find(p => p.id === parseInt(selectedParty));
    
    if (!product || !customer || !party) return;

    // Find the FIRST available active voucher for this product-party combination
    const productVoucherInfo = getAvailableVoucherProducts().find(item => item.product.id === product.id);
    
    if (!productVoucherInfo) {
      toast({
        title: t("Error", "பிழை"),
        description: t("No active voucher available for this product", "இந்த தயாரிப்பிற்கு செயலில் உள்ள வௌச்சர் இல்லை"),
        variant: "destructive",
      });
      return;
    }
    
    const voucher = productVoucherInfo.voucher;

    const quantity = parseFloat(currentQuantity);
    const price = parseFloat(basePrice);
    const total = quantity * price;

    const newItem: SaleLineItem = {
      productId: product.id,
      product,
      quantity: currentQuantity,
      price: basePrice,
      total,
      // Store customer and party info with the item
      customerId: customer.id,
      customerName: getCustomerDisplayName(customer),
      partyId: party.id,
      partyName: party.name,
      voucherId: voucher.id, // Track which voucher this item comes from
    };

    setBillItems([...billItems, newItem]);
    
    // Clear only customer name field after adding item
    // Keep supplier, product, price, and quantity persistent for multiple entries
    setSelectedCustomer("");
    setCustomerSearchTerm("");
    
    toast({
      title: t("Item Added", "பொருள் சேர்க்கப்பட்டது"),
      description: `${product.tamilName} - ${quantity}kg @ ₹${price}`,
    });
  };

  // Remove item from bill
  const removeItem = (index: number) => {
    setBillItems(billItems.filter((_, i) => i !== index));
  };

  // Calculate bill total
  const billTotal = billItems.reduce((sum, item) => sum + item.total, 0);

  // Generate bill number
  const generateBillNumber = async (): Promise<string> => {
    try {
      const response = await fetch("/api/sales/generate-bill-no", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!response.ok) throw new Error("Failed to generate bill number");
      const data = await response.json();
      return data.billNo;
    } catch (error) {
      // Fallback bill number generation
      const timestamp = Date.now();
      return `CB-${timestamp}`;
    }
  };

  // Save entire bill
  const saveBill = async () => {
    if (billItems.length === 0) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please add items to the bill", "பில்லில் பொருட்களைச் சேர்க்கவும்"),
        variant: "destructive",
      });
      return;
    }

    try {
      // Group items by customer to handle multiple customers properly
      const itemsByCustomer = billItems.reduce((acc, item) => {
        if (!acc[item.customerId]) {
          acc[item.customerId] = [];
        }
        acc[item.customerId].push(item);
        return acc;
      }, {} as Record<number, typeof billItems>);

      const customerBillNumbers: Record<number, string> = {};
      let totalSavedItems = 0;

      // Process each customer's items
      for (const [customerIdStr, customerItems] of Object.entries(itemsByCustomer)) {
        const customerId = parseInt(customerIdStr);
        
        // Always generate a new bill number for each customer transaction
        let billNumber = await generateBillNumber();

        customerBillNumbers[customerId] = billNumber;

        // Create sales for each item for this customer with the same bill number
        // Process sequentially to avoid duplicate bill number issues
        for (let i = 0; i < customerItems.length; i++) {
          const item = customerItems[i];
          const saleData: InsertSale = {
            shopId: 1,
            billNo: billNumber,
            customerId: item.customerId,
            partyId: item.partyId,
            productId: item.productId,
            quantity: item.quantity,
            price: item.price,
            total: item.total.toString(),
            saleDate: new Date(saleDate),
          };

          try {
            await createSaleMutation.mutateAsync(saleData);
            totalSavedItems++;
            console.log(`Successfully saved item ${i + 1}/${customerItems.length} for customer ${customerId} with bill ${billNumber}`);
          } catch (error) {
            console.error(`Failed to save item ${i + 1} for customer ${customerId}:`, error);
            throw error; // Re-throw to stop the process
          }
          
          // Small delay to ensure proper sequencing
          if (i < customerItems.length - 1) {
            await new Promise(resolve => setTimeout(resolve, 100));
          }
        }
      }

      const customerCount = Object.keys(itemsByCustomer).length;
      const billNumbers = Object.values(customerBillNumbers).join(", ");

      toast({
        title: t("Bills Saved", "பில்கள் சேமிக்கப்பட்டன"),
        description: t(`${totalSavedItems} items saved across ${customerCount} customer bills: ${billNumbers}`, `${totalSavedItems} பொருட்கள் ${customerCount} வாடிக்கையாளர் பில்களில் சேமிக்கப்பட்டன: ${billNumbers}`),
      });

      // Clear localStorage first
      localStorage.removeItem('combinedSales_billItems');
      localStorage.removeItem('combinedSales_saleDate');
      localStorage.removeItem('combinedSales_selectedCustomer');
      localStorage.removeItem('combinedSales_customerSearchTerm');
      localStorage.removeItem('combinedSales_selectedParty');
      localStorage.removeItem('combinedSales_selectedProduct');
      localStorage.removeItem('combinedSales_basePrice');
      localStorage.removeItem('combinedSales_currentQuantity');

      // Clear the grid and reset all form fields
      setBillItems([]);
      setSelectedCustomer("");
      setCustomerSearchTerm("");
      setSelectedParty("");
      setSelectedProduct("");
      setBasePrice("");
      setCurrentQuantity("");
      setSaleDate(new Date().toISOString().split('T')[0]);

      // Force re-render to ensure grid is completely cleared
      setTimeout(() => {
        setBillItems([]);
      }, 100);
      
    } catch (error) {
      console.error("Save bill error:", error);
      toast({
        title: t("Error", "பிழை"),
        description: t("Failed to save bill: " + (error as Error).message, "பில் சேமிக்க முடியவில்லை: " + (error as Error).message),
        variant: "destructive",
      });
    }
  };

  // Helper function to get customer display name with place
  const getCustomerDisplayName = (customer: any) => {
    const place = places.find(p => p.id === customer.placeId);
    const placeName = place ? place.tamilName : "";
    return placeName ? `${customer.name} - ${placeName}` : customer.name;
  };

  // Get available voucher-product combinations (each voucher is treated as separate inventory)
  const getAvailableVoucherProducts = () => {
    if (!selectedParty) return [];
    
    // Only include ACTIVE vouchers - when a voucher is closed, its products become unavailable
    return purchaseVouchers
      .filter((v: any) => v.partyId === parseInt(selectedParty) && v.isActive === true)
      .map((voucher: any) => {
        const product = products.find(p => p.id === voucher.productId);
        return product ? { product, voucher, key: `${voucher.id}-${product.id}` } : null;
      })
      .filter(item => item !== null);
  };

  // Get available products for selected supplier from ACTIVE purchase vouchers only
  const getAvailableProducts = () => {
    const voucherProducts = getAvailableVoucherProducts();
    // Return unique products (but we'll track voucher internally)
    return voucherProducts
      .reduce((unique, item) => {
        if (!unique.find(u => u.id === item.product.id)) {
          unique.push(item.product);
        }
        return unique;
      }, []);
  };

  // Get available parties/suppliers that have ACTIVE vouchers only
  const getAvailableParties = () => {
    // Only show parties that have at least one active voucher
    const activeVouchers = purchaseVouchers.filter((v: any) => v.isActive === true);
    const partiesWithActiveVouchers = [...new Set(activeVouchers.map((v: any) => v.partyId))];
    
    console.log("Active vouchers:", activeVouchers);
    console.log("Parties with active vouchers:", partiesWithActiveVouchers);
    console.log("All parties:", parties);
    
    const availableParties = parties.filter(party => partiesWithActiveVouchers.includes(party.id));
    console.log("Available parties for dropdown:", availableParties);
    
    return availableParties;
  };

  // Reset selected party if it's no longer available (has no active vouchers)
  useEffect(() => {
    if (selectedParty && purchaseVouchers.length > 0 && parties.length > 0) {
      const availableParties = getAvailableParties();
      const isSelectedPartyAvailable = availableParties.some(p => p.id.toString() === selectedParty);
      
      if (!isSelectedPartyAvailable) {
        console.log("Resetting selected party because no active vouchers found");
        setSelectedParty("");
        setSelectedProduct("");
        localStorage.removeItem('combinedSales_selectedParty');
        localStorage.removeItem('combinedSales_selectedProduct');
      }
    }
  }, [purchaseVouchers, selectedParty, parties]);

  // Filter customers based on search term
  const filteredCustomers = customers.filter(customer => {
    const displayName = getCustomerDisplayName(customer);
    return displayName.toLowerCase().includes(customerSearchTerm.toLowerCase()) ||
           customer.name.toLowerCase().includes(customerSearchTerm.toLowerCase()) ||
           (customer.englishName && customer.englishName.toLowerCase().includes(customerSearchTerm.toLowerCase()));
  });

  // Reset form when customer changes
  const handleCustomerChange = (customerId: string, customerDisplayName: string) => {
    setSelectedCustomer(customerId);
    setCustomerSearchTerm(customerDisplayName);
    setShowCustomerDropdown(false);
    // Keep bill items when customer changes - items should persist
    // Only clear quantity for new entry
    setCurrentQuantity("");
  };

  // Handle customer search input
  const handleCustomerSearch = (value: string) => {
    setCustomerSearchTerm(value);
    setShowCustomerDropdown(value.length > 0);
    if (value.length === 0) {
      setSelectedCustomer("");
    }
  };

  const selectedCustomerData = customers.find(c => c.id === parseInt(selectedCustomer || "0"));
  const selectedPartyData = parties.find(p => p.id === parseInt(selectedParty || "0"));
  const selectedProductData = products.find(p => p.id === parseInt(selectedProduct || "0"));

  // Preview Bill function
  const previewBill = () => {
    const previewContent = generateBillHTML();
    const previewWindow = window.open('', '_blank');
    if (previewWindow) {
      previewWindow.document.write(previewContent);
      previewWindow.document.close();
    }
  };

  // Print Bill function
  const printBill = () => {
    const printContent = generateBillHTML();
    const printWindow = window.open('', '_blank');
    if (printWindow) {
      printWindow.document.write(printContent);
      printWindow.document.close();
      printWindow.print();
    }
  };

  // Generate Bill HTML for preview/print
  const generateBillHTML = (): string => {
    const groupedByCustomer = billItems.reduce((acc, item) => {
      if (!acc[item.customerId]) {
        acc[item.customerId] = {
          customerName: item.customerName,
          items: []
        };
      }
      acc[item.customerId].items.push(item);
      return acc;
    }, {} as Record<number, { customerName: string; items: SaleLineItem[] }>);

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Combined Sales Preview - ${saleDate}</title>
        <style>
          body { font-family: Arial, sans-serif; margin: 20px; font-size: 12px; }
          .header { text-align: center; border-bottom: 2px solid #000; padding-bottom: 10px; margin-bottom: 15px; }
          .customer-section { margin-bottom: 20px; border: 1px solid #ccc; padding: 10px; }
          .customer-header { font-weight: bold; background-color: #f0f0f0; padding: 5px; margin-bottom: 10px; }
          .items-table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
          .items-table th, .items-table td { border: 1px solid #000; padding: 5px; text-align: left; }
          .items-table th { background-color: #f0f0f0; font-weight: bold; }
          .customer-total { text-align: right; font-weight: bold; margin-top: 10px; }
          .grand-total { text-align: center; font-size: 16px; font-weight: bold; margin-top: 20px; padding: 10px; border: 2px solid #000; }
        </style>
      </head>
      <body>
        <div class="header">
          <h2>K.M.M. TRADERS</h2>
          <p>Combined Sales Preview</p>
          <p>Date: ${new Date(saleDate).toLocaleDateString()}</p>
        </div>

        ${Object.entries(groupedByCustomer).map(([customerId, customerData]) => {
          const customerTotal = customerData.items.reduce((sum, item) => sum + item.total, 0);
          return `
            <div class="customer-section">
              <div class="customer-header">Customer: ${customerData.customerName}</div>
              <table class="items-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Supplier</th>
                    <th>Qty (kg)</th>
                    <th>Rate (₹)</th>
                    <th>Amount (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  ${customerData.items.map(item => `
                    <tr>
                      <td>${item.product.tamilName}</td>
                      <td>${item.partyName}</td>
                      <td>${item.quantity}</td>
                      <td>₹${item.price}</td>
                      <td>₹${item.total.toFixed(2)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
              <div class="customer-total">Customer Total: ₹${customerTotal.toFixed(2)}</div>
            </div>
          `;
        }).join('')}

        <div class="grand-total">
          Grand Total: ₹${billTotal.toFixed(2)} | Total Items: ${billItems.length}
        </div>

        <div style="text-align: center; margin-top: 20px; font-size: 10px;">
          Generated on ${new Date().toLocaleString()}
        </div>
      </body>
      </html>
    `;
  };

  return (
      <div className="h-full bg-yellow-50 p-4">
        {/* Header Section - Similar to VB form */}
        <div className="bg-white border-2 border-gray-400 rounded-md p-4 mb-4">
          <div className="flex items-center justify-between mb-4">
            <h1 className="text-lg font-bold text-gray-800">
              {t("Sales Allotment Entry", "விற்பனை ஒதுக்கீடு நுழைவு")}
            </h1>
            <Button 
              variant="outline"
              size="sm"
              onClick={() => window.close()}
              className="border-gray-400"
            >
              ×
            </Button>
          </div>

          {/* Date at top right */}
          <div className="flex justify-end mb-4">
            <div className="w-48">
              <Label className="text-sm font-medium">{t("Date", "தேதி")}</Label>
              <Input
                type="date"
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value)}
                className="border-gray-400"
              />
            </div>
          </div>

          {/* Input Controls Row: Supplier, Product, Price, Customer, Qty, Amount */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 items-end">
            {/* Supplier */}
            <div>
              <Label className="text-xs">{t("Supplier", "சப்ளையர்")}</Label>
              <Select value={selectedParty} onValueChange={setSelectedParty}>
                <SelectTrigger className="h-8 text-sm border-gray-400">
                  <SelectValue placeholder={t("Supplier", "சப்ளையர்")} />
                </SelectTrigger>
                <SelectContent>
                  {getAvailableParties().map((party) => (
                    <SelectItem key={party.id} value={party.id.toString()}>
                      {party.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Product */}
            <div>
              <Label className="text-xs">{t("Product", "பொருள்")}</Label>
              <Select value={selectedProduct} onValueChange={setSelectedProduct}>
                <SelectTrigger className="h-8 text-sm border-gray-400">
                  <SelectValue placeholder={t("Product", "பொருள்")} />
                </SelectTrigger>
                <SelectContent>
                  {getAvailableProducts().map((product) => (
                    <SelectItem key={product.id} value={product.id.toString()}>
                      {product.tamilName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Price */}
            <div>
              <Label className="text-xs">{t("Price", "விலை")}</Label>
              <Input
                type="number"
                step="0.01"
                value={basePrice}
                onChange={(e) => setBasePrice(e.target.value)}
                placeholder="0.00"
                className="h-8 text-sm border-gray-400"
              />
            </div>

            {/* Customer with Search */}
            <div className="relative" ref={customerDropdownRef}>
              <Label className="text-xs">{t("Customer", "வாடிக்கையாளர்")}</Label>
              <Input
                type="text"
                value={customerSearchTerm}
                onChange={(e) => handleCustomerSearch(e.target.value)}
                onFocus={() => setShowCustomerDropdown(customerSearchTerm.length > 0)}
                placeholder={t("Customer", "வாடிக்கையாளர்")}
                className="h-8 text-sm border-gray-400"
              />
              
              {/* Customer Dropdown */}
              {showCustomerDropdown && filteredCustomers.length > 0 && (
                <div className="absolute z-50 w-full mt-1 bg-white border border-gray-400 rounded-md shadow-lg max-h-48 overflow-y-auto">
                  {filteredCustomers.slice(0, 10).map((customer) => {
                    const displayName = getCustomerDisplayName(customer);
                    const place = places.find(p => p.id === customer.placeId);
                    return (
                      <div
                        key={customer.id}
                        onClick={() => handleCustomerChange(customer.id.toString(), displayName)}
                        className="px-3 py-2 hover:bg-blue-50 cursor-pointer text-sm border-b border-gray-100 last:border-b-0"
                      >
                        <div className="font-medium break-words" style={{ wordWrap: 'break-word', overflowWrap: 'break-word' }}>{customer.name}</div>
                        {place && (
                          <div className="text-xs text-blue-600 break-words" style={{ wordWrap: 'break-word', overflowWrap: 'break-word' }}>{place.tamilName}</div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              
              {/* No results message */}
              {showCustomerDropdown && customerSearchTerm.length > 0 && filteredCustomers.length === 0 && (
                <div className="absolute z-50 w-full mt-1 bg-white border border-gray-400 rounded-md shadow-lg p-3 text-sm text-gray-500">
                  {t("No customers found", "வாடிக்கையாளர்கள் கிடைக்கவில்லை")}
                </div>
              )}
            </div>

            {/* Quantity */}
            <div>
              <Label className="text-xs">{t("Qty", "அளவு")}</Label>
              <Input
                type="number"
                step="0.1"
                value={currentQuantity}
                onChange={(e) => setCurrentQuantity(e.target.value)}
                placeholder="0.0"
                className="h-8 text-sm border-gray-400"
              />
            </div>

            {/* Amount (calculated) */}
            <div>
              <Label className="text-xs">{t("Amount", "தொகை")}</Label>
              <Input
                value={currentQuantity && basePrice ? (parseFloat(currentQuantity) * parseFloat(basePrice)).toFixed(2) : "0.00"}
                readOnly
                className="h-8 text-sm border-gray-400 bg-gray-100"
              />
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex gap-2 mt-4 justify-end">
            <Button
              size="sm"
              onClick={addItemToBill}
              disabled={!selectedProduct || !currentQuantity || !basePrice || !selectedCustomer || !selectedParty}
              className="h-8 text-xs bg-pink-200 text-black border border-gray-400 hover:bg-pink-300"
            >
              {t("Add", "சேர்")}
            </Button>

            {billItems.length > 0 && (
              <>
                <Button
                  size="sm"
                  onClick={previewBill}
                  className="h-8 text-xs bg-blue-200 text-black border border-gray-400 hover:bg-blue-300"
                >
                  {t("Preview", "முன்னோட்டம்")}
                </Button>

                <Button
                  size="sm"
                  onClick={printBill}
                  className="h-8 text-xs bg-orange-200 text-black border border-gray-400 hover:bg-orange-300"
                >
                  {t("Print", "அச்சிடு")}
                </Button>
              </>
            )}

            <Button
              size="sm" 
              onClick={saveBill}
              disabled={billItems.length === 0 || createSaleMutation.isPending}
              className="h-8 text-xs bg-green-200 text-black border border-gray-400 hover:bg-green-300"
            >
              {createSaleMutation.isPending ? t("Saving...", "சேமிக்கிறது...") : t("Final Submit", "இறுதி சமர்ப்பணம்")}
            </Button>
          </div>
        </div>

        {/* Data Grid - VB style table */}
        <div className="bg-white border-2 border-gray-400 rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <div className="bg-gray-200 border-b border-gray-400 p-2 min-w-[600px]">
              <div className="grid grid-cols-7 gap-2 text-xs font-medium">
                <div>{t("Supplier", "சப்ளையர்")}</div>
                <div>{t("Product", "பொருள்")}</div>
                <div>{t("Price", "விலை")}</div>
                <div>{t("Customer", "வாடிக்கையாளர்")}</div>
                <div>{t("Qty", "அளவு")}</div>
                <div>{t("Amount", "தொகை")}</div>
                <div>{t("Action", "செயல்")}</div>
              </div>
            </div>
            <div className="max-h-96 overflow-y-auto min-w-[600px]">
              {billItems.length === 0 ? (
                <div className="p-8 text-center text-gray-500">
                  {t("No items added", "பொருட்கள் சேர்க்கப்படவில்லை")}
                </div>
              ) : (
                billItems.map((item, index) => (
                  <div 
                    key={index} 
                    className={`grid grid-cols-7 gap-2 p-2 text-sm border-b border-gray-200 hover:bg-gray-50 ${
                      index % 2 === 0 ? 'bg-white' : 'bg-gray-50'
                    }`}
                  >
                    <div className="font-medium">{item.partyName || selectedPartyData?.name}</div>
                    <div className="font-medium">{item.product.tamilName}</div>
                    <div>₹{item.price}</div>
                    <div>{item.customerName || (selectedCustomerData ? getCustomerDisplayName(selectedCustomerData) : "")}</div>
                    <div>{item.quantity} kg</div>
                    <div className="font-medium">₹{item.total.toFixed(2)}</div>
                    <div>
                      <Button
                        size="sm"
                        onClick={() => removeItemFromBill(index)}
                        className="h-6 w-6 text-xs bg-red-200 text-black border border-gray-400 hover:bg-red-300 p-0"
                        title={t("Delete item", "பொருள் அழி")}
                      >
                        ×
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Total Section */}
          {billItems.length > 0 && (
            <div className="bg-gray-100 border-t-2 border-gray-400 p-3">
              <div className="flex justify-between items-center">
                <div className="text-sm">
                  <span className="font-medium">{t("Customer", "வாடிக்கையாளர்")}:</span> {selectedCustomerData ? getCustomerDisplayName(selectedCustomerData) : ""}
                  <span className="ml-4 font-medium">{t("Party", "கட்சி")}:</span> {selectedPartyData?.name}
                  <span className="ml-4 font-medium">{t("Items", "பொருட்கள்")}:</span> {billItems.length}
                </div>
                <div className="text-lg font-bold text-blue-700">
                  {t("Total", "மொத்தம்")}: ₹{billTotal.toFixed(2)}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bill Items Summary */}
        {billItems.length > 0 && (
          <div className="mt-2 p-2 bg-blue-100 border border-blue-400 rounded text-sm text-blue-700">
            📋 {t("Bill ready with ${count} items for multiple customers", "பல வாடிக்கையாளர்களுக்கு ${count} பொருட்களுடன் பில் தயார்").replace('${count}', billItems.length.toString())}
          </div>
        )}
      </div>
  );
}