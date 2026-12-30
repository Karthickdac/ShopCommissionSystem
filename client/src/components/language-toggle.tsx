import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/language-context";

export function LanguageToggle({ dark = false }: { dark?: boolean } = {}) {
  const { language, setLanguage } = useLanguage();
  const base = dark ? "h-9 min-h-[36px] rounded-md px-2.5 py-1 text-[13px] font-semibold" : "h-11 min-h-[44px] rounded-md px-2.5 py-1 text-sm font-semibold sm:px-3";
  return (
    <div className={`flex items-center rounded-lg p-0.5 ${dark ? "flex-1 border border-white/10 bg-white/[0.06]" : "shrink-0 bg-slate-100"}`} role="group" aria-label="Language / மொழி">
      <Button variant={language === "en" ? "default" : "ghost"} size="sm"
        onClick={() => setLanguage("en")} aria-pressed={language === "en"}
        className={`${base} ${dark ? "flex-1" : ""} ${language === "en" ? "bg-teal-600 text-white hover:bg-teal-600" : dark ? "text-slate-300 hover:bg-white/10 hover:text-white" : "text-slate-700 hover:bg-white hover:text-slate-900"}`}>
        EN
      </Button>
      <Button variant={language === "ta" ? "default" : "ghost"} size="sm"
        onClick={() => setLanguage("ta")} aria-pressed={language === "ta"}
        className={`${base} ${dark ? "flex-1" : ""} ${language === "ta" ? "bg-teal-600 text-white hover:bg-teal-600" : dark ? "text-slate-300 hover:bg-white/10 hover:text-white" : "text-slate-700 hover:bg-white hover:text-slate-900"}`}>
        தமிழ்
      </Button>
    </div>
  );
}
