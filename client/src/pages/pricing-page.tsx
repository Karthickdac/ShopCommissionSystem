import { useState } from "react";
import { Link, useLocation } from "wouter";
import { PublicShell } from "./landing-page";
import {
  CycleToggle, PlanCards, PlaceholderPriceNote, usePlans, type BillingCycle,
} from "@/components/plan-cards";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/lib/language-context";

export default function PricingPage() {
  const { t } = useLanguage();
  const { user, isPlatformAdmin, isTenantAdmin, plan } = useAuth();
  const [, setLocation] = useLocation();
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  const { plans, isLoading, isFallback } = usePlans();

  return (
    <PublicShell>
      <section className="mx-auto max-w-6xl space-y-5 px-4 py-8 sm:py-12">
        <div className="space-y-2 text-center">
          <h1 className="text-3xl font-extrabold tracking-tight" style={{ color: "#0B1F3A" }}>
            {t("Pricing", "விலை")}
          </h1>
          <p className="mx-auto max-w-2xl text-muted-foreground">
            {t(
              "Every shop starts with a 14-day free trial — no card required. Pick a plan when you are ready; your data stays yours either way.",
              "ஒவ்வொரு வணிகமும் 14 நாள் இலவச சோதனையில் தொடங்குகிறது — கார்டு தேவையில்லை. தயாரானதும் திட்டத்தைத் தேர்ந்தெடுக்கவும்.",
            )}
          </p>
          <div className="pt-2">
            <CycleToggle cycle={cycle} onChange={setCycle} />
          </div>
        </div>

        {isLoading ? (
          <div className="ent-loading">
            <span className="h-6 w-6 animate-spin rounded-full border-[3px] border-teal-100 border-t-teal-600" />
            {t("Loading plans…", "திட்டங்கள் ஏற்றப்படுகின்றன…")}
          </div>
        ) : (
          <PlanCards
            plans={plans}
            cycle={cycle}
            currentPlanCode={plan?.code}
            actionLabel={(p) =>
              isPlatformAdmin
                ? t("Platform console", "பிளாட்ஃபார்ம்")
                : user && isTenantAdmin
                  ? p.code === "trial"
                    ? t("Go to billing", "பில்லிங்கிற்குச் செல்")
                    : t("Upgrade in Billing", "பில்லிங்கில் மேம்படுத்து")
                  : user
                    ? t("Go to dashboard", "டாஷ்போர்டிற்குச் செல்")
                    : t("Start free trial", "இலவச சோதனை தொடங்கு")
            }
            onAction={() =>
              setLocation(
                isPlatformAdmin ? "/platform" : user && isTenantAdmin ? "/billing" : user ? "/" : "/signup",
              )
            }
          />
        )}

        {isFallback && (
          <p className="text-center text-sm text-muted-foreground">
            {t(
              "Live pricing could not be loaded right now; the placeholder plans above are shown instead.",
              "நேரடி விலையை இப்போது ஏற்ற முடியவில்லை; மேலே தற்காலிக திட்டங்கள் காட்டப்படுகின்றன.",
            )}
          </p>
        )}
        <PlaceholderPriceNote />
        <p className="text-center text-sm text-muted-foreground">
          {t("Already have an account?", "ஏற்கனவே கணக்கு உள்ளதா?")}{" "}
          <Link href="/auth" className="font-semibold text-teal-700 hover:underline">
            {t("Sign in", "உள் நுழை")}
          </Link>
          {" · "}
          {t("Enterprise needs custom limits?", "Enterprise-க்கு தனிப்பயன் வரம்புகள் தேவையா?")}{" "}
          {t("Start the trial and contact us from Billing.", "சோதனையைத் தொடங்கி பில்லிங்கிலிருந்து தொடர்பு கொள்ளவும்.")}
        </p>
      </section>
    </PublicShell>
  );
}
