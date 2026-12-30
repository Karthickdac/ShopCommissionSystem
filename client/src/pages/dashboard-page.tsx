import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/lib/language-context";
import { useAuth } from "@/hooks/use-auth";
import {
  TrendingUp, ShoppingCart, Banknote, HandCoins, Receipt,
  Users, Handshake, MessageCircle, ScanBarcode, FilePlus2, BarChart3, Boxes,
} from "lucide-react";

/** Simplified dashboard: today's money, outstanding, WhatsApp status, quick actions. */
export default function DashboardPage() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const shopId = user?.shopId;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const istDay = (d: any) => (d ? new Date(d).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) : "");
  const num = (v: any) => parseFloat(v) || 0;
  const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

  const { data: sales = [] } = useQuery<any[]>({ queryKey: ["/api/sales"] });
  const { data: purchases = [] } = useQuery<any[]>({ queryKey: ["/api/purchases"] });
  const { data: collections = [] } = useQuery<any[]>({ queryKey: ["/api/collections"] });
  const { data: supplierPayments = [] } = useQuery<any[]>({ queryKey: ["/api/supplier-payments"] });
  const { data: customers = [] } = useQuery<any[]>({ queryKey: ["/api/customers"] });
  const { data: expensesData } = useQuery<any>({
    queryKey: ["/api/expenses", "dashboard", today],
    queryFn: async () => {
      const res = await fetch(`/api/expenses?from=${today}&to=${today}&branch=all`, { credentials: "include" });
      return res.ok ? res.json() : null;
    },
  });
  const { data: waStatus } = useQuery<any>({
    queryKey: ["whatsapp-web-status", shopId],
    enabled: Boolean(shopId),
    queryFn: async () => {
      const res = await fetch(`/api/whatsapp/web/status/${shopId}`, { credentials: "include" });
      return res.ok ? res.json() : null;
    },
  });

  const todaySum = (rows: any[], dateField: string, amt: (r: any) => number) =>
    rows.filter((r) => istDay(r[dateField]) === today).reduce((s, r) => s + amt(r), 0);

  const customerOutstanding = customers.reduce((s, c) => s + Math.max(0, num(c.currentBalance)), 0);
  const supplierOutstanding = Math.max(0,
    purchases.reduce((s, p) => s + num(p.netAmount || p.total), 0) -
    supplierPayments.reduce((s, p) => s + num(p.amount), 0));
  const todayExpenses = (expensesData?.expenses ?? [])
    .filter((e: any) => e.status !== "rejected")
    .reduce((s: number, e: any) => s + num(e.amount), 0);
  const waConnected = waStatus?.state === "connected";
  const { data: stockData } = useQuery<any>({
    queryKey: ["/api/stock/summary", "dashboard"],
    queryFn: async () => {
      const res = await fetch(`/api/stock/summary?branch=all`, { credentials: "include" });
      return res.ok ? res.json() : null;
    },
  });

  const stats = [
    { label: t("Today's Sales", "இன்றைய விற்பனை"), value: inr(todaySum(sales, "saleDate", (r) => num(r.total))), icon: TrendingUp, cls: "bg-teal-50 text-teal-700", href: "/reports?tab=sales" },
    { label: t("Today's Purchase", "இன்றைய கொள்முதல்"), value: inr(todaySum(purchases, "purchaseDate", (r) => num(r.netAmount || r.total))), icon: ShoppingCart, cls: "bg-teal-50 text-teal-700", href: "/reports?tab=purchases" },
    { label: t("Today's Collection", "இன்றைய வசூல்"), value: inr(todaySum(collections, "collectionDate", (r) => num(r.amount))), icon: Banknote, cls: "bg-teal-50 text-teal-700", href: "/collection" },
    { label: t("Supplier Paid Today", "இன்று சப்ளையர் கட்டணம்"), value: inr(todaySum(supplierPayments, "paymentDate", (r) => num(r.amount))), icon: HandCoins, cls: "bg-teal-50 text-teal-700", href: "/supplier-payments" },
    { label: t("Today's Expenses", "இன்றைய செலவுகள்"), value: inr(todayExpenses), icon: Receipt, cls: "bg-teal-50 text-teal-700", href: "/expenses" },
    { label: t("Customer Outstanding", "வாடிக்கையாளர் நிலுவை"), value: inr(customerOutstanding), icon: Users, cls: "bg-teal-50 text-teal-700", href: "/reports?tab=net-balance" },
    { label: t("Supplier Outstanding", "சப்ளையர் நிலுவை"), value: inr(supplierOutstanding), icon: Handshake, cls: "bg-teal-50 text-teal-700", href: "/supplier-payments" },
    {
      label: t("Stock Value", "இருப்பு மதிப்பு") +
        (stockData?.totals?.lowStock ? ` · ${stockData.totals.lowStock} ${t("low", "குறைவு")}` : ""),
      value: inr(stockData?.totals?.value ?? 0),
      icon: Boxes,
      cls: stockData?.totals?.lowStock ? "bg-amber-50 text-amber-700" : "bg-teal-50 text-teal-700",
      href: "/stock",
    },
    {
      label: "WhatsApp",
      value: waConnected ? t("Connected", "இணைக்கப்பட்டது") : t("Not connected", "இணைக்கப்படவில்லை"),
      icon: MessageCircle,
      cls: waConnected ? "bg-teal-50 text-teal-700" : "bg-slate-100 text-slate-500",
      href: "/settings/whatsapp?tab=connection",
    },
  ];

  const actions = [
    { label: t("New Sale (POS)", "புதிய விற்பனை (POS)"), icon: ScanBarcode, href: "/pos", cls: "" },
    { label: t("Collection", "வசூல்"), icon: Banknote, href: "/collection", cls: "" },
    { label: t("Purchase Voucher", "கொள்முதல் வௌச்சர்"), icon: FilePlus2, href: "/purchase-voucher", cls: "" },
    { label: t("Supplier Payment", "சப்ளையர் கட்டணம்"), icon: HandCoins, href: "/supplier-payments", cls: "" },
    { label: t("Expenses", "செலவுகள்"), icon: Receipt, href: "/expenses", cls: "" },
    { label: t("Reports", "அறிக்கைகள்"), icon: BarChart3, href: "/reports", cls: "" },
  ];

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Link key={s.label} href={s.href}>
            <Card className="h-full cursor-pointer transition-shadow hover:shadow-md">
              <CardContent className="flex items-start justify-between gap-2 p-3.5 md:p-5">
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-slate-500">{s.label}</p>
                  <p className="mt-1 truncate text-lg font-extrabold tabular-nums md:text-2xl" style={{ color: "#0B1F3A" }}>{s.value}</p>
                </div>
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${s.cls}`}><s.icon className="h-5 w-5" /></span>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <div>
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">{t("Quick Actions", "விரைவு செயல்கள்")}</h2>
        <div className="grid grid-cols-3 gap-3 lg:grid-cols-6">
          {actions.map((a) => (
            <Link key={a.href + a.label} href={a.href}>
              <div className="flex min-h-[92px] cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 text-center shadow-sm transition-shadow hover:shadow-md active:scale-[0.98]">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700"><a.icon className="h-5 w-5" /></span>
                <span className="text-xs font-bold leading-tight text-slate-800 md:text-sm">{a.label}</span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
