import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { useLanguage } from "@/lib/language-context";
import {
  currentPrintLang, setPrintLang, PRINT_LANG_EVENT, type PrintChoiceLang,
} from "@/utils/document-print";

/**
 * Explicit per-document print/PDF language choice: English or தமிழ்.
 * Defaults to the app EN/தமிழ் toggle; the last choice is remembered
 * per user (localStorage) and used by every print/PDF entry point.
 * WhatsApp bills stay bilingual and are not affected.
 */
export function PrintLanguageSelector({ compact = false, dark = false }: { compact?: boolean; dark?: boolean }) {
  const { t } = useLanguage();
  const [lang, setLang] = useState<PrintChoiceLang>(() => currentPrintLang());
  useEffect(() => {
    const sync = () => setLang(currentPrintLang());
    window.addEventListener(PRINT_LANG_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(PRINT_LANG_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const choose = (next: PrintChoiceLang) => { setPrintLang(next); setLang(next); };
  const base = "min-h-[40px] px-3 text-sm font-semibold transition-colors";
  const active = "bg-teal-600 text-white";
  const idle = dark ? "bg-white/10 text-slate-200 hover:bg-white/20" : "bg-white text-slate-700 hover:bg-slate-100";
  return (
    <div className="flex items-center gap-2" role="group"
      aria-label={t("Print / PDF language", "அச்சு / PDF மொழி")}>
      {!compact && (
        <span className={`flex items-center gap-1 text-xs font-semibold ${dark ? "text-slate-300" : "text-slate-600"}`}>
          <Printer className="h-4 w-4" />
          {t("Print / PDF", "அச்சு / PDF")}
        </span>
      )}
      <div className={`flex overflow-hidden rounded-lg border ${dark ? "border-white/20" : "border-slate-300"}`}>
        <button type="button" aria-pressed={lang === "en"} onClick={() => choose("en")}
          className={`${base} ${lang === "en" ? active : idle}`}>English</button>
        <button type="button" aria-pressed={lang === "ta"} onClick={() => choose("ta")}
          className={`${base} ${lang === "ta" ? active : idle}`}>தமிழ்</button>
      </div>
    </div>
  );
}

/** Re-renders when the print/PDF language choice changes. */
export function usePrintLang(): PrintChoiceLang {
  const [lang, setLang] = useState<PrintChoiceLang>(() => currentPrintLang());
  useEffect(() => {
    const sync = () => setLang(currentPrintLang());
    window.addEventListener(PRINT_LANG_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener(PRINT_LANG_EVENT, sync); window.removeEventListener("storage", sync); };
  }, []);
  return lang;
}
