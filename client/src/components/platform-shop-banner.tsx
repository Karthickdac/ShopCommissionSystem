import { useState } from "react";
import { LogOut, ShieldCheck } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useShops } from "@/hooks/use-shop";
import { useLanguage } from "@/lib/language-context";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

/**
 * Clear, always-visible banner while the Platform Admin is inside a shop
 * ("Open Shop"). Branch switch + Exit back to the platform console.
 * Renders nothing for shop users / platform console (no shop entered).
 */
export function PlatformShopBanner({ compact = false }: { compact?: boolean }) {
  const { user, isPlatformAdmin, tenant } = useAuth();
  const { t, language } = useLanguage();
  const { shops } = useShops();
  const [busy, setBusy] = useState(false);

  const support = (user as any)?.supportView as
    | { active?: boolean; shopName?: string | null; branchId?: number; branchName?: string | null }
    | null
    | undefined;
  if (!isPlatformAdmin || !user?.selectedShopId) return null;

  const shopName = support?.shopName || tenant?.name || t("Shop", "கடை");
  const branches = shops.length ? shops : [];
  const currentBranch = branches.find((b) => b.id === user.selectedShopId);

  const switchBranch = async (value: string) => {
    setBusy(true);
    try {
      await apiRequest("POST", "/api/select-shop", { shopId: Number(value) });
      queryClient.clear();
      window.location.reload();
    } finally {
      setBusy(false);
    }
  };
  const exit = async () => {
    setBusy(true);
    try {
      await apiRequest("POST", "/api/select-shop", { shopId: null });
      queryClient.clear();
      window.location.replace("/platform");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="status"
      data-testid="platform-shop-banner"
      className="no-print flex flex-wrap items-center gap-x-3 gap-y-2 bg-purple-700 px-3 py-2 text-white sm:px-4"
    >
      <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
        <ShieldCheck className="h-4 w-4 shrink-0" />
        <span className="truncate">
          {t("Platform Admin viewing", "பிளாட்ஃபார்ம் நிர்வாகி பார்க்கிறார்")}{" "}
          <span className="font-extrabold">{shopName}</span>
          {currentBranch && branches.length > 1 ? (
            <span className="font-normal text-purple-200">
              {" "}· {language === "ta" && currentBranch.tamilName ? currentBranch.tamilName : currentBranch.name}
            </span>
          ) : null}
        </span>
      </span>
      <span className="ml-auto flex items-center gap-2">
        {branches.length > 1 && (
          <Select value={String(user.selectedShopId)} onValueChange={switchBranch} disabled={busy}>
            <SelectTrigger
              aria-label={t("Branch", "கிளை")}
              className="h-9 w-40 border-purple-300 bg-purple-800 text-sm text-white sm:w-48"
            >
              <SelectValue placeholder={t("Branch", "கிளை")} />
            </SelectTrigger>
            <SelectContent>
              {branches.map((b) => (
                <SelectItem key={b.id} value={String(b.id)}>
                  {language === "ta" && b.tamilName ? b.tamilName : b.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={exit}
          className="h-9 bg-white font-bold text-purple-800 hover:bg-purple-50"
        >
          <LogOut className="mr-1 h-4 w-4" />
          {compact ? t("Exit", "வெளியேறு") : t("Exit to Platform", "பிளாட்ஃபார்மிற்கு வெளியேறு")}
        </Button>
      </span>
    </div>
  );
}
