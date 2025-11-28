import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import AuthPage from "@/pages/auth-page";
import HomePage from "@/pages/home-page";
import DashboardPage from "@/pages/dashboard-page";
import MastersPage from "@/pages/masters-page";
import AnalyticsPage from "@/pages/analytics-page";
import AccountingPage from "@/pages/accounting-page";
import POSPage from "@/pages/pos-page";
import VoicePOSPage from "@/pages/voice-pos-page";
import OCRSalesPage from "@/pages/ocr-sales-page";
import CollectionPage from "@/pages/collection-page";
import PurchasePage from "@/pages/purchase-page";
import PurchaseVoucherPage from "@/pages/purchase-voucher-page";
import PurchaseVoucherManagementPage from "@/pages/purchase-voucher-management-page";
import SupplierBillPage from "@/pages/supplier-bill-page";
import SupplierPaymentsPage from "@/pages/supplier-payments-page";
import SupplierBillsManagementPage from "@/pages/supplier-bills-management-page";
import BillsManagementPage from "@/pages/bills-management-page";
import SalesBillsManagementPage from "@/pages/sales-bills-management-page";
import CombinedSalesPage from "@/pages/combined-sales-page";
import PrintBillsPage from "@/pages/print-bills-page";
import ReportsMainPage from "@/pages/reports-main-page";
import SalesReportPage from "@/pages/sales-report-page";
import PurchaseReportPage from "@/pages/purchase-report-page";
import CollectionReportPage from "@/pages/collection-report-page";
import ItemWiseReportPage from "@/pages/item-wise-report-page";
import PartyWiseReportPage from "@/pages/party-wise-report-page";
import CustomerReportPage from "@/pages/customer-report-page";
import CustomerHistoryPage from "@/pages/customer-history-page";
import CustomerWiseSalesPage from "@/pages/customer-wise-sales-page";
import NetBalanceReportPage from "@/pages/net-balance-report-page";
import ShopManagementPage from "@/pages/shop-management-page";
import UserManagementPage from "@/pages/user-management-page";
import TemplatesPage from "@/pages/templates-page";
import TemplateEditorPage from "@/pages/template-editor-page";
import SMSNotificationsPage from "@/pages/sms-notifications-page";
import WhatsAppTemplatesPage from "@/pages/whatsapp-templates-page";
import WhatsAppTestPage from "@/pages/whatsapp-test-page";
import IndividualSaleEntryPage from "@/pages/individual-sale-entry-page";
import OnlinePaymentCollectionPage from "@/pages/online-payment-collection-page";
import WhatsAppSettings from "@/pages/WhatsAppSettings";
import { AuthProvider } from "./hooks/use-auth";
import { LanguageProvider } from "./lib/language-context";
import { ThemeProvider } from "./lib/theme-context";
import { ProtectedRoute } from "./lib/protected-route";
import POSBillsPage from "./pages/pos-bills-page";
import OCRPurchasePage from "./pages/ocr-purchase-page";

function Router() {
  return (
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
      <ProtectedRoute path="/reports" component={ReportsMainPage} />
      <ProtectedRoute path="/sms-notifications" component={SMSNotificationsPage} />
      <ProtectedRoute path="/whatsapp-templates" component={WhatsAppTemplatesPage} />
      <ProtectedRoute path="/whatsapp-test" component={WhatsAppTestPage} />
      <ProtectedRoute path="/whatsapp-settings" component={WhatsAppSettings} />
      <ProtectedRoute path="/online-payment-collection" component={OnlinePaymentCollectionPage} />
      <ProtectedRoute path="/" component={DashboardPage} />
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
      <Route path="/auth" component={AuthPage} />
      <Route component={NotFound} />
    </Switch>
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
