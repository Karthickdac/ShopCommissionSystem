import { useState } from "react";
import { istToday } from "@/lib/date";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";

import { 
  Printer, 
  Filter
} from "lucide-react";
import { BillTemplate } from "@/components/bill-template";
import type { Customer, Sale, Product, Party, Place, Collection } from "@shared/schema";
import type { CustomerWithBalance } from "@/types/api";
import { cleanQty, cleanMoney, cleanINR } from "@shared/number-format";

interface GroupedSale {
  customer: CustomerWithBalance;
  sales: Sale[];
  totalAmount: number;
  totalCollections: number;
  previousBalance: number;
}

export default function PrintBillsPage() {
  const { t } = useLanguage();
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerWithBalance | null>(null);
  const [showBillPreview, setShowBillPreview] = useState(false);
  const [billItems, setBillItems] = useState<any[]>([]);
  const [dateRange, setDateRange] = useState({
    startDate: istToday().slice(0,8)+'01',
    endDate: istToday()
  });
  const [selectedPlace, setSelectedPlace] = useState<string>("all");
  const [selectedCustomerFilter, setSelectedCustomerFilter] = useState<string>("all");

  // Reset customer filter when place changes
  const handlePlaceChange = (value: string) => {
    setSelectedPlace(value);
    setSelectedCustomerFilter("all");
  };

  const { data: customers = [] } = useQuery<CustomerWithBalance[]>({
    queryKey: ["/api/customers"],
  });

  const { data: sales = [] } = useQuery<Sale[]>({
    queryKey: ["/api/sales"],
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const { data: places = [] } = useQuery<Place[]>({
    queryKey: ["/api/places"],
  });

  const { data: collections = [] } = useQuery<Collection[]>({
    queryKey: ["/api/collections"],
  });

  const getFilteredSales = () => {
    return sales.filter(sale => {
      const saleDate = new Date(sale.saleDate).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      const dateInRange = saleDate >= dateRange.startDate && saleDate <= dateRange.endDate;
      
      const customer = customers.find(c => c.id === sale.customerId);
      const customerMatch = selectedCustomerFilter === "all" || sale.customerId.toString() === selectedCustomerFilter;
      const placeMatch = selectedPlace === "all" || customer?.placeId?.toString() === selectedPlace;
      
      return dateInRange && customerMatch && placeMatch;
    });
  };

  const getGroupedSales = (): GroupedSale[] => {
    const filteredSales = getFilteredSales();
    const grouped = filteredSales.reduce((acc, sale) => {
      const customerId = sale.customerId;
      if (!acc[customerId]) {
        const customer = customers.find(c => c.id === customerId);
        if (customer) {
          // Get collections for this customer in the date range
          const customerCollections = collections.filter(collection => {
            const collectionDate = new Date(collection.collectionDate).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
            return collection.customerId === customerId && 
                   collectionDate >= dateRange.startDate && 
                   collectionDate <= dateRange.endDate;
          });
          
          const totalCollections = customerCollections.reduce((sum, c) => sum + parseFloat(c.amount || "0"), 0);
          
          acc[customerId] = {
            customer,
            sales: [],
            totalAmount: 0,
            totalCollections: totalCollections,
            previousBalance: 0, // Will be calculated after totalAmount is known
          };
        }
      }
      
      if (acc[customerId]) {
        acc[customerId].sales.push(sale);
        acc[customerId].totalAmount += parseFloat(sale.total);
      }
      
      return acc;
    }, {} as Record<number, GroupedSale>);

    // Calculate previous balance for each customer
    Object.values(grouped).forEach(group => {
      const currentBalance = parseFloat(group.customer.currentBalance || "0");
      // Previous Balance = Current Balance - Sales in Range + Collections in Range
      // This gives us the balance at the start of the date range
      group.previousBalance = currentBalance - group.totalAmount + group.totalCollections;
    });

    return Object.values(grouped);
  };

  const handlePrintCustomerBills = (customer: CustomerWithBalance) => {
    // Filter sales by customer AND date range
    const customerSales = sales.filter(sale => {
      const saleDate = new Date(sale.saleDate).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      const dateInRange = saleDate >= dateRange.startDate && saleDate <= dateRange.endDate;
      return sale.customerId === customer.id && dateInRange;
    });
    
    const items = customerSales.map(sale => {
      const product = products.find(p => p.id === sale.productId);
      return {
        productId: sale.productId,
        product: product!,
        quantity: parseFloat(sale.quantity),
        price: parseFloat(sale.price),
        total: parseFloat(sale.total),
      };
    });

    setSelectedCustomer(customer);
    setBillItems(items);
    setShowBillPreview(true);
  };



  const groupedSales = getGroupedSales();

  return (
    <div className="p-3 md:p-6 space-y-6">
        <h2 className="text-2xl font-bold text-gray-800 mb-6">
          {t("Print Bills", "பில் அச்சிடுங்கள்")}
        </h2>

      {/* Filters */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Filter className="h-5 w-5" />
            <span>{t("Filters", "வடிகட்டிகள்")}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t("Start Date", "தொடக்க தேதி")}
              </label>
              <Input
                type="date"
                value={dateRange.startDate}
                onChange={(e) => setDateRange(prev => ({ ...prev, startDate: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t("End Date", "முடிவு தேதி")}
              </label>
              <Input
                type="date"
                value={dateRange.endDate}
                onChange={(e) => setDateRange(prev => ({ ...prev, endDate: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t("Place", "இடம்")}
              </label>
              <Select value={selectedPlace} onValueChange={handlePlaceChange}>
                <SelectTrigger>
                  <SelectValue placeholder={t("All Places", "அனைத்து இடங்கள்")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("All Places", "அனைத்து இடங்கள்")}</SelectItem>
                  {places.map((place) => (
                    <SelectItem key={place.id} value={place.id.toString()}>
                      {place.tamilName} ({place.englishName})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t("Customer", "வாடிக்கையாளர்")}
              </label>
              <Select value={selectedCustomerFilter} onValueChange={setSelectedCustomerFilter}>
                <SelectTrigger>
                  <SelectValue placeholder={t("All Customers", "அனைத்து வாடிக்கையாளர்கள்")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("All Customers", "அனைத்து வாடிக்கையாளர்கள்")}</SelectItem>
                  {customers
                    .filter(customer => selectedPlace === "all" || (customer.placeId ?? -1).toString() === selectedPlace)
                    .map((customer) => (
                    <SelectItem key={customer.id} value={customer.id.toString()}>
                      {customer.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {groupedSales.map((group) => (
          <Card key={group.customer.id} className="hover:shadow-lg transition-shadow">
            <CardHeader>
              <CardTitle className="text-lg">{group.customer.name}</CardTitle>
              <p className="text-sm text-gray-600">
                {t("Total Sales", "மொத்த விற்பனை")}: {group.sales.length}
              </p>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-sm text-gray-600">
                    {t("Total Amount", "மொத்த தொகை")}:
                  </span>
                  <span className="font-bold">{cleanINR(group.totalAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sm text-gray-600">
                    {t("Previous Balance", "முந்தைய இருப்பு")}:
                  </span>
                  <span>{cleanINR(group.previousBalance)}</span>
                </div>
                <div className="flex justify-between font-bold">
                  <span className="text-sm">
                    {t("Grand Total", "மொத்த தொகை")}:
                  </span>
                  <span>{cleanINR(parseFloat(group.customer.currentBalance || "0"))}</span>
                </div>
                <Button 
                  onClick={() => handlePrintCustomerBills(group.customer)}
                  className="w-full mt-3"
                  size="sm"
                >
                  <Printer className="h-4 w-4 mr-2" />
                  {t("Print Bill", "பில் அச்சிடு")}
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {groupedSales.length === 0 && (
        <div className="text-center py-12">
          <p className="text-gray-500 text-lg">
            {t("No sales found", "விற்பனை கிடைக்கவில்லை")}
          </p>
        </div>
      )}

        {/* Bill Preview Modal */}
        <BillTemplate
          isOpen={showBillPreview}
          onClose={() => setShowBillPreview(false)}
          billItems={billItems}
          customer={selectedCustomer}
          total={billItems.reduce((sum, item) => sum + item.total, 0)}
        />
    </div>
  );
}