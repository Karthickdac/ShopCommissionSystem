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

interface MenuItem {
  key: string;
  icon: any;
  label: string;
  children?: MenuItem[];
}

interface MobileSidebarLayoutProps {
  children: React.ReactNode;
  currentPage?: string;
}

export function MobileSidebarLayout({ children, currentPage }: MobileSidebarLayoutProps) {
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
        posChildren.push({ key: "ocr-sales", icon: FileImage, label: t("Bill Scan", "பில் ஸ்கேன்") });
      }
      if (can('sales.combined_sales')) {
        posChildren.push({ key: "combined-sales", icon: ShoppingCart, label: t("Bulk Entry", "மொத்த நுழைவு") });
      }

      menuItems.push({
        key: "pos",
        icon: ScanBarcode,
        label: t("Point of Sale", "விற்பனை புள்ளி"),
        children: posChildren
      });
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

  const renderMenuItem = (item: MenuItem) => {
    const Icon = item.icon;
    const isOpen = openMenus.includes(item.key);
    const hasChildren = item.children && item.children.length > 0;
    const isActive = location === `/${item.key}` || currentPage === item.key;

    return (
      <div key={item.key} className="mb-1">
        {hasChildren ? (
          <button
            onClick={() => toggleMenu(item.key)}
            className={`w-full flex items-center justify-between px-3 py-3 text-left hover:bg-gray-50 transition-colors rounded-lg ${
              isActive ? 'bg-blue-50 text-blue-600' : 'text-gray-700'
            }`}
          >
            <div className="flex items-center space-x-3">
              <Icon className="h-5 w-5" />
              <span className="font-medium text-sm">{item.label}</span>
            </div>
            {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </button>
        ) : (
          <Link href={`/${item.key}`}>
            <button
              onClick={() => setSidebarOpen(false)}
              className={`w-full flex items-center space-x-3 px-3 py-3 text-left hover:bg-gray-50 transition-colors rounded-lg ${
                isActive ? 'bg-blue-50 text-blue-600' : 'text-gray-700'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="font-medium text-sm">{item.label}</span>
            </button>
          </Link>
        )}
        
        {hasChildren && isOpen && (
          <div className="mt-1 ml-4 space-y-1">
            {item.children?.map((child) => (
              <Link key={child.key} href={`/${child.key}`}>
                <button
                  onClick={() => setSidebarOpen(false)}
                  className={`w-full flex items-center space-x-3 px-3 py-2 text-left hover:bg-gray-50 transition-colors rounded-lg ${
                    location === `/${child.key}` || currentPage === child.key ? 'bg-blue-100 text-blue-600' : 'text-gray-600'
                  }`}
                >
                  <child.icon className="h-4 w-4" />
                  <span className="text-sm">{child.label}</span>
                </button>
              </Link>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Mobile backdrop when sidebar is open */}
      {sidebarOpen && (
        <div 
          className="fixed inset-0 bg-black bg-opacity-50 z-40"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside className={`
        fixed inset-y-0 left-0 z-50
        w-80 bg-white shadow-xl transform transition-transform duration-300 ease-in-out
        ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}
        flex flex-col
      `}>
        {/* Sidebar Header */}
        <div className="flex items-center justify-between p-4 border-b">
          <div>
            <div className="text-lg font-bold text-blue-600">
              {t("KMM Fish Trading", "கே.எம்.எம் மீன் வியாபாரம்")}
            </div>
            <div className="text-sm text-gray-600">
              {t("Fish Trading System", "மீன் வியாபார அமைப்பு")}
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSidebarOpen(false)}
            className="p-2"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>

        {/* Navigation Menu */}
        <nav className="flex-1 overflow-y-auto p-4">
          {menuStructure.map((item) => renderMenuItem(item))}
        </nav>

        {/* Sidebar Footer */}
        <div className="border-t p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center space-x-2">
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
          </div>
          
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <ThemeSelector />
              <LanguageToggle />
            </div>
            
            <Button
              variant="outline"
              size="sm"
              onClick={() => logoutMutation.mutate()}
              className="text-red-600 hover:text-red-700"
            >
              <LogOut className="h-4 w-4 mr-2" />
              {t("Logout", "வெளியேறு")}
            </Button>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1">
        {/* Mobile header */}
        <header className="bg-white border-b px-4 py-3 sticky top-0 z-30">
          <div className="flex items-center justify-between">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSidebarOpen(true)}
              className="p-2"
            >
              <Menu className="h-5 w-5" />
            </Button>
            
            <div className="text-lg font-semibold text-gray-900 truncate">
              {currentPage ? t(currentPage, currentPage) : t("Dashboard", "டாஷ்போர்டு")}
            </div>

            <div className="flex items-center space-x-2">
              <div className="text-xs text-gray-600">
                {user?.username}
              </div>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="p-4 flex-1 overflow-auto main-content">
          <div className="h-full scrollable-content">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}