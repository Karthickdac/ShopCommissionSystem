import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Info, Megaphone, OctagonAlert, X } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/lib/language-context";
import { apiJson } from "@/lib/queryClient";
import { normalizeList } from "@/types/api";

export interface Announcement {
  id: number | string;
  titleEn?: string | null;
  titleTa?: string | null;
  bodyEn?: string | null;
  bodyTa?: string | null;
  severity?: string | null;
  isActive?: boolean | null;
  createdAt?: string | null;
}

const DISMISS_PREFIX = "saas-announcement-dismissed-";

const TONES: Record<string, { box: string; icon: React.ReactNode }> = {
  info: { box: "border-sky-200 bg-sky-50 text-sky-900", icon: <Info className="h-4 w-4 shrink-0" /> },
  success: { box: "border-emerald-200 bg-emerald-50 text-emerald-900", icon: <Megaphone className="h-4 w-4 shrink-0" /> },
  warning: { box: "border-amber-200 bg-amber-50 text-amber-900", icon: <AlertTriangle className="h-4 w-4 shrink-0" /> },
  critical: { box: "border-red-200 bg-red-50 text-red-900", icon: <OctagonAlert className="h-4 w-4 shrink-0" /> },
};

/**
 * Platform announcements for shops (GET /api/announcements).
 * One language at a time (EN or தமிழ் per the app toggle, falling back to
 * the other language only when the chosen one is blank), dismissible per
 * announcement id via localStorage. Platform Admin sees them only inside
 * a support view, not on the platform console itself.
 */
export function AnnouncementBanner() {
  const { user, isPlatformAdmin } = useAuth();
  const { language, t } = useLanguage();
  const [dismissed, setDismissed] = useState<Record<string, boolean>>({});

  const enabled = !!user && !(isPlatformAdmin && !user.selectedShopId);
  const query = useQuery({
    queryKey: ["/api/announcements"],
    queryFn: async (): Promise<Announcement[]> =>
      normalizeList<Announcement>(await apiJson("GET", "/api/announcements"), "announcements"),
    enabled,
    retry: false,
    staleTime: 60_000,
  });

  if (!enabled || query.isError) return null;

  const isDismissed = (id: Announcement["id"]) => {
    if (dismissed[String(id)]) return true;
    try {
      return window.localStorage.getItem(`${DISMISS_PREFIX}${id}`) === "1";
    } catch {
      return false;
    }
  };
  const dismiss = (id: Announcement["id"]) => {
    try {
      window.localStorage.setItem(`${DISMISS_PREFIX}${id}`, "1");
    } catch {
      /* private mode: hide for this session only */
    }
    setDismissed((d) => ({ ...d, [String(id)]: true }));
  };

  const visible = (query.data ?? [])
    .filter((a) => a && a.id !== undefined && a.isActive !== false && !isDismissed(a.id))
    .slice(0, 3);
  if (visible.length === 0) return null;

  return (
    <>
      {visible.map((a) => {
        const tone = TONES[String(a.severity ?? "info").toLowerCase()] ?? TONES.info;
        const title = (language === "ta" ? a.titleTa || a.titleEn : a.titleEn || a.titleTa) ?? "";
        const body = (language === "ta" ? a.bodyTa || a.bodyEn : a.bodyEn || a.bodyTa) ?? "";
        if (!title && !body) return null;
        return (
          <div
            key={String(a.id)}
            className={`flex items-start gap-x-2 border-b px-3 py-2 text-[13px] leading-snug sm:gap-x-3 sm:px-4 sm:text-sm ${tone.box}`}
            role="status"
          >
            <span className="mt-0.5">{tone.icon}</span>
            <span className="min-w-0 flex-1">
              {title && <strong>{title}</strong>}
              {title && body ? " — " : ""}
              {body}
            </span>
            <button
              type="button"
              aria-label={t("Dismiss announcement", "அறிவிப்பை மூடு")}
              onClick={() => dismiss(a.id)}
              className="-my-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-black/5"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </>
  );
}
