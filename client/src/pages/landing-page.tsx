import { Link, useLocation } from "wouter";
import {
  BarChart3, LayoutGrid, MessageCircle, Printer, Store, Truck, Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { BrandLogo, BRAND_DESCRIPTOR_EN, BRAND_DESCRIPTOR_TA } from "@/components/brand-logo";
import { LanguageToggle } from "@/components/language-toggle";
import { LoginForm } from "@/components/login-form";
import { useLanguage } from "@/lib/language-context";
import { TRADE_TYPES, TRADE_TYPE_INFO } from "@shared/trade-types";

export function PublicShell({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage();
  return (
    <div className="min-h-dvh overflow-x-hidden bg-slate-50">
      <header className="sticky top-0 z-40 border-b border-white/10 text-white" style={{ background: "#0B1F3A" }}>
        <div className="mx-auto flex max-w-6xl flex-nowrap items-center gap-2 px-3 py-2.5 sm:gap-4 sm:px-4 sm:py-3">
          <Link href="/" className="flex min-w-0 items-center gap-2 font-extrabold tracking-tight">
            <BrandLogo className="h-9 w-9 shrink-0 sm:h-10 sm:w-10" />
            <span className="truncate text-[15px] sm:text-base">Sandhai<span className="text-teal-300">Book</span></span>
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
          <span className="font-semibold text-slate-700">SandhaiBook · {t(BRAND_DESCRIPTOR_EN, BRAND_DESCRIPTOR_TA)}</span>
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
      {/* Hero + login */}
      <section className="text-white" style={{ background: "linear-gradient(150deg,#071426 0%,#0B1F3A 55%,#0D9488 140%)" }}>
        <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-8 sm:py-12 lg:grid-cols-[1.15fr_420px] lg:py-16">
          <div className="order-2 lg:order-1">
            <p className="ent-chip bg-teal-500/20 text-teal-200">
              {t("For commission agents & traders — fish, fruit, vegetable & every market", "கமிஷன் முகவர்கள் & வர்த்தகர்களுக்கு — மீன், பழம், காய்கறி & அனைத்து சந்தைகளும்")}
            </p>
            <h1 className="mt-4 text-[28px] font-extrabold leading-[1.15] tracking-tight sm:text-4xl md:text-5xl">
              {t("Billing, collections and commission — built for every market trade.",
                 "பில்லிங், வசூல் மற்றும் கமிஷன் — அனைத்து சந்தை வர்த்தகத்திற்காகவும் உருவாக்கப்பட்டது.")}
            </h1>
            <p className="mt-4 max-w-xl text-base text-slate-200 md:text-lg">
              {t("Tile POS, Tamil + English bills, WhatsApp bills from your own number, supplier commission, net balance and reports — one shop account for all branches.",
                 "டைல் POS, தமிழ் + ஆங்கில பில்கள், உங்கள் எண்ணிலிருந்து WhatsApp பில்கள், சப்ளையர் கமிஷன், நிகர இருப்பு மற்றும் அறிக்கைகள் — அனைத்து கிளைகளுக்கும் ஒரே கடைக் கணக்கு.")}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-semibold text-teal-100">
              <span>{t("Basic ₹999/mo", "அடிப்படை ₹999/மாதம்")}</span>
              <span>{t("Pro ₹1,999/mo", "ப்ரோ ₹1,999/மாதம்")}</span>
              <span>{t("Premium ₹2,999/mo", "பிரீமியம் ₹2,999/மாதம்")}</span>
              <Link href="/pricing" className="underline underline-offset-4 hover:text-white">{t("Compare plans", "திட்டங்களை ஒப்பிடு")}</Link>
            </div>
            <p className="mt-3 text-sm text-slate-300">{t("14-day free trial · No card required", "14 நாள் இலவச சோதனை · கார்டு தேவையில்லை")}</p>
          </div>
          <div className="order-1 lg:order-2">
            <div className="rounded-2xl bg-white p-5 text-slate-900 shadow-[0_16px_40px_rgba(0,0,0,0.35)] sm:p-6">
              <div className="mb-5 flex items-center gap-3">
                <BrandLogo className="h-12 w-12 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-xl font-extrabold tracking-tight" style={{ color: "#0B1F3A" }}>{t("Welcome back", "மீண்டும் வரவேற்கிறோம்")}</h2>
                  <p className="truncate text-sm text-muted-foreground">{t("Sign in to your shop", "உங்கள் கடையில் உள் நுழையவும்")}</p>
                </div>
                <span className="ml-auto shrink-0"><LanguageToggle /></span>
              </div>
              <LoginForm idPrefix="landing" />
            </div>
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

      {/* Pricing strip */}
      <section className="mx-auto max-w-6xl px-4 pb-14">
        <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border bg-white p-6 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-xl font-extrabold tracking-tight" style={{ color: "#0B1F3A" }}>{t("Simple plans from ₹999/month", "மாதம் ₹999 முதல் எளிய திட்டங்கள்")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t("Basic ₹999 · Pro ₹1,999 · Premium ₹2,999 — yearly = 10 months. Start with a 14-day free trial.", "அடிப்படை ₹999 · ப்ரோ ₹1,999 · பிரீமியம் ₹2,999 — ஆண்டு = 10 மாதங்கள். 14 நாள் இலவச சோதனையில் தொடங்குங்கள்.")}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild className="touch-48 bg-teal-600 font-bold text-white hover:bg-teal-700"><Link href="/signup">{t("Start free trial", "இலவச சோதனை தொடங்கு")}</Link></Button>
            <Button asChild variant="outline" className="touch-48 font-bold"><Link href="/pricing">{t("See pricing", "விலையைப் பார்")}</Link></Button>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
