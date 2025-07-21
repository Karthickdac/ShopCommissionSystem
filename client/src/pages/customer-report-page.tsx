import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Download, Eye, Users, ArrowLeft, Filter } from "lucide-react";
import { ReportPreview } from "@/components/report-preview";
import { useToast } from "@/hooks/use-toast";
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { setupTamilFont, prepareTextWithFont, containsTamilText } from "@/utils/tamil-font";
import type { Sale, Collection, Customer, Place } from "@shared/schema";
import { Link } from "wouter";

export default function CustomerReportPage() {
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

  const { data: sales = [] } = useQuery<Sale[]>({
    queryKey: ["/api/sales"],
  });

  const { data: collections = [] } = useQuery<Collection[]>({
    queryKey: ["/api/collections"],
  });

  const { data: customers = [] } = useQuery<Customer[]>({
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
        aadhar: customer.aadhar || '',
        currentBalance: parseFloat(customer.balance || "0"),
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
      const saleDate = new Date(sale.saleDate).toISOString().split('T')[0];
      if (saleDate >= dateRange.startDate && saleDate <= dateRange.endDate) {
        const customerId = sale.customerId;
        if (customerStats.has(customerId)) {
          const stats = customerStats.get(customerId);
          stats.totalSalesValue += parseFloat(sale.total || "0");
          stats.totalSalesQty += parseFloat(sale.quantity || "0");
          stats.salesCount += 1;
          stats.lastSaleDate = new Date(sale.saleDate) > new Date(stats.lastSaleDate || 0) ? sale.saleDate : stats.lastSaleDate;
        }
      }
    });

    // Process collection data
    collections.forEach(collection => {
      const collectionDate = new Date(collection.collectionDate).toISOString().split('T')[0];
      if (collectionDate >= dateRange.startDate && collectionDate <= dateRange.endDate) {
        const customerId = collection.customerId;
        if (customerStats.has(customerId)) {
          const stats = customerStats.get(customerId);
          stats.totalCollections += parseFloat(collection.amount || "0");
          stats.collectionCount += 1;
          stats.lastCollectionDate = new Date(collection.collectionDate) > new Date(stats.lastCollectionDate || 0) ? collection.collectionDate : stats.lastCollectionDate;
        }
      }
    });

    return Array.from(customerStats.values()).map(stats => ({
      ...stats,
      outstandingAmount: stats.totalSalesValue - stats.totalCollections + stats.currentBalance,
      avgSaleValue: stats.salesCount > 0 ? stats.totalSalesValue / stats.salesCount : 0,
      avgCollectionValue: stats.collectionCount > 0 ? stats.totalCollections / stats.collectionCount : 0,
      lastSaleDate: stats.lastSaleDate ? new Date(stats.lastSaleDate).toLocaleDateString('en-GB') : '',
      lastCollectionDate: stats.lastCollectionDate ? new Date(stats.lastCollectionDate).toLocaleDateString('en-GB') : ''
    }));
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
      
      // Setup Tamil Unicode font
      const tamilFontLoaded = setupTamilFont(doc);
      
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
          // Apply Tamil Unicode font or transliteration fallback
          if (typeof value === 'string' && containsTamilText(value)) {
            return prepareTextWithFont(doc, value);
          }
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
          fillColor: [236, 72, 153],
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
      startDate: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0],
      endDate: new Date().toISOString().split('T')[0]
    });
  };

  const data = getFilteredData();
  const totalOutstanding = data.reduce((sum, customer) => sum + customer.outstandingAmount, 0);
  const totalSalesValue = data.reduce((sum, customer) => sum + customer.totalSalesValue, 0);
  const totalCollections = data.reduce((sum, customer) => sum + customer.totalCollections, 0);
  const activeCustomers = data.filter(customer => customer.salesCount > 0).length;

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
              <Users className="h-6 w-6 text-pink-600" />
              <h1 className="text-2xl font-bold text-gray-800">
                {t("Customer Report", "வாடிக்கையாளர் அறிக்கை")}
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
              <div className="flex items-end space-x-2">
                <Button variant="outline" onClick={clearFilters} className="flex-1">
                  {t("Clear Filters", "வடிகட்டிகளை அழிக்கவும்")}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Summary */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <Card>
            <CardContent className="p-4">
              <div className="text-sm text-gray-600">{t("Total Customers", "மொத்த வாடிக்கையாளர்கள்")}</div>
              <div className="text-2xl font-bold text-pink-600">{data.length}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-sm text-gray-600">{t("Active Customers", "செயலில் உள்ள வாடிக்கையாளர்கள்")}</div>
              <div className="text-2xl font-bold text-green-600">{activeCustomers}</div>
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
              <div className="text-sm text-gray-600">{t("Total Outstanding", "மொத்த நிலுவை")}</div>
              <div className={`text-2xl font-bold ${totalOutstanding >= 0 ? 'text-orange-600' : 'text-green-600'}`}>
                ₹{totalOutstanding.toFixed(2)}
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
              <Button onClick={generateCustomerReport} size="lg" className="bg-pink-600 hover:bg-pink-700">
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