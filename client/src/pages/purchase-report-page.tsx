import { useState } from "react";
import { istToday } from "@/lib/date";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Download, Eye, BarChart3, ArrowLeft, Filter } from "lucide-react";
import { InlineReportTable } from "@/components/inline-report-table";
import { ReportPreview } from "@/components/report-preview";
import { useToast } from "@/hooks/use-toast";
import { generateReportPDF } from "@/utils/document-print";
import type { Purchase, Product, Party } from "@shared/schema";
import { Link } from "wouter";

export default function PurchaseReportPage() {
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
  const [selectedParty, setSelectedParty] = useState<string>("all");
  const [selectedProduct, setSelectedProduct] = useState<string>("all");

  const { data: purchases = [] } = useQuery<Purchase[]>({
    queryKey: ["/api/purchases"],
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const getFilteredPurchases = () => {
    return purchases.filter(purchase => {
      const purchaseDate = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(purchase.purchaseDate));
      const dateInRange = purchaseDate >= dateRange.startDate && purchaseDate <= dateRange.endDate;
      const partyMatch = selectedParty === "all" || purchase.partyId.toString() === selectedParty;
      const productMatch = selectedProduct === "all" || purchase.productId.toString() === selectedProduct;
      
      return dateInRange && partyMatch && productMatch;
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
      const filteredPurchases = getFilteredPurchases();
      if (filteredPurchases.length === 0) {
        toast({
          title: t("No Data", "தரவு இல்லை"),
          description: t("No purchases found for the selected criteria", "தேர்ந்தெடுக்கப்பட்ட அளவுகோல்களுக்கு கொள்முதல் இல்லை"),
          variant: "destructive",
        });
        return;
      }
      
      const data = filteredPurchases.map(purchase => {
        const product = products.find(p => p.id === purchase.productId);
        const party = parties.find(p => p.id === purchase.partyId);
        
        return {
          purchaseDate: new Date(purchase.purchaseDate).toLocaleDateString('en-GB'),
          party: party?.name || '',
          productTamil: product?.tamilName || '',
          productEnglish: product?.englishName || '',
          quantity: parseFloat(purchase.quantity),
          price: parseFloat(purchase.price),
          total: parseFloat(purchase.total)
        };
      });
      
      setPreviewData(data);
      setPreviewTitle(t('Purchase Report', 'கொள்முதல் அறிக்கை'));
      setPreviewColumns([
        { key: 'purchaseDate', label: 'Date', labelTamil: 'தேதி' },
        { key: 'party', label: 'Party', labelTamil: 'கட்சி' },
        { key: 'productTamil', label: 'Product Tamil', labelTamil: 'தயாரிப்பு தமிழ்' },
        { key: 'productEnglish', label: 'Product English', labelTamil: 'தயாரிப்பு ஆங்கிலம்' },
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

  const generatePurchaseReport = () => {
    try {
      const filteredPurchases = getFilteredPurchases();
      if (filteredPurchases.length === 0) {
        toast({
          title: t("No Data", "தரவு இல்லை"),
          description: t("No purchases found for the selected date range", "தேர்ந்தெடுக்கப்பட்ட தேதி வரம்பில் கொள்முதல் இல்லை"),
          variant: "destructive",
        });
        return;
      }

      const csvData = filteredPurchases.map(purchase => {
        const product = products.find(p => p.id === purchase.productId);
        const party = parties.find(p => p.id === purchase.partyId);
        
        return {
          'Date': new Date(purchase.purchaseDate).toLocaleDateString('en-GB'),
          'Party': party?.name || '',
          'Product Tamil': product?.tamilName || '',
          'Product English': product?.englishName || '',
          'Quantity': purchase.quantity,
          'Price': purchase.price,
          'Total': purchase.total
        };
      });

      const headers = ['Date', 'Party', 'Product Tamil', 'Product English', 'Quantity', 'Price', 'Total'];
      generatePDF(csvData, 'purchase_report', headers, t('Purchase Report', 'கொள்முதல் அறிக்கை'));

      const totalPurchases = filteredPurchases.reduce((sum, purchase) => sum + parseFloat(purchase.total || "0"), 0);

      toast({
        title: t("Purchase Report Downloaded", "கொள்முதல் அறிக்கை பதிவிறக்கப்பட்டது"),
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

  const clearFilters = () => {
    setSelectedParty("all");
    setSelectedProduct("all");
    setDateRange({
      startDate: istToday().slice(0,8)+'01',
      endDate: istToday()
    });
  };

  const filteredPurchases = getFilteredPurchases();
  const totalPurchases = filteredPurchases.reduce((sum, purchase) => sum + parseFloat(purchase.total || "0"), 0);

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
              <BarChart3 className="h-6 w-6 text-green-600" />
              <h1 className="min-w-0 break-words text-xl font-bold leading-snug text-gray-800 sm:text-2xl">
                {t("Purchase Report", "கொள்முதல் அறிக்கை")}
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
              <div className="min-w-0 text-lg font-bold tabular-nums [overflow-wrap:anywhere] sm:text-2xl text-green-600">{filteredPurchases.length}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="min-w-0 p-3 sm:p-4">
              <div className="break-words text-xs leading-snug text-gray-600 sm:text-sm">{t("Total Purchases", "மொத்த கொள்முதல்")}</div>
              <div className="min-w-0 text-lg font-bold tabular-nums [overflow-wrap:anywhere] sm:text-2xl text-blue-600">₹{totalPurchases.toFixed(2)}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="min-w-0 p-3 sm:p-4">
              <div className="break-words text-xs leading-snug text-gray-600 sm:text-sm">{t("Average Purchase", "சராசரி கொள்முதல்")}</div>
              <div className="min-w-0 text-lg font-bold tabular-nums [overflow-wrap:anywhere] sm:text-2xl text-purple-600">
                ₹{filteredPurchases.length > 0 ? (totalPurchases / filteredPurchases.length).toFixed(2) : '0.00'}
              </div>
            </CardContent>
          </Card>
        </div>

        <InlineReportTable title={t("Purchases","கொள்முதல்")}
          columns={[{key:'date',label:'Date',labelTamil:'தேதி'},{key:'billNo',label:'Bill No',labelTamil:'பில் எண்'},{key:'party',label:'Supplier',labelTamil:'சப்ளையர்'},{key:'product',label:'Product',labelTamil:'பொருள்'},{key:'quantity',label:'Qty',labelTamil:'அளவு',numeric:true},{key:'total',label:'Total',labelTamil:'மொத்தம்',numeric:true},{key:'net',label:'Net Payable',labelTamil:'நிகரம்',numeric:true}]}
          rows={filteredPurchases.map(p=>({date:new Date(p.purchaseDate).toLocaleDateString('en-GB'),billNo:(p as any).billNumber||'-',party:parties.find(x=>x.id===p.partyId)?.name||'-',product:products.find(x=>x.id===p.productId)?.tamilName||'-',quantity:p.quantity,total:`₹${parseFloat(p.total).toFixed(2)}`,net:`₹${parseFloat((p as any).netAmount||p.total).toFixed(2)}`}))} />
        {/* Actions */}
        <Card>
          <CardContent className="p-3 sm:p-6">
            <div className="flex flex-wrap justify-center gap-2 sm:gap-4">
              <Button onClick={handlePreview} variant="outline" size="lg" className="min-h-[44px] min-w-[148px] flex-1 whitespace-normal sm:flex-none">
                <Eye className="h-5 w-5 mr-2" />
                {t("Preview Report", "அறிக்கை முன்னோட்டம்")}
              </Button>
              <Button onClick={generatePurchaseReport} size="lg" className="min-h-[44px] min-w-[148px] flex-1 whitespace-normal sm:flex-none bg-green-600 hover:bg-green-700">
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