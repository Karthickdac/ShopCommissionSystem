import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useLanguage } from "@/lib/language-context";
import { useQuery } from "@tanstack/react-query";
import { 
  Calculator, 
  Receipt, 
  CreditCard,
  Banknote,
  FileText,
  Download,
  Plus,
  TrendingUp,
  TrendingDown
} from "lucide-react";
import { type Sale, type Customer, type Purchase, type Collection } from "@shared/schema";
import type { CustomerWithBalance } from "@/types/api";

export default function AccountingPage() {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState("overview");

  const { data: sales = [] } = useQuery<Sale[]>({
    queryKey: ["/api/sales"],
  });

  const { data: customers = [] } = useQuery<CustomerWithBalance[]>({
    queryKey: ["/api/customers"],
  });

  const { data: purchases = [] } = useQuery<Purchase[]>({
    queryKey: ["/api/purchases"],
  });

  const { data: collections = [] } = useQuery<Collection[]>({
    queryKey: ["/api/collections"],
  });

  // Calculate financial data
  const totalSalesRevenue = sales.reduce((sum, sale) => sum + parseFloat(sale.total), 0);
  const totalPurchaseCost = purchases.reduce((sum, purchase) => sum + parseFloat(purchase.total), 0);
  const totalCollections = collections.reduce((sum, collection) => sum + parseFloat(collection.amount), 0);
  const totalReceivables = customers.reduce((sum, customer) => sum + parseFloat(customer.currentBalance || "0"), 0);
  const grossProfit = totalSalesRevenue - totalPurchaseCost;
  const profitMargin = totalSalesRevenue > 0 ? ((grossProfit / totalSalesRevenue) * 100) : 0;

  // Today's data
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  const todaySales = sales.filter(sale => {
    const saleDate = new Date(sale.saleDate);
    saleDate.setHours(0, 0, 0, 0);
    return saleDate.getTime() === today.getTime();
  });

  const todayRevenue = todaySales.reduce((sum, sale) => sum + parseFloat(sale.total), 0);

  return (
    <div className="space-y-6">
      {/* Accounting Header */}
      <Card>
        <CardHeader>
          <div className="flex justify-between items-center">
            <CardTitle className="flex items-center space-x-2">
              <Calculator className="h-5 w-5" />
              <span>{t("Accounting & Finance", "கணக்கியல் மற்றும் நிதி")}</span>
            </CardTitle>
            <div className="flex items-center space-x-2">
              <Button variant="outline" size="sm">
                <Download className="h-4 w-4 mr-2" />
                {t("Export Books", "புத்தகங்களை ஏற்றுமதி செய்")}
              </Button>
              <Button size="sm">
                <Plus className="h-4 w-4 mr-2" />
                {t("New Entry", "புதிய பதிவு")}
              </Button>
            </div>
          </div>
        </CardHeader>
      </Card>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="flex w-full overflow-x-auto gap-1 h-auto p-1">
          <TabsTrigger value="overview" className="shrink-0 text-xs md:text-sm px-3 py-2">{t("Overview", "மேலோட்டம்")}</TabsTrigger>
          <TabsTrigger value="receivables" className="shrink-0 text-xs md:text-sm px-3 py-2">{t("Receivables", "பெறத்தக்கவை")}</TabsTrigger>
          <TabsTrigger value="cashflow" className="shrink-0 text-xs md:text-sm px-3 py-2">{t("Cash Flow", "பணப்புழக்கம்")}</TabsTrigger>
          <TabsTrigger value="reports" className="shrink-0 text-xs md:text-sm px-3 py-2">{t("Reports", "அறிக்கைகள்")}</TabsTrigger>
        </TabsList>

        {/* Financial Overview */}
        <TabsContent value="overview" className="space-y-6">
          {/* Key Financial Metrics */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <Card>
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-600">{t("Total Revenue", "மொத்த வருவாய்")}</p>
                    <p className="text-2xl font-bold text-green-600">₹{totalSalesRevenue.toFixed(2)}</p>
                    <p className="text-xs text-gray-500">{t("All time sales", "எல்லா நேர விற்பனை")}</p>
                  </div>
                  <TrendingUp className="h-8 w-8 text-green-600" />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-600">{t("Total Expenses", "மொத்த செலவுகள்")}</p>
                    <p className="text-2xl font-bold text-red-600">₹{totalPurchaseCost.toFixed(2)}</p>
                    <p className="text-xs text-gray-500">{t("Purchase costs", "கொள்முதல் செலவுகள்")}</p>
                  </div>
                  <TrendingDown className="h-8 w-8 text-red-600" />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-600">{t("Gross Profit", "மொத்த லாபம்")}</p>
                    <p className="text-2xl font-bold text-blue-600">₹{grossProfit.toFixed(2)}</p>
                    <p className="text-xs text-gray-500">{profitMargin.toFixed(1)}% {t("margin", "விளிம்பு")}</p>
                  </div>
                  <Calculator className="h-8 w-8 text-blue-600" />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-600">{t("Receivables", "பெறத்தக்கவை")}</p>
                    <p className="text-2xl font-bold text-orange-600">₹{totalReceivables.toFixed(2)}</p>
                    <p className="text-xs text-gray-500">{t("Customer balances", "வாடிக்கையாளர் நிலுவைகள்")}</p>
                  </div>
                  <CreditCard className="h-8 w-8 text-orange-600" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Today's Summary */}
          <Card>
            <CardHeader>
              <CardTitle>{t("Today's Summary", "இன்றைய சுருக்கம்")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="text-center">
                  <p className="text-lg font-semibold text-green-600">₹{todayRevenue.toFixed(2)}</p>
                  <p className="text-sm text-gray-600">{t("Today's Revenue", "இன்றைய வருவாய்")}</p>
                  <p className="text-xs text-gray-500">{todaySales.length} {t("transactions", "பரிவர்த்தனைகள்")}</p>
                </div>
                <div className="text-center">
                  <p className="text-lg font-semibold text-blue-600">₹{totalCollections.toFixed(2)}</p>
                  <p className="text-sm text-gray-600">{t("Collections", "வசூல்கள்")}</p>
                  <p className="text-xs text-gray-500">{collections.length} {t("payments", "பணம் செலுத்தல்கள்")}</p>
                </div>
                <div className="text-center">
                  <p className="text-lg font-semibold text-purple-600">₹{(todayRevenue + totalCollections).toFixed(2)}</p>
                  <p className="text-sm text-gray-600">{t("Total Inflow", "மொத்த உள்வரும்")}</p>
                  <p className="text-xs text-gray-500">{t("Sales + Collections", "விற்பனை + வசூல்கள்")}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Accounts Receivable */}
        <TabsContent value="receivables" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("Customer Receivables", "வாடிக்கையாளர் பெறத்தக்கவை")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("Customer", "வாடிக்கையாளர்")}</TableHead>
                      <TableHead>{t("Mobile", "மொபைல்")}</TableHead>
                      <TableHead>{t("Opening Balance", "ஆரம்ப நிலுவை")}</TableHead>
                      <TableHead>{t("Current Balance", "தற்போதைய நிலுவை")}</TableHead>
                      <TableHead>{t("Credit Limit", "கடன் வரம்பு")}</TableHead>
                      <TableHead>{t("Actions", "செயல்கள்")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {customers.filter(customer => parseFloat(customer.currentBalance || "0") > 0).map((customer) => (
                      <TableRow key={customer.id}>
                        <TableCell className="font-medium">{customer.name}</TableCell>
                        <TableCell>{customer.mobile || "-"}</TableCell>
                        <TableCell>₹{parseFloat(customer.openingBalance || "0").toFixed(2)}</TableCell>
                        <TableCell className="font-semibold text-orange-600">
                          ₹{parseFloat(customer.currentBalance || "0").toFixed(2)}
                        </TableCell>
                        <TableCell>₹{parseFloat(customer.creditLimit || "0").toFixed(2)}</TableCell>
                        <TableCell>
                          <Button variant="outline" size="sm">
                            {t("Collect", "வசூல்")}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Cash Flow */}
        <TabsContent value="cashflow" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("Cash Flow Analysis", "பணப்புழக்க பகுப்பாய்வு")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h3 className="text-lg font-semibold mb-4 text-green-600">{t("Cash Inflows", "பணம் உள்வரும்")}</h3>
                  <div className="space-y-3">
                    <div className="flex justify-between p-3 bg-green-50 rounded-lg">
                      <span>{t("Sales Revenue", "விற்பனை வருவாய்")}</span>
                      <span className="font-semibold">₹{totalSalesRevenue.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between p-3 bg-green-50 rounded-lg">
                      <span>{t("Collections", "வசூல்கள்")}</span>
                      <span className="font-semibold">₹{totalCollections.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between p-3 bg-green-100 rounded-lg border-l-4 border-green-500">
                      <span className="font-semibold">{t("Total Inflows", "மொத்த உள்வரும்")}</span>
                      <span className="font-bold">₹{(totalSalesRevenue + totalCollections).toFixed(2)}</span>
                    </div>
                  </div>
                </div>
                
                <div>
                  <h3 className="text-lg font-semibold mb-4 text-red-600">{t("Cash Outflows", "பணம் வெளிச்செல்லும்")}</h3>
                  <div className="space-y-3">
                    <div className="flex justify-between p-3 bg-red-50 rounded-lg">
                      <span>{t("Purchase Costs", "கொள்முதல் செலவுகள்")}</span>
                      <span className="font-semibold">₹{totalPurchaseCost.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between p-3 bg-red-50 rounded-lg">
                      <span>{t("Operating Expenses", "இயக்க செலவுகள்")}</span>
                      <span className="font-semibold">₹0.00</span>
                    </div>
                    <div className="flex justify-between p-3 bg-red-100 rounded-lg border-l-4 border-red-500">
                      <span className="font-semibold">{t("Total Outflows", "மொத்த வெளிச்செல்லும்")}</span>
                      <span className="font-bold">₹{totalPurchaseCost.toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              </div>
              
              <div className="mt-6 p-4 bg-blue-50 rounded-lg border-l-4 border-blue-500">
                <div className="flex justify-between items-center">
                  <span className="text-lg font-semibold">{t("Net Cash Flow", "நிகர பணப்புழக்கம்")}</span>
                  <span className="text-2xl font-bold text-blue-600">
                    ₹{((totalSalesRevenue + totalCollections) - totalPurchaseCost).toFixed(2)}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Financial Reports */}
        <TabsContent value="reports" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <Card className="p-6 hover:bg-gray-50 cursor-pointer border-dashed">
              <div className="text-center">
                <Receipt className="h-12 w-12 mx-auto mb-4 text-blue-600" />
                <h3 className="text-lg font-semibold mb-2">{t("Profit & Loss", "லாபம் மற்றும் நஷ்டம்")}</h3>
                <p className="text-sm text-gray-600">{t("Income statement analysis", "வருமான அறிக்கை பகுப்பாய்வு")}</p>
              </div>
            </Card>
            
            <Card className="p-6 hover:bg-gray-50 cursor-pointer border-dashed">
              <div className="text-center">
                <Banknote className="h-12 w-12 mx-auto mb-4 text-green-600" />
                <h3 className="text-lg font-semibold mb-2">{t("Balance Sheet", "இருப்பு நிலை")}</h3>
                <p className="text-sm text-gray-600">{t("Assets and liabilities", "சொத்துக்கள் மற்றும் பொறுப்புகள்")}</p>
              </div>
            </Card>
            
            <Card className="p-6 hover:bg-gray-50 cursor-pointer border-dashed">
              <div className="text-center">
                <FileText className="h-12 w-12 mx-auto mb-4 text-purple-600" />
                <h3 className="text-lg font-semibold mb-2">{t("Cash Flow Report", "பணப்புழக்க அறிக்கை")}</h3>
                <p className="text-sm text-gray-600">{t("Cash movement analysis", "பண இயக்க பகுப்பாய்வு")}</p>
              </div>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}