import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Download, Eye, TrendingUp, ArrowLeft, Filter } from "lucide-react";
import { ReportPreview } from "@/components/report-preview";
import { useToast } from "@/hooks/use-toast";
import { generateEnglishPDF } from "@/utils/english-pdf-generator";
import type { Sale, Customer, Product, Party } from "@shared/schema";
import { Link } from "wouter";

export default function SalesReportPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [dateRange, setDateRange] = useState({
    startDate: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0],
    endDate: new Date().toISOString().split('T')[0]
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
      const saleDate = new Date(sale.saleDate).toISOString().split('T')[0];
      const dateInRange = saleDate >= dateRange.startDate && saleDate <= dateRange.endDate;
      const customerMatch = selectedCustomer === "all" || sale.customerId.toString() === selectedCustomer;
      const partyMatch = selectedParty === "all" || sale.partyId.toString() === selectedParty;
      const productMatch = selectedProduct === "all" || sale.productId.toString() === selectedProduct;
      
      return dateInRange && customerMatch && partyMatch && productMatch;
    });
  };

  const generatePDF = (data: any[], filename: string, headers: string[], title: string) => {
    try {
      generateEnglishPDF(data, filename, headers, title, { dateRange });
      
      toast({
        title: "Report Downloaded",
        description: `${title} has been downloaded successfully in English`,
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
        
        // Debug: Check what we're getting for dates
        console.log('Sale date debug:', sale.saleDate, typeof sale.saleDate);
        
        // Fix date formatting - handle both string and Date objects
        let formattedDate = '';
        try {
          // Handle various date formats
          let dateObj;
          if (typeof sale.saleDate === 'string') {
            // Try parsing the date string directly
            dateObj = new Date(sale.saleDate);
          } else if (sale.saleDate instanceof Date) {
            dateObj = sale.saleDate;
          } else {
            // Last resort: try to convert to string then parse
            dateObj = new Date(String(sale.saleDate));
          }
          
          if (dateObj && !isNaN(dateObj.getTime())) {
            formattedDate = dateObj.toLocaleDateString('en-GB');
          } else {
            // If still invalid, try ISO string format
            const isoDate = new Date(sale.saleDate + 'T00:00:00Z');
            if (isoDate && !isNaN(isoDate.getTime())) {
              formattedDate = isoDate.toLocaleDateString('en-GB');
            } else {
              formattedDate = String(sale.saleDate); // Show raw value for debugging
            }
          }
        } catch (error) {
          console.error('Date parsing error:', error, sale.saleDate);
          formattedDate = String(sale.saleDate); // Show raw value for debugging
        }
        
        return {
          billNo: sale.billNo,
          saleDate: formattedDate,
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
        
        // Fix date formatting for PDF generation too
        let formattedDate = '';
        try {
          // Handle various date formats
          let dateObj;
          if (typeof sale.saleDate === 'string') {
            // Try parsing the date string directly
            dateObj = new Date(sale.saleDate);
          } else if (sale.saleDate instanceof Date) {
            dateObj = sale.saleDate;
          } else {
            // Last resort: try to convert to string then parse
            dateObj = new Date(String(sale.saleDate));
          }
          
          if (dateObj && !isNaN(dateObj.getTime())) {
            formattedDate = dateObj.toLocaleDateString('en-GB');
          } else {
            // If still invalid, try ISO string format
            const isoDate = new Date(sale.saleDate + 'T00:00:00Z');
            if (isoDate && !isNaN(isoDate.getTime())) {
              formattedDate = isoDate.toLocaleDateString('en-GB');
            } else {
              formattedDate = String(sale.saleDate); // Show raw value for debugging
            }
          }
        } catch (error) {
          console.error('Date parsing error:', error, sale.saleDate);
          formattedDate = String(sale.saleDate); // Show raw value for debugging
        }
        
        return {
          'Bill No': sale.billNo,
          'Date': formattedDate,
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
      startDate: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0],
      endDate: new Date().toISOString().split('T')[0]
    });
  };

  const filteredSales = getFilteredSales();
  const totalSales = filteredSales.reduce((sum, sale) => sum + parseFloat(sale.total || "0"), 0);

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center space-x-4">
            <Link href="/reports">
              <Button variant="outline" size="sm">
                <ArrowLeft className="h-4 w-4 mr-2" />
                {t("Back to Reports", "அறிக்கைகளுக்கு திரும்பு")}
              </Button>
            </Link>
            <div className="flex items-center space-x-2">
              <TrendingUp className="h-6 w-6 text-blue-600" />
              <h1 className="text-2xl font-bold text-gray-800">
                {t("Sales Report", "விற்பனை அறிக்கை")}
              </h1>
            </div>
          </div>
        </div>

        {/* Filters */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Filter className="h-5 w-5" />
              <span>{t("Report Filters", "அறிக்கை வடிகட்டிகள்")}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <Label className="text-sm font-medium text-gray-700 mb-1">
                  {t("Start Date", "தொடக்க தேதி")}
                </Label>
                <Input
                  type="date"
                  value={dateRange.startDate}
                  onChange={(e) => setDateRange(prev => ({ ...prev, startDate: e.target.value }))}
                />
              </div>
              <div>
                <Label className="text-sm font-medium text-gray-700 mb-1">
                  {t("End Date", "முடிவு தேதி")}
                </Label>
                <Input
                  type="date"
                  value={dateRange.endDate}
                  onChange={(e) => setDateRange(prev => ({ ...prev, endDate: e.target.value }))}
                />
              </div>
              <div>
                <Label className="text-sm font-medium text-gray-700 mb-1">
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
              <div>
                <Label className="text-sm font-medium text-gray-700 mb-1">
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
              <div>
                <Label className="text-sm font-medium text-gray-700 mb-1">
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
                        {product.tamilName} ({product.englishName})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-end space-x-2">
                <Button variant="outline" onClick={clearFilters} className="flex-1">
                  {t("Clear Filters", "வடிகட்டிகளை அழிக்கவும்")}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Summary */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          <Card>
            <CardContent className="p-4">
              <div className="text-sm text-gray-600">{t("Total Records", "மொத்த பதிவுகள்")}</div>
              <div className="text-2xl font-bold text-blue-600">{filteredSales.length}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-sm text-gray-600">{t("Total Sales", "மொத்த விற்பனை")}</div>
              <div className="text-2xl font-bold text-green-600">₹{totalSales.toFixed(2)}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-sm text-gray-600">{t("Average Sale", "சராசரி விற்பனை")}</div>
              <div className="text-2xl font-bold text-purple-600">
                ₹{filteredSales.length > 0 ? (totalSales / filteredSales.length).toFixed(2) : '0.00'}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Actions */}
        <Card>
          <CardContent className="p-6">
            <div className="flex justify-center space-x-4">
              <Button onClick={handlePreview} variant="outline" size="lg">
                <Eye className="h-5 w-5 mr-2" />
                {t("Preview Report", "அறிக்கை முன்னோட்டம்")}
              </Button>
              <Button onClick={generateSalesReport} size="lg" className="bg-blue-600 hover:bg-blue-700">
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