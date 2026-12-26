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

export default function ProfitLossReportPage() {
  const { toast } = useToast();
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
    return `${diff >= 0 ? "▲" : "▼"} ${inr(Math.abs(diff))} vs previous`;
  };

  const statement: Array<[string, number, boolean?]> = c ? [
    ["Sales revenue / விற்பனை வருமானம்", c.salesRevenue, true],
    ["Gross purchases / மொத்த கொள்முதல்", -c.grossPurchases],
    ["Less: Commission retained / கமிஷன்", c.commission],
    ["Less: Market fee deducted / சந்தை கட்டணம்", c.charges.marketFee],
    ["Less: Transport deducted / போக்குவரத்து", c.charges.transport],
    ["Less: Ice deducted / பனிக்கட்டி", c.charges.iceCharges],
    ["Less: Box deducted / பெட்டி", c.charges.boxCharges],
    ["Net payable to suppliers / சப்ளையருக்கு நிகரம்", -c.netPayable, true],
    ["Gross profit / மொத்த இலாபம்", c.grossProfit, true],
    ...c.expensesByCategory.map((e: any): [string, number] => [`Expense: ${categoryLabel(e.category)}`, -e.amount]),
    ["Operating expenses / இயக்க செலவுகள்", -c.operatingExpenses, true],
    [c.netProfit >= 0 ? "Net profit / நிகர இலாபம்" : "Net loss / நிகர நட்டம்", c.netProfit, true],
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
    footerNote: "Net profit = Sales − Net payable to suppliers (gross purchases − commission − charges) − Operating expenses. Opening balances excluded.",
    footerNoteTa: "நிகர இலாபம் = விற்பனை − சப்ளையருக்கு நிகரம் (மொத்த கொள்முதல் − கமிஷன் − கட்டணங்கள்) − இயக்க செலவுகள். தொடக்க இருப்பு சேர்க்கப்படவில்லை.",
    columnWidths: [72, 28],
  });

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold sm:text-2xl">இலாப நட்ட அறிக்கை / Profit &amp; Loss</h1>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Sales − net payable to suppliers (gross purchases − commission − market/transport/ice/box charges)
            − operating expenses. No double counting; opening balances excluded.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild><Link href="/expenses">Expense Management</Link></Button>
          <Button variant="outline" onClick={printDoc} disabled={!c}><Printer className="mr-1 h-4 w-4" />Print</Button>
          <Button variant="outline" disabled={!c} onClick={() => generateReportPDF(rows, "Profit_Loss_Report", headers, "Profit & Loss Report", {
            titleTa: "இலாப நட்ட அறிக்கை", shopInfo: (shop as any) ?? {},
            dateRange: { startDate: range.from, endDate: range.to },
            summaryLines: c ? [`Margin: ${c.marginPercent}% | Gross margin: ${c.grossMarginPercent}%`] : [],
            summaryLinesTa: c ? [`இலாப விகிதம்: ${c.marginPercent}% | மொத்த இலாப விகிதம்: ${c.grossMarginPercent}%`] : [],
            columnWidths: [72, 28],
          }).catch((e) => toast({ title: e.message, variant: "destructive" }))}><Receipt className="mr-1 h-4 w-4" />PDF</Button>
          <Button variant="outline" disabled={!c} onClick={() => downloadCsv(`profit-loss-${range.from}-${range.to}.csv`, headers, rows)}>
            <Download className="mr-1 h-4 w-4" />Excel / CSV</Button>
        </div>
      </div>

      <Card><CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div><Label>Period</Label>
          <Select value={preset} onValueChange={applyPreset}><SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="today">Today / இன்று</SelectItem><SelectItem value="week">This week / இந்த வாரம்</SelectItem>
              <SelectItem value="month">This month / இந்த மாதம்</SelectItem><SelectItem value="custom">Custom</SelectItem>
            </SelectContent></Select></div>
        <div><Label>From</Label><Input type="date" value={range.from} onChange={(e) => { setPreset("custom"); setRange({ ...range, from: e.target.value }); }} /></div>
        <div><Label>To</Label><Input type="date" value={range.to} onChange={(e) => { setPreset("custom"); setRange({ ...range, to: e.target.value }); }} /></div>
        <div><Label>Branch / கிளை</Label>
          <Select value={branch} onValueChange={setBranch}><SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">Consolidated shop / அனைத்து கிளைகள்</SelectItem>
              {branches.map((b: any) => <SelectItem key={b.id} value={String(b.id)}>{b.name}{b.englishName ? ` / ${b.englishName}` : ""}</SelectItem>)}
            </SelectContent></Select></div>
      </CardContent></Card>

      {isLoading && <p className="text-sm text-muted-foreground">Loading Profit &amp; Loss…</p>}
      {c && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Sales revenue / விற்பனை", c.salesRevenue, delta(c.salesRevenue, p?.salesRevenue)],
              ["Gross profit / மொத்த இலாபம்", c.grossProfit, delta(c.grossProfit, p?.grossProfit)],
              [c.netProfit >= 0 ? "Net profit / நிகர இலாபம்" : "Net loss / நிகர நட்டம்", c.netProfit, delta(c.netProfit, p?.netProfit)],
              ["Net margin / விளிம்பு", null, `Previous: ${p?.marginPercent ?? 0}%`],
            ].map(([label, value, sub], i) => (
              <Card key={label as string} className={i === 2 ? (c.netProfit >= 0 ? "border-emerald-300" : "border-red-300") : ""}>
                <CardContent className="p-4">
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    {i === 2 && (c.netProfit >= 0 ? <TrendingUp className="h-4 w-4 text-emerald-600" /> : <TrendingDown className="h-4 w-4 text-red-600" />)}{label}
                  </div>
                  <div className={`text-lg font-bold sm:text-2xl ${i === 2 ? (c.netProfit >= 0 ? "text-emerald-700" : "text-red-700") : ""}`}>
                    {value == null ? `${c.marginPercent}%` : inr(value as number)}
                  </div>
                  <div className="text-xs text-muted-foreground">{sub}</div>
                </CardContent></Card>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Previous period: {data.previousPeriod.from} to {data.previousPeriod.to} · Sales {inr(p.salesRevenue)} · Net {inr(p.netProfit)}</p>

          <div className="grid gap-3 lg:grid-cols-2">
            <Card><CardHeader className="pb-2"><CardTitle className="text-base">Statement / அறிக்கை</CardTitle></CardHeader>
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full text-sm"><tbody>
                  {statement.map(([label, amount, bold]) => (
                    <tr key={label} className={`border-b last:border-0 ${bold ? "bg-muted/50 font-bold" : ""}`}>
                      <td className="px-3 py-2">{label}</td>
                      <td className={`px-3 py-2 text-right whitespace-nowrap ${amount < 0 ? "text-red-700" : ""}`}>{inr(amount)}</td>
                    </tr>
                  ))}
                </tbody></table>
                {c.operatingExpenses === 0 && (
                  <p className="p-3 text-sm text-muted-foreground">Operating expenses are ₹0 — record rent, salary, labour etc. in <Link className="text-teal-700 underline" href="/expenses">Expense Management</Link>.</p>
                )}
              </CardContent></Card>

            <div className="space-y-3">
              <Card><CardHeader className="pb-2"><CardTitle className="text-base">Cash view — not profit / பணப்புழக்கம்</CardTitle></CardHeader>
                <CardContent className="space-y-1 text-sm">
                  {[["Collections received / வசூல்", c.cash.collectionsReceived],
                    ["Supplier payments paid / சப்ளையர் பணம்", -c.cash.supplierPaymentsPaid],
                    ["Operating expenses paid", -c.cash.expensesPaid],
                    ["Net cash flow / நிகர பணப்புழக்கம்", c.cash.netCashFlow]].map(([label, amount]: any, i) => (
                    <div key={label} className={`flex justify-between ${i === 3 ? "border-t pt-2 font-bold" : ""}`}>
                      <span>{label}</span><span>{inr(amount)}</span></div>
                  ))}
                </CardContent></Card>
              <Card><CardHeader className="pb-2"><CardTitle className="text-base">Day-wise net profit / நாள் வாரியாக</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {c.dayWise.length === 0 && <p className="text-sm text-muted-foreground">No sales, purchases or expenses in this period.</p>}
                  {c.dayWise.map((d: any) => {
                    const max = Math.max(1, ...c.dayWise.map((x: any) => Math.abs(x.netProfit)));
                    return (
                      <div key={d.date} className="text-sm">
                        <div className="flex justify-between gap-2"><span>{d.date}</span>
                          <span className="text-muted-foreground">Sales {inr(d.sales)} · Exp {inr(d.expenses)}</span>
                          <b className={d.netProfit < 0 ? "text-red-700" : "text-emerald-700"}>{inr(d.netProfit)}</b></div>
                        <div className="h-2 rounded bg-muted"><div className={`h-2 rounded ${d.netProfit < 0 ? "bg-red-500" : "bg-emerald-600"}`}
                          style={{ width: `${Math.min(100, (Math.abs(d.netProfit) / max) * 100)}%` }} /></div>
                      </div>
                    );
                  })}
                </CardContent></Card>
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-4">
            {([["Top products (sales)", c.topProducts], ["Top customers (sales)", c.topCustomers],
               ["Top suppliers (commission)", c.topSuppliers]] as const).map(([title, rows]) => (
              <Card key={title}><CardHeader className="pb-2"><CardTitle className="text-base">{title}</CardTitle></CardHeader>
                <CardContent className="space-y-1 text-sm">
                  {rows.length === 0 && <p className="text-muted-foreground">No data in this period.</p>}
                  {rows.map((r: any) => <div key={r.id} className="flex justify-between gap-2"><span className="min-w-0 truncate">{r.name}</span><b>{inr(r.amount)}</b></div>)}
                </CardContent></Card>
            ))}
            <Card><CardHeader className="pb-2"><CardTitle className="text-base">Branch-wise net</CardTitle></CardHeader>
              <CardContent className="space-y-1 text-sm">
                {c.byBranch.length === 0 && <p className="text-muted-foreground">No branch activity in this period.</p>}
                {c.byBranch.map((b: any) => <div key={b.shopId} className="flex justify-between gap-2"><span className="min-w-0 truncate">{b.name}</span><b>{inr(b.netProfit)}</b></div>)}
              </CardContent></Card>
          </div>
        </>
      )}
    </div>
  );
}
