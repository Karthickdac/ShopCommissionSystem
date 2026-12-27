import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import {
  AlertTriangle, CreditCard, Download, Loader2, Lock, MessageCircle, ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  CycleToggle, PlanCards, PlaceholderPriceNote, usePlans, type BillingCycle,
} from "@/components/plan-cards";
import { useAuth } from "@/hooks/use-auth";
import { useEntitlements, type LimitKey } from "@/hooks/use-entitlements";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { ApiError, apiJson, queryClient } from "@/lib/queryClient";
import {
  formatDate, formatPaise, normalizeFeatures, normalizeLimits, normalizePlans,
  normalizeUsage, type Plan, type SubscriptionInfo,
} from "@/types/api";

interface Invoice {
  id: number;
  invoiceNumber?: string;
  planCode?: string;
  billingCycle?: string;
  amountPaise?: number;
  taxPaise?: number;
  totalPaise?: number;
  currency?: string;
  status?: string;
  periodStart?: string;
  periodEnd?: string;
  dueAt?: string;
  paidAt?: string;
  createdAt?: string;
}

interface BillingPayload {
  configured?: boolean;
  testMode?: boolean;
  subscription?: SubscriptionInfo | null;
  plan?: unknown;
  plans?: unknown;
  usage?: unknown;
  limits?: unknown;
  features?: unknown;
  invoices?: Invoice[];
  effectiveStatus?: string;
  isReadOnly?: boolean;
  pricesArePlaceholders?: boolean;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

function loadRazorpayCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Could not load Razorpay checkout"));
    document.body.appendChild(script);
  });
}

const LIMIT_LABELS: Record<LimitKey, [string, string]> = {
  bills: ["Bills this month", "இந்த மாத பில்கள்"],
  whatsapp: ["WhatsApp messages this month", "இந்த மாத WhatsApp செய்திகள்"],
  shops: ["Branches", "கிளைகள்"],
  users: ["Users", "பயனர்கள்"],
};

export default function BillingPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const { user, isTenantAdmin, isPlatformAdmin, tenant } = useAuth();
  const ent = useEntitlements();
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  const [pendingCode, setPendingCode] = useState<string | null>(null);
  const [manualNote, setManualNote] = useState<string | null>(null);
  const publicPlans = usePlans();

  const billing = useQuery({
    queryKey: ["/api/billing/subscription"],
    queryFn: () => apiJson<BillingPayload>("GET", "/api/billing/subscription"),
    enabled: isTenantAdmin,
    retry: false,
  });

  const checkoutMutation = useMutation({
    mutationFn: async (plan: Plan) => {
      setManualNote(null);
      let data: Record<string, unknown>;
      try {
        data = await apiJson("POST", "/api/billing/checkout", { planCode: plan.code, cycle });
      } catch (err) {
        // 501 {configured:false} = online payments not set up yet: manual path.
        if (err instanceof ApiError && (err.status === 501 || err.code === "NOT_CONFIGURED")) {
          return { manual: true as const, message: err.message };
        }
        throw err;
      }
      if (!data?.configured || !data.keyId || !data.orderId) {
        return { manual: true as const, message: String(data?.error ?? "") };
      }
      await loadRazorpayCheckout();
      if (!window.Razorpay) throw new Error("Razorpay checkout unavailable");
      await new Promise<void>((resolve, reject) => {
        const rzp = new window.Razorpay!({
          key: data.keyId,
          order_id: data.orderId,
          amount: data.amount,
          currency: data.currency ?? "INR",
          name: "Commission Market PRO",
          description: `${plan.name} (${cycle})${data.invoiceNumber ? ` · ${data.invoiceNumber}` : ""}`,
          prefill: {
            name: user?.fullName ?? tenant?.name ?? "",
            email: user?.email ?? "",
            contact: user?.mobile ?? "",
          },
          theme: { color: "#0D9488" },
          handler: async (response: Record<string, string>) => {
            try {
              await apiJson("POST", "/api/billing/verify", {
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              });
              resolve();
            } catch (e) {
              reject(e instanceof Error ? e : new Error("Payment verification failed"));
            }
          },
          modal: { ondismiss: () => reject(new Error(t("Payment window closed. No charge was made.", "பணம் செலுத்தும் சாளரம் மூடப்பட்டது. கட்டணம் வசூலிக்கப்படவில்லை."))) },
        });
        rzp.open();
      });
      return { manual: false as const, message: "" };
    },
    onSuccess: (result) => {
      setPendingCode(null);
      if (result.manual) {
        setManualNote(result.message || null);
        billing.refetch();
        return;
      }
      queryClient.invalidateQueries({ queryKey: ["/api/user"] });
      queryClient.invalidateQueries({ queryKey: ["/api/billing/subscription"] });
      toast({
        title: t("Subscription active", "சந்தா செயலில் உள்ளது"),
        description: t("Thank you — your plan is now active.", "நன்றி — உங்கள் திட்டம் இப்போது செயலில் உள்ளது."),
      });
    },
    onError: (err: Error) => {
      setPendingCode(null);
      toast({ title: t("Checkout failed", "பணம் செலுத்துதல் தோல்வி"), description: err.message, variant: "destructive" });
    },
  });

  if (isPlatformAdmin) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardContent className="space-y-3 p-6 text-center">
          <ShieldCheck className="mx-auto h-10 w-10 text-purple-600" />
          <p className="font-bold">{t("Platform Admin", "பிளாட்ஃபார்ம் நிர்வாகி")}</p>
          <p className="text-sm text-muted-foreground">
            {t("Manage business subscriptions from the platform console.", "வணிக சந்தாக்களை பிளாட்ஃபார்ம் கன்சோலில் நிர்வகிக்கவும்.")}
          </p>
          <Button asChild className="bg-teal-600 text-white hover:bg-teal-700">
            <Link href="/platform">{t("Open platform console", "பிளாட்ஃபார்ம் கன்சோலைத் திற")}</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!isTenantAdmin) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardContent className="space-y-3 p-6 text-center">
          <Lock className="mx-auto h-10 w-10 text-slate-400" />
          <p className="font-bold">{t("Billing is managed by your Shop Admin", "பில்லிங்கை உங்கள் கடை நிர்வாகி நிர்வகிக்கிறார்")}</p>
          <p className="text-sm text-muted-foreground">
            {ent.isReadOnly
              ? t("The subscription needs renewal before new bills can be created. Please ask your Shop Admin to renew.", "புதிய பில்கள் உருவாக்க சந்தாவைப் புதுப்பிக்க வேண்டும். உங்கள் கடை நிர்வாகியிடம் கேளுங்கள்.")
              : t("Your current plan details are visible to the Shop Admin.", "தற்போதைய திட்ட விவரங்கள் கடை நிர்வாகிக்குத் தெரியும்.")}
          </p>
          <Button asChild variant="outline"><Link href="/">{t("Back to dashboard", "டாஷ்போர்டிற்குத் திரும்பு")}</Link></Button>
        </CardContent>
      </Card>
    );
  }

  const data = billing.data;
  const subscription = data?.subscription ?? ent.subscription;
  const effectiveStatus = data?.effectiveStatus ?? subscription?.effectiveStatus ?? subscription?.status ?? ent.effectiveStatus;
  const billingPlans = normalizePlans(data?.plans ? { plans: data.plans } : null);
  const plans = billingPlans.length > 0 ? billingPlans : publicPlans.plans;
  const usage = normalizeUsage(data?.usage) ?? ent.usage;
  const limits = data?.limits ? normalizeLimits(data.limits, data.plan) : ent.limits;
  void normalizeFeatures(data?.features); // features shown via plan cards
  const invoices = Array.isArray(data?.invoices) ? data.invoices : [];
  const configured = data?.configured === true;
  const isReadOnly = data?.isReadOnly ?? ent.isReadOnly;

  const limitValue = (key: LimitKey) =>
    !limits ? null
    : key === "bills" ? limits.maxBillsPerMonth
    : key === "whatsapp" ? limits.maxWhatsappPerMonth
    : key === "shops" ? limits.maxShops
    : limits.maxUsers;

  const handlePlanAction = (plan: Plan) => {
    if (plan.code === "enterprise") {
      setManualNote(
        t(
          "Enterprise is activated manually with custom limits. Contact the platform team (WhatsApp or phone) and we will set it up; your invoice will appear below.",
          "Enterprise தனிப்பயன் வரம்புகளுடன் கைமுறையாகச் செயல்படுத்தப்படுகிறது. பிளாட்ஃபார்ம் குழுவைத் தொடர்பு கொள்ளவும்; உங்கள் இன்வாய்ஸ் கீழே தோன்றும்.",
        ),
      );
      return;
    }
    setPendingCode(plan.code);
    checkoutMutation.mutate(plan);
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="ent-page-title">{t("Billing & subscription", "பில்லிங் & சந்தா")}</h1>
          <p className="ent-page-subtitle">
            {tenant?.name ? `${tenant.name} · ` : ""}
            {t("Plan, usage and invoices for your shop (business).", "உங்கள் வணிகத்திற்கான திட்டம், பயன்பாடு மற்றும் இன்வாய்ஸ்கள்.")}
          </p>
        </div>
        {data?.testMode && <Badge className="bg-amber-100 text-amber-800">{t("Razorpay test mode", "Razorpay சோதனை பயன்முறை")}</Badge>}
      </div>

      {(isReadOnly || ent.isPastDue) && (
        <div className="flex gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900" role="alert">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <span>
            <strong>
              {isReadOnly
                ? t("Read-only mode is on.", "படிக்க மட்டும் பயன்முறை இயக்கத்தில் உள்ளது.")
                : t("Payment past due.", "பணம் செலுத்த வேண்டிய தேதி கடந்துவிட்டது.")}
            </strong>{" "}
            {t(
              "Your data remains viewable and exportable. Activate a plan below and writing (new bills, edits) resumes immediately.",
              "உங்கள் தரவைப் பார்க்கவும் ஏற்றுமதி செய்யவும் முடியும். கீழே திட்டத்தைச் செயல்படுத்தினால் எழுதுதல் (புதிய பில்கள், திருத்தங்கள்) உடனே மீண்டும் தொடங்கும்.",
            )}
          </span>
        </div>
      )}

      {billing.isError && (
        <div className="ent-error" role="alert">
          {t("Could not load billing details. Your current plan summary below may be incomplete.", "பில்லிங் விவரங்களை ஏற்ற முடியவில்லை. கீழே உள்ள திட்டச் சுருக்கம் முழுமையாக இருக்காது.")}{" "}
          <button type="button" className="font-bold underline" onClick={() => billing.refetch()}>
            {t("Retry", "மீண்டும் முயற்சி")}
          </button>
        </div>
      )}

      {/* Current plan + usage */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">{t("Current plan", "தற்போதைய திட்டம்")}</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {billing.isLoading ? (
              <div className="ent-loading"><Loader2 className="h-5 w-5 animate-spin" />{t("Loading…", "ஏற்றுகிறது…")}</div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-2xl font-extrabold" style={{ color: "#0B1F3A" }}>
                    {ent.plan?.name ?? subscription?.planCode ?? t("No plan", "திட்டம் இல்லை")}
                  </span>
                  {effectiveStatus && (
                    <span className={isReadOnly ? "ent-chip-danger" : ent.isPastDue ? "ent-chip-warning" : "ent-chip-success"}>
                      {String(effectiveStatus).replace(/_/g, " ")}
                    </span>
                  )}
                </div>
                {ent.isTrial && (
                  <p>{t("Trial ends", "சோதனை முடிவு")}: <strong>{formatDate(subscription?.trialEndsAt)}</strong>
                    {ent.trialDaysLeft !== null && ` (${Math.max(ent.trialDaysLeft, 0)} ${t("day(s) left", "நாள்(கள்) மீதம்")})`}</p>
                )}
                {subscription?.currentPeriodEnd && !ent.isTrial && (
                  <p>{t("Current period ends / renewal", "தற்போதைய காலம் முடிவு / புதுப்பித்தல்")}: <strong>{formatDate(subscription.currentPeriodEnd)}</strong></p>
                )}
                {subscription?.graceEndsAt && (
                  <p>{t("Grace period ends", "சலுகை காலம் முடிவு")}: <strong>{formatDate(subscription.graceEndsAt)}</strong></p>
                )}
                {subscription?.cancelAtPeriodEnd && (
                  <p className="text-amber-700">{t("Cancels at period end.", "காலம் முடிவில் ரத்தாகும்.")}</p>
                )}
                <p className="text-muted-foreground">
                  {configured
                    ? t("Online payment via Razorpay is available.", "Razorpay மூலம் ஆன்லைன் பணம் செலுத்தலாம்.")
                    : t("Online payment is not switched on yet — plans are activated manually (see below).", "ஆன்லைன் பணம் இன்னும் இயக்கப்படவில்லை — திட்டங்கள் கைமுறையாகச் செயல்படுத்தப்படுகின்றன (கீழே பார்க்கவும்).")}
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">{t("Usage this period", "இந்தக் காலப் பயன்பாடு")}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {(["bills", "whatsapp", "shops", "users"] as LimitKey[]).map((key) => {
              const used = usage ? usage[key] : 0;
              const limit = limitValue(key);
              const percent = limit && limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
              const [en, ta] = LIMIT_LABELS[key];
              return (
                <div key={key} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-medium">{t(en, ta)}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {used.toLocaleString("en-IN")} / {limit === null ? t("Unlimited", "வரம்பற்றது") : limit.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <Progress value={limit === null ? 0 : percent} className={percent >= 100 ? "[&>div]:bg-red-500" : percent >= 80 ? "[&>div]:bg-amber-500" : undefined} />
                </div>
              );
            })}
            {!usage && (
              <p className="text-sm text-muted-foreground">{t("Usage will appear once billing data loads.", "பில்லிங் தரவு ஏற்றப்பட்டதும் பயன்பாடு தோன்றும்.")}</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Manual activation state */}
      {manualNote !== null && (
        <div className="flex gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900" role="status">
          <MessageCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <span>
            <strong>{t("Manual activation.", "கைமுறை செயல்படுத்தல்.")}</strong>{" "}
            {manualNote ||
              t(
                "Online checkout is not configured yet. Contact the platform admin (WhatsApp or phone) with your shop name and chosen plan — they will activate it and your invoice will appear in the history below. No payment is taken on this page right now.",
                "ஆன்லைன் பணம் இன்னும் அமைக்கப்படவில்லை. உங்கள் வணிகப் பெயர் மற்றும் தேர்ந்தெடுத்த திட்டத்துடன் பிளாட்ஃபார்ம் நிர்வாகியைத் தொடர்பு கொள்ளவும் — அவர்கள் செயல்படுத்துவார்கள், இன்வாய்ஸ் கீழே தோன்றும்.",
              )}
          </span>
        </div>
      )}

      {/* Plans */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold" style={{ color: "#0B1F3A" }}>
            {t("Choose a plan", "திட்டத்தைத் தேர்ந்தெடுக்கவும்")}
          </h2>
          <CycleToggle cycle={cycle} onChange={setCycle} />
        </div>
        {billing.isLoading ? (
          <div className="ent-loading"><Loader2 className="h-5 w-5 animate-spin" />{t("Loading plans…", "திட்டங்கள் ஏற்றப்படுகின்றன…")}</div>
        ) : plans.length === 0 ? (
          <p className="rounded-xl border bg-white px-4 py-6 text-center text-sm text-muted-foreground">
            {t("Plans are unavailable right now. Please contact the platform admin to activate or renew.", "திட்டங்கள் இப்போது கிடைக்கவில்லை. செயல்படுத்த அல்லது புதுப்பிக்க பிளாட்ஃபார்ம் நிர்வாகியைத் தொடர்பு கொள்ளவும்.")}
          </p>
        ) : (
          <PlanCards
            plans={plans}
            cycle={cycle}
            hideTrial
            currentPlanCode={subscription?.planCode ?? ent.planCode}
            pendingCode={pendingCode}
            actionLabel={(plan) =>
              plan.code === "enterprise"
                ? t("Contact for Enterprise", "Enterprise-க்கு தொடர்பு கொள்ளவும்")
                : subscription?.planCode === plan.code && !ent.isTrial
                  ? t("Renew this plan", "இந்தத் திட்டத்தைப் புதுப்பி")
                  : configured
                    ? t("Pay & activate", "பணம் செலுத்தி செயல்படுத்து")
                    : t("Request activation", "செயல்படுத்தக் கோரு")
            }
            onAction={handlePlanAction}
          />
        )}
        <PlaceholderPriceNote />
        {configured && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CreditCard className="h-4 w-4" />
            {t("Payments are processed by Razorpay. This app never stores your card details.", "பணம் Razorpay மூலம் செயலாக்கப்படுகிறது. உங்கள் கார்டு விவரங்கள் இங்கு சேமிக்கப்படாது.")}
            {data?.testMode && <strong className="text-amber-700">{t("Test mode — no real money moves.", "சோதனை பயன்முறை — உண்மையான பணம் நகராது.")}</strong>}
          </p>
        )}
      </div>

      {/* Invoices */}
      <Card>
        <CardHeader><CardTitle className="text-base">{t("Invoice history", "இன்வாய்ஸ் வரலாறு")}</CardTitle></CardHeader>
        <CardContent className="p-0 sm:p-6 sm:pt-0">
          {invoices.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              {t("No invoices yet. They will appear here after activation or renewal.", "இன்னும் இன்வாய்ஸ்கள் இல்லை. செயல்படுத்திய பிறகு இங்கு தோன்றும்.")}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("Invoice", "இன்வாய்ஸ்")}</TableHead>
                    <TableHead>{t("Plan", "திட்டம்")}</TableHead>
                    <TableHead>{t("Period", "காலம்")}</TableHead>
                    <TableHead className="text-right">{t("Total", "மொத்தம்")}</TableHead>
                    <TableHead>{t("Status", "நிலை")}</TableHead>
                    <TableHead>{t("Paid / Due", "செலுத்திய / செலுத்த வேண்டிய")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invoices.map((inv) => (
                    <TableRow key={inv.id}>
                      <TableCell className="whitespace-nowrap font-medium">{inv.invoiceNumber ?? `#${inv.id}`}</TableCell>
                      <TableCell className="whitespace-nowrap">{inv.planCode ?? "-"} {inv.billingCycle ? `(${inv.billingCycle})` : ""}</TableCell>
                      <TableCell className="whitespace-nowrap">{formatDate(inv.periodStart)} – {formatDate(inv.periodEnd)}</TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums">{formatPaise(inv.totalPaise ?? inv.amountPaise)}</TableCell>
                      <TableCell>
                        <span className={inv.status === "paid" ? "ent-chip-success" : inv.status === "overdue" ? "ent-chip-danger" : "ent-chip-neutral"}>
                          {inv.status ?? "-"}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{formatDate(inv.paidAt ?? inv.dueAt ?? inv.createdAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <p className="flex items-center gap-2 px-4 pb-4 pt-3 text-sm text-muted-foreground sm:px-0 sm:pb-0">
            <Download className="h-4 w-4" />
            {t("Need your full data?", "உங்கள் முழு தரவு தேவையா?")}{" "}
            <Link href="/settings/business" className="font-semibold text-teal-700 hover:underline">
              {t("Export from Shop Settings", "கடை அமைப்புகளில் இருந்து ஏற்றுமதி செய்")}
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
