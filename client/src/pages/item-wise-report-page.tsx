import { useState, useMemo } from "react";
import { istToday } from "@/lib/date";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Download, Eye, Store, ArrowLeft, Filter, Check, ChevronsUpDown } from "lucide-react";
import { InlineReportTable } from "@/components/inline-report-table";
import { ReportPreview } from "@/components/report-preview";
import { useToast } from "@/hooks/use-toast";
import { generateReportPDF } from "@/utils/document-print";
import type { Sale, Purchase, Product } from "@shared/schema";
import { Link } from "wouter";
import { cn } from "@/lib/utils";

export default function ItemWiseReportPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [dateRange, setDateRange] = useState({
    startDate: istToday().slice(0,8)+'01',
    endDate: istToday()
  });
  const [itemNameFilter, setItemNameFilter] = useState("");
  const [itemDropdownOpen, setItemDropdownOpen] = useState(false);
  const [previewData, setPreviewData] = useState<any[]>([]);
  const [previewTitle, setPreviewTitle] = useState("");
  const [previewColumns, setPreviewColumns] = useState<any[]>([]);
  const [showPreview, setShowPreview] = useState(false);

  const { data: sales = [] } = useQuery<Sale[]>({
    queryKey: ["/api/sales"],
  });

  const { data: purchases = [] } = useQuery<Purchase[]>({
    queryKey: ["/api/purchases"],
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  // Filter product options for dropdown
  const filteredProducts = useMemo(() => {
    if (!itemNameFilter.trim()) return products.slice(0, 10); // Show first 10 products when no filter
    const filterText = itemNameFilter.toLowerCase();
    return products.filter(product => 
      product.tamilName.toLowerCase().includes(filterText) ||
      product.englishName.toLowerCase().includes(filterText)
    ).slice(0, 10); // Limit to 10 results
  }, [products, itemNameFilter]);

  const getFilteredData = () => {
    const productStats = new Map();

    // Process sales data
    sales.forEach(sale => {
      const saleDate = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(sale.saleDate));
      if (saleDate >= dateRange.startDate && saleDate <= dateRange.endDate) {
        const productId = sale.productId;
        if (!productStats.has(productId)) {
          const product = products.find(p => p.id === productId);
          productStats.set(productId, {
            productId,
            productTamil: product?.tamilName || '',
            productEnglish: product?.englishName || '',
            totalSalesQty: 0,
            totalSalesValue: 0,
            totalPurchaseQty: 0,
            totalPurchaseValue: 0,
            salesCount: 0,
            purchaseCount: 0
          });
        }
        
        const stats = productStats.get(productId);
        stats.totalSalesQty += parseFloat(sale.quantity || "0");
        stats.totalSalesValue += parseFloat(sale.total || "0");
        stats.salesCount += 1;
      }
    });

    // Process purchase data
    purchases.forEach(purchase => {
      const purchaseDate = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(purchase.purchaseDate));
      if (purchaseDate >= dateRange.startDate && purchaseDate <= dateRange.endDate) {
        const productId = purchase.productId;
        if (!productStats.has(productId)) {
          const product = products.find(p => p.id === productId);
          productStats.set(productId, {
            productId,
            productTamil: product?.tamilName || '',
            productEnglish: product?.englishName || '',
            totalSalesQty: 0,
            totalSalesValue: 0,
            totalPurchaseQty: 0,
            totalPurchaseValue: 0,
            salesCount: 0,
            purchaseCount: 0
          });
        }
        
        const stats = productStats.get(productId);
        stats.totalPurchaseQty += parseFloat(purchase.quantity || "0");
        stats.totalPurchaseValue += parseFloat(purchase.total || "0");
        stats.purchaseCount += 1;
      }
    });

    let filteredStats = Array.from(productStats.values()).map(stats => ({
      ...stats,
      profitLoss: stats.totalSalesValue - stats.totalPurchaseValue,
      avgSalePrice: stats.totalSalesQty > 0 ? stats.totalSalesValue / stats.totalSalesQty : 0,
      avgPurchasePrice: stats.totalPurchaseQty > 0 ? stats.totalPurchaseValue / stats.totalPurchaseQty : 0
    }));

    // Apply item name filter
    if (itemNameFilter.trim()) {
      const filterText = itemNameFilter.toLowerCase().trim();
      filteredStats = filteredStats.filter(stats => 
        stats.productTamil.toLowerCase().includes(filterText) || 
        stats.productEnglish.toLowerCase().includes(filterText)
      );
    }

    return filteredStats;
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
          description: t("No item data found for the selected criteria", "தேர்ந்தெடுக்கப்பட்ட அளவுகோல்களுக்கு பொருள் தரவு இல்லை"),
          variant: "destructive",
        });
        return;
      }
      
      setPreviewData(data);
      setPreviewTitle(t('Item-wise Report', 'பொருள் வாரியான அறிக்கை'));
      setPreviewColumns([
        { key: 'productTamil', label: 'Product Tamil', labelTamil: 'தயாரிப்பு தமிழ்' },
        { key: 'productEnglish', label: 'Product English', labelTamil: 'தயாரிப்பு ஆங்கிலம்' },
        { key: 'totalSalesQty', label: 'Sales Qty', labelTamil: 'விற்பனை அளவு' },
        { key: 'totalSalesValue', label: 'Sales Value', labelTamil: 'விற்பனை மதிப்பு' },
        { key: 'totalPurchaseQty', label: 'Purchase Qty', labelTamil: 'கொள்முதல் அளவு' },
        { key: 'totalPurchaseValue', label: 'Purchase Value', labelTamil: 'கொள்முதல் மதிப்பு' },
        { key: 'profitLoss', label: 'Profit/Loss', labelTamil: 'லாபம்/நஷ்டம்' },
        { key: 'avgSalePrice', label: 'Avg Sale Price', labelTamil: 'சராசரி விற்பனை விலை' },
        { key: 'avgPurchasePrice', label: 'Avg Purchase Price', labelTamil: 'சராசரி கொள்முதல் விலை' }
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

  const generateItemReport = () => {
    try {
      const data = getFilteredData();
      if (data.length === 0) {
        toast({
          title: t("No Data", "தரவு இல்லை"),
          description: t("No item data found for the selected date range", "தேர்ந்தெடுக்கப்பட்ட தேதி வரம்பில் பொருள் தரவு இல்லை"),
          variant: "destructive",
        });
        return;
      }

      const csvData = data.map(item => ({
        'Product Tamil': item.productTamil,
        'Product English': item.productEnglish,
        'Sales Qty': item.totalSalesQty.toFixed(3),
        'Sales Value': item.totalSalesValue.toFixed(2),
        'Purchase Qty': item.totalPurchaseQty.toFixed(3),
        'Purchase Value': item.totalPurchaseValue.toFixed(2),
        'Profit/Loss': item.profitLoss.toFixed(2),
        'Avg Sale Price': item.avgSalePrice.toFixed(2),
        'Avg Purchase Price': item.avgPurchasePrice.toFixed(2)
      }));

      const headers = ['Product Tamil', 'Product English', 'Sales Qty', 'Sales Value', 'Purchase Qty', 'Purchase Value', 'Profit/Loss', 'Avg Sale Price', 'Avg Purchase Price'];
      generatePDF(csvData, 'item_wise_report', headers, t('Item-wise Report', 'பொருள் வாரியான அறிக்கை'));

      const totalProfit = data.reduce((sum, item) => sum + item.profitLoss, 0);

      toast({
        title: t("Item Report Downloaded", "பொருள் அறிக்கை பதிவிறக்கப்பட்டது"),
        description: t(`Total Profit/Loss: ₹${totalProfit.toFixed(2)} (${data.length} products)`, 
                      `மொத்த லாபம்/நஷ்டம்: ₹${totalProfit.toFixed(2)} (${data.length} தயாரிப்புகள்)`),
      });
    } catch (error) {
      console.error("Error generating item report:", error);
      toast({
        title: t("Error", "பிழை"),
        description: t("Failed to generate item report", "பொருள் அறிக்கை உருவாக்க முடியவில்லை"),
        variant: "destructive",
      });
    }
  };

  const clearFilters = () => {
    setDateRange({
      startDate: istToday().slice(0,8)+'01',
      endDate: istToday()
    });
    setItemNameFilter("");
    setItemDropdownOpen(false);
  };

  const data = getFilteredData();
  const totalProfit = data.reduce((sum, item) => sum + item.profitLoss, 0);
  const totalSalesValue = data.reduce((sum, item) => sum + item.totalSalesValue, 0);
  const totalPurchaseValue = data.reduce((sum, item) => sum + item.totalPurchaseValue, 0);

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
              <Store className="h-6 w-6 text-purple-600" />
              <h1 className="text-2xl font-bold text-gray-800">
                {t("Item-wise Report", "பொருள் வாரியான அறிக்கை")}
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
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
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
                  {t("Item Name", "பொருள் பெயர்")}
                </Label>
                <Popover open={itemDropdownOpen} onOpenChange={setItemDropdownOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      aria-expanded={itemDropdownOpen}
                      className="w-full justify-between"
                    >
                      {itemNameFilter ? itemNameFilter : t("Select item...", "பொருளைத் தேர்ந்தெடுக்கவும்...")}
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-full p-0">
                    <Command>
                      <CommandInput 
                        placeholder={t("Search items...", "பொருட்களைத் தேடுங்கள்...")}
                        value={itemNameFilter}
                        onValueChange={setItemNameFilter}
                      />
                      <CommandEmpty>{t("No items found.", "பொருட்கள் இல்லை.")}</CommandEmpty>
                      <CommandGroup>
                        <CommandList>
                          {filteredProducts.map(product => (
                            <div key={product.id}>
                              <CommandItem
                                value={product.tamilName}
                                onSelect={(currentValue) => {
                                  setItemNameFilter(currentValue === itemNameFilter ? "" : currentValue);
                                  setItemDropdownOpen(false);
                                }}
                              >
                                <Check
                                  className={cn(
                                    "mr-2 h-4 w-4",
                                    itemNameFilter === product.tamilName ? "opacity-100" : "opacity-0"
                                  )}
                                />
                                <div className="flex flex-col">
                                  <span className="font-medium">{product.tamilName}</span>
                                  <span className="text-sm text-gray-500">{product.englishName}</span>
                                </div>
                              </CommandItem>
                              <CommandItem
                                value={product.englishName}
                                onSelect={(currentValue) => {
                                  setItemNameFilter(currentValue === itemNameFilter ? "" : currentValue);
                                  setItemDropdownOpen(false);
                                }}
                              >
                                <Check
                                  className={cn(
                                    "mr-2 h-4 w-4",
                                    itemNameFilter === product.englishName ? "opacity-100" : "opacity-0"
                                  )}
                                />
                                <div className="flex flex-col">
                                  <span className="font-medium">{product.englishName}</span>
                                  <span className="text-sm text-gray-500">{product.tamilName}</span>
                                </div>
                              </CommandItem>
                            </div>
                          ))}
                        </CommandList>
                      </CommandGroup>
                    </Command>
                  </PopoverContent>
                </Popover>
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
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-4 mb-6">
          <Card>
            <CardContent className="p-4">
              <div className="text-sm text-gray-600">{t("Total Products", "மொத்த தயாரிப்புகள்")}</div>
              <div className="text-2xl font-bold text-purple-600">{data.length}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-sm text-gray-600">{t("Total Sales Value", "மொத்த விற்பனை மதிப்பு")}</div>
              <div className="text-2xl font-bold text-blue-600">₹{totalSalesValue.toFixed(2)}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-sm text-gray-600">{t("Total Purchase Value", "மொத்த கொள்முதல் மதிப்பு")}</div>
              <div className="text-2xl font-bold text-orange-600">₹{totalPurchaseValue.toFixed(2)}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-sm text-gray-600">{t("Net Profit/Loss", "நிகர லாபம்/நஷ்டம்")}</div>
              <div className={`text-2xl font-bold ${totalProfit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                ₹{totalProfit.toFixed(2)}
              </div>
            </CardContent>
          </Card>
        </div>

        <InlineReportTable title={t("Items","பொருட்கள்")}
          columns={[{key:'productTamil',label:'Product',labelTamil:'பொருள்'},{key:'totalSalesQty',label:'Sales Qty',labelTamil:'விற்பனை அளவு',numeric:true},{key:'totalSalesValue',label:'Sales Value',labelTamil:'விற்பனை மதிப்பு',numeric:true},{key:'totalPurchaseQty',label:'Purchase Qty',labelTamil:'கொள்முதல் அளவு',numeric:true},{key:'totalPurchaseValue',label:'Purchase Value',labelTamil:'கொள்முதல் மதிப்பு',numeric:true}]}
          rows={data.map((d:any)=>({...d,totalSalesValue:`₹${Number(d.totalSalesValue||0).toFixed(2)}`,totalPurchaseValue:`₹${Number(d.totalPurchaseValue||0).toFixed(2)}`}))} />
        {/* Actions */}
        <Card>
          <CardContent className="p-6">
            <div className="flex justify-center space-x-4">
              <Button onClick={handlePreview} variant="outline" size="lg">
                <Eye className="h-5 w-5 mr-2" />
                {t("Preview Report", "அறிக்கை முன்னோட்டம்")}
              </Button>
              <Button onClick={generateItemReport} size="lg" className="bg-teal-600 hover:bg-teal-700">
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