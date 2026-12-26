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
  FileText,
  ChevronDown,
  ChevronRight,
  Settings,
  Menu,
  X,
  Calculator,
  Users,
  MessageSquare,
  TrendingUp,
  Package,
  CreditCard,
  BookOpen,
  Smartphone,
  ShieldCheck,
  Rocket,
  CreditCard as BillingIcon,
  Building2,
  ScanLine,
  Lock,
  Truck
} from "lucide-react";
import { Link, useLocation } from "wouter";
import { ShopContextSelector } from "./super-admin-shop-selector";
import { SubscriptionBanner } from "./subscription-banner";
import { useEntitlements } from "@/hooks/use-entitlements";
import { AppFooter } from "./app-footer";
import { PageHeader } from "./page-header";

interface MenuItem {
  key: string;
  icon: any;
  label: string;
  children?: MenuItem[];
  badge?: string;
  disabled?: boolean;
}

interface SidebarLayoutProps {
  children: React.ReactNode;
  currentPage?: string;
}

export function SidebarLayout({ children, currentPage }: SidebarLayoutProps) {
  const { user, logoutMutation, isPlatformAdmin, isTenantAdmin, tenant } = useAuth();
  const entitlements = useEntitlements();
  const { can, canAccessRoute, roleInfo, features } = useRBAC();
  const { t, language } = useLanguage();
  const { shop } = useShop();
  const [location, setLocation] = useLocation();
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
    if (isMobile) {
      setSidebarOpen(false);
    }
  }, [location, isMobile]);

  // Force close sidebar method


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

    // Sales - All sales operations
    if (can('sales.create') || can('sales.combined_sales') || can('inventory.bills')) {
      const salesChildren: MenuItem[] = [];
      
      if (can('sales.create')) {
        salesChildren.push({ key: "pos", icon: ScanBarcode, label: t("Manual Entry", "கைமுறை நுழைவு") });
        salesChildren.push({ key: "individual-sale", icon: ShoppingCart, label: t("Individual Sale", "தனி விற்பனை") });
      }
      if (can('sales.combined_sales')) {
        salesChildren.push({ key: "combined-sales", icon: Receipt, label: t("Bulk Entry", "மொத்த நுழைவு") });
      }
      if (can('inventory.bills')) {
        salesChildren.push({ key: "sales-bills-management", icon: FileText, label: t("Sales Bills", "விற்பனை பில்கள்") });
      }
      salesChildren.push({ key: "print-bills", icon: Printer, label: t("Print Bills", "பில் அச்சிடு") });
      if (can('sales.ocr_sales')) {
        if (entitlements.hasFeature('ocr')) {
          salesChildren.push({ key: "ocr", icon: ScanLine, label: t("OCR Bill Scan", "OCR பில் ஸ்கேன்") });
        } else if (isTenantAdmin) {
          // Plan-gated: send Shop Admin to Billing instead of a dead page.
          salesChildren.push({ key: "billing", icon: Lock, label: t("OCR Bill Scan", "OCR பில் ஸ்கேன்"), badge: t("Upgrade", "மேம்படுத்து") });
        } else {
          salesChildren.push({ key: "ocr", icon: Lock, label: t("OCR Bill Scan", "OCR பில் ஸ்கேன்"), badge: t("Not in plan", "திட்டத்தில் இல்லை"), disabled: true });
        }
      }

      if (salesChildren.length > 0) {
        menuItems.push({
          key: "sales-menu",
          icon: TrendingUp,
          label: t("Sales", "விற்பனை"),
          children: salesChildren
        });
      }
    }

    // Procurement - All purchase operations
    if (can('inventory.purchase') || can('inventory.vouchers')) {
      const procurementChildren: MenuItem[] = [];
      
      if (can('inventory.vouchers')) {
        procurementChildren.push({ key: "purchase-voucher", icon: FileText, label: t("New Voucher", "புதிய வௌச்சர்") });
        procurementChildren.push({ key: "purchase-voucher-management", icon: Database, label: t("Voucher List", "வௌச்சர் பட்டியல்") });
      }
      if (can('inventory.purchase')) {
        procurementChildren.push({ key: "supplier-bill", icon: Receipt, label: t("Supplier Bill", "சப்ளையர் பில்") });
        procurementChildren.push({ key: "supplier-bills-management", icon: FileText, label: t("Bill History", "பில் வரலாறு") });
        procurementChildren.push({ key: "purchase", icon: Package, label: t("Manual Purchase", "கைமுறை கொள்முதல்") });
      }
      if (can('inventory.bills')) {
        procurementChildren.push({ key: "bills-management", icon: BookOpen, label: t("Purchase Bills", "கொள்முதல் பில்கள்") });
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

    // Finance - Money operations
    if (can('finance.collections') || can('finance.supplier_payments') || features.canViewFinancialReports) {
      const financeChildren: MenuItem[] = [];
      
      if (can('finance.collections')) {
        financeChildren.push({ key: "collection", icon: Banknote, label: t("Collections", "வசூல்") });
        financeChildren.push({ key: "online-payment-collection", icon: Smartphone, label: t("Online Payments", "ஆன்லைன் பணம்") });
      }
      if (can('finance.supplier_payments')) {
        financeChildren.push({ key: "supplier-payments", icon: CreditCard, label: t("Supplier Payments", "சப்ளையர் பணம்") });
      }
      if (features.canViewFinancialReports) {
        financeChildren.push({ key: "expenses", icon: Receipt, label: t("Expense Management", "செலவு மேலாண்மை") });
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

    // Reports - All reporting & analytics
    if (can('finance.reports') || features.canViewFinancialReports) {
      const reportsChildren: MenuItem[] = [];
      reportsChildren.push({ key: "reports", icon: BarChart3, label: t("All Reports", "அனைத்து அறிக்கைகள்") });
      reportsChildren.push({ key: "reports/profit-loss", icon: TrendingUp, label: t("Profit & Loss", "இலாப நட்ட அறிக்கை") });
      reportsChildren.push({ key: "expenses", icon: Receipt, label: t("Expense Report", "செலவு அறிக்கை") });
      if (features.canViewFinancialReports) {
        reportsChildren.push({ key: "analytics", icon: TrendingUp, label: t("Analytics", "பகுப்பாய்வு") });
        reportsChildren.push({ key: "accounting", icon: Calculator, label: t("Accounting", "கணக்கியல்") });
      }
      menuItems.push({
        key: "reports-menu",
        icon: BarChart3,
        label: t("Reports", "அறிக்கைகள்"),
        children: reportsChildren
      });
    }

    // Operations - Vehicles & Loads (manager/purchase/admin)
    if (can('admin.users') || can('inventory.purchase')) {
      menuItems.push({
        key: "operations",
        icon: Truck,
        label: t("Operations", "செயல்பாடுகள்"),
        children: [{ key: "vehicles", icon: Truck, label: t("Vehicles & Loads", "வாகனம் & லோடு") }]
      });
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

    // Settings - Templates, notifications, WhatsApp
    if (can('inventory.templates') || features.canViewFinancialReports) {
      const settingsChildren: MenuItem[] = [];
      if (can('inventory.templates')) {
        settingsChildren.push({ key: "templates", icon: Printer, label: t("Bill Templates", "பில் டெம்ப்ளேட்") });
      }
      if (features.canViewFinancialReports) {
        settingsChildren.push({ key: "whatsapp-settings", icon: Settings, label: t("WhatsApp", "வாட்ஸ்அப்") });
        settingsChildren.push({ key: "whatsapp-templates", icon: MessageSquare, label: t("WA Templates", "WA டெம்ப்ளேட்") });
        settingsChildren.push({ key: "sms-notifications", icon: MessageSquare, label: t("Notifications", "அறிவிப்புகள்") });
      }
      if (settingsChildren.length > 0) {
        menuItems.push({
          key: "settings-menu",
          icon: Settings,
          label: t("Settings", "அமைப்புகள்"),
          children: settingsChildren
        });
      }
    }

    // Platform console - Platform Admin only
    if (isPlatformAdmin) {
      menuItems.push({
        key: "platform",
        icon: ShieldCheck,
        label: t("Platform Console", "பிளாட்ஃபார்ம் கன்சோல்"),
        badge: "Platform",
        children: []
      });
    }

    // Administration - Shop Admin (tenant) / platform support context
    if (features.canAccessAdminFeatures || isTenantAdmin) {
      const adminChildren: MenuItem[] = [];

      if (isTenantAdmin) {
        adminChildren.push({ key: "onboarding", icon: Rocket, label: t("Getting Started", "தொடங்குங்கள்") });
        adminChildren.push({ key: "billing", icon: BillingIcon, label: t("Billing & Plan", "பில்லிங் & திட்டம்") });
        adminChildren.push({ key: "settings/business", icon: Building2, label: t("Shop Settings", "கடை அமைப்புகள்") });
      }
      if (can('admin.shop_settings')) {
        adminChildren.push({ key: "admin/shops", icon: Database, label: t("Branches", "கிளைகள்") });
      }
      if (can('admin.users')) {
        adminChildren.push({ key: "staff", icon: Users, label: t("Staff Management", "பணியாளர் மேலாண்மை") });
        adminChildren.push({ key: "admin/users", icon: Users, label: t("Users", "பயனர்கள்") });
      }

      if (adminChildren.length > 0) {
        menuItems.push({
          key: "administration",
          icon: Users,
          label: t("Administration", "நிர்வாகம்"),
          children: adminChildren
        });
      }
    }

    return menuItems;
  };

  const menuStructure = getFilteredMenuStructure();

  const pageTitles: Record<string, [string, string]> = {
    "/": ["Dashboard", "டாஷ்போர்டு"], "/pos": ["Point of Sale", "விற்பனை பில்லிங்"],
    "/individual-sale": ["Individual Sale", "தனி விற்பனை"], "/combined-sales": ["Bulk Sales Entry", "மொத்த விற்பனை"],
    "/collection": ["Collections", "வசூல்"], "/collections": ["Collections", "வசூல்"],
    "/online-payment-collection": ["Online Payments", "ஆன்லைன் பணம்"],
    "/purchase": ["Purchases", "கொள்முதல்"], "/purchase-voucher": ["Purchase Voucher", "கொள்முதல் வௌச்சர்"],
    "/purchase-voucher-management": ["Purchase Vouchers", "கொள்முதல் வௌச்சர்கள்"],
    "/supplier-bill": ["Supplier Bill", "சப்ளையர் பில்"], "/supplier-bills-management": ["Supplier Bills", "சப்ளையர் பில்கள்"],
    "/supplier-payments": ["Supplier Payments", "சப்ளையர் பணம்"], "/masters": ["Master Data", "மாஸ்டர் தரவு"],
    "/reports": ["Reports", "அறிக்கைகள்"], "/analytics": ["Analytics", "பகுப்பாய்வு"],
    "/accounting": ["Accounting", "கணக்கியல்"], "/expenses": ["Expense Management", "செலவு மேலாண்மை"], "/reports/profit-loss": ["Profit & Loss", "இலாப நட்ட அறிக்கை"], "/admin/shops": ["Branch Management", "கிளை மேலாண்மை"],
    "/admin/users": ["User Management", "பயனர் மேலாண்மை"], "/staff": ["Staff Management", "பணியாளர் மேலாண்மை"], "/vehicles": ["Vehicles & Loads", "வாகனம் & லோடு"], "/templates": ["Bill Templates", "பில் டெம்ப்ளேட்"],
    "/sales-bills-management": ["Sales Bills", "விற்பனை பில்கள்"], "/bills-management": ["Purchase Bills", "கொள்முதல் பில்கள்"],
    "/print-bills": ["Print Bills", "பில் அச்சிடு"], "/pos-bills": ["POS Bills", "POS பில்கள்"],
    "/voice": ["Voice POS", "குரல் POS"], "/ocr": ["OCR Sales", "OCR விற்பனை"], "/ocr-purchase": ["OCR Purchase", "OCR கொள்முதல்"],
    "/whatsapp-settings": ["WhatsApp Settings", "வாட்ஸ்அப் அமைப்புகள்"], "/whatsapp-templates": ["WhatsApp Templates", "வாட்ஸ்அப் டெம்ப்ளேட்"],
    "/sms-notifications": ["Notifications", "அறிவிப்புகள்"], "/home": ["Home", "முகப்பு"],
    "/onboarding": ["Getting Started", "தொடங்குங்கள்"], "/billing": ["Billing & Plan", "பில்லிங் & திட்டம்"],
    "/settings/business": ["Shop Settings", "கடை அமைப்புகள்"], "/platform": ["Platform Console", "பிளாட்ஃபார்ம் கன்சோல்"],
  };
  const titlePair = pageTitles[location] ?? (location.startsWith("/reports/")
    ? ["Reports", "அறிக்கைகள"] as [string, string] : ["Fish Market PRO", "Fish Market PRO"] as [string, string]);
  const pageTitle = currentPage ?? t(titlePair[0], titlePair[1]);

  const toggleMenu = (menuKey: string) => {
    setOpenMenus(prev => {
      const isCurrentlyOpen = prev.includes(menuKey);
      if (isCurrentlyOpen) {
        // Close this menu
        return prev.filter(key => key !== menuKey);
      } else {
        // Close all other menus and open this one (accordion behavior)
        return [menuKey];
      }
    });
  };

  const renderSidebarContent = (showCloseButton: boolean = false) => (
    <>
      {/* Sidebar Header */}
      <div className="p-4 border-b border-white/10 text-white flex-shrink-0" style={{ background: "linear-gradient(135deg,#0B1F3A,#12294B)" }}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-500/20 text-xl" aria-hidden>🐟</div>
            <div className="min-w-0">
            <div className="text-lg font-bold truncate">
              {language === 'ta' ? (shop?.tamilName || shop?.name || tenant?.name || "Fish Market PRO") : (shop?.name || tenant?.name || (isPlatformAdmin ? "Platform" : "Fish Market PRO"))}
            </div>
            <div className="text-xs font-medium uppercase tracking-wider text-teal-300 mt-0.5">
              Fish Market PRO
            </div>
            </div>
          </div>
          {/* Close button only for mobile sidebar */}
          {showCloseButton && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setSidebarOpen(false);
              }}
              onTouchEnd={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setSidebarOpen(false);
              }}
              className="touch-48 flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-white flex-shrink-0"
              style={{ 
                minWidth: '40px', 
                minHeight: '40px',
                touchAction: 'manipulation',
                cursor: 'pointer',
                zIndex: 100,
                pointerEvents: 'auto'
              }}
              data-testid="button-close-sidebar"
            >
              <X size={18} className="pointer-events-none" />
            </button>
          )}
        </div>
      </div>

      {/* Navigation Menu */}
      <nav aria-label="Main" className="flex-1 overflow-y-auto overflow-x-hidden" style={{ WebkitOverflowScrolling: 'touch' }}>
        <div className="p-4 space-y-1">
          {menuStructure.map((item) => renderMenuItem(item))}
        </div>
      </nav>

      {/* Sidebar footer: shop context, user/role, language, logout */}
      <div className="border-t border-white/10 p-3 flex-shrink-0 space-y-2">
        <div className="[&>div]:w-full [&_button]:w-full">
          <ShopContextSelector />
        </div>
        <div className="flex items-center gap-2 px-1 text-slate-200">
          <User className="h-4 w-4 shrink-0 text-teal-300" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-white">{user?.username}</div>
            <div className="truncate text-xs text-slate-400">
              {roleInfo ? t(roleInfo.label, roleInfo.labelTamil) : user?.role}
              {" · "}{language === 'ta' ? (shop?.tamilName || shop?.name || tenant?.name || "Fish Market PRO") : (shop?.name || tenant?.name || (isPlatformAdmin ? "Platform" : "Fish Market PRO"))}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <LanguageToggle />
          <Button variant="ghost" size="sm" onClick={() => logoutMutation.mutate()}
            className="touch-48 flex-1 justify-center text-red-300 hover:bg-white/10 hover:text-red-200">
            <LogOut className="h-4 w-4 mr-2" />{t("Logout", "வெளியேறு")}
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


    const handleParentMenuClick = () => {
      // For parent menu items, just toggle - don't close sidebar
      toggleMenu(item.key);
    };

    return (
      <div key={item.key}>
        {hasChildren ? (
          <button
            onClick={handleParentMenuClick}
            className={`mobile-nav-item touch-48 w-full flex items-center justify-between px-4 py-3 text-left transition-colors rounded-xl ${
              isActive ? 'bg-teal-500/20 text-white active' : 'text-slate-200 hover:bg-white/10'
            } ${level > 0 ? 'pl-8' : ''}`}
            style={{ touchAction: 'manipulation' }}
          >
            <div className="flex items-center space-x-3 min-w-0">
              <Icon className="h-5 w-5 shrink-0" />
              <span className="font-semibold text-[15px] truncate">{item.label}</span>
              {item.badge && <span className="shrink-0 rounded-full bg-purple-500/30 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-purple-200">{item.badge}</span>}
            </div>
            {isOpen ? <ChevronDown className="h-5 w-5 text-gray-400" /> : <ChevronRight className="h-5 w-5 text-gray-400" />}
          </button>
        ) : (
          <Link
            href={`/${item.key}`}
            onClick={(e) => {
              e.preventDefault();
              setSidebarOpen(false);
              requestAnimationFrame(() => setLocation(`/${item.key}`));
            }}
            className={`mobile-nav-item touch-48 w-full flex items-center justify-between px-4 py-3 text-left transition-colors rounded-xl ${
              isActive ? 'bg-teal-500/20 text-white active' : 'text-slate-200 hover:bg-white/10'
            } ${level > 0 ? 'pl-8' : ''}`}
            style={{ touchAction: 'manipulation' }}
          >
            <div className="flex items-center space-x-3 min-w-0">
              <Icon className="h-5 w-5 shrink-0" />
              <span className="font-semibold text-[15px] truncate">{item.label}</span>
              {item.badge && <span className="shrink-0 rounded-full bg-purple-500/30 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-purple-200">{item.badge}</span>}
            </div>
          </Link>
        )}
        
        {hasChildren && isOpen && (
          <div className="rounded-lg mt-1 ml-4 space-y-0.5">
            {item.children?.map((child) => (
              <Link
                key={`${child.key}-${child.label}`}
                href={`/${child.key}`}
                aria-disabled={child.disabled || undefined}
                onClick={(e) => {
                  e.preventDefault();
                  if (child.disabled) return;
                  setSidebarOpen(false);
                  requestAnimationFrame(() => setLocation(`/${child.key}`));
                }}
                className={`mobile-nav-item touch-48 w-full flex items-center space-x-3 px-4 py-2.5 text-left transition-colors rounded-lg ${
                  child.disabled ? 'cursor-not-allowed text-slate-500' :
                  location === `/${child.key}` || currentPage === child.key ? 'bg-teal-500 text-white shadow-md active' : 'text-slate-300 hover:bg-white/10'
                }`}
                style={{ touchAction: 'manipulation' }}
              >
                <child.icon className="h-4 w-4 shrink-0" />
                <span className="text-sm font-medium truncate">{child.label}</span>
                {child.badge && <span className="ml-auto shrink-0 rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-300">{child.badge}</span>}
              </Link>
            ))}
          </div>
        )}
      </div>
    );
  };


  return (
    <div className="flex h-dvh overflow-hidden bg-background">

      {/* Mobile Sidebar Overlay */}
      {isMobile && sidebarOpen && (
        <div 
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          style={{ touchAction: 'manipulation' }}
          data-testid="overlay-mobile-sidebar"
        />
      )}

      {/* Mobile Sidebar - Only render on mobile devices */}
      {isMobile && (
        <aside className={`
          fixed inset-y-0 left-0 z-50 flex h-dvh w-[min(320px,88vw)] flex-col overflow-hidden shadow-lg transition-transform duration-300 ease-in-out
          ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}
        `} style={{ background: "#0B1F3A", paddingBottom: 'env(safe-area-inset-bottom)' }}>
          {renderSidebarContent(true)}
        </aside>
      )}

      {/* Desktop/Tablet Sidebar - Only render on tablet/desktop */}
      {!isMobile && (
        <aside className="no-print flex h-dvh w-72 shrink-0 flex-col overflow-hidden shadow-lg" style={{ background: "#0B1F3A" }}>
          {renderSidebarContent(false)}
        </aside>
      )}

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {/* Header */}
        <header className="safe-top shrink-0 border-b bg-white/95 px-3 py-2 shadow-sm backdrop-blur sm:px-4">
          <div className="flex items-center gap-2 sm:gap-3">
            {isMobile && (
              <button type="button" onClick={() => setSidebarOpen(true)} aria-label="Open menu"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-sm lg:hidden"
                style={{ background: "#0B1F3A", touchAction: 'manipulation' }}
                data-testid="button-open-mobile-menu">
                <Menu size={20} />
              </button>
            )}
            <div className="flex min-w-0 flex-1 items-center">
              <div className="flex-1 min-w-0">
                <h1 className="text-base md:text-xl font-bold tracking-tight truncate" style={{ color: "#0B1F3A" }}>
                  {pageTitle}
                </h1>
                <div className="text-xs text-gray-500 md:hidden">
                  {new Date().toLocaleDateString(language === "ta" ? "ta-IN" : "en-US")}
                </div>
              </div>
            </div>

            {/* Desktop/Tablet Header Controls */}
            <div className="hidden md:flex items-center space-x-4">
              <div className="text-sm text-gray-600">
                {new Date().toLocaleDateString(language === "ta" ? "ta-IN" : "en-US")}
              </div>
              
              {/* Shop context: platform support view / multi-branch tenant */}
              <ShopContextSelector />
              
              {/* User Info in Header */}
              <div className="flex items-center space-x-3 px-3 py-1.5 bg-slate-50 border rounded-xl">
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
            <div className="flex shrink-0 items-center md:hidden">
              <Button variant="ghost" size="sm" aria-label={t("Logout", "வெளியேறு")}
                onClick={() => logoutMutation.mutate()}
                className="h-11 w-11 p-0 text-red-600 hover:text-red-700">
                <LogOut className="h-5 w-5" />
              </Button>
            </div>
          </div>
        </header>

        <SubscriptionBanner />
        {(user as any)?.mustChangePassword && (
          <div className="flex flex-wrap items-center gap-2 bg-amber-100 px-4 py-2 text-sm text-amber-900">
            <span>{t("Please change your temporary password.", "தற்காலிக கடவுச்சொல்லை மாற்றவும்.")}</span>
            <Button size="sm" onClick={async () => {
              const pw = prompt(t("New password (min 8 characters)", "புதிய கடவுச்சொல்"));
              if (!pw) return;
              const res = await fetch(`/api/users/${(user as any).id}`, { method: "PATCH", credentials: "include",
                headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
              if (res.ok) window.location.reload(); else alert("Password must be at least 8 characters");
            }}>{t("Change Password", "கடவுச்சொல் மாற்று")}</Button>
          </div>
        )}

        {/* Page Content - Mobile optimized scrolling */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden bg-gray-50" 
             style={{ 
               WebkitOverflowScrolling: 'touch',
               overscrollBehavior: 'contain'
             }}>
          <div className="min-h-full flex flex-col">
            <div className="flex-1 p-3 pb-24 sm:p-4 md:p-6 lg:pb-6">
              <div className="w-full min-w-0">
                <div className="min-w-0">
                  {/* Show back button on all pages except dashboard */}
                  {location !== "/" && <PageHeader />}
                  {children}
                </div>
              </div>
            </div>
            {/* Footer */}
            <div className={isMobile ? "pb-20" : ""}><AppFooter /></div>
          </div>
        </div>
      </main>

      {/* Mobile bottom navigation: primary workflows, 48px+ targets */}
      {isMobile && (
        <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(11,31,58,0.12)] lg:hidden">
          {(isPlatformAdmin && !user?.selectedShopId
            ? [
                { key: "platform", icon: ShieldCheck, label: t("Platform", "பிளாட்ஃபார்ம்") },
                { key: "admin/shops", icon: Database, label: t("Branches", "கிளைகள்") },
                { key: "admin/users", icon: Users, label: t("Users", "பயனர்கள்") },
                { key: "reports", icon: BarChart3, label: t("Reports", "அறிக்கை") },
                { key: "", icon: Home, label: t("Home", "முகப்பு") },
              ]
            : isTenantAdmin
              ? [
                  { key: "", icon: Home, label: t("Home", "முகப்பு") },
                  { key: "pos", icon: ScanBarcode, label: "POS" },
                  { key: "collection", icon: Banknote, label: t("Collect", "வசூல்") },
                  { key: "billing", icon: BillingIcon, label: t("Billing", "பில்லிங்") },
                  { key: "reports", icon: BarChart3, label: t("Reports", "அறிக்கை") },
                ]
              : [
                  { key: "", icon: Home, label: t("Home", "முகப்பு") },
                  { key: "pos", icon: ScanBarcode, label: "POS" },
                  { key: "collection", icon: Banknote, label: t("Collect", "வசூல்") },
                  { key: "supplier-bill", icon: Receipt, label: t("Supplier", "சப்ளையர்") },
                  { key: "reports", icon: BarChart3, label: t("Reports", "அறிக்கை") },
                ]
          ).map((item) => {
            const active = location === `/${item.key}`;
            return (
              <button key={item.key} type="button" onClick={() => setLocation(`/${item.key}`)}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-[60px] min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 py-1.5 text-[11px] font-semibold leading-tight ${active ? "text-teal-700" : "text-slate-500"}`}>
                <item.icon className="h-5 w-5 shrink-0" />
                <span className="max-w-full truncate">{item.label}</span>
                {active && <span className="h-1 w-6 rounded-full bg-teal-500" />}
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}