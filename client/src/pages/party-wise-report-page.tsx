import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Download, Eye, Handshake, ArrowLeft, Filter, Check, ChevronsUpDown } from "lucide-react";
import { ReportPreview } from "@/components/report-preview";
import { useToast } from "@/hooks/use-toast";
import { generateEnglishPDF } from "@/utils/english-pdf-generator";
import type { Sale, Purchase, Party } from "@shared/schema";
import { Link } from "wouter";
import { cn } from "@/lib/utils";

export default function PartyWiseReportPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [dateRange, setDateRange] = useState({
    startDate: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0],
    endDate: new Date().toISOString().split('T')[0]
  });
  const [partyNameFilter, setPartyNameFilter] = useState("");
  const [partyDropdownOpen, setPartyDropdownOpen] = useState(false);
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

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  // Filter party options for dropdown
  const filteredParties = useMemo(() => {
    if (!partyNameFilter.trim()) return parties.slice(0, 10); // Show first 10 parties when no filter
    const filterText = partyNameFilter.toLowerCase();
    return parties.filter(party => 
      party.name.toLowerCase().includes(filterText)
    ).slice(0, 10); // Limit to 10 results
  }, [parties, partyNameFilter]);

  const getFilteredData = () => {
    const partyStats = new Map();

    // Process sales data
    sales.forEach(sale => {
      const saleDate = new Date(sale.saleDate).toISOString().split('T')[0];
      if (saleDate >= dateRange.startDate && saleDate <= dateRange.endDate) {
        const partyId = sale.partyId;
        if (!partyStats.has(partyId)) {
          const party = parties.find(p => p.id === partyId);
          partyStats.set(partyId, {
            partyId,
            partyName: party?.name || '',
            mobile: party?.mobile || '',
            totalSalesQty: 0,
            totalSalesValue: 0,
            totalPurchaseQty: 0,
            totalPurchaseValue: 0,
            salesCount: 0,
            purchaseCount: 0,
            lastTransaction: null
          });
        }
        
        const stats = partyStats.get(partyId);
        stats.totalSalesQty += parseFloat(sale.quantity || "0");
        stats.totalSalesValue += parseFloat(sale.total || "0");
        stats.salesCount += 1;
        stats.lastTransaction = new Date(sale.saleDate) > new Date(stats.lastTransaction || 0) ? sale.saleDate : stats.lastTransaction;
      }
    });

    // Process purchase data
    purchases.forEach(purchase => {
      const purchaseDate = new Date(purchase.purchaseDate).toISOString().split('T')[0];
      if (purchaseDate >= dateRange.startDate && purchaseDate <= dateRange.endDate) {
        const partyId = purchase.partyId;
        if (!partyStats.has(partyId)) {
          const party = parties.find(p => p.id === partyId);
          partyStats.set(partyId, {
            partyId,
            partyName: party?.name || '',
            mobile: party?.mobile || '',
            totalSalesQty: 0,
            totalSalesValue: 0,
            totalPurchaseQty: 0,
            totalPurchaseValue: 0,
            salesCount: 0,
            purchaseCount: 0,
            lastTransaction: null
          });
        }
        
        const stats = partyStats.get(partyId);
        stats.totalPurchaseQty += parseFloat(purchase.quantity || "0");
        stats.totalPurchaseValue += parseFloat(purchase.total || "0");
        stats.purchaseCount += 1;
        stats.lastTransaction = new Date(purchase.purchaseDate) > new Date(stats.lastTransaction || 0) ? purchase.purchaseDate : stats.lastTransaction;
      }
    });

    let filteredStats = Array.from(partyStats.values()).map(stats => ({
      ...stats,
      profitLoss: stats.totalSalesValue - stats.totalPurchaseValue,
      totalTransactions: stats.salesCount + stats.purchaseCount,
      avgTransactionValue: (stats.totalSalesValue + stats.totalPurchaseValue) / (stats.salesCount + stats.purchaseCount || 1),
      lastTransactionDate: stats.lastTransaction ? new Date(stats.lastTransaction).toLocaleDateString('en-GB') : ''
    }));

    // Apply party name filter
    if (partyNameFilter.trim()) {
      const filterText = partyNameFilter.toLowerCase().trim();
      filteredStats = filteredStats.filter(stats => 
        stats.partyName.toLowerCase().includes(filterText)
      );
    }

    return filteredStats;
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
      const data = getFilteredData();
      if (data.length === 0) {
        toast({
          title: t("No Data", "தரவு இல்லை"),
          description: t("No party data found for the selected criteria", "தேர்ந்தெடுக்கப்பட்ட அளவுகோல்களுக்கு கட்சி தரவு இல்லை"),
          variant: "destructive",
        });
        return;
      }
      
      setPreviewData(data);
      setPreviewTitle(t('Party-wise Report', 'கட்சி வாரியான அறிக்கை'));
      setPreviewColumns([
        { key: 'partyName', label: 'Party Name', labelTamil: 'கட்சி பெயர்' },
        { key: 'mobile', label: 'Mobile', labelTamil: 'மொபைல்' },
        { key: 'totalPurchaseValue', label: 'Purchase Value', labelTamil: 'கொள்முதல் மதிப்பு' },
        { key: 'totalSalesValue', label: 'Sales Value', labelTamil: 'விற்பனை மதிப்பு' },
        { key: 'profitLoss', label: 'Profit/Loss', labelTamil: 'லாபம்/நஷ்டம்' },
        { key: 'totalTransactions', label: 'Total Transactions', labelTamil: 'மொத்த பரிவர்த்தனைகள்' },
        { key: 'avgTransactionValue', label: 'Avg Transaction', labelTamil: 'சராசரி பரிவர்த்தனை' },
        { key: 'lastTransactionDate', label: 'Last Transaction', labelTamil: 'கடைசி பரிவர்த்தனை' }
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

  const generatePartyReport = () => {
    try {
      const data = getFilteredData();
      if (data.length === 0) {
        toast({
          title: t("No Data", "தரவு இல்லை"),
          description: t("No party data found for the selected date range", "தேர்ந்தெடுக்கப்பட்ட தேதி வரம்பில் கட்சி தரவு இல்லை"),
          variant: "destructive",
        });
        return;
      }

      const csvData = data.map(party => ({
        'Party Name': party.partyName,
        'Mobile': party.mobile,
        'Purchase Value': party.totalPurchaseValue.toFixed(2),
        'Sales Value': party.totalSalesValue.toFixed(2),
        'Profit/Loss': party.profitLoss.toFixed(2),
        'Total Transactions': party.totalTransactions.toString(),
        'Avg Transaction': party.avgTransactionValue.toFixed(2),
        'Last Transaction': party.lastTransactionDate
      }));

      const headers = ['Party Name', 'Mobile', 'Purchase Value', 'Sales Value', 'Profit/Loss', 'Total Transactions', 'Avg Transaction', 'Last Transaction'];
      generatePDF(csvData, 'party_wise_report', headers, t('Party-wise Report', 'கட்சி வாரியான அறிக்கை'));

      const totalProfit = data.reduce((sum, party) => sum + party.profitLoss, 0);

      toast({
        title: t("Party Report Downloaded", "கட்சி அறிக்கை பதிவிறக்கப்பட்டது"),
        description: t(`Total Profit/Loss: ₹${totalProfit.toFixed(2)} (${data.length} parties)`, 
                      `மொத்த லாபம்/நஷ்டம்: ₹${totalProfit.toFixed(2)} (${data.length} கட்சிகள்)`),
      });
    } catch (error) {
      console.error("Error generating party report:", error);
      toast({
        title: t("Error", "பிழை"),
        description: t("Failed to generate party report", "கட்சி அறிக்கை உருவாக்க முடியவில்லை"),
        variant: "destructive",
      });
    }
  };

  const clearFilters = () => {
    setDateRange({
      startDate: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0],
      endDate: new Date().toISOString().split('T')[0]
    });
    setPartyNameFilter("");
    setPartyDropdownOpen(false);
  };

  const data = getFilteredData();
  const totalProfit = data.reduce((sum, party) => sum + party.profitLoss, 0);
  const totalSalesValue = data.reduce((sum, party) => sum + party.totalSalesValue, 0);
  const totalPurchaseValue = data.reduce((sum, party) => sum + party.totalPurchaseValue, 0);
  const totalTransactions = data.reduce((sum, party) => sum + party.totalTransactions, 0);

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
              <Handshake className="h-6 w-6 text-teal-600" />
              <h1 className="text-2xl font-bold text-gray-800">
                {t("Party-wise Report", "கட்சி வாரியான அறிக்கை")}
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
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <Label className="text-sm font-medium text-gray-700 mb-1">
                  {t("Start Date", "தொடক்க தேতি")}
                </Label>
                <Input
                  type="date"
                  value={dateRange.startDate}
                  onChange={(e) => setDateRange(prev => ({ ...prev, startDate: e.target.value }))}
                />
              </div>
              <div>
                <Label className="text-sm font-medium text-gray-700 mb-1">
                  {t("End Date", "முடিवு தேতি")}
                </Label>
                <Input
                  type="date"
                  value={dateRange.endDate}
                  onChange={(e) => setDateRange(prev => ({ ...prev, endDate: e.target.value }))}
                />
              </div>
              <div>
                <Label className="text-sm font-medium text-gray-700 mb-1">
                  {t("Party Name", "কট्சি পেয়র্")}
                </Label>
                <Input
                  type="text"
                  placeholder={t("Search by party name...", "কট्षি পেয়রைত् তেদুং்গल্...")}
                  value={partyNameFilter}
                  onChange={(e) => setPartyNameFilter(e.target.value)}
                />
              </div>
              <div className="flex items-end space-x-2">
                <Button variant="outline" onClick={clearFilters} className="flex-1">
                  {t("Clear Filters", "ৱডিকট্টিগলৈ অঝিক্কৱুম্")}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Summary */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <Card>
            <CardContent className="p-4">
              <div className="text-sm text-gray-600">{t("Total Parties", "மொத்த கட்சிகள்")}</div>
              <div className="text-2xl font-bold text-teal-600">{data.length}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-sm text-gray-600">{t("Total Transactions", "மொத்த பரிவர்த்தனைகள்")}</div>
              <div className="text-2xl font-bold text-blue-600">{totalTransactions}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-sm text-gray-600">{t("Total Business Value", "மொத்த வணிக மதிப்பு")}</div>
              <div className="text-2xl font-bold text-purple-600">₹{(totalSalesValue + totalPurchaseValue).toFixed(2)}</div>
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

        {/* Actions */}
        <Card>
          <CardContent className="p-6">
            <div className="flex justify-center space-x-4">
              <Button onClick={handlePreview} variant="outline" size="lg">
                <Eye className="h-5 w-5 mr-2" />
                {t("Preview Report", "அறிக்கை முன்னோட்டம்")}
              </Button>
              <Button onClick={generatePartyReport} size="lg" className="bg-teal-600 hover:bg-teal-700">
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