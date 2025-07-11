import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/language-context";

export function LanguageToggle() {
  const { language, setLanguage } = useLanguage();

  return (
    <div className="flex items-center bg-gray-100 rounded-lg p-1">
      <Button
        variant={language === "en" ? "default" : "ghost"}
        size="sm"
        onClick={() => setLanguage("en")}
        className="px-3 py-1 text-sm font-medium"
      >
        EN
      </Button>
      <Button
        variant={language === "ta" ? "default" : "ghost"}
        size="sm"
        onClick={() => setLanguage("ta")}
        className="px-3 py-1 text-sm font-medium"
      >
        தமிழ்
      </Button>
    </div>
  );
}
