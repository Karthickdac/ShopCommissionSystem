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


// @ts-ignore
import { generateEnglishPDF } from "@/utils/english-pdf-generator";
// @ts-ignore  
import { generateSimpleNetBalancePDF, testSimplePDF } from "@/utils/simple-pdf-test";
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
        default:
          // Default place-wise sorting, then by name
          const placeCompare = a.place.localeCompare(b.place);
          if (placeCompare !== 0) return placeCompare;
          return (a.name || a.englishName).localeCompare(b.name || b.englishName);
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

  const exportToPDF = async () => {
    try {
      console.log('Starting Net Balance PDF generation...');
      console.log('Filtered data length:', filteredData.length);
      
      if (!filteredData || filteredData.length === 0) {
        toast({
          title: t("Error", "பிழை"),
          description: t("No data available to generate PDF", "PDF உருவாக்க தரவு இல்லை"),
          variant: "destructive",
        });
        return;
      }

      // Prepare simplified data for Net Balance PDF - only essential fields
      const reportData = filteredData.map((customer, index) => ({
        'SNo': index + 1,
        'Customer Name': customer.englishName || customer.name || 'Unknown Customer',
        'Balance': customer.currentBalance.toFixed(2)
      }));

      console.log('Report data prepared:', reportData.slice(0, 3)); // Log first 3 rows

      const headers = ['SNo', 'Customer Name', 'Balance'];
      
      const currentDate = new Date().toLocaleDateString('en-GB', { 
        day: 'numeric', 
        month: 'short', 
        year: 'numeric' 
      }).replace(/\s+/g, '/');
      
      // Calculate total balance for footer
      const totalBalance = filteredData.reduce((sum, customer) => sum + customer.currentBalance, 0);
      
      console.log('Using enhanced English PDF generator with proper number formatting...');
      console.log('Report data sample:', reportData.slice(0, 2));
      console.log('Headers:', headers);
      console.log('Total balance:', totalBalance);
      
      // Try enhanced PDF generator first, fallback to simple if it fails
      try {
        generateEnglishPDF(reportData, 'net_balance_report', headers, `Net Balance as on - ${currentDate}`, {
          showTotal: true,
          totalLabel: 'Total Balance',  
          totalValue: `₹${totalBalance.toFixed(2)}`
        });
        console.log('Enhanced PDF generation successful');
      } catch (enhancedError) {
        console.log('Enhanced PDF failed, trying simple PDF generator...');
        console.error('Enhanced PDF error:', enhancedError);
        
        // Fallback to simple PDF generator
        generateSimpleNetBalancePDF(filteredData);
        console.log('Simple PDF generation completed as fallback');
      }
      
      toast({
        title: "Net Balance Report Downloaded",
        description: "Net Balance Report has been downloaded successfully in English",
      });
      
    } catch (error: any) {
      console.error('PDF generation failed with error:', error);
      console.error('Error details:', error.message, error.stack);
      toast({
        title: t("Error", "பிழை"),
        description: `Failed to generate PDF: ${error.message}`,
        variant: "destructive",
      });
    }
  };

  const handleTamilPreview = () => {
    setShowTamilPreview(true);
  };

  const handlePrint = () => {
    // Create a new window for printing
    const printWindow = window.open('', '_blank', 'width=800,height=600');
    if (!printWindow) return;
    
    // Generate the pages with place-wise sorting
    const nonZeroCustomers = filteredData.filter(customer => customer.currentBalance !== 0);
    const sortedCustomers = nonZeroCustomers.sort((a, b) => {
      const placeCompare = a.place.localeCompare(b.place);
      if (placeCompare !== 0) return placeCompare;
      return (a.name || a.englishName).localeCompare(b.name || b.englishName);
    });
    
    const pages = generatePages(
      sortedCustomers,
      sortedCustomers.reduce((sum, customer) => sum + (customer.currentBalance > 0 ? customer.currentBalance : 0), 0),
      sortedCustomers.reduce((sum, customer) => sum + (customer.currentBalance < 0 ? Math.abs(customer.currentBalance) : 0), 0),
      new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\s+/g, '/')
    );
    
    // Create HTML content for printing
    const printContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <title>Net Balance Report</title>
        <style>
          @page {
            size: A4;
            margin: 0.5cm 1cm;
          }
          body {
            font-family: 'Noto Sans Tamil', serif;
            margin: 0;
            padding: 0;
            font-size: 14px;
            line-height: 1.4;
            font-weight: bold;
          }
          .page {
            page-break-after: always;
            min-height: 100vh;
            padding: 0.5rem 1rem;
            box-sizing: border-box;
          }
          .page:last-child {
            page-break-after: auto;
          }
          .header {
            text-align: center;
            margin-bottom: 1rem;
          }
          .header h1 {
            font-size: 18px;
            font-weight: bold;
            margin: 0;
          }
          .page-number {
            text-align: right;
            font-size: 14px;
            margin-top: 0.5rem;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin: 0;
          }
          th, td {
            border: 1px solid black;
            padding: 10px;
            text-align: left;
            font-size: 14px;
          }
          th {
            background-color: #f5f5f5;
            font-weight: bold;
            text-align: center;
            font-size: 15px;
          }
          .text-center { text-align: center; }
          .text-right { text-align: right; }
          .font-bold { font-weight: bold; }
        </style>
      </head>
      <body>
        ${pages.map((page, pageIndex) => `
          <div class="page">
            <div class="header">
              <h1>Net Balance as on - ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\s+/g, '/')}</h1>
              <div class="page-number">${pageIndex + 1}</div>
            </div>
            
            <table>
              <thead>
                <tr>
                  <th>SNo</th>
                  <th>விபரம்</th>
                  <th>பற்று</th>
                  <th>வரவு</th>
                </tr>
              </thead>
              <tbody>
                ${page.customers.map(customer => {
                  const customerName = customer.name || customer.englishName || '';
                  const customerPlace = customer.place || '';
                  const displayName = customerPlace ? `${customerPlace} - ${customerName}` : customerName;
                  
                  return `
                    <tr>
                      <td class="text-center">${customer.serialNumber}</td>
                      <td>${displayName}</td>
                      <td class="text-right">${customer.currentBalance > 0 ? customer.currentBalance.toFixed(2) : ''}</td>
                      <td class="text-right">${customer.currentBalance < 0 ? Math.abs(customer.currentBalance).toFixed(2) : ''}</td>
                    </tr>
                  `;
                }).join('')}
                
                ${page.isLastPage ? `
                  <tr>
                    <td></td>
                    <td></td>
                    <td class="text-right font-bold">${pages.reduce((sum, p) => sum + p.customers.reduce((s, c) => s + (c.currentBalance > 0 ? c.currentBalance : 0), 0), 0).toFixed(2)}</td>
                    <td class="text-right font-bold">${pages.reduce((sum, p) => sum + p.customers.reduce((s, c) => s + (c.currentBalance < 0 ? Math.abs(c.currentBalance) : 0), 0), 0).toFixed(2)}</td>
                  </tr>
                ` : ''}
              </tbody>
            </table>
          </div>
        `).join('')}
      </body>
      </html>
    `;
    
    printWindow.document.write(printContent);
    printWindow.document.close();
    
    // Wait for content to load then print
    printWindow.onload = () => {
      setTimeout(() => {
        printWindow.print();
        printWindow.close();
      }, 500);
    };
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
          <div className="flex space-x-2">
            <Button onClick={handleTamilPreview} className="bg-green-600 hover:bg-green-700">
              <FileText className="h-4 w-4 mr-2" />
              {t("Tamil Preview & Print", "தமிழ் முன்னோட்டம் & அச்சிடு")}
            </Button>
            <Button onClick={exportToPDF} className="bg-blue-600 hover:bg-blue-700">
              <Download className="h-4 w-4 mr-2" />
              {t("Export PDF", "PDF ஏற்றுமதி")}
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
                <TamilNetBalancePreview filteredData={filteredData} />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Helper function to generate pages
function generatePages(customers: any[], totalDebit: number, totalCredit: number, formattedDate: string) {
  const itemsPerPage = 20; // Adjust based on how many rows fit on a page
  const pages = [];
  
  for (let i = 0; i < customers.length; i += itemsPerPage) {
    const pageCustomers = customers.slice(i, i + itemsPerPage);
    const isLastPage = i + itemsPerPage >= customers.length;
    
    // Add serial numbers for this page
    const customersWithSerial = pageCustomers.map((customer, index) => ({
      ...customer,
      serialNumber: i + index + 1
    }));
    
    pages.push({
      customers: customersWithSerial,
      isLastPage,
      pageNumber: pages.length + 1
    });
  }
  
  return pages;
}

// Tamil Preview Component
function TamilNetBalancePreview({ filteredData }: { filteredData: any[] }) {
  const today = new Date();
  const formattedDate = `${today.getDate()}/${today.toLocaleString('default', { month: 'short' })}/${today.getFullYear()}`;
  
  // Filter only non-zero balances and sort by place, then by name
  const nonZeroCustomers = filteredData.filter(customer => customer.currentBalance !== 0)
    .sort((a, b) => {
      const placeCompare = a.place.localeCompare(b.place);
      if (placeCompare !== 0) return placeCompare;
      return (a.name || a.englishName).localeCompare(b.name || b.englishName);
    });
  
  // Calculate totals
  const totalDebit = nonZeroCustomers.reduce((sum, customer) => {
    return sum + (customer.currentBalance > 0 ? customer.currentBalance : 0);
  }, 0);
  
  const totalCredit = nonZeroCustomers.reduce((sum, customer) => {
    return sum + (customer.currentBalance < 0 ? Math.abs(customer.currentBalance) : 0);
  }, 0);

  return (
    <div className="font-serif text-sm">
      <style>{`
        @media print {
          * { -webkit-print-color-adjust: exact !important; color-adjust: exact !important; }
          .print\\:hidden { display: none !important; }
          .print\\:p-4 { padding: 1rem !important; }
          body { 
            font-family: 'Noto Sans Tamil', serif !important; 
            margin: 0 !important;
            padding: 0 !important;
          }
          .page-break { 
            page-break-after: always !important; 
            break-after: always !important;
          }
          .page-break:last-child { 
            page-break-after: auto !important; 
            break-after: auto !important;
          }
          .print-page {
            width: 100% !important;
            min-height: 100vh !important;
            display: block !important;
            padding: 1rem !important;
            margin: 0 !important;
            box-sizing: border-box !important;
          }
          table {
            width: 100% !important;
            border-collapse: collapse !important;
            margin: 0 !important;
          }
          th, td {
            border: 1px solid black !important;
            padding: 8px !important;
            font-size: 12px !important;
          }
          .modal-backdrop, .modal-content {
            position: static !important;
            background: white !important;
            box-shadow: none !important;
            border-radius: 0 !important;
            max-width: none !important;
            width: 100% !important;
            height: auto !important;
            overflow: visible !important;
          }
        }
      `}</style>
      
      {/* Generate pages with breaks */}
      {generatePages(nonZeroCustomers, totalDebit, totalCredit, formattedDate).map((page, pageIndex) => (
        <div key={pageIndex} className={`print-page ${pageIndex < generatePages(nonZeroCustomers, totalDebit, totalCredit, formattedDate).length - 1 ? 'page-break' : ''}`}>
          {/* Header */}
          <div className="text-center mb-6">
            <h1 className="text-lg font-bold">Net Balance as on - {formattedDate}</h1>
            <div className="text-right text-sm mt-2">{pageIndex + 1}</div>
          </div>
          
          {/* Table */}
          <table className="w-full border-collapse border border-black text-sm">
            <thead>
              <tr>
                <th className="border border-black p-2 text-center font-bold">SNo</th>
                <th className="border border-black p-2 text-center font-bold">விபரம்</th>
                <th className="border border-black p-2 text-center font-bold">பற்று</th>
                <th className="border border-black p-2 text-center font-bold">வரவு</th>
              </tr>
            </thead>
            <tbody>
              {page.customers.map((customer, index) => {
                const customerName = customer.name || customer.englishName || '';
                const customerPlace = customer.place || '';
                const displayName = customerPlace ? `${customerPlace} - ${customerName}` : customerName;
                
                return (
                  <tr key={customer.id}>
                    <td className="border border-black p-2 text-center">{customer.serialNumber}</td>
                    <td className="border border-black p-2">{displayName}</td>
                    <td className="border border-black p-2 text-right">
                      {customer.currentBalance > 0 ? customer.currentBalance.toFixed(2) : ''}
                    </td>
                    <td className="border border-black p-2 text-right">
                      {customer.currentBalance < 0 ? Math.abs(customer.currentBalance).toFixed(2) : ''}
                    </td>
                  </tr>
                );
              })}
              
              {/* Total Row - only on last page */}
              {page.isLastPage && (
                <tr>
                  <td className="border border-black p-2"></td>
                  <td className="border border-black p-2"></td>
                  <td className="border border-black p-2 text-right font-bold">{totalDebit.toFixed(2)}</td>
                  <td className="border border-black p-2 text-right font-bold">{totalCredit.toFixed(2)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}