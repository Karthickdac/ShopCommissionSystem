import { lazy, Suspense, useEffect } from "react";
import { Switch, Route, Redirect, useLocation } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
const NotFound = lazy(() => import("@/pages/not-found"));
const AuthPage = lazy(() => import("@/pages/auth-page"));
const DashboardPage = lazy(() => import("@/pages/dashboard-page"));
const MastersPage = lazy(() => import("@/pages/masters-page"));
const POSPage = lazy(() => import("@/pages/pos-page"));
const IndividualSalePage = lazy(() => import("@/pages/individual-sale-page"));
const BulkSalePage = lazy(() => import("@/pages/bulk-sale-page"));
const CollectionPage = lazy(() => import("@/pages/collection-page"));
const PurchaseVoucherPage = lazy(() => import("@/pages/purchase-voucher-page"));
const PurchaseVoucherManagementPage = lazy(() => import("@/pages/purchase-voucher-management-page"));
const SupplierBillPage = lazy(() => import("@/pages/supplier-bill-page"));
const SupplierPaymentsPage = lazy(() => import("@/pages/supplier-payments-page"));
const SupplierBillsManagementPage = lazy(() => import("@/pages/supplier-bills-management-page"));
const SalesBillsManagementPage = lazy(() => import("@/pages/sales-bills-management-page"));
const PrintBillsPage = lazy(() => import("@/pages/print-bills-page"));
const ReportsHubPage = lazy(() => import("@/pages/reports-main-page"));
const ExpensesPage = lazy(() => import("@/pages/expenses-page"));
const StaffPage = lazy(() => import("@/pages/staff-page"));
const VehiclesPage = lazy(() => import("@/pages/vehicles-page"));
const StockPage = lazy(() => import("@/pages/stock-page"));
const ShopManagementPage = lazy(() => import("@/pages/shop-management-page"));
const UserManagementPage = lazy(() => import("@/pages/user-management-page"));
const TemplatesPage = lazy(() => import("@/pages/templates-page"));
const OnlinePaymentCollectionPage = lazy(() => import("@/pages/online-payment-collection-page"));
const WhatsAppHubPage = lazy(() => import("@/pages/whatsapp-hub-page"));
const LandingPage = lazy(() => import("@/pages/landing-page"));
const PricingPage = lazy(() => import("@/pages/pricing-page"));
const SignupPage = lazy(() => import("@/pages/signup-page"));
const OnboardingPage = lazy(() => import("@/pages/onboarding-page"));
const BillingPage = lazy(() => import("@/pages/billing-page"));
const PaymentLinksPage = lazy(() => import("@/pages/payment-links-page"));
const CollectionCallsPage = lazy(() => import("@/pages/collection-calls-page"));
const PayPage = lazy(() => import("@/pages/pay-page"));
const BusinessSettingsPage = lazy(() => import("@/pages/business-settings-page"));
const PlatformPage = lazy(() => import("@/pages/platform-page"));
import { AuthProvider, useAuth } from "./hooks/use-auth";
import { SidebarLayout } from "@/components/sidebar-layout";
import { LanguageProvider } from "./lib/language-context";
import { ThemeProvider } from "./lib/theme-context";
import { ProtectedRoute } from "./lib/protected-route";
import { InstallAppBanner } from "@/components/install-app";

export function PageLoading() {
  return (
    <div className="ent-loading min-h-[50vh]" role="status" aria-live="polite">
      <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-teal-100 border-t-teal-600" />
      <span>Loading…</span>
    </div>
  );
}

/** Old/duplicate URLs land on their grouped equivalent (query string kept). */
function RedirectTo({ to }: { to: string }) {
  const [, setLocation] = useLocation();
  useEffect(() => { setLocation(to, { replace: true }); }, [to, setLocation]);
  return <PageLoading />;
}
const redirect = (path: string, to: string) => (
  <Route key={path} path={path}><RedirectTo to={to} /></Route>
);

/**
 * Root route: public landing when signed out, dashboard for tenant users,
 * platform console for a Platform Admin with no support shop selected.
 */
function RootRoute(_props: { path?: string }) {
  const { user, isLoading, isPlatformAdmin } = useAuth();
  if (isLoading) return <Route path="/"><PageLoading /></Route>;
  if (!user) return <Route path="/"><LandingPage /></Route>;
  if (isPlatformAdmin && !user.selectedShopId) {
    return <Route path="/"><Redirect to="/platform" /></Route>;
  }
  return (
    <Route path="/">
      <SidebarLayout>
        <DashboardPage />
      </SidebarLayout>
    </Route>
  );
}

function Router() {
  return (
    <Suspense fallback={<PageLoading />}>
    <Switch>
      {/* Canonical routes, grouped: Sales / Purchase / Finance / Operations / Masters / Settings */}
      <RootRoute path="/" />
      <ProtectedRoute path="/pos" component={POSPage} fullScreen={true} />
      <ProtectedRoute path="/individual-sale" component={IndividualSalePage} />
      <ProtectedRoute path="/bulk-sale" component={BulkSalePage} />
      <ProtectedRoute path="/sales-bills-management" component={SalesBillsManagementPage} />
      <ProtectedRoute path="/print-bills" component={PrintBillsPage} />
      <ProtectedRoute path="/collection" component={CollectionPage} />
      <ProtectedRoute path="/online-payment-collection" component={OnlinePaymentCollectionPage} />
      <ProtectedRoute path="/purchase-voucher" component={PurchaseVoucherPage} />
      <ProtectedRoute path="/purchase-voucher-management" component={PurchaseVoucherManagementPage} />
      <ProtectedRoute path="/supplier-bill" component={SupplierBillPage} />
      <ProtectedRoute path="/supplier-bills-management" component={SupplierBillsManagementPage} />
      <ProtectedRoute path="/supplier-payments" component={SupplierPaymentsPage} />
      <ProtectedRoute path="/expenses" component={ExpensesPage} />
      <ProtectedRoute path="/payment-links" component={PaymentLinksPage} />
      <ProtectedRoute path="/collection-calls" component={CollectionCallsPage} />
      <ProtectedRoute path="/reports" component={ReportsHubPage} />
      <ProtectedRoute path="/staff" component={StaffPage} />
      <ProtectedRoute path="/vehicles" component={VehiclesPage} />
      <ProtectedRoute path="/stock" component={StockPage} />
      {redirect("/inventory", "/stock")}
      <ProtectedRoute path="/masters" component={MastersPage} />
      <ProtectedRoute path="/whatsapp/connection" component={WhatsAppHubPage} />
      <ProtectedRoute path="/whatsapp/templates" component={WhatsAppHubPage} />
      <ProtectedRoute path="/whatsapp/notifications" component={WhatsAppHubPage} />
      <ProtectedRoute path="/whatsapp/log" component={WhatsAppHubPage} />
      <ProtectedRoute path="/settings/whatsapp" component={WhatsAppHubPage} />
      <ProtectedRoute path="/templates" component={TemplatesPage} />
      <ProtectedRoute path="/settings/business" component={BusinessSettingsPage} />
      <ProtectedRoute path="/admin/shops" component={ShopManagementPage} />
      <ProtectedRoute path="/admin/users" component={UserManagementPage} />
      <ProtectedRoute path="/onboarding" component={OnboardingPage} guard="tenant" />
      <ProtectedRoute path="/billing" component={BillingPage} />
      <ProtectedRoute path="/platform" component={PlatformPage} guard="platform" />
      <Route path="/pricing" component={PricingPage} />
      <Route path="/pay/:token">{(params: any) => <PayPage token={params.token} />}</Route>
      <Route path="/signup" component={SignupPage} />
      <Route path="/auth" component={AuthPage} />

      {/* Removed duplicate/dead pages -> grouped equivalent */}
      {redirect("/home", "/")}
      {redirect("/combined-sales", "/bulk-sale")}
      {redirect("/voice", "/pos?mode=voice")}
      {redirect("/ocr", "/pos?mode=ocr")}
      {redirect("/ocr-purchase", "/purchase-voucher")}
      {redirect("/purchase", "/purchase-voucher")}
      {redirect("/bills-management", "/supplier-bills-management")}
      {redirect("/pos-bills", "/sales-bills-management")}
      {redirect("/analytics", "/reports")}
      {redirect("/accounting", "/reports?tab=profit-loss")}
      {redirect("/collections", "/collection")}
      {redirect("/finance/collection", "/collection")}
      {redirect("/reports/sales", "/reports?tab=sales")}
      {redirect("/reports/purchases", "/reports?tab=purchases")}
      {redirect("/reports/collections", "/reports?tab=collections")}
      {redirect("/reports/items", "/reports?tab=items")}
      {redirect("/reports/parties", "/reports?tab=parties")}
      {redirect("/reports/customers", "/reports?tab=customers")}
      {redirect("/reports/customer-history", "/reports?tab=customer-history")}
      {redirect("/reports/customer-wise-sales", "/reports?tab=customer-wise-sales")}
      {redirect("/reports/net-balance", "/reports?tab=net-balance")}
      {redirect("/reports/profit-loss", "/reports?tab=profit-loss")}
      {redirect("/whatsapp-settings", "/whatsapp/connection")}
      {redirect("/sms-notifications", "/whatsapp/notifications")}
      {redirect("/whatsapp-templates", "/whatsapp/templates")}
      {redirect("/whatsapp-test", "/whatsapp/connection")}
      {redirect("/template-preview", "/templates")}
      {redirect("/templates/:type/edit", "/templates")}
      <Route component={NotFound} />
    </Switch>
    </Suspense>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <LanguageProvider>
            <TooltipProvider>
              <Toaster />
        <InstallAppBanner />
              <Router />
            </TooltipProvider>
          </LanguageProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
