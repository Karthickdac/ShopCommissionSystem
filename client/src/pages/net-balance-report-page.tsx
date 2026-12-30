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


import { downloadNetBalancePDF, printNetBalanceDocument, buildNetBalanceGroups, formatIndian, netBalancePrintHtml, type NetBalanceDocument } from "@/utils/document-print";
import { useShop } from "@/hooks/use-shop";
import { PrintLanguageSelector, usePrintLang } from "@/components/print-language-selector";
import type { Customer, Sale, Collection, Place } from "@shared/schema";
import type { CustomerWithBalance } from "@/types/api";

export default function NetBalanceReportPage() {
  const { t, language } = useLanguage();
  const printLang = usePrintLang();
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
    })), language),
    [reportCustomers, language],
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
      toast({ title: t("Net Balance PDF ready", "நிகர இருப்பு PDF தயார்") });
    } catch (error: any) {
      toast({ title: t("Error", "பிழை"), description: `Failed to generate PDF: ${error.message}`, variant: "destructive" });
    }
  };

  const exportToCSV = () => {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows: string[] = [language === "ta" ? `நிகர இருப்பு - ${asOn}` : `Net Balance as on - ${asOn}`, language === "ta" ? "வ.எண்,விபரம்,பற்று,வரவு" : "SNo,Details,Debit,Credit"];
    for (const g of grouped.groups) {
      for (const l of g.lines) {
        if (l.kind === "group") rows.push(["", esc(l.detail), "", ""].join(","));
        else if (l.kind === "subtotal") rows.push(["", "", l.debit ? l.debit.toFixed(2) : "", l.credit ? l.credit.toFixed(2) : ""].join(","));
        else rows.push([l.sno ?? "", esc(l.detail), l.debit ? l.debit.toFixed(2) : "", l.credit ? l.credit.toFixed(2) : ""].join(","));
      }
    }
    rows.push(["", esc(language === "ta" ? "மொத்தம்" : "Grand Total"), grouped.totalDebit.toFixed(2), grouped.totalCredit.toFixed(2)].join(","));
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
    <div className="min-h-screen min-w-0 overflow-x-clip bg-gray-50 px-3 pt-3 pb-[calc(88px+env(safe-area-inset-bottom))] sm:px-6 sm:pt-6 lg:pb-6">
      <div className="mx-auto w-full min-w-0 max-w-7xl">
        {/* Header */}
        <div className="mb-4 flex min-w-0 flex-col gap-3 sm:mb-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
            <Link href="/reports">
              <Button variant="outline" size="sm" className="min-h-[44px] max-w-full whitespace-normal">
                <ArrowLeft className="h-4 w-4 mr-2 shrink-0" />
                {t("Back to Reports", "அறிக்கைகளுக்கு திரும்பு")}
              </Button>
            </Link>
            <div className="flex min-w-0 items-center gap-2">
              <FileText className="h-6 w-6 shrink-0 text-blue-600" />
              <h1 className="min-w-0 break-words text-xl font-bold leading-tight text-gray-800 sm:text-2xl">
                {t("Net Balance Report", "நிகர இருப்பு அறிக்கை")}
              </h1>
            </div>
          </div>
          <div className="grid min-w-0 grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
            <div className="col-span-2 min-w-0 [&_button]:min-h-[44px] sm:col-span-1">
              <PrintLanguageSelector />
            </div>
            <Button onClick={handleTamilPreview} className="min-h-[44px] w-full min-w-0 whitespace-normal bg-green-600 hover:bg-green-700 sm:w-auto">
              <FileText className="h-4 w-4 mr-2 shrink-0" />
              {t("Preview & Print", "முன்னோட்டம் & அச்சிடு")}
            </Button>
            <Button onClick={exportToPDF} className="min-h-[44px] w-full min-w-0 whitespace-normal bg-blue-600 hover:bg-blue-700 sm:w-auto">
              <Download className="h-4 w-4 mr-2 shrink-0" />
              {t("Export PDF", "PDF ஏற்றுமதி")}
            </Button>
            <Button onClick={exportToCSV} variant="outline" className="col-span-2 min-h-[44px] w-full min-w-0 whitespace-normal sm:col-span-1 sm:w-auto">
              <Download className="h-4 w-4 mr-2 shrink-0" />
              CSV
            </Button>

          </div>
        </div>

        {/* Summary Cards */}
        <div className="mb-4 grid min-w-0 grid-cols-2 gap-2 sm:mb-6 sm:gap-4 lg:grid-cols-4">
          <Card className="min-w-0">
            <CardContent className="min-w-0 p-3 sm:p-4">
              <div className="break-words text-xs leading-snug text-gray-600 sm:text-sm">{t("Total Customers", "மொத்த வாடிக்கையாளர்கள்")}</div>
              <div className="break-words text-xl font-bold tabular-nums [overflow-wrap:anywhere] text-blue-600 sm:text-2xl">{summary.totalCustomers}</div>
            </CardContent>
          </Card>
          <Card className="min-w-0">
            <CardContent className="min-w-0 p-3 sm:p-4">
              <div className="break-words text-xs leading-snug text-gray-600 sm:text-sm">{t("Net Balance", "நிகர இருப்பு")}</div>
              <div className={`break-words text-base font-bold leading-tight tabular-nums [overflow-wrap:anywhere] min-[430px]:text-lg sm:text-2xl ${getBalanceStatusColor(summary.totalBalance)}`}>
                ₹{summary.totalBalance.toFixed(2)}
              </div>
            </CardContent>
          </Card>
          <Card className="min-w-0">
            <CardContent className="min-w-0 p-3 sm:p-4">
              <div className="break-words text-xs leading-snug text-gray-600 sm:text-sm">{t("Positive Balances", "நேர்மறை இருப்புகள்")}</div>
              <div className="break-words text-xl font-bold tabular-nums [overflow-wrap:anywhere] text-green-600 sm:text-2xl">{summary.positiveCount}</div>
              <div className="break-words text-xs tabular-nums [overflow-wrap:anywhere] text-gray-500 sm:text-sm">₹{summary.positiveAmount.toFixed(2)}</div>
            </CardContent>
          </Card>
          <Card className="min-w-0">
            <CardContent className="min-w-0 p-3 sm:p-4">
              <div className="break-words text-xs leading-snug text-gray-600 sm:text-sm">{t("Negative Balances", "எதிர்மறை இருப்புகள்")}</div>
              <div className="break-words text-xl font-bold tabular-nums [overflow-wrap:anywhere] text-red-600 sm:text-2xl">{summary.negativeCount}</div>
              <div className="break-words text-xs tabular-nums [overflow-wrap:anywhere] text-gray-500 sm:text-sm">₹{summary.negativeAmount.toFixed(2)}</div>
            </CardContent>
          </Card>
        </div>

        {/* Filters */}
        <Card className="mb-4 min-w-0 sm:mb-6">
          <CardHeader className="px-3 py-3 sm:px-6 sm:py-4">
            <CardTitle className="flex min-w-0 items-center gap-2">
              <Filter className="h-5 w-5 shrink-0" />
              <span>{t("Filters", "வடிகட்டிகள்")}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="px-3 pb-3 sm:px-6 sm:pb-6">
            <div className="grid min-w-0 grid-cols-1 gap-3 min-[480px]:grid-cols-2 sm:gap-4 lg:grid-cols-4">
              <div className="min-w-0 min-[480px]:col-span-2 lg:col-span-1">
                <Label className="mb-1.5 block break-words text-sm font-medium leading-snug text-gray-700">
                  {t("Search", "தேடல்")}
                </Label>
                <div className="relative">
                  <Search className="h-4 w-4 absolute left-3 top-3 text-gray-400" />
                  <Input
                    placeholder={t("Search by name or mobile", "பெயர் அல்லது மொபைல் மூலம் தேடுங்கள்")}
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="min-h-[44px] w-full min-w-0 pl-10"
                  />
                </div>
              </div>

              <div className="min-w-0">
                <Label className="mb-1.5 block break-words text-sm font-medium leading-snug text-gray-700">
                  {t("Place", "இடம்")}
                </Label>
                <Select value={selectedPlace} onValueChange={setSelectedPlace}>
                  <SelectTrigger className="min-h-[44px] w-full min-w-0 [&>span]:truncate">
                    <SelectValue placeholder={t("Select place", "இடத்தைத் தேர்ந்தெடுக்கவும்")} />
                  </SelectTrigger>
                  <SelectContent className="max-w-[calc(100vw-2rem)]">
                    <SelectItem value="all">{t("All Places", "அனைத்து இடங்களும்")}</SelectItem>
                    {places.map((place) => (
                      <SelectItem key={place.id} value={place.tamilName}>
                        {language === "ta" ? place.tamilName : (place.englishName || place.tamilName)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="min-w-0">
                <Label className="mb-1.5 block break-words text-sm font-medium leading-snug text-gray-700">
                  {t("Balance Filter", "இருப்பு வடிகட்டி")}
                </Label>
                <Select value={balanceFilter} onValueChange={setBalanceFilter}>
                  <SelectTrigger className="min-h-[44px] w-full min-w-0 [&>span]:truncate">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-w-[calc(100vw-2rem)]">
                    <SelectItem value="all">{t("All Balances", "அனைத்து இருப்புகளும்")}</SelectItem>
                    <SelectItem value="positive">{t("Positive Only", "நேர்மறை மட்டும்")}</SelectItem>
                    <SelectItem value="negative">{t("Negative Only", "எதிர்மறை மட்டும்")}</SelectItem>
                    <SelectItem value="zero">{t("Zero Balance", "பூஜ்ய இருப்பு")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="min-w-0">
                <Label className="mb-1.5 block break-words text-sm font-medium leading-snug text-gray-700">
                  {t("Sort By", "வரிசைப்படுத்து")}
                </Label>
                <Select value={sortBy} onValueChange={setSortBy}>
                  <SelectTrigger className="min-h-[44px] w-full min-w-0 [&>span]:truncate">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-w-[calc(100vw-2rem)]">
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
        <Card className="min-w-0 overflow-hidden">
          <CardHeader className="px-3 py-3 sm:px-6 sm:py-4">
            <CardTitle className="min-w-0 break-words text-base leading-snug sm:text-lg">{t("Net Balance as on", "நிகர இருப்பு")} - {asOn}</CardTitle>
            <div className="text-sm text-gray-500">{t("Records", "பதிவுகள்")}: {grouped.count}</div>
          </CardHeader>
          <CardContent className="min-w-0 px-2 pb-3 sm:px-6 sm:pb-6">
            <div className="max-h-[70dvh] w-full min-w-0 overflow-auto overscroll-contain [-webkit-overflow-scrolling:touch]">
              <table className="w-full min-w-[340px] border-collapse text-[13px] sm:text-base md:min-w-0">
                <thead>
                  <tr className="border-b-2 border-gray-800">
                    <th className="sticky top-0 z-10 w-10 bg-white p-1.5 text-center font-bold sm:w-16 sm:p-3">{t("SNo", "வ.எண்")}</th>
                    <th className="sticky top-0 z-10 bg-white p-2 text-left font-bold sm:p-3">{t("Details", "விபரம்")}</th>
                    <th className="sticky top-0 z-10 bg-white p-2 text-right font-bold sm:p-3">{t("Debit", "பற்று")}</th>
                    <th className="sticky top-0 z-10 bg-white p-2 text-right font-bold sm:p-3">{t("Credit", "வரவு")}</th>
                  </tr>
                </thead>
                <tbody>
                  {grouped.groups.map((g) => (
                    <Fragment key={g.place}>
                      {g.lines.map((l, i) => l.kind === "group" ? (
                        <tr key={`${g.place}-h`} className="bg-gray-100">
                          <td className="p-2 sm:p-3" />
                          <td className="min-w-[110px] break-words p-2 font-extrabold tracking-wide [overflow-wrap:anywhere] sm:p-3">{l.detail}</td>
                          <td className="p-2 sm:p-3" /><td className="p-2 sm:p-3" />
                        </tr>
                      ) : l.kind === "subtotal" ? (
                        <tr key={`${g.place}-s`} className="border-t border-gray-400 font-bold">
                          <td className="p-2 sm:p-3" /><td className="p-2 sm:p-3" />
                          <td className="whitespace-nowrap p-2 text-right tabular-nums sm:p-3">{l.debit ? formatIndian(l.debit) : ""}</td>
                          <td className="whitespace-nowrap p-2 text-right tabular-nums sm:p-3">{l.credit ? formatIndian(l.credit) : ""}</td>
                        </tr>
                      ) : (
                        <tr key={`${g.place}-${l.sno}`} className="border-b hover:bg-gray-50">
                          <td className="p-2 text-center tabular-nums sm:p-3">{l.sno}</td>
                          <td className="min-w-[110px] break-words p-2 [overflow-wrap:anywhere] sm:p-3">{l.detail}</td>
                          <td className="whitespace-nowrap p-2 text-right tabular-nums sm:p-3">{l.debit ? formatIndian(l.debit) : ""}</td>
                          <td className="whitespace-nowrap p-2 text-right tabular-nums sm:p-3">{l.credit ? formatIndian(l.credit) : ""}</td>
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                  {grouped.count > 0 && (
                    <tr className="border-t-2 border-gray-800 bg-emerald-50 font-extrabold">
                      <td className="p-2 sm:p-3" />
                      <td className="break-words p-2 [overflow-wrap:anywhere] sm:p-3">{t("Grand Total", "மொத்தம்")}</td>
                      <td className="whitespace-nowrap p-2 text-right tabular-nums sm:p-3">{formatIndian(grouped.totalDebit)}</td>
                      <td className="whitespace-nowrap p-2 text-right tabular-nums sm:p-3">{formatIndian(grouped.totalCredit)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
              {grouped.count === 0 && (
                <div className="break-words px-3 py-8 text-center text-gray-500">
                  {t("No customers found matching the criteria", "நிபந்தனைகளுக்கு பொருந்தும் வாடிக்கையாளர்கள் இல்லை")}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tamil Preview Modal */}
      {showTamilPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-x-clip bg-black bg-opacity-50 p-2 modal-backdrop sm:p-4">
          <div className="modal-content max-h-[92dvh] w-full min-w-0 max-w-4xl overflow-hidden rounded-lg bg-white shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3 print:hidden sm:p-4">
              <h2 className="min-w-0 break-words text-base font-semibold sm:text-xl">{t("Net Balance Preview", "நிகர இருப்பு முன்னோட்டம்")}</h2>
              <div className="flex min-w-0 flex-1 gap-2 sm:flex-none">
                <Button onClick={handlePrint} className="min-h-[44px] flex-1 whitespace-normal bg-blue-600 hover:bg-blue-700 sm:flex-none">
                  <Download className="h-4 w-4 mr-2" />
                  {t("Print", "அச்சிடு")}
                </Button>
                <Button onClick={() => setShowTamilPreview(false)} variant="outline" className="min-h-[44px] flex-1 whitespace-normal sm:flex-none">
                  {t("Close", "மூடு")}
                </Button>
              </div>
            </div>
            
            <div className="max-h-[calc(92dvh-96px)] min-w-0 overflow-auto overscroll-contain">
              <iframe title="Net Balance" srcDoc={netBalancePrintHtml({ ...netBalanceDoc(), lang: printLang })}
                className="h-[65dvh] w-full min-w-0 bg-white sm:h-[70dvh]" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

