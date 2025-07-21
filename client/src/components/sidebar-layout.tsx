import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useRBAC } from "@/hooks/use-rbac";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { LanguageToggle } from "@/components/language-toggle";
import { ThemeSelector } from "@/components/theme-selector";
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
  const { can, canAccessRoute, roleInfo, features } = useRBAC();
  const { t, language } = useLanguage();
  const [location] = useLocation();
  const [openMenus, setOpenMenus] = useState<string[]>(["pos"]);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Filter menu items based on user permissions
  const getFilteredMenuStructure = (): MenuItem[] => {
    const menuItems: MenuItem[] = [
      {
        key: "",
        icon: Home,
        label: t("Dashboard", "டாஷ்போர்டு"),
        children: []
      }
    ];

    // Point of Sale - Primary sales operations
    if (can('sales.create') || can('sales.voice_pos') || can('sales.ocr_sales') || can('sales.combined_sales')) {
      const posChildren: MenuItem[] = [];
      
      if (can('sales.create')) {
        posChildren.push({ key: "pos", icon: ScanBarcode, label: t("Manual Entry", "கைமுறை நுழைவு") });
      }
      if (can('sales.voice_pos')) {
        posChildren.push({ key: "voice", icon: Mic, label: t("Voice Entry", "குரல் நுழைவு") });
      }
      if (can('sales.ocr_sales')) {
        posChildren.push({ key: "ocr", icon: FileImage, label: t("Bill Scan", "பில் ஸ்கேன்") });
      }
      if (can('sales.combined_sales')) {
        posChildren.push({ key: "combined-sales", icon: Receipt, label: t("Bulk Entry", "மொத்த நுழைவு") });
      }

      if (posChildren.length > 0) {
        menuItems.push({
          key: "pos",
          icon: ScanBarcode,
          label: t("Point of Sale", "விற்பனை மையம்"),
          children: posChildren
        });
      }
    }

    // Procurement - Purchase operations  
    if (can('inventory.purchase') || can('inventory.vouchers') || can('inventory.ocr_purchase')) {
      const procurementChildren: MenuItem[] = [];
      
      if (can('inventory.vouchers')) {
        procurementChildren.push({ key: "purchase-voucher", icon: FileText, label: t("New Voucher", "புதிய வௌச்சர்") });
        procurementChildren.push({ key: "purchase-voucher-management", icon: Database, label: t("Manage Vouchers", "வௌச்சர் மேலாண்மை") });
      }
      if (can('inventory.ocr_purchase')) {
        procurementChildren.push({ key: "ocr-purchase", icon: FileImage, label: t("Scan Bills", "பில் ஸ்கேன்") });
      }
      if (can('inventory.purchase')) {
        procurementChildren.push({ key: "supplier-bill", icon: Receipt, label: t("Supplier Bills", "விநியோகஸ்தர் பில்") });
        procurementChildren.push({ key: "purchase", icon: ShoppingCart, label: t("Manual Purchase", "கைமுறை கொள்முதல்") });
      }

      if (procurementChildren.length > 0) {
        menuItems.push({
          key: "procurement",
          icon: ShoppingCart,
          label: t("Procurement", "கொள்முதல்"),
          children: procurementChildren
        });
      }
    }

    // Finance & Collections
    if (can('finance.collections') || can('finance.reports') || can('finance.supplier_payments')) {
      const financeChildren: MenuItem[] = [];
      
      if (can('finance.collections')) {
        financeChildren.push({ key: "collection", icon: Banknote, label: t("Collections", "வசூல்") });
      }
      if (can('finance.supplier_payments')) {
        financeChildren.push({ key: "supplier-payments", icon: Receipt, label: t("Supplier Payments", "விநியோகஸ்தர் பணம்") });
      }
      if (can('finance.reports') || features.canViewFinancialReports) {
        financeChildren.push({ key: "reports", icon: BarChart3, label: t("Reports", "அறிக்கைகள்") });
      }
      if (features.canViewFinancialReports) {
        financeChildren.push({ key: "accounting", icon: Calculator, label: t("Accounting", "கணக்கியல்") });
        financeChildren.push({ key: "analytics", icon: BarChart3, label: t("Analytics", "பகுப்பாய்வு") });
      }

      if (financeChildren.length > 0) {
        menuItems.push({
          key: "finance",
          icon: Banknote,
          label: t("Finance", "நிதி"),
          children: financeChildren
        });
      }
    }

    // Operations - Bills, Templates, and operational tools
    if (can('inventory.bills') || can('inventory.templates') || features.canViewFinancialReports) {
      const operationsChildren: MenuItem[] = [];
      
      if (can('inventory.bills')) {
        operationsChildren.push({ key: "bills-management", icon: FileText, label: t("Purchase Bills", "கொள்முதல் பில்கள்") });
        operationsChildren.push({ key: "sales-bills-management", icon: Receipt, label: t("Sales Bills", "விற்பனை பில்கள்") });
      }
      if (can('inventory.templates')) {
        operationsChildren.push({ key: "templates", icon: Printer, label: t("Templates", "டெம்ப்ளேட்ஸ்") });
      }
      if (features.canViewFinancialReports) {
        operationsChildren.push({ key: "sms-notifications", icon: MessageSquare, label: t("Notifications", "அறிவிப்புகள்") });
      }

      if (operationsChildren.length > 0) {
        menuItems.push({
          key: "operations",
          icon: Settings,
          label: t("Operations", "செயல்பாடுகள்"),
          children: operationsChildren
        });
      }
    }

    // Master Data
    if (can('inventory.masters') || can('masters.customers')) {
      menuItems.push({
        key: "masters",
        icon: Database,
        label: t("Master Data", "மாஸ்டர் தரவு"),
        children: []
      });
    }

    // Administration - Admin only
    if (features.canAccessAdminFeatures) {
      const adminChildren: MenuItem[] = [];
      
      if (can('admin.shop_settings')) {
        adminChildren.push({ key: "admin/shops", icon: Database, label: t("Shop Settings", "கடை அமைப்புகள்") });
      }
      if (can('admin.users')) {
        adminChildren.push({ key: "admin/users", icon: Users, label: t("User Management", "பயனர் மேலாண்மை") });
      }

      if (adminChildren.length > 0) {
        menuItems.push({
          key: "administration",
          icon: Settings,
          label: t("Administration", "நிர்வாகம்"),
          children: adminChildren
        });
      }
    }

    return menuItems;
  };

  const menuStructure = getFilteredMenuStructure();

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

      {/* Simplified Footer */}
      <div className="border-t p-4">
        <div className="text-center text-xs text-gray-500">
          {t("KMM Fish Trading POS", "கே.எம்.எம் மீன் வியாபார POS")}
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
      <main className={`flex-1 overflow-auto transition-all duration-300 ${sidebarOpen ? 'lg:ml-0' : ''}`}>
        {/* Top Bar */}
        <header className="bg-card shadow-sm border-b px-4 md:px-6 py-4 no-print sticky top-0 z-10">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2 md:space-x-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSidebarOpen(!sidebarOpen)}
                className="lg:hidden p-2"
              >
                <Menu className="h-5 w-5" />
              </Button>
              <h1 className="text-lg md:text-2xl font-bold text-foreground truncate">
                {currentPage ? t(currentPage, currentPage) : t("Dashboard", "டாஷ்போர்டு")}
              </h1>
            </div>
            <div className="flex items-center space-x-4">
              <div className="text-sm text-gray-600">
                {new Date().toLocaleDateString(language === "ta" ? "ta-IN" : "en-US")}
              </div>
              
              {/* User Info in Header */}
              <div className="flex items-center space-x-3 px-3 py-2 bg-gray-50 rounded-lg">
                <User className="h-4 w-4 text-gray-400" />
                <div className="text-sm">
                  <div className="font-medium">{user?.username}</div>
                  {roleInfo && (
                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${roleInfo.color}`}>
                      {t(roleInfo.label, roleInfo.labelTamil)}
                    </span>
                  )}
                </div>
              </div>

              {/* Theme Selector */}
              <ThemeSelector />
              
              {/* Language Toggle */}
              <LanguageToggle />
              
              {/* Header Logout Button */}
              <Button
                variant="outline"
                size="sm"
                onClick={() => logoutMutation.mutate()}
                className="text-red-600 hover:text-red-700 border-red-300 hover:border-red-400"
              >
                <LogOut className="h-4 w-4 mr-2" />
                {t("Logout", "வெளியேறு")}
              </Button>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <div className="p-4 md:p-6 overflow-x-auto">
          <div className="min-w-0">
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}