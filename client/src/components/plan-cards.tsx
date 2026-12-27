import { useQuery } from "@tanstack/react-query";
import { Check, Loader2, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useLanguage } from "@/lib/language-context";
import {
  FALLBACK_PLANS, formatPaise, normalizePlans, type Plan,
} from "@/types/api";

export type BillingCycle = "monthly" | "yearly";

export const PLACEHOLDER_PRICE_NOTE_EN =
  "Yearly plan = 10 months price (2 months free). Nothing is charged during the 14-day free trial.";
export const PLACEHOLDER_PRICE_NOTE_TA =
  "ஆண்டு திட்டம் = 10 மாத விலை (2 மாதங்கள் இலவசம்). 14 நாள் இலவச சோதனையில் கட்டணம் இல்லை.";

/** Public plans; falls back to the approved price list offline. */
export function usePlans() {
  const query = useQuery({
    queryKey: ["/api/plans"],
    queryFn: async (): Promise<{ plans: Plan[]; pricesArePlaceholders: boolean }> => {
      const res = await fetch("/api/plans", { credentials: "include" });
      if (!res.ok) throw new Error(`plans ${res.status}`);
      const body = await res.json();
      const plans = normalizePlans(body);
      if (plans.length === 0) throw new Error("no plans");
      return { plans, pricesArePlaceholders: body?.pricesArePlaceholders === true };
    },
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  return {
    plans: query.data?.plans ?? (query.isError ? FALLBACK_PLANS : []),
    isLoading: query.isLoading,
    isFallback: query.isError,
    pricesArePlaceholders: query.data?.pricesArePlaceholders ?? false,
  };
}

export function CycleToggle({
  cycle, onChange,
}: {
  cycle: BillingCycle;
  onChange: (c: BillingCycle) => void;
}) {
  const { t } = useLanguage();
  return (
    <div className="inline-flex rounded-xl border bg-white p-1" role="group" aria-label={t("Billing cycle", "கட்டண சுழற்சி")}>
      {(["monthly", "yearly"] as BillingCycle[]).map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={cycle === c}
          onClick={() => onChange(c)}
          className={`touch-48 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
            cycle === c ? "bg-teal-600 text-white" : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          {c === "monthly" ? t("Monthly", "மாதாந்திர") : t("Yearly", "ஆண்டு")}
        </button>
      ))}
    </div>
  );
}

const limitText = (v: number | null, t: (en: string, ta: string) => string) =>
  v === null ? t("Unlimited", "வரம்பற்றது") : v.toLocaleString("en-IN");

export function PlanCards({
  plans,
  cycle,
  currentPlanCode,
  actionLabel,
  onAction,
  pendingCode,
  hideTrial = false,
}: {
  plans: Plan[];
  cycle: BillingCycle;
  currentPlanCode?: string | null;
  actionLabel?: (plan: Plan) => string;
  onAction?: (plan: Plan) => void;
  pendingCode?: string | null;
  hideTrial?: boolean;
}) {
  const { t } = useLanguage();
  const visible = plans.filter((p) => p.isActive && (!hideTrial || p.code !== "trial"));
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {visible.map((plan) => {
        const price = cycle === "monthly" ? plan.priceMonthlyPaise : plan.priceYearlyPaise;
        const isCurrent = currentPlanCode === plan.code;
        const featured = plan.code === "growth";
        const rows: Array<[string, boolean]> = [
          [t(`${limitText(plan.maxShops, t)} branch(es)`, `${limitText(plan.maxShops, t)} கிளை(கள்)`), true],
          [t(`${limitText(plan.maxUsers, t)} users`, `${limitText(plan.maxUsers, t)} பயனர்கள்`), true],
          [t(`${limitText(plan.maxBillsPerMonth, t)} bills / month`, `${limitText(plan.maxBillsPerMonth, t)} பில்கள் / மாதம்`), true],
          [t(`${limitText(plan.maxWhatsappPerMonth, t)} WhatsApp / month`, `${limitText(plan.maxWhatsappPerMonth, t)} WhatsApp / மாதம்`), true],
          [t("Multi-branch", "பல கிளைகள்"), plan.features.multiShop],
          [t("WhatsApp bills (QR connect)", "WhatsApp பில்கள் (QR இணைப்பு)"), plan.features.whatsappWeb],
          [t("PDF reports & bills", "PDF அறிக்கைகள் & பில்கள்"), plan.features.reportsPdf],
          [t("Staff & daily-wage labour", "பணியாளர் & தினக்கூலி தொழிலாளர்"), Boolean(plan.features.staffLabour)],
          [t("Vehicles & loads", "வாகனங்கள் & லோடுகள்"), Boolean(plan.features.vehicles)],
          [t("Profit & Loss report", "இலாப நட்ட அறிக்கை"), Boolean(plan.features.profitLoss)],
          [t("OCR bill scanning", "OCR பில் ஸ்கேன்"), plan.features.ocr],
          [t("Priority support", "முன்னுரிமை ஆதரவு"), Boolean(plan.features.prioritySupport)],
        ];
        return (
          <Card
            key={plan.code}
            className={`flex min-w-0 flex-col ${featured ? "border-teal-500 shadow-md ring-1 ring-teal-500" : ""}`}
          >
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-lg">{plan.name}</CardTitle>
                {featured && <Badge className="bg-teal-600 text-white">{t("Popular", "பிரபலம்")}</Badge>}
                {isCurrent && <Badge variant="outline">{t("Current plan", "தற்போதைய திட்டம்")}</Badge>}
              </div>
              <p className="text-sm text-muted-foreground">{
                plan.code === "starter" ? t("1 branch — POS, bills, collections & WhatsApp bills", "1 கிளை — POS, பில்கள், வசூல் & WhatsApp பில்கள்")
                : plan.code === "growth" ? t("Multi-branch + staff/labour, vehicles, reports & P&L", "பல கிளைகள் + பணியாளர்/தொழிலாளர், வாகனம், அறிக்கைகள் & இலாப நட்டம்")
                : plan.code === "enterprise" ? t("Everything unlimited + priority support", "அனைத்தும் வரம்பற்றது + முன்னுரிமை ஆதரவு")
                : plan.description
              }</p>
              <div className="pt-2">
                <span className="text-3xl font-extrabold tracking-tight" style={{ color: "#0B1F3A" }}>
                  {price === 0 ? t("Free", "இலவசம்") : formatPaise(price)}
                </span>
                {price > 0 && (
                  <span className="text-sm text-muted-foreground">
                    {" / "}{cycle === "monthly" ? t("month", "மாதம்") : t("year", "ஆண்டு")}
                  </span>
                )}
                {price > 0 && cycle === "yearly" && (
                  <div className="text-xs font-semibold text-teal-700">
                    {t("2 months free vs monthly", "மாதாந்திரத்தை விட 2 மாதங்கள் இலவசம்")}
                  </div>
                )}
              </div>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col gap-4">
              <ul className="flex-1 space-y-2 text-sm">
                {rows.map(([label, ok]) => (
                  <li key={label} className={`flex items-start gap-2 ${ok ? "" : "text-muted-foreground"}`}>
                    {ok
                      ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
                      : <Minus className="mt-0.5 h-4 w-4 shrink-0" />}
                    <span className="min-w-0">{label}</span>
                  </li>
                ))}
              </ul>
              {onAction && actionLabel && (
                <Button
                  className="touch-48 w-full bg-teal-600 text-white hover:bg-teal-700"
                  disabled={pendingCode === plan.code}
                  onClick={() => onAction(plan)}
                >
                  {pendingCode === plan.code && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {actionLabel(plan)}
                </Button>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

export function PlaceholderPriceNote() {
  const { t } = useLanguage();
  return (
    <p className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">
      {t(PLACEHOLDER_PRICE_NOTE_EN, PLACEHOLDER_PRICE_NOTE_TA)}
    </p>
  );
}
