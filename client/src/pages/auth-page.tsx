import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { Loader2 } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LanguageToggle } from "@/components/language-toggle";
import { ThemeSelector } from "@/components/theme-selector";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/lib/language-context";

export default function AuthPage() {
  const { user, isLoading, isPlatformAdmin, loginMutation } = useAuth();
  const { t } = useLanguage();
  const [, setLocation] = useLocation();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoading && user) {
      setLocation(isPlatformAdmin && !user.selectedShopId ? "/platform" : "/");
    }
  }, [isLoading, user, isPlatformAdmin, setLocation]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!identifier.trim() || !password) {
      setLocalError(
        t("Enter your mobile, email or username and password.", "மொபைல், மின்னஞ்சல் அல்லது பயனர் பெயர் மற்றும் கடவுச்சொல்லை உள்ளிடவும்."),
      );
      return;
    }
    loginMutation.mutate({ identifier: identifier.trim(), password });
  };

  return (
    <div
      className="relative flex min-h-dvh items-start justify-center overflow-x-hidden px-3 pb-10 pt-20 sm:items-center sm:px-4 sm:py-10"
      style={{ background: "linear-gradient(150deg,#071426 0%,#0B1F3A 55%,#0D9488 130%)" }}
    >
      <div className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] flex items-center gap-3 sm:right-4">
        <ThemeSelector />
        <LanguageToggle />
      </div>

      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 text-center sm:mb-8">
          <div className="mb-6 flex justify-center">
            <div className="rounded-3xl bg-teal-500/20 p-4 shadow-lg ring-1 ring-teal-300/40">
              <BrandLogo className="h-12 w-12 text-white" />
            </div>
          </div>
          <h1 className="mb-2 text-3xl font-extrabold tracking-tight text-white md:text-4xl">
            Mandi<span className="text-teal-300">Pro</span>
          </h1>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-teal-200">Commission Market PRO</p>
        </div>

        <Card className="border-0 bg-white shadow-[0_12px_32px_rgba(0,0,0,0.35)]">
          <CardHeader className="pb-4 text-center">
            <CardTitle className="text-xl">{t("Welcome back", "மீண்டும் வரவேற்கிறோம்")}</CardTitle>
            <CardDescription>
              {t("Sign in with your mobile, email or username", "மொபைல், மின்னஞ்சல் அல்லது பயனர் பெயரால் உள் நுழையவும்")}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <form onSubmit={handleLogin} className="space-y-4" noValidate>
              {localError && (
                <div className="ent-error" role="alert">{localError}</div>
              )}
              <div className="space-y-2">
                <Label htmlFor="identifier">{t("Mobile / Email / Username", "மொபைல் / மின்னஞ்சல் / பயனர் பெயர்")}</Label>
                <Input
                  id="identifier"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  required
                  className="h-12"
                  placeholder={t("e.g. 98765 43210", "எ.கா. 98765 43210")}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">{t("Password", "கடவுச்சொல்")}</Label>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="h-12"
                  placeholder={t("Enter password", "கடவுச்சொல்லை உள்ளிடவும்")}
                />
              </div>
              <Button
                type="submit"
                className="touch-48 h-14 w-full bg-teal-600 text-base font-bold text-white hover:bg-teal-700"
                disabled={loginMutation.isPending}
              >
                {loginMutation.isPending && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
                {loginMutation.isPending ? t("Signing in…", "உள் நுழைகிறது…") : t("Sign in", "உள் நுழை")}
              </Button>
            </form>
            <p className="text-center text-sm text-muted-foreground">
              {t("New business?", "புதிய வணிகமா?")}{" "}
              <Link href="/signup" className="font-semibold text-teal-700 hover:underline">
                {t("Start free trial", "இலவச சோதனை தொடங்கு")}
              </Link>
              {" · "}
              <Link href="/pricing" className="font-semibold text-teal-700 hover:underline">
                {t("Pricing", "விலை")}
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
