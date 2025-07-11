import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { LanguageToggle } from "@/components/language-toggle";
import { 
  Printer, 
  Download, 
  Filter,
  ScanBarcode, 
  Database, 
  ShoppingCart, 
  Receipt, 
  Banknote, 
  BarChart3,
  User,
  LogOut,
  Home
} from "lucide-react";
import { BillTemplate } from "@/components/bill-template";
import { Link } from "wouter";
import type { Customer, Sale, Product, Party, Place } from "@shared/schema";

interface GroupedSale {
  customer: Customer;
  sales: Sale[];
  totalAmount: number;
}

export default function PrintBillsPage() {
  const { user, logoutMutation } = useAuth();
  const { t } = useLanguage();
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [showBillPreview, setShowBillPreview] = useState(false);
  const [billItems, setBillItems] = useState<any[]>([]);
  const [dateRange, setDateRange] = useState({
    startDate: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0],
    endDate: new Date().toISOString().split('T')[0]
  });
  const [selectedPlace, setSelectedPlace] = useState<string>("all");
  const [selectedCustomerFilter, setSelectedCustomerFilter] = useState<string>("all");

  // Reset customer filter when place changes
  const handlePlaceChange = (value: string) => {
    setSelectedPlace(value);
    setSelectedCustomerFilter("all");
  };

  const { data: customers = [] } = useQuery<Customer[]>({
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

  const getFilteredSales = () => {
    return sales.filter(sale => {
      const saleDate = new Date(sale.saleDate).toISOString().split('T')[0];
      const dateInRange = saleDate >= dateRange.startDate && saleDate <= dateRange.endDate;
      
      const customer = customers.find(c => c.id === sale.customerId);
      const customerMatch = selectedCustomerFilter === "all" || sale.customerId.toString() === selectedCustomerFilter;
      const placeMatch = selectedPlace === "all" || customer?.placeId.toString() === selectedPlace;
      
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
          acc[customerId] = {
            customer,
            sales: [],
            totalAmount: 0,
          };
        }
      }
      
      if (acc[customerId]) {
        acc[customerId].sales.push(sale);
        acc[customerId].totalAmount += parseFloat(sale.total);
      }
      
      return acc;
    }, {} as Record<number, GroupedSale>);

    return Object.values(grouped);
  };

  const handlePrintCustomerBills = (customer: Customer) => {
    const customerSales = sales.filter(sale => sale.customerId === customer.id);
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

  const navItems = [
    { key: "pos", icon: ScanBarcode, label: t("POS Sale", "பில்லிங்"), path: "/" },
    { key: "masters", icon: Database, label: t("Masters", "மாஸ்டர்ஸ்"), path: "/" },
    { key: "purchase", icon: ShoppingCart, label: t("Purchase", "கொள்முதல்"), path: "/" },
    { key: "sales", icon: Receipt, label: t("Sales", "விற்பனை"), path: "/" },
    { key: "collection", icon: Banknote, label: t("Collection", "வசூல்"), path: "/" },
    { key: "reports", icon: BarChart3, label: t("Reports", "அறிக்கைகள்"), path: "/" },
  ];

  const groupedSales = getGroupedSales();

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white shadow-md border-b no-print">
        <div className="container mx-auto px-4">
          <div className="flex items-center justify-between py-4">
            <div className="flex items-center space-x-4">
              <div className="text-2xl font-bold text-blue-600">
                {t("KMM Fish Trading", "கே.எம்.எம் மீன் வியாபாரம்")}
              </div>
              <div className="text-sm text-gray-600">
                {t("Union: Meenakshi Traders", "சங்கம்: மீனாட்சி வியாபாரிகள்")}
              </div>
            </div>
            <div className="flex items-center space-x-4">
              <LanguageToggle />
              <div className="flex items-center space-x-2 text-sm text-gray-600">
                <User className="h-4 w-4" />
                <span>{user?.username}</span>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => logoutMutation.mutate()}
                disabled={logoutMutation.isPending}
              >
                <LogOut className="h-4 w-4 mr-2" />
                {t("Logout", "வெளியேறு")}
              </Button>
            </div>
          </div>
        </div>
      </header>

      {/* Navigation */}
      <nav className="bg-white border-b no-print">
        <div className="container mx-auto px-4">
          <div className="flex items-center justify-between py-2">
            <div className="flex items-center space-x-1">
              <Link href="/">
                <Button variant="ghost" size="sm">
                  <Home className="h-4 w-4 mr-2" />
                  {t("Home", "முகப்பு")}
                </Button>
              </Link>
              {navItems.map((item) => (
                <Link key={item.key} href={item.path}>
                  <Button variant="ghost" size="sm">
                    <item.icon className="h-4 w-4 mr-2" />
                    {item.label}
                  </Button>
                </Link>
              ))}
            </div>
            <div className="flex items-center space-x-2">
              <Button variant="outline" size="sm" className="bg-blue-50 text-blue-600">
                <Printer className="h-4 w-4 mr-2" />
                {t("Print Bills", "பில் அச்சிடு")}
              </Button>
            </div>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <div className="container mx-auto p-4">
        <div className="bg-white rounded-lg shadow-md p-6">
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
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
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
                    .filter(customer => selectedPlace === "all" || customer.placeId.toString() === selectedPlace)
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
                  <span className="font-bold">₹{group.totalAmount.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sm text-gray-600">
                    {t("Previous Balance", "முந்தைய இருப்பு")}:
                  </span>
                  <span>₹{parseFloat(group.customer.currentBalance || "0").toFixed(2)}</span>
                </div>
                <div className="flex justify-between font-bold">
                  <span className="text-sm">
                    {t("Grand Total", "மொத்த தொகை")}:
                  </span>
                  <span>₹{(group.totalAmount + parseFloat(group.customer.currentBalance || "0")).toFixed(2)}</span>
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
      </div>
    </div>
  );
}