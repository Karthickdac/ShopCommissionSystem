import { useMemo } from "react";
import { useAuth } from "./use-auth";
import { daysUntil, type PlanFeatures } from "@/types/api";

export type LimitKey = "bills" | "whatsapp" | "shops" | "users";

export interface LimitState {
  key: LimitKey;
  used: number;
  limit: number | null; // null = unlimited
  /** 0-100+, null when unlimited or usage unknown. */
  percent: number | null;
  nearLimit: boolean; // >= 80%
  overLimit: boolean;
}

/**
 * Derives plan entitlements from the session payload: feature gates,
 * usage-vs-limit, trial/grace countdowns and read-only state.
 * Platform admins are never gated (support view shows tenant state via
 * the banner, but their own actions are not plan-limited client-side).
 */
export function useEntitlements() {
  const { user, isPlatformAdmin, isTenantAdmin, subscription, plan, features, limits, usage, isReadOnly } =
    useAuth();

  return useMemo(() => {
    const effectiveStatus = subscription?.effectiveStatus ?? subscription?.status ?? null;
    const planCode = subscription?.planCode ?? plan?.code ?? null;
    const isTrial =
      effectiveStatus === "trialing" || effectiveStatus === "trial" || planCode === "trial";
    const isPastDue = effectiveStatus === "past_due" || effectiveStatus === "grace";
    const isSuspended =
      effectiveStatus === "suspended" ||
      effectiveStatus === "cancelled" ||
      effectiveStatus === "canceled" ||
      effectiveStatus === "expired" ||
      effectiveStatus === "read_only";
    const trialDaysLeft = isTrial ? daysUntil(subscription?.trialEndsAt ?? subscription?.currentPeriodEnd) : null;
    const graceDaysLeft = isPastDue
      ? daysUntil(subscription?.graceEndsAt ?? subscription?.currentPeriodEnd)
      : null;

    const limitFor = (key: LimitKey): number | null => {
      if (!limits) return null;
      switch (key) {
        case "bills": return limits.maxBillsPerMonth;
        case "whatsapp": return limits.maxWhatsappPerMonth;
        case "shops": return limits.maxShops;
        case "users": return limits.maxUsers;
      }
    };

    const limitState = (key: LimitKey): LimitState => {
      const limit = limitFor(key);
      const used = usage ? usage[key] : 0;
      const percent = limit && limit > 0 ? Math.round((used / limit) * 100) : null;
      return {
        key,
        used,
        limit,
        percent,
        nearLimit: percent !== null && percent >= 80 && percent < 100,
        overLimit: percent !== null && percent >= 100,
      };
    };

    const limitStates: LimitState[] = (["bills", "whatsapp", "shops", "users"] as LimitKey[]).map(limitState);

    const hasFeature = (feature: keyof PlanFeatures): boolean => {
      if (isPlatformAdmin) return true;
      if (!features) return true; // unknown payload: don't hide UI, backend enforces
      return features[feature] === true;
    };

    return {
      user,
      isPlatformAdmin,
      isTenantAdmin,
      subscription,
      plan,
      planCode,
      features,
      limits,
      usage,
      effectiveStatus,
      isTrial,
      isPastDue,
      isSuspended,
      isReadOnly: isPlatformAdmin ? false : isReadOnly || isSuspended,
      trialDaysLeft,
      graceDaysLeft,
      renewalDate: subscription?.currentPeriodEnd ?? null,
      hasFeature,
      limitState,
      limitStates,
      nearOrOverLimits: limitStates.filter((l) => l.nearLimit || l.overLimit),
      pricesArePlaceholders: user?.pricesArePlaceholders !== false,
    };
  }, [user, isPlatformAdmin, isTenantAdmin, subscription, plan, features, limits, usage, isReadOnly]);
}
