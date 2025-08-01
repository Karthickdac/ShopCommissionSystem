import { useLanguage } from "@/lib/language-context";

export function AppFooter() {
  const { t } = useLanguage();

  return (
    <footer className="app-footer bg-white border-t border-gray-200 mt-auto">
      <div className="px-4 py-3">
        <div className="flex flex-col sm:flex-row justify-between items-center text-sm text-gray-600 space-y-2 sm:space-y-0">
          <div className="flex items-center space-x-4">
            <span className="font-medium text-blue-600">
              🐟 KMM FISH TRADERS
            </span>
            <span className="hidden sm:inline">|</span>
            <span className="text-xs">
              {t("Fish Trading Management System", "மீன் வர்த்தக மேலாண்மை அமைப்பு")}
            </span>
          </div>
          
          <div className="flex items-center space-x-4 text-xs">
            <span>
              📞 {t("Contact", "தொடர்பு")}: 7010923391
            </span>
            <span className="hidden sm:inline">|</span>
            <span>
              © 2025 KMM Fish Traders
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}