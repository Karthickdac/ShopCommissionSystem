import { useLanguage } from "@/lib/language-context";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { 
  BarChart3, 
  TrendingUp, 
  Users, 
  Fish, 
  Handshake, 
  Banknote,
  ArrowRight,
  FileText,
  TrendingDown,
  ShoppingCart,
  CreditCard,
  Calendar,
  PieChart,
  Activity,
  Target,
  DollarSign,
  Receipt
} from "lucide-react";
import { Link } from "wouter";

export default function ReportsMainPage() {
  const { t } = useLanguage();

  const { data: sales = [] } = useQuery<any[]>({ queryKey: ["/api/sales"] });
  const { data: collections = [] } = useQuery<any[]>({ queryKey: ["/api/collections"] });
  const { data: purchases = [] } = useQuery<any[]>({ queryKey: ["/api/purchases"] });
  const { data: customers = [] } = useQuery<any[]>({ queryKey: ["/api/customers"] });

  const today = new Date();
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const startOfLastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const endOfLastMonth = new Date(today.getFullYear(), today.getMonth(), 0, 23, 59, 59);

  const todaySales = sales.filter(s => new Date(s.saleDate) >= startOfToday);
  const monthSales = sales.filter(s => new Date(s.saleDate) >= startOfMonth);
  const lastMonthSales = sales.filter(s => {
    const d = new Date(s.saleDate);
    return d >= startOfLastMonth && d <= endOfLastMonth;
  });

  const todaySalesTotal = todaySales.reduce((sum: number, s: any) => sum + parseFloat(s.total || '0'), 0);
  const monthSalesTotal = monthSales.reduce((sum: number, s: any) => sum + parseFloat(s.total || '0'), 0);
  const lastMonthSalesTotal = lastMonthSales.reduce((sum: number, s: any) => sum + parseFloat(s.total || '0'), 0);
  const salesGrowth = lastMonthSalesTotal > 0 ? ((monthSalesTotal - lastMonthSalesTotal) / lastMonthSalesTotal * 100).toFixed(1) : null;

  const monthCollections = collections.filter((c: any) => new Date(c.collectionDate) >= startOfMonth);
  const monthCollectionsTotal = monthCollections.reduce((sum: number, c: any) => sum + parseFloat(c.amount || '0'), 0);

  const totalOutstanding = customers.reduce((sum: number, c: any) => {
    const bal = parseFloat(c.currentBalance || '0');
    return sum + (bal > 0 ? bal : 0);
  }, 0);

  const formatAmount = (amount: number) => `₹${amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

  const reportCards = [
    {
      title: t("Sales Report", "விற்பனை அறிக்கை"),
      description: t("Daily, weekly & monthly sales with product and party breakdowns", "தினசரி, வாரம் & மாத விற்பனை பகுப்பாய்வு"),
      icon: TrendingUp,
      color: "blue",
      href: "/reports/sales",
      badge: `${todaySales.length} ${t("today", "இன்று")}`
    },
    {
      title: t("Purchase Report", "கொள்முதல் அறிக்கை"),
      description: t("Supplier-wise purchase analysis with commission and charges breakdown", "சப்ளையர் வாரியான கொள்முதல் பகுப்பாய்வு"),
      icon: ShoppingCart,
      color: "green",
      href: "/reports/purchases",
      badge: `${purchases.length} ${t("records", "பதிவுகள்")}`
    },
    {
      title: t("Collection Report", "வசூல் அறிக்கை"),
      description: t("Cash and online payment collections with customer-wise outstanding", "பண மற்றும் ஆன்லைன் வசூல் — வாடிக்கையாளர் வாரியான நிலுவை"),
      icon: Banknote,
      color: "orange",
      href: "/reports/collections",
      badge: formatAmount(monthCollectionsTotal)
    },
    {
      title: t("Item-wise Report", "பொருள் வாரியான அறிக்கை"),
      description: t("Top products by quantity and revenue with trend analysis", "அளவு மற்றும் வருவாய் மூலம் சிறந்த தயாரிப்புகள்"),
      icon: Fish,
      color: "purple",
      href: "/reports/items",
      badge: t("Trending", "ட்ரெண்டிங்")
    },
    {
      title: t("Party-wise Report", "கட்சி வாரியான அறிக்கை"),
      description: t("Supplier performance, commission earned, net payable and payment history", "சப்ளையர் செயல்திறன், கமிஷன், நிகர செலுத்த வேண்டிய தொகை"),
      icon: Handshake,
      color: "teal",
      href: "/reports/parties",
      badge: t("Profit", "லாபம்")
    },
    {
      title: t("Customer Report", "வாடிக்கையாளர் அறிக்கை"),
      description: t("Customer balances, credit limits, and transaction summary with aging", "வாடிக்கையாளர் இருப்பு, கடன் வரம்பு மற்றும் வயது வாரியான பகுப்பாய்வு"),
      icon: Users,
      color: "pink",
      href: "/reports/customers",
      badge: `${customers.length} ${t("customers", "வாடிக்கையாளர்")}`
    },
    {
      title: t("Customer History", "வாடிக்கையாளர் வரலாறு"),
      description: t("Full transaction ledger per customer with running balance and date-wise breakup", "ஒவ்வொரு வாடிக்கையாளருக்கும் முழு பரிவர்த்தனை லெட்ஜர்"),
      icon: FileText,
      color: "indigo",
      href: "/reports/customer-history"
    },
    {
      title: t("Customer-wise Sales", "வாடிக்கையாளர் வாரியான விற்பனை"),
      description: t("Sales grouped by customer with bill details, products, quantities and totals", "வாடிக்கையாளர் வாரியாக குழுவாக்கப்பட்ட விற்பனை விவரங்கள்"),
      icon: BarChart3,
      color: "cyan",
      href: "/reports/customer-wise-sales"
    },
    {
      title: t("Net Balance Report", "நிகர இருப்பு அறிக்கை"),
      description: t("Comprehensive outstanding balance analysis with credit status and overdue tracking", "விரிவான நிலுவை இருப்பு பகுப்பாய்வு — காலாவதியான தொகைகள் உட்பட"),
      icon: CreditCard,
      color: "red",
      href: "/reports/net-balance",
      badge: formatAmount(totalOutstanding)
    },
    {
      title: t("Profit & Loss", "இலாப நட்ட அறிக்கை"),
      description: t("Sales minus net payable to suppliers (commission & charges) minus operating expenses — no double counting", "விற்பனை − சப்ளையர் நிகரம் (கமிஷன் & கட்டணங்கள்) − இயக்க செலவுகள்"),
      icon: TrendingUp,
      color: "green",
      href: "/reports/profit-loss"
    },
    {
      title: t("Expense Management", "செலவு மேலாண்மை"),
      description: t("Record rent, salary, labour, transport and other operating expenses with approval and recurring templates", "வாடகை, சம்பளம், கூலி, போக்குவரத்து உள்ளிட்ட செலவுகளை பதிவு செய்யவும்"),
      icon: Receipt,
      color: "orange",
      href: "/expenses"
    }
  ];

  const colorConfig: Record<string, { card: string; icon: string; badge: string }> = {
    blue:   { card: "bg-blue-50 border-blue-200 hover:bg-blue-100",   icon: "text-blue-600",   badge: "bg-blue-100 text-blue-800" },
    green:  { card: "bg-green-50 border-green-200 hover:bg-green-100", icon: "text-green-600",  badge: "bg-green-100 text-green-800" },
    orange: { card: "bg-orange-50 border-orange-200 hover:bg-orange-100", icon: "text-orange-600", badge: "bg-orange-100 text-orange-800" },
    purple: { card: "bg-purple-50 border-purple-200 hover:bg-purple-100", icon: "text-purple-600", badge: "bg-purple-100 text-purple-800" },
    teal:   { card: "bg-teal-50 border-teal-200 hover:bg-teal-100",   icon: "text-teal-600",   badge: "bg-teal-100 text-teal-800" },
    pink:   { card: "bg-pink-50 border-pink-200 hover:bg-pink-100",   icon: "text-pink-600",   badge: "bg-pink-100 text-pink-800" },
    indigo: { card: "bg-indigo-50 border-indigo-200 hover:bg-indigo-100", icon: "text-indigo-600", badge: "bg-indigo-100 text-indigo-800" },
    cyan:   { card: "bg-cyan-50 border-cyan-200 hover:bg-cyan-100",   icon: "text-cyan-600",   badge: "bg-cyan-100 text-cyan-800" },
    red:    { card: "bg-red-50 border-red-200 hover:bg-red-100",      icon: "text-red-600",    badge: "bg-red-100 text-red-800" },
  };

  return (
    <div className="min-h-screen bg-gray-50 p-4 md:p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-6">
          <div className="flex items-center space-x-3 mb-2">
            <BarChart3 className="h-7 w-7 text-blue-600" />
            <h1 className="text-2xl md:text-3xl font-bold text-gray-800">
              {t("Reports Center", "அறிக்கைகள் மையம்")}
            </h1>
          </div>
          <p className="text-gray-500 text-sm md:text-base">
            {t("Real-time business insights, comprehensive reporting and analytics", 
               "நிகழ்நேர வணிக நுண்ணறிவு, விரிவான அறிக்கைகள் மற்றும் பகுப்பாய்வு")}
          </p>
        </div>

        {/* KPI Summary Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
          <Card className="bg-gradient-to-br from-blue-500 to-blue-600 text-white border-0">
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-1">
                <span className="text-blue-100 text-xs font-medium">{t("Today's Sales", "இன்றைய விற்பனை")}</span>
                <TrendingUp className="h-4 w-4 text-blue-200" />
              </div>
              <div className="text-xl font-bold">{formatAmount(todaySalesTotal)}</div>
              <div className="text-blue-200 text-xs">{todaySales.length} {t("transactions", "பரிவர்த்தனைகள்")}</div>
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-green-500 to-green-600 text-white border-0">
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-1">
                <span className="text-green-100 text-xs font-medium">{t("Month Sales", "மாத விற்பனை")}</span>
                {salesGrowth !== null && (
                  <span className={`text-xs font-bold ${parseFloat(salesGrowth) >= 0 ? 'text-green-200' : 'text-red-200'}`}>
                    {parseFloat(salesGrowth) >= 0 ? '+' : ''}{salesGrowth}%
                  </span>
                )}
              </div>
              <div className="text-xl font-bold">{formatAmount(monthSalesTotal)}</div>
              <div className="text-green-200 text-xs">{monthSales.length} {t("bills", "பில்கள்")}</div>
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-orange-500 to-orange-600 text-white border-0">
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-1">
                <span className="text-orange-100 text-xs font-medium">{t("Month Collections", "மாத வசூல்")}</span>
                <Banknote className="h-4 w-4 text-orange-200" />
              </div>
              <div className="text-xl font-bold">{formatAmount(monthCollectionsTotal)}</div>
              <div className="text-orange-200 text-xs">{monthCollections.length} {t("payments", "கட்டணங்கள்")}</div>
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-red-500 to-red-600 text-white border-0">
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-1">
                <span className="text-red-100 text-xs font-medium">{t("Outstanding", "நிலுவை")}</span>
                <CreditCard className="h-4 w-4 text-red-200" />
              </div>
              <div className="text-xl font-bold">{formatAmount(totalOutstanding)}</div>
              <div className="text-red-200 text-xs">{customers.length} {t("customers", "வாடிக்கையாளர்")}</div>
            </CardContent>
          </Card>
        </div>

        {/* Report Cards Grid */}
        <h2 className="text-lg font-semibold text-gray-700 mb-4">{t("Detailed Reports", "விரிவான அறிக்கைகள்")}</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {reportCards.map((report, index) => {
            const Icon = report.icon;
            const cfg = colorConfig[report.color] || colorConfig.blue;
            return (
              <Link key={index} href={report.href}>
                <Card className={`${cfg.card} border-2 transition-all duration-200 hover:shadow-lg cursor-pointer h-full`}>
                  <CardHeader className="pb-2 pt-4 px-4">
                    <div className="flex items-start justify-between">
                      <div className="flex items-center space-x-2">
                        <div className={`p-2 rounded-lg bg-white/70`}>
                          <Icon className={`h-5 w-5 ${cfg.icon}`} />
                        </div>
                        <CardTitle className="text-base font-bold leading-tight">
                          {report.title}
                        </CardTitle>
                      </div>
                      {report.badge && (
                        <Badge className={`${cfg.badge} text-xs border-0 shrink-0 ml-1`}>
                          {report.badge}
                        </Badge>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent className="px-4 pb-4">
                    <p className="text-xs text-gray-600 leading-relaxed mb-3">
                      {report.description}
                    </p>
                    <div className="flex items-center text-xs font-medium text-gray-500">
                      <span>{t("Open Report", "அறிக்கை திற")}</span>
                      <ArrowRight className="h-3 w-3 ml-1" />
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>

        {/* Quick Links Row */}
        <div className="mt-8 grid grid-cols-2 md:grid-cols-4 gap-3">
          <Link href="/analytics">
            <Card className="bg-white border hover:border-blue-300 hover:shadow-md transition-all cursor-pointer">
              <CardContent className="p-4 flex items-center space-x-3">
                <Activity className="h-5 w-5 text-blue-500" />
                <span className="text-sm font-medium text-gray-700">{t("Analytics", "பகுப்பாய்வு")}</span>
              </CardContent>
            </Card>
          </Link>
          <Link href="/accounting">
            <Card className="bg-white border hover:border-green-300 hover:shadow-md transition-all cursor-pointer">
              <CardContent className="p-4 flex items-center space-x-3">
                <DollarSign className="h-5 w-5 text-green-500" />
                <span className="text-sm font-medium text-gray-700">{t("Accounting", "கணக்கியல்")}</span>
              </CardContent>
            </Card>
          </Link>
          <Link href="/reports/customer-history">
            <Card className="bg-white border hover:border-purple-300 hover:shadow-md transition-all cursor-pointer">
              <CardContent className="p-4 flex items-center space-x-3">
                <Calendar className="h-5 w-5 text-purple-500" />
                <span className="text-sm font-medium text-gray-700">{t("Ledger", "லெட்ஜர்")}</span>
              </CardContent>
            </Card>
          </Link>
          <Link href="/reports/net-balance">
            <Card className="bg-white border hover:border-red-300 hover:shadow-md transition-all cursor-pointer">
              <CardContent className="p-4 flex items-center space-x-3">
                <Target className="h-5 w-5 text-red-500" />
                <span className="text-sm font-medium text-gray-700">{t("Outstanding", "நிலுவை")}</span>
              </CardContent>
            </Card>
          </Link>
        </div>
      </div>
    </div>
  );
}
