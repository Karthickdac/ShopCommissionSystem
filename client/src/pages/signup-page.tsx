import { useEffect, useState } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { Link, useLocation } from "wouter";
import { CheckCircle2, Loader2, Store } from "lucide-react";
import { TRADE_TYPES, TRADE_TYPE_INFO } from "@shared/trade-types";
import { validatePassword } from "@shared/saas";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LanguageToggle } from "@/components/language-toggle";
import { useAuth, type SignupData } from "@/hooks/use-auth";
import { useLanguage } from "@/lib/language-context";
import { ApiError } from "@/lib/queryClient";

export default function SignupPage() {
  const { user, isLoading, signupMutation } = useAuth();
  const { t } = useLanguage();
  const [, setLocation] = useLocation();
  const [form, setForm] = useState<SignupData>({
    businessName: "", ownerName: "", mobile: "", email: "", password: "",
    city: "", shopName: "", tamilName: "", tradeType: "general_commission", customTradeName: "",
  });
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoading && user) setLocation("/");
  }, [isLoading, user, setLocation]);

  const set = (key: keyof SignupData) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const mobile = form.mobile.replace(/[\s-]/g, "");
    if (!form.businessName.trim() || !form.ownerName.trim()) {
      setLocalError(t("Please enter your shop (business) name and your name.", "வணிகப் பெயர் மற்றும் உங்கள் பெயரை உள்ளிடவும்."));
      return;
    }
    if (!/^(\+91)?[6-9]\d{9}$/.test(mobile)) {
      setLocalError(t("Enter a valid 10-digit mobile number.", "சரியான 10 இலக்க மொபைல் எண்ணை உள்ளிடவும்."));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setLocalError(t("Enter a valid email address.", "சரியான மின்னஞ்சல் முகவரியை உள்ளிடவும்."));
      return;
    }
    if (validatePassword(form.password)) {
      setLocalError(t("Password must be at least 8 characters.", "கடவுச்சொல் குறைந்தது 8 எழுத்துகள் இருக்க வேண்டும்."));
      return;
    }
    signupMutation.mutate({
      businessName: form.businessName.trim(),
      ownerName: form.ownerName.trim(),
      mobile,
      email: form.email.trim(),
      password: form.password,
      city: form.city?.trim() || undefined,
      shopName: form.shopName?.trim() || undefined,
      tamilName: form.tamilName?.trim() || undefined,
      tradeType: form.tradeType || "general_commission",
      customTradeName: form.tradeType === "other" ? form.customTradeName?.trim() : undefined,
    });
  };

  const serverError = signupMutation.error as ApiError | null;
  const isDuplicate = serverError?.status === 409;

  return (
    <div
      className="relative flex min-h-dvh items-start justify-center overflow-x-hidden px-3 pb-10 pt-20 sm:items-center sm:px-4 sm:py-10"
      style={{ background: "linear-gradient(150deg,#071426 0%,#0B1F3A 55%,#0D9488 130%)" }}
    >
      <div className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] sm:right-4"><LanguageToggle /></div>
      <div className="mx-auto w-full max-w-lg">
        <div className="mb-6 text-center">
          <div className="mb-4 flex justify-center">
            <BrandLogo className="h-14 w-14 shadow-lg" />
          </div>
          <h1 className="text-[26px] font-extrabold leading-tight tracking-tight text-white sm:text-3xl">
            SandhaiBook — {t("Start your free trial", "உங்கள் இலவச சோதனையைத் தொடங்குங்கள்")}
          </h1>
          <p className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm text-slate-200">
            <span className="inline-flex items-center gap-1"><CheckCircle2 className="h-4 w-4 text-teal-300" />{t("14 days free", "14 நாட்கள் இலவசம்")}</span>
            <span className="inline-flex items-center gap-1"><CheckCircle2 className="h-4 w-4 text-teal-300" />{t("No card required", "கார்டு தேவையில்லை")}</span>
            <span className="inline-flex items-center gap-1"><CheckCircle2 className="h-4 w-4 text-teal-300" />{t("Tamil bills from day one", "முதல் நாளிலிருந்து தமிழ் பில்கள்")}</span>
          </p>
        </div>

        <Card className="border-0 bg-white shadow-[0_12px_32px_rgba(0,0,0,0.35)]">
          <CardHeader className="pb-3 text-center">
            <CardTitle className="text-xl">{t("Create your shop account", "உங்கள் கடைக் கணக்கை உருவாக்கவும்")}</CardTitle>
            <CardDescription>
              {t("You will be the Shop Admin. Add staff later from User Management.", "நீங்கள் கடை நிர்வாகியாக இருப்பீர்கள். பின்னர் பணியாளர்களைச் சேர்க்கலாம்.")}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {(localError || serverError) && (
                <div className="ent-error" role="alert">
                  {localError ?? serverError?.message}
                  {isDuplicate && (
                    <>
                      {" "}
                      <Link href="/auth" className="font-bold underline">
                        {t("Sign in instead", "அதற்குப் பதிலாக உள் நுழையவும்")}
                      </Link>
                    </>
                  )}
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="businessName">{t("Shop (business) name", "வணிகப் பெயர்")} *</Label>
                  <Input id="businessName" className="h-12" value={form.businessName} onChange={set("businessName")} required autoComplete="organization" placeholder={t("e.g. Vaigai Traders", "எ.கா. வைகை வர்த்தகம்")} />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label>{t("Your trade / market type", "உங்கள் வர்த்தகம் / சந்தை வகை")} *</Label>
                  <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("Trade type", "வர்த்தக வகை")}>
                    {TRADE_TYPES.map((code) => {
                      const info = TRADE_TYPE_INFO[code];
                      const selected = form.tradeType === code;
                      return (
                        <button key={code} type="button" role="radio" aria-checked={selected}
                          onClick={() => setForm((prev) => ({ ...prev, tradeType: code }))}
                          className={selected
                            ? "rounded-full bg-teal-600 px-3.5 py-2 text-sm font-semibold text-white"
                            : "rounded-full border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:border-teal-500"}>
                          {t(info.labelEn, info.labelTa)}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t("Product masters, units and charges for your trade are set up automatically. You can change this later in Shop Settings.",
                       "உங்கள் வர்த்தகத்திற்கான பொருட்கள், அளவுகள் மற்றும் கட்டணங்கள் தானாக அமைக்கப்படும். பின்னர் கடை அமைப்புகளில் மாற்றலாம்.")}
                  </p>
                  {form.tradeType === "other" && (
                    <Input id="customTradeName" className="h-12" value={form.customTradeName}
                      onChange={set("customTradeName")} required
                      placeholder={t("Your trade name, e.g. Turmeric Market", "உங்கள் வர்த்தகப் பெயர், எ.கா. மஞ்சள் சந்தை")} />
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ownerName">{t("Your name", "உங்கள் பெயர்")} *</Label>
                  <Input id="ownerName" className="h-12" value={form.ownerName} onChange={set("ownerName")} required autoComplete="name" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="mobile">{t("Mobile number", "மொபைல் எண்")} *</Label>
                  <Input id="mobile" className="h-12" type="tel" inputMode="tel" value={form.mobile} onChange={set("mobile")} required autoComplete="tel" placeholder="98765 43210" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">{t("Email", "மின்னஞ்சல்")} *</Label>
                  <Input id="email" className="h-12" type="email" value={form.email} onChange={set("email")} required autoComplete="email" placeholder="you@example.com" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">{t("Password", "கடவுச்சொல்")} *</Label>
                  <Input id="password" className="h-12" type="password" value={form.password} onChange={set("password")} required minLength={8} autoComplete="new-password" placeholder={t("At least 8 characters", "குறைந்தது 8 எழுத்துகள்")} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="shopName">{t("First shop name (optional)", "முதல் கடை பெயர் (விருப்பம்)")}</Label>
                  <Input id="shopName" className="h-12" value={form.shopName} onChange={set("shopName")} placeholder={t("Defaults to shop name", "வணிகப் பெயரே பயன்படும்")} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="tamilName">{t("Shop name in Tamil (optional)", "கடை பெயர் தமிழில் (விருப்பம்)")}</Label>
                  <Input id="tamilName" className="h-12" value={form.tamilName} onChange={set("tamilName")} placeholder="வைகை வர்த்தகம்" />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="city">{t("City (optional)", "நகரம் (விருப்பம்)")}</Label>
                  <Input id="city" className="h-12" value={form.city} onChange={set("city")} autoComplete="address-level2" />
                </div>
              </div>
              <Button
                type="submit"
                className="touch-48 h-14 w-full bg-teal-600 text-base font-bold text-white hover:bg-teal-700"
                disabled={signupMutation.isPending}
              >
                {signupMutation.isPending && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
                {signupMutation.isPending
                  ? t("Creating your account…", "கணக்கு உருவாக்கப்படுகிறது…")
                  : t("Start 14-day free trial", "14 நாள் இலவச சோதனை தொடங்கு")}
              </Button>
              <p className="text-center text-sm text-muted-foreground">
                {t("After trial: Basic ₹999 · Pro ₹1,999 · Premium ₹2,999 per month. No card required now.", "சோதனைக்குப் பிறகு: Basic ₹999 · Pro ₹1,999 · Premium ₹2,999 / மாதம். இப்போது கார்டு தேவையில்லை.")}
              </p>
              <p className="text-center text-sm text-muted-foreground">
                {t("Already have an account?", "ஏற்கனவே கணக்கு உள்ளதா?")}{" "}
                <Link href="/auth" className="font-semibold text-teal-700 hover:underline">{t("Sign in", "உள் நுழை")}</Link>
                {" · "}
                <Link href="/pricing" className="font-semibold text-teal-700 hover:underline">{t("Pricing", "விலை")}</Link>
              </p>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
