import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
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
  Eye
} from "lucide-react";
import { format } from "date-fns";
import { generateTamilPDFReport } from "@/utils/tamil-pdf-client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

interface Sale {
  id: number;
  shopId: number;
  billNo: string;
  customerId: number;
  partyId: number;
  productId: number;
  quantity: number;
  rate: number;
  amount: number;
  saleDate: string;
  notes?: string;
  createdAt: string;
}

interface Customer {
  id: number;
  name: string;
  englishName: string;
  placeId?: number;
  outstandingBalance: string;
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
  totalAmount: number;
}

export default function CustomerWiseSalesPage() {
  const { t, language } = useLanguage();
  const [dateRange, setDateRange] = useState({
    startDate: format(new Date(), 'yyyy-MM-dd'),
    endDate: format(new Date(), 'yyyy-MM-dd')
  });
  const [selectedCustomer, setSelectedCustomer] = useState<string>("all");
  const [selectedPlace, setSelectedPlace] = useState<string>("all");
  const [previewData, setPreviewData] = useState<CustomerSalesGroup[]>([]);
  const [showPreview, setShowPreview] = useState(false);

  // Fetch data
  const { data: sales = [] } = useQuery<Sale[]>({
    queryKey: ["/api/sales"]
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

  // Filter and group sales data
  const filteredSales = sales.filter(sale => {
    const saleDate = new Date(sale.saleDate).toISOString().split('T')[0];
    const isInDateRange = saleDate >= dateRange.startDate && saleDate <= dateRange.endDate;
    
    if (!isInDateRange) return false;
    
    if (selectedCustomer && selectedCustomer !== "all" && sale.customerId !== parseInt(selectedCustomer)) return false;
    
    if (selectedPlace && selectedPlace !== "all") {
      const customer = customers.find(c => c.id === sale.customerId);
      if (!customer || customer.placeId !== parseInt(selectedPlace)) return false;
    }
    
    return true;
  });

  // Group sales by customer
  const customerSalesGroups: CustomerSalesGroup[] = [];
  const customerGroups = new Map<number, Sale[]>();

  filteredSales.forEach(sale => {
    if (!customerGroups.has(sale.customerId)) {
      customerGroups.set(sale.customerId, []);
    }
    customerGroups.get(sale.customerId)?.push(sale);
  });

  customerGroups.forEach((salesList, customerId) => {
    const customer = customers.find(c => c.id === customerId);
    if (!customer) return;

    const place = customer.placeId ? places.find(p => p.id === customer.placeId) : undefined;
    
    const enrichedSales = salesList.map(sale => ({
      ...sale,
      party: parties.find(p => p.id === sale.partyId) || { id: 0, name: "Unknown Party", englishName: "Unknown Party" },
      product: products.find(p => p.id === sale.productId) || { id: 0, tamilName: "Unknown Product", englishName: "Unknown Product", rate: 0 }
    }));

    const totalAmount = enrichedSales.reduce((sum, sale) => sum + Number(sale.amount || 0), 0);

    customerSalesGroups.push({
      customer,
      place,
      sales: enrichedSales,
      totalAmount
    });
  });

  // Sort by customer name
  customerSalesGroups.sort((a, b) => a.customer.name.localeCompare(b.customer.name));

  // Calculate summary statistics
  const totalCustomers = customerSalesGroups.length;
  const totalSales = filteredSales.length;
  const totalAmount = customerSalesGroups.reduce((sum, group) => sum + Number(group.totalAmount || 0), 0);

  const generatePDF = async () => {
    const reportData = {
      title: language === 'tamil' ? 'வாடிக்கையாளர் வாரியான விற்பனை அறிக்கை' : 'Customer wise Sales View',
      dateRange: `${dateRange.startDate} to ${dateRange.endDate}`,
      data: customerSalesGroups,
      language,
      summary: {
        totalCustomers,
        totalSales,
        totalAmount
      }
    };

    await generateTamilPDFReport(
      'customer-wise-sales',
      reportData,
      language === 'tamil' ? 'வாடிக்கையாளர் வாரியான விற்பனை அறிக்கை' : 'Customer wise Sales View',
      language === 'tamil' ? 'வாடிக்கையாளர்_வாரியான_விற்பனை_அறிக்கை.pdf' : 'customer_wise_sales_report.pdf'
    );
  };

  const showPreviewModal = () => {
    setPreviewData(customerSalesGroups);
    setShowPreview(true);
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
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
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
                        {language === 'tamil' ? place.tamilName : place.englishName}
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
                    {customers.map(customer => (
                      <SelectItem key={customer.id} value={customer.id.toString()}>
                        {language === 'tamil' ? customer.name : customer.englishName}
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
                  <div>
                    <CardTitle className="text-xl text-blue-800">
                      {language === 'tamil' ? group.customer.name : group.customer.englishName}
                    </CardTitle>
                    {group.place && (
                      <p className="text-sm text-gray-600 mt-1">
                        {t("Place", "இடம்")}: {language === 'tamil' ? group.place.tamilName : group.place.englishName}
                      </p>
                    )}
                  </div>
                  <Badge variant="secondary" className="text-lg px-4 py-2">
                    ₹{Number(group.totalAmount || 0).toFixed(2)}
                  </Badge>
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
                              {language === 'tamil' ? sale.product.tamilName : sale.product.englishName}
                            </div>
                            <div className="text-sm text-gray-600">
                              ₹{Number(sale.rate || 0).toFixed(2)}
                            </div>
                          </td>
                          <td className="border border-gray-300 p-3">
                            {language === 'tamil' ? sale.party.name : (sale.party.englishName || sale.party.name)}
                          </td>
                          <td className="border border-gray-300 p-3 text-right font-medium">
                            {Number(sale.quantity || 0).toFixed(2)}
                          </td>
                          <td className="border border-gray-300 p-3 text-right font-bold">
                            ₹{Number(sale.amount || 0).toFixed(2)}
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

        {/* Preview Modal */}
        <Dialog open={showPreview} onOpenChange={setShowPreview}>
          <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{t("Customer wise Sales Preview", "வாடிக்கையாளர் வாரியான விற்பனை முன்னோட்டம்")}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="text-center border-b pb-4">
                <h2 className="text-2xl font-bold">
                  {t("Customer wise Sales View", "வாடிக்கையாளர் வாரியான விற்பனை பார்வை")}
                </h2>
                <p className="text-gray-600">
                  {t("Date Range", "தேதி வரம்பு")}: {dateRange.startDate} {t("to", "முதல்")} {dateRange.endDate}
                </p>
              </div>
              
              <div className="space-y-4">
                {previewData.map((group) => (
                  <div key={group.customer.id} className="border rounded p-4">
                    <div className="flex justify-between items-center mb-2">
                      <h3 className="font-bold text-lg">
                        {language === 'tamil' ? group.customer.name : group.customer.englishName}
                      </h3>
                      <span className="font-bold">₹{Number(group.totalAmount || 0).toFixed(2)}</span>
                    </div>
                    {group.place && (
                      <p className="text-sm text-gray-600 mb-2">
                        {language === 'tamil' ? group.place.tamilName : group.place.englishName}
                      </p>
                    )}
                    <div className="text-sm space-y-1">
                      {group.sales.map((sale) => (
                        <div key={sale.id} className="flex justify-between">
                          <span>
                            {sale.billNo} - {language === 'tamil' ? sale.product.tamilName : sale.product.englishName} 
                            ({Number(sale.quantity || 0).toFixed(2)})
                          </span>
                          <span>₹{Number(sale.amount || 0).toFixed(2)}</span>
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