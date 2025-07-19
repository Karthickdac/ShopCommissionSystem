import { useLanguage } from "@/lib/language-context";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { 
  BarChart3, 
  TrendingUp, 
  Users, 
  Fish, 
  Handshake, 
  Banknote,
  ArrowRight,
  FileText
} from "lucide-react";
import { Link } from "wouter";

export default function ReportsMainPage() {
  const { t } = useLanguage();

  const reportCards = [
    {
      title: t("Sales Report", "விற்பனை அறிக்கை"),
      description: t("Daily, weekly, and monthly sales analysis with detailed filtering", "தினசரி, வாராந்திர, மற்றும் மாதாந்திர விற்பனை பகுப்பாய்வு விரிவான வடிகட்டல்"),
      icon: TrendingUp,
      color: "blue",
      href: "/reports/sales"
    },
    {
      title: t("Purchase Report", "கொள்முதல் அறிக்கை"),
      description: t("Purchase analysis by party and product with comprehensive insights", "கட்சி மற்றும் தயாரிப்பு வாரியாக கொள்முதல் பகுப்பாய்வு"),
      icon: BarChart3,
      color: "green",
      href: "/reports/purchases"
    },
    {
      title: t("Collection Report", "வசூல் அறிக்கை"),
      description: t("Union collection tracking and outstanding balances management", "சங்க வசூல் கண்காணிப்பு மற்றும் மீதமுள்ள தொகைகள்"),
      icon: Banknote,
      color: "orange",
      href: "/reports/collections"
    },
    {
      title: t("Item-wise Report", "பொருள் வாரியான அறிக்கை"),
      description: t("Product performance and inventory analysis with sales metrics", "தயாரிப்பு செயல்திறன் மற்றும் சரக்கு பகுப்பாய்வு"),
      icon: Fish,
      color: "purple",
      href: "/reports/items"
    },
    {
      title: t("Party-wise Report", "கட்சி வாரியான அறிக்கை"),
      description: t("Supplier performance and transaction history with profit analysis", "சப்ளையர் செயல்திறன் மற்றும் பரிவர்த்தனை வரலாறு"),
      icon: Handshake,
      color: "teal",
      href: "/reports/parties"
    },
    {
      title: t("Customer Report", "வாடிக்கையாளர் அறிக்கை"),
      description: t("Customer transaction summary and credit analysis with balances", "வாடிக்கையாளர் பரிவர்த்தனை சுருக்கம் மற்றும் கடன் பகுப்பாய்வு"),
      icon: Users,
      color: "pink",
      href: "/reports/customers"
    },
    {
      title: t("Customer History", "வாடிக்கையாளர் வரலாறு"),
      description: t("Detailed transaction history by customer with date-wise breakup and running balance", "தேதி வாரியான பிரிவு மற்றும் இயங்கும் சமநிலையுடன் வாடிக்கையாளர் விரிவான பரிவர்த்தனை வரலாறு"),
      icon: FileText,
      color: "indigo",
      href: "/reports/customer-history"
    },
    {
      title: t("Customer wise Sales", "வாடிக்கையாளர் வாரியான விற்பனை"),
      description: t("Sales grouped by customer showing bill details, products, quantities and amounts", "பில் விவரங்கள், தயாரிப்புகள், அளவுகள் மற்றும் தொகைகளைக் காட்டும் வாடிக்கையாளர் வாரியாக குழுவாக்கப்பட்ட விற்பனை"),
      icon: Users,
      color: "cyan",
      href: "/reports/customer-wise-sales"
    },
    {
      title: t("Net Balance Report", "நிகர இருப்பு அறிக்கை"),
      description: t("Comprehensive customer balance analysis with credit status and payment tracking", "கடன் நிலை மற்றும் பணம் செலுத்துதல் கண்காணிப்புடன் விரிவான வாடிக்கையாளர் இருப்பு பகுப்பாய்வு"),
      icon: FileText,
      color: "blue",
      href: "/reports/net-balance"
    }
  ];

  const getColorClasses = (color: string) => {
    const colorMap = {
      blue: "bg-blue-50 border-blue-200 text-blue-800 hover:bg-blue-100",
      green: "bg-green-50 border-green-200 text-green-800 hover:bg-green-100",
      orange: "bg-orange-50 border-orange-200 text-orange-800 hover:bg-orange-100",
      indigo: "bg-indigo-50 border-indigo-200 text-indigo-800 hover:bg-indigo-100",
      purple: "bg-purple-50 border-purple-200 text-purple-800 hover:bg-purple-100",
      teal: "bg-teal-50 border-teal-200 text-teal-800 hover:bg-teal-100",
      pink: "bg-pink-50 border-pink-200 text-pink-800 hover:bg-pink-100",
      cyan: "bg-cyan-50 border-cyan-200 text-cyan-800 hover:bg-cyan-100"
    };
    return colorMap[color as keyof typeof colorMap] || colorMap.blue;
  };

  const getIconColorClasses = (color: string) => {
    const colorMap = {
      blue: "text-blue-600",
      green: "text-green-600",
      orange: "text-orange-600",
      purple: "text-purple-600",
      teal: "text-teal-600",
      pink: "text-pink-600",
      cyan: "text-cyan-600"
    };
    return colorMap[color as keyof typeof colorMap] || colorMap.blue;
  };

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center space-x-3 mb-4">
            <FileText className="h-8 w-8 text-blue-600" />
            <h1 className="text-3xl font-bold text-gray-800">
              {t("Reports Center", "அறிக்கைகள் மையம்")}
            </h1>
          </div>
          <p className="text-gray-600 text-lg">
            {t("Generate comprehensive reports with advanced filtering and export capabilities", 
               "மேம்பட்ட வடிகட்டல் மற்றும் ஏற்றுமதி திறன்களுடன் விரிவான அறிக்கைகளை உருவாக்கவும்")}
          </p>
        </div>

        {/* Report Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {reportCards.map((report, index) => {
            const Icon = report.icon;
            return (
              <Link key={index} href={report.href}>
                <Card className={`${getColorClasses(report.color)} border-2 transition-all duration-300 hover:shadow-xl transform hover:-translate-y-1 cursor-pointer`}>
                  <CardHeader className="pb-4">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-xl font-bold">
                        {report.title}
                      </CardTitle>
                      <Icon className={`h-8 w-8 ${getIconColorClasses(report.color)}`} />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm mb-6 opacity-90 leading-relaxed">
                      {report.description}
                    </p>
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium opacity-80">
                        {t("View Report", "அறிக்கையைப் பார்க்கவும்")}
                      </span>
                      <ArrowRight className="h-5 w-5 opacity-60" />
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>

        {/* Quick Access Section */}
        <div className="mt-12">
          <h2 className="text-2xl font-bold text-gray-800 mb-6">
            {t("Quick Access", "விரைவு அணுகல்")}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card className="bg-gradient-to-r from-blue-500 to-blue-600 text-white">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xl font-bold mb-2">
                      {t("Today's Summary", "இன்றைய சுருக்கம்")}
                    </h3>
                    <p className="opacity-90">
                      {t("View today's sales, purchases, and collections", "இன்றைய விற்பனை, கொள்முதல் மற்றும் வசூல்களைப் பார்க்கவும்")}
                    </p>
                  </div>
                  <TrendingUp className="h-12 w-12 opacity-80" />
                </div>
              </CardContent>
            </Card>

            <Card className="bg-gradient-to-r from-green-500 to-green-600 text-white">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xl font-bold mb-2">
                      {t("Monthly Analysis", "மாதாந்திர பகுப்பாய்வு")}
                    </h3>
                    <p className="opacity-90">
                      {t("Comprehensive monthly business performance", "விரிவான மாதாந்திர வணிக செயல்திறன்")}
                    </p>
                  </div>
                  <BarChart3 className="h-12 w-12 opacity-80" />
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Features List */}
        <div className="mt-12">
          <h2 className="text-2xl font-bold text-gray-800 mb-6">
            {t("Report Features", "அறிக்கை அம்சங்கள்")}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { title: t("Advanced Filters", "மேம்பட்ட வடிகட்டிகள்"), description: t("Date, customer, party, product filtering", "தேதி, வாடிக்கையாளர், கட்சி, தயாரிப்பு வடிகட்டல்") },
              { title: t("PDF Export", "PDF ஏற்றுமதி"), description: t("Professional PDF reports with Tamil support", "தமிழ் ஆதரவுடன் தொழில்முறை PDF அறிக்கைகள்") },
              { title: t("Real-time Preview", "நிகழ்நேர முன்னோட்டம்"), description: t("Preview before downloading reports", "அறிக்கைகளை பதிவிறக்குவதற்கு முன் முன்னோட்டம்") },
              { title: t("Multiple Formats", "பல வடிவங்கள்"), description: t("Export in PDF and other formats", "PDF மற்றும் பிற வடிவங்களில் ஏற்றுமதி") }
            ].map((feature, index) => (
              <Card key={index} className="text-center">
                <CardContent className="p-4">
                  <h4 className="font-semibold text-gray-800 mb-2">{feature.title}</h4>
                  <p className="text-sm text-gray-600">{feature.description}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}