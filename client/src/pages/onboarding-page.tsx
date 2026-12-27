import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import {
  ArrowRight, CheckCircle2, Circle, Clock, Store, Package, MessageCircle, Receipt, Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useAuth } from "@/hooks/use-auth";
import { useEntitlements } from "@/hooks/use-entitlements";
import { useLanguage } from "@/lib/language-context";
import { apiJson } from "@/lib/queryClient";
import { formatDate } from "@/types/api";

interface OnboardingState {
  hasProducts?: boolean;
  hasCustomers?: boolean;
  whatsappConnected?: boolean;
  whatsappConfigured?: boolean;
  hasFirstBill?: boolean;
  counts?: { products?: number; customers?: number; bills?: number; [k: string]: unknown };
}

export default function OnboardingPage() {
  const { t } = useLanguage();
  const { tenant, isTenantAdmin } = useAuth();
  const ent = useEntitlements();

  const { data, isLoading, isError } = useQuery({
    queryKey: ["/api/tenant/onboarding"],
    queryFn: () => apiJson<OnboardingState>("GET", "/api/tenant/onboarding"),
    retry: false,
  });

  const counts = data?.counts ?? {};
  const steps = [
    {
      key: "products",
      icon: Package,
      done: data?.hasProducts ?? (counts.products ?? 0) > 0,
      title: t("Add your products", "உங்கள் பொருட்களைச் சேர்க்கவும்"),
      body: t(
        "English + Tamil names and rates. These become the tiles on your POS screen.",
        "ஆங்கிலம் + தமிழ் பெயர்கள் மற்றும் விலைகள். இவை உங்கள் POS திரையில் டைல்களாக மாறும்.",
      ),
      href: "/masters",
      cta: t("Open Master Data", "மாஸ்டர் தரவைத் திற"),
      count: counts.products,
    },
    {
      key: "customers",
      icon: Users,
      done: data?.hasCustomers ?? (counts.customers ?? 0) > 0,
      title: t("Add customers", "வாடிக்கையாளர்களைச் சேர்க்கவும்"),
      body: t(
        "Regular buyers with mobile numbers, so balances and WhatsApp bills reach the right person.",
        "மொபைல் எண்களுடன் வழக்கமான வாங்குபவர்கள் — இருப்பு மற்றும் WhatsApp பில்கள் சரியான நபரைச் சென்றடையும்.",
      ),
      href: "/masters",
      cta: t("Add customers", "வாடிக்கையாளர்களைச் சேர்"),
      count: counts.customers,
    },
    {
      key: "whatsapp",
      icon: MessageCircle,
      done: !!(data?.whatsappConnected ?? data?.whatsappConfigured),
      title: t("Connect WhatsApp (QR)", "WhatsApp இணைக்கவும் (QR)"),
      body: t(
        "Scan the QR with your business phone. Bills, receipts and reminders only — no bulk messages.",
        "உங்கள் வணிக தொலைபேசியால் QR-ஐ ஸ்கேன் செய்யவும். பில்கள், ரசீதுகள், நினைவூட்டல்கள் மட்டும் — மொத்த செய்திகள் இல்லை.",
      ),
      href: "/settings/whatsapp?tab=connection",
      cta: t("Connect WhatsApp", "WhatsApp இணை"),
      count: undefined,
    },
    {
      key: "bill",
      icon: Receipt,
      done: data?.hasFirstBill ?? (counts.bills ?? 0) > 0,
      title: t("Create your first bill", "உங்கள் முதல் பில்லை உருவாக்கவும்"),
      body: t(
        "Open the tile POS, tap a product, enter quantity and rate, and print or WhatsApp the bill.",
        "டைல் POS-ஐத் திறந்து, மீனைத் தட்டி, கிலோ மற்றும் விலையை உள்ளிட்டு, பில்லை அச்சிடவும் அல்லது WhatsApp செய்யவும்.",
      ),
      href: "/pos",
      cta: t("Open POS", "POS திற"),
      count: counts.bills,
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const percent = Math.round((doneCount / steps.length) * 100);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5">
      <div>
        <h1 className="ent-page-title">
          {tenant?.name
            ? t(`Welcome, ${tenant.name}`, `வரவேற்கிறோம், ${tenant.name}`)
            : t("Get started", "தொடங்குங்கள்")}
        </h1>
        <p className="ent-page-subtitle">
          {t(
            "Four quick steps and your shop is ready for the morning rush.",
            "நான்கு எளிய படிகள் — உங்கள் கடை காலை அவசரத்திற்குத் தயார்.",
          )}
        </p>
      </div>

      <Card>
        <CardContent className="space-y-3 p-5">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-bold">
              {t(`${doneCount} of ${steps.length} done`, `${steps.length}-இல் ${doneCount} முடிந்தது`)}
            </span>
            {ent.isTrial && (
              <span className="ent-chip-info">
                <Clock className="h-3.5 w-3.5" />
                {ent.trialDaysLeft !== null
                  ? t(`Free trial — ${Math.max(ent.trialDaysLeft, 0)} day(s) left`, `இலவச சோதனை — ${Math.max(ent.trialDaysLeft, 0)} நாள்(கள்) மீதம்`)
                  : t(`Free trial ends ${formatDate(ent.subscription?.trialEndsAt)}`, `இலவச சோதனை ${formatDate(ent.subscription?.trialEndsAt)} முடிகிறது`)}
              </span>
            )}
            {isTenantAdmin && (
              <Button asChild variant="outline" size="sm" className="ml-auto">
                <Link href="/billing">{t("Plans & billing", "திட்டங்கள் & பில்லிங்")}</Link>
              </Button>
            )}
          </div>
          <Progress value={percent} aria-label={t("Onboarding progress", "தொடக்க முன்னேற்றம்")} />
          {isError && (
            <p className="text-sm text-muted-foreground">
              {t(
                "We could not load your setup status; the steps below still work.",
                "உங்கள் அமைப்பு நிலையை ஏற்ற முடியவில்லை; கீழே உள்ள படிகள் இன்னும் வேலை செய்யும்.",
              )}
            </p>
          )}
        </CardContent>
      </Card>

      <div className="space-y-3">
        {steps.map((step, i) => (
          <Card key={step.key} className={step.done ? "border-teal-200 bg-teal-50/40" : undefined}>
            <CardContent className="flex flex-wrap items-center gap-4 p-5">
              {isLoading ? (
                <Circle className="h-7 w-7 shrink-0 animate-pulse text-slate-300" />
              ) : step.done ? (
                <CheckCircle2 className="h-7 w-7 shrink-0 text-teal-600" />
              ) : (
                <Circle className="h-7 w-7 shrink-0 text-slate-300" />
              )}
              <div className="min-w-0 flex-1 basis-56">
                <div className="flex flex-wrap items-center gap-2 font-bold">
                  <step.icon className="h-5 w-5 text-teal-700" />
                  {i + 1}. {step.title}
                  {typeof step.count === "number" && step.count > 0 && (
                    <span className="ent-chip-neutral">{step.count}</span>
                  )}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{step.body}</p>
              </div>
              <Button
                asChild
                variant={step.done ? "outline" : "default"}
                className={step.done ? "touch-48" : "touch-48 bg-teal-600 text-white hover:bg-teal-700"}
              >
                <Link href={step.href}>
                  {step.done ? t("Review", "மதிப்பாய்வு") : step.cta}
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      {doneCount === steps.length && !isLoading && (
        <Card className="border-teal-300 bg-teal-50">
          <CardHeader>
            <CardTitle className="text-teal-900">
              {t("You are all set!", "அனைத்தும் தயார்!")}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button asChild className="touch-48 bg-teal-600 text-white hover:bg-teal-700">
              <Link href="/pos">{t("Start billing", "பில்லிங் தொடங்கு")}</Link>
            </Button>
            <Button asChild variant="outline" className="touch-48">
              <Link href="/">{t("Go to dashboard", "டாஷ்போர்டிற்குச் செல்")}</Link>
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
