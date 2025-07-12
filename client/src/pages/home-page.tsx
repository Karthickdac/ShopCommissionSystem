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
  FileImage
} from "lucide-react";
import { Link } from "wouter";

type Section = "pos" | "masters" | "purchase" | "sales" | "collection" | "reports" | "voice" | "ocr";

export default function HomePage() {
  const { user, logoutMutation } = useAuth();
  const { t } = useLanguage();
  const [activeSection, setActiveSection] = useState<Section>("pos");

  const navItems = [
    { key: "pos", icon: ScanBarcode, label: t("POS Sale", "பில்லிங்") },
    { key: "voice", icon: Mic, label: t("Voice POS", "குரல் பில்லிங்") },
    { key: "ocr", icon: FileImage, label: t("OCR Sales", "OCR விற்பனை") },
    { key: "masters", icon: Database, label: t("Masters", "மாஸ்டர்ஸ்") },
    { key: "purchase", icon: ShoppingCart, label: t("Purchase", "கொள்முதல்") },
    { key: "sales", icon: Receipt, label: t("Sales", "விற்பனை") },
    { key: "collection", icon: Banknote, label: t("Collection", "வசூல்") },
    { key: "reports", icon: BarChart3, label: t("Reports", "அறிக்கைகள்") },
  ];

  const additionalLinks = [
    { path: "/print-bills", icon: Printer, label: t("Print Bills", "பில் அச்சிடு") },
    { path: "/reports", icon: BarChart3, label: t("Reports Center", "அறிக்கைகள் மையம்") },
    ...(user?.role === "admin" ? [
      { path: "/admin/shops", icon: Database, label: t("Shop Management", "கடை மேலாண்மை") }
    ] : []),
  ];

  const renderSection = () => {
    switch (activeSection) {
      case "pos":
        return <POSSection />;
      case "voice":
        return <VoicePOS />;
      case "ocr":
        return <OCRSalesEntry />;
      case "masters":
        return <MastersSection />;
      case "purchase":
        return <PurchaseSection />;
      case "collection":
        return <CollectionSection />;
      case "reports":
        return <ReportsSection />;
      default:
        return <POSSection />;
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white shadow-md border-b no-print">
        <div className="container mx-auto px-4">
          <div className="flex items-center justify-between py-4">
            <div className="flex items-center space-x-4">
              <div className="text-2xl font-bold text-blue-600">
                {t("KMM Fish Trading", "கே.எம்.எம் மீன் வியாபாரம்")}
              </div>
              <div className="text-sm text-gray-600">
                {t("Union: Meenakshi Traders", "சங்கம்: மீனாட்சி வியாபாரிகள்")}
              </div>
            </div>
            <div className="flex items-center space-x-4">
              <LanguageToggle />
              <div className="flex items-center space-x-2">
                <User className="h-5 w-5 text-gray-400" />
                <span className="text-sm font-medium">
                  {user?.username} ({t(user?.role || "user", user?.role || "பயனர்")})
                </span>
              </div>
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
        </div>
      </header>

      {/* Navigation */}
      <nav className="bg-blue-600 text-white no-print">
        <div className="container mx-auto px-4">
          <div className="flex items-center space-x-8 py-3 overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  onClick={() => setActiveSection(item.key as Section)}
                  className={`nav-link ${
                    activeSection === item.key ? "bg-blue-700" : ""
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
            
            {additionalLinks.map((link) => {
              const Icon = link.icon;
              return (
                <Link key={link.path} href={link.path}>
                  <button className="nav-link hover:bg-blue-700">
                    <Icon className="h-5 w-5" />
                    <span>{link.label}</span>
                  </button>
                </Link>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="container mx-auto px-4 py-6">
        {renderSection()}
      </main>
    </div>
  );
}
