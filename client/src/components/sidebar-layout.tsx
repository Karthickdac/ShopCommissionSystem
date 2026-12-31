import { useState, useEffect, useRef, useCallback } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { validatePassword } from "@shared/saas";
import { shopDisplayNames } from "@shared/shop-display";
import { useAuth } from "@/hooks/use-auth";
import { useRBAC } from "@/hooks/use-rbac";
import { useLanguage } from "@/lib/language-context";
import { useShop } from "@/hooks/use-shop";
import { useTrade } from "@/hooks/use-trade";
import { Button } from "@/components/ui/button";
import { LanguageToggle } from "@/components/language-toggle";
import { InstallAppButton } from "@/components/install-app";
import { PrintLanguageSelector, usePrintLang } from "@/components/print-language-selector";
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
  Settings,
  Menu,
  X,
  Users,
  MessageSquare,
  TrendingUp,
  Package,
  CreditCard,
  Link2,
  Smartphone,
  ShieldCheck,
  CreditCard as BillingIcon,
  Building2,
  Truck,
  FilePlus2,
  Handshake,
  LineChart,
  Scale,
  MapPin,
  LayoutGrid, Store, QrCode, BellRing, MessageSquareText, History, Boxes, PhoneCall, Globe
} from "lucide-react";
import { Link, useLocation } from "wouter";
import { ShopContextSelector } from "./super-admin-shop-selector";
import { SubscriptionBanner } from "./subscription-banner";
import { AnnouncementBanner } from "./announcement-banner";
import { PlatformShopBanner } from "./platform-shop-banner";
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

// Subtle per-group accent (icon chip only — headers stay neutral enterprise)
const GROUP_ACCENT: Record<string, string> = {
  "sales-menu": "bg-teal-400/15 text-teal-300",
  "purchase-menu": "bg-amber-400/15 text-amber-300",
  "finance-menu": "bg-emerald-400/15 text-emerald-300",
  "operations-menu": "bg-sky-400/15 text-sky-300",
  "stock-menu": "bg-orange-400/15 text-orange-300",
  "masters-menu": "bg-violet-400/15 text-violet-300",
  "whatsapp-menu": "bg-green-400/20 text-green-300",
  "settings-menu": "bg-slate-400/15 text-slate-300",
};

interface SidebarLayoutProps {
  children: React.ReactNode;
  currentPage?: string;
}

export function SidebarLayout({ children, currentPage }: SidebarLayoutProps) {
  const { user, logoutMutation, isPlatformAdmin, isTenantAdmin, tenant } = useAuth();
  const { can, canAccessRoute, roleInfo, features } = useRBAC();
  const { t, language } = useLanguage();
  const { shop } = useShop();
  const { tradeName } = useTrade();
  // Business (tenant) name biggest, branch/market secondary — same
  // hierarchy as the letterhead, in sidebar, header and mobile drawer.
  const shopNames = shopDisplayNames(
    { businessName: shop?.businessName, tenantName: tenant?.name, branchName: shop?.branchName, name: shop?.name, tamilName: shop?.tamilName },
    language === "ta" ? "ta" : "en",
    isPlatformAdmin ? "Platform" : "SandhaiBook",
  );
  const [location, setLocation] = useLocation();
  const [openMenus, setOpenMenus] = useState<string[]>(() => {
    const p = typeof window !== 'undefined' ? window.location.pathname : "/";
    if (/^\/(pos|individual-sale|bulk-sale|sales-bills|print-bills|collection|online-payment|masters\?tab=customers)/.test(p)) return ["sales-menu"];
    if (/^\/(purchase|supplier)/.test(p)) return ["purchase-menu"];
    if (/^\/(expenses|reports)/.test(p)) return ["finance-menu"];
    if (/^\/(staff|vehicles)/.test(p)) return ["operations-menu"];
    if (p.startsWith("/stock")) return ["stock-menu"];
    if (p.startsWith("/masters")) return ["masters-menu"];
    if (/^\/(whatsapp|settings\/whatsapp)/.test(p)) return ["whatsapp-menu"];
    if (/^\/(settings|templates|admin|billing|platform)/.test(p)) return ["settings-menu"];
    return [];
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const printLang = usePrintLang();
  const navRef = useRef<HTMLElement | null>(null);
  const [navCanScrollDown, setNavCanScrollDown] = useState(false);
  const updateNavScrollHint = useCallback(() => {
    const el = navRef.current;
    if (!el) return;
    setNavCanScrollDown(el.scrollHeight - el.scrollTop - el.clientHeight > 24);
  }, []);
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

  // Keep the group containing the current page open, and bring the
  // active item into view inside the (scrollable) menu.
  useEffect(() => {
    const groupFor = (p: string) =>
      /^\/(pos|individual-sale|bulk-sale|sales-bills|print-bills|collection|online-payment)/.test(p) ? "sales-menu"
      : /^\/(purchase|supplier)/.test(p) ? "purchase-menu"
      : /^\/(expenses|reports)/.test(p) ? "finance-menu"
      : /^\/(staff|vehicles)/.test(p) ? "operations-menu"
      : p.startsWith("/stock") ? "stock-menu"
      : p.startsWith("/masters") ? "masters-menu"
      : /^\/(whatsapp|settings\/whatsapp)/.test(p) ? "whatsapp-menu"
      : /^\/(settings|templates|admin|billing|platform)/.test(p) ? "settings-menu" : null;
    const g = groupFor(location);
    if (g) setOpenMenus(prev => prev.includes(g) ? prev : [g]);
  }, [location]);

  useEffect(() => {
    const t = setTimeout(() => {
      navRef.current?.querySelector('[data-nav-active="true"]')
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      updateNavScrollHint();
    }, 350);
    return () => clearTimeout(t);
  }, [location, openMenus, sidebarOpen, updateNavScrollHint]);



  // Grouped navigation (max 7 groups): Dashboard | Sales | Purchase |
  // Finance | Operations | Masters | Settings. Role visibility per item.
  const getFilteredMenuStructure = (): MenuItem[] => {
    const groups: MenuItem[] = [
      { key: "", icon: Home, label: t("Dashboard", "டாஷ்போர்டு"), children: [] },
    ];
    const add = (key: string, icon: any, label: string, children: (MenuItem | false)[]) => {
      const kids = children.filter(Boolean) as MenuItem[];
      if (kids.length) groups.push({ key, icon, label, children: kids });
    };

    add("sales-menu", TrendingUp, t("Sales", "விற்பனை"), [
      can('sales.create') && { key: "pos", icon: ScanBarcode, label: t("POS — New Sale", "POS — புதிய விற்பனை") },
      can('sales.create') && { key: "individual-sale", icon: FilePlus2, label: t("Individual Sale Entry", "தனி விற்பனை பதிவு") },
      can('sales.create') && { key: "bulk-sale", icon: Database, label: t("Bulk Sale Entry", "மொத்த விற்பனை பதிவு") },
      can('inventory.bills') && { key: "sales-bills-management", icon: FileText, label: t("Sale Bills", "விற்பனை பில்கள்") },
      can('inventory.bills') && { key: "print-bills", icon: Printer, label: t("Print Bills", "பில் அச்சிடு") },
      can('finance.collections') && { key: "collection", icon: Banknote, label: t("Collections", "வசூல்") },
      can('finance.collections') && { key: "online-payment-collection", icon: Smartphone, label: t("Online Payments", "ஆன்லைன் பணம்") },
      can('finance.collections') && { key: "collection-calls", icon: PhoneCall, label: t("AI Call Reminders", "AI அழைப்பு நினைவூட்டல்") },
      can('masters.customers') && { key: "masters?tab=customers", icon: Users, label: t("Customers", "வாடிக்கையாளர்") },
    ]);

    add("purchase-menu", ShoppingCart, t("Purchase", "கொள்முதல்"), [
      can('inventory.vouchers') && { key: "purchase-voucher", icon: FilePlus2, label: t("New Purchase Voucher", "புதிய கொள்முதல் வௌச்சர்") },
      can('inventory.vouchers') && { key: "purchase-voucher-management", icon: Database, label: t("Purchase Vouchers", "கொள்முதல் வௌச்சர்கள்") },
      can('inventory.purchase') && { key: "supplier-bill", icon: Receipt, label: t("New Supplier Bill", "புதிய சப்ளையர் பில்") },
      can('inventory.purchase') && { key: "supplier-bills-management", icon: FileText, label: t("Purchase Bills", "கொள்முதல் பில்கள்") },
      can('masters.customers') && { key: "masters?tab=parties", icon: Handshake, label: t("Suppliers", "சப்ளையர்") },
      can('finance.supplier_payments') && { key: "supplier-payments", icon: CreditCard, label: t("Supplier Payments", "சப்ளையர் கட்டணம்") },
    ]);

    add("stock-menu", Package, t("Stock", "இருப்பு"), [
      can('inventory.stock') && { key: "stock", icon: Boxes, label: t("Stock / Inventory", "இருப்பு / சரக்கு") },
    ]);

    add("finance-menu", Banknote, t("Finance", "நிதி"), [
      features.canViewFinancialReports && { key: "expenses", icon: Receipt, label: t("Expenses", "செலவுகள்") },
      features.canViewFinancialReports && { key: "payment-links", icon: Link2, label: t("Payment Links", "கட்டண இணைப்புகள்") },
      (can('finance.reports') || features.canViewFinancialReports) && { key: "reports?tab=profit-loss", icon: LineChart, label: t("Profit & Loss", "இலாப நட்டம்") },
      (can('finance.reports') || features.canViewFinancialReports) && { key: "reports?tab=net-balance", icon: Scale, label: t("Net Balance", "நிகர இருப்பு") },
      (can('finance.reports') || features.canViewFinancialReports) && { key: "reports", icon: BarChart3, label: t("All Reports", "அனைத்து அறிக்கைகள்") },
    ]);

    add("operations-menu", Truck, t("Operations", "செயல்பாடுகள்"), [
      can('admin.users') && { key: "staff", icon: Users, label: t("Staff & Labour", "பணியாளர் & கூலி") },
      (can('admin.users') || can('inventory.purchase')) && { key: "vehicles", icon: Truck, label: t("Vehicles & Loads", "வாகனம் & லோடு") },
    ]);

    add("masters-menu", Database, t("Masters", "மாஸ்டர் தரவு"), [
      can('masters.customers') && { key: "masters?tab=customers", icon: Users, label: t("Customers", "வாடிக்கையாளர்") },
      can('masters.customers') && { key: "masters?tab=parties", icon: Handshake, label: t("Suppliers", "சப்ளையர்") },
      can('inventory.masters') && { key: "masters?tab=products", icon: Package, label: t("Products", "பொருட்கள்") },
      can('inventory.masters') && { key: "masters?tab=places", icon: MapPin, label: t("Places", "இடங்கள்") },
    ]);

    add("whatsapp-menu", MessageSquare, "WhatsApp", [
      features.canViewFinancialReports && { key: "whatsapp/connection", icon: QrCode, label: t("Connection", "இணைப்பு") },
      features.canViewFinancialReports && { key: "whatsapp/templates", icon: MessageSquareText, label: t("WhatsApp Templates", "WhatsApp டெம்ப்ளேட்") },
      features.canViewFinancialReports && { key: "whatsapp/notifications", icon: BellRing, label: t("Notifications", "அறிவிப்புகள்") },
      features.canViewFinancialReports && { key: "whatsapp/log", icon: History, label: t("Message Log", "செய்தி பதிவு") },
    ]);

    add("settings-menu", Settings, t("Settings", "அமைப்புகள்"), [
      can('inventory.templates') && { key: "templates", icon: Printer, label: t("Print Templates", "அச்சு டெம்ப்ளேட்") },
      isTenantAdmin && { key: "settings/business", icon: Building2, label: t("Shop Settings", "கடை அமைப்புகள்") },
      can('admin.shop_settings') && { key: "admin/shops", icon: Building2, label: t("Branches", "கிளைகள்") },
      can('admin.users') && { key: "admin/users", icon: Users, label: t("Users", "பயனர்கள்") },
      isTenantAdmin && { key: "billing", icon: BillingIcon, label: t("Billing & Plan", "பில்லிங் & திட்டம்") },
      isPlatformAdmin && { key: "platform", icon: ShieldCheck, label: t("Platform Console", "பிளாட்ஃபார்ம் கன்சோல்"), badge: "Platform" },
    ]);

    return groups;
  };

  const menuStructure = getFilteredMenuStructure();

  const pageTitles: Record<string, [string, string]> = {
    "/": ["Dashboard", "டாஷ்போர்டு"], "/pos": ["Point of Sale", "விற்பனை பில்லிங்"], "/individual-sale": ["Individual Sale Entry", "தனி விற்பனை பதிவு"], "/bulk-sale": ["Bulk Sale Entry", "மொத்த விற்பனை பதிவு"],
    "/collection": ["Collections", "வசூல்"],
    "/online-payment-collection": ["Online Payments", "ஆன்லைன் பணம்"],
    "/purchase-voucher": ["Purchase Voucher", "கொள்முதல் வௌச்சர்"],
    "/purchase-voucher-management": ["Purchase Vouchers", "கொள்முதல் வௌச்சர்கள்"],
    "/supplier-bill": ["Supplier Bill", "சப்ளையர் பில்"], "/supplier-bills-management": ["Purchase Bills", "கொள்முதல் பில்கள்"],
    "/supplier-payments": ["Supplier Payments", "சப்ளையர் கட்டணம்"], "/masters": ["Masters", "மாஸ்டர் தரவு"],
    "/reports": ["Reports", "அறிக்கைகள்"], "/expenses": ["Expenses", "செலவுகள்"], "/payment-links": ["Payment Links", "கட்டண இணைப்புகள்"], "/collection-calls": ["AI Call Reminders", "AI அழைப்பு நினைவூட்டல்"],
    "/admin/shops": ["Branches", "கிளைகள்"], "/admin/users": ["Users", "பயனர்கள்"],
    "/staff": ["Staff & Labour", "பணியாளர் & கூலி"], "/vehicles": ["Vehicles & Loads", "வாகனம் & லோடு"], "/stock": ["Stock / Inventory", "இருப்பு / சரக்கு"],
    "/templates": ["Print Templates", "அச்சு டெம்ப்ளேட்"],
    "/sales-bills-management": ["Sale Bills", "விற்பனை பில்கள்"],
    "/print-bills": ["Print Bills", "பில் அச்சிடு"],
    "/settings/whatsapp": ["WhatsApp", "வாட்ஸ்அப்"],
    "/whatsapp/connection": ["WhatsApp Connection", "WhatsApp இணைப்பு"],
    "/whatsapp/templates": ["WhatsApp Templates", "WhatsApp டெம்ப்ளேட்"],
    "/whatsapp/notifications": ["WhatsApp Notifications", "WhatsApp அறிவிப்புகள்"],
    "/whatsapp/log": ["WhatsApp Message Log", "WhatsApp செய்தி பதிவு"],
    "/onboarding": ["Getting Started", "தொடங்குங்கள்"], "/billing": ["Billing & Plan", "பில்லிங் & திட்டம்"],
    "/settings/business": ["Shop Settings", "கடை அமைப்புகள்"], "/platform": ["Platform Console", "பிளாட்ஃபார்ம் கன்சோல்"],
  };
  const titlePair = pageTitles[location] ?? ["SandhaiBook", "SandhaiBook"] as [string, string];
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
      <div className="px-3 py-2.5 border-b border-white/10 text-white flex-shrink-0" style={{ background: "#0B1F3A" }}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            {(shop?.logoUrl || tenant?.logoUrl) ? <img src={(shop?.logoUrl || tenant?.logoUrl) as string} alt="" className="h-9 w-9 shrink-0 rounded-lg bg-white object-contain p-0.5" /> : <BrandLogo className="h-9 w-9 shrink-0" />}
            <div className="min-w-0">
            <div className="text-[15px] font-bold leading-tight truncate" title={shopNames.primary}>
              {shopNames.primary}
            </div>
            <div className="truncate text-xs font-medium text-slate-300" title={shopNames.branch || undefined}>
              {shopNames.branch ? <>{shopNames.branch} <span className="text-slate-500">·</span> </> : null}
              <span className="uppercase tracking-wide text-teal-300">{isPlatformAdmin && !shop ? "SandhaiBook" : tradeName}</span>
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

      {/* Navigation Menu — min-h-0 is essential: without it this flex
          child refuses to shrink below content height and cannot scroll */}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <nav ref={navRef} aria-label="Main" onScroll={updateNavScrollHint}
          className="sidebar-nav-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
          style={{ WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain', touchAction: 'pan-y' }}>
          <div className="px-3 py-2 pb-4">
            {menuStructure.map((item) => renderMenuItem(item))}
          </div>
        </nav>
        {navCanScrollDown && (
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 flex h-10 items-end justify-center bg-gradient-to-t from-[#0B1F3A] via-[#0B1F3A]/85 to-transparent pb-1">
            <ChevronDown className="h-4 w-4 animate-bounce text-teal-300" />
          </div>
        )}
      </div>

      {/* Sidebar footer — compact single card (~104px): shop switcher +
          one user row. Language choices live in a popover above the
          footer so they never steal menu height. */}
      <div className="relative shrink-0 border-t border-white/10 p-2">
        {langOpen && (
          <div className="absolute inset-x-2 bottom-[calc(100%+6px)] z-50 space-y-2 rounded-xl border border-white/15 bg-[#10294D] p-2.5 shadow-2xl shadow-black/50">
            <div className="flex items-center gap-2">
              <span className="flex w-20 shrink-0 items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                <Smartphone className="h-3.5 w-3.5 shrink-0" />{t("App", "ஆப்")}
              </span>
              <LanguageToggle dark />
            </div>
            <div className="flex items-center gap-2">
              <span className="flex w-20 shrink-0 items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                <Printer className="h-3.5 w-3.5 shrink-0" />{t("Print / PDF", "அச்சு / PDF")}
              </span>
              <PrintLanguageSelector dark compact />
            </div>
          </div>
        )}
        <div className="space-y-1.5 rounded-xl border border-white/10 bg-white/[0.04] p-2">
          <div className="[&>div]:py-0 [&_button]:h-8"><ShopContextSelector dark /></div>
          <div className="flex items-center gap-2 px-0.5">
            <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-500/20 text-xs font-bold uppercase text-teal-200">
              {(user?.username ?? "?").slice(0, 2)}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-semibold leading-tight text-white">{user?.username}</div>
              <div className="truncate text-[11px] leading-tight text-slate-400">
                {roleInfo ? t(roleInfo.label, roleInfo.labelTamil) : user?.role}
              </div>
            </div>
            <button type="button" onClick={() => setLangOpen(v => !v)} aria-expanded={langOpen}
              aria-label={t("Language", "மொழி")} title={`${t("App", "ஆப்")}: ${language === "ta" ? "தமிழ்" : "EN"} · ${t("Print / PDF", "அச்சு / PDF")}: ${printLang === "ta" ? "தமிழ்" : "EN"}`}
              className={`flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-xs font-semibold transition-colors ${langOpen ? "border-teal-400/50 bg-teal-500/20 text-teal-100" : "border-white/10 text-slate-300 hover:bg-white/10 hover:text-white"}`}>
              <Globe className="h-3.5 w-3.5" />
              {language === "ta" ? "தமிழ்" : "EN"}
              <ChevronDown className={`h-3 w-3 transition-transform ${langOpen ? "rotate-180" : ""}`} />
            </button>
            <button type="button" onClick={() => logoutMutation.mutate()}
              aria-label={t("Logout", "வெளியேறு")} title={t("Logout", "வெளியேறு")}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 text-slate-300 transition-colors hover:border-red-400/40 hover:bg-red-500/10 hover:text-red-200">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </>
  );

  const renderMenuItem = (item: MenuItem) => {
    const Icon = item.icon;
    const isOpen = openMenus.includes(item.key);
    const hasChildren = item.children && item.children.length > 0;
    const current = location + (typeof window !== 'undefined' ? window.location.search : '');
    const isActive = current === `/${item.key}` || currentPage === item.key;
    const childActive = hasChildren && item.children!.some(c => current === `/${c.key}` || currentPage === c.key);
    const accent = GROUP_ACCENT[item.key] ?? "bg-teal-400/15 text-teal-300";

    // Dashboard: single distinct top item
    if (!hasChildren) {
      return (
        <Link key={item.key} href={`/${item.key}`}
          onClick={(e) => { e.preventDefault(); setSidebarOpen(false); requestAnimationFrame(() => setLocation(`/${item.key}`)); }}
          aria-current={isActive ? "page" : undefined}
          className={`mobile-nav-item mb-0.5 flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors ${
            isActive ? 'border-teal-400/40 bg-teal-500/20 text-white' : 'border-white/10 bg-white/[0.04] text-slate-100 hover:bg-white/10'}`}
          style={{ touchAction: 'manipulation' }}>
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-teal-400/20 text-teal-300"><Icon className="h-[18px] w-[18px]" /></span>
          <span className="truncate text-[15px] font-bold">{item.label}</span>
          {isActive && <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-teal-300" />}
        </Link>
      );
    }

    return (
      <div key={item.key} className="mt-2 border-t border-white/[0.08] pt-2 first:mt-1">
        {/* Group header — clearly a heading, not a page */}
        <button onClick={() => toggleMenu(item.key)} aria-expanded={isOpen}
          className={`group flex w-full items-center gap-2.5 rounded-lg px-2 py-1 text-left transition-colors hover:bg-white/[0.06] ${isOpen || childActive ? '' : 'opacity-90'}`}
          style={{ touchAction: 'manipulation' }}>
          <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${accent}`}><Icon className="h-4 w-4" /></span>
          <span className={`min-w-0 flex-1 truncate text-[12.5px] font-extrabold uppercase tracking-[0.12em] ${isOpen || childActive ? 'text-white' : 'text-slate-300 group-hover:text-white'}`}>{item.label}</span>
          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-all duration-300 ${isOpen ? 'rotate-180 bg-white/15 text-white' : 'bg-white/[0.06] text-slate-400'}`}>
            <ChevronDown className="h-4 w-4" />
          </span>
        </button>

        {/* Sub-items — indented, guide line, quieter than header */}
        <div className={`grid transition-[grid-template-rows] duration-300 ease-in-out ${isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
          <div className="overflow-hidden">
            <div className="ml-[25px] mt-1 space-y-0.5 border-l border-white/[0.14] pl-3 pb-0.5">
              {item.children?.map((child) => {
                const active = current === `/${child.key}` || currentPage === child.key;
                return (
                  <Link key={`${child.key}-${child.label}`} href={`/${child.key}`}
                    aria-disabled={child.disabled || undefined} aria-current={active ? "page" : undefined} data-nav-active={active || undefined}
                    onClick={(e) => { e.preventDefault(); if (child.disabled) return; setSidebarOpen(false); requestAnimationFrame(() => setLocation(`/${child.key}`)); }}
                    className={`mobile-nav-item relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                      child.disabled ? 'cursor-not-allowed text-slate-600' :
                      active ? 'bg-teal-600 font-semibold text-white shadow-md shadow-teal-950/40' : 'font-normal text-slate-400 hover:bg-white/[0.07] hover:text-slate-100'}`}
                    style={{ touchAction: 'manipulation' }}>
                    {active && <span className="absolute -left-[13px] top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-teal-300" aria-hidden />}
                    <child.icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-slate-500'}`} />
                    <span className="truncate text-[13.5px] leading-snug">{child.label}</span>
                    {child.badge && <span className="ml-auto shrink-0 rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-300">{child.badge}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  };


  return (
    <div className="flex h-dvh max-h-dvh overflow-hidden bg-background">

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
          fixed inset-y-0 left-0 z-50 flex h-dvh max-h-dvh min-h-0 w-[min(320px,88vw)] flex-col overflow-hidden shadow-lg transition-[transform,visibility] duration-300 ease-in-out
          ${sidebarOpen ? 'visible translate-x-0' : 'invisible pointer-events-none -translate-x-full'}
        `} style={{ background: "#0B1F3A", paddingBottom: 'env(safe-area-inset-bottom)' }}>
          {renderSidebarContent(true)}
        </aside>
      )}

      {/* Desktop/Tablet Sidebar - Only render on tablet/desktop */}
      {!isMobile && (
        <aside className="no-print flex h-dvh max-h-dvh min-h-0 w-72 shrink-0 flex-col overflow-hidden shadow-lg" style={{ background: "#0B1F3A" }}>
          {renderSidebarContent(false)}
        </aside>
      )}

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-h-0 min-w-0 max-h-dvh overflow-hidden">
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
                <div className="truncate text-xs text-gray-500 lg:hidden">
                  <span className="font-semibold text-slate-700">{shopNames.primary}</span>
                  {shopNames.branch ? <span> · {shopNames.branch}</span> : null}
                </div>
              </div>
            </div>

            {/* Desktop/Tablet Header Controls */}
            <div className="hidden lg:flex items-center space-x-4">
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

              <InstallAppButton />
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
            <div className="flex shrink-0 items-center lg:hidden">
              <Button variant="ghost" size="sm" aria-label={t("Logout", "வெளியேறு")}
                onClick={() => logoutMutation.mutate()}
                className="h-11 w-11 p-0 text-red-600 hover:text-red-700">
                <LogOut className="h-5 w-5" />
              </Button>
            </div>
          </div>
        </header>

        <PlatformShopBanner />
        <SubscriptionBanner />
        <AnnouncementBanner />
        {(user as any)?.mustChangePassword && (
          <div className="flex flex-wrap items-center gap-2 bg-amber-100 px-4 py-2 text-sm text-amber-900">
            <span>{t("Please change your temporary password.", "தற்காலிக கடவுச்சொல்லை மாற்றவும்.")}</span>
            <Button size="sm" onClick={async () => {
              const pw = prompt(t("New password (at least 8 characters)", "புதிய கடவுச்சொல் (குறைந்தது 8 எழுத்துகள்)"));
              if (!pw) return;
              const passwordError = validatePassword(pw);
              if (passwordError) { alert(t(passwordError, "கடவுச்சொல் குறைந்தது 8 எழுத்துகள் இருக்க வேண்டும்.")); return; }
              const res = await fetch(`/api/users/${(user as any).id}`, { method: "PATCH", credentials: "include",
                headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
              if (res.ok) window.location.reload();
              else {
                const body = await res.json().catch(() => null);
                alert(body?.message || body?.error || t("Could not change password. Please try again.", "கடவுச்சொல்லை மாற்ற முடியவில்லை. மீண்டும் முயற்சிக்கவும்."));
              }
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
            <div className={isMobile ? "pb-[calc(84px+env(safe-area-inset-bottom))]" : ""}><AppFooter /></div>
          </div>
        </div>
      </main>

      {/* Mobile bottom navigation: Dashboard, POS, Collection, Reports, More */}
      {isMobile && (
        <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(11,31,58,0.12)] lg:hidden">
          {(isPlatformAdmin && !user?.selectedShopId
            ? [
                { key: "platform", icon: ShieldCheck, label: t("Platform", "பிளாட்ஃபார்ம்") },
                { key: "admin/shops", icon: Building2, label: t("Branches", "கிளைகள்") },
                { key: "admin/users", icon: Users, label: t("Users", "பயனர்கள்") },
                { key: "reports", icon: BarChart3, label: t("Reports", "அறிக்கை") },
              ]
            : [
                { key: "", icon: Home, label: t("Dashboard", "டாஷ்போர்டு") },
                { key: "pos", icon: ScanBarcode, label: "POS" },
                { key: "collection", icon: Banknote, label: t("Collection", "வசூல்") },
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
          <button type="button" onClick={() => setSidebarOpen(true)} aria-label={t("More", "மேலும்")}
            data-testid="button-more-menu"
            className="flex min-h-[60px] min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 py-1.5 text-[11px] font-semibold leading-tight text-slate-500">
            <LayoutGrid className="h-5 w-5 shrink-0" />
            <span className="max-w-full truncate">{t("More", "மேலும்")}</span>
          </button>
        </nav>
      )}
    </div>
  );
}