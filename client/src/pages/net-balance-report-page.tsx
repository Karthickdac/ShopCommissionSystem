import { useState, useMemo } from "react";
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
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { Customer, Sale, Collection, Place } from "@shared/schema";

export default function NetBalanceReportPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedPlace, setSelectedPlace] = useState<string>("all");
  const [balanceFilter, setBalanceFilter] = useState<string>("all"); // all, positive, negative, zero
  const [sortBy, setSortBy] = useState<string>("balance-desc"); // balance-desc, balance-asc, name-asc, name-desc

  const { data: customers = [] } = useQuery<Customer[]>({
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
        openingBalance: parseFloat(customer.openingBalance || "0"),
        currentBalance: netBalance,
        calculatedBalance,
        totalSales,
        totalCollections,
        salesCount: customerSales.length,
        collectionsCount: customerCollections.length,
        creditLimit: parseFloat(customer.creditLimit || "0"),
        isOverLimit: netBalance > parseFloat(customer.creditLimit || "0"),
        lastSaleDate: customerSales.length > 0 ? new Date(Math.max(...customerSales.map(s => new Date(s.date).getTime()))) : null,
        lastCollectionDate: customerCollections.length > 0 ? new Date(Math.max(...customerCollections.map(c => new Date(c.date).getTime()))) : null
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

    // Sort data
    filtered.sort((a, b) => {
      switch (sortBy) {
        case "balance-desc":
          return b.currentBalance - a.currentBalance;
        case "balance-asc":
          return a.currentBalance - b.currentBalance;
        case "name-asc":
          return a.name.localeCompare(b.name);
        case "name-desc":
          return b.name.localeCompare(a.name);
        default:
          return 0;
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

  const exportToPDF = () => {
    const pdf = new jsPDF();
    
    // Add title
    pdf.setFontSize(18);
    pdf.text("Net Balance Report / நிகர இருப்பு அறிக்கை", 14, 22);
    
    // Add summary
    pdf.setFontSize(10);
    pdf.text(`Total Customers / மொத்த வாடிக்கையாளர்கள்: ${summary.totalCustomers}`, 14, 35);
    pdf.text(`Total Net Balance / மொத்த நிகர இருப்பு: Rs.${summary.totalBalance.toFixed(2)}`, 14, 42);
    pdf.text(`Positive Balances / நேர்மறை இருப்புகள்: ${summary.positiveCount} (Rs.${summary.positiveAmount.toFixed(2)})`, 14, 49);
    pdf.text(`Negative Balances / எதிர்மறை இருப்புகள்: ${summary.negativeCount} (Rs.${summary.negativeAmount.toFixed(2)})`, 14, 56);
    pdf.text(`Generated on / உருவாக்கப்பட்ட தேதி: ${new Date().toLocaleDateString()}`, 14, 63);
    
    // Helper function to convert Tamil text to English transliteration for PDF
    const transliterateTamil = (tamilText: string) => {
      // Simple transliteration mapping for common Tamil characters
      const tamilMap: { [key: string]: string } = {
        'ஆ': 'Aa', 'இ': 'I', 'ஈ': 'Ee', 'உ': 'U', 'ஊ': 'Oo', 'எ': 'E', 'ஏ': 'Ae', 'ஐ': 'Ai', 'ஒ': 'O', 'ஓ': 'Oo', 'ஔ': 'Au',
        'க': 'Ka', 'ங': 'Nga', 'ச': 'Cha', 'ஞ': 'Nya', 'ட': 'Ta', 'ண': 'Na', 'த': 'Tha', 'ந': 'Na', 'ப': 'Pa', 'ம': 'Ma',
        'ய': 'Ya', 'ர': 'Ra', 'ல': 'La', 'வ': 'Va', 'ழ': 'Zha', 'ள': 'La', 'ற': 'Ra', 'ன': 'Na', 'ஜ': 'Ja', 'ஷ': 'Sha',
        'ஸ': 'Sa', 'ஹ': 'Ha', 'ா': 'aa', 'ி': 'i', 'ீ': 'ii', 'ு': 'u', 'ூ': 'uu', 'ெ': 'e', 'ே': 'ee', 'ை': 'ai',
        'ொ': 'o', 'ோ': 'oo', 'ௌ': 'au', '்': '', 'ற்': 'r', 'ன்': 'n', 'ம்': 'm', 'ள்': 'l'
      };
      
      // If the text is primarily Tamil, provide transliteration
      if (/[\u0B80-\u0BFF]/.test(tamilText)) {
        let transliterated = tamilText;
        Object.keys(tamilMap).forEach(tamil => {
          transliterated = transliterated.replace(new RegExp(tamil, 'g'), tamilMap[tamil]);
        });
        return transliterated.replace(/[^\w\s]/g, '').trim() || tamilText;
      }
      return tamilText;
    };
    
    // Prepare table data with transliteration for Tamil text
    const tableData = filteredData.map(customer => [
      transliterateTamil(customer.name),
      customer.englishName || transliterateTamil(customer.name),
      transliterateTamil(customer.place),
      customer.mobile || "-",
      `Rs.${customer.openingBalance.toFixed(2)}`,
      `Rs.${customer.totalSales.toFixed(2)}`,
      `Rs.${customer.totalCollections.toFixed(2)}`,
      `Rs.${customer.currentBalance.toFixed(2)}`,
      customer.isOverLimit ? "OVERLIMIT" : "OK"
    ]);

    autoTable(pdf, {
      head: [['Customer Name', 'English Name', 'Place', 'Mobile', 'Opening Bal', 'Total Sales', 'Collections', 'Net Balance', 'Status']],
      body: tableData,
      startY: 70,
      styles: { 
        fontSize: 8,
        cellPadding: 2,
        lineColor: [0, 0, 0],
        lineWidth: 0.1
      },
      headStyles: { 
        fillColor: [66, 139, 202],
        textColor: [255, 255, 255],
        fontSize: 9,
        fontStyle: 'bold'
      },
      columnStyles: {
        0: { cellWidth: 25 }, // Customer Name
        1: { cellWidth: 25 }, // English Name
        2: { cellWidth: 20 }, // Place
        3: { cellWidth: 20 }, // Mobile
        4: { cellWidth: 20, halign: 'right' }, // Opening
        5: { cellWidth: 20, halign: 'right' }, // Sales
        6: { cellWidth: 20, halign: 'right' }, // Collections
        7: { cellWidth: 20, halign: 'right' }, // Balance
        8: { cellWidth: 15, halign: 'center' } // Status
      },
      alternateRowStyles: { fillColor: [245, 245, 245] },
      didParseCell: function(data) {
        // Color negative balances red
        if (data.column.index === 7 && data.cell.text[0].includes('-')) {
          data.cell.styles.textColor = [255, 0, 0];
          data.cell.styles.fontStyle = 'bold';
        }
        // Color overlimit status red
        if (data.column.index === 8 && data.cell.text[0] === 'OVERLIMIT') {
          data.cell.styles.textColor = [255, 0, 0];
          data.cell.styles.fontStyle = 'bold';
        }
      }
    });

    // Add footer with summary
    const finalY = (pdf as any).lastAutoTable.finalY + 10;
    pdf.setFontSize(10);
    pdf.text(`Summary: ${summary.positiveCount} customers with positive balance, ${summary.negativeCount} with negative balance`, 14, finalY);
    pdf.text(`Total Outstanding: Rs.${Math.abs(summary.totalBalance).toFixed(2)}`, 14, finalY + 7);

    pdf.save('net-balance-report.pdf');
    
    toast({
      title: t("Success", "வெற்றி"),
      description: t("Report exported successfully with transliteration", "அறிக்கை ஒலிபெயர்ப்புடன் வெற்றிகரமாக ஏற்றுமதி செய்யப்பட்டது"),
    });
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
              <FileText className="h-6 w-6 text-blue-600" />
              <h1 className="text-2xl font-bold text-gray-800">
                {t("Net Balance Report", "நிகர இருப்பு அறிக்கை")}
              </h1>
            </div>
          </div>
          <Button onClick={exportToPDF} className="bg-blue-600 hover:bg-blue-700">
            <Download className="h-4 w-4 mr-2" />
            {t("Export PDF", "PDF ஏற்றுமதி")}
          </Button>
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

        {/* Balance Report Table */}
        <Card>
          <CardHeader>
            <CardTitle>{t("Customer Balance Details", "வாடிக்கையாளர் இருப்பு விவரங்கள்")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="border-b bg-gray-50">
                    <th className="text-left p-3 font-medium">{t("Customer", "வாடிக்கையாளர்")}</th>
                    <th className="text-left p-3 font-medium">{t("Place", "இடம்")}</th>
                    <th className="text-left p-3 font-medium">{t("Mobile", "மொபைல்")}</th>
                    <th className="text-right p-3 font-medium">{t("Opening", "துவக்க இருப்பு")}</th>
                    <th className="text-right p-3 font-medium">{t("Sales", "விற்பனை")}</th>
                    <th className="text-right p-3 font-medium">{t("Collections", "வசூல்")}</th>
                    <th className="text-right p-3 font-medium">{t("Balance", "இருப்பு")}</th>
                    <th className="text-right p-3 font-medium">{t("Credit Limit", "கடன் வரம்பு")}</th>
                    <th className="text-center p-3 font-medium">{t("Status", "நிலை")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredData.map((customer) => (
                    <tr key={customer.id} className="border-b hover:bg-gray-50">
                      <td className="p-3">
                        <div>
                          <div className="font-medium">{customer.name}</div>
                          {customer.englishName && (
                            <div className="text-sm text-gray-600">{customer.englishName}</div>
                          )}
                        </div>
                      </td>
                      <td className="p-3 text-sm">{customer.place}</td>
                      <td className="p-3 text-sm">{customer.mobile || "-"}</td>
                      <td className="p-3 text-right">₹{customer.openingBalance.toFixed(2)}</td>
                      <td className="p-3 text-right">₹{customer.totalSales.toFixed(2)}</td>
                      <td className="p-3 text-right">₹{customer.totalCollections.toFixed(2)}</td>
                      <td className={`p-3 text-right font-medium ${getBalanceStatusColor(customer.currentBalance)}`}>
                        <div className="flex items-center justify-end space-x-1">
                          {getBalanceIcon(customer.currentBalance)}
                          <span>₹{Math.abs(customer.currentBalance).toFixed(2)}</span>
                        </div>
                      </td>
                      <td className="p-3 text-right">₹{customer.creditLimit.toFixed(2)}</td>
                      <td className="p-3 text-center">
                        {customer.isOverLimit && (
                          <Badge variant="destructive" className="text-xs">
                            {t("Over Limit", "வரம்பு மீறல்")}
                          </Badge>
                        )}
                        {customer.currentBalance === 0 && (
                          <Badge variant="secondary" className="text-xs">
                            {t("Cleared", "தீர்க்கப்பட்டது")}
                          </Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              
              {filteredData.length === 0 && (
                <div className="text-center py-8 text-gray-500">
                  {t("No customers found matching the criteria", "நிபந்தனைகளுக்கு பொருந்தும் வாடிக்கையாளர்கள் இல்லை")}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}