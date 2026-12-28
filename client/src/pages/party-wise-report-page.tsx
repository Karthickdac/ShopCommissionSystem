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
import { Download, Eye, Handshake, ArrowLeft, Filter, Check, ChevronsUpDown } from "lucide-react";
import { InlineReportTable } from "@/components/inline-report-table";
import { ReportPreview } from "@/components/report-preview";
import { useToast } from "@/hooks/use-toast";
import { generateReportPDF } from "@/utils/document-print";
import type { Sale, Purchase, Party } from "@shared/schema";
import { Link } from "wouter";
import { cn } from "@/lib/utils";

export default function PartyWiseReportPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [dateRange, setDateRange] = useState({
    startDate: istToday().slice(0,8)+'01',
    endDate: istToday()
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
      const saleDate = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(sale.saleDate));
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
      const purchaseDate = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(purchase.purchaseDate));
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

    // Suppliers with only an opening balance still appear (payable report).
    parties.forEach((party:any) => {
      if (!partyStats.has(party.id) && Number(party.openingBalance))
        partyStats.set(party.id, { partyId: party.id, partyName: party.name, mobile: party.mobile || '',
          totalSalesQty:0,totalSalesValue:0,totalPurchaseQty:0,totalPurchaseValue:0,salesCount:0,purchaseCount:0,lastTransaction:null });
    });
    let filteredStats = Array.from(partyStats.values()).map(stats => ({
      openingBalance: Number((parties.find((p:any)=>p.id===stats.partyId) as any)?.openingBalance) || 0,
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
        variant: "destructive"
      });
    }
  };

  const clearFilters = () => {
    setDateRange({
      startDate: istToday().slice(0,8)+'01',
      endDate: istToday()
    });
    setPartyNameFilter("");
  };

  const handlePreview = () => {
    const data = getFilteredData();
    
    const columns = [
      { key: 'partyName', label: 'Party Name', labelTamil: 'கட்சி பெயர்' },
      { key: 'mobile', label: 'Mobile', labelTamil: 'மொபைல்' },
      { key: 'openingBalance', label: 'Opening Balance', labelTamil: 'தொடக்க இருப்பு' },
      { key: 'totalPurchaseValue', label: 'Purchase Value', labelTamil: 'கொள்முதல் மதிப்பு' },
      { key: 'totalSalesValue', label: 'Sales Value', labelTamil: 'விற்பனை மதிப்பு' },
      { key: 'profitLoss', label: 'Profit/Loss', labelTamil: 'லாபம்/நஷ்டம்' },
      { key: 'totalTransactions', label: 'Total Transactions', labelTamil: 'மொத்த பரிவர்த்தனைகள்' },
      { key: 'avgTransactionValue', label: 'Avg Transaction', labelTamil: 'சராசரி பரிவர்த்தனை' },
      { key: 'lastTransactionDate', label: 'Last Transaction', labelTamil: 'கடைசி பரிவர்த்தனை' }
    ];

    const formattedData = data.map(item => ({
      ...item,
      'Party Name': item.partyName,
      'Mobile': item.mobile,
      'Opening Balance': `₹${(item.openingBalance||0).toFixed(2)}`,
      'Purchase Value': `₹${item.totalPurchaseValue.toFixed(2)}`,
      'Sales Value': `₹${item.totalSalesValue.toFixed(2)}`,
      'Profit/Loss': `₹${item.profitLoss.toFixed(2)}`,
      'Total Transactions': item.totalTransactions,
      'Avg Transaction': `₹${item.avgTransactionValue.toFixed(2)}`,
      'Last Transaction': item.lastTransactionDate
    }));

    const title = `Party-wise Report (${dateRange.startDate} to ${dateRange.endDate})`;
    
    setPreviewData(formattedData);
    setPreviewColumns(columns);
    setPreviewTitle(title);
    setShowPreview(true);
  };

  const generatePartyReport = () => {
    const data = getFilteredData();
    const headers = ['Party Name', 'Mobile', 'Opening Balance', 'Purchase Value', 'Sales Value', 'Profit/Loss', 'Total Transactions', 'Avg Transaction', 'Last Transaction'];
    const formattedData = data.map(item => ({
      'Party Name': item.partyName,
      'Mobile': item.mobile,
      'Opening Balance': `₹${(item.openingBalance||0).toFixed(2)}`,
      'Purchase Value': `₹${item.totalPurchaseValue.toFixed(2)}`,
      'Sales Value': `₹${item.totalSalesValue.toFixed(2)}`,
      'Profit/Loss': `₹${item.profitLoss.toFixed(2)}`,
      'Total Transactions': item.totalTransactions,
      'Avg Transaction': `₹${item.avgTransactionValue.toFixed(2)}`,
      'Last Transaction': item.lastTransactionDate
    }));
    const title = `Party-wise Report (${dateRange.startDate} to ${dateRange.endDate})`;
    generatePDF(formattedData, 'party-wise-report.pdf', headers, title);
  };

  const data = getFilteredData();

  // Calculations
  const totalSalesValue = data.reduce((sum, item) => sum + item.totalSalesValue, 0);
  const totalPurchaseValue = data.reduce((sum, item) => sum + item.totalPurchaseValue, 0);
  const totalTransactions = data.reduce((sum, item) => sum + item.totalTransactions, 0);
  const totalProfit = totalSalesValue - totalPurchaseValue;

  return (
    <div className="container mx-auto p-4 space-y-6 max-w-7xl">
      <div className="space-y-6">
        {/* Header */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <Link to="/reports">
                <Button variant="ghost" size="sm" className="mb-2">
                  <ArrowLeft className="h-4 w-4 mr-2" />
                  {t("Back to Reports", "அறிக்கைகளுக்குத் திரும்பு")}
                </Button>
              </Link>
            </div>
            <div className="flex items-center space-x-3">
              <div className="p-2 bg-teal-100 rounded-lg">
                <Handshake className="h-6 w-6 text-teal-600" />
              </div>
              <div>
                <CardTitle className="text-xl font-bold text-teal-700">
                  {t("Party-wise Report", "கட்சி வாரியான அறிக்கை")}
                </CardTitle>
                <p className="text-sm text-gray-600">
                  {t("Detailed analysis of all party transactions, sales, and profitability", "அனைத்து கட்சி பரிவர்த்தனைகள், விற்பனை மற்றும் லாபத்தின் விரிவான பகுப்பாய்வு")}
                </p>
              </div>
            </div>
          </CardHeader>
        </Card>

        {/* Filters */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center space-x-2 text-lg">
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
                  {t("Party Name", "கட்சி பெயர்")}
                </Label>
                <Popover open={partyDropdownOpen} onOpenChange={setPartyDropdownOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      aria-expanded={partyDropdownOpen}
                      className="w-full justify-between"
                    >
                      {partyNameFilter ? partyNameFilter : t("Select party...", "கட்சியைத் தேர்ந்தெடுக்கவும்...")}
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-full p-0">
                    <Command>
                      <CommandInput 
                        placeholder={t("Search parties...", "கட்சிகளைத் தேடுங்கள்...")}
                        value={partyNameFilter}
                        onValueChange={setPartyNameFilter}
                      />
                      <CommandEmpty>{t("No parties found.", "கட்சிகள் இல்லை.")}</CommandEmpty>
                      <CommandGroup>
                        <CommandList>
                          {filteredParties.map(party => (
                            <CommandItem
                              key={party.id}
                              value={party.name}
                              onSelect={(currentValue) => {
                                setPartyNameFilter(currentValue === partyNameFilter ? "" : currentValue);
                                setPartyDropdownOpen(false);
                              }}
                            >
                              <Check
                                className={cn(
                                  "mr-2 h-4 w-4",
                                  partyNameFilter === party.name ? "opacity-100" : "opacity-0"
                                )}
                              />
                              <div className="flex flex-col">
                                <span className="font-medium">{party.name}</span>
                                <span className="text-sm text-gray-500">{party.mobile}</span>
                              </div>
                            </CommandItem>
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

        <InlineReportTable title={t("Suppliers","சப்ளையர்")}
          columns={[{key:'partyName',label:'Supplier',labelTamil:'சப்ளையர்'},{key:'totalPurchaseValue',label:'Purchase Value',labelTamil:'கொள்முதல் மதிப்பு',numeric:true},{key:'totalSalesValue',label:'Sales Value',labelTamil:'விற்பனை மதிப்பு',numeric:true},{key:'totalTransactions',label:'Transactions',labelTamil:'பரிவர்த்தனைகள்',numeric:true}]}
          rows={data.map((d:any)=>({...d,totalPurchaseValue:`₹${Number(d.totalPurchaseValue||0).toFixed(2)}`,totalSalesValue:`₹${Number(d.totalSalesValue||0).toFixed(2)}`}))} />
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