import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { LanguageToggle } from "@/components/language-toggle";
import { 
  Home,
  ScanBarcode, 
  Database, 
  ShoppingCart, 
  Receipt, 
  Banknote, 
  BarChart3,
  Printer,
  User,
  LogOut,
  Mic,
  FileImage,
  FileText,
  ChevronDown,
  ChevronRight,
  Settings,
  Menu,
  X,
  Calculator,
  Users,
  MessageSquare
} from "lucide-react";
import { Link, useLocation } from "wouter";
import { ShopSelector } from "./shop-selector";

interface MenuItem {
  key: string;
  icon: any;
  label: string;
  children?: MenuItem[];
}

interface SidebarLayoutProps {
  children: React.ReactNode;
  currentPage?: string;
}

export function SidebarLayout({ children, currentPage }: SidebarLayoutProps) {
  const { user, logoutMutation } = useAuth();
  const { t, language } = useLanguage();
  const [location] = useLocation();
  const [openMenus, setOpenMenus] = useState<string[]>(["sales"]);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const menuStructure: MenuItem[] = [
    {
      key: "",
      icon: Home,
      label: t("Dashboard", "டாஷ்போர்டு"),
      children: []
    },
    {
      key: "sales",
      icon: Receipt,
      label: t("Sales", "விற்பனை"),
      children: [
        { key: "pos", icon: ScanBarcode, label: t("POS Sale", "பில்லிங்") },
        { key: "combined-sales", icon: Receipt, label: t("Combined Sales", "ஒருங்கிணைந்த விற்பனை") },
        { key: "voice", icon: Mic, label: t("Voice POS", "குரல் பில்லிங்") },
        { key: "ocr", icon: FileImage, label: t("OCR Sales", "OCR விற்பனை") },
        { key: "pos-bills", icon: Printer, label: t("POS Bills", "POS பில்கள்") },
      ]
    },
    {
      key: "inventory",
      icon: ShoppingCart,
      label: t("Inventory", "சரக்கு"),
      children: [
        { key: "purchase-voucher", icon: FileText, label: t("Purchase Voucher", "கொள்முதல் வௌச்சர்") },
        { key: "purchase-voucher-management", icon: FileText, label: t("Voucher Management", "வௌச்சர் மேலாண்மை") },
        { key: "supplier-bill", icon: Receipt, label: t("Supplier Bill", "விநியோகஸ்தர் பில்") },
        { key: "bills-management", icon: FileText, label: t("Bills Management", "பில்கள் மேலாண்மை") },
        { key: "sales-bills-management", icon: Receipt, label: t("Sales Bills", "விற்பனை பில்கள்") },
        { key: "purchase", icon: ShoppingCart, label: t("Purchase", "கொள்முதல்") },
        { key: "ocr-purchase", icon: FileImage, label: t("OCR Purchase", "OCR கொள்முதல்") },
        { key: "templates", icon: Printer, label: t("Templates", "டெம்ப்ளேட்ஸ்") },
      ]
    },
    {
      key: "finance",
      icon: Banknote,
      label: t("Finance", "நிதி"),
      children: [
        { key: "collection", icon: Banknote, label: t("Collection", "வசூல்") },
        { key: "supplier-payments", icon: Receipt, label: t("Supplier Payments", "விநியோகஸ்தர் பணம்") },
        { key: "sms-notifications", icon: MessageSquare, label: t("SMS Notifications", "SMS அறிவிப்புகள்") },
        { key: "accounting", icon: Calculator, label: t("Accounting", "கணக்கியல்") },
        { key: "analytics", icon: BarChart3, label: t("Analytics", "பகுப்பாய்வு") },
        { key: "reports", icon: BarChart3, label: t("Reports", "அறிக்கைகள்") },
      ]
    },
    {
      key: "masters",
      icon: Database,
      label: t("Masters", "மாஸ்டர்ஸ்"),
      children: []
    },
    ...(['admin', 'super_admin'].includes(user?.role || '') ? [{
      key: "admin",
      icon: Settings,
      label: t("Administration", "நிர்வாகம்"),
      children: [
        { key: "admin/shops", icon: Database, label: t("Shop Management", "கடை மேலாண்மை") },
        { key: "admin/users", icon: Users, label: t("User Management", "பயனர் மேலாண்மை") },
      ]
    }] : []),
  ];

  const toggleMenu = (menuKey: string) => {
    setOpenMenus(prev => 
      prev.includes(menuKey) 
        ? prev.filter(key => key !== menuKey)
        : [...prev, menuKey]
    );
  };

  const renderSidebarContent = () => (
    <>
      {/* Header */}
      <div className="p-4 border-b">
        <div className="flex items-center justify-between mb-3">
          <div>
            <div className="text-xl font-bold text-blue-600">
              {t("KMM Fish Trading", "கே.எம்.எம் மீன் வியாபாரம்")}
            </div>
            <div className="text-sm text-gray-600 mt-1">
              {t("Fish Trading System", "மீன் வியாபார அமைப்பு")}
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>
      </div>

      {/* Navigation Menu */}
      <nav className="flex-1 overflow-y-auto">
        <div className="py-4">
          {menuStructure.map((item) => renderMenuItem(item))}
        </div>
      </nav>

      {/* Additional Links */}
      <div className="border-t p-4 space-y-2">
        <Link href="/print-bills" className={`flex items-center space-x-3 px-4 py-2 rounded-lg transition-colors ${
          location === "/print-bills" ? 'bg-blue-100 text-blue-600' : 'text-gray-600 hover:bg-gray-50'
        }`}>
          <Printer className="h-4 w-4" />
          <span className="text-sm">{t("Print Bills", "பில் அச்சிடு")}</span>
        </Link>
      </div>

      {/* User Info */}
      <div className="border-t p-4">
        <div className="flex items-center space-x-3 mb-3">
          <User className="h-5 w-5 text-gray-400" />
          <div>
            <div className="text-sm font-medium">{user?.username}</div>
            <div className="text-xs text-gray-500">{t(user?.role || "user", user?.role || "பயனர்")}</div>
          </div>
        </div>
        <div className="flex items-center justify-between">
          <LanguageToggle />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => logoutMutation.mutate()}
            className="text-red-600 hover:text-red-700"
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </>
  );

  const renderMenuItem = (item: MenuItem, level: number = 0) => {
    const Icon = item.icon;
    const isOpen = openMenus.includes(item.key);
    const hasChildren = item.children && item.children.length > 0;
    const isActive = location === `/${item.key}` || currentPage === item.key;

    return (
      <div key={item.key}>
        {hasChildren ? (
          <button
            onClick={() => toggleMenu(item.key)}
            className={`w-full flex items-center justify-between px-4 py-3 text-left hover:bg-gray-50 transition-colors ${
              isActive ? 'bg-blue-50 text-blue-600 border-r-2 border-blue-600' : 'text-gray-700'
            } ${level > 0 ? 'pl-8' : ''}`}
          >
            <div className="flex items-center space-x-3">
              <Icon className="h-5 w-5" />
              <span className="font-medium">{item.label}</span>
            </div>
            {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </button>
        ) : (
          <Link href={`/${item.key}`}>
            <button
              className={`w-full flex items-center justify-between px-4 py-3 text-left hover:bg-gray-50 transition-colors ${
                isActive ? 'bg-blue-50 text-blue-600 border-r-2 border-blue-600' : 'text-gray-700'
              } ${level > 0 ? 'pl-8' : ''}`}
            >
              <div className="flex items-center space-x-3">
                <Icon className="h-5 w-5" />
                <span className="font-medium">{item.label}</span>
              </div>
            </button>
          </Link>
        )}
        
        {hasChildren && isOpen && (
          <div className="bg-gray-50">
            {item.children?.map((child) => (
              <Link key={child.key} href={`/${child.key}`}>
                <button
                  className={`w-full flex items-center space-x-3 px-12 py-2 text-left hover:bg-gray-100 transition-colors ${
                    location === `/${child.key}` || currentPage === child.key ? 'bg-blue-100 text-blue-600' : 'text-gray-600'
                  }`}
                >
                  <child.icon className="h-4 w-4" />
                  <span>{child.label}</span>
                </button>
              </Link>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gray-50 flex">
      {/* Mobile backdrop when sidebar is open */}
      {sidebarOpen && (
        <div 
          className="fixed inset-0 bg-black bg-opacity-50 lg:hidden z-20"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      
      {/* Desktop Sidebar - Always visible on large screens */}
      <aside className="hidden lg:flex w-64 bg-white shadow-lg border-r no-print flex-col h-screen">{renderSidebarContent()}</aside>
      
      {/* Mobile Sidebar Overlay */}
      <aside className={`${
        sidebarOpen ? 'translate-x-0' : '-translate-x-full'
      } fixed lg:hidden w-64 bg-white shadow-lg border-r flex flex-col h-full z-30 transition-transform duration-300 ease-in-out`}>{renderSidebarContent()}</aside>


      {/* Main Content */}
      <main className={`flex-1 overflow-auto transition-all duration-300`}>
        {/* Top Bar */}
        <header className="bg-white shadow-sm border-b px-6 py-4 no-print">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSidebarOpen(!sidebarOpen)}
              >
                <Menu className="h-5 w-5" />
              </Button>
              <h1 className="text-2xl font-bold text-gray-900">
                {currentPage ? t(currentPage, currentPage) : t("Dashboard", "டாஷ்போர்டு")}
              </h1>
            </div>
            <div className="flex items-center space-x-4">
              <div className="text-sm text-gray-600">
                {new Date().toLocaleDateString(language === "tamil" ? "ta-IN" : "en-US")}
              </div>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <div className="p-6">
          {children}
        </div>
      </main>
    </div>
  );
}