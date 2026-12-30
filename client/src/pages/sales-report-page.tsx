import { useState } from "react";
import { istToday } from "@/lib/date";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Download, Eye, TrendingUp, ArrowLeft, Filter } from "lucide-react";
import { InlineReportTable } from "@/components/inline-report-table";
import { ReportPreview } from "@/components/report-preview";
import { useToast } from "@/hooks/use-toast";
import { generateReportPDF } from "@/utils/document-print";
import { formatDate, parseDate } from "@/utils/date-formatter";
import type { Sale, Customer, Product, Party } from "@shared/schema";
import { Link } from "wouter";

export default function SalesReportPage() {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const [dateRange, setDateRange] = useState({
    startDate: istToday().slice(0,8)+'01',
    endDate: istToday()
  });
  const [previewData, setPreviewData] = useState<any[]>([]);
  const [previewTitle, setPreviewTitle] = useState("");
  const [previewColumns, setPreviewColumns] = useState<any[]>([]);
  const [showPreview, setShowPreview] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<string>("all");
  const [selectedParty, setSelectedParty] = useState<string>("all");
  const [selectedProduct, setSelectedProduct] = useState<string>("all");

  const { data: sales = [] } = useQuery<Sale[]>({
    queryKey: ["/api/sales"],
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

  const getFilteredSales = () => {
    return sales.filter(sale => {
      const saleDateObj = parseDate(sale.saleDate);
      if (!saleDateObj) return false;
      
      const saleDate = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(saleDateObj);
      const dateInRange = saleDate >= dateRange.startDate && saleDate <= dateRange.endDate;
      const customerMatch = selectedCustomer === "all" || sale.customerId.toString() === selectedCustomer;
      const partyMatch = selectedParty === "all" || sale.partyId.toString() === selectedParty;
      const productMatch = selectedProduct === "all" || sale.productId.toString() === selectedProduct;
      
      return dateInRange && customerMatch && partyMatch && productMatch;
    });
  };

  const generatePDF = (data: any[], filename: string, headers: string[], title: string) => {
    try {
      void generateReportPDF(data, filename, headers, title, { dateRange });
      
      toast({
        title: "Report Downloaded",
        description: `${title} has been downloaded successfully`,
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

  const handlePreview = () => {
    try {
      const filteredSales = getFilteredSales();
      if (filteredSales.length === 0) {
        toast({
          title: t("No Data", "தரவு இல்லை"),
          description: t("No sales found for the selected criteria", "தேர்ந்தெடுக்கப்பட்ட அளவுகோல்களுக்கு விற்பனை இல்லை"),
          variant: "destructive",
        });
        return;
      }
      
      const data = filteredSales.map(sale => {
        const customer = customers.find(c => c.id === sale.customerId);
        const product = products.find(p => p.id === sale.productId);
        
        return {
          billNo: sale.billNo,
          saleDate: formatDate(sale.saleDate),
          customer: customer?.name || '',
          productTamil: product?.tamilName || '',
          quantity: parseFloat(sale.quantity),
          price: parseFloat(sale.price),
          total: parseFloat(sale.total)
        };
      });
      
      setPreviewData(data);
      setPreviewTitle(t('Sales Report', 'விற்பனை அறிக்கை'));
      setPreviewColumns([
        { key: 'billNo', label: 'Bill No', labelTamil: 'பில் எண்' },
        { key: 'saleDate', label: 'Date', labelTamil: 'தேதி' },
        { key: 'customer', label: 'Customer', labelTamil: 'வாடிக்கையாளர்' },
        { key: 'productTamil', label: 'Product Tamil', labelTamil: 'தயாரிப்பு தமிழ்' },
        { key: 'quantity', label: 'Quantity', labelTamil: 'அளவு' },
        { key: 'price', label: 'Price', labelTamil: 'விலை' },
        { key: 'total', label: 'Total', labelTamil: 'மொத்தம்' }
      ]);
      
      setShowPreview(true);
    } catch (error) {
      console.error("Error generating preview:", error);
      toast({
        title: t("Error", "பிழை"),
        description: t("Failed to generate preview", "முன்னோட்டம் உருவாக்க முடியவில்லை"),
        variant: "destructive",
      });
    }
  };

  const generateSalesReport = () => {
    try {
      const filteredSales = getFilteredSales();
      if (filteredSales.length === 0) {
        toast({
          title: t("No Data", "தரவு இல்லை"),
          description: t("No sales found for the selected date range", "தேர்ந்தெடுக்கப்பட்ட தேதி வரம்பில் விற்பனை இல்லை"),
          variant: "destructive",
        });
        return;
      }

      const csvData = filteredSales.map(sale => {
        const customer = customers.find(c => c.id === sale.customerId);
        const product = products.find(p => p.id === sale.productId);
        
        return {
          'Bill No': sale.billNo,
          'Date': formatDate(sale.saleDate),
          'Customer': customer?.name || '',
          'Product Tamil': product?.tamilName || '',
          'Quantity': sale.quantity,
          'Price': sale.price,
          'Total': sale.total
        };
      });

      const headers = ['Bill No', 'Date', 'Customer', 'Product Tamil', 'Quantity', 'Price', 'Total'];
      generatePDF(csvData, 'sales_report', headers, t('Sales Report', 'விற்பனை அறிக்கை'));

      const totalSales = filteredSales.reduce((sum, sale) => sum + parseFloat(sale.total || "0"), 0);

      toast({
        title: t("Sales Report Downloaded", "விற்பனை அறிக்கை பதிவிறக்கப்பட்டது"),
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

  const clearFilters = () => {
    setSelectedCustomer("all");
    setSelectedParty("all");
    setSelectedProduct("all");
    setDateRange({
      startDate: istToday().slice(0,8)+'01',
      endDate: istToday()
    });
  };

  const filteredSales = getFilteredSales();
  const totalSales = filteredSales.reduce((sum, sale) => sum + parseFloat(sale.total || "0"), 0);

  return (
    <div className="w-full min-w-0 max-w-full overflow-x-clip bg-gray-50 px-0 pb-[calc(88px+env(safe-area-inset-bottom))] pt-1 lg:pb-6">
      <div className="mx-auto w-full min-w-0 max-w-7xl">
        {/* Header */}
        <div className="mb-4 flex flex-wrap items-center gap-3 sm:mb-6">
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-4">
            <Link href="/reports">
              <Button variant="outline" size="sm" className="min-h-[44px] whitespace-normal">
                <ArrowLeft className="h-4 w-4 mr-2" />
                {t("Back to Reports", "அறிக்கைகளுக்கு திரும்பு")}
              </Button>
            </Link>
            <div className="flex min-w-0 items-center gap-2">
              <TrendingUp className="h-6 w-6 text-blue-600" />
              <h1 className="min-w-0 break-words text-xl font-bold leading-snug text-gray-800 sm:text-2xl">
                {t("Sales Report", "விற்பனை அறிக்கை")}
              </h1>
            </div>
          </div>
        </div>

        {/* Filters */}
        <Card className="mb-4 min-w-0 overflow-hidden sm:mb-6">
          <CardHeader>
            <CardTitle className="flex min-w-0 items-center gap-2">
              <Filter className="h-5 w-5" />
              <span>{t("Report Filters", "அறிக்கை வடிகட்டிகள்")}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
              <div className="min-w-0">
                <Label className="mb-1 block break-words text-sm font-medium leading-snug text-gray-700">
                  {t("Start Date", "தொடக்க தேதி")}
                </Label>
                <Input
                  type="date"
                  value={dateRange.startDate}
                  onChange={(e) => setDateRange(prev => ({ ...prev, startDate: e.target.value }))}
                />
              </div>
              <div className="min-w-0">
                <Label className="mb-1 block break-words text-sm font-medium leading-snug text-gray-700">
                  {t("End Date", "முடிவு தேதி")}
                </Label>
                <Input
                  type="date"
                  value={dateRange.endDate}
                  onChange={(e) => setDateRange(prev => ({ ...prev, endDate: e.target.value }))}
                />
              </div>
              <div className="min-w-0">
                <Label className="mb-1 block break-words text-sm font-medium leading-snug text-gray-700">
                  {t("Customer", "வாடிக்கையாளர்")}
                </Label>
                <Select value={selectedCustomer} onValueChange={setSelectedCustomer}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("All Customers", "அனைத்து வாடிக்கையாளர்கள்")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("All Customers", "அனைத்து வாடிக்கையாளர்கள்")}</SelectItem>
                    {customers.map((customer) => (
                      <SelectItem key={customer.id} value={customer.id.toString()}>
                        {customer.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0">
                <Label className="mb-1 block break-words text-sm font-medium leading-snug text-gray-700">
                  {t("Party", "கட்சி")}
                </Label>
                <Select value={selectedParty} onValueChange={setSelectedParty}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("All Parties", "அனைத்து கட்சிகள்")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("All Parties", "அனைத்து கட்சிகள்")}</SelectItem>
                    {parties.map((party) => (
                      <SelectItem key={party.id} value={party.id.toString()}>
                        {party.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0">
                <Label className="mb-1 block break-words text-sm font-medium leading-snug text-gray-700">
                  {t("Product", "தயாரிப்பு")}
                </Label>
                <Select value={selectedProduct} onValueChange={setSelectedProduct}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("All Products", "அனைத்து தயாரிப்புகள்")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("All Products", "அனைத்து தயாரிப்புகள்")}</SelectItem>
                    {products.map((product) => (
                      <SelectItem key={product.id} value={product.id.toString()}>
                        {language === "ta" ? product.tamilName : product.englishName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex min-w-0 items-end">
                <Button variant="outline" onClick={clearFilters} className="min-h-[44px] w-full flex-1 whitespace-normal">
                  {t("Clear Filters", "வடிகட்டிகளை அழிக்கவும்")}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Summary */}
        <div className="mb-4 grid grid-cols-2 gap-2 sm:mb-6 sm:gap-4 md:grid-cols-3 [&>*:last-child]:col-span-2 md:[&>*:last-child]:col-span-1">
          <Card>
            <CardContent className="min-w-0 p-3 sm:p-4">
              <div className="break-words text-xs leading-snug text-gray-600 sm:text-sm">{t("Total Records", "மொத்த பதிவுகள்")}</div>
              <div className="min-w-0 text-lg font-bold tabular-nums [overflow-wrap:anywhere] sm:text-2xl text-blue-600">{filteredSales.length}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="min-w-0 p-3 sm:p-4">
              <div className="break-words text-xs leading-snug text-gray-600 sm:text-sm">{t("Total Sales", "மொத்த விற்பனை")}</div>
              <div className="min-w-0 text-lg font-bold tabular-nums [overflow-wrap:anywhere] sm:text-2xl text-green-600">₹{totalSales.toFixed(2)}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="min-w-0 p-3 sm:p-4">
              <div className="break-words text-xs leading-snug text-gray-600 sm:text-sm">{t("Average Sale", "சராசரி விற்பனை")}</div>
              <div className="min-w-0 text-lg font-bold tabular-nums [overflow-wrap:anywhere] sm:text-2xl text-purple-600">
                ₹{filteredSales.length > 0 ? (totalSales / filteredSales.length).toFixed(2) : '0.00'}
              </div>
            </CardContent>
          </Card>
        </div>

        <InlineReportTable title={t("Sales","விற்பனை")} totalLabel={t("Total","மொத்தம்")} totalValue={`₹${totalSales.toFixed(2)}`}
          columns={[{key:'billNo',label:'Bill No',labelTamil:'பில் எண்'},{key:'date',label:'Date',labelTamil:'தேதி'},{key:'customer',label:'Customer',labelTamil:'வாடிக்கையாளர்'},{key:'product',label:'Product',labelTamil:'பொருள்'},{key:'quantity',label:'Qty',labelTamil:'அளவு',numeric:true},{key:'price',label:'Price',labelTamil:'விலை',numeric:true},{key:'total',label:'Total',labelTamil:'மொத்தம்',numeric:true}]}
          rows={filteredSales.map(s=>({billNo:s.billNo,date:formatDate(s.saleDate),customer:customers.find(c=>c.id===s.customerId)?.name||'-',product:products.find(p=>p.id===s.productId)?.tamilName||'-',quantity:s.quantity,price:`₹${parseFloat(s.price).toFixed(2)}`,total:`₹${parseFloat(s.total).toFixed(2)}`}))} />
        {/* Actions */}
        <Card>
          <CardContent className="p-3 sm:p-6">
            <div className="flex flex-wrap justify-center gap-2 sm:gap-4">
              <Button onClick={handlePreview} variant="outline" size="lg" className="min-h-[44px] min-w-[148px] flex-1 whitespace-normal sm:flex-none">
                <Eye className="h-5 w-5 mr-2" />
                {t("Preview Report", "அறிக்கை முன்னோட்டம்")}
              </Button>
              <Button onClick={generateSalesReport} size="lg" className="min-h-[44px] min-w-[148px] flex-1 whitespace-normal sm:flex-none bg-blue-600 hover:bg-blue-700">
                <Download className="h-5 w-5 mr-2" />
                {t("Download PDF", "PDF பதிவிறக்கம்")}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Preview Dialog */}
        <ReportPreview
          isOpen={showPreview}
          onClose={() => setShowPreview(false)}
          title={previewTitle}
          data={previewData}
          columns={previewColumns}
        />
      </div>
    </div>
  );
}