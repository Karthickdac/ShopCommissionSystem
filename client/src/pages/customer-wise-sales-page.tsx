import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { 
  FileText, 
  Calendar, 
  User, 
  Package, 
  IndianRupee,
  Download,
  Filter,
  Eye,
  Printer
} from "lucide-react";
import { format } from "date-fns";
import { generateReportPDF, printReportDocument } from "@/utils/document-print";
import { useShop } from "@/hooks/use-shop";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { CustomerPosBill } from "@/components/customer-pos-bill";

interface Sale {
  id: number;
  shopId: number;
  billNo: string;
  customerId: number;
  partyId: number;
  productId: number;
  quantity: string;
  price: string;
  total: string;
  saleDate: string;
  notes?: string;
  createdAt: string;
}

interface Collection {
  id: number;
  shopId: number;
  customerId: number;
  amount: string;
  collectionDate: string;
  notes?: string;
  createdAt: string;
}

interface Customer {
  id: number;
  name: string;
  englishName: string;
  placeId?: number;
  outstandingBalance: string;
  currentBalance?: string;
  balance?: string;
}

interface Party {
  id: number;
  name: string;
  englishName?: string;
}

interface Product {
  id: number;
  tamilName: string;
  englishName: string;
  rate: number;
}

interface Place {
  id: number;
  tamilName: string;
  englishName: string;
}

interface CustomerSalesGroup {
  customer: Customer;
  place?: Place;
  sales: (Sale & { party: Party; product: Product })[];
  collections: Collection[];
  totalAmount: number;
  totalCollections: number;
  previousBalance: number;
  closingBalance: number;
}

export default function CustomerWiseSalesPage() {
  const { t, language } = useLanguage();
  const { shop } = useShop();
  const { toast } = useToast();
  const [dateRange, setDateRange] = useState({
    startDate: format(new Date(), 'yyyy-MM-dd'),
    endDate: format(new Date(), 'yyyy-MM-dd')
  });
  const [selectedCustomer, setSelectedCustomer] = useState<string>("all");
  const [selectedPlace, setSelectedPlace] = useState<string>("all");

  const [previewData, setPreviewData] = useState<CustomerSalesGroup[]>([]);
  const [showPreview, setShowPreview] = useState(false);
  const [selectedCustomerBill, setSelectedCustomerBill] = useState<CustomerSalesGroup | null>(null);

  // Reset customer selection when place changes
  useEffect(() => {
    if (selectedPlace !== "all") {
      setSelectedCustomer("all");
    }
  }, [selectedPlace]);

  // Fetch data
  const { data: sales = [] } = useQuery<Sale[]>({
    queryKey: ["/api/sales"]
  });

  const { data: collections = [] } = useQuery<Collection[]>({
    queryKey: ["/api/collections"]
  });

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: ["/api/customers"]
  });

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"]
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"]
  });

  const { data: places = [] } = useQuery<Place[]>({
    queryKey: ["/api/places"]
  });

  // Filter customers based on selected place
  const filteredCustomers = selectedPlace === "all" 
    ? customers 
    : customers.filter(customer => customer.placeId === parseInt(selectedPlace));

  // Filter and group sales data
  const filteredSales = sales.filter(sale => {
    const saleDate = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(sale.saleDate));
    const isInDateRange = saleDate >= dateRange.startDate && saleDate <= dateRange.endDate;
    
    if (!isInDateRange) return false;
    
    if (selectedCustomer && selectedCustomer !== "all" && sale.customerId !== parseInt(selectedCustomer)) return false;
    
    if (selectedPlace && selectedPlace !== "all") {
      const customer = customers.find(c => c.id === sale.customerId);
      if (!customer || customer.placeId !== parseInt(selectedPlace)) return false;
    }
    
    return true;
  });

  // Group sales and collections by customer
  const customerSalesGroups: CustomerSalesGroup[] = [];
  const customerGroups = new Map<number, Sale[]>();
  const customerIdsWithActivity = new Set<number>();

  // Add customers with sales
  filteredSales.forEach(sale => {
    customerIdsWithActivity.add(sale.customerId);
    if (!customerGroups.has(sale.customerId)) {
      customerGroups.set(sale.customerId, []);
    }
    customerGroups.get(sale.customerId)?.push(sale);
  });

  // Add customers with collections but no sales
  const filteredCollections = collections.filter(collection => {
    const collectionDate = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(collection.collectionDate));
    return collectionDate >= dateRange.startDate && collectionDate <= dateRange.endDate;
  });

  filteredCollections.forEach(collection => {
    customerIdsWithActivity.add(collection.customerId);
    if (!customerGroups.has(collection.customerId)) {
      customerGroups.set(collection.customerId, []);
    }
  });

  // Apply customer and place filters
  const filteredCustomerIds = Array.from(customerIdsWithActivity).filter(customerId => {
    if (selectedCustomer && selectedCustomer !== "all" && customerId !== parseInt(selectedCustomer)) {
      return false;
    }
    
    if (selectedPlace && selectedPlace !== "all") {
      const customer = customers.find(c => c.id === customerId);
      if (!customer || customer.placeId !== parseInt(selectedPlace)) {
        return false;
      }
    }
    
    return true;
  });

  filteredCustomerIds.forEach((customerId) => {
    const salesList = customerGroups.get(customerId) || [];
    const customer = customers.find(c => c.id === customerId);
    if (!customer) return;

    const place = customer.placeId ? places.find(p => p.id === customer.placeId) : undefined;
    
    const enrichedSales = salesList.map(sale => ({
      ...sale,
      party: parties.find(p => p.id === sale.partyId) || { id: 0, name: "Unknown Party", englishName: "Unknown Party" },
      product: products.find(p => p.id === sale.productId) || { id: 0, tamilName: "Unknown Product", englishName: "Unknown Product", rate: 0 }
    }));

    // Get collections for this customer in the date range
    const customerCollections = collections.filter(collection => {
      const collectionDate = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(collection.collectionDate));
      return collection.customerId === customerId && 
             collectionDate >= dateRange.startDate && 
             collectionDate <= dateRange.endDate;
    });

    const totalAmount = enrichedSales.reduce((sum, sale) => sum + Number(sale.total || 0), 0);
    const totalCollections = customerCollections.reduce((sum, collection) => sum + Number(collection.amount || 0), 0);
    
    // Calculate previous balance (balance before the date range, excluding date range transactions)
    const currentBalance = parseFloat(customer.currentBalance || customer.balance || "0");
    
    // Get all sales and collections BEFORE the start date
    const salesBeforeRange = sales.filter(sale => {
      const saleDate = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(sale.saleDate));
      return sale.customerId === customerId && saleDate < dateRange.startDate;
    });
    
    const collectionsBeforeRange = collections.filter(collection => {
      const collectionDate = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(collection.collectionDate));
      return collection.customerId === customerId && collectionDate < dateRange.startDate;
    });
    
    // Previous balance = current balance - (sales in range) + (collections in range)
    // This gives us the balance at the start of the date range
    const previousBalance = currentBalance - totalAmount + totalCollections;
    const closingBalance = currentBalance;

    customerSalesGroups.push({
      customer,
      place,
      sales: enrichedSales,
      collections: customerCollections,
      totalAmount,
      totalCollections,
      previousBalance,
      closingBalance
    });
  });

  // Sort by customer name
  customerSalesGroups.sort((a, b) => a.customer.name.localeCompare(b.customer.name));

  // Calculate summary statistics
  const totalCustomers = customerSalesGroups.length;
  const totalSales = filteredSales.length;
  const totalAmount = customerSalesGroups.reduce((sum, group) => sum + Number(group.totalAmount || 0), 0);

  const generatePDF = async () => {
    try {
      // Convert customerSalesGroups to the format expected by generateEnglishPDF
      const reportData = customerSalesGroups.flatMap(group => 
        group.sales.map(sale => ({
          'Customer': group.customer.name || group.customer.englishName,
          'Bill No': sale.billNo,
          'Date': sale.saleDate,
          'Product': sale.product?.tamilName || sale.product?.englishName || 'Unknown Product',
          'Party': sale.party?.name || 'Unknown Party',
          'Quantity': sale.quantity,
          'Price': sale.price,
          'Total': sale.total
        }))
      );

      const headers = ['Customer', 'Bill No', 'Date', 'Product', 'Party', 'Quantity', 'Price', 'Total'];
      
      void generateReportPDF(reportData, 'customer_wise_sales_report', headers, 'Customer wise Sales View', { dateRange });
      
      toast({
        title: "Report Downloaded",
        description: "Customer wise Sales View has been downloaded successfully",
      });
    } catch (error) {
      console.error("Error generating PDF:", error);
      toast({
        title: t("Error", "பிழை"),
        description: t("Failed to generate PDF report", "PDF அறிக்கை உருவாக்க முடியவில்லை"),
        variant: "destructive",
      });
    }
  };

  const showPreviewModal = () => {
    setPreviewData(customerSalesGroups);
    setShowPreview(true);
  };

  const handlePrintCustomerBill = (group: CustomerSalesGroup) => {
    setSelectedCustomerBill(group);
  };

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <User className="h-8 w-8 text-blue-600" />
              <h1 className="text-3xl font-bold text-gray-800">
                {t("Customer wise Sales View", "வாடிக்கையாளர் வாரியான விற்பனை பார்வை")}
              </h1>
            </div>
            <div className="flex space-x-3">
              <Button onClick={showPreviewModal} variant="outline" className="flex items-center space-x-2">
                <Eye className="h-4 w-4" />
                <span>{t("Preview", "முன்னோட்டம்")}</span>
              </Button>
              <Button onClick={generatePDF} className="flex items-center space-x-2">
                <Download className="h-4 w-4" />
                <span>{t("Download PDF", "PDF பதிவிறக்கம்")}</span>
              </Button>
            </div>
          </div>
        </div>

        {/* Filters */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Filter className="h-5 w-5" />
              <span>{t("Filters", "வடிகட்டி")}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
              <div>
                <Label>{t("Start Date", "தொடக்க தேதி")}</Label>
                <Input
                  type="date"
                  value={dateRange.startDate}
                  onChange={(e) => setDateRange(prev => ({ ...prev, startDate: e.target.value }))}
                />
              </div>
              <div>
                <Label>{t("End Date", "முடிவு தேதி")}</Label>
                <Input
                  type="date"
                  value={dateRange.endDate}
                  onChange={(e) => setDateRange(prev => ({ ...prev, endDate: e.target.value }))}
                />
              </div>
              <div>
                <Label>{t("Place", "இடம்")}</Label>
                <Select value={selectedPlace} onValueChange={setSelectedPlace}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("All Places", "அனைத்து இடங்கள்")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("All Places", "அனைத்து இடங்கள்")}</SelectItem>
                    {places.map(place => (
                      <SelectItem key={place.id} value={place.id.toString()}>
                        {place.tamilName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>{t("Customer", "வாடிக்கையாளர்")}</Label>
                <Select value={selectedCustomer} onValueChange={setSelectedCustomer}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("All Customers", "அனைத்து வாடிக்கையாளர்கள்")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("All Customers", "அனைத்து வாடிக்கையாளர்கள்")}</SelectItem>
                    {filteredCustomers.map(customer => (
                      <SelectItem key={customer.id} value={customer.id.toString()}>
                        {language === 'ta' ? customer.name : customer.englishName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Summary Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-600">{t("Total Customers", "மொத்த வாடிக்கையாளர்கள்")}</p>
                  <p className="text-3xl font-bold text-blue-600">{totalCustomers}</p>
                </div>
                <User className="h-12 w-12 text-blue-500 opacity-20" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-600">{t("Total Sales", "மொத்த விற்பனை")}</p>
                  <p className="text-3xl font-bold text-green-600">{totalSales}</p>
                </div>
                <Package className="h-12 w-12 text-green-500 opacity-20" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-600">{t("Total Amount", "மொத்த தொகை")}</p>
                  <p className="text-3xl font-bold text-purple-600">₹{Number(totalAmount).toFixed(2)}</p>
                </div>
                <IndianRupee className="h-12 w-12 text-purple-500 opacity-20" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Customer Sales Groups */}
        <div className="space-y-6">
          {customerSalesGroups.map((group, groupIndex) => (
            <Card key={group.customer.id} className="border-l-4 border-l-blue-500">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div className="flex-1">
                    <CardTitle className="text-xl text-blue-800">
                      {group.customer.name}
                    </CardTitle>
                    {group.place && (
                      <p className="text-sm text-gray-600 mt-1">
                        {t("Place", "இடம்")}: {group.place.tamilName}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <Button
                      onClick={() => handlePrintCustomerBill(group)}
                      variant="outline"
                      size="sm"
                      className="flex items-center gap-2"
                      data-testid={`button-print-customer-${group.customer.id}`}
                    >
                      <Printer className="h-4 w-4" />
                      {t("Print", "அச்சிடு")}
                    </Button>
                    <Badge variant="secondary" className="text-lg px-4 py-2">
                      ₹{Number(group.totalAmount || 0).toFixed(2)}
                    </Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="bg-gray-50">
                        <th className="border border-gray-300 p-3 text-left font-semibold">
                          {t("Bill No & Date", "பில் எண் & தேதி")}
                        </th>
                        <th className="border border-gray-300 p-3 text-left font-semibold">
                          {t("Product", "விளை")}
                        </th>
                        <th className="border border-gray-300 p-3 text-left font-semibold">
                          {t("Party", "விபரம்")}
                        </th>
                        <th className="border border-gray-300 p-3 text-right font-semibold">
                          {t("Qty", "அளவு")}
                        </th>
                        <th className="border border-gray-300 p-3 text-right font-semibold">
                          {t("Amount", "தொகை")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.sales.map((sale, saleIndex) => (
                        <tr key={sale.id} className="hover:bg-gray-50">
                          <td className="border border-gray-300 p-3">
                            <div className="font-medium">{sale.billNo}</div>
                            <div className="text-sm text-gray-600">
                              {format(new Date(sale.saleDate), 'dd-MMM-yy')}
                            </div>
                          </td>
                          <td className="border border-gray-300 p-3">
                            <div className="font-medium">
                              {sale.product.tamilName}
                            </div>
                            <div className="text-sm text-gray-600">
                              ₹{Number(sale.price || 0).toFixed(2)}
                            </div>
                          </td>
                          <td className="border border-gray-300 p-3">
                            {sale.party.name}
                          </td>
                          <td className="border border-gray-300 p-3 text-right font-medium">
                            {Number(sale.quantity || 0).toFixed(2)}
                          </td>
                          <td className="border border-gray-300 p-3 text-right font-bold">
                            ₹{Number(sale.total || 0).toFixed(2)}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-blue-50 font-bold">
                        <td colSpan={4} className="border border-gray-300 p-3 text-right">
                          {t("Total Amount", "பில் தொகை")}:
                        </td>
                        <td className="border border-gray-300 p-3 text-right text-blue-800">
                          ₹{Number(group.totalAmount || 0).toFixed(2)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                
                {groupIndex < customerSalesGroups.length - 1 && (
                  <Separator className="mt-6" />
                )}
              </CardContent>
            </Card>
          ))}
        </div>

        {customerSalesGroups.length === 0 && (
          <Card>
            <CardContent className="p-12 text-center">
              <FileText className="h-16 w-16 text-gray-400 mx-auto mb-4" />
              <h3 className="text-xl font-semibold text-gray-600 mb-2">
                {t("No Sales Found", "விற்பனை கிடைக்கவில்லை")}
              </h3>
              <p className="text-gray-500">
                {t("No sales found for the selected criteria", "தேர்ந்தெடுக்கப்பட்ட அளவுகோல்களுக்கு விற்பனை எதுவும் கிடைக்கவில்லை")}
              </p>
            </CardContent>
          </Card>
        )}

        {/* Customer POS Bill Modal */}
        {selectedCustomerBill && (
          <CustomerPosBill
            isOpen={!!selectedCustomerBill}
            onClose={() => setSelectedCustomerBill(null)}
            customer={selectedCustomerBill.customer}
            sales={selectedCustomerBill.sales}
            collections={selectedCustomerBill.collections}
            previousBalance={selectedCustomerBill.previousBalance}
            totalSales={selectedCustomerBill.totalAmount}
            totalCollections={selectedCustomerBill.totalCollections}
            closingBalance={selectedCustomerBill.closingBalance}
            dateRange={dateRange}
          />
        )}

        {/* Preview Modal */}
        <Dialog open={showPreview} onOpenChange={setShowPreview}>
          <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto print:max-w-full print:max-h-full print:overflow-visible">
            <DialogHeader className="print:hidden">
              <div className="flex items-center justify-between">
                <DialogTitle>{t("Customer wise Sales Preview", "வாடிக்கையாளர் வாரியான விற்பனை முன்னோட்டம்")}</DialogTitle>
                <Button 
                  onClick={() => printReportDocument({
                    shop: shop ?? {},
                    titleEn: "Customer Wise Sales Report",
                    titleTa: "வாடிக்கையாளர் வாரியான விற்பனை அறிக்கை",
                    period: `${dateRange.startDate} to ${dateRange.endDate}`,
                    headers: ["Customer / வாடிக்கையாளர்", "Bill No", "Date", "Product / பொருள்", "Quantity (kg)", "Rate", "Amount"],
                    rows: previewData.flatMap((group) => [
                      ...group.sales.map((sale: any) => [
                        group.customer.name || group.customer.englishName, sale.billNo, sale.saleDate,
                        sale.product?.tamilName || sale.product?.englishName || "", sale.quantity, sale.price, sale.total,
                      ]),
                      [`${group.customer.name} — Subtotal`, "", "", "", "", "", group.totalAmount],
                    ]),
                  })} 
                  variant="outline" 
                  size="sm"
                  className="ml-2"
                >
                  <Printer className="h-4 w-4 mr-2" />
                  {t("Print", "அச்சிடு")}
                </Button>
              </div>
            </DialogHeader>
            <div className="space-y-4 print:space-y-2">
              <div className="text-center border-b pb-4 print:border-b-2 print:border-black">
                <h2 className="text-2xl font-bold print:text-3xl">
                  {t("Customer wise Sales View", "வாடிக்கையாளர் வாரியான விற்பனை பார்வை")}
                </h2>
                <p className="text-gray-600 print:text-black print:text-lg">
                  {t("Date Range", "தேதி வரம்பு")}: {dateRange.startDate} {t("to", "முதல்")} {dateRange.endDate}
                </p>
              </div>
              
              <div className="space-y-4">
                {previewData.map((group) => (
                  <div key={group.customer.id} className="border rounded p-4 print:border-2 print:border-black print:rounded-none print:page-break-inside-avoid">
                    <div className="flex justify-between items-center mb-2">
                      <h3 className="font-bold text-lg print:text-xl">
                        {group.customer.name}
                      </h3>
                      <span className="font-bold print:text-lg">₹{Number(group.totalAmount || 0).toFixed(2)}</span>
                    </div>
                    {group.place && (
                      <p className="text-sm text-gray-600 mb-2 print:text-base print:text-black">
                        {group.place.tamilName}
                      </p>
                    )}
                    <div className="text-sm space-y-1 print:text-base print:space-y-2">
                      {group.sales.map((sale) => (
                        <div key={sale.id} className="flex justify-between print:border-b print:border-gray-300 print:pb-1">
                          <span>
                            {sale.billNo} - {sale.product.tamilName} 
                            ({Number(sale.quantity || 0).toFixed(2)})
                          </span>
                          <span>₹{Number(sale.total || 0).toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}