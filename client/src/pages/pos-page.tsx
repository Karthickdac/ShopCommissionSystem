import { POSSection } from "@/components/pos-section";
import { Button } from "@/components/ui/button";
import { LanguageToggle } from "@/components/language-toggle";
import { ArrowLeft } from "lucide-react";
import { useLocation } from "wouter";
import { useLanguage } from "@/lib/language-context";

export default function POSPage() {
  const [, setLocation] = useLocation();
  const { t } = useLanguage();
  // Legacy Individual/Bulk/Voice/OCR sale entries now land here: POS is the single sale entry.
  const mode = new URLSearchParams(window.location.search).get("mode");

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-background">
      <div className="z-10 flex shrink-0 items-center justify-between gap-2 px-3 py-2 text-white shadow-md sm:px-4"
        style={{ background: "#0B1F3A" }}>
        <Button variant="ghost" onClick={() => setLocation("/")}
          className="touch-48 gap-2 text-white hover:bg-white/10 hover:text-white" data-testid="button-back">
          <ArrowLeft className="h-5 w-5" />
          {t("Dashboard", "டாஷ்போர்டு")}
        </Button>
        <div className="flex items-center gap-2">
          <span className="hidden text-sm font-bold tracking-wide sm:inline">Commission Market PRO · POS</span>
          <LanguageToggle />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2 sm:p-4">
        {mode && (
          <div className="mb-2 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-sm font-medium text-teal-900" role="status">
            {t("All sale entry is now in POS — add items and save the bill here.", "அனைத்து விற்பனை நுழைவும் இப்போது POS-இல் — பொருட்களைச் சேர்த்து பில்லை இங்கே சேமிக்கவும்.")}
          </div>
        )}
        <POSSection />
      </div>
    </div>
  );
}
