import { useState } from "react";
import { istToday } from "@/lib/date";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Trash2, FileText, ArrowLeft, Filter, Download, Eye, Plus, Search, Edit, Printer } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { InlineReportTable } from "@/components/inline-report-table";
import { ReportPreview } from "@/components/report-preview";
import { generateReportPDF } from "@/utils/document-print";
import { formatCollectionDate } from "@/utils/date-formatter";
import type { Collection, Customer, Place } from "@shared/schema";
import { Link, useLocation } from "wouter";

export default function CollectionReportPage() {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  
  const [dateRange, setDateRange] = useState({
    startDate: istToday().slice(0,8)+'01',
    endDate: istToday()
  });
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("all");
  const [customerSearchText, setCustomerSearchText] = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const [previewData, setPreviewData] = useState<any[]>([]);
  const [previewTitle, setPreviewTitle] = useState("");
  const [previewColumns, setPreviewColumns] = useState<any[]>([]);
  const [, setLocation] = useLocation();

  const { data: collections = [] } = useQuery<Collection[]>({
    queryKey: ["/api/collections"],
  });

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: ["/api/customers"],
  });

  const { data: places = [] } = useQuery<Place[]>({
    queryKey: ["/api/places"],
  });

  // Delete collection mutation
  const deleteCollectionMutation = useMutation({
    mutationFn: async (collectionId: number) => {
      return apiRequest("DELETE", `/api/collections/${collectionId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/collections"] });
      toast({
        title: t("Collection Deleted", "வசூல் நீக்கப்பட்டது"),
        description: t("Collection entry has been deleted successfully", "வசூல் பதிவு வெற்றிகரமாக நீக்கப்பட்டது"),
      });
    },
    onError: (error) => {
      console.error("Error deleting collection:", error);
      toast({
        title: t("Error", "பிழை"),
        description: t("Failed to delete collection entry", "வசூல் பதிவை நீக்க முடியவில்லை"),
        variant: "destructive",
      });
    },
  });

  // Filter collections based on date range and customer
  const filteredCollections = collections.filter(collection => {
    const collectionDate = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(collection.collectionDate));
    const isInDateRange = collectionDate >= dateRange.startDate && collectionDate <= dateRange.endDate;
    
    if (!isInDateRange) return false;
    
    if (selectedCustomerId && selectedCustomerId !== "all" && collection.customerId?.toString() !== selectedCustomerId) {
      return false;
    }
    
    return true;
  });

  // Filter customers based on search text
  const filteredCustomers = customers.filter(customer => {
    if (!customerSearchText) return true;
    const searchLower = customerSearchText.toLowerCase();
    const nameMatch = customer.name.toLowerCase().includes(searchLower);
    const englishNameMatch = customer.englishName?.toLowerCase().includes(searchLower) || false;
    const place = places.find(p => p.id === customer.placeId);
    const placeMatch = place && (
      place.tamilName.toLowerCase().includes(searchLower) ||
      place.englishName.toLowerCase().includes(searchLower)
    );
    return nameMatch || englishNameMatch || placeMatch;
  });

  const clearFilters = () => {
    setDateRange({
      startDate: istToday().slice(0,8)+'01',
      endDate: istToday()
    });
    setSelectedCustomerId("");
    setCustomerSearchText("");
  };

  // Calculate summary statistics
  const totalCollections = filteredCollections.reduce((sum, collection) => sum + parseFloat(collection.amount), 0);
  const totalEntries = filteredCollections.length;
  const uniqueCustomers = new Set(filteredCollections.map(c => c.customerId)).size;

  const handleDeleteCollection = (collectionId: number) => {
    deleteCollectionMutation.mutate(collectionId);
  };

  const handleEditCollection = (collectionId: number) => {
    setLocation(`/collection?edit=${collectionId}`);
  };

  const handlePreview = () => {
    try {
      if (filteredCollections.length === 0) {
        toast({
          title: t("No Data", "தரவு இல்லை"),
          description: t("No collections found for the selected criteria", "தேர்ந்தெடுக்கப்பட்ட நிபந்தனைகளுக்கு வசூல் பதிவுகள் இல்லை"),
          variant: "destructive",
        });
        return;
      }
      
      const data = filteredCollections.map(collection => {
        const customer = customers.find(c => c.id === collection.customerId);
        const place = places.find(p => p.id === customer?.placeId);
        
        return {
          date: formatCollectionDate(collection.collectionDate),
          customer: customer?.name || t("Unknown Customer", "அறியப்படாத வாடிக்கையாளர்"),
          place: place ? `${place.tamilName} (${place.englishName})` : t("Not specified", "குறிப்பிடப்படவில்லை"),
          amount: parseFloat(collection.amount),
          paymentMode: (collection as any).paymentType || "cash",
          notes: collection.notes || ''
        };
      });
      
      setPreviewData(data);
      setPreviewTitle(t('Collection Report', 'வசூல் அறிக்கை'));
      setPreviewColumns([
        { key: 'date', label: 'Date', labelTamil: 'தேதி' },
        { key: 'customer', label: 'Customer', labelTamil: 'வாடிக்கையாளர்' },
        { key: 'place', label: 'Place', labelTamil: 'இடம்' },
        { key: 'amount', label: 'Amount', labelTamil: 'தொகை' },
        { key: 'paymentMode', label: 'Payment Mode', labelTamil: 'பணம் செலுத்தும் முறை' },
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
      if (filteredCollections.length === 0) {
        toast({
          title: t("No Data", "தரவு இல்லை"),
          description: t("No collections found for the selected criteria", "தேர்ந்தெடுக்கப்பட்ட நிபந்தனைகளுக்கு வசூல் பதிவுகள் இல்லை"),
          variant: "destructive",
        });
        return;
      }

      const csvData = filteredCollections.map(collection => {
        const customer = customers.find(c => c.id === collection.customerId);
        const place = places.find(p => p.id === customer?.placeId);
        
        return {
          'Date': formatCollectionDate(collection.collectionDate),
          'Customer': customer?.name || 'Unknown Customer',
          'Place': place ? `${place.tamilName} (${place.englishName})` : 'Not specified',
          'Amount': collection.amount,
          'Payment Mode': (collection as any).paymentType || 'cash',
          'Notes': collection.notes || ''
        };
      });

      const headers = ['Date', 'Customer', 'Place', 'Amount', 'Payment Mode', 'Notes'];
      void generateReportPDF(csvData, 'collection_report', headers, t('Collection Report', 'வசூல் அறிக்கை'), { dateRange });

      toast({
        title: t("Collection Report Downloaded", "வசூல் அறிக்கை பதிவிறக்கப்பட்டது"),
        description: t(`Total Collections: ₹${totalCollections.toFixed(2)} (${totalEntries} entries)`, 
                      `மொத்த வசூல்: ₹${totalCollections.toFixed(2)} (${totalEntries} பதிவுகள்)`),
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
              <FileText className="h-6 w-6 text-green-600" />
              <h1 className="min-w-0 break-words text-xl font-bold leading-snug text-gray-800 sm:text-2xl">
                {t("Collection Report", "வசூல் அறிக்கை")}
              </h1>
            </div>
          </div>
          <Link href="/finance/collection">
            <Button className="min-h-[44px] whitespace-normal bg-green-600 hover:bg-green-700">
              <Plus className="h-4 w-4 mr-2" />
              {t("Add Collection", "வசூல் சேர்")}
            </Button>
          </Link>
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
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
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
                  {t("Customer Search", "வாடிக்கையாளர் தேடல்")}
                </Label>
                <div className="relative">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                  <Input
                    placeholder={t("Search customers...", "வாடிக்கையாளர்களைத் தேடு...")}
                    value={customerSearchText}
                    onChange={(e) => setCustomerSearchText(e.target.value)}
                    className="pl-10"
                  />
                </div>
              </div>
              <div className="min-w-0">
                <Label className="mb-1 block break-words text-sm font-medium leading-snug text-gray-700">
                  {t("Customer", "வாடிக்கையாளர்")}
                </Label>
                <Select value={selectedCustomerId} onValueChange={setSelectedCustomerId}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("All Customers", "அனைத்து வாடிக்கையாளர்கள்")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("All Customers", "அனைத்து வாடிக்கையாளர்கள்")}</SelectItem>
                    {filteredCustomers.map(customer => {
                      const place = places.find(p => p.id === customer.placeId);
                      return (
                        <SelectItem key={customer.id} value={customer.id.toString()}>
                          {customer.name} {place && `- ${language === "ta" ? place.tamilName : place.englishName}`}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="mt-4 flex">
              <Button variant="outline" onClick={clearFilters} className="min-h-[44px] w-full whitespace-normal sm:w-auto">
                {t("Clear Filters", "வடிகட்டிகளை அழிக்கவும்")}
              </Button>
            </div>
          </CardContent>
        </Card>

        <InlineReportTable title={t("Collections","வசூல்")} totalLabel={t("Total","மொத்தம்")} totalValue={`₹${totalCollections.toFixed(2)}`}
          columns={[{key:'date',label:'Date',labelTamil:'தேதி'},{key:'customer',label:'Customer',labelTamil:'வாடிக்கையாளர்'},{key:'place',label:'Place',labelTamil:'இடம்'},{key:'mode',label:'Mode',labelTamil:'முறை'},{key:'amount',label:'Amount',labelTamil:'தொகை',numeric:true}]}
          rows={filteredCollections.map(c=>({date:new Date(c.collectionDate).toLocaleDateString('en-GB'),customer:customers.find(x=>x.id===c.customerId)?.name||'-',place:places.find(x=>x.id===(c as any).placeId)?.tamilName||'-',mode:(c as any).paymentType||'-',amount:`₹${parseFloat(c.amount).toFixed(2)}`}))} />
        {/* Actions */}
        <Card className="mb-4 min-w-0 overflow-hidden sm:mb-6">
          <CardContent className="p-3 sm:p-6">
            <div className="flex flex-wrap justify-center gap-2 sm:gap-4">
              <Button onClick={handlePreview} variant="outline" size="lg" className="min-h-[44px] min-w-[148px] flex-1 whitespace-normal sm:flex-none">
                <Eye className="h-5 w-5 mr-2" />
                {t("Preview Report", "அறிக்கை முன்னோட்டம்")}
              </Button>
              <Button onClick={generateCollectionReport} size="lg" className="min-h-[44px] min-w-[148px] flex-1 whitespace-normal sm:flex-none bg-green-600 hover:bg-green-700">
                <Download className="h-5 w-5 mr-2" />
                {t("Download PDF", "PDF பதிவிறக்கம்")}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Summary Statistics */}
        <div className="mb-4 grid grid-cols-2 gap-2 sm:mb-6 sm:gap-4 md:grid-cols-3 [&>*:last-child]:col-span-2 md:[&>*:last-child]:col-span-1">
          <Card>
            <CardContent className="min-w-0 p-3 sm:p-4">
              <div className="break-words text-xs leading-snug text-gray-600 sm:text-sm">{t("Total Collections", "மொத்த வசூல்")}</div>
              <div className="min-w-0 text-lg font-bold tabular-nums [overflow-wrap:anywhere] sm:text-2xl text-green-600">₹{totalCollections.toFixed(2)}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="min-w-0 p-3 sm:p-4">
              <div className="break-words text-xs leading-snug text-gray-600 sm:text-sm">{t("Total Entries", "மொத்த பதிவுகள்")}</div>
              <div className="min-w-0 text-lg font-bold tabular-nums [overflow-wrap:anywhere] sm:text-2xl text-blue-600">{totalEntries}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="min-w-0 p-3 sm:p-4">
              <div className="break-words text-xs leading-snug text-gray-600 sm:text-sm">{t("Unique Customers", "தனித்துவ வாடிக்கையாளர்கள்")}</div>
              <div className="min-w-0 text-lg font-bold tabular-nums [overflow-wrap:anywhere] sm:text-2xl text-purple-600">{uniqueCustomers}</div>
            </CardContent>
          </Card>
        </div>

        {/* Collections Table */}
        <Card>
          <CardHeader>
            <CardTitle>{t("Collection Records", "வசூல் பதிவுகள்")}</CardTitle>
          </CardHeader>
          <CardContent>
            {filteredCollections.length === 0 ? (
              <div className="text-center py-8 text-gray-500">
                {t("No collections found for the selected criteria", "தேர்ந்தெடுக்கப்பட்ட நிபந்தனைகளுக்கு வசூல் பதிவுகள் இல்லை")}
              </div>
            ) : (
              <div className="max-w-full overflow-x-auto overscroll-x-contain rounded-lg border border-gray-300 [-webkit-overflow-scrolling:touch]">
                <table className="w-full min-w-[640px] border-collapse text-sm">
                  <thead>
                    <tr className="bg-gray-100">
                      <th className="border-b border-gray-300 px-3 py-2.5 text-left text-sm font-medium leading-snug">
                        {t("Date", "தேதி")}
                      </th>
                      <th className="border-b border-gray-300 px-3 py-2.5 text-left text-sm font-medium leading-snug">
                        {t("Customer", "வாடிக்கையாளர்")}
                      </th>
                      <th className="border-b border-gray-300 px-3 py-2.5 text-left text-sm font-medium leading-snug">
                        {t("Place", "இடம்")}
                      </th>
                      <th className="border-b border-gray-300 px-3 py-2.5 text-right text-sm font-medium leading-snug">
                        {t("Amount", "தொகை")}
                      </th>
                      <th className="border-b border-gray-300 px-3 py-2.5 text-left text-sm font-medium leading-snug">
                        {t("Payment Mode", "பணம் செலுத்தும் முறை")}
                      </th>
                      <th className="border-b border-gray-300 px-3 py-2.5 text-center text-sm font-medium leading-snug">
                        {t("Actions", "செயல்கள்")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCollections.map((collection, index) => {
                      const customer = customers.find(c => c.id === collection.customerId);
                      const place = places.find(p => p.id === customer?.placeId);
                      
                      return (
                        <tr key={collection.id} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                          <td className="border-b border-gray-300 px-3 py-2.5 text-sm [overflow-wrap:anywhere]">
                            {formatCollectionDate(collection.collectionDate)}
                          </td>
                          <td className="border-b border-gray-300 px-3 py-2.5 text-sm [overflow-wrap:anywhere]">
                            {customer ? customer.name : t("Unknown Customer", "அறியப்படாத வாடிக்கையாளர்")}
                          </td>
                          <td className="border-b border-gray-300 px-3 py-2.5 text-sm [overflow-wrap:anywhere]">
                            {place ? (language === "ta" ? place.tamilName : place.englishName) : t("Not specified", "குறிப்பிடப்படவில்லை")}
                          </td>
                          <td className="whitespace-nowrap border-b border-gray-300 px-3 py-2.5 text-right text-sm font-semibold tabular-nums">
                            ₹{parseFloat(collection.amount).toFixed(2)}
                          </td>
                          <td className="border-b border-gray-300 px-3 py-2.5 text-sm [overflow-wrap:anywhere]">
                            <Badge variant="default">
                              {(collection as any).paymentType || t("Cash", "பணம்")}
                            </Badge>
                          </td>
                          <td className="border-b border-gray-300 px-3 py-2.5 text-center">
                            <div className="flex items-center justify-center gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleEditCollection(collection.id)}
                                className="min-h-[44px] min-w-[44px] text-blue-600 hover:text-blue-800"
                              >
                                <Edit className="h-4 w-4" />
                              </Button>
                              <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <Button
                                    variant="destructive"
                                    size="sm"
                                    className="min-h-[44px] min-w-[44px]"
                                    disabled={deleteCollectionMutation.isPending}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>
                                    {t("Delete Collection", "வசூல் நீக்கு")}
                                  </AlertDialogTitle>
                                  <AlertDialogDescription>
                                    {t("Are you sure you want to delete this collection entry? This action cannot be undone.", "இந்த வசூல் பதிவை நீக்க விரும்புகிறீர்களா? இந்த செயலை மாற்ற முடியாது.")}
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel className="min-h-[44px]">
                                    {t("Cancel", "ரத்து")}
                                  </AlertDialogCancel>
                                  <AlertDialogAction
                                    onClick={() => handleDeleteCollection(collection.id)}
                                    className="min-h-[44px] bg-red-600 hover:bg-red-700"
                                  >
                                    {t("Delete", "நீக்கு")}
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Preview Modal */}
        <ReportPreview
          isOpen={showPreview}
          onClose={() => setShowPreview(false)}
          title={previewTitle}
          data={previewData}
          columns={previewColumns}
          onDownload={generateCollectionReport}
        />
      </div>
    </div>
  );
}