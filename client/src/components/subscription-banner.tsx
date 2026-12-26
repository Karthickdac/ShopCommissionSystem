import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { AlertTriangle, Clock, Eye, Lock, ShieldAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useEntitlements } from "@/hooks/use-entitlements";
import { useShop } from "@/hooks/use-shop";
import { useLanguage } from "@/lib/language-context";
import { apiRequest, clearLastUpgradeError, getLastUpgradeError, queryClient, type UpgradeErrorInfo } from "@/lib/queryClient";
import { formatDate } from "@/types/api";

const LIMIT_LABELS: Record<string, [string, string]> = {
  bills: ["bills this month", "இந்த மாத பில்கள்"],
  whatsapp: ["WhatsApp messages this month", "இந்த மாத WhatsApp செய்திகள்"],
  shops: ["branches", "கிளைகள்"],
  users: ["users", "பயனர்கள்"],
};

/**
 * Trial / past-due / read-only / plan-limit banner, plus the platform
 * support-view indicator. Trial banner is dismissible per day; past-due
 * and read-only notices are persistent.
 */
export function SubscriptionBanner({ compact = false }: { compact?: boolean }) {
  const { user, isPlatformAdmin, isTenantAdmin, tenant } = useAuth();
  const ent = useEntitlements();
  const { shop } = useShop();
  const { t } = useLanguage();
  const [location, setLocation] = useLocation();
  const [upgradeError, setUpgradeError] = useState<UpgradeErrorInfo | null>(getLastUpgradeError());
  const todayKey = `saas-trial-banner-dismissed-${new Date().toISOString().slice(0, 10)}`;
  const [trialDismissed, setTrialDismissed] = useState(
    () => typeof window !== "undefined" && window.localStorage.getItem(todayKey) === "1",
  );
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const onUpgrade = (e: Event) => setUpgradeError((e as CustomEvent<UpgradeErrorInfo>).detail);
    window.addEventListener("saas:upgrade-required", onUpgrade);
    return () => window.removeEventListener("saas:upgrade-required", onUpgrade);
  }, []);

  if (!user) return null;

  const exitSupportView = async () => {
    setExiting(true);
    try {
      await apiRequest("POST", "/api/select-shop", { shopId: null });
      queryClient.clear();
      window.location.replace("/platform");
    } catch {
      setExiting(false);
    }
  };

  // Platform support view: always visible while a tenant shop is selected.
  if (isPlatformAdmin) {
    if (!user.selectedShopId) return null;
    const where = [tenant?.name, shop?.name].filter(Boolean).join(" / ") || `#${user.selectedShopId}`;
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-purple-200 bg-purple-50 px-3 py-2 text-sm text-purple-900 sm:px-4" role="status">
        <Eye className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1">
          <strong>{t("Platform support view", "பிளாட்ஃபார்ம் ஆதரவு பார்வை")}</strong>
          {" — "}{where}. {t("Changes affect this business.", "மாற்றங்கள் இந்த வணிகத்தைப் பாதிக்கும்.")}
        </span>
        <Button size="sm" variant="outline" className="h-8 border-purple-300 bg-white" onClick={() => setLocation("/platform")}>
          {t("Platform console", "பிளாட்ஃபார்ம்")}
        </Button>
        <Button size="sm" variant="ghost" className="h-8" disabled={exiting} onClick={exitSupportView}>
          {t("Exit support view", "வெளியேறு")}
        </Button>
      </div>
    );
  }

  const onBilling = location === "/billing";
  const billingCta = isTenantAdmin && !onBilling ? (
    <Button asChild size="sm" className="h-11 min-h-[44px] shrink-0 bg-teal-600 px-3 text-white hover:bg-teal-700">
      <Link href="/billing">{t("Upgrade / Billing", "மேம்படுத்து / பில்லிங்")}</Link>
    </Button>
  ) : null;

  const wrap = (tone: string, icon: React.ReactNode, body: React.ReactNode, dismiss?: () => void) => (
    <div className={`flex flex-nowrap items-center gap-x-2 gap-y-1 border-b px-3 py-1.5 text-[13px] leading-snug sm:gap-x-3 sm:px-4 sm:py-2 sm:text-sm ${tone}`} role="status">
      {icon}
      <span className="min-w-0 flex-1">{body}</span>
      {billingCta}
      {dismiss && (
        <button type="button" aria-label={t("Dismiss for today", "இன்று மூடு")} onClick={dismiss}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-black/5">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );

  if (ent.isReadOnly || ent.isSuspended) {
    return wrap(
      "border-red-200 bg-red-50 text-red-900",
      <Lock className="h-4 w-4 shrink-0" />,
      <>
        <strong>{t("Read-only mode.", "படிக்க மட்டும் பயன்முறை.")}</strong>{" "}
        {t(
          "Your subscription is not active, so new bills and edits are paused. Your data stays viewable and exportable.",
          "உங்கள் சந்தா செயலில் இல்லை; புதிய பில்கள் மற்றும் திருத்தங்கள் நிறுத்தப்பட்டுள்ளன. தரவைப் பார்க்கவும் ஏற்றுமதி செய்யவும் முடியும்.",
        )}{" "}
        {!isTenantAdmin && t("Please ask your shop admin to renew.", "புதுப்பிக்க உங்கள் கடை நிர்வாகியைக் கேளுங்கள்.")}
      </>,
    );
  }

  if (ent.isPastDue) {
    return wrap(
      "border-amber-200 bg-amber-50 text-amber-900",
      <AlertTriangle className="h-4 w-4 shrink-0" />,
      <>
        <strong>{t("Payment past due.", "பணம் செலுத்த வேண்டிய தேதி கடந்துவிட்டது.")}</strong>{" "}
        {ent.graceDaysLeft !== null && ent.graceDaysLeft >= 0
          ? t(
              `Grace period: ${ent.graceDaysLeft} day(s) left before read-only mode.`,
              `சலுகை காலம்: படிக்க மட்டும் பயன்முறைக்கு ${ent.graceDaysLeft} நாள்(கள்) உள்ளன.`,
            )
          : t("Please renew to avoid read-only mode.", "படிக்க மட்டும் பயன்முறையைத் தவிர்க்க புதுப்பிக்கவும்.")}
      </>,
    );
  }

  if (upgradeError) {
    return wrap(
      "border-amber-200 bg-amber-50 text-amber-900",
      <ShieldAlert className="h-4 w-4 shrink-0" />,
      <>{upgradeError.message}</>,
      () => { clearLastUpgradeError(); setUpgradeError(null); },
    );
  }

  // At-limit is not over-limit: a trial shop with 1/1 branches is fine and
  // must not carry a permanent red banner. Only warn globally when usage
  // actually exceeds the limit, or a monthly consumable (bills/WhatsApp)
  // is about to run out. Structural limits (branches/users) warn at the
  // action point (add branch/user) and in Billing instead.
  const bannerLimits = ent.nearOrOverLimits.filter((l) =>
    (l.limit !== null && l.used > l.limit) ||
    ((l.key === "bills" || l.key === "whatsapp") && l.percent !== null && l.percent >= 90 && l.percent < 100));
  if (bannerLimits.length > 0 && !compact) {
    const worst = bannerLimits[0];
    const [en, ta] = LIMIT_LABELS[worst.key];
    return wrap(
      worst.overLimit ? "border-red-200 bg-red-50 text-red-900" : "border-amber-200 bg-amber-50 text-amber-900",
      <AlertTriangle className="h-4 w-4 shrink-0" />,
      <>
        {worst.limit !== null && worst.used > worst.limit
          ? t(`Plan limit exceeded for ${en} (${worst.used}/${worst.limit}).`, `${ta} வரம்பு மீறப்பட்டது (${worst.used}/${worst.limit}).`)
          : t(`Approaching plan limit for ${en} (${worst.used}/${worst.limit}).`, `${ta} வரம்பை நெருங்குகிறீர்கள் (${worst.used}/${worst.limit}).`)}
      </>,
    );
  }

  if (ent.isTrial && !trialDismissed) {
    const days = ent.trialDaysLeft;
    return wrap(
      "border-teal-200 bg-teal-50 text-teal-900",
      <Clock className="h-4 w-4 shrink-0" />,
      <>
        <strong>{t("Free trial", "இலவச சோதனை")}</strong>
        {days !== null
          ? t(` — ${Math.max(days, 0)} day(s) left`, ` — ${Math.max(days, 0)} நாள்(கள்) மீதம்`)
          : ent.subscription?.trialEndsAt
            ? t(` — ends ${formatDate(ent.subscription.trialEndsAt)}`, ` — ${formatDate(ent.subscription.trialEndsAt)} முடிகிறது`)
            : ""}
        {isTenantAdmin
          ? t(". Choose a plan any time to keep going without a break.", ". இடைவெளியின்றி தொடர எப்போது வேண்டுமானாலும் திட்டத்தைத் தேர்ந்தெடுக்கவும்.")
          : "."}
      </>,
      () => {
        window.localStorage.setItem(todayKey, "1");
        setTrialDismissed(true);
      },
    );
  }

  return null;
}
