import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/language-context";

export function LanguageToggle() {
  const { language, setLanguage } = useLanguage();
  const base = "h-11 min-h-[44px] rounded-md px-2.5 py-1 text-sm font-semibold sm:px-3";
  return (
    <div className="flex shrink-0 items-center rounded-lg bg-slate-100 p-0.5" role="group" aria-label="Language / மொழி">
      <Button variant={language === "en" ? "default" : "ghost"} size="sm"
        onClick={() => setLanguage("en")} aria-pressed={language === "en"}
        className={`${base} ${language === "en" ? "bg-teal-600 text-white hover:bg-teal-600" : "text-slate-700 hover:bg-white hover:text-slate-900"}`}>
        EN
      </Button>
      <Button variant={language === "ta" ? "default" : "ghost"} size="sm"
        onClick={() => setLanguage("ta")} aria-pressed={language === "ta"}
        className={`${base} ${language === "ta" ? "bg-teal-600 text-white hover:bg-teal-600" : "text-slate-700 hover:bg-white hover:text-slate-900"}`}>
        தமிழ்
      </Button>
    </div>
  );
}
