import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Download, Eye, BarChart3, ArrowLeft, Filter } from "lucide-react";
import { ReportPreview } from "@/components/report-preview";
import { useToast } from "@/hooks/use-toast";
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Purchase, Product, Party } from "@shared/schema";
import { Link } from "wouter";

export default function PurchaseReportPage() {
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
      const purchaseDate = new Date(purchase.purchaseDate).toISOString().split('T')[0];
      const dateInRange = purchaseDate >= dateRange.startDate && purchaseDate <= dateRange.endDate;
      const partyMatch = selectedParty === "all" || purchase.partyId.toString() === selectedParty;
      const productMatch = selectedProduct === "all" || purchase.productId.toString() === selectedProduct;
      
      return dateInRange && partyMatch && productMatch;
    });
  };

  const generatePDF = (data: any[], filename: string, headers: string[], title: string) => {
    try {
      if (!data || data.length === 0) {
        toast({
          title: t("No Data", "தரவு இல்லை"),
          description: t("No data available for report generation", "அறிக்கை உருவாக்கத்திற்கு தரவு இல்லை"),
          variant: "destructive",
        });
        return;
      }

      const doc = new jsPDF();
      doc.setFontSize(18);
      doc.setFont("helvetica", "bold");
      doc.text(title, 20, 20);
      
      doc.setFontSize(12);
      doc.setFont("helvetica", "normal");
      doc.text(`Date Range: ${dateRange.startDate} to ${dateRange.endDate}`, 20, 35);
      
      doc.setFontSize(10);
      doc.text(`Generated on: ${new Date().toLocaleDateString('en-GB')} ${new Date().toLocaleTimeString()}`, 20, 45);
      
      autoTable(doc, {
        startY: 55,
        head: [headers],
        body: data.map(row => headers.map(header => {
          const value = row[header] || '';
          return typeof value === 'string' ? value : String(value);
        })),
        styles: {
          fontSize: 9,
          cellPadding: 3,
          font: "helvetica",
          lineColor: [200, 200, 200],
          lineWidth: 0.1,
        },
        headStyles: {
          fillColor: [34, 197, 94],
          textColor: 255,
          fontSize: 10,
          fontStyle: 'bold',
          halign: 'center',
        },
        bodyStyles: {
          fontSize: 8,
          textColor: [50, 50, 50],
        },
        alternateRowStyles: {
          fillColor: [245, 245, 245],
        },
        margin: { top: 55, left: 14, right: 14 },
        theme: 'striped',
        tableWidth: 'auto',
      });
      
      doc.save(`${filename}_${new Date().toISOString().split('T')[0]}.pdf`);
      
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
      startDate: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0],
      endDate: new Date().toISOString().split('T')[0]
    });
  };

  const filteredPurchases = getFilteredPurchases();
  const totalPurchases = filteredPurchases.reduce((sum, purchase) => sum + parseFloat(purchase.total || "0"), 0);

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
              <BarChart3 className="h-6 w-6 text-green-600" />
              <h1 className="text-2xl font-bold text-gray-800">
                {t("Purchase Report", "கொள்முதல் அறிக்கை")}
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
              <div className="text-2xl font-bold text-green-600">{filteredPurchases.length}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-sm text-gray-600">{t("Total Purchases", "மொத்த கொள்முதல்")}</div>
              <div className="text-2xl font-bold text-blue-600">₹{totalPurchases.toFixed(2)}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-sm text-gray-600">{t("Average Purchase", "சராசரி கொள்முதல்")}</div>
              <div className="text-2xl font-bold text-purple-600">
                ₹{filteredPurchases.length > 0 ? (totalPurchases / filteredPurchases.length).toFixed(2) : '0.00'}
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
              <Button onClick={generatePurchaseReport} size="lg" className="bg-green-600 hover:bg-green-700">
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