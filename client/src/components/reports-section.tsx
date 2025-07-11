import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { 
  BarChart3, 
  TrendingUp, 
  Users, 
  Fish, 
  Handshake, 
  Banknote,
  Download,
  Calendar,
  Filter
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import type { Sale, Purchase, Collection, Customer, Product, Party } from "@shared/schema";

export function ReportsSection() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [dateRange, setDateRange] = useState({
    startDate: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0],
    endDate: new Date().toISOString().split('T')[0]
  });

  const { data: sales = [] } = useQuery<Sale[]>({
    queryKey: ["/api/sales"],
  });

  const { data: purchases = [] } = useQuery<Purchase[]>({
    queryKey: ["/api/purchases"],
  });

  const { data: collections = [] } = useQuery<Collection[]>({
    queryKey: ["/api/collections"],
  });

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: ["/api/customers"],
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const generateSalesReport = () => {
    try {
      // Filter sales by date range
      const filteredSales = sales.filter(sale => {
        if (!sale.saleDate) return false;
        const saleDate = new Date(sale.saleDate).toISOString().split('T')[0];
        return saleDate >= dateRange.startDate && saleDate <= dateRange.endDate;
      });

      if (filteredSales.length === 0) {
        toast({
          title: t("No Data", "தரவு இல்லை"),
          description: t("No sales found for the selected date range", "தேர்ந்தெடுக்கப்பட்ட தேதி வரம்பில் விற்பனை இல்லை"),
          variant: "destructive",
        });
        return;
      }

      // Calculate totals
      const totalSales = filteredSales.reduce((sum, sale) => sum + parseFloat(sale.total || "0"), 0);
      const totalQuantity = filteredSales.reduce((sum, sale) => sum + parseFloat(sale.quantity || "0"), 0);

      toast({
        title: t("Sales Report Generated", "விற்பனை அறிக்கை உருவாக்கப்பட்டது"),
        description: t(`Total Sales: ₹${totalSales.toFixed(2)} (${filteredSales.length} transactions)`, 
                      `மொத்த விற்பனை: ₹${totalSales.toFixed(2)} (${filteredSales.length} பரிவர்த்தனைகள்)`),
      });
    } catch (error) {
      console.error("Error generating sales report:", error);
      toast({
        title: t("Error", "பிழை"),
        description: t("Failed to generate sales report", "விற்பனை அறிக்கை உருவாக்க முடியவில்லை"),
        variant: "destructive",
      });
    }
  };

  const generatePurchaseReport = () => {
    try {
      const filteredPurchases = purchases.filter(purchase => {
        if (!purchase.purchaseDate) return false;
        const purchaseDate = new Date(purchase.purchaseDate).toISOString().split('T')[0];
        return purchaseDate >= dateRange.startDate && purchaseDate <= dateRange.endDate;
      });

      if (filteredPurchases.length === 0) {
        toast({
          title: t("No Data", "தரவு இல்லை"),
          description: t("No purchases found for the selected date range", "தேர்ந்தெடுக்கப்பட்ட தேதி வரம்பில் கொள்முதல் இல்லை"),
          variant: "destructive",
        });
        return;
      }

      const totalPurchases = filteredPurchases.reduce((sum, purchase) => sum + parseFloat(purchase.total || "0"), 0);

      toast({
        title: t("Purchase Report Generated", "கொள்முதல் அறிக்கை உருவாக்கப்பட்டது"),
        description: t(`Total Purchases: ₹${totalPurchases.toFixed(2)} (${filteredPurchases.length} transactions)`, 
                      `மொத்த கொள்முதல்: ₹${totalPurchases.toFixed(2)} (${filteredPurchases.length} பரிவர்த்தனைகள்)`),
      });
    } catch (error) {
      console.error("Error generating purchase report:", error);
      toast({
        title: t("Error", "பிழை"),
        description: t("Failed to generate purchase report", "கொள்முதல் அறிக்கை உருவாக்க முடியவில்லை"),
        variant: "destructive",
      });
    }
  };

  const generateCollectionReport = () => {
    const filteredCollections = collections.filter(collection => {
      const collectionDate = new Date(collection.collectionDate).toISOString().split('T')[0];
      return collectionDate >= dateRange.startDate && collectionDate <= dateRange.endDate;
    });

    const totalCollections = filteredCollections.reduce((sum, collection) => sum + parseFloat(collection.amount), 0);
    const outstandingBalance = customers.reduce((sum, customer) => sum + parseFloat(customer.currentBalance || "0"), 0);

    toast({
      title: t("Collection Report Generated", "வசூல் அறிக்கை உருவாக்கப்பட்டது"),
      description: t(`Collections: ₹${totalCollections.toFixed(2)}, Outstanding: ₹${Math.abs(outstandingBalance).toFixed(2)}`, 
                   `வசூல்: ₹${totalCollections.toFixed(2)}, மீதம்: ₹${Math.abs(outstandingBalance).toFixed(2)}`),
    });
  };

  const generateItemWiseReport = () => {
    const itemSales = products.map(product => {
      const productSales = sales.filter(sale => sale.productId === product.id);
      const totalQuantity = productSales.reduce((sum, sale) => sum + parseFloat(sale.quantity), 0);
      const totalValue = productSales.reduce((sum, sale) => sum + parseFloat(sale.total), 0);
      
      return {
        product: product.tamilName,
        quantity: totalQuantity,
        value: totalValue
      };
    }).filter(item => item.quantity > 0);

    toast({
      title: t("Item-wise Report Generated", "பொருள் வாரியான அறிக்கை உருவாக்கப்பட்டது"),
      description: t(`${itemSales.length} products analyzed`, `${itemSales.length} தயாரிப்புகள் பகுப்பாய்வு செய்யப்பட்டன`),
    });
  };

  const generatePartyWiseReport = () => {
    const partyTransactions = parties.map(party => {
      const partyPurchases = purchases.filter(purchase => purchase.partyId === party.id);
      const partySales = sales.filter(sale => sale.partyId === party.id);
      
      const totalPurchases = partyPurchases.reduce((sum, purchase) => sum + parseFloat(purchase.total), 0);
      const totalSales = partySales.reduce((sum, sale) => sum + parseFloat(sale.total), 0);
      
      return {
        party: party.name,
        purchases: totalPurchases,
        sales: totalSales,
        profit: totalSales - totalPurchases
      };
    }).filter(item => item.purchases > 0 || item.sales > 0);

    toast({
      title: t("Party-wise Report Generated", "கட்சி வாரியான அறிக்கை உருவாக்கப்பட்டது"),
      description: t(`${partyTransactions.length} parties analyzed`, `${partyTransactions.length} கட்சிகள் பகுப்பாய்வு செய்யப்பட்டன`),
    });
  };

  const generateCustomerReport = () => {
    const customerStats = customers.map(customer => {
      const customerSales = sales.filter(sale => sale.customerId === customer.id);
      const customerCollections = collections.filter(collection => collection.customerId === customer.id);
      
      const totalSales = customerSales.reduce((sum, sale) => sum + parseFloat(sale.total), 0);
      const totalCollections = customerCollections.reduce((sum, collection) => sum + parseFloat(collection.amount), 0);
      
      return {
        customer: customer.name,
        sales: totalSales,
        collections: totalCollections,
        balance: parseFloat(customer.currentBalance || "0")
      };
    }).filter(item => item.sales > 0 || item.collections > 0);

    toast({
      title: t("Customer Report Generated", "வாடிக்கையாளர் அறிக்கை உருவாக்கப்பட்டது"),
      description: t(`${customerStats.length} customers analyzed`, `${customerStats.length} வாடிக்கையாளர்கள் பகுப்பாய்வு செய்யப்பட்டன`),
    });
  };

  const reportCards = [
    {
      title: t("Sales Report", "விற்பனை அறிக்கை"),
      description: t("Daily, weekly, and monthly sales analysis", "தினசரி, வாராந்திர, மற்றும் மாதாந்திர விற்பனை பகுப்பாய்வு"),
      icon: TrendingUp,
      color: "blue",
      action: generateSalesReport
    },
    {
      title: t("Purchase Report", "கொள்முதல் அறிக்கை"),
      description: t("Purchase analysis by party and product", "கட்சி மற்றும் தயாரிப்பு வாரியாக கொள்முதல் பகுப்பாய்வு"),
      icon: BarChart3,
      color: "green",
      action: generatePurchaseReport
    },
    {
      title: t("Collection Report", "வசூல் அறிக்கை"),
      description: t("Union collection tracking and outstanding balances", "சங்க வசூல் கண்காணிப்பு மற்றும் மீதமுள்ள தொகைகள்"),
      icon: Banknote,
      color: "orange",
      action: generateCollectionReport
    },
    {
      title: t("Item-wise Report", "பொருள் வாரியான அறிக்கை"),
      description: t("Product performance and inventory analysis", "தயாரிப்பு செயல்திறன் மற்றும் சரக்கு பகுப்பாய்வு"),
      icon: Fish,
      color: "purple",
      action: generateItemWiseReport
    },
    {
      title: t("Party-wise Report", "கட்சி வாரியான அறிக்கை"),
      description: t("Supplier performance and transaction history", "சப்ளையர் செயல்திறன் மற்றும் பரிவர்த்தனை வரலாறு"),
      icon: Handshake,
      color: "teal",
      action: generatePartyWiseReport
    },
    {
      title: t("Customer Report", "வாடிக்கையாளர் அறிக்கை"),
      description: t("Customer transaction history and credit analysis", "வாடிக்கையாளர் பரிவர்த்தனை வரலாறு மற்றும் கடன் பகுப்பாய்வு"),
      icon: Users,
      color: "pink",
      action: generateCustomerReport
    }
  ];

  const getColorClasses = (color: string) => {
    const colorMap = {
      blue: "bg-blue-50 border-blue-200 text-blue-800",
      green: "bg-green-50 border-green-200 text-green-800",
      orange: "bg-orange-50 border-orange-200 text-orange-800",
      purple: "bg-purple-50 border-purple-200 text-purple-800",
      teal: "bg-teal-50 border-teal-200 text-teal-800",
      pink: "bg-pink-50 border-pink-200 text-pink-800"
    };
    return colorMap[color as keyof typeof colorMap] || colorMap.blue;
  };

  const getButtonColorClasses = (color: string) => {
    const colorMap = {
      blue: "bg-blue-600 hover:bg-blue-700",
      green: "bg-green-600 hover:bg-green-700",
      orange: "bg-orange-600 hover:bg-orange-700",
      purple: "bg-purple-600 hover:bg-purple-700",
      teal: "bg-teal-600 hover:bg-teal-700",
      pink: "bg-pink-600 hover:bg-pink-700"
    };
    return colorMap[color as keyof typeof colorMap] || colorMap.blue;
  };

  const getIconColorClasses = (color: string) => {
    const colorMap = {
      blue: "text-blue-600",
      green: "text-green-600",
      orange: "text-orange-600",
      purple: "text-purple-600",
      teal: "text-teal-600",
      pink: "text-pink-600"
    };
    return colorMap[color as keyof typeof colorMap] || colorMap.blue;
  };

  return (
    <div className="bg-white rounded-lg shadow-md p-6">
      <h2 className="text-2xl font-bold text-gray-800 mb-6">
        {t("Reports", "அறிக்கைகள்")}
      </h2>

      {/* Date Range Filter */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <Filter className="h-5 w-5" />
            <span>{t("Report Filters", "அறிக்கை வடிகட்டிகள்")}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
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
              <Button variant="outline" className="w-full">
                <Calendar className="h-4 w-4 mr-2" />
                {t("Apply Filter", "வடிகட்டி பயன்படுத்து")}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Report Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {reportCards.map((report, index) => {
          const Icon = report.icon;
          return (
            <Card key={index} className={`${getColorClasses(report.color)} border transition-all duration-200 hover:shadow-lg`}>
              <CardContent className="p-6">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-semibold text-lg">{report.title}</h3>
                  <Icon className={`h-6 w-6 ${getIconColorClasses(report.color)}`} />
                </div>
                <p className="text-sm mb-4 opacity-80">
                  {report.description}
                </p>
                <Button 
                  onClick={report.action}
                  className={`w-full text-white ${getButtonColorClasses(report.color)}`}
                >
                  <Download className="h-4 w-4 mr-2" />
                  {t("Generate Report", "அறிக்கை உருவாக்கு")}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Quick Stats */}
      <div className="mt-8">
        <Tabs defaultValue="overview" className="w-full">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="overview">{t("Overview", "மேலோட்டம்")}</TabsTrigger>
            <TabsTrigger value="sales">{t("Sales", "விற்பனை")}</TabsTrigger>
            <TabsTrigger value="purchases">{t("Purchases", "கொள்முதல்")}</TabsTrigger>
            <TabsTrigger value="collections">{t("Collections", "வசூல்")}</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="mt-6">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <Card>
                <CardContent className="p-4">
                  <div className="text-sm text-gray-600">{t("Total Sales", "மொத்த விற்பனை")}</div>
                  <div className="text-2xl font-bold text-blue-600">
                    ₹{sales.reduce((sum, sale) => sum + parseFloat(sale.total || "0"), 0).toFixed(2)}
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <div className="text-sm text-gray-600">{t("Total Purchases", "மொத்த கொள்முதல்")}</div>
                  <div className="text-2xl font-bold text-green-600">
                    ₹{purchases.reduce((sum, purchase) => sum + parseFloat(purchase.total || "0"), 0).toFixed(2)}
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <div className="text-sm text-gray-600">{t("Collections", "வசூல்கள்")}</div>
                  <div className="text-2xl font-bold text-orange-600">
                    ₹{collections.reduce((sum, collection) => sum + parseFloat(collection.amount || "0"), 0).toFixed(2)}
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <div className="text-sm text-gray-600">{t("Outstanding", "மீதம்")}</div>
                  <div className="text-2xl font-bold text-red-600">
                    ₹{Math.abs(customers.reduce((sum, customer) => sum + parseFloat(customer.currentBalance || "0"), 0)).toFixed(2)}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="sales" className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle>{t("Sales Summary", "விற்பனை சுருக்கம்")}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-center text-gray-500 py-8">
                  <BarChart3 className="h-12 w-12 mx-auto mb-3 text-gray-300" />
                  <p>{t("Detailed sales analytics will be displayed here", "விரிவான விற்பனை பகுப்பாய்வு இங்கே காட்டப்படும்")}</p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="purchases" className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle>{t("Purchase Summary", "கொள்முதல் சுருக்கம்")}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-center text-gray-500 py-8">
                  <BarChart3 className="h-12 w-12 mx-auto mb-3 text-gray-300" />
                  <p>{t("Detailed purchase analytics will be displayed here", "விரிவான கொள்முதல் பகுப்பாய்வு இங்கே காட்டப்படும்")}</p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="collections" className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle>{t("Collection Summary", "வசூல் சுருக்கம்")}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-center text-gray-500 py-8">
                  <Banknote className="h-12 w-12 mx-auto mb-3 text-gray-300" />
                  <p>{t("Detailed collection analytics will be displayed here", "விரிவான வசூல் பகுப்பாய்வு இங்கே காட்டப்படும்")}</p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
