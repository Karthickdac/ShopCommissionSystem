/** PWA install prompt capture — registered once at app start so the
 *  beforeinstallprompt event is never missed, whichever page is open. */

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

export function initPwaInstall() {
  if (typeof window === "undefined") return;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    notify();
  });
  if ("serviceWorker" in navigator && import.meta.env.PROD) {
    // A new service worker taking over a blank/stale page reloads it once
    // onto the fresh shell; a healthy running app is never interrupted.
    let reloading = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      const root = document.getElementById("root");
      if (!reloading && (!root || root.childElementCount === 0)) {
        reloading = true;
        window.location.reload();
      }
    });
    const register = () => {
      navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .then((registration) => {
          const checkForUpdate = () => registration.update().catch(() => {});
          checkForUpdate();
          window.setInterval(checkForUpdate, 15 * 60 * 1000);
          document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible") checkForUpdate();
          });
          registration.addEventListener("updatefound", () => {
            const worker = registration.installing;
            worker?.addEventListener("statechange", () => {
              if (worker.state === "installed" && navigator.serviceWorker.controller) {
                worker.postMessage("SKIP_WAITING");
              }
            });
          });
        })
        .catch(() => {});
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register);
  }
}

export function subscribeInstall(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export const canPromptInstall = () => deferredPrompt !== null;

export async function promptInstall(): Promise<boolean> {
  if (!deferredPrompt) return false;
  await deferredPrompt.prompt();
  const choice = await deferredPrompt.userChoice.catch(() => null);
  deferredPrompt = null;
  notify();
  return choice?.outcome === "accepted";
}

export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as any).standalone === true);

export const isIos = () =>
  typeof navigator !== "undefined" &&
  (/iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

export const isDesktop = () =>
  typeof navigator !== "undefined" &&
  !/iphone|ipad|ipod|android/i.test(navigator.userAgent) &&
  !(navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export type DesktopBrowser = "chrome" | "edge" | "safari" | "firefox" | "other";
export const desktopBrowser = (): DesktopBrowser => {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent;
  if (/Edg\//.test(ua)) return "edge";
  if (/Firefox\//.test(ua)) return "firefox";
  if (/Chrome\/|Chromium\//.test(ua)) return "chrome";
  if (/Safari\//.test(ua)) return "safari";
  return "other";
};
export const isMac = () => typeof navigator !== "undefined" && /Mac/i.test(navigator.platform);
