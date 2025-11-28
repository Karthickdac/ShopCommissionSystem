import { useLanguage } from "@/lib/language-context";
import { useShop } from "@/hooks/use-shop";

export function AppFooter() {
  const { t } = useLanguage();
  const { shop } = useShop();

  const getFirstPhone = () => {
    if (!shop?.phone) return "Contact";
    if (typeof shop.phone === 'string') {
      return shop.phone.split(',')[0]?.trim() || "Contact";
    }
    return Array.isArray(shop.phone) ? shop.phone[0] : "Contact";
  };

  return (
    <footer className="app-footer bg-white border-t border-gray-200 mt-auto">
      <div className="px-4 py-3">
        <div className="flex flex-col sm:flex-row justify-between items-center text-sm text-gray-600 space-y-2 sm:space-y-0">
          <div className="flex items-center space-x-4">
            <span className="font-medium text-blue-600">
              🐟 {shop?.name || "Fish Trading"}
            </span>
            <span className="hidden sm:inline">|</span>
            <span className="text-xs">
              {t("Fish Trading Management System", "மீன் வர்த்தக மேலாண்மை அமைப்பு")}
            </span>
          </div>
          
          <div className="flex items-center space-x-4 text-xs">
            <span>
              📞 {t("Contact", "தொடர்பு")}: {getFirstPhone()}
            </span>
            <span className="hidden sm:inline">|</span>
            <span>
              © 2025 {shop?.name || "Fish Trading"}
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}