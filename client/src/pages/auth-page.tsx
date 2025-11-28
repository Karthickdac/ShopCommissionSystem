import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/lib/language-context";
import { Redirect } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LanguageToggle } from "@/components/language-toggle";
import { ThemeSelector } from "@/components/theme-selector";
import { Fish } from "lucide-react";
import { useQuery } from "@tanstack/react-query";

interface Shop {
  id: number;
  name: string;
  tamilName: string;
}

export default function AuthPage() {
  const { user, loginMutation } = useAuth();
  const { t } = useLanguage();
  const [loginForm, setLoginForm] = useState({ username: "", password: "", shopId: "" });
  const [shops, setShops] = useState<Shop[]>([]);

  // Fetch available shops
  const { data: shopsData = [] } = useQuery({
    queryKey: ['/api/shops'],
    queryFn: () => fetch('/api/shops').then(r => r.json()).catch(() => []),
  });

  useEffect(() => {
    const validShops = Array.isArray(shopsData) ? shopsData : [];
    setShops(validShops);
  }, [shopsData]);

  // Redirect if already logged in
  if (user) {
    return <Redirect to="/" />;
  }

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginForm.username || !loginForm.password) {
      alert("Please enter username and password");
      return;
    }
    loginMutation.mutate({
      username: loginForm.username,
      password: loginForm.password,
      shopId: loginForm.shopId ? parseInt(loginForm.shopId) : undefined,
    });
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-green-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900 flex items-center justify-center px-4">
      {/* Header with controls */}
      <div className="absolute top-4 right-4 flex items-center space-x-3">
        <ThemeSelector />
        <LanguageToggle />
      </div>

      {/* Centered Login Content */}
      <div className="w-full max-w-md mx-auto">
        {/* Brand header */}
        <div className="text-center mb-8">
          <div className="flex justify-center mb-6">
            <div className="bg-gradient-to-r from-primary to-green-600 p-4 rounded-full shadow-lg">
              <Fish className="h-12 w-12 text-white" />
            </div>
          </div>
          <h1 className="text-3xl md:text-4xl font-bold bg-gradient-to-r from-primary to-green-600 bg-clip-text text-transparent mb-2">
            {t("KMM Fish Trading", "கே.எம்.எம் மீன் வியாபாரம்")}
          </h1>
        </div>

        {/* Login Card */}
        <Card className="shadow-xl border-0 bg-card/90 backdrop-blur-sm">
          <CardHeader className="text-center pb-4">
            <CardTitle className="text-xl">
              {t("Welcome Back", "மீண்டும் வரவேற்கிறோம்")}
            </CardTitle>
            <CardDescription>
              {t("Sign in to access your dashboard", "உங்கள் டாஷ்போர்டிற்கு நுழையுங்கள்")}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="shop" className="text-sm font-medium">
                  {t("Select Shop (Optional for Super Admin)", "கடை தேர்ந்தெடுக்கவும் (சூப்பர் அட்மினுக்கு விரும்பிய)")}
                </Label>
                <Select value={loginForm.shopId} onValueChange={(value) => setLoginForm(prev => ({ ...prev, shopId: value }))}>
                  <SelectTrigger className="h-12">
                    <SelectValue placeholder={t("Choose a shop (optional)", "ஒரு கடையைத் தேர்ந்தெடுக்கவும் (விரும்பிய)")} />
                  </SelectTrigger>
                  <SelectContent>
                    {shops.map(shop => (
                      <SelectItem key={shop.id} value={String(shop.id)}>
                        <span>{shop.name}</span>
                        {shop.tamilName && <span className="ml-2 text-sm text-muted-foreground">({shop.tamilName})</span>}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="username" className="text-sm font-medium">
                  {t("Username", "பயனர் பெயர்")}
                </Label>
                <Input
                  id="username"
                  type="text"
                  value={loginForm.username}
                  onChange={(e) => setLoginForm(prev => ({ ...prev, username: e.target.value }))}
                  required
                  className="h-12"
                  placeholder={t("Enter username", "பயனர் பெயரை உள்ளிடவும்")}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password" className="text-sm font-medium">
                  {t("Password", "கடவுச்சொல்")}
                </Label>
                <Input
                  id="password"
                  type="password"
                  value={loginForm.password}
                  onChange={(e) => setLoginForm(prev => ({ ...prev, password: e.target.value }))}
                  required
                  className="h-12"
                  placeholder={t("Enter password", "கடவுச்சொல்லை உள்ளிடவும்")}
                />
              </div>
              <Button
                type="submit"
                className="w-full h-12 text-base font-medium bg-gradient-to-r from-primary to-green-600 hover:from-primary/90 hover:to-green-700"
                disabled={loginMutation.isPending}
              >
                {loginMutation.isPending 
                  ? t("Signing in...", "உள் நுழைகிறது...") 
                  : t("Sign In", "உள் நுழை")
                }
              </Button>
            </form>

            <div className="text-center">
              <div className="bg-muted/50 rounded-lg p-3">
                <p className="text-sm text-muted-foreground mb-1">
                  {t("Demo Credentials", "டெமோ விவரங்கள்")}
                </p>
                <p className="text-sm font-mono">
                  <span className="font-semibold">admin</span> / <span className="font-semibold">password123</span>
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
