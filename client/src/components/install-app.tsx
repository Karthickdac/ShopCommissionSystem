import { useEffect, useState } from "react";
import { Download, Share, SquarePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { useLanguage } from "@/lib/language-context";
import {
  canPromptInstall, isIos, isStandalone, promptInstall, subscribeInstall,
} from "@/lib/pwa-install";

function useInstallState() {
  const [, force] = useState(0);
  useEffect(() => subscribeInstall(() => force((n) => n + 1)), []);
  return { canPrompt: canPromptInstall(), standalone: isStandalone(), ios: isIos() };
}

function InstallHelpDialog({ open, onClose, ios }: { open: boolean; onClose: () => void; ios: boolean }) {
  const { t } = useLanguage();
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("Install SandhaiBook app", "SandhaiBook ஆப் நிறுவவும்")}</DialogTitle>
          <DialogDescription>
            {ios
              ? t("On iPhone/iPad, add SandhaiBook to your Home Screen:", "iPhone/iPad-இல் SandhaiBook-ஐ Home Screen-இல் சேர்க்கவும்:")
              : t("Install SandhaiBook from your browser menu:", "உங்கள் browser menu-வில் இருந்து SandhaiBook நிறுவவும்:")}
          </DialogDescription>
        </DialogHeader>
        {ios ? (
          <ol className="space-y-3 text-sm">
            <li className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700"><Share className="h-5 w-5" /></span>
              {t("Tap the Share button in Safari", "Safari-இல் Share பொத்தானைத் தட்டவும்")}
            </li>
            <li className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700"><SquarePlus className="h-5 w-5" /></span>
              {t("Choose “Add to Home Screen”, then Add", "“Add to Home Screen” தேர்ந்து Add தட்டவும்")}
            </li>
          </ol>
        ) : (
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            <li>{t("Open the browser menu (⋮ or …)", "Browser menu திறக்கவும் (⋮ அல்லது …)")}</li>
            <li>{t("Choose “Install app” / “Add to Home screen”", "“Install app” / “Add to Home screen” தேர்ந்தெடுக்கவும்")}</li>
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Header "Download App" button — always visible until the app is installed. */
export function InstallAppButton({ className = "" }: { className?: string }) {
  const { t } = useLanguage();
  const { canPrompt, standalone, ios } = useInstallState();
  const [help, setHelp] = useState(false);
  if (standalone) return null;
  return (
    <>
      <Button
        type="button"
        onClick={async () => { if (!(canPrompt && (await promptInstall()))) setHelp(true); }}
        className={`touch-48 shrink-0 bg-amber-400 font-bold text-slate-900 hover:bg-amber-300 ${className}`}
        data-testid="install-app-button"
      >
        <Download className="mr-1.5 h-4 w-4" />
        {t("Download App", "ஆப் பதிவிறக்கு")}
      </Button>
      <InstallHelpDialog open={help} onClose={() => setHelp(false)} ios={ios} />
    </>
  );
}

const DISMISS_KEY = "sandhaibook-install-dismissed-at";

/** Bottom install banner (phone + desktop) when install is available. */
export function InstallAppBanner() {
  const { t } = useLanguage();
  const { canPrompt, standalone, ios } = useInstallState();
  const [help, setHelp] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
      return Date.now() - at < 7 * 24 * 60 * 60 * 1000;
    } catch { return false; }
  });
  if (standalone || dismissed || (!canPrompt && !ios)) return null;
  const dismiss = () => {
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch {}
    setDismissed(true);
  };
  return (
    <>
      <div className="fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-md items-center gap-3 rounded-2xl border bg-white p-3 shadow-2xl sm:inset-x-auto sm:right-4 sm:mx-0" role="region" aria-label={t("Install app", "ஆப் நிறுவவும்")}>
        <img src="/icon-192.png" alt="" className="h-11 w-11 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold">SandhaiBook</p>
          <p className="text-xs text-muted-foreground">
            {t("Install the app — faster billing, one tap open.", "ஆப் நிறுவவும் — வேகமான billing, ஒரு tap-இல் திறக்கும்.")}
          </p>
        </div>
        <Button
          type="button"
          className="shrink-0 bg-teal-600 font-bold text-white hover:bg-teal-500"
          onClick={async () => { if (!(canPrompt && (await promptInstall()))) setHelp(true); }}
          data-testid="install-app-banner-button"
        >
          <Download className="mr-1 h-4 w-4" />
          {t("Install", "நிறுவு")}
        </Button>
        <button type="button" onClick={dismiss} aria-label={t("Dismiss", "மூடு")} className="shrink-0 rounded-full p-1.5 text-muted-foreground hover:bg-slate-100">
          <X className="h-4 w-4" />
        </button>
      </div>
      <InstallHelpDialog open={help} onClose={() => setHelp(false)} ios={ios} />
    </>
  );
}
