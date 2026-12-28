import { useEffect } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { useLocation } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoginForm } from "@/components/login-form";
import { LanguageToggle } from "@/components/language-toggle";
import { ThemeSelector } from "@/components/theme-selector";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/lib/language-context";

export default function AuthPage() {
  const { user, isLoading, isPlatformAdmin } = useAuth();
  const { t } = useLanguage();
  const [, setLocation] = useLocation();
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
            <BrandLogo className="h-16 w-16 shadow-lg" />
          </div>
          <h1 className="mb-2 text-3xl font-extrabold tracking-tight text-white md:text-4xl">
            {t("SandhaiBook", "SandhaiBook")}
          </h1>
        </div>

        <Card className="border-0 bg-white shadow-[0_12px_32px_rgba(0,0,0,0.35)]">
          <CardHeader className="pb-4 text-center">
            <CardTitle className="text-xl">{t("Welcome back", "மீண்டும் வரவேற்கிறோம்")}</CardTitle>
            <CardDescription>
              {t("Sign in with your mobile, email or username", "மொபைல், மின்னஞ்சல் அல்லது பயனர் பெயரால் உள் நுழையவும்")}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <LoginForm idPrefix="auth" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
