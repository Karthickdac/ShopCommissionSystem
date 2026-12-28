import { useState } from "react";
import { istToday } from "@/lib/date";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Download, Eye, FileText, ArrowLeft, Filter, User, Search, Check, ChevronsUpDown, X, Printer } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { generateReportPDF, printReportDocument } from "@/utils/document-print";
import { useShop } from "@/hooks/use-shop";
import { formatDate } from "@/utils/date-formatter";
import type { Sale, Collection, Customer, Product, Party, Place } from "@shared/schema";
import { Link } from "wouter";

interface CustomerTransaction {
  date: any; // Can be string, Date, or timestamp from database
  type: 'sale' | 'collection';
  description: string;
  billNo?: string;
  amount: number;
  balance: number;
  products?: {
    name: string;
    quantity: number;
    rate: number;
    amount: number;
  }[];
}

export default function CustomerHistoryPage() {
  const { t, language } = useLanguage();
  const { shop } = useShop();
  const { toast } = useToast();
  const [dateRange, setDateRange] = useState({
    startDate: istToday().slice(0,8)+'01',
    endDate: istToday()
  });
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("");
  const [selectedPlaceId, setSelectedPlaceId] = useState<string>("");
  const [placeSearchText, setPlaceSearchText] = useState("");
  const [customerSearchText, setCustomerSearchText] = useState("");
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

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: parties = [] } = useQuery<Party[]>({
    queryKey: ["/api/parties"],
  });

  const { data: places = [] } = useQuery<Place[]>({
    queryKey: ["/api/places"],
  });

  const selectedCustomer = customers.find(c => c.id === parseInt(selectedCustomerId));

  const getCustomerTransactions = (): CustomerTransaction[] => {
    if (!selectedCustomerId) return [];

    const customerId = parseInt(selectedCustomerId);
    const transactions: CustomerTransaction[] = [];
    
    console.log('Debug: Selected Customer ID:', customerId);
    console.log('Debug: Available customers:', customers.map(c => ({id: c.id, name: c.name})));
    console.log('Debug: All sales data:', sales);
    console.log('Debug: Sales for this customer:', sales.filter(s => s.customerId === customerId));
    console.log('Debug: Date range:', dateRange);

    // Get customer sales in date range (fix date comparison)
    const customerSales = sales.filter(sale => {
      if (sale.customerId !== customerId) return false;
      
      // Convert sale date to date string for comparison
      const saleDate = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(sale.saleDate));
      const isInRange = saleDate >= dateRange.startDate && saleDate <= dateRange.endDate;
      
      console.log('Debug: Sale date comparison:', {
        saleDate,
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
        isInRange
      });
      
      return isInRange;
    }).sort((a, b) => new Date(a.saleDate).getTime() - new Date(b.saleDate).getTime());
    
    console.log('Debug: Customer sales in date range:', customerSales);
    
    console.log('Debug: Customer sales filtered:', customerSales);

    // Get customer collections in date range (fix date comparison)
    const customerCollections = collections.filter(collection => {
      if (collection.customerId !== customerId) return false;
      
      // Convert collection date to date string for comparison
      const collectionDate = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(collection.collectionDate));
      return collectionDate >= dateRange.startDate && collectionDate <= dateRange.endDate;
    }).sort((a, b) => new Date(a.collectionDate).getTime() - new Date(b.collectionDate).getTime());
    
    console.log('Debug: Customer collections filtered:', customerCollections);

    // Group sales by bill number and date - using Map with composite key
    const salesByBill = new Map<string, { billNo: string; saleDate: any; items: Sale[] }>();
    customerSales.forEach(sale => {
      const key = `${sale.billNo}::${new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date(sale.saleDate))}`;
      if (!salesByBill.has(key)) {
        salesByBill.set(key, {
          billNo: sale.billNo,
          saleDate: sale.saleDate,
          items: []
        });
      }
      salesByBill.get(key)!.items.push(sale);
    });

    // Add sales transactions
    salesByBill.forEach((billData) => {
      const totalAmount = billData.items.reduce((sum, sale) => sum + parseFloat(sale.total), 0);
      
      const saleProducts = billData.items.map(sale => {
        const product = products.find(p => p.id === sale.productId);
        return {
          name: product ? product.tamilName : 'Unknown Product',
          quantity: parseFloat(sale.quantity),
          rate: parseFloat(sale.price),
          amount: parseFloat(sale.total)
        };
      });

      // Create description with all products
      const description = saleProducts.map(p => 
        `${p.name} - ${p.quantity} ${t('kg', 'கிலோ')} (${p.rate})`
      ).join(', ');

      transactions.push({
        date: billData.saleDate,
        type: 'sale',
        description,
        billNo: billData.billNo,
        amount: totalAmount,
        balance: 0, // Will be calculated later
        products: saleProducts
      });
    });

    // Add collection transactions
    customerCollections.forEach(collection => {
      transactions.push({
        date: collection.collectionDate,
        type: 'collection',
        description: t('Cash Collection', 'பண வசூல்'),
        amount: -parseFloat(collection.amount), // Negative because it reduces balance
        balance: 0 // Will be calculated later
      });
    });

    // Sort all transactions by date
    transactions.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    // Balance brought forward: opening + all movement before period start.
    const cust: any = customers.find((c: any) => c.id === customerId);
    const before = (rows: any[], dateKey: string, sign: number) => rows
      .filter((r) => r.customerId === customerId && new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(r[dateKey])) < dateRange.startDate)
      .reduce((sum, r) => sum + sign * parseFloat(r.total ?? r.amount ?? 0), 0);
    let runningBalance = Number(cust?.openingBalance ?? 0)
      + before(sales as any[], 'saleDate', 1) + before(collections as any[], 'collectionDate', -1);
    transactions.unshift({ date: dateRange.startDate, type: 'opening' as any,
      description: t('Balance brought forward', 'முன் இருப்பு'), amount: 0, balance: runningBalance });

    transactions.forEach(transaction => {
      runningBalance += transaction.amount;
      transaction.balance = runningBalance;
    });

    return transactions;
  };

  const generateCustomerHistoryPDF = async () => {
    try {
      if (!selectedCustomer) {
        toast({
          title: t("Error", "பிழை"),
          description: t("Please select a customer", "வாடிக்கையாளரைத் தேர்ந்தெடுக்கவும்"),
          variant: "destructive",
        });
        return;
      }

      const transactions = getCustomerTransactions();
      if (transactions.length === 0) {
        toast({
          title: t("No Data", "தரவு இல்லை"),
          description: t("No transactions found for the selected customer and date range", "தேர்ந்தெடுக்கப்பட்ட வாடிக்கையாளர் மற்றும் தேதி வரம்பிற்கு பரிவர்த்தனைகள் இல்லை"),
          variant: "destructive",
        });
        return;
      }

      // PDF follows the EN/தமிழ் toggle (headers/labels localized in builder)
      const reportData = transactions.map(txn => ({
        'Date': formatDate(txn.date),
        'Type': txn.type === 'sale' ? 'Sale / விற்பனை' : 'Payment / வசூல்',
        'Description': txn.description,
        'Bill No': txn.billNo || '-',
        'Amount': `${txn.type === 'sale' ? '+' : '-'}₹${Math.abs(txn.amount).toFixed(2)}`,
        'Balance': `₹${txn.balance.toFixed(2)}`
      }));

      const headers = ['Date', 'Type', 'Description', 'Bill No', 'Amount', 'Balance'];
      const customerName = selectedCustomer.name || selectedCustomer.englishName || 'Customer';
      
      void generateReportPDF(
        reportData, 
        `customer_history_${customerName.replace(/[^a-zA-Z0-9]/g, '_')}`, 
        headers, 
        "Customer Ledger",
        { dateRange, titleTa: "வாடிக்கையாளர் கணக்கு",
          subtitle: customerName, shopInfo: shop ?? null }
      );
      
      toast({ title: t("Customer ledger PDF ready", "வாடிக்கையாளர் கணக்கு PDF தயார்") });
    } catch (error) {
      console.error("Error generating PDF:", error);
      toast({
        title: t("Error", "பிழை"),
        description: t("Failed to generate customer history PDF", "வாடிக்கையாளர் வரலாறு PDF உருவாக்க முடியவில்லை"),
        variant: "destructive",
      });
    }
  };

  const handlePreview = () => {
    if (!selectedCustomer) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please select a customer", "வாடிக்கையாளரைத் தேர்ந்தெடுக்கவும்"),
        variant: "destructive",
      });
      return;
    }

    const transactions = getCustomerTransactions();
    if (transactions.length === 0) {
      toast({
        title: t("No Data", "தரவு இல்லை"),
        description: t("No transactions found for the selected customer and date range", "தேர்ந்தெடுக்கப்பட்ட வாடிக்கையாளர் மற்றும் தேதி வரம்பிற்கு பரிவர்த்தனைகள் இல்லை"),
        variant: "destructive",
      });
      return;
    }

    setShowPreview(true);
  };

  const handlePrint = () => {
    if (!selectedCustomer) {
      toast({
        title: t("Error", "பிழை"),
        description: t("Please select a customer", "வாடிக்கையாளரைத் தேர்ந்தெடுக்கவும்"),
        variant: "destructive",
      });
      return;
    }
    const transactions = getCustomerTransactions();
    printReportDocument({
      shop: shop ?? {},
      titleEn: "Customer Ledger",
      titleTa: "வாடிக்கையாளர் கணக்கு",
      subtitle: `${selectedCustomer.name}${selectedCustomer.englishName ? ` (${selectedCustomer.englishName})` : ""}`,
      period: dateRange ? `${dateRange.startDate} to ${dateRange.endDate}` : undefined,
      headers: ["Date", "Type / வகை", "Description / விவரம்", "Bill No", "Amount", "Balance / இருப்பு"],
      rows: transactions.map((txn) => [
        formatDate(txn.date),
        txn.type === 'sale' ? 'Sale / விற்பனை' : 'Payment / வசூல்',
        txn.description,
        txn.billNo || '-',
        txn.amount,
        txn.balance,
      ]),
    });
  };
  const clearFilters = () => {
    setDateRange({
      startDate: istToday().slice(0,8)+'01',
      endDate: istToday()
    });
    setSelectedCustomerId("");
    setSelectedPlaceId("");
    setPlaceSearchText("");
    setCustomerSearchText("");
  };

  // Filter customers based on place selection and search text
  const filteredCustomers = customers.filter(customer => {
    const hasActivity = sales.some(sale => sale.customerId === customer.id)
      || collections.some(c => c.customerId === customer.id)
      || parseFloat((customer as any).openingBalance || "0") !== 0
      || parseFloat((customer as any).currentBalance || "0") !== 0;
    if (!hasActivity) return false;
    
    // Filter by place if selected
    if (selectedPlaceId && customer.placeId?.toString() !== selectedPlaceId) {
      return false;
    }
    
    // Filter by search text
    if (customerSearchText) {
      const searchLower = customerSearchText.toLowerCase();
      const nameMatch = customer.name.toLowerCase().includes(searchLower);
      const englishNameMatch = customer.englishName?.toLowerCase().includes(searchLower) || false;
      const place = places.find(p => p.id === customer.placeId);
      const placeMatch = place && (
        place.tamilName.toLowerCase().includes(searchLower) ||
        place.englishName.toLowerCase().includes(searchLower)
      );
      return nameMatch || englishNameMatch || placeMatch;
    }
    
    return true;
  });

  // Filter places based on search text
  const filteredPlaces = places.filter(place => {
    if (!placeSearchText) return true;
    const searchLower = placeSearchText.toLowerCase();
    return place.tamilName.toLowerCase().includes(searchLower) ||
           place.englishName.toLowerCase().includes(searchLower);
  });

  const transactions = getCustomerTransactions();
  const totalSales = transactions.filter(t => t.type === 'sale').reduce((sum, t) => sum + t.amount, 0);
  const totalCollections = transactions.filter(t => t.type === 'collection').reduce((sum, t) => sum + Math.abs(t.amount), 0);
  const finalBalance = transactions[transactions.length - 1]?.balance || 0;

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
                {t("Customer History", "வாடிக்கையாளர் வரலாறு")}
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
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
              <div>
                <Label className="text-sm font-medium text-gray-700 mb-1">
                  {t("Place Search", "இட தேடல்")}
                </Label>
                <div className="relative">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                  <Input
                    placeholder={t("Search places...", "இடங்களைத் தேடு...")}
                    value={placeSearchText}
                    onChange={(e) => setPlaceSearchText(e.target.value)}
                    className="pl-10"
                  />
                </div>
                {placeSearchText && (
                  <div className="mt-2 max-h-32 overflow-y-auto border rounded-md">
                    {filteredPlaces.map((place) => (
                      <div
                        key={place.id}
                        className={`p-2 cursor-pointer hover:bg-gray-100 ${
                          selectedPlaceId === place.id.toString() ? 'bg-blue-50 border-l-4 border-blue-500' : ''
                        }`}
                        onClick={() => {
                          setSelectedPlaceId(place.id.toString());
                          setPlaceSearchText(place.tamilName);
                        }}
                      >
                        <div className="text-sm font-medium">{place.tamilName}</div>
                        <div className="text-xs text-gray-500">({place.englishName})</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <Label className="text-sm font-medium text-gray-700 mb-1">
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
                {customerSearchText && (
                  <div className="mt-2 max-h-40 overflow-y-auto border rounded-md">
                    {filteredCustomers.slice(0, 10).map((customer) => {
                      const place = places.find(p => p.id === customer.placeId);
                      return (
                        <div
                          key={customer.id}
                          className={`p-3 cursor-pointer hover:bg-gray-100 border-b last:border-b-0 ${
                            selectedCustomerId === customer.id.toString() ? 'bg-blue-50 border-l-4 border-blue-500' : ''
                          }`}
                          onClick={() => {
                            setSelectedCustomerId(customer.id.toString());
                            setCustomerSearchText(customer.name);
                          }}
                        >
                          <div className="font-medium text-gray-900">{customer.name}</div>
                          {customer.englishName && (
                            <div className="text-sm text-gray-600">({customer.englishName})</div>
                          )}
                          {place && (
                            <div className="text-xs text-blue-600 mt-1">
                              {place.tamilName} ({place.englishName})
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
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
        {selectedCustomer && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-4 mb-6">
            <Card>
              <CardContent className="p-4">
                <div className="text-sm text-gray-600">{t("Customer", "வாடிக்கையாளர்")}</div>
                <div className="text-lg font-bold text-blue-600">
                  {selectedCustomer.name}
                  {selectedCustomer.englishName && ` (${selectedCustomer.englishName})`}
                </div>
                {(() => {
                  const place = places.find(p => p.id === selectedCustomer.placeId);
                  return place && (
                    <div className="text-sm text-gray-500 mt-1">
                      {place.tamilName} ({place.englishName})
                    </div>
                  );
                })()}
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-sm text-gray-600">{t("Total Sales", "மொத்த விற்பனை")}</div>
                <div className="text-2xl font-bold text-green-600">₹{totalSales.toFixed(2)}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-sm text-gray-600">{t("Total Collections", "மொத்த வசூல்")}</div>
                <div className="text-2xl font-bold text-blue-600">₹{totalCollections.toFixed(2)}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-sm text-gray-600">{t("Final Balance", "இறுதி பாக்கி")}</div>
                <div className={`text-2xl font-bold ${finalBalance >= 0 ? 'text-orange-600' : 'text-green-600'}`}>
                  ₹{finalBalance.toFixed(2)}
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Transaction History Preview */}
        {selectedCustomer && transactions.length > 0 && (
          <Card className="mb-6">
            <CardHeader>
              <CardTitle>{t("Transaction History", "பரிவர்த்தனை வரலாறு")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse border border-gray-300">
                  <thead>
                    <tr className="bg-gray-100">
                      <th className="border border-gray-300 p-2 text-left">{t("Date", "தேதி")}</th>
                      <th className="border border-gray-300 p-2 text-left">{t("Description", "விபரம்")}</th>
                      <th className="border border-gray-300 p-2 text-right">{t("Debit", "பற்று")}</th>
                      <th className="border border-gray-300 p-2 text-right">{t("Credit", "வரவு")}</th>
                      <th className="border border-gray-300 p-2 text-right">{t("Balance", "பாக்கி")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.map((transaction, index) => (
                      <tr key={index} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                        <td className="border border-gray-300 p-2">
                          {formatDate(transaction.date)}
                        </td>
                        <td className="border border-gray-300 p-2 text-sm">
                          {transaction.billNo && `B/f ${transaction.billNo} - `}
                          {transaction.description}
                        </td>
                        <td className="border border-gray-300 p-2 text-right">
                          {transaction.type === 'sale' ? `₹${transaction.amount.toFixed(2)}` : ''}
                        </td>
                        <td className="border border-gray-300 p-2 text-right">
                          {transaction.type === 'collection' ? `₹${Math.abs(transaction.amount).toFixed(2)}` : ''}
                        </td>
                        <td className="border border-gray-300 p-2 text-right font-bold">
                          ₹{transaction.balance.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Actions */}
        <Card>
          <CardContent className="p-6">
            <div className="flex justify-center space-x-4">
              <Button 
                onClick={handlePreview} 
                variant="outline" 
                size="lg"
                disabled={!selectedCustomerId}
              >
                <Eye className="h-5 w-5 mr-2" />
                {t("Preview Report", "அறிக்கை முന்নோட்டம்")}
              </Button>
              <Button 
                onClick={generateCustomerHistoryPDF} 
                size="lg" 
                className="bg-blue-600 hover:bg-blue-700"
                disabled={!selectedCustomerId}
              >
                <Download className="h-5 w-5 mr-2" />
                {t("Download PDF", "PDF பதிவிறக்கம்")}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Preview Modal */}
        <Dialog open={showPreview} onOpenChange={setShowPreview}>
          <DialogContent className="max-w-6xl max-h-[90vh] overflow-hidden">
            <DialogHeader>
              <DialogTitle className="flex items-center justify-between">
                <span>{t("Customer History Preview", "வாடிக்கையாளர் வரலாறு முன்னோட்டம்")}</span>
                <div className="flex items-center space-x-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handlePrint}
                    className="bg-blue-600 hover:bg-blue-700 text-white border-blue-600"
                  >
                    <Printer className="h-4 w-4 mr-1" />
                    {t("Print", "அச்சு")}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowPreview(false)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </DialogTitle>
            </DialogHeader>
            <div className="overflow-y-auto max-h-[calc(90vh-120px)]" id="preview-content">
              {showPreview && selectedCustomer && (
                <div className="bg-white p-6 rounded-lg" style={{ fontFamily: 'Arial, sans-serif', fontSize: '12px', lineHeight: '1.4' }}>
                  <div style={{ textAlign: 'center', marginBottom: '20px' }}>
                    <h2 style={{ color: '#1e40af', fontSize: '18px', fontWeight: 'bold', margin: '0 0 5px 0' }}>
                      {shop?.name || t("Commission Traders", "கமிஷன் வர்த்தகம்")}
                    </h2>
                    <p style={{ fontSize: '12px', color: '#6b7280', margin: '0' }}>
                      SandhaiBook - Customer History Report
                    </p>
                  </div>
                  
                  <div style={{ marginBottom: '20px', padding: '10px', backgroundColor: '#f3f4f6', borderRadius: '6px' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '11px' }}>
                      <div>
                        <strong>{t("Customer", "வாடிக்கையாளர்")}: </strong>
                        <span>{selectedCustomer.name}</span>
                      </div>
                      <div>
                        <strong>{t("Report Period", "அறிக்கை காலம்")}: </strong>
                        <span>{new Date(dateRange.startDate + 'T00:00:00').toLocaleDateString('en-GB')} - {new Date(dateRange.endDate + 'T00:00:00').toLocaleDateString('en-GB')}</span>
                      </div>
                      <div>
                        <strong>{t("Place", "இடம்")}: </strong>
                        <span>{(() => {
                          const place = places.find(p => p.id === selectedCustomer.placeId);
                          return place ? `${place.tamilName} (${place.englishName})` : t("Not specified", "குறிப்பிடப்படவில்லை");
                        })()}</span>
                      </div>
                      <div>
                        <strong>{t("Generated On", "உருவாக்கப்பட்ட தேதி")}: </strong>
                        <span>{new Date().toLocaleDateString('en-GB')}</span>
                      </div>
                    </div>
                  </div>

                  <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '20px' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#e5e7eb' }}>
                        <th style={{ border: '1px solid #d1d5db', padding: '8px', textAlign: 'left', fontSize: '11px', fontWeight: 'bold' }}>
                          {t("Date", "தேதி")}
                        </th>
                        <th style={{ border: '1px solid #d1d5db', padding: '8px', textAlign: 'left', fontSize: '11px', fontWeight: 'bold' }}>
                          {t("Description", "விபரம்")}
                        </th>
                        <th style={{ border: '1px solid #d1d5db', padding: '8px', textAlign: 'right', fontSize: '11px', fontWeight: 'bold' }}>
                          {t("Debit", "பற்று")}
                        </th>
                        <th style={{ border: '1px solid #d1d5db', padding: '8px', textAlign: 'right', fontSize: '11px', fontWeight: 'bold' }}>
                          {t("Credit", "வரவு")}
                        </th>
                        <th style={{ border: '1px solid #d1d5db', padding: '8px', textAlign: 'right', fontSize: '11px', fontWeight: 'bold' }}>
                          {t("Balance", "பாக்கி")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {transactions.map((transaction, index) => {
                        const debit = transaction.type === 'sale' ? transaction.amount.toFixed(2) : '';
                        const credit = transaction.type === 'collection' ? Math.abs(transaction.amount).toFixed(2) : '';
                        
                        return (
                          <tr key={index} style={{ backgroundColor: index % 2 === 0 ? '#ffffff' : '#f9fafb' }}>
                            <td style={{ border: '1px solid #d1d5db', padding: '6px', fontSize: '10px' }}>
                              {new Date(transaction.date + 'T00:00:00').toLocaleDateString('en-GB')}
                            </td>
                            <td style={{ border: '1px solid #d1d5db', padding: '6px', fontSize: '10px' }}>
                              {transaction.billNo ? `B/f ${transaction.billNo} - ` : ''}{transaction.description}
                            </td>
                            <td style={{ border: '1px solid #d1d5db', padding: '6px', textAlign: 'right', fontSize: '10px', color: '#dc2626' }}>
                              {debit ? `₹${debit}` : ''}
                            </td>
                            <td style={{ border: '1px solid #d1d5db', padding: '6px', textAlign: 'right', fontSize: '10px', color: '#059669' }}>
                              {credit ? `₹${credit}` : ''}
                            </td>
                            <td style={{ border: '1px solid #d1d5db', padding: '6px', textAlign: 'right', fontSize: '10px', fontWeight: 'bold', color: '#1e40af' }}>
                              ₹{transaction.balance.toFixed(2)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '15px', marginTop: '20px', padding: '10px', backgroundColor: '#f3f4f6', borderRadius: '6px' }}>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: '10px', color: '#6b7280' }}>{t("Total Sales", "மொத்த விற்பனை")}</div>
                      <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#059669' }}>₹{totalSales.toFixed(2)}</div>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: '10px', color: '#6b7280' }}>{t("Total Collections", "மொத்த வசூல்")}</div>
                      <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#2563eb' }}>₹{totalCollections.toFixed(2)}</div>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: '10px', color: '#6b7280' }}>{t("Final Balance", "இறுதி பாக்கி")}</div>
                      <div style={{ fontSize: '14px', fontWeight: 'bold', color: finalBalance >= 0 ? '#ea580c' : '#059669' }}>
                        ₹{finalBalance.toFixed(2)}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}