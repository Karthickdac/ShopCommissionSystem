import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Download, Eye, Banknote, ArrowLeft, Filter } from "lucide-react";
import { ReportPreview } from "@/components/report-preview";
import { useToast } from "@/hooks/use-toast";
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Collection, Customer, Place } from "@shared/schema";
import { Link } from "wouter";

export default function CollectionReportPage() {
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

  const { data: collections = [] } = useQuery<Collection[]>({
    queryKey: ["/api/collections"],
  });

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: ["/api/customers"],
  });

  const { data: places = [] } = useQuery<Place[]>({
    queryKey: ["/api/places"],
  });

  const getCustomerDisplayName = (customer: Customer) => {
    if (customer.placeId) {
      const place = places.find(p => p.id === customer.placeId);
      const placeName = place ? place.tamilName || place.englishName : '';
      return placeName ? `${placeName} - ${customer.name || customer.englishName}` : customer.name || customer.englishName;
    }
    return customer.name || customer.englishName;
  };

  const getFilteredCollections = () => {
    return collections.filter(collection => {
      const collectionDate = new Date(collection.collectionDate).toISOString().split('T')[0];
      const dateInRange = collectionDate >= dateRange.startDate && collectionDate <= dateRange.endDate;
      const customerMatch = selectedCustomer === "all" || collection.customerId.toString() === selectedCustomer;
      
      return dateInRange && customerMatch;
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
          fillColor: [251, 146, 60],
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
      const filteredCollections = getFilteredCollections();
      if (filteredCollections.length === 0) {
        toast({
          title: t("No Data", "தரவு இல்லை"),
          description: t("No collections found for the selected criteria", "தேர்ந்தெடுக்கப்பட்ட அளவுகோல்களுக்கு வசூல் இல்லை"),
          variant: "destructive",
        });
        return;
      }
      
      const data = filteredCollections.map(collection => {
        const customer = customers.find(c => c.id === collection.customerId);
        
        return {
          collectionDate: new Date(collection.collectionDate).toLocaleDateString('en-GB'),
          customer: customer ? getCustomerDisplayName(customer) : '',
          amount: parseFloat(collection.amount),
          notes: collection.notes || ''
        };
      });
      
      setPreviewData(data);
      setPreviewTitle(t('Collection Report', 'வசூல் அறிக்கை'));
      setPreviewColumns([
        { key: 'collectionDate', label: 'Date', labelTamil: 'தேதி' },
        { key: 'customer', label: 'Customer', labelTamil: 'வாடிக்கையாளர்' },
        { key: 'amount', label: 'Amount', labelTamil: 'தொகை' },
        { key: 'notes', label: 'Notes', labelTamil: 'குறிப்புகள்' }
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

  const generateCollectionReport = () => {
    try {
      const filteredCollections = getFilteredCollections();
      if (filteredCollections.length === 0) {
        toast({
          title: t("No Data", "தரவு இல்லை"),
          description: t("No collections found for the selected date range", "தேர்ந்தெடுக்கப்பட்ட தேதி வரம்பில் வசூல் இல்லை"),
          variant: "destructive",
        });
        return;
      }

      const csvData = filteredCollections.map(collection => {
        const customer = customers.find(c => c.id === collection.customerId);
        
        return {
          'Date': new Date(collection.collectionDate).toLocaleDateString('en-GB'),
          'Customer': customer ? getCustomerDisplayName(customer) : '',
          'Amount': collection.amount,
          'Notes': collection.notes || ''
        };
      });

      const headers = ['Date', 'Customer', 'Amount', 'Notes'];
      generatePDF(csvData, 'collection_report', headers, t('Collection Report', 'வசூல் அறிக்கை'));

      const totalCollections = filteredCollections.reduce((sum, collection) => sum + parseFloat(collection.amount || "0"), 0);

      toast({
        title: t("Collection Report Downloaded", "வசூல் அறிக்கை பதிவிறக்கப்பட்டது"),
        description: t(`Total Collections: ₹${totalCollections.toFixed(2)} (${filteredCollections.length} transactions)`, 
                      `மொத்த வசூல்: ₹${totalCollections.toFixed(2)} (${filteredCollections.length} பரிவர்த்தனைகள்)`),
      });
    } catch (error) {
      console.error("Error generating collection report:", error);
      toast({
        title: t("Error", "பிழை"),
        description: t("Failed to generate collection report", "வசூல் அறிக்கை உருவாக்க முடியவில்லை"),
        variant: "destructive",
      });
    }
  };

  const clearFilters = () => {
    setSelectedCustomer("all");
    setDateRange({
      startDate: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0],
      endDate: new Date().toISOString().split('T')[0]
    });
  };

  const filteredCollections = getFilteredCollections();
  const totalCollections = filteredCollections.reduce((sum, collection) => sum + parseFloat(collection.amount || "0"), 0);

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
              <Banknote className="h-6 w-6 text-orange-600" />
              <h1 className="text-2xl font-bold text-gray-800">
                {t("Collection Report", "வசூல் அறிக்கை")}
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
                        {getCustomerDisplayName(customer)}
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
              <div className="text-2xl font-bold text-orange-600">{filteredCollections.length}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-sm text-gray-600">{t("Total Collections", "மொத்த வசூல்")}</div>
              <div className="text-2xl font-bold text-green-600">₹{totalCollections.toFixed(2)}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-sm text-gray-600">{t("Average Collection", "சராசரி வசூல்")}</div>
              <div className="text-2xl font-bold text-blue-600">
                ₹{filteredCollections.length > 0 ? (totalCollections / filteredCollections.length).toFixed(2) : '0.00'}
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
              <Button onClick={generateCollectionReport} size="lg" className="bg-orange-600 hover:bg-orange-700">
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