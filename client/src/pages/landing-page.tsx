import { Link, useLocation } from "wouter";
import {
  BarChart3, LayoutGrid, MessageCircle, Printer, Store, Truck, Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { BrandLogo, BRAND_DESCRIPTOR_EN, BRAND_DESCRIPTOR_TA } from "@/components/brand-logo";
import { LanguageToggle } from "@/components/language-toggle";
import { LoginForm } from "@/components/login-form";
import { InstallAppButton } from "@/components/install-app";
import { useLanguage } from "@/lib/language-context";
import { useSeo } from "@/lib/seo";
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
            <InstallAppButton className="hidden sm:inline-flex" />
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
            <Link href="/#features" className="hover:text-teal-700">{t("Features", "அம்சங்கள்")}</Link>
            <Link href="/#faq" className="hover:text-teal-700">{t("FAQ", "கேள்விகள்")}</Link>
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
  useSeo({
    title: "SandhaiBook — Commission Market Software for Fish, Fruit & Vegetable Traders",
    description:
      "SandhaiBook is commission market software for fish, fruit and vegetable commission agents in Tamil Nadu — tile POS billing, WhatsApp bills in Tamil + English, customer balance, collections and supplier commission. Plans from ₹999/month, 14-day free trial.",
    path: "/",
  });

  // Visible FAQ. The English text MUST stay identical to the FAQPage
  // JSON-LD in client/index.html (Google requires schema = visible copy).
  const faqs = [
    {
      q: t("What is SandhaiBook?", "SandhaiBook என்றால் என்ன?"),
      a: t(
        "SandhaiBook is commission market software for commission agents and traders. It handles tile POS billing, supplier commission bills, customer balance and collections, WhatsApp bills, stock and reports in one shop account.",
        "SandhaiBook என்பது கமிஷன் முகவர்கள் மற்றும் வர்த்தகர்களுக்கான சந்தை கணக்கு மென்பொருள். டைல் POS பில்லிங், சப்ளையர் கமிஷன் பில்கள், வாடிக்கையாளர் இருப்பு மற்றும் வசூல், WhatsApp பில்கள், இருப்பு மற்றும் அறிக்கைகள் அனைத்தும் ஒரே கடைக் கணக்கில்.",
      ),
    },
    {
      q: t("Who is SandhaiBook for?", "SandhaiBook யாருக்கு?"),
      a: t(
        "Fish market, fruit market and vegetable market commission agents and traders — meen sandhai, pazha sandhai and kaai kari sandhai commission kadai — plus every other commission trade in Tamil Nadu and across India.",
        "மீன் சந்தை, பழச் சந்தை மற்றும் காய்கறிச் சந்தை கமிஷன் முகவர்கள் மற்றும் வர்த்தகர்களுக்கு — தமிழ்நாடு மற்றும் இந்தியா முழுவதும் உள்ள அனைத்து கமிஷன் வர்த்தகங்களுக்கும்.",
      ),
    },
    {
      q: t("Does SandhaiBook support Tamil bills and WhatsApp bills?", "தமிழ் பில்களும் WhatsApp பில்களும் உண்டா?"),
      a: t(
        "Yes. Bills, PDFs and reports print in proper Tamil or English with your shop name and letterhead, and bills, receipts and reminders go on WhatsApp from your own shop number by scanning a QR code.",
        "ஆம். பில்கள், PDF மற்றும் அறிக்கைகள் உங்கள் கடைப் பெயர் மற்றும் லெட்டர்ஹெட்டுடன் சரியான தமிழில் அல்லது ஆங்கிலத்தில் அச்சாகும்; QR குறியீட்டை ஸ்கேன் செய்து உங்கள் கடை எண்ணிலிருந்தே WhatsApp-இல் பில்கள், ரசீதுகள் மற்றும் நினைவூட்டல்கள் செல்லும்.",
      ),
    },
    {
      q: t("How much does SandhaiBook cost?", "SandhaiBook விலை எவ்வளவு?"),
      a: t(
        "Basic is ₹999 per month, Pro is ₹1,999 per month and Premium is ₹2,999 per month. Yearly plans cost 10 monthly payments, and every shop starts with a 14-day free trial with no card required.",
        "அடிப்படை மாதம் ₹999, ப்ரோ மாதம் ₹1,999, பிரீமியம் மாதம் ₹2,999. ஆண்டுத் திட்டம் 10 மாதக் கட்டணம் மட்டுமே; ஒவ்வொரு கடையும் கார்டு இல்லாமல் 14 நாள் இலவச சோதனையில் தொடங்கும்.",
      ),
    },
    {
      q: t("Can SandhaiBook track customer balance and partial collections?", "வாடிக்கையாளர் இருப்பும் பகுதி வசூலும் பார்க்க முடியுமா?"),
      a: t(
        "Yes. Customer-wise and place-wise net balance, partial collection entry, UPI and payment-link collection, and supplier payment tracking replace the notebook — so who owes how much is always clear.",
        "ஆம். வாடிக்கையாளர் வாரியாகவும் இடம் வாரியாகவும் நிகர இருப்பு, பகுதி வசூல் பதிவு, UPI மற்றும் கட்டண இணைப்பு வசூல், சப்ளையர் பணம் கண்காணிப்பு — நோட்டு புத்தகத்திற்கு பதிலாக, யார் எவ்வளவு தர வேண்டும் என்பது எப்போதும் தெளிவாக இருக்கும்.",
      ),
    },
    {
      q: t("Does SandhaiBook work on a phone and for multiple branches?", "மொபைலிலும் பல கிளைகளிலும் வேலை செய்யுமா?"),
      a: t(
        "Yes. SandhaiBook works on phone, tablet and counter PC, and one shop account runs all branches with staff roles for cashier, salesman, accountant and manager.",
        "ஆம். மொபைல், டேப்லெட் மற்றும் கவுண்டர் PC-இல் வேலை செய்யும்; ஒரே கடைக் கணக்கில் அனைத்து கிளைகளும், காசாளர், விற்பனையாளர், கணக்காளர், மேலாளர் பதவிகளுடன் நிர்வகிக்கலாம்.",
      ),
    },
  ];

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
              {t("Commission market software for fish, fruit & vegetable traders.",
                 "மீன், பழம் & காய்கறி வர்த்தகர்களுக்கான சந்தை கணக்கு மென்பொருள்.")}
            </h1>
            <p className="mt-4 max-w-xl text-base text-slate-200 md:text-lg">
              {t("Sandhai billing, collections and supplier commission in one place — tile POS, Tamil + English bills, WhatsApp bills from your own number, net balance and reports. One shop account for all branches.",
                 "சந்தை பில்லிங், வசூல் மற்றும் சப்ளையர் கமிஷன் ஒரே இடத்தில் — டைல் POS, தமிழ் + ஆங்கில பில்கள், உங்கள் எண்ணிலிருந்து WhatsApp பில்கள், நிகர இருப்பு மற்றும் அறிக்கைகள். அனைத்து கிளைகளுக்கும் ஒரே கடைக் கணக்கு.")}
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
      <section id="features" className="mx-auto max-w-6xl px-4 py-10 sm:py-12">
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

      {/* SEO copy: who it is for, in the words traders search with */}
      <section className="border-t bg-white">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:py-12">
          <h2 className="text-2xl font-extrabold tracking-tight" style={{ color: "#0B1F3A" }}>
            {t("Sandhai software made for the commission kadai", "கமிஷன் கடைக்காகவே உருவாக்கப்பட்ட சந்தை மென்பொருள்")}
          </h2>
          <div className="mt-4 grid gap-6 text-[15px] leading-relaxed text-slate-600 md:grid-cols-2">
            <p>
              {t(
                "Whether yours is a meen sandhai fish commission shop, a pazha sandhai fruit commission shop or a kaai kari sandhai vegetable commission shop, the day runs the same way: morning auction, bulk allotment, customer bills, part collections in the evening, and the supplier commission bill at the end. SandhaiBook is fish market billing software, fruit market software and vegetable market commission software in one — built for commission agents in Tamil Nadu first, and for every commission market in India.",
                "உங்களுடையது மீன் சந்தை கமிஷன் கடையோ, பழச் சந்தை கமிஷன் கடையோ, காய்கறிச் சந்தை கமிஷன் கடையோ — நாள் ஒரே மாதிரிதான் ஓடும்: காலை ஏலம், மொத்த ஒதுக்கீடு, வாடிக்கையாளர் பில்கள், மாலை பகுதி வசூல், இறுதியில் சப்ளையர் கமிஷன் பில். SandhaiBook அனைத்து கமிஷன் சந்தைகளுக்குமான ஒரே மென்பொருள் — முதலில் தமிழ்நாட்டு கமிஷன் முகவர்களுக்காக, இந்தியா முழுவதும் உள்ள சந்தைகளுக்கும்.",
              )}
            </p>
            <p>
              {t(
                "No more notebook balance hunting. Customer-wise and place-wise net balance shows who owes how much, partial collections and UPI payment links make collection easy, and every bill reaches the customer on WhatsApp from your own shop number — in proper Tamil or English, with your letterhead. See the ",
                "இனி நோட்டு புத்தகத்தில் இருப்பு தேட வேண்டாம். வாடிக்கையாளர் வாரியாகவும் இடம் வாரியாகவும் நிகர இருப்பு யார் எவ்வளவு தர வேண்டும் என்பதைக் காட்டும்; பகுதி வசூலும் UPI கட்டண இணைப்பும் வசூலை எளிதாக்கும்; ஒவ்வொரு பில்லும் உங்கள் கடை எண்ணிலிருந்து, உங்கள் லெட்டர்ஹெட்டுடன், சரியான தமிழில் அல்லது ஆங்கிலத்தில் WhatsApp-இல் வாடிக்கையாளரைச் சென்றடையும். ",
              )}
              <Link href="/pricing" className="font-semibold text-teal-700 hover:underline">
                {t("plans from ₹999/month", "மாதம் ₹999 முதல் உள்ள திட்டங்களைப் பாருங்கள்")}
              </Link>
              {t(" or ", " அல்லது ")}
              <Link href="/signup" className="font-semibold text-teal-700 hover:underline">
                {t("start the 14-day free trial", "14 நாள் இலவச சோதனையைத் தொடங்குங்கள்")}
              </Link>
              {t(".", ".")}
            </p>
          </div>
        </div>
      </section>

      {/* FAQ — English text mirrors the FAQPage JSON-LD in index.html */}
      <section id="faq" className="mx-auto max-w-6xl px-4 py-10 sm:py-12">
        <h2 className="text-2xl font-extrabold tracking-tight" style={{ color: "#0B1F3A" }}>
          {t("Frequently asked questions", "அடிக்கடி கேட்கப்படும் கேள்விகள்")}
        </h2>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {faqs.map((f) => (
            <article key={f.q} className="rounded-2xl border bg-white p-5">
              <h3 className="font-bold text-slate-800">{f.q}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.a}</p>
            </article>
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
            <InstallAppButton />
            <Button asChild variant="outline" className="touch-48 font-bold"><Link href="/pricing">{t("See pricing", "விலையைப் பார்")}</Link></Button>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
