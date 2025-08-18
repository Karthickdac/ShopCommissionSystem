import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useRBAC } from "@/hooks/use-rbac";
import { useLanguage } from "@/lib/language-context";
import { useShop } from "@/hooks/use-shop";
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
  MessageSquare,
  MessageCircle
} from "lucide-react";
import { Link, useLocation } from "wouter";
import { ShopSelector } from "./shop-selector";
import { AppFooter } from "./app-footer";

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
  const { shop } = useShop();
  const [location] = useLocation();
  const [openMenus, setOpenMenus] = useState<string[]>(["pos"]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(typeof window !== 'undefined' ? window.innerWidth < 1024 : false);

  // Handle responsive behavior and sidebar management
  useEffect(() => {
    const checkMobile = () => {
      const mobile = window.innerWidth < 1024;
      setIsMobile(mobile);
      if (!mobile) {
        setSidebarOpen(false); // Always close sidebar on desktop
      }
    };

    // Initial check
    checkMobile();
    
    // Add resize listener
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Auto-close sidebar on route change (mobile only)
  useEffect(() => {
    if (isMobile && sidebarOpen) {
      console.log('Route changed, closing mobile sidebar');
      setSidebarOpen(false);
    }
  }, [location, isMobile, sidebarOpen]);

  // Force close sidebar method
  const forceCloseSidebar = () => {
    console.log('Force closing sidebar');
    setSidebarOpen(false);
  };

  // Add global click listener for mobile debugging
  useEffect(() => {
    const handleGlobalClick = (e: Event) => {
      console.log('Global click detected:', e.type, e.target);
    };
    
    const handleGlobalTouch = (e: Event) => {
      console.log('Global touch detected:', e.type, e.target);
    };

    document.addEventListener('click', handleGlobalClick);
    document.addEventListener('touchstart', handleGlobalTouch);
    document.addEventListener('touchend', handleGlobalTouch);
    
    return () => {
      document.removeEventListener('click', handleGlobalClick);
      document.removeEventListener('touchstart', handleGlobalTouch);
      document.removeEventListener('touchend', handleGlobalTouch);
    };
  }, []);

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
        posChildren.push({ key: "individual-sale", icon: ShoppingCart, label: t("Individual Sale", "தனி விற்பனை") });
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
        financeChildren.push({ key: "online-payment-collection", icon: Calculator, label: t("Online Payments", "ஆன்லைன் பணம்") });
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
        operationsChildren.push({ key: "whatsapp-templates", icon: FileText, label: t("WhatsApp Templates", "WhatsApp டெம்ப்ளேட்கள்") });
        operationsChildren.push({ key: "whatsapp-settings", icon: Settings, label: t("WhatsApp Settings", "WhatsApp அமைப்புகள்") });
        operationsChildren.push({ key: "whatsapp-test", icon: MessageCircle, label: t("WhatsApp Test", "WhatsApp டெஸ்ட்") });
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
      {/* Mobile App Header */}
      <div className="p-4 border-b bg-gradient-to-r from-blue-600 to-green-600 text-white">
        <div className="flex items-center justify-between">
          <div className="flex-1">
            <div className="text-lg font-bold">
              {language === 'tamil' ? (shop?.tamilName || "கே.எம்.எம் மீன் வியாபாரம்") : (shop?.name || "KMM Fish Trading")}
            </div>
            <div className="text-sm text-blue-100 mt-0.5">
              {t("Fish Trading POS", "மீன் வியாபார POS")}
            </div>
          </div>
          <div
            className="text-white hover:bg-white/20 h-12 w-12 p-0 rounded-full flex items-center justify-center transition-colors cursor-pointer select-none border-2 border-white border-opacity-50"
            style={{ 
              touchAction: 'manipulation', 
              minWidth: '48px', 
              minHeight: '48px', 
              userSelect: 'none',
              WebkitTouchCallout: 'none',
              WebkitUserSelect: 'none',
              KhtmlUserSelect: 'none',
              MozUserSelect: 'none',
              msUserSelect: 'none'
            }}
            onPointerDown={(e) => {
              console.log('Close button POINTER DOWN - this should work on all devices');
              e.preventDefault();
              e.stopPropagation();
              forceCloseSidebar();
            }}
            onClick={(e) => {
              console.log('Close button CLICK');
              e.preventDefault();
              e.stopPropagation();
              forceCloseSidebar();
            }}
            role="button"
            tabIndex={0}
            aria-label="Close sidebar"
          >
            <X className="h-6 w-6" style={{ pointerEvents: 'none' }} />
          </div>
        </div>
      </div>

      {/* Navigation Menu */}
      <nav className="flex-1 overflow-y-auto">
        <div className="p-4 space-y-1">
          {menuStructure.map((item) => renderMenuItem(item))}
        </div>
      </nav>

      {/* Additional Links */}
      <div className="border-t p-4 space-y-2">
        <Link href="/print-bills">
          <button 
            onClick={(e) => {
              e.preventDefault();
              if (isMobile) setSidebarOpen(false);
            }}
            onTouchEnd={(e) => {
              e.preventDefault();
              if (isMobile) setSidebarOpen(false);
            }}
            className={`mobile-nav-item w-full flex items-center space-x-3 px-4 py-3 rounded-xl transition-colors ${
              location === "/print-bills" ? 'bg-blue-100 text-blue-600 active' : 'text-gray-600 hover:bg-gray-50'
            }`}
            style={{ touchAction: 'manipulation' }}
          >
            <Printer className="h-4 w-4" />
            <span className="text-sm font-medium">{t("Print Bills", "பில் அச்சிடு")}</span>
          </button>
        </Link>
      </div>

      {/* Simplified Footer */}
      <div className="border-t p-4">
        <div className="text-center text-xs text-gray-500">
          {language === 'tamil' ? (shop?.tamilName || "கே.எம்.எம் மீன் வியாபார POS") : (shop?.name || "KMM Fish Trading POS")}
        </div>
      </div>
    </>
  );

  const renderMenuItem = (item: MenuItem, level: number = 0) => {
    const Icon = item.icon;
    const isOpen = openMenus.includes(item.key);
    const hasChildren = item.children && item.children.length > 0;
    const isActive = location === `/${item.key}` || currentPage === item.key;

    const handleMenuItemClick = (e?: React.MouseEvent) => {
      e?.preventDefault();
      e?.stopPropagation();
      // Close sidebar on mobile when navigating
      if (isMobile) {
        setTimeout(() => setSidebarOpen(false), 100);
      }
    };

    const handleParentMenuClick = () => {
      // For parent menu items, just toggle - don't close sidebar
      toggleMenu(item.key);
    };

    return (
      <div key={item.key}>
        {hasChildren ? (
          <button
            onClick={handleParentMenuClick}
            className={`mobile-nav-item w-full flex items-center justify-between px-4 py-4 text-left hover:bg-gray-50 active:bg-gray-100 transition-colors rounded-xl ${
              isActive ? 'bg-blue-50 text-blue-600 active' : 'text-gray-700'
            } ${level > 0 ? 'pl-8' : ''}`}
          >
            <div className="flex items-center space-x-3">
              <Icon className="h-5 w-5" />
              <span className="font-medium text-base">{item.label}</span>
            </div>
            {isOpen ? <ChevronDown className="h-5 w-5 text-gray-400" /> : <ChevronRight className="h-5 w-5 text-gray-400" />}
          </button>
        ) : (
          <Link href={`/${item.key}`}>
            <button
              onPointerDown={(e) => {
                console.log('Menu item POINTER DOWN:', item.key);
                e.preventDefault();
                e.stopPropagation();
                if (isMobile) forceCloseSidebar();
              }}
              onClick={(e) => {
                console.log('Menu item CLICK:', item.key);
                handleMenuItemClick(e);
                if (isMobile) forceCloseSidebar();
              }}
              className={`mobile-nav-item w-full flex items-center justify-between px-4 py-4 text-left hover:bg-gray-50 active:bg-gray-100 transition-colors rounded-xl ${
                isActive ? 'bg-blue-50 text-blue-600 active' : 'text-gray-700'
              } ${level > 0 ? 'pl-8' : ''}`}
              style={{ touchAction: 'manipulation' }}
            >
              <div className="flex items-center space-x-3">
                <Icon className="h-5 w-5" />
                <span className="font-medium text-base">{item.label}</span>
              </div>
            </button>
          </Link>
        )}
        
        {hasChildren && isOpen && (
          <div className="bg-gray-50/50 rounded-lg mt-2 ml-4">
            {item.children?.map((child) => (
              <Link key={child.key} href={`/${child.key}`}>
                <button
                  onClick={(e) => {
                    console.log('Submenu item clicked:', child.key);
                    handleMenuItemClick(e);
                    if (isMobile) forceCloseSidebar();
                  }}
                  onTouchEnd={(e) => {
                    console.log('Submenu item touched:', child.key);
                    e.preventDefault();
                    if (isMobile) forceCloseSidebar();
                  }}
                  className={`mobile-nav-item w-full flex items-center space-x-3 px-4 py-3 text-left hover:bg-gray-50 active:bg-gray-100 transition-colors rounded-lg ${
                    location === `/${child.key}` || currentPage === child.key ? 'bg-blue-100 text-blue-600 active' : 'text-gray-600'
                  }`}
                  style={{ touchAction: 'manipulation' }}
                >
                  <child.icon className="h-4 w-4" />
                  <span className="text-sm font-medium">{child.label}</span>
                </button>
              </Link>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="h-screen bg-gray-50 flex overflow-hidden">
      {/* Desktop Sidebar - Always visible on large screens, completely hidden on mobile */}
      <aside className="hidden lg:flex w-64 bg-white shadow-lg border-r no-print flex-col h-full overflow-hidden">
        {renderSidebarContent()}
      </aside>
      
      {/* Mobile Sidebar Overlay - Only rendered when mobile and open */}
      {isMobile && sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          {/* Mobile backdrop with improved touch handling */}
          <div 
            className="fixed inset-0 bg-black/50 backdrop-blur-sm cursor-pointer"
            onPointerDown={(e) => {
              console.log('Backdrop POINTER DOWN - universal touch/click');
              e.preventDefault();
              e.stopPropagation();
              forceCloseSidebar();
            }}
            onClick={(e) => {
              console.log('Backdrop CLICK');
              e.preventDefault();
              e.stopPropagation();
              forceCloseSidebar();
            }}
            style={{ touchAction: 'manipulation' }}
          />
          
          {/* Mobile Sidebar - prevent event bubbling */}
          <aside 
            className="fixed left-0 top-0 bottom-0 w-80 max-w-[85vw] bg-white shadow-2xl flex flex-col z-50 overflow-hidden"
            onClick={(e) => {
              console.log('Sidebar content clicked, preventing bubble');
              e.stopPropagation();
            }}
            onTouchStart={(e) => {
              console.log('Sidebar content touched, preventing bubble');
              e.stopPropagation();
            }}
            onTouchEnd={(e) => {
              console.log('Sidebar content touch end, preventing bubble');
              e.stopPropagation();
            }}
          >
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content with proper mobile layout */}
      <main className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {/* Mobile App Header */}
        <header className="bg-white shadow-sm border-b px-3 py-3 flex-shrink-0 safe-top">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div
                className="lg:hidden p-2 h-12 w-12 hover:bg-gray-100 active:bg-gray-200 rounded-lg flex items-center justify-center cursor-pointer select-none border border-gray-300"
                style={{ touchAction: 'manipulation', minWidth: '48px', minHeight: '48px', userSelect: 'none' }}
                onPointerDown={(e) => {
                  console.log('Hamburger POINTER DOWN, current state:', sidebarOpen, 'isMobile:', isMobile);
                  e.preventDefault();
                  e.stopPropagation();
                  setSidebarOpen(!sidebarOpen);
                }}
                onClick={(e) => {
                  console.log('Hamburger CLICK, current state:', sidebarOpen, 'isMobile:', isMobile);
                  e.preventDefault();
                  e.stopPropagation();
                  setSidebarOpen(!sidebarOpen);
                }}
                role="button"
                tabIndex={0}
                aria-label="Open sidebar"
              >
                <Menu className="h-5 w-5" style={{ pointerEvents: 'none' }} />
              </div>
              <div>
                <h1 className="text-base font-semibold text-gray-900 truncate max-w-40">
                  {currentPage ? t(currentPage, currentPage) : t("Dashboard", "டாஷ்போர்டு")}
                </h1>
                <div className="text-xs text-gray-500 lg:hidden">
                  {new Date().toLocaleDateString(language === "ta" ? "ta-IN" : "en-US")}
                </div>
              </div>
            </div>

            {/* Desktop Header Controls */}
            <div className="hidden lg:flex items-center space-x-4">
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

              <ThemeSelector />
              <LanguageToggle />
              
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

            {/* Mobile Header Controls */}
            <div className="flex lg:hidden items-center space-x-2">
              <div className="flex items-center space-x-1 text-xs text-gray-600">
                <User className="h-3 w-3" />
                <span className="max-w-16 truncate">{user?.username}</span>
              </div>
              <ThemeSelector />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => logoutMutation.mutate()}
                className="text-red-600 hover:text-red-700 p-2 h-8 w-8"
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </header>

        {/* Page Content - Mobile optimized scrolling */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden bg-gray-50" 
             style={{ 
               WebkitOverflowScrolling: 'touch',
               overscrollBehavior: 'contain'
             }}>
          <div className="min-h-full flex flex-col">
            <div className="flex-1 p-3 lg:p-6 pb-0">
              <div className="min-w-0 w-full">
                {children}
              </div>
            </div>
            {/* Footer */}
            <AppFooter />
          </div>
        </div>
      </main>
    </div>
  );
}