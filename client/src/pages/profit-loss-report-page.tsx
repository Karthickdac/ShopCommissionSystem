import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useShop, useShops } from "@/hooks/use-shop";
import { apiRequest } from "@/lib/queryClient";
import { printReportDocument, generateReportPDF } from "@/utils/document-print";
import { Download, Printer, Receipt, TrendingDown, TrendingUp } from "lucide-react";
import { categoryLabel, downloadCsv, inr, presetRange } from "./finance-common";
import { useLanguage } from "@/lib/language-context";

export default function ProfitLossReportPage() {
  const { toast } = useToast();
  const { t, language } = useLanguage();
  const { shop } = useShop();
  const { data: branches = [] } = useShops();
  const [preset, setPreset] = useState("month");
  const [range, setRange] = useState(presetRange("month"));
  const [branch, setBranch] = useState("all");

  const { data, isLoading } = useQuery<any>({
    queryKey: ["/api/reports/profit-loss", range.from, range.to, branch],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/reports/profit-loss?from=${range.from}&to=${range.to}&branch=${branch}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load Profit & Loss");
      return json;
    },
  });
  const c = data?.current;
  const p = data?.previous;
  const applyPreset = (v: string) => { setPreset(v); if (v !== "custom") setRange(presetRange(v)); };
  const delta = (cur?: number, prev?: number) => {
    if (cur == null || prev == null) return null;
    const diff = Math.round((cur - prev) * 100) / 100;
    return `${diff >= 0 ? "▲" : "▼"} ${inr(Math.abs(diff))} ${t("vs previous", "முந்தையதுடன்")}`;
  };

  // Profit = Margin + Commission + Other charges; Overall P&L = Profit - Expenses.
  const statement: Array<[string, number, boolean?, string?]> = c ? [
    ["Sales revenue / விற்பனை வருமானம்", c.salesRevenue, false, t("Sales revenue", "விற்பனை வருமானம்")],
    ["Gross purchases (Edit price) / மொத்த கொள்முதல்", -c.grossPurchases, false, t("Gross purchases (Edit price)", "மொத்த கொள்முதல் (திருத்த விலை)")],
    ...(c.estimatedPurchases > 0 ? [["of which estimated (supplier bill not saved yet) / மதிப்பீடு (சப்ளையர் பில் சேமிக்கப்படவில்லை)", -c.estimatedPurchases, false, t("of which estimated — supplier bill not saved yet, voucher price used", "மதிப்பீடு — சப்ளையர் பில் சேமிக்கப்படவில்லை, வவுச்சர் விலை")] as [string, number, boolean, string]] : []),
    ["Margin (Sold - Edit) / மார்ஜின்", c.margin, true, t("Margin (Sold - Edit)", "மார்ஜின் (விற்றது - திருத்த விலை)")],
    ["Add: Total commission / கமிஷன்", c.commission, false, t("Add: Total commission", "கூட்டு: மொத்த கமிஷன்")],
    ["Add: Market fee / சந்தை கட்டணம்", c.charges.marketFee, false, t("Add: Market fee", "கூட்டு: சந்தை கட்டணம்")],
    ["Add: Transport / போக்குவரத்து", c.charges.transport, false, t("Add: Transport", "கூட்டு: போக்குவரத்து")],
    ["Add: Ice / பனிக்கட்டி", c.charges.iceCharges, false, t("Add: Ice", "கூட்டு: பனிக்கட்டி")],
    ["Add: Box / பெட்டி", c.charges.boxCharges, false, t("Add: Box", "கூட்டு: பெட்டி")],
    ["Profit (Margin + Commission + Other charges) / இலாபம்", c.profit, true, t("Profit (Margin + Commission + Other charges)", "இலாபம் (மார்ஜின் + கமிஷன் + மற்ற கட்டணங்கள்)")],
    ...c.expensesByCategory.map((e: any): [string, number, boolean, string] => { const [ta, en] = categoryLabel(e.category).split(" / "); return [`Less expense: ${categoryLabel(e.category)}`, -e.amount, false, t(`Less expense: ${en ?? e.category}`, `கழிவு செலவு: ${ta ?? e.category}`)]; }),
    ["Total expenses / மொத்த செலவுகள்", -c.totalExpenses, true, t("Total expenses", "மொத்த செலவுகள்")],
    ...(c.shopStockLoss > 0 ? [["Less: Shop stock loss (rotten/waste) / கடை இருப்பு நட்டம்", -c.shopStockLoss, false, t("Less: Shop stock loss (rotten/waste)", "கழிவு: கடை இருப்பு நட்டம் (அழுகல்/வீண்)")] as [string, number, boolean, string]] : []),
    ...(c.supplierStockLoss > 0 ? [["Supplier stock loss (payable deducted, no shop loss) / சப்ளையர் இருப்பு நட்டம்", 0, false, t("Supplier stock loss (payable deducted, no shop loss)", "சப்ளையர் இருப்பு நட்டம் (செலுத்த வேண்டியதில் கழிவு, கடை நட்டம் இல்லை)")] as [string, number, boolean, string]] : []),
    [c.netProfit >= 0 ? "Overall P&L (Net profit) / நிகர இலாபம்" : "Overall P&L (Net loss) / நிகர நட்டம்", c.netProfit, true, c.netProfit >= 0 ? t("Overall P&L (Net profit)", "மொத்த இலாப நட்டம் (நிகர இலாபம்)") : t("Overall P&L (Net loss)", "மொத்த இலாப நட்டம் (நிகர நட்டம்)")],
  ] : [];
  const headers = ["Particulars / விபரம்", "Amount / தொகை"];
  const rows = statement.map(([label, amount]) => [label, inr(amount)]);
  const printDoc = () => printReportDocument({
    shop: (shop as any) ?? {}, titleEn: "Profit & Loss Report", titleTa: "இலாப நட்ட அறிக்கை",
    period: `${range.from} to ${range.to}`, headers, rows,
    summaryLines: c ? [
      `Margin: ${c.marginPercent}%  |  Gross margin: ${c.grossMarginPercent}%`,
      `Cash view (not profit): Collections ${inr(c.cash.collectionsReceived)} − Supplier payments ${inr(c.cash.supplierPaymentsPaid)} − Expenses ${inr(c.cash.expensesPaid)} = Net cash flow ${inr(c.cash.netCashFlow)}`,
    ] : [],
    summaryLinesTa: c ? [
      `இலாப விகிதம்: ${c.marginPercent}%  |  மொத்த இலாப விகிதம்: ${c.grossMarginPercent}%`,
      `பண நிலை (இலாபம் அல்ல): வசூல் ${inr(c.cash.collectionsReceived)} − சப்ளையர் பணம் ${inr(c.cash.supplierPaymentsPaid)} − செலவுகள் ${inr(c.cash.expensesPaid)} = நிகர பண ஓட்டம் ${inr(c.cash.netCashFlow)}`,
    ] : [],
    footerNote: "Profit = Margin (Sold - Edit) + Total commission + Other charges. Overall P&L = Profit - Expenses - Shop stock loss. Opening balances excluded.",
    footerNoteTa: "இலாபம் = மார்ஜின் (விற்றது - திருத்த விலை) + மொத்த கமிஷன் + மற்ற கட்டணங்கள். மொத்த இலாப நட்டம் = இலாபம் - செலவுகள். தொடக்க இருப்பு சேர்க்கப்படவில்லை.",
    columnWidths: [72, 28],
  });

  return (
    <div className="mx-auto w-full min-w-0 max-w-7xl space-y-3 overflow-x-clip px-0 pb-[calc(88px+env(safe-area-inset-bottom))] pt-1 sm:space-y-4 lg:pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h1 className="break-words text-xl font-bold leading-snug sm:text-2xl">{t("Profit & Loss", "இலாப நட்ட அறிக்கை")}</h1>
          <p className="max-w-3xl break-words text-sm leading-snug text-muted-foreground">
            {t("Profit = Margin (Sold - Edit) + Total commission + Other charges (market/transport/ice/box). Overall P&L = Profit - Expenses - Shop stock loss. Supplier-borne stock loss deducts supplier payable, no shop loss. No double counting; opening balances excluded.",
               "இலாபம் = மார்ஜின் (விற்றது - திருத்த விலை) + மொத்த கமிஷன் + மற்ற கட்டணங்கள் (சந்தை/போக்குவரத்து/பனிக்கட்டி/பெட்டி). மொத்த இலாப நட்டம் = இலாபம் - செலவுகள் - கடை இருப்பு நட்டம். சப்ளையர் ஏற்கும் இருப்பு நட்டம் செலுத்த வேண்டியதில் கழியும், கடை நட்டம் இல்லை. இரட்டை கணக்கு இல்லை; தொடக்க இருப்பு சேர்க்கப்படவில்லை.")}
          </p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Button variant="outline" asChild className="min-h-[44px] min-w-[132px] flex-1 whitespace-normal sm:flex-none"><Link href="/expenses">{t("Expense Management", "செலவு மேலாண்மை")}</Link></Button>
          <Button variant="outline" onClick={printDoc} disabled={!c} className="min-h-[44px] min-w-[132px] flex-1 whitespace-normal sm:flex-none"><Printer className="mr-1 h-4 w-4" />{t("Print", "அச்சிடுக")}</Button>
          <Button variant="outline" disabled={!c} className="min-h-[44px] min-w-[132px] flex-1 whitespace-normal sm:flex-none" onClick={() => generateReportPDF(rows, "Profit_Loss_Report", headers, "Profit & Loss Report", {
            titleTa: "இலாப நட்ட அறிக்கை", shopInfo: (shop as any) ?? {},
            dateRange: { startDate: range.from, endDate: range.to },
            summaryLines: c ? [`Margin: ${c.marginPercent}% | Gross margin: ${c.grossMarginPercent}%`] : [],
            summaryLinesTa: c ? [`இலாப விகிதம்: ${c.marginPercent}% | மொத்த இலாப விகிதம்: ${c.grossMarginPercent}%`] : [],
            columnWidths: [72, 28],
          }).catch((e) => toast({ title: e.message, variant: "destructive" }))}><Receipt className="mr-1 h-4 w-4" />PDF</Button>
          <Button variant="outline" disabled={!c} className="min-h-[44px] min-w-[132px] flex-1 whitespace-normal sm:flex-none" onClick={() => downloadCsv(`profit-loss-${range.from}-${range.to}.csv`, headers, rows)}>
            <Download className="mr-1 h-4 w-4" />{t("Excel / CSV", "Excel / CSV")}</Button>
        </div>
      </div>

      <Card className="min-w-0 overflow-hidden"><CardContent className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 sm:p-4 lg:grid-cols-4">
        <div className="min-w-0"><Label className="mb-1 block">{t("Period", "காலம்")}</Label>
          <Select value={preset} onValueChange={applyPreset}><SelectTrigger className="min-h-[44px] w-full min-w-0"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="today">{t("Today", "இன்று")}</SelectItem><SelectItem value="week">{t("This week", "இந்த வாரம்")}</SelectItem>
              <SelectItem value="month">{t("This month", "இந்த மாதம்")}</SelectItem><SelectItem value="custom">{t("Custom", "தனிப்பயன்")}</SelectItem>
            </SelectContent></Select></div>
        <div className="min-w-0"><Label className="mb-1 block">{t("From", "முதல்")}</Label><Input type="date" className="min-h-[44px] w-full min-w-0" value={range.from} onChange={(e) => { setPreset("custom"); setRange({ ...range, from: e.target.value }); }} /></div>
        <div className="min-w-0"><Label className="mb-1 block">{t("To", "வரை")}</Label><Input type="date" className="min-h-[44px] w-full min-w-0" value={range.to} onChange={(e) => { setPreset("custom"); setRange({ ...range, to: e.target.value }); }} /></div>
        <div className="min-w-0"><Label className="mb-1 block">{t("Branch", "கிளை")}</Label>
          <Select value={branch} onValueChange={setBranch}><SelectTrigger className="min-h-[44px] w-full min-w-0"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">{t("All branches", "அனைத்து கிளைகள்")}</SelectItem>
              {branches.map((b: any) => <SelectItem key={b.id} value={String(b.id)}>{language === "ta" ? b.name : (b.englishName || b.name)}</SelectItem>)}
            </SelectContent></Select></div>
      </CardContent></Card>

      {isLoading && <p className="text-sm text-muted-foreground">{t("Loading Profit & Loss…", "இலாப நட்டம் ஏற்றப்படுகிறது…")}</p>}
      {c && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-4">
            {[
              [t("Sales revenue", "விற்பனை"), c.salesRevenue, delta(c.salesRevenue, p?.salesRevenue)],
              [t("Profit", "இலாபம்"), c.profit, delta(c.profit, p?.profit)],
              [c.netProfit >= 0 ? t("Net profit", "நிகர இலாபம்") : t("Net loss", "நிகர நட்டம்"), c.netProfit, delta(c.netProfit, p?.netProfit)],
              [t("Net margin", "விளிம்பு"), null, `${t("Previous", "முந்தையது")}: ${p?.marginPercent ?? 0}%`],
            ].map(([label, value, sub], i) => (
              <Card key={label as string} className={i === 2 ? (c.netProfit >= 0 ? "border-emerald-300" : "border-red-300") : ""}>
                <CardContent className="min-w-0 p-3 sm:p-4">
                  <div className="flex min-w-0 items-start gap-1 break-words text-xs leading-snug text-muted-foreground">
                    {i === 2 && (c.netProfit >= 0 ? <TrendingUp className="h-4 w-4 text-emerald-600" /> : <TrendingDown className="h-4 w-4 text-red-600" />)}{label}
                  </div>
                  <div className={`min-w-0 text-base font-bold tabular-nums [overflow-wrap:anywhere] sm:text-2xl ${i === 2 ? (c.netProfit >= 0 ? "text-emerald-700" : "text-red-700") : ""}`}>
                    {value == null ? `${c.marginPercent}%` : inr(value as number)}
                  </div>
                  <div className="break-words text-xs leading-snug tabular-nums text-muted-foreground">{sub}</div>
                </CardContent></Card>
            ))}
          </div>
          <p className="break-words text-xs leading-snug tabular-nums text-muted-foreground">{t("Previous period", "முந்தைய காலம்")}: {data.previousPeriod.from} {t("to", "முதல்")} {data.previousPeriod.to} · {t("Sales", "விற்பனை")} {inr(p.salesRevenue)} · {t("Net", "நிகரம்")} {inr(p.netProfit)}</p>

          <div className="grid min-w-0 gap-3 lg:grid-cols-2">
            <Card className="min-w-0 overflow-hidden"><CardHeader className="pb-2"><CardTitle className="break-words text-base leading-snug">{t("Statement", "அறிக்கை")}</CardTitle></CardHeader>
              <CardContent className="max-w-full overflow-x-auto overscroll-x-contain p-0 [-webkit-overflow-scrolling:touch]">
                <table className="w-full text-sm"><tbody>
                  {statement.map(([label, amount, bold, screenLabel]) => (
                    <tr key={label} className={`border-b last:border-0 ${bold ? "bg-muted/50 font-bold" : ""}`}>
                      <td className="min-w-0 break-words px-3 py-2 leading-snug [overflow-wrap:anywhere]">{screenLabel ?? label}</td>
                      <td className={`whitespace-nowrap px-3 py-2 text-right tabular-nums ${amount < 0 ? "text-red-700" : ""}`}>{inr(amount)}</td>
                    </tr>
                  ))}
                </tbody></table>
                {c.operatingExpenses === 0 && (
                  <p className="break-words p-3 text-sm leading-snug text-muted-foreground">{t("Expenses are ₹0 — record rent, salary, labour etc. in", "செலவுகள் ₹0 — வாடகை, சம்பளம், கூலி போன்றவற்றை இதில் பதிவு செய்யவும்")} <Link className="text-teal-700 underline" href="/expenses">{t("Expense Management", "செலவு மேலாண்மை")}</Link>.</p>
                )}
              </CardContent></Card>

            <div className="min-w-0 space-y-3">
              <Card><CardHeader className="pb-2"><CardTitle className="break-words text-base leading-snug">{t("Cash view — not profit", "பணப்புழக்கம் — இலாபம் அல்ல")}</CardTitle></CardHeader>
                <CardContent className="space-y-1 text-sm">
                  {[[t("Collections received", "வசூல்"), c.cash.collectionsReceived],
                    [t("Supplier payments paid", "சப்ளையர் பணம்"), -c.cash.supplierPaymentsPaid],
                    [t("Expenses paid", "செலவுகள்"), -c.cash.expensesPaid],
                    [t("Net cash flow", "நிகர பணப்புழக்கம்"), c.cash.netCashFlow]].map(([label, amount]: any, i) => (
                    <div key={label} className={`flex items-start justify-between gap-3 ${i === 3 ? "border-t pt-2 font-bold" : ""}`}>
                      <span className="min-w-0 break-words leading-snug">{label}</span><span className="shrink-0 whitespace-nowrap tabular-nums">{inr(amount)}</span></div>
                  ))}
                </CardContent></Card>
              <Card><CardHeader className="pb-2"><CardTitle className="break-words text-base leading-snug">{t("Day-wise profit & P&L", "நாள் வாரியாக இலாபம் மற்றும் நிகரம்")}</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {c.dayWise.length === 0 && <p className="text-sm text-muted-foreground">{t("No sales, purchases or expenses in this period.", "இந்த காலத்தில் விற்பனை, கொள்முதல் அல்லது செலவுகள் இல்லை.")}</p>}
                  {c.dayWise.map((d: any) => {
                    const max = Math.max(1, ...c.dayWise.map((x: any) => Math.abs(x.netProfit)));
                    return (
                      <div key={d.date} className="text-sm">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5"><span className="tabular-nums">{d.date}</span>
                          <span className="min-w-0 break-words tabular-nums text-muted-foreground">{t("Margin", "மார்ஜின்")} {inr(d.margin)} + {t("Comm", "கமிஷன்")} {inr(d.commission)} + {t("Charges", "கட்டணங்கள்")} {inr(d.otherCharges)} = {t("Profit", "இலாபம்")} {inr(d.profit)} · {t("Exp", "செலவு")} {inr(d.expenses)}</span>
                          <b className={`whitespace-nowrap tabular-nums ${d.netProfit < 0 ? "text-red-700" : "text-emerald-700"}`}>{inr(d.netProfit)}</b></div>
                        <div className="h-2 rounded bg-muted"><div className={`h-2 rounded ${d.netProfit < 0 ? "bg-red-500" : "bg-emerald-600"}`}
                          style={{ width: `${Math.min(100, (Math.abs(d.netProfit) / max) * 100)}%` }} /></div>
                      </div>
                    );
                  })}
                </CardContent></Card>
            </div>
          </div>

          <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {([[t("Top products (sales)", "முன்னணி பொருட்கள் (விற்பனை)"), c.topProducts], [t("Top customers (sales)", "முன்னணி வாடிக்கையாளர் (விற்பனை)"), c.topCustomers],
               [t("Top suppliers (commission)", "முன்னணி சப்ளையர் (கமிஷன்)"), c.topSuppliers]] as const).map(([title, rows]) => (
              <Card key={title} className="min-w-0 overflow-hidden"><CardHeader className="pb-2"><CardTitle className="break-words text-base leading-snug">{title}</CardTitle></CardHeader>
                <CardContent className="space-y-1 text-sm">
                  {rows.length === 0 && <p className="text-muted-foreground">{t("No data in this period.", "இந்த காலத்தில் தரவு இல்லை.")}</p>}
                  {rows.map((r: any) => <div key={r.id} className="flex items-start justify-between gap-2"><span className="min-w-0 break-words leading-snug [overflow-wrap:anywhere]">{r.name}</span><b className="shrink-0 whitespace-nowrap tabular-nums">{inr(r.amount)}</b></div>)}
                </CardContent></Card>
            ))}
            <Card className="min-w-0 overflow-hidden"><CardHeader className="pb-2"><CardTitle className="break-words text-base leading-snug">{t("Branch-wise net", "கிளை வாரியாக நிகரம்")}</CardTitle></CardHeader>
              <CardContent className="space-y-1 text-sm">
                {c.byBranch.length === 0 && <p className="text-muted-foreground">{t("No branch activity in this period.", "இந்த காலத்தில் கிளை செயல்பாடு இல்லை.")}</p>}
                {c.byBranch.map((b: any) => <div key={b.shopId} className="flex items-start justify-between gap-2"><span className="min-w-0 break-words leading-snug [overflow-wrap:anywhere]">{b.name}</span><b className="shrink-0 whitespace-nowrap tabular-nums">{inr(b.netProfit)}</b></div>)}
              </CardContent></Card>
          </div>
        </>
      )}
    </div>
  );
}
