import { useState } from "react";
import { istToday } from "@/lib/date";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Download, Eye, Users, ArrowLeft, Filter } from "lucide-react";
import { InlineReportTable } from "@/components/inline-report-table";
import { ReportPreview } from "@/components/report-preview";
import { useToast } from "@/hooks/use-toast";
import { generateReportPDF } from "@/utils/document-print";
import { formatDate, parseDate } from "@/utils/date-formatter";
import type { Sale, Collection, Customer, Place } from "@shared/schema";
import type { CustomerWithBalance } from "@/types/api";
import { Link } from "wouter";

export default function CustomerReportPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [dateRange, setDateRange] = useState({
    startDate: istToday().slice(0,8)+'01',
    endDate: istToday()
  });
  const [previewData, setPreviewData] = useState<any[]>([]);
  const [previewTitle, setPreviewTitle] = useState("");
  const [previewColumns, setPreviewColumns] = useState<any[]>([]);
  const [showPreview, setShowPreview] = useState(false);

  const { data: sales = [] } = useQuery<Sale[]>({
    queryKey: ["/api/sales"],
  });

  const { data: collections = [] } = useQuery<Collection[]>({
    queryKey: ["/api/collections"],
  });

  const { data: customers = [] } = useQuery<CustomerWithBalance[]>({
    queryKey: ["/api/customers"],
  });

  const { data: places = [] } = useQuery<Place[]>({
    queryKey: ["/api/places"],
  });

  const getFilteredData = () => {
    const customerStats = new Map();

    // Initialize all customers
    customers.forEach(customer => {
      const place = places.find(p => p.id === customer.placeId);
      customerStats.set(customer.id, {
        customerId: customer.id,
        customerName: customer.name,
        place: place ? `${place.tamilName} (${place.englishName})` : '',
        mobile: customer.mobile || '',
        aadhar: customer.aadhaar || '',
        currentBalance: parseFloat(String(customer.balance ?? customer.currentBalance ?? "0")),
        totalSalesValue: 0,
        totalSalesQty: 0,
        totalCollections: 0,
        salesCount: 0,
        collectionCount: 0,
        lastSaleDate: null,
        lastCollectionDate: null
      });
    });

    // Process sales data
    sales.forEach(sale => {
      const saleDateObj = parseDate(sale.saleDate);
      if (!saleDateObj) return;
      
      const saleDate = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(saleDateObj);
      if (saleDate >= dateRange.startDate && saleDate <= dateRange.endDate) {
        const customerId = sale.customerId;
        if (customerStats.has(customerId)) {
          const stats = customerStats.get(customerId);
          stats.totalSalesValue += parseFloat(sale.total || "0");
          stats.totalSalesQty += parseFloat(sale.quantity || "0");
          stats.salesCount += 1;
          const currentDate = parseDate(sale.saleDate);
          const lastDate = parseDate(stats.lastSaleDate || 0);
          if (currentDate && lastDate && currentDate > lastDate) {
            stats.lastSaleDate = sale.saleDate;
          } else if (currentDate && !stats.lastSaleDate) {
            stats.lastSaleDate = sale.saleDate;
          }
        }
      }
    });

    // Process collection data
    collections.forEach(collection => {
      const collectionDateObj = parseDate(collection.collectionDate);
      if (!collectionDateObj) return;
      
      const collectionDate = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(collectionDateObj);
      if (collectionDate >= dateRange.startDate && collectionDate <= dateRange.endDate) {
        const customerId = collection.customerId;
        if (customerStats.has(customerId)) {
          const stats = customerStats.get(customerId);
          stats.totalCollections += parseFloat(collection.amount || "0");
          stats.collectionCount += 1;
          const currentDate = parseDate(collection.collectionDate);
          const lastDate = parseDate(stats.lastCollectionDate || 0);
          if (currentDate && lastDate && currentDate > lastDate) {
            stats.lastCollectionDate = collection.collectionDate;
          } else if (currentDate && !stats.lastCollectionDate) {
            stats.lastCollectionDate = collection.collectionDate;
          }
        }
      }
    });

    return Array.from(customerStats.values()).map(stats => ({
      ...stats,
      outstandingAmount: stats.currentBalance,
      avgSaleValue: stats.salesCount > 0 ? stats.totalSalesValue / stats.salesCount : 0,
      avgCollectionValue: stats.collectionCount > 0 ? stats.totalCollections / stats.collectionCount : 0,
      lastSaleDate: stats.lastSaleDate ? formatDate(stats.lastSaleDate) : '',
      lastCollectionDate: stats.lastCollectionDate ? formatDate(stats.lastCollectionDate) : ''
    }));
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
      const data = getFilteredData();
      if (data.length === 0) {
        toast({
          title: t("No Data", "தரவு இல்லை"),
          description: t("No customer data found for the selected criteria", "தேர்ந்தெடுக்கப்பட்ட அளவுகோல்களுக்கு வாடிக்கையாளர் தரவு இல்லை"),
          variant: "destructive",
        });
        return;
      }
      
      setPreviewData(data);
      setPreviewTitle(t('Customer Report', 'வாடிக்கையாளர் அறிக்கை'));
      setPreviewColumns([
        { key: 'customerName', label: 'Customer Name', labelTamil: 'வாடிக்கையாளர் பெயர்' },
        { key: 'place', label: 'Place', labelTamil: 'இடம்' },
        { key: 'mobile', label: 'Mobile', labelTamil: 'மொபைல்' },
        { key: 'totalSalesValue', label: 'Sales Value', labelTamil: 'விற்பனை மதிப்பு' },
        { key: 'totalCollections', label: 'Collections', labelTamil: 'வசூல்' },
        { key: 'currentBalance', label: 'Current Balance', labelTamil: 'தற்போதைய இருப்பு' },
        { key: 'outstandingAmount', label: 'Outstanding', labelTamil: 'நிலுவை' },
        { key: 'salesCount', label: 'Sales Count', labelTamil: 'விற்பனை எண்ணிக்கை' },
        { key: 'lastSaleDate', label: 'Last Sale', labelTamil: 'கடைசி விற்பனை' }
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

  const generateCustomerReport = () => {
    try {
      const data = getFilteredData();
      if (data.length === 0) {
        toast({
          title: t("No Data", "தரவு இல்லை"),
          description: t("No customer data found for the selected date range", "தேர்ந்தெடுக்கப்பட்ட தேதி வரம்பில் வாடிக்கையாளர் தரவு இல்லை"),
          variant: "destructive",
        });
        return;
      }

      const csvData = data.map(customer => ({
        'Customer Name': customer.customerName,
        'Place': customer.place,
        'Mobile': customer.mobile,
        'Sales Value': customer.totalSalesValue.toFixed(2),
        'Collections': customer.totalCollections.toFixed(2),
        'Current Balance': customer.currentBalance.toFixed(2),
        'Outstanding': customer.outstandingAmount.toFixed(2),
        'Sales Count': customer.salesCount.toString(),
        'Last Sale': customer.lastSaleDate
      }));

      const headers = ['Customer Name', 'Place', 'Mobile', 'Sales Value', 'Collections', 'Current Balance', 'Outstanding', 'Sales Count', 'Last Sale'];
      generatePDF(csvData, 'customer_report', headers, 'Customer Report'); // Always use English for PDF

      const totalOutstanding = data.reduce((sum, customer) => sum + customer.outstandingAmount, 0);

      toast({
        title: t("Customer Report Downloaded", "வாடிக்கையாளர் அறிக்கை பதிவிறக்கப்பட்டது"),
        description: t(`Total Outstanding: ₹${totalOutstanding.toFixed(2)} (${data.length} customers)`, 
                      `மொத்த நிலுவை: ₹${totalOutstanding.toFixed(2)} (${data.length} வாடிக்கையாளர்கள்)`),
      });
    } catch (error) {
      console.error("Error generating customer report:", error);
      toast({
        title: t("Error", "பிழை"),
        description: t("Failed to generate customer report", "வாடிக்கையாளர் அறிக்கை உருவாக்க முடியவில்லை"),
        variant: "destructive",
      });
    }
  };

  const clearFilters = () => {
    setDateRange({
      startDate: istToday().slice(0,8)+'01',
      endDate: istToday()
    });
  };

  const data = getFilteredData();
  const totalOutstanding = data.reduce((sum, customer) => sum + customer.outstandingAmount, 0);
  const totalSalesValue = data.reduce((sum, customer) => sum + customer.totalSalesValue, 0);
  const totalCollections = data.reduce((sum, customer) => sum + customer.totalCollections, 0);
  const activeCustomers = data.filter(customer => customer.salesCount > 0).length;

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
              <Users className="h-6 w-6 text-pink-600" />
              <h1 className="min-w-0 break-words text-xl font-bold leading-snug text-gray-800 sm:text-2xl">
                {t("Customer Report", "வாடிக்கையாளர் அறிக்கை")}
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
              <div className="flex min-w-0 items-end">
                <Button variant="outline" onClick={clearFilters} className="min-h-[44px] w-full flex-1 whitespace-normal">
                  {t("Clear Filters", "வடிகட்டிகளை அழிக்கவும்")}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Summary */}
        <div className="mb-4 grid grid-cols-2 gap-2 sm:mb-6 sm:gap-4 md:grid-cols-4">
          <Card>
            <CardContent className="min-w-0 p-3 sm:p-4">
              <div className="break-words text-xs leading-snug text-gray-600 sm:text-sm">{t("Total Customers", "மொத்த வாடிக்கையாளர்கள்")}</div>
              <div className="min-w-0 text-lg font-bold tabular-nums [overflow-wrap:anywhere] sm:text-2xl text-pink-600">{data.length}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="min-w-0 p-3 sm:p-4">
              <div className="break-words text-xs leading-snug text-gray-600 sm:text-sm">{t("Active Customers", "செயலில் உள்ள வாடிக்கையாளர்கள்")}</div>
              <div className="min-w-0 text-lg font-bold tabular-nums [overflow-wrap:anywhere] sm:text-2xl text-green-600">{activeCustomers}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="min-w-0 p-3 sm:p-4">
              <div className="break-words text-xs leading-snug text-gray-600 sm:text-sm">{t("Total Sales Value", "மொத்த விற்பனை மதிப்பு")}</div>
              <div className="min-w-0 text-lg font-bold tabular-nums [overflow-wrap:anywhere] sm:text-2xl text-blue-600">₹{totalSalesValue.toFixed(2)}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="min-w-0 p-3 sm:p-4">
              <div className="break-words text-xs leading-snug text-gray-600 sm:text-sm">{t("Total Outstanding", "மொத்த நிலுவை")}</div>
              <div className={`min-w-0 text-lg font-bold tabular-nums [overflow-wrap:anywhere] sm:text-2xl ${totalOutstanding >= 0 ? 'text-orange-600' : 'text-green-600'}`}>
                ₹{totalOutstanding.toFixed(2)}
              </div>
            </CardContent>
          </Card>
        </div>

        <InlineReportTable title={t("Customers","வாடிக்கையாளர்")}
          columns={[{key:'customerName',label:'Customer',labelTamil:'வாடிக்கையாளர்'},{key:'place',label:'Place',labelTamil:'இடம்'},{key:'totalSalesValue',label:'Sales',labelTamil:'விற்பனை',numeric:true},{key:'totalCollections',label:'Collections',labelTamil:'வசூல்',numeric:true},{key:'currentBalance',label:'Balance',labelTamil:'இருப்பு',numeric:true}]}
          rows={data.map((d:any)=>({...d,totalSalesValue:`₹${Number(d.totalSalesValue||0).toFixed(2)}`,totalCollections:`₹${Number(d.totalCollections||0).toFixed(2)}`,currentBalance:`₹${Number(d.currentBalance||0).toFixed(2)}`}))} />
        {/* Actions */}
        <Card>
          <CardContent className="p-3 sm:p-6">
            <div className="flex flex-wrap justify-center gap-2 sm:gap-4">
              <Button onClick={handlePreview} variant="outline" size="lg" className="min-h-[44px] min-w-[148px] flex-1 whitespace-normal sm:flex-none">
                <Eye className="h-5 w-5 mr-2" />
                {t("Preview Report", "அறிக்கை முன்னோட்டம்")}
              </Button>
              <Button onClick={generateCustomerReport} size="lg" className="min-h-[44px] min-w-[148px] flex-1 whitespace-normal sm:flex-none bg-teal-600 hover:bg-teal-700">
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