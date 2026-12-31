import { useEffect, useState } from "react";
import { Download, MonitorDown, Share, SquarePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { useLanguage } from "@/lib/language-context";
import {
  canPromptInstall, desktopBrowser, isDesktop, isIos, isMac, isStandalone,
  promptInstall, subscribeInstall,
} from "@/lib/pwa-install";

function useInstallState() {
  const [, force] = useState(0);
  useEffect(() => subscribeInstall(() => force((n) => n + 1)), []);
  return {
    canPrompt: canPromptInstall(), standalone: isStandalone(), ios: isIos(),
    desktop: isDesktop(), browser: desktopBrowser(), mac: isMac(),
  };
}

/** Downloadable desktop shortcut fallback (Windows .url / Mac .webloc). */
function downloadShortcut(mac: boolean) {
  const url = `${window.location.origin}/?source=desktop-shortcut`;
  const body = mac
    ? `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>URL</key><string>${url}</string></dict></plist>\n`
    : `[InternetShortcut]\nURL=${url}\n`;
  const blob = new Blob([body], { type: mac ? "application/octet-stream" : "text/plain" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = mac ? "SandhaiBook.webloc" : "SandhaiBook.url";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function InstallHelpDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useLanguage();
  const { ios, desktop, browser, mac, canPrompt } = useInstallState();
  const steps: string[] = ios
    ? [
        t("Tap the Share button in Safari", "Safari-இல் Share பொத்தானைத் தட்டவும்"),
        t("Choose “Add to Home Screen”, then Add", "“Add to Home Screen” தேர்ந்து Add தட்டவும்"),
      ]
    : desktop && browser === "edge"
      ? [
          t("Click the … menu at the top-right of Edge", "Edge மேல்-வலது … menu-வை click செய்யவும்"),
          t("Choose Apps → “Install this site as an app”", "Apps → “Install this site as an app” தேர்ந்தெடுக்கவும்"),
          t("Click Install — SandhaiBook opens in its own window", "Install click செய்யவும் — SandhaiBook தனி window-வில் திறக்கும்"),
        ]
      : desktop && browser === "safari"
        ? [
            t("In Safari, open the File menu", "Safari-இல் File menu திறக்கவும்"),
            t("Choose “Add to Dock…” and click Add", "“Add to Dock…” தேர்ந்து Add click செய்யவும்"),
          ]
        : desktop
          ? [
              t("Click the install icon in Chrome’s address bar (right side), or open the ⋮ menu", "Chrome address bar வலது பக்க install icon-ஐ click செய்யவும், அல்லது ⋮ menu திறக்கவும்"),
              t("Choose “Install SandhaiBook” / Cast, save and share → “Install page as app”", "“Install SandhaiBook” / Cast, save and share → “Install page as app” தேர்ந்தெடுக்கவும்"),
              t("Click Install — icon appears on your desktop / taskbar", "Install click செய்யவும் — desktop / taskbar-இல் icon வரும்"),
            ]
          : [
              t("Open the browser menu (⋮ or …)", "Browser menu திறக்கவும் (⋮ அல்லது …)"),
              t("Choose “Install app” / “Add to Home screen”", "“Install app” / “Add to Home screen” தேர்ந்தெடுக்கவும்"),
            ];
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>
            {desktop
              ? t("Install SandhaiBook on this computer", "இந்த computer-இல் SandhaiBook நிறுவவும்")
              : t("Install SandhaiBook app", "SandhaiBook ஆப் நிறுவவும்")}
          </DialogTitle>
          <DialogDescription>
            {desktop
              ? t("Windows / Mac — Chrome or Edge gives a real desktop app window, no browser tabs.", "Windows / Mac — Chrome அல்லது Edge-இல் உண்மையான desktop app window கிடைக்கும், browser tab இல்லாமல்.")
              : ios
                ? t("On iPhone/iPad, add SandhaiBook to your Home Screen:", "iPhone/iPad-இல் SandhaiBook-ஐ Home Screen-இல் சேர்க்கவும்:")
                : t("Install SandhaiBook from your browser menu:", "உங்கள் browser menu-வில் இருந்து SandhaiBook நிறுவவும்:")}
          </DialogDescription>
        </DialogHeader>
        {canPrompt && (
          <Button type="button" className="w-full bg-teal-600 font-bold text-white hover:bg-teal-500"
            onClick={async () => { if (await promptInstall()) onClose(); }}
            data-testid="install-now-button">
            <Download className="mr-1.5 h-4 w-4" />
            {t("Install now", "இப்போதே நிறுவு")}
          </Button>
        )}
        <ol className="space-y-3 text-sm">
          {steps.map((step, i) => (
            <li key={i} className="flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-600 text-xs font-bold text-white">{i + 1}</span>
              <span className="pt-1">{step}</span>
            </li>
          ))}
        </ol>
        {ios && (
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1"><Share className="h-4 w-4" /> Share</span>
            <span className="flex items-center gap-1"><SquarePlus className="h-4 w-4" /> Add to Home Screen</span>
          </div>
        )}
        {desktop && (
          <div className="border-t pt-3">
            <p className="mb-2 text-xs text-muted-foreground">
              {t("No install option? Put a SandhaiBook shortcut on your desktop instead:", "Install option வரவில்லையா? Desktop-இல் SandhaiBook shortcut வைக்கவும்:")}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" className="font-bold"
                onClick={() => downloadShortcut(false)} data-testid="download-windows-shortcut">
                <MonitorDown className="mr-1.5 h-4 w-4" /> {t("Windows shortcut", "Windows shortcut")}
              </Button>
              <Button type="button" variant="outline" size="sm" className="font-bold"
                onClick={() => downloadShortcut(true)} data-testid="download-mac-shortcut">
                <MonitorDown className="mr-1.5 h-4 w-4" /> {t("Mac shortcut", "Mac shortcut")}
              </Button>
            </div>
            {mac && <p className="mt-2 text-xs text-muted-foreground">{t("Mac: move the downloaded file to your Desktop or Dock.", "Mac: download ஆன file-ஐ Desktop அல்லது Dock-க்கு நகர்த்தவும்.")}</p>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** "Download App" button — visible on desktop, tablet and phone until installed. */
export function InstallAppButton({ className = "" }: { className?: string }) {
  const { t } = useLanguage();
  const { standalone } = useInstallState();
  const [help, setHelp] = useState(false);
  if (standalone) return null;
  return (
    <>
      <Button
        type="button"
        onClick={() => setHelp(true)}
        className={`touch-48 shrink-0 bg-amber-400 font-bold text-slate-900 hover:bg-amber-300 ${className}`}
        data-testid="install-app-button"
      >
        <Download className="mr-1.5 h-4 w-4" />
        {t("Download App", "ஆப் பதிவிறக்கு")}
      </Button>
      <InstallHelpDialog open={help} onClose={() => setHelp(false)} />
    </>
  );
}

const DISMISS_KEY = "sandhaibook-install-dismissed-at";

/** Bottom install banner — phone and desktop (incl. when the browser
 *  has not fired the native prompt yet, so desktop users still see it). */
export function InstallAppBanner() {
  const { t } = useLanguage();
  const { standalone, ios, desktop } = useInstallState();
  const [help, setHelp] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
      return Date.now() - at < 7 * 24 * 60 * 60 * 1000;
    } catch { return false; }
  });
  if (standalone || dismissed) return null;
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
            {desktop
              ? t("Install on this computer — own window, desktop icon.", "இந்த computer-இல் நிறுவவும் — தனி window, desktop icon.")
              : t("Install the app — faster billing, one tap open.", "ஆப் நிறுவவும் — வேகமான billing, ஒரு tap-இல் திறக்கும்.")}
          </p>
        </div>
        <Button
          type="button"
          className="shrink-0 bg-teal-600 font-bold text-white hover:bg-teal-500"
          onClick={() => setHelp(true)}
          data-testid="install-app-banner-button"
        >
          <Download className="mr-1 h-4 w-4" />
          {t("Install", "நிறுவு")}
        </Button>
        <button type="button" onClick={dismiss} aria-label={t("Dismiss", "மூடு")} className="shrink-0 rounded-full p-1.5 text-muted-foreground hover:bg-slate-100">
          <X className="h-4 w-4" />
        </button>
      </div>
      <InstallHelpDialog open={help} onClose={() => setHelp(false)} />
    </>
  );
}
