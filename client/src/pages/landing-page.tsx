import { Link, useLocation } from "wouter";
import {
  ArrowRight, BarChart3, LayoutGrid, MessageCircle, Printer, Store, Truck, Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LanguageToggle } from "@/components/language-toggle";
import { PlanCards, PlaceholderPriceNote, usePlans } from "@/components/plan-cards";
import { useLanguage } from "@/lib/language-context";
import { TRADE_TYPES, TRADE_TYPE_INFO } from "@shared/trade-types";
import { BrandLogo } from "@/components/brand-logo";

export function PublicShell({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage();
  return (
    <div className="min-h-dvh overflow-x-hidden bg-slate-50">
      <header className="sticky top-0 z-40 border-b border-white/10 text-white" style={{ background: "#0B1F3A" }}>
        <div className="mx-auto flex max-w-6xl flex-nowrap items-center gap-2 px-3 py-2.5 sm:gap-4 sm:px-4 sm:py-3">
          <Link href="/" className="flex min-w-0 items-center gap-2 font-extrabold tracking-tight">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-500/20 sm:h-10 sm:w-10">
              <BrandLogo className="h-6 w-6 text-white" />
            </span>
            <span className="truncate text-[15px] sm:text-base">Mandi<span className="text-teal-300">Pro</span></span>
          </Link>
          <nav className="ml-auto flex shrink-0 flex-nowrap items-center gap-1 text-sm font-semibold sm:gap-2" aria-label="Public">
            <Link href="/pricing" className="hidden min-h-[44px] items-center rounded-lg px-3 py-2 hover:bg-white/10 sm:flex">
              {t("Pricing", "விலை")}
            </Link>
            <Link href="/auth" className="flex min-h-[44px] items-center whitespace-nowrap rounded-lg px-2 py-2 hover:bg-white/10 sm:px-3">
              {t("Sign in", "உள் நுழை")}
            </Link>
            <LanguageToggle />
            <Button asChild className="touch-48 hidden bg-teal-500 font-bold text-white hover:bg-teal-400 md:inline-flex">
              <Link href="/signup">{t("Start free trial", "இலவச சோதனை தொடங்கு")}</Link>
            </Button>
          </nav>
        </div>
      </header>
      <main>{children}</main>
      <footer className="border-t bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-2 px-4 py-6 text-sm text-muted-foreground sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          <span className="font-semibold text-slate-700">MandiPro <span className="font-normal text-slate-500">· Commission Market PRO</span></span>
          <span>{t("Built for commission agents & traders in every market.", "அனைத்து சந்தைகளிலும் உள்ள கமிஷன் முகவர்கள் & வர்த்தகர்களுக்காக உருவாக்கப்பட்டது.")}</span>
          <span className="flex flex-wrap gap-x-4 gap-y-1 sm:ml-auto">
            <Link href="/pricing" className="hover:text-teal-700">{t("Pricing", "விலை")}</Link>
            <Link href="/auth" className="hover:text-teal-700">{t("Sign in", "உள் நுழை")}</Link>
            <Link href="/signup" className="hover:text-teal-700">{t("Start free trial", "இலவச சோதனை")}</Link>
          </span>
        </div>
      </footer>
    </div>
  );
}

export default function LandingPage() {
  const { t } = useLanguage();
  const [, setLocation] = useLocation();
  const { plans, isLoading, isFallback } = usePlans();

  const features = [
    {
      icon: LayoutGrid,
      title: t("Tile-based POS", "டைல் அடிப்படையிலான POS"),
      body: t(
        "Tap product tiles, enter quantity and rate, done. Bulk allotment entry for the morning auction, fast billing on phone or counter PC.",
        "பொருள் டைல்களைத் தட்டி, அளவு மற்றும் விலையை உள்ளிடுங்கள். காலை ஏலத்திற்கு மொத்த ஒதுக்கீடு பதிவு, வேகமான பில்லிங்.",
      ),
    },
    {
      icon: Printer,
      title: t("Tamil + English bills", "தமிழ் + ஆங்கில பில்கள்"),
      body: t(
        "Proper Tamil in printed bills, PDFs and reports — your shop name, GST and header on every bill.",
        "அச்சிட்ட பில்கள், PDF மற்றும் அறிக்கைகளில் சரியான தமிழ் — ஒவ்வொரு பில்லிலும் உங்கள் கடை பெயர் மற்றும் GST.",
      ),
    },
    {
      icon: MessageCircle,
      title: t("WhatsApp bills via QR", "QR மூலம் WhatsApp பில்கள்"),
      body: t(
        "Connect your own shop WhatsApp by scanning a QR code. Bills, receipts and reminders only — no bulk marketing messages.",
        "QR குறியீட்டை ஸ்கேன் செய்து உங்கள் வணிக WhatsApp-ஐ இணைக்கவும். பில்கள், ரசீதுகள், நினைவூட்டல்கள் மட்டும் — மொத்த விளம்பர செய்திகள் இல்லை.",
      ),
    },
    {
      icon: Store,
      title: t("One shop, all branches", "ஒரு கடை, அனைத்து கிளைகள்"),
      body: t(
        "Run every branch from one shop account, with staff roles for cashier, salesman, accountant and manager.",
        "ஒரு வணிகக் கணக்கிலிருந்து அனைத்து கிளைகளையும் நிர்வகிக்கவும்; காசாளர், விற்பனையாளர், கணக்காளர், மேலாளர் பதவிகளுடன்.",
      ),
    },
    {
      icon: Users,
      title: t("Staff, labour & vehicles", "பணியாளர்கள், கூலி & வாகனங்கள்"),
      body: t(
        "Daily-wage muster and wage payment, staff attendance and salary, load trips, fuel and vehicle documents.",
        "தினக்கூலி வருகை மற்றும் கூலி வழங்கல், பணியாளர் வருகை மற்றும் சம்பளம், லோடு பயணங்கள், எரிபொருள் மற்றும் வாகன ஆவணங்கள்.",
      ),
    },
    {
      icon: Truck,
      title: t("Commission bill & net balance", "கமிஷன் பில் & நிகர இருப்பு"),
      body: t(
        "Supplier commission bills with market fee, transport, loading and packing breakup — and a net balance report grouped by place.",
        "சந்தை கட்டணம், போக்குவரத்து, ஏற்றுக் கூலி மற்றும் பேக்கிங் விவரங்களுடன் சப்ளையர் கமிஷன் பில்கள் — இடம் வாரியாக நிகர இருப்பு அறிக்கை.",
      ),
    },
    {
      icon: BarChart3,
      title: t("Collections & reports", "வசூல் & அறிக்கைகள்"),
      body: t(
        "Customer balances, supplier payments, commission and day-end reports without a notebook.",
        "வாடிக்கையாளர் இருப்பு, சப்ளையர் பணம், கமிஷன் மற்றும் நாள் இறுதி அறிக்கைகள் — நோட்டு புத்தகம் இல்லாமல்.",
      ),
    },
  ];

  return (
    <PublicShell>
      {/* Hero */}
      <section className="text-white" style={{ background: "linear-gradient(150deg,#071426 0%,#0B1F3A 55%,#0D9488 140%)" }}>
        <div className="mx-auto max-w-6xl px-4 py-10 sm:py-14 md:py-20">
          <p className="ent-chip bg-teal-500/20 text-teal-200">
            {t("For commission agents & traders — fish, fruit, vegetable & every market", "கமிஷன் முகவர்கள் & வர்த்தகர்களுக்கு — மீன், பழம், காய்கறி & அனைத்து சந்தைகளும்")}
          </p>
          <h1 className="mt-4 max-w-3xl text-[28px] font-extrabold leading-[1.15] tracking-tight sm:text-4xl md:text-5xl">
            {t(
              "Billing, collections and commission — built for every market trade.",
              "பில்லிங், வசூல் மற்றும் கமிஷன் — அனைத்து சந்தை வர்த்தகத்திற்காகவும் உருவாக்கப்பட்டது.",
            )}
          </h1>
          <p className="mt-4 max-w-2xl text-base text-slate-200 md:text-lg">
            {t(
              "Start with a 14-day free trial. Add your products and customers, connect WhatsApp, and print your first Tamil bill today — no card required.",
              "14 நாள் இலவச சோதனையில் தொடங்குங்கள். பொருட்கள் மற்றும் வாடிக்கையாளர்களைச் சேர்த்து, WhatsApp இணைத்து, இன்றே முதல் தமிழ் பில்லை அச்சிடுங்கள் — கார்டு தேவையில்லை.",
            )}
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Button asChild size="lg" className="touch-48 w-full bg-teal-500 font-bold text-white hover:bg-teal-400 sm:w-auto">
              <Link href="/signup">
                {t("Start free trial", "இலவச சோதனை தொடங்கு")} <ArrowRight className="ml-2 h-5 w-5" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="touch-48 w-full border-white/40 bg-transparent font-bold text-white hover:bg-white/10 hover:text-white sm:w-auto">
              <Link href="/pricing">{t("See pricing", "விலையைப் பார்")}</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* Trade types */}
      <section className="border-b bg-white">
        <div className="mx-auto max-w-6xl px-4 py-8">
          <h2 className="text-lg font-extrabold tracking-tight" style={{ color: "#0B1F3A" }}>
            {t("One system for every commission market", "ஒவ்வொரு கமிஷன் சந்தைக்கும் ஒரே அமைப்பு")}
          </h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {TRADE_TYPES.filter((c) => c !== "other").map((code) => (
              <Link key={code} href="/signup"
                className="rounded-full border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-semibold text-slate-700 hover:border-teal-500 hover:text-teal-700">
                {t(TRADE_TYPE_INFO[code].labelEn, TRADE_TYPE_INFO[code].labelTa)}
              </Link>
            ))}
          </div>
          <p className="mt-3 text-sm text-muted-foreground">
            {t("Choose your trade at signup — product masters, units (kg, box, crate, bag, dozen, bundle, quintal) and charge heads are set up for your market automatically.",
               "பதிவில் உங்கள் வர்த்தகத்தைத் தேர்ந்தெடுங்கள் — பொருட்கள், அளவுகள் (கிலோ, பெட்டி, கிரேட், மூட்டை, டஜன், கட்டு, குவிண்டால்) மற்றும் கட்டணங்கள் உங்கள் சந்தைக்கு தானாக அமைக்கப்படும்.")}
          </p>
        </div>
      </section>

      {/* Features */}
      <section className="mx-auto max-w-6xl px-4 py-10 sm:py-12">
        <h2 className="text-2xl font-extrabold tracking-tight" style={{ color: "#0B1F3A" }}>
          {t("Everything the counter needs", "கவுண்டருக்குத் தேவையான அனைத்தும்")}
        </h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <Card key={f.title} className="min-w-0">
              <CardContent className="space-y-2 p-5">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                  <f.icon className="h-6 w-6" />
                </span>
                <h3 className="font-bold">{f.title}</h3>
                <p className="text-sm text-muted-foreground">{f.body}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Pricing teaser */}
      <section className="mx-auto max-w-6xl space-y-4 px-4 pb-14">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-2xl font-extrabold tracking-tight" style={{ color: "#0B1F3A" }}>
            {t("Simple plans", "எளிய திட்டங்கள்")}
          </h2>
          <Link href="/pricing" className="font-semibold text-teal-700 hover:underline">
            {t("Compare plans", "திட்டங்களை ஒப்பிடு")} →
          </Link>
        </div>
        {isLoading ? (
          <div className="ent-loading"><span className="h-6 w-6 animate-spin rounded-full border-[3px] border-teal-100 border-t-teal-600" />{t("Loading plans…", "திட்டங்கள் ஏற்றப்படுகின்றன…")}</div>
        ) : (
          <PlanCards
            plans={plans}
            cycle="monthly"
            actionLabel={(p) => (p.code === "trial" ? t("Start free trial", "இலவச சோதனை தொடங்கு") : t("Start with trial", "சோதனையில் தொடங்கு"))}
            onAction={() => setLocation("/signup")}
          />
        )}
        {isFallback && (
          <p className="text-sm text-muted-foreground">
            {t("Live pricing could not be loaded; showing placeholder plans.", "நேரடி விலையை ஏற்ற முடியவில்லை; தற்காலிக திட்டங்கள் காட்டப்படுகின்றன.")}
          </p>
        )}
        <PlaceholderPriceNote />
      </section>
    </PublicShell>
  );
}
