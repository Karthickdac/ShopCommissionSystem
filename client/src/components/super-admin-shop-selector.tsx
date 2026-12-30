import { useMutation } from "@tanstack/react-query";
import { Building2, ShieldCheck } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useShops } from "@/hooks/use-shop";
import { useLanguage } from "@/lib/language-context";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { apiRequest, queryClient } from "@/lib/queryClient";

/**
 * Shop-context selector.
 * - Platform Admin: pick any tenant shop to enter support view, or
 *   "Platform console" (no shop) to leave it.
 * - Multi-shop tenant user: switch between their accessible shops.
 * Filename/import kept stable from the legacy super-admin selector.
 */
export function ShopContextSelector({ dark = false }: { dark?: boolean } = {}) {
  const { user, isPlatformAdmin, tenant } = useAuth();
  const { t, language } = useLanguage();
  const { shops } = useShops();

  const accessibleIds = user?.accessibleShopIds ?? [];
  const visibleShops = isPlatformAdmin
    ? shops
    : shops.filter(
        (s) => s.id === user?.shopId || accessibleIds.includes(s.id) || user?.canAccessMultipleShops,
      );
  const canSwitch =
    isPlatformAdmin ||
    visibleShops.length > 1 ||
    (!!user?.canAccessMultipleShops && visibleShops.length > 0);

  const selectShopMutation = useMutation({
    mutationFn: async (value: string) => {
      await apiRequest("POST", "/api/select-shop", {
        shopId: value === "platform" ? null : Number(value),
      });
    },
    onSuccess: (_data, value) => {
      queryClient.clear();
      // Leaving support view goes back to the console; entering a shop
      // reloads so every query refetches in the new shop context.
      window.location.replace(value === "platform" ? "/platform" : window.location.pathname);
    },
  });

  if (!user || !canSwitch) return null;

  const currentValue = isPlatformAdmin
    ? user.selectedShopId
      ? String(user.selectedShopId)
      : "platform"
    : String(user.selectedShopId ?? user.shopId ?? visibleShops[0]?.id ?? "");

  const label = isPlatformAdmin
    ? t("Support view: business / shop", "ஆதரவு பார்வை: வணிகம் / கடை")
    : t("Branch", "கிளை");

  return (
    <div
      className={`flex min-w-0 items-center gap-2 rounded-xl border px-2.5 py-1 ${
        dark
          ? "w-full border-white/10 bg-white/[0.06] text-white"
          : isPlatformAdmin ? "border-purple-200 bg-purple-50" : "border-slate-200 bg-slate-50"
      }`}
    >
      {isPlatformAdmin ? (
        <ShieldCheck className={`h-4 w-4 shrink-0 ${dark ? "text-violet-300" : "text-purple-600"}`} />
      ) : (
        <Building2 className={`h-4 w-4 shrink-0 ${dark ? "text-teal-300" : "text-teal-700"}`} />
      )}
      <Select
        value={currentValue}
        onValueChange={(v) => selectShopMutation.mutate(v)}
        disabled={selectShopMutation.isPending}
      >
        <SelectTrigger
          className={`h-9 min-w-0 border-0 bg-transparent text-sm shadow-none focus:ring-0 ${dark ? "w-full flex-1 font-medium text-white [&>span]:truncate" : "w-44 sm:w-56"}`}
          aria-label={label}
        >
          <SelectValue placeholder={label} />
        </SelectTrigger>
        <SelectContent>
          {isPlatformAdmin && (
            <SelectItem value="platform">
              {t("Platform console (no shop)", "பிளாட்ஃபார்ம் கன்சோல் (கடை இல்லை)")}
            </SelectItem>
          )}
          {visibleShops.map((shop) => {
            const tenantName = shop.tenantName ?? (shop.tenantId === tenant?.id ? tenant?.name : null);
            return (
              <SelectItem key={shop.id} value={String(shop.id)}>
                <span className="font-medium">
                  {tenantName ? `${tenantName} / ` : ""}
                  {language === "ta" && shop.tamilName ? shop.tamilName : shop.name}
                </span>
                {shop.tamilName && language !== "ta" && (
                  <span className="ml-2 text-xs text-muted-foreground">({shop.tamilName})</span>
                )}
              </SelectItem>
            );
          })}
          {visibleShops.length === 0 && (
            <SelectItem value="none" disabled>
              {t("No shops available", "கடைகள் இல்லை")}
            </SelectItem>
          )}
        </SelectContent>
      </Select>
    </div>
  );
}

/** @deprecated Legacy name; semantics are now platform support / branch. */
export const SuperAdminShopSelector = ShopContextSelector;
