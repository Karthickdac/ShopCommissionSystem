import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/lib/language-context";
import { Button } from "@/components/ui/button";
import { LanguageToggle } from "@/components/language-toggle";
import { POSSection } from "@/components/pos-section";
import { MastersSection } from "@/components/masters-section";
import { PurchaseSection } from "@/components/purchase-section";
import { CollectionSection } from "@/components/collection-section";
import { ReportsSection } from "@/components/reports-section";
import { VoicePOS } from "@/components/voice-pos";
import { OCRSalesEntry } from "@/components/ocr-sales-entry";
import { OCRPurchaseEntry } from "@/components/ocr-purchase-entry";
import { 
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
  ChevronDown,
  ChevronRight,
  Settings,
  Menu,
  X
} from "lucide-react";
import { Link } from "wouter";

type Section = "pos" | "masters" | "purchase" | "sales" | "collection" | "reports" | "voice" | "ocr" | "ocr-purchase" | "shop-management";

interface MenuItem {
  key: string;
  icon: any;
  label: string;
  children?: MenuItem[];
}

export default function HomePage() {
  const { user, logoutMutation } = useAuth();
  const { t, language } = useLanguage();
  const [activeSection, setActiveSection] = useState<Section>("pos");
  const [openMenus, setOpenMenus] = useState<string[]>(["sales"]); // Default open the sales menu
  const [sidebarOpen, setSidebarOpen] = useState(() => typeof window !== "undefined" && window.innerWidth >= 1024);

  const menuStructure: MenuItem[] = [
    {
      key: "sales",
      icon: Receipt,
      label: t("Sales", "விற்பனை"),
      children: [
        { key: "pos", icon: ScanBarcode, label: t("POS Sale", "பில்லிங்") },
        { key: "voice", icon: Mic, label: t("Voice POS", "குரல் பில்லிங்") },
        { key: "ocr", icon: FileImage, label: t("OCR Sales", "OCR விற்பனை") },
      ]
    },
    {
      key: "inventory",
      icon: ShoppingCart,
      label: t("Inventory", "சரக்கு"),
      children: [
        { key: "purchase", icon: ShoppingCart, label: t("Purchase", "கொள்முதல்") },
        { key: "ocr-purchase", icon: FileImage, label: t("OCR Purchase", "OCR கொள்முதல்") },
        { key: "masters", icon: Database, label: t("Masters", "மாஸ்டர்ஸ்") },
      ]
    },
    {
      key: "finance",
      icon: Banknote,
      label: t("Finance", "நிதி"),
      children: [
        { key: "collection", icon: Banknote, label: t("Collection", "வசூல்") },
        { key: "reports", icon: BarChart3, label: t("Reports", "அறிக்கைகள்") },
      ]
    },
    ...(user?.role === 'admin' ? [{
      key: "admin",
      icon: Settings,
      label: t("Administration", "நிர்வாகம்"),
      children: [
        { key: "shop-management", icon: Database, label: t("Shop Management", "கடை மேலாண்மை") },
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

  const renderSection = () => {
    switch (activeSection) {
      case "pos":
        return <POSSection />;
      case "voice":
        return <VoicePOS />;
      case "ocr":
        return <OCRSalesEntry />;
      case "ocr-purchase":
        return <OCRPurchaseEntry />;
      case "masters":
        return <MastersSection type="customers" />;
      case "purchase":
        window.location.href = "/purchase";
        return null;
      case "collection":
        return <CollectionSection />;
      case "reports":
        return <ReportsSection />;
      case "shop-management":
        window.location.href = "/admin/shops";
        return null;
      default:
        return <POSSection />;
    }
  };

  const renderMenuItem = (item: MenuItem, level: number = 0) => {
    const Icon = item.icon;
    const isOpen = openMenus.includes(item.key);
    const hasChildren = item.children && item.children.length > 0;
    const isActive = activeSection === item.key;

    return (
      <div key={item.key}>
        <button
          onClick={() => {
            if (hasChildren) {
              toggleMenu(item.key);
            } else {
              setActiveSection(item.key as Section);
            }
          }}
          className={`w-full flex items-center justify-between px-4 py-3 text-left hover:bg-gray-50 transition-colors ${
            isActive ? 'bg-blue-50 text-blue-600 border-r-2 border-blue-600' : 'text-gray-700'
          } ${level > 0 ? 'pl-8' : ''}`}
        >
          <div className="flex items-center space-x-3">
            <Icon className="h-5 w-5" />
            <span className="font-medium">{item.label}</span>
          </div>
          {hasChildren && (
            isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />
          )}
        </button>
        
        {hasChildren && isOpen && (
          <div className="bg-gray-50">
            {item.children?.map((child) => (
              <button
                key={child.key}
                onClick={() => setActiveSection(child.key as Section)}
                className={`w-full flex items-center space-x-3 px-12 py-2 text-left hover:bg-gray-100 transition-colors ${
                  activeSection === child.key ? 'bg-blue-100 text-blue-600' : 'text-gray-600'
                }`}
              >
                <child.icon className="h-4 w-4" />
                <span>{child.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex min-h-dvh bg-gray-50">
      {/* Sidebar Backdrop for mobile */}
      {sidebarOpen && (
        <div 
          className="fixed inset-0 bg-black bg-opacity-50 lg:hidden z-20"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      
      {/* Sidebar */}
      <aside className={`${
        sidebarOpen ? 'translate-x-0' : '-translate-x-full'
      } fixed h-dvh w-[min(288px,88vw)] lg:relative lg:h-auto lg:translate-x-0 bg-white shadow-lg border-r no-print flex flex-col z-30 transition-transform duration-300 ease-in-out`}>
        {/* Header */}
        <div className="p-4 border-b flex items-center justify-between">
          <div>
            <div className="text-xl font-bold text-blue-600">
              {t("Fish Market PRO", "Fish Market PRO")}
            </div>
            <div className="text-sm text-gray-600 mt-1">
              {t("Fish Market PRO", "Fish Market PRO")}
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

        {/* Navigation Menu */}
        <nav className="flex-1 overflow-y-auto">
          <div className="py-4">
            {menuStructure.map((item) => renderMenuItem(item))}
          </div>
        </nav>

        {/* Additional Links */}
        <div className="border-t p-4 space-y-2">
          <Link href="/print-bills" className="flex items-center space-x-3 px-4 py-2 text-gray-600 hover:bg-gray-50 rounded-lg transition-colors">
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
      </aside>

      {/* Main Content */}
      <main className={`flex-1 overflow-auto transition-all duration-300 ${!sidebarOpen ? 'lg:ml-0' : ''}`}>
        {/* Top Bar */}
        <header className="no-print border-b bg-white px-3 py-3 shadow-sm sm:px-6 sm:py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSidebarOpen(!sidebarOpen)}
                className="lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSidebarOpen(!sidebarOpen)}
                className="hidden lg:flex"
              >
                <Menu className="h-5 w-5" />
              </Button>
              <h1 className="truncate text-xl font-bold text-gray-900 sm:text-2xl">
                {menuStructure.flatMap(menu => menu.children || [menu])
                  .find(item => item.key === activeSection)?.label || t("Dashboard", "டாஷ்போர்டு")}
              </h1>
            </div>
            <div className="flex items-center space-x-4">
              <div className="text-sm text-gray-600">
                {new Date().toLocaleDateString(language === "ta" ? "ta-IN" : "en-US")}
              </div>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <div className="p-6">
          {renderSection()}
        </div>
      </main>
    </div>
  );
}