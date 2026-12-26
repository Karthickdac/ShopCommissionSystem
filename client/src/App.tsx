import { lazy, Suspense } from "react";
import { Switch, Route, Redirect } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
const NotFound = lazy(() => import("@/pages/not-found"));
const AuthPage = lazy(() => import("@/pages/auth-page"));
const HomePage = lazy(() => import("@/pages/home-page"));
const DashboardPage = lazy(() => import("@/pages/dashboard-page"));
const MastersPage = lazy(() => import("@/pages/masters-page"));
const AnalyticsPage = lazy(() => import("@/pages/analytics-page"));
const AccountingPage = lazy(() => import("@/pages/accounting-page"));
const POSPage = lazy(() => import("@/pages/pos-page"));
const VoicePOSPage = lazy(() => import("@/pages/voice-pos-page"));
const OCRSalesPage = lazy(() => import("@/pages/ocr-sales-page"));
const CollectionPage = lazy(() => import("@/pages/collection-page"));
const PurchasePage = lazy(() => import("@/pages/purchase-page"));
const PurchaseVoucherPage = lazy(() => import("@/pages/purchase-voucher-page"));
const PurchaseVoucherManagementPage = lazy(() => import("@/pages/purchase-voucher-management-page"));
const SupplierBillPage = lazy(() => import("@/pages/supplier-bill-page"));
const SupplierPaymentsPage = lazy(() => import("@/pages/supplier-payments-page"));
const SupplierBillsManagementPage = lazy(() => import("@/pages/supplier-bills-management-page"));
const BillsManagementPage = lazy(() => import("@/pages/bills-management-page"));
const SalesBillsManagementPage = lazy(() => import("@/pages/sales-bills-management-page"));
const CombinedSalesPage = lazy(() => import("@/pages/combined-sales-page"));
const PrintBillsPage = lazy(() => import("@/pages/print-bills-page"));
const ReportsMainPage = lazy(() => import("@/pages/reports-main-page"));
const SalesReportPage = lazy(() => import("@/pages/sales-report-page"));
const PurchaseReportPage = lazy(() => import("@/pages/purchase-report-page"));
const CollectionReportPage = lazy(() => import("@/pages/collection-report-page"));
const ItemWiseReportPage = lazy(() => import("@/pages/item-wise-report-page"));
const PartyWiseReportPage = lazy(() => import("@/pages/party-wise-report-page"));
const CustomerReportPage = lazy(() => import("@/pages/customer-report-page"));
const CustomerHistoryPage = lazy(() => import("@/pages/customer-history-page"));
const CustomerWiseSalesPage = lazy(() => import("@/pages/customer-wise-sales-page"));
const NetBalanceReportPage = lazy(() => import("@/pages/net-balance-report-page"));
const ProfitLossReportPage = lazy(() => import("@/pages/profit-loss-report-page"));
const ExpensesPage = lazy(() => import("@/pages/expenses-page"));
const StaffPage = lazy(() => import("@/pages/staff-page"));
const VehiclesPage = lazy(() => import("@/pages/vehicles-page"));
const ShopManagementPage = lazy(() => import("@/pages/shop-management-page"));
const UserManagementPage = lazy(() => import("@/pages/user-management-page"));
const TemplatesPage = lazy(() => import("@/pages/templates-page"));
const TemplateEditorPage = lazy(() => import("@/pages/template-editor-page"));
const SMSNotificationsPage = lazy(() => import("@/pages/sms-notifications-page"));
const WhatsAppTemplatesPage = lazy(() => import("@/pages/whatsapp-templates-page"));
const WhatsAppTestPage = lazy(() => import("@/pages/whatsapp-test-page"));
const IndividualSaleEntryPage = lazy(() => import("@/pages/individual-sale-entry-page"));
const OnlinePaymentCollectionPage = lazy(() => import("@/pages/online-payment-collection-page"));
const WhatsAppSettings = lazy(() => import("@/pages/WhatsAppSettings"));
const LandingPage = lazy(() => import("@/pages/landing-page"));
const PricingPage = lazy(() => import("@/pages/pricing-page"));
const SignupPage = lazy(() => import("@/pages/signup-page"));
const OnboardingPage = lazy(() => import("@/pages/onboarding-page"));
const BillingPage = lazy(() => import("@/pages/billing-page"));
const BusinessSettingsPage = lazy(() => import("@/pages/business-settings-page"));
const PlatformPage = lazy(() => import("@/pages/platform-page"));
import { AuthProvider, useAuth } from "./hooks/use-auth";
import { SidebarLayout } from "@/components/sidebar-layout";
import { LanguageProvider } from "./lib/language-context";
import { ThemeProvider } from "./lib/theme-context";
import { ProtectedRoute } from "./lib/protected-route";
import POSBillsPage from "./pages/pos-bills-page";
import OCRPurchasePage from "./pages/ocr-purchase-page";

export function PageLoading() {
  return (
    <div className="ent-loading min-h-[50vh]" role="status" aria-live="polite">
      <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-teal-100 border-t-teal-600" />
      <span>Loading… / ஏற்றுகிறது…</span>
    </div>
  );
}

/**
 * Root route: public landing when signed out, dashboard for tenant users,
 * platform console for a Platform Admin with no support shop selected.
 * Once a support shop is selected the dashboard is reachable again.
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
      <ProtectedRoute path="/admin/shops" component={ShopManagementPage} />
      <ProtectedRoute path="/admin/users" component={UserManagementPage} />
      <ProtectedRoute path="/templates" component={TemplatesPage} />
      <ProtectedRoute path="/templates/:type/edit" component={TemplateEditorPage} />
      <Route path="/template-preview" component={() => <div>Template Preview</div>} />
      <ProtectedRoute path="/reports/sales" component={SalesReportPage} />
      <ProtectedRoute path="/reports/purchases" component={PurchaseReportPage} />
      <ProtectedRoute path="/reports/collections" component={CollectionReportPage} />
      <ProtectedRoute path="/reports/items" component={ItemWiseReportPage} />
      <ProtectedRoute path="/reports/parties" component={PartyWiseReportPage} />
      <ProtectedRoute path="/reports/customers" component={CustomerReportPage} />
      <ProtectedRoute path="/reports/customer-history" component={CustomerHistoryPage} />
      <ProtectedRoute path="/reports/customer-wise-sales" component={CustomerWiseSalesPage} />
      <ProtectedRoute path="/reports/net-balance" component={NetBalanceReportPage} />
      <ProtectedRoute path="/reports/profit-loss" component={ProfitLossReportPage} />
      <ProtectedRoute path="/expenses" component={ExpensesPage} />
      <ProtectedRoute path="/staff" component={StaffPage} />
      <ProtectedRoute path="/vehicles" component={VehiclesPage} />
      <ProtectedRoute path="/reports" component={ReportsMainPage} />
      <ProtectedRoute path="/sms-notifications" component={SMSNotificationsPage} />
      <ProtectedRoute path="/whatsapp-templates" component={WhatsAppTemplatesPage} />
      <ProtectedRoute path="/whatsapp-test" component={WhatsAppTestPage} />
      <ProtectedRoute path="/whatsapp-settings" component={WhatsAppSettings} />
      <ProtectedRoute path="/online-payment-collection" component={OnlinePaymentCollectionPage} />
      <RootRoute path="/" />
      <ProtectedRoute path="/pos" component={POSPage} fullScreen={true} />
      <ProtectedRoute path="/voice" component={VoicePOSPage} />
      <ProtectedRoute path="/individual-sale" component={IndividualSaleEntryPage} />
      <ProtectedRoute path="/ocr" component={OCRSalesPage} />
      <ProtectedRoute path="/home" component={HomePage} />
      <ProtectedRoute path="/purchase" component={PurchasePage} />
      <ProtectedRoute path="/purchase-voucher" component={PurchaseVoucherPage} />
      <ProtectedRoute path="/purchase-voucher-management" component={PurchaseVoucherManagementPage} />
      <ProtectedRoute path="/supplier-bill" component={SupplierBillPage} />
      <ProtectedRoute path="/supplier-bills-management" component={SupplierBillsManagementPage} />
      <ProtectedRoute path="/supplier-payments" component={SupplierPaymentsPage} />
      <ProtectedRoute path="/bills-management" component={BillsManagementPage} />
      <ProtectedRoute path="/sales-bills-management" component={SalesBillsManagementPage} />
      <ProtectedRoute path="/combined-sales" component={CombinedSalesPage} />
      <ProtectedRoute path="/pos-bills" component={POSBillsPage} />
      <ProtectedRoute path="/masters" component={MastersPage} />
      <ProtectedRoute path="/analytics" component={AnalyticsPage} />
      <ProtectedRoute path="/accounting" component={AccountingPage} />
      <ProtectedRoute path="/collection" component={CollectionPage} />
      <ProtectedRoute path="/collections" component={CollectionPage} />
      <ProtectedRoute path="/ocr-purchase" component={OCRPurchasePage} />
      <ProtectedRoute path="/print-bills" component={PrintBillsPage} />
      <ProtectedRoute path="/onboarding" component={OnboardingPage} guard="tenant" />
      <ProtectedRoute path="/billing" component={BillingPage} />
      <ProtectedRoute path="/settings/business" component={BusinessSettingsPage} />
      <ProtectedRoute path="/platform" component={PlatformPage} guard="platform" />
      <Route path="/pricing" component={PricingPage} />
      <Route path="/signup" component={SignupPage} />
      <Route path="/auth" component={AuthPage} />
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
              <Router />
            </TooltipProvider>
          </LanguageProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
