import { lazy, Suspense } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { Card, CardContent } from "@/components/ui/card";
import {
  BarChart3, TrendingUp, ShoppingCart, Banknote, Scale, LineChart,
  Users, FileText, Store, Package, Handshake, ArrowRight, Receipt, Truck,
} from "lucide-react";

const SalesReport = lazy(() => import("@/pages/sales-report-page"));
const PurchaseReport = lazy(() => import("@/pages/purchase-report-page"));
const CollectionReport = lazy(() => import("@/pages/collection-report-page"));
const NetBalanceReport = lazy(() => import("@/pages/net-balance-report-page"));
const ProfitLossReport = lazy(() => import("@/pages/profit-loss-report-page"));
const CustomerReport = lazy(() => import("@/pages/customer-report-page"));
const CustomerHistory = lazy(() => import("@/pages/customer-history-page"));
const CustomerWiseSales = lazy(() => import("@/pages/customer-wise-sales-page"));
const ItemWiseReport = lazy(() => import("@/pages/item-wise-report-page"));
const PartyWiseReport = lazy(() => import("@/pages/party-wise-report-page"));
const StockReport = lazy(() => import("@/pages/stock-page"));

/** One Reports hub: every report is a tab; old /reports/* URLs redirect here. */
export default function ReportsHubPage() {
  const { t } = useLanguage();
  const [, setLocation] = useLocation();
  const search = useSearch();
  const tab = new URLSearchParams(search).get("tab") || "overview";
  const go = (next: string) => setLocation(next === "overview" ? "/reports" : `/reports?tab=${next}`);

  const tabs: { key: string; label: string; icon: any; page?: any; desc?: string }[] = [
    { key: "overview", label: t("Overview", "மேலோட்டம்"), icon: BarChart3 },
    { key: "sales", label: t("Sales", "விற்பனை"), icon: TrendingUp, page: SalesReport, desc: t("Daily & monthly sales", "தினசரி & மாத விற்பனை") },
    { key: "purchases", label: t("Purchases", "கொள்முதல்"), icon: ShoppingCart, page: PurchaseReport, desc: t("Supplier-wise purchases & commission", "சப்ளையர் வாரியான கொள்முதல் & கமிஷன்") },
    { key: "collections", label: t("Collections", "வசூல்"), icon: Banknote, page: CollectionReport, desc: t("Cash & online collections", "பண & ஆன்லைன் வசூல்") },
    { key: "net-balance", label: t("Net Balance", "நிகர இருப்பு"), icon: Scale, page: NetBalanceReport, desc: t("Outstanding balances by place & customer", "இடம் & வாடிக்கையாளர் வாரியான நிலுவை") },
    { key: "profit-loss", label: t("Profit & Loss", "இலாப நட்டம்"), icon: LineChart, page: ProfitLossReport, desc: t("Sales − supplier net − expenses", "விற்பனை − சப்ளையர் நிகரம் − செலவுகள்") },
    { key: "customers", label: t("Customers", "வாடிக்கையாளர்"), icon: Users, page: CustomerReport, desc: t("Balances & credit summary", "இருப்பு & கடன் சுருக்கம்") },
    { key: "customer-history", label: t("Customer Ledger", "வாடிக்கையாளர் லெட்ஜர்"), icon: FileText, page: CustomerHistory, desc: t("Full ledger per customer", "ஒவ்வொரு வாடிக்கையாளருக்கும் முழு லெட்ஜர்") },
    { key: "customer-wise-sales", label: t("Customer-wise Sales", "வாடிக்கையாளர் வாரியான விற்பனை"), icon: BarChart3, page: CustomerWiseSales, desc: t("Sales grouped by customer", "வாடிக்கையாளர் வாரியாக விற்பனை") },
    { key: "items", label: t("Items", "பொருட்கள்"), icon: Package, page: ItemWiseReport, desc: t("Top items by quantity & revenue", "அளவு & வருவாயில் முன்னணி பொருட்கள்") },
    { key: "parties", label: t("Suppliers", "சப்ளையர்"), icon: Handshake, page: PartyWiseReport, desc: t("Commission, net payable & payments", "கமிஷன், நிகரம் & கட்டணங்கள்") },
    { key: "stock", label: t("Stock", "இருப்பு"), icon: Package, page: StockReport, desc: t("Closing stock, valuation & low stock", "முடிவு இருப்பு, மதிப்பு & குறைந்த இருப்பு") },
  ];
  const active = tabs.find((x) => x.key === tab) ?? tabs[0];
  const ActivePage = active.page;

  return (
    <div className="w-full min-w-0 max-w-full space-y-4 overflow-x-clip pb-[calc(88px+env(safe-area-inset-bottom))] lg:pb-6">
      <div className="-mx-1 flex max-w-[calc(100%+0.5rem)] gap-1.5 overflow-x-auto overscroll-x-contain px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label={t("Reports", "அறிக்கைகள்")}>
        {tabs.map((x) => (
          <button key={x.key} type="button" role="tab" aria-selected={active.key === x.key} onClick={() => go(x.key)}
            className={`flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm font-semibold transition-colors ${
              active.key === x.key ? "bg-teal-600 text-white shadow-sm" : "bg-white text-slate-600 border hover:border-teal-300"}`}>
            <x.icon className="h-4 w-4" />{x.label}
          </button>
        ))}
      </div>
      {active.key === "overview"
        ? <ReportsOverview tabs={tabs.slice(1)} go={go} />
        : <Suspense fallback={<div className="ent-loading min-h-[40vh]"><span className="h-8 w-8 animate-spin rounded-full border-[3px] border-teal-100 border-t-teal-600" /></div>}>
            <ActivePage />
          </Suspense>}
    </div>
  );
}

function ReportsOverview({ tabs, go }: { tabs: any[]; go: (k: string) => void }) {
  const { t } = useLanguage();
  const { data: sales = [] } = useQuery<any[]>({ queryKey: ["/api/sales"] });
  const { data: collections = [] } = useQuery<any[]>({ queryKey: ["/api/collections"] });
  const { data: customers = [] } = useQuery<any[]>({ queryKey: ["/api/customers"] });
  const istDay = (d: any) => new Date(d).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const today = istDay(new Date());
  const month = today.slice(0, 7);
  const sum = (rows: any[], f: string) => rows.reduce((s, r) => s + (parseFloat(r[f]) || 0), 0);
  // Sales rows are bill line items: count distinct bills, not items.
  const billCount = (rows: any[]) => new Set(rows.map((r) => r.billNo || r.id)).size;
  const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
  const todaySales = sales.filter((s) => istDay(s.saleDate) === today);
  const monthSales = sales.filter((s) => istDay(s.saleDate).startsWith(month));
  const monthCollections = collections.filter((c) => istDay(c.collectionDate).startsWith(month));
  const kpis = [
    { label: t("Today's Sales", "இன்றைய விற்பனை"), value: inr(sum(todaySales, "total")), sub: `${billCount(todaySales)} ${t("bills", "பில்கள்")}`, tab: "sales" },
    { label: t("Month Sales", "மாத விற்பனை"), value: inr(sum(monthSales, "total")), sub: `${billCount(monthSales)} ${t("bills", "பில்கள்")}`, tab: "sales" },
    { label: t("Month Collections", "மாத வசூல்"), value: inr(sum(monthCollections, "amount")), sub: `${monthCollections.length} ${t("receipts", "ரசீதுகள்")}`, tab: "collections" },
    { label: t("Customer Outstanding", "வாடிக்கையாளர் நிலுவை"), value: inr(customers.reduce((s, c) => s + Math.max(0, parseFloat(c.currentBalance) || 0), 0)), sub: `${customers.length} ${t("customers", "வாடிக்கையாளர்")}`, tab: "net-balance" },
  ];
  const byKey = Object.fromEntries(tabs.map((x) => [x.key, x]));
  const groups: { title: string; items: { key?: string; href?: string; label?: string; desc?: string; icon?: any }[] }[] = [
    { title: t("Money", "பணம்"), items: [
      { key: "net-balance" }, { key: "profit-loss" },
      { key: "sales", label: t("Day Summary", "நாள் சுருக்கம்"), desc: t("Today's sales, bills & totals", "இன்றைய விற்பனை, பில்கள் & மொத்தம்") },
    ]},
    { title: t("Sales · Purchase · Collection", "விற்பனை · கொள்முதல் · வசூல்"), items: [
      { key: "sales" }, { key: "purchases" }, { key: "collections" }, { key: "items" }, { key: "stock" },
    ]},
    { title: t("People", "நபர்கள்"), items: [
      { key: "customers" }, { key: "customer-history" }, { key: "customer-wise-sales" }, { key: "parties" },
      { href: "/staff", label: t("Staff & Labour", "பணியாளர் & கூலி"), desc: t("Wages, advances & attendance", "கூலி, முன்பணம் & வருகை"), icon: Users },
    ]},
    { title: t("Operations", "செயல்பாடுகள்"), items: [
      { href: "/expenses", label: t("Expenses", "செலவுகள்"), desc: t("Operating expenses & approvals", "இயக்க செலவுகள் & ஒப்புதல்கள்"), icon: Receipt },
      { href: "/vehicles", label: t("Vehicles & Loads", "வாகனம் & லோடு"), desc: t("Trips, loads & vehicle costs", "பயணங்கள், லோடுகள் & வாகன செலவுகள்"), icon: Truck },
    ]},
  ];
  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <div className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-4">
        {kpis.map((k) => (
          <button key={k.label} type="button" onClick={() => go(k.tab)} className="min-h-[44px] min-w-0 text-left">
            <Card className="h-full border-slate-200 bg-white shadow-none transition-shadow hover:shadow-md"><CardContent className="min-w-0 p-3 sm:p-4">
              <p className="break-words text-xs font-medium uppercase leading-snug tracking-wide text-slate-500">{k.label}</p>
              <p className="mt-1 min-w-0 text-lg font-extrabold tabular-nums [overflow-wrap:anywhere] sm:text-xl md:text-2xl" style={{ color: "#0B1F3A" }}>{k.value}</p>
              <p className="mt-0.5 break-words text-xs leading-snug tabular-nums text-slate-500">{k.sub}</p>
            </CardContent></Card>
          </button>
        ))}
      </div>
      {groups.map((g) => (
        <section key={g.title}>
          <h2 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">{g.title}</h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3">
            {g.items.map((item) => {
              const tab = item.key ? byKey[item.key] : null;
              const Icon = item.icon || tab?.icon || BarChart3;
              const label = item.label || tab?.label;
              const desc = item.desc || tab?.desc;
              const card = (
                <Card className="h-full border-slate-200 bg-white shadow-none transition-shadow hover:shadow-md"><CardContent className="flex min-w-0 items-center gap-3 p-3 sm:p-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700"><Icon className="h-5 w-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-bold leading-snug [overflow-wrap:anywhere]" style={{ color: "#0B1F3A" }}>{label}</span>
                    <span className="block break-words text-xs leading-snug text-slate-500">{desc}</span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                </CardContent></Card>
              );
              return item.href
                ? <Link key={item.href} href={item.href} className="block min-h-[44px] min-w-0">{card}</Link>
                : <button key={g.title + item.key + label} type="button" onClick={() => go(item.key!)} className="min-h-[44px] min-w-0 text-left">{card}</button>;
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
