import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/lib/language-context";
import { Redirect } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LanguageToggle } from "@/components/language-toggle";
import { Fish, Users, BarChart3 } from "lucide-react";

export default function AuthPage() {
  const { user, loginMutation, registerMutation } = useAuth();
  const { t } = useLanguage();
  const [loginForm, setLoginForm] = useState({ username: "", password: "" });
  const [registerForm, setRegisterForm] = useState({ 
    username: "", 
    password: "", 
    role: "cashier" 
  });

  // Redirect if already logged in
  if (user) {
    return <Redirect to="/" />;
  }

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    loginMutation.mutate(loginForm);
  };

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    registerMutation.mutate(registerForm);
  };

  return (
    <div className="min-h-screen flex">
      {/* Left side - Auth forms */}
      <div className="flex-1 flex items-center justify-center p-8 bg-white">
        <div className="w-full max-w-md space-y-6">
          <div className="flex justify-center">
            <LanguageToggle />
          </div>
          
          <div className="text-center">
            <h1 className="text-3xl font-bold text-gray-900">
              {t("KMM Fish Trading", "கே.எம்.எம் மீன் வியாபாரம்")}
            </h1>
            <p className="mt-2 text-gray-600">
              {t("Fish Trading Management System", "மீன் வியாபார மேலாண்மை அமைப்பு")}
            </p>
          </div>

          <Tabs defaultValue="login" className="w-full">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="login">
                {t("Login", "உள்நுழைவு")}
              </TabsTrigger>
              <TabsTrigger value="register">
                {t("Register", "பதிவு")}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="login">
              <Card>
                <CardHeader>
                  <CardTitle>{t("Login", "உள்நுழைவு")}</CardTitle>
                  <CardDescription>
                    {t("Enter your credentials to access the system", "கணினியில் நுழைய உங்கள் விவரங்களை உள்ளிடுங்கள்")}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleLogin} className="space-y-4">
                    <div>
                      <Label htmlFor="username">
                        {t("Username", "பயனர் பெயர்")}
                      </Label>
                      <Input
                        id="username"
                        type="text"
                        value={loginForm.username}
                        onChange={(e) => setLoginForm(prev => ({ ...prev, username: e.target.value }))}
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="password">
                        {t("Password", "கடவுச்சொல்")}
                      </Label>
                      <Input
                        id="password"
                        type="password"
                        value={loginForm.password}
                        onChange={(e) => setLoginForm(prev => ({ ...prev, password: e.target.value }))}
                        required
                      />
                    </div>
                    <Button 
                      type="submit" 
                      className="w-full"
                      disabled={loginMutation.isPending}
                    >
                      {loginMutation.isPending 
                        ? t("Logging in...", "உள்நுழைகிறது...") 
                        : t("Login", "உள்நுழைவு")
                      }
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="register">
              <Card>
                <CardHeader>
                  <CardTitle>{t("Register", "பதிவு")}</CardTitle>
                  <CardDescription>
                    {t("Create a new account", "புதிய கணக்கு உருவாக்கவும்")}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleRegister} className="space-y-4">
                    <div>
                      <Label htmlFor="reg-username">
                        {t("Username", "பயனர் பெயர்")}
                      </Label>
                      <Input
                        id="reg-username"
                        type="text"
                        value={registerForm.username}
                        onChange={(e) => setRegisterForm(prev => ({ ...prev, username: e.target.value }))}
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="reg-password">
                        {t("Password", "கடவுச்சொல்")}
                      </Label>
                      <Input
                        id="reg-password"
                        type="password"
                        value={registerForm.password}
                        onChange={(e) => setRegisterForm(prev => ({ ...prev, password: e.target.value }))}
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="role">
                        {t("Role", "பதவி")}
                      </Label>
                      <select 
                        id="role"
                        className="w-full p-2 border border-gray-300 rounded focus:ring-2 focus:ring-primary focus:border-primary"
                        value={registerForm.role}
                        onChange={(e) => setRegisterForm(prev => ({ ...prev, role: e.target.value }))}
                      >
                        <option value="cashier">{t("Cashier", "காசாளர்")}</option>
                        <option value="accountant">{t("Accountant", "கணக்காளர்")}</option>
                        <option value="salesman">{t("Salesman", "விற்பனையாளர்")}</option>
                        <option value="admin">{t("Admin", "நிர்வாகி")}</option>
                      </select>
                    </div>
                    <Button 
                      type="submit" 
                      className="w-full"
                      disabled={registerMutation.isPending}
                    >
                      {registerMutation.isPending 
                        ? t("Creating account...", "கணக்கு உருவாக்குகிறது...") 
                        : t("Register", "பதிவு")
                      }
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </div>

      {/* Right side - Hero section */}
      <div className="flex-1 bg-blue-600 text-white p-8 flex items-center justify-center">
        <div className="max-w-md text-center">
          <Fish className="h-16 w-16 mx-auto mb-6" />
          <h2 className="text-3xl font-bold mb-4">
            {t("Fish Trading POS System", "மீன் வியாபார POS கணினி")}
          </h2>
          <p className="text-blue-100 mb-6">
            {t(
              "Complete solution for fish trading with inventory management, union collections, and Tamil language support",
              "சரக்கு மேலாண்மை, சங்க வசூல், மற்றும் தமிழ் மொழி ஆதரவுடன் மீன் வியாபாரத்திற்கான முழுமையான தீர்வு"
            )}
          </p>
          
          <div className="space-y-4">
            <div className="flex items-center space-x-3">
              <Users className="h-5 w-5" />
              <span>{t("Customer & Party Management", "வாடிக்கையாளர் & கட்சி மேலாண்மை")}</span>
            </div>
            <div className="flex items-center space-x-3">
              <Fish className="h-5 w-5" />
              <span>{t("POS Billing & Inventory", "POS பில்லிங் & சரக்கு")}</span>
            </div>
            <div className="flex items-center space-x-3">
              <BarChart3 className="h-5 w-5" />
              <span>{t("Reports & Analytics", "அறிக்கைகள் & பகுப்பாய்வு")}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
