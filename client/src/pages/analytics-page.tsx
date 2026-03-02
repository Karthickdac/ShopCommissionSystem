import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLanguage } from "@/lib/language-context";
import { useQuery } from "@tanstack/react-query";
import { 
  BarChart3, 
  TrendingUp, 
  Calendar,
  DollarSign,
  Package,
  Users,
  FileText,
  Download
} from "lucide-react";
import { type Sale, type Customer, type Product, type Purchase } from "@shared/schema";

export default function AnalyticsPage() {
  const { t } = useLanguage();
  const [timeRange, setTimeRange] = useState("30");

  const { data: sales = [] } = useQuery<Sale[]>({
    queryKey: ["/api/sales"],
  });

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: ["/api/customers"],
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: purchases = [] } = useQuery<Purchase[]>({
    queryKey: ["/api/purchases"],
  });

  // Calculate analytics data
  const totalSales = sales.reduce((sum, sale) => sum + parseFloat(sale.total), 0);
  const totalCustomers = customers.length;
  const totalProducts = products.length;
  const totalPurchases = purchases.reduce((sum, purchase) => sum + parseFloat(purchase.total), 0);

  // Monthly sales data
  const monthlySales = sales.reduce((acc, sale) => {
    const month = new Date(sale.saleDate).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    acc[month] = (acc[month] || 0) + parseFloat(sale.total);
    return acc;
  }, {} as Record<string, number>);

  // Top products by sales
  const productSales = sales.reduce((acc, sale) => {
    const productId = sale.productId;
    acc[productId] = (acc[productId] || 0) + parseFloat(sale.total);
    return acc;
  }, {} as Record<number, number>);

  const topProducts = Object.entries(productSales)
    .sort(([,a], [,b]) => b - a)
    .slice(0, 5)
    .map(([productId, total]) => {
      const product = products.find(p => p.id === parseInt(productId));
      return { product, total };
    });

  return (
    <div className="space-y-6">
      {/* Analytics Header */}
      <Card>
        <CardHeader>
          <div className="flex justify-between items-center">
            <CardTitle className="flex items-center space-x-2">
              <BarChart3 className="h-5 w-5" />
              <span>{t("Business Analytics", "வணிக பகுப்பாய்வு")}</span>
            </CardTitle>
            <div className="flex items-center space-x-4">
              <Select value={timeRange} onValueChange={setTimeRange}>
                <SelectTrigger className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="7">{t("Last 7 days", "கடந்த 7 நாட்கள்")}</SelectItem>
                  <SelectItem value="30">{t("Last 30 days", "கடந்த 30 நாட்கள்")}</SelectItem>
                  <SelectItem value="90">{t("Last 90 days", "கடந்த 90 நாட்கள்")}</SelectItem>
                  <SelectItem value="365">{t("Last year", "கடந்த ஆண்டு")}</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="outline" size="sm">
                <Download className="h-4 w-4 mr-2" />
                {t("Export", "ஏற்றுமதி")}
              </Button>
            </div>
          </div>
        </CardHeader>
      </Card>

      {/* Key Performance Indicators */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">{t("Total Sales", "மொத்த விற்பனை")}</p>
                <p className="text-2xl font-bold">₹{totalSales.toFixed(2)}</p>
                <p className="text-xs text-green-600">+12.5% {t("vs last month", "கடந்த மாதத்துடன் ஒப்பிட்டு")}</p>
              </div>
              <DollarSign className="h-8 w-8 text-green-600" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">{t("Total Customers", "மொத்த வாடிக்கையாளர்கள்")}</p>
                <p className="text-2xl font-bold">{totalCustomers}</p>
                <p className="text-xs text-blue-600">+5.2% {t("vs last month", "கடந்த மாதத்துடன் ஒப்பிட்டு")}</p>
              </div>
              <Users className="h-8 w-8 text-blue-600" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">{t("Total Products", "மொத்த தயாரிப்புகள்")}</p>
                <p className="text-2xl font-bold">{totalProducts}</p>
                <p className="text-xs text-purple-600">{t("Active varieties", "செயலில் உள்ள வகைகள்")}</p>
              </div>
              <Package className="h-8 w-8 text-purple-600" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">{t("Purchase Value", "கொள்முதல் மதிப்பு")}</p>
                <p className="text-2xl font-bold">₹{totalPurchases.toFixed(2)}</p>
                <p className="text-xs text-orange-600">+8.3% {t("vs last month", "கடந்த மாதத்துடன் ஒப்பிட்டு")}</p>
              </div>
              <TrendingUp className="h-8 w-8 text-orange-600" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts and Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Monthly Sales Trend */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Calendar className="h-5 w-5" />
              <span>{t("Monthly Sales Trend", "மாதாந்திர விற்பனை போக்கு")}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {Object.entries(monthlySales).slice(-6).map(([month, amount]) => (
                <div key={month} className="flex justify-between items-center">
                  <span className="font-medium">{month}</span>
                  <div className="flex items-center space-x-2">
                    <div className="w-32 bg-gray-200 rounded-full h-2">
                      <div 
                        className="bg-blue-600 h-2 rounded-full" 
                        style={{ width: `${(amount / Math.max(...Object.values(monthlySales))) * 100}%` }}
                      ></div>
                    </div>
                    <span className="text-sm font-semibold">₹{amount.toFixed(0)}</span>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Top Products */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Package className="h-5 w-5" />
              <span>{t("Top Selling Products", "அதிக விற்பனையான தயாரிப்புகள்")}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {topProducts.map(({ product, total }, index) => (
                <div key={product?.id || index} className="flex justify-between items-center">
                  <div>
                    <p className="font-medium">{product?.tamilName || "Unknown"}</p>
                    <p className="text-sm text-gray-600">{product?.englishName || "Product"}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold">₹{total.toFixed(2)}</p>
                    <p className="text-xs text-gray-500">#{index + 1}</p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Detailed Reports */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <FileText className="h-5 w-5" />
            <span>{t("Detailed Reports", "விரிவான அறிக்கைகள்")}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="p-3 md:p-4 hover:bg-gray-50 cursor-pointer border-dashed">
              <div className="text-center">
                <BarChart3 className="h-8 w-8 mx-auto mb-2 text-blue-600" />
                <p className="font-medium">{t("Sales Report", "விற்பனை அறிக்கை")}</p>
                <p className="text-sm text-gray-600">{t("Detailed sales analysis", "விரிவான விற்பனை பகுப்பாய்வு")}</p>
              </div>
            </Card>
            <Card className="p-4 hover:bg-gray-50 cursor-pointer border-dashed">
              <div className="text-center">
                <Users className="h-8 w-8 mx-auto mb-2 text-green-600" />
                <p className="font-medium">{t("Customer Report", "வாடிக்கையாளர் அறிக்கை")}</p>
                <p className="text-sm text-gray-600">{t("Customer behavior analysis", "வாடிக்கையாளர் நடத்தை பகுப்பாய்வு")}</p>
              </div>
            </Card>
            <Card className="p-4 hover:bg-gray-50 cursor-pointer border-dashed">
              <div className="text-center">
                <Package className="h-8 w-8 mx-auto mb-2 text-purple-600" />
                <p className="font-medium">{t("Inventory Report", "சரக்கு அறிக்கை")}</p>
                <p className="text-sm text-gray-600">{t("Stock movement analysis", "பங்கு இயக்க பகுப்பாய்வு")}</p>
              </div>
            </Card>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}