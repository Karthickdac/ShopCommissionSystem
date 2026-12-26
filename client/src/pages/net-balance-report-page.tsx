import { useState, useMemo, Fragment } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { ArrowLeft, FileText, Filter, Download, Search, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { Link } from "wouter";


import { downloadNetBalancePDF, printNetBalanceDocument, buildNetBalanceGroups, formatIndian, type NetBalanceDocument } from "@/utils/document-print";
import { useShop } from "@/hooks/use-shop";
import type { Customer, Sale, Collection, Place } from "@shared/schema";
import type { CustomerWithBalance } from "@/types/api";

export default function NetBalanceReportPage() {
  const { t } = useLanguage();
  const { shop } = useShop();
  const { toast } = useToast();
  
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedPlace, setSelectedPlace] = useState<string>("all");
  const [balanceFilter, setBalanceFilter] = useState<string>("all"); // all, positive, negative, zero
  const [sortBy, setSortBy] = useState<string>("place-original"); // place-original (older report), balance-desc, balance-asc, name-asc, name-desc

  const { data: customers = [] } = useQuery<CustomerWithBalance[]>({
    queryKey: ["/api/customers"],
  });

  const { data: sales = [] } = useQuery<Sale[]>({
    queryKey: ["/api/sales"],
  });

  const { data: collections = [] } = useQuery<Collection[]>({
    queryKey: ["/api/collections"],
  });

  const { data: places = [] } = useQuery<Place[]>({
    queryKey: ["/api/places"],
  });

  // Calculate net balance data
  const netBalanceData = useMemo(() => {
    return customers.map(customer => {
      const customerSales = sales.filter(sale => sale.customerId === customer.id);
      const customerCollections = collections.filter(collection => collection.customerId === customer.id);
      
      const totalSales = customerSales.reduce((sum, sale) => sum + parseFloat(sale.total), 0);
      const totalCollections = customerCollections.reduce((sum, collection) => sum + parseFloat(collection.amount), 0);
      
      const netBalance = parseFloat(customer.currentBalance || "0");
      const calculatedBalance = totalSales - totalCollections + parseFloat(customer.openingBalance || "0");
      
      const place = places.find(p => p.id === customer.placeId);
      
      return {
        id: customer.id,
        name: customer.name,
        englishName: customer.englishName || "",
        mobile: customer.mobile || "",
        place: place?.tamilName || place?.englishName || "",
        placeEnglish: place?.englishName || "",
        placeTamil: place?.tamilName || "",
        address: (customer as any).address || "",
        openingBalance: parseFloat(customer.openingBalance || "0"),
        currentBalance: netBalance,
        calculatedBalance,
        totalSales,
        totalCollections,
        salesCount: customerSales.length,
        collectionsCount: customerCollections.length,
        creditLimit: parseFloat(customer.creditLimit || "0"),
        isOverLimit: netBalance > parseFloat(customer.creditLimit || "0"),
        lastSaleDate: customerSales.length > 0 ? new Date(Math.max(...customerSales.map(s => new Date(s.saleDate).getTime()))) : null,
        lastCollectionDate: customerCollections.length > 0 ? new Date(Math.max(...customerCollections.map(c => new Date(c.collectionDate).getTime()))) : null
      };
    });
  }, [customers, sales, collections, places]);

  // Filter and sort data
  const filteredData = useMemo(() => {
    let filtered = netBalanceData.filter(customer => {
      const matchesSearch = 
        customer.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        customer.englishName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (customer.mobile && customer.mobile.includes(searchTerm));
      
      const matchesPlace = selectedPlace === "all" || customer.place === selectedPlace;
      
      const matchesBalance = (() => {
        if (balanceFilter === "positive") return customer.currentBalance > 0;
        if (balanceFilter === "negative") return customer.currentBalance < 0;
        if (balanceFilter === "zero") return customer.currentBalance === 0;
        return true;
      })();
      
      return matchesSearch && matchesPlace && matchesBalance;
    });

    // Sort data - default alphabetical sorting
    filtered.sort((a, b) => {
      switch (sortBy) {
        case "balance-desc":
          return b.currentBalance - a.currentBalance;
        case "balance-asc":
          return a.currentBalance - b.currentBalance;
        case "name-asc":
          return (a.name || a.englishName).localeCompare(b.name || b.englishName);
        case "name-desc":
          return (b.name || b.englishName).localeCompare(a.name || a.englishName);
        case "place-original":
        default:
          // Older report order: original (id) order; grouping by place
          // happens in buildNetBalanceGroups.
          return a.id - b.id;
      }
    });

    return filtered;
  }, [netBalanceData, searchTerm, selectedPlace, balanceFilter, sortBy]);

  // Calculate summary statistics
  const summary = useMemo(() => {
    const totalCustomers = filteredData.length;
    const totalBalance = filteredData.reduce((sum, customer) => sum + customer.currentBalance, 0);
    const totalSales = filteredData.reduce((sum, customer) => sum + customer.totalSales, 0);
    const totalCollections = filteredData.reduce((sum, customer) => sum + customer.totalCollections, 0);
    const positiveBalances = filteredData.filter(c => c.currentBalance > 0);
    const negativeBalances = filteredData.filter(c => c.currentBalance < 0);
    const zeroBalances = filteredData.filter(c => c.currentBalance === 0);
    const overLimitCustomers = filteredData.filter(c => c.isOverLimit);

    return {
      totalCustomers,
      totalBalance,
      totalSales,
      totalCollections,
      positiveCount: positiveBalances.length,
      positiveAmount: positiveBalances.reduce((sum, c) => sum + c.currentBalance, 0),
      negativeCount: negativeBalances.length,
      negativeAmount: negativeBalances.reduce((sum, c) => sum + Math.abs(c.currentBalance), 0),
      zeroCount: zeroBalances.length,
      overLimitCount: overLimitCustomers.length
    };
  }, [filteredData]);

  const [showTamilPreview, setShowTamilPreview] = useState(false);

  // Older Crystal Reports format: grouped by place, SNo | விபரம் | பற்று | வரவு.
  const reportCustomers = useMemo(
    () => filteredData.filter((c) => balanceFilter === "zero" || c.currentBalance !== 0),
    [filteredData, balanceFilter],
  );
  const grouped = useMemo(
    () => buildNetBalanceGroups(reportCustomers.map((c) => ({
      id: c.id, name: c.name, englishName: c.englishName, mobile: c.mobile,
      address: c.address, placeEnglish: c.placeEnglish, placeTamil: c.placeTamil,
      balance: c.currentBalance,
    }))),
    [reportCustomers],
  );
  const asOn = useMemo(
    () => new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }).replace(/\s+/g, "/"),
    [],
  );
  const netBalanceDoc = (): NetBalanceDocument => ({
    shop: shop ?? {},
    asOn,
    customers: reportCustomers.map((c) => ({
      id: c.id, name: c.name, englishName: c.englishName, mobile: c.mobile,
      address: c.address, placeEnglish: c.placeEnglish, placeTamil: c.placeTamil,
      balance: c.currentBalance,
    })),
  });

  const exportToPDF = async () => {
    try {
      if (!reportCustomers.length) {
        toast({ title: t("Error", "பிழை"), description: t("No data available to generate PDF", "PDF உருவாக்க தரவு இல்லை"), variant: "destructive" });
        return;
      }
      await downloadNetBalancePDF(netBalanceDoc());
      toast({ title: "Net Balance Report Downloaded", description: "Net Balance Report has been downloaded successfully" });
    } catch (error: any) {
      toast({ title: t("Error", "பிழை"), description: `Failed to generate PDF: ${error.message}`, variant: "destructive" });
    }
  };

  const exportToCSV = () => {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows: string[] = [`Net Balance as on - ${asOn}`, "SNo,விபரம்,பற்று,வரவு"];
    for (const g of grouped.groups) {
      for (const l of g.lines) {
        if (l.kind === "group") rows.push(["", esc(l.detail), "", ""].join(","));
        else if (l.kind === "subtotal") rows.push(["", "", l.debit ? l.debit.toFixed(2) : "", l.credit ? l.credit.toFixed(2) : ""].join(","));
        else rows.push([l.sno ?? "", esc(l.detail), l.debit ? l.debit.toFixed(2) : "", l.credit ? l.credit.toFixed(2) : ""].join(","));
      }
    }
    rows.push(["", esc("Grand Total"), grouped.totalDebit.toFixed(2), grouped.totalCredit.toFixed(2)].join(","));
    const blob = new Blob(["\ufeff" + rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Net_Balance_as_on_-_${asOn.replace(/\//g, "_")}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const handleTamilPreview = () => {
    setShowTamilPreview(true);
  };

  const handlePrint = () => {
    printNetBalanceDocument(netBalanceDoc());
  };
  const getBalanceStatusColor = (balance: number) => {
    if (balance > 0) return "text-green-600";
    if (balance < 0) return "text-red-600";
    return "text-gray-600";
  };

  const getBalanceIcon = (balance: number) => {
    if (balance > 0) return <TrendingUp className="h-4 w-4" />;
    if (balance < 0) return <TrendingDown className="h-4 w-4" />;
    return <Minus className="h-4 w-4" />;
  };

  return (
    <div className="min-h-screen bg-gray-50 p-4 sm:p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/reports">
              <Button variant="outline" size="sm">
                <ArrowLeft className="h-4 w-4 mr-2" />
                {t("Back to Reports", "அறிக்கைகளுக்கு திரும்பு")}
              </Button>
            </Link>
            <div className="flex items-center space-x-2">
              <FileText className="h-6 w-6 text-blue-600" />
              <h1 className="text-2xl font-bold text-gray-800">
                {t("Net Balance Report", "நிகர இருப்பு அறிக்கை")}
              </h1>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={handleTamilPreview} className="bg-green-600 hover:bg-green-700">
              <FileText className="h-4 w-4 mr-2" />
              {t("Tamil Preview & Print", "தமிழ் முன்னோட்டம் & அச்சிடு")}
            </Button>
            <Button onClick={exportToPDF} className="bg-blue-600 hover:bg-blue-700">
              <Download className="h-4 w-4 mr-2" />
              {t("Export PDF", "PDF ஏற்றுமதி")}
            </Button>
            <Button onClick={exportToCSV} variant="outline">
              <Download className="h-4 w-4 mr-2" />
              CSV
            </Button>

          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <Card>
            <CardContent className="p-4">
              <div className="text-sm text-gray-600">{t("Total Customers", "மொத்த வாடிக்கையாளர்கள்")}</div>
              <div className="text-2xl font-bold text-blue-600">{summary.totalCustomers}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-sm text-gray-600">{t("Net Balance", "நிகர இருப்பு")}</div>
              <div className={`text-2xl font-bold ${getBalanceStatusColor(summary.totalBalance)}`}>
                ₹{summary.totalBalance.toFixed(2)}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-sm text-gray-600">{t("Positive Balances", "நேர்மறை இருப்புகள்")}</div>
              <div className="text-2xl font-bold text-green-600">{summary.positiveCount}</div>
              <div className="text-sm text-gray-500">₹{summary.positiveAmount.toFixed(2)}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-sm text-gray-600">{t("Negative Balances", "எதிர்மறை இருப்புகள்")}</div>
              <div className="text-2xl font-bold text-red-600">{summary.negativeCount}</div>
              <div className="text-sm text-gray-500">₹{summary.negativeAmount.toFixed(2)}</div>
            </CardContent>
          </Card>
        </div>

        {/* Filters */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Filter className="h-5 w-5" />
              <span>{t("Filters", "வடிகட்டிகள்")}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <Label className="text-sm font-medium text-gray-700 mb-1">
                  {t("Search", "தேடல்")}
                </Label>
                <div className="relative">
                  <Search className="h-4 w-4 absolute left-3 top-3 text-gray-400" />
                  <Input
                    placeholder={t("Search by name or mobile", "பெயர் அல்லது மொபைல் மூலம் தேடுங்கள்")}
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10"
                  />
                </div>
              </div>

              <div>
                <Label className="text-sm font-medium text-gray-700 mb-1">
                  {t("Place", "இடம்")}
                </Label>
                <Select value={selectedPlace} onValueChange={setSelectedPlace}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("Select place", "இடத்தைத் தேர்ந்தெடுக்கவும்")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("All Places", "அனைத்து இடங்களும்")}</SelectItem>
                    {places.map((place) => (
                      <SelectItem key={place.id} value={place.tamilName}>
                        {place.tamilName} ({place.englishName})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-sm font-medium text-gray-700 mb-1">
                  {t("Balance Filter", "இருப்பு வடிகட்டி")}
                </Label>
                <Select value={balanceFilter} onValueChange={setBalanceFilter}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("All Balances", "அனைத்து இருப்புகளும்")}</SelectItem>
                    <SelectItem value="positive">{t("Positive Only", "நேர்மறை மட்டும்")}</SelectItem>
                    <SelectItem value="negative">{t("Negative Only", "எதிர்மறை மட்டும்")}</SelectItem>
                    <SelectItem value="zero">{t("Zero Balance", "பூஜ்ய இருப்பு")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-sm font-medium text-gray-700 mb-1">
                  {t("Sort By", "வரிசைப்படுத்து")}
                </Label>
                <Select value={sortBy} onValueChange={setSortBy}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="place-original">{t("Place (Older Report Order)", "இடம் (பழைய அறிக்கை வரிசை)")}</SelectItem>
                    <SelectItem value="balance-desc">{t("Balance (High to Low)", "இருப்பு (அதிக முதல் குறைவு)")}</SelectItem>
                    <SelectItem value="balance-asc">{t("Balance (Low to High)", "இருப்பு (குறைவு முதல் அதிகம்)")}</SelectItem>
                    <SelectItem value="name-asc">{t("Name (A to Z)", "பெயர் (A முதல் Z)")}</SelectItem>
                    <SelectItem value="name-desc">{t("Name (Z to A)", "பெயர் (Z முதல் A)")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Balance Report Table — older format: grouped by place */}
        <Card>
          <CardHeader>
            <CardTitle>Net Balance as on - {asOn}</CardTitle>
            <div className="text-sm text-gray-500">{t("Records", "பதிவுகள்")}: {grouped.count}</div>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="border-b-2 border-gray-800">
                    <th className="p-3 text-center font-bold w-16">SNo</th>
                    <th className="p-3 text-left font-bold">விபரம்</th>
                    <th className="p-3 text-right font-bold">பற்று</th>
                    <th className="p-3 text-right font-bold">வரவு</th>
                  </tr>
                </thead>
                <tbody>
                  {grouped.groups.map((g) => (
                    <Fragment key={g.place}>
                      {g.lines.map((l, i) => l.kind === "group" ? (
                        <tr key={`${g.place}-h`} className="bg-gray-100">
                          <td className="p-3" />
                          <td className="p-3 font-extrabold tracking-wide">{l.detail}</td>
                          <td className="p-3" /><td className="p-3" />
                        </tr>
                      ) : l.kind === "subtotal" ? (
                        <tr key={`${g.place}-s`} className="border-t border-gray-400 font-bold">
                          <td className="p-3" /><td className="p-3" />
                          <td className="p-3 text-right tabular-nums">{l.debit ? formatIndian(l.debit) : ""}</td>
                          <td className="p-3 text-right tabular-nums">{l.credit ? formatIndian(l.credit) : ""}</td>
                        </tr>
                      ) : (
                        <tr key={`${g.place}-${l.sno}`} className="border-b hover:bg-gray-50">
                          <td className="p-3 text-center tabular-nums">{l.sno}</td>
                          <td className="p-3">{l.detail}</td>
                          <td className="p-3 text-right tabular-nums">{l.debit ? formatIndian(l.debit) : ""}</td>
                          <td className="p-3 text-right tabular-nums">{l.credit ? formatIndian(l.credit) : ""}</td>
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                  {grouped.count > 0 && (
                    <tr className="border-t-2 border-gray-800 bg-emerald-50 font-extrabold">
                      <td className="p-3" />
                      <td className="p-3">Grand Total</td>
                      <td className="p-3 text-right tabular-nums">{formatIndian(grouped.totalDebit)}</td>
                      <td className="p-3 text-right tabular-nums">{formatIndian(grouped.totalCredit)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
              {grouped.count === 0 && (
                <div className="text-center py-8 text-gray-500">
                  {t("No customers found matching the criteria", "நிபந்தனைகளுக்கு பொருந்தும் வாடிக்கையாளர்கள் இல்லை")}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tamil Preview Modal */}
      {showTamilPreview && (
        <div className="fixed inset-0 z-50 bg-black bg-opacity-50 flex items-center justify-center p-4 modal-backdrop">
          <div className="bg-white rounded-lg shadow-xl max-w-4xl w-full max-h-[90vh] overflow-hidden modal-content">
            <div className="flex items-center justify-between p-4 border-b print:hidden">
              <h2 className="text-xl font-semibold">Net Balance Report - Tamil Preview</h2>
              <div className="flex space-x-2">
                <Button onClick={handlePrint} className="bg-blue-600 hover:bg-blue-700">
                  <Download className="h-4 w-4 mr-2" />
                  Print
                </Button>
                <Button onClick={() => setShowTamilPreview(false)} variant="outline">
                  Close
                </Button>
              </div>
            </div>
            
            <div className="overflow-auto max-h-[calc(90vh-80px)]">
              <div className="p-8 print:p-4">
                <TamilNetBalancePreview grouped={grouped} asOn={asOn} shopName={shop?.name || ""} shopTamilName={shop?.tamilName || ""} />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Tamil Preview — same grouped older format as print/PDF.
function TamilNetBalancePreview({ grouped, asOn, shopName, shopTamilName }: {
  grouped: ReturnType<typeof buildNetBalanceGroups>;
  asOn: string; shopName: string; shopTamilName: string;
}) {
  return (
    <div className="text-sm" style={{ fontFamily: "'Noto Sans','Noto Sans Tamil',sans-serif" }}>
      <div className="text-center mb-4">
        {shopTamilName && <div className="text-lg font-bold">{shopTamilName}</div>}
        {shopName && <div className="font-bold tracking-wide">{shopName}</div>}
        <h1 className="text-lg font-bold mt-2">Net Balance as on - {asOn}</h1>
        <div className="text-sm text-gray-500">Records: {grouped.count}</div>
      </div>
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b-2 border-gray-800">
            <th className="p-2 text-center font-bold w-16">SNo</th>
            <th className="p-2 text-left font-bold">விபரம்</th>
            <th className="p-2 text-right font-bold">பற்று</th>
            <th className="p-2 text-right font-bold">வரவு</th>
          </tr>
        </thead>
        <tbody>
          {grouped.groups.map((g) => (
            <Fragment key={g.place}>
              {g.lines.map((l) => l.kind === "group" ? (
                <tr key={`${g.place}-h`} className="bg-gray-100">
                  <td className="p-2" /><td className="p-2 font-extrabold tracking-wide">{l.detail}</td>
                  <td className="p-2" /><td className="p-2" />
                </tr>
              ) : l.kind === "subtotal" ? (
                <tr key={`${g.place}-s`} className="border-t border-gray-400 font-bold">
                  <td className="p-2" /><td className="p-2" />
                  <td className="p-2 text-right tabular-nums">{l.debit ? formatIndian(l.debit) : ""}</td>
                  <td className="p-2 text-right tabular-nums">{l.credit ? formatIndian(l.credit) : ""}</td>
                </tr>
              ) : (
                <tr key={`${g.place}-${l.sno}`} className="border-b">
                  <td className="p-2 text-center tabular-nums">{l.sno}</td>
                  <td className="p-2">{l.detail}</td>
                  <td className="p-2 text-right tabular-nums">{l.debit ? formatIndian(l.debit) : ""}</td>
                  <td className="p-2 text-right tabular-nums">{l.credit ? formatIndian(l.credit) : ""}</td>
                </tr>
              ))}
            </Fragment>
          ))}
          <tr className="border-t-2 border-gray-800 bg-emerald-50 font-extrabold">
            <td className="p-2" /><td className="p-2">Grand Total</td>
            <td className="p-2 text-right tabular-nums">{formatIndian(grouped.totalDebit)}</td>
            <td className="p-2 text-right tabular-nums">{formatIndian(grouped.totalCredit)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
