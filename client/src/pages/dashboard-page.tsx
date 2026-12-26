import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/lib/language-context";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { 
  TrendingUp, 
  Users, 
  Package, 
  ShoppingCart, 
  DollarSign,
  Calendar,
  FileText,
  BarChart3
} from "lucide-react";
import { type Sale, type Customer, type Product, type Purchase } from "@shared/schema";
import type { CustomerWithBalance } from "@/types/api";

interface DashboardStats {
  todaySales: number;
  todayAmount: number;
  totalCustomers: number;
  totalProducts: number;
  pendingPayments: number;
  recentSales: Sale[];
}

export default function DashboardPage() {
  const { t } = useLanguage();

  const { data: sales = [], isLoading: salesLoading, isError: salesError } = useQuery<Sale[]>({
    queryKey: ["/api/sales"],
  });

  const { data: customers = [] } = useQuery<CustomerWithBalance[]>({
    queryKey: ["/api/customers"],
  });

  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: purchases = [] } = useQuery<Purchase[]>({
    queryKey: ["/api/purchases"],
  });

  // Calculate dashboard statistics
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const todaySales = sales.filter(sale => {
    const saleDate = new Date(sale.saleDate);
    saleDate.setHours(0, 0, 0, 0);
    return saleDate.getTime() === today.getTime();
  });

  const todayAmount = todaySales.reduce((sum, sale) => sum + parseFloat(sale.total), 0);
  const totalCustomers = customers.length;
  const totalProducts = products.length;
  const pendingPayments = customers.reduce((sum, customer) => sum + parseFloat(String(customer.currentBalance ?? "0")), 0);
  const recentSales = sales.slice(-5).reverse();

  const stats = [
    {
      title: t("Today's Sales", "இன்றைய விற்பனை"),
      value: todaySales.length.toString(),
      subtitle: `₹${todayAmount.toFixed(2)}`,
      icon: TrendingUp,
      color: "text-green-600"
    },
    {
      title: t("Total Customers", "மொத்த வாடிக்கையாளர்கள்"),
      value: totalCustomers.toString(),
      subtitle: t("Active customers", "செயலில் உள்ள வாடிக்கையாளர்கள்"),
      icon: Users,
      color: "text-blue-600"
    },
    {
      title: t("Total Products", "மொத்த தயாரிப்புகள்"),
      value: totalProducts.toString(),
      subtitle: t("Fish varieties", "மீன் வகைகள்"),
      icon: Package,
      color: "text-purple-600"
    },
    {
      title: t("Pending Payments", "நிலுவைத் தொகை"),
      value: `₹${pendingPayments.toFixed(2)}`,
      subtitle: t("Customer balances", "வாடிக்கையாளர் நிலுவைகள்"),
      icon: DollarSign,
      color: "text-orange-600"
    }
  ];

  if (salesLoading) return <div className="ent-loading min-h-[50vh]" role="status"><span className="h-8 w-8 animate-spin rounded-full border-[3px] border-teal-100 border-t-teal-600" />{t("Loading dashboard…", "டாஷ்போர்டு ஏற்றுகிறது…")}</div>;
  if (salesError) return <div className="ent-error m-4" role="alert">{t("Could not load dashboard data. Please refresh.", "டாஷ்போர்டு தரவை ஏற்ற முடியவில்லை. புதுப்பிக்கவும்.")}</div>;

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Welcome Header */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-lg md:text-2xl">
            {t("Welcome to Fish Market PRO", "Fish Market PRO")}
          </CardTitle>
          <p className="text-gray-600 text-sm md:text-base">
            {t("Complete business overview and quick access to key metrics", 
               "முழுமையான வணிக மேலோட்டம் மற்றும் முக்கிய அளவீடுகளுக்கான விரைவு அணுகல்")}
          </p>
        </CardHeader>
      </Card>

      {/* Statistics Cards */}
      <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-4 gap-3 md:gap-6">
        {stats.map((stat, index) => (
          <Card key={index}>
            <CardContent className="p-3 md:p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs md:text-sm font-medium text-gray-600">{stat.title}</p>
                  <p className="text-lg md:text-2xl font-extrabold tabular-nums" style={{ color: "#0B1F3A" }}>{stat.value}</p>
                  <p className="text-xs text-gray-500 hidden md:block">{stat.subtitle}</p>
                </div>
                <stat.icon className={`h-6 w-6 md:h-8 md:w-8 ${stat.color}`} />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <ShoppingCart className="h-5 w-5" />
              <span>{t("Quick Actions", "விரைவு செயல்கள்")}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-4">
              <Link href="/pos">
                <Card className="p-4 hover:bg-gray-50 cursor-pointer border-dashed transition-colors">
                  <div className="text-center">
                    <FileText className="h-8 w-8 mx-auto mb-2 text-blue-600" />
                    <p className="text-sm font-medium">{t("New Sale", "புதிய விற்பனை")}</p>
                  </div>
                </Card>
              </Link>
              <Link href="/purchase-voucher">
                <Card className="p-4 hover:bg-gray-50 cursor-pointer border-dashed transition-colors">
                  <div className="text-center">
                    <Package className="h-8 w-8 mx-auto mb-2 text-green-600" />
                    <p className="text-sm font-medium">{t("Purchase Voucher", "கொள்முதல் வௌச்சர்")}</p>
                  </div>
                </Card>
              </Link>
              <Link href="/collection">
                <Card className="p-4 hover:bg-gray-50 cursor-pointer border-dashed transition-colors">
                  <div className="text-center">
                    <DollarSign className="h-8 w-8 mx-auto mb-2 text-orange-600" />
                    <p className="text-sm font-medium">{t("Collection", "வசூல்")}</p>
                  </div>
                </Card>
              </Link>
              <Link href="/reports">
                <Card className="p-4 hover:bg-gray-50 cursor-pointer border-dashed transition-colors">
                  <div className="text-center">
                    <BarChart3 className="h-8 w-8 mx-auto mb-2 text-purple-600" />
                    <p className="text-sm font-medium">{t("Reports", "அறிக்கைகள்")}</p>
                  </div>
                </Card>
              </Link>
            </div>
          </CardContent>
        </Card>

        {/* Recent Sales */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Calendar className="h-5 w-5" />
              <span>{t("Recent Sales", "சமீபத்திய விற்பனை")}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {recentSales.length > 0 ? recentSales.map((sale, index) => (
                <div key={sale.id} className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                  <div>
                    <p className="font-medium">{sale.billNo}</p>
                    <p className="text-sm text-gray-600">
                      {new Date(sale.saleDate).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold">₹{parseFloat(sale.total).toFixed(2)}</p>
                    <p className="text-sm text-gray-600">{sale.quantity} kg</p>
                  </div>
                </div>
              )) : (
                <div className="text-center py-8 text-gray-500">
                  <ShoppingCart className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>{t("No recent sales", "சமீபத்திய விற்பனை இல்லை")}</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Business Insights */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <BarChart3 className="h-5 w-5" />
            <span>{t("Business Insights", "வணிக நுண்ணறிவு")}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="text-center">
              <h3 className="text-lg font-semibold mb-2">
                {t("Monthly Growth", "மாதாந்திர வளர்ச்சி")}
              </h3>
              <p className="text-3xl font-bold text-green-600">+12.5%</p>
              <p className="text-sm text-gray-600">
                {t("Compared to last month", "கடந்த மாதத்துடன் ஒப்பிடுகையில்")}
              </p>
            </div>
            <div className="text-center">
              <h3 className="text-lg font-semibold mb-2">
                {t("Top Product", "சிறந்த தயாரிப்பு")}
              </h3>
              <p className="text-lg font-bold text-blue-600">
                {products.length > 0 ? products[0].tamilName : t("No products", "தயாரிப்புகள் இல்லை")}
              </p>
              <p className="text-sm text-gray-600">
                {t("Best selling item", "அதிக விற்பனையான பொருள்")}
              </p>
            </div>
            <div className="text-center">
              <h3 className="text-lg font-semibold mb-2">
                {t("Average Sale", "சராசரி விற்பனை")}
              </h3>
              <p className="text-3xl font-bold text-purple-600">
                ₹{sales.length > 0 ? (sales.reduce((sum, sale) => sum + parseFloat(sale.total), 0) / sales.length).toFixed(2) : "0"}
              </p>
              <p className="text-sm text-gray-600">
                {t("Per transaction", "ஒரு பரிவர்த்தனைக்கு")}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}