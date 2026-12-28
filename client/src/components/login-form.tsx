import { useState } from "react";
import { Link } from "wouter";
import { Eye, EyeOff, Loader2, Lock, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/lib/language-context";

/** Shared sign-in form: landing page hero + /auth page. */
export function LoginForm({ idPrefix = "login" }: { idPrefix?: string }) {
  const { loginMutation } = useAuth();
  const { t } = useLanguage();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [showForgot, setShowForgot] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!identifier.trim() || !password) {
      setLocalError(t("Enter your mobile, email or username and password.", "மொபைல், மின்னஞ்சல் அல்லது பயனர் பெயர் மற்றும் கடவுச்சொல்லை உள்ளிடவும்."));
      return;
    }
    loginMutation.mutate(
      { identifier: identifier.trim(), password },
      { onError: (err: Error) => setLocalError(err.message) },
    );
  };

  return (
    <div>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {localError && <div className="ent-error" role="alert">{localError}</div>}
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-identifier`}>{t("Mobile / Email / Username", "மொபைல் / மின்னஞ்சல் / பயனர் பெயர்")}</Label>
          <div className="relative">
            <User className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
            <Input id={`${idPrefix}-identifier`} type="text" autoComplete="username" inputMode="text"
              value={identifier} onChange={(e) => setIdentifier(e.target.value)} required
              className="h-12 pl-10 text-base" placeholder={t("e.g. 98765 43210", "எ.கா. 98765 43210")} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-password`}>{t("Password", "கடவுச்சொல்")}</Label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
            <Input id={`${idPrefix}-password`} type={showPassword ? "text" : "password"} autoComplete="current-password"
              value={password} onChange={(e) => setPassword(e.target.value)} required
              className="h-12 pl-10 pr-12 text-base" placeholder={t("Enter password", "கடவுச்சொல்லை உள்ளிடவும்")} />
            <button type="button" onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? t("Hide password", "கடவுச்சொல்லை மறை") : t("Show password", "கடவுச்சொல்லைக் காட்டு")}
              className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100">
              {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={() => setShowForgot((s) => !s)}
            className="min-h-[44px] text-sm font-semibold text-teal-700 hover:underline">
            {t("Forgot password?", "கடவுச்சொல் மறந்துவிட்டீர்களா?")}
          </button>
        </div>
        {showForgot && (
          <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600" role="note">
            {t("Ask your shop admin to reset it from Staff management. Shop owners: contact SandhaiBook support with your registered mobile number.",
               "பணியாளர் நிர்வாகத்தில் இருந்து மீட்டமைக்க உங்கள் கடை நிர்வாகியிடம் கேளுங்கள். கடை உரிமையாளர்கள்: பதிவு செய்த மொபைல் எண்ணுடன் SandhaiBook ஆதரவைத் தொடர்பு கொள்ளுங்கள்.")}
          </p>
        )}
        <Button type="submit" disabled={loginMutation.isPending}
          className="touch-48 h-14 w-full bg-teal-600 text-base font-bold text-white hover:bg-teal-700">
          {loginMutation.isPending && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
          {loginMutation.isPending ? t("Signing in…", "உள் நுழைகிறது…") : t("Sign in", "உள் நுழை")}
        </Button>
      </form>
      <p className="mt-4 text-center text-sm text-muted-foreground">
        {t("New business?", "புதிய வணிகமா?")}{" "}
        <Link href="/signup" className="font-semibold text-teal-700 hover:underline">
          {t("Start 14-day free trial", "14 நாள் இலவச சோதனை தொடங்கு")}
        </Link>
      </p>
    </div>
  );
}
