import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { useShop, useShops } from "@/hooks/use-shop";
import { apiRequest } from "@/lib/queryClient";
import { printReportDocument, generateReportPDF } from "@/utils/document-print";
import { AlertTriangle, CalendarClock, Download, Paperclip, Pencil, Plus, Printer, Receipt, Search, Trash2 } from "lucide-react";
import { categoryLabel, downloadCsv, inr, isPurchaseChargeCategory, istToday, presetRange } from "./finance-common";

type Category = { id: number; shopId: number; key: string; nameEn: string; nameTa: string; isPurchaseCharge: boolean };
type Expense = {
  id: number; shopId: number; category: string; categoryId: number | null; amount: string;
  expenseDate: string; paidTo: string | null; paymentMode: string; billNo: string | null;
  notes: string | null; attachmentUrl: string | null; attachmentName: string | null; status: string;
};

const MODES = ["cash", "upi", "bank", "cheque"];

export default function ExpensesPage() {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { shop } = useShop();
  const { data: branches = [] } = useShops();
  const [preset, setPreset] = useState("month");
  const [range, setRange] = useState(presetRange("month"));
  const [branch, setBranch] = useState("all");
  const [category, setCategory] = useState("all");
  const [mode, setMode] = useState("all");
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<null | { expense?: Expense; categoryKey?: string }>(null);
  const [recurringOpen, setRecurringOpen] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);

  const qs = new URLSearchParams({ from: range.from, to: range.to, branch });
  if (category !== "all") qs.set("category", category);
  if (mode !== "all") qs.set("paymentMode", mode);
  if (search) qs.set("search", search);
  const { data, isLoading } = useQuery<any>({
    queryKey: ["/api/expenses", range.from, range.to, branch, category, mode, search],
    queryFn: async () => (await apiRequest("GET", `/api/expenses?${qs}`)).json(),
  });
  const { data: categories = [] } = useQuery<Category[]>({
    queryKey: ["/api/expenses/categories", branch],
    queryFn: async () => (await apiRequest("GET", `/api/expenses/categories?branch=${branch}`)).json(),
  });
  const { data: recurring = [] } = useQuery<any[]>({
    queryKey: ["/api/expenses/recurring", branch],
    queryFn: async () => (await apiRequest("GET", `/api/expenses/recurring?branch=${branch}`)).json(),
  });
  const expenses: Expense[] = data?.expenses ?? [];
  const summary = data?.summary;
  const uniqueCategories = useMemo(() => {
    const seen = new Map<string, Category>();
    for (const c of categories) if (!seen.has(c.key)) seen.set(c.key, c);
    return Array.from(seen.values());
  }, [categories]);
  const branchName = (id: number) => {
    const b = branches.find((x: any) => x.id === id) as any;
    return b ? (b.englishName ? `${b.name} / ${b.englishName}` : b.name) : `Branch ${id}`;
  };
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["/api/expenses"] });
    qc.invalidateQueries({ queryKey: ["/api/reports/profit-loss"] });
  };
  const mutate = useMutation({
    mutationFn: async ({ method, url, body }: any) => {
      const res = await apiRequest(method, url, body);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Request failed");
      return json;
    },
    onSuccess: () => { invalidate(); toast({ title: t("Saved", "சேமிக்கப்பட்டது") }); },
    onError: (e: any) => toast({ title: e.message, variant: "destructive" }),
  });

  const applyPreset = (p: string) => { setPreset(p); if (p !== "custom") setRange(presetRange(p)); };
  const reportRows = expenses.map((e) => [
    new Date(e.expenseDate).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }),
    categoryLabel(e.category, categories), e.paidTo ?? "", e.paymentMode.toUpperCase(),
    e.billNo ?? "", branchName(e.shopId), e.status, inr(parseFloat(e.amount)),
  ]);
  const headers = ["Date / தேதி", "Category / வகை", "Paid to / பெற்றவர்", "Mode", "Bill No", "Branch / கிளை", "Status", "Amount / தொகை"];
  const printDoc = () => printReportDocument({
    shop: (shop as any) ?? {}, titleEn: "Expense Report", titleTa: "செலவு அறிக்கை",
    period: `${range.from} to ${range.to}`, headers, rows: reportRows,
    totalsRow: ["", "", "", "", "", "", "Total / மொத்தம்", inr(summary?.total ?? 0)],
    footerNote: "Purchase charges (market/transport/ice/box deducted from supplier) are not expenses again in Profit & Loss.",
    footerNoteTa: "கொள்முதல் கட்டணங்கள் (சந்தை/போக்குவரத்து/பனிக்கட்டி/பெட்டி) இலாப நட்டத்தில் மீண்டும் செலவாக சேர்க்கப்படாது.",
    columnWidths: [12, 20, 18, 9, 11, 13, 10, 14],
  });

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold sm:text-2xl">{t("Expense Management","செலவு மேலாண்மை")}</h1>
          <p className="text-sm text-muted-foreground">{t("Operating expenses feed Profit & Loss. Purchase charges deducted from suppliers are not counted again.","இயக்கச் செலவுகள் இலாப நட்டத்தில் சேரும். சப்ளையரிடம் கழித்த கட்டணங்கள் மீண்டும் கணக்கிடப்படாது.")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setCategoryOpen(true)}><Plus className="mr-1 h-4 w-4" />{t("Category","வகை")}</Button>
          <Button variant="outline" onClick={() => setRecurringOpen(true)}><CalendarClock className="mr-1 h-4 w-4" />{t("Recurring","மாதாந்திர")}</Button>
          <Button onClick={() => setDialog({})}><Plus className="mr-1 h-4 w-4" />{t("Add Expense","செலவு சேர்")}</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          [t("Today","இன்று"), summary?.todayTotal], [t("This month","இந்த மாதம்"), summary?.monthTotal],
          [t("Selected period","தேர்ந்த காலம்"), summary?.total], [t("Pending approval","ஒப்புதல் நிலுவை"), null],
        ].map(([label, value], i) => (
          <Card key={label as string}><CardContent className="p-4">
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className="text-lg font-bold sm:text-2xl">{i === 3 ? (summary?.pendingCount ?? 0) : inr(Number(value ?? 0))}</div>
          </CardContent></Card>
        ))}
      </div>

      <Card><CardHeader className="pb-2"><CardTitle className="text-base">{t("Quick add","விரைவு சேர்க்கை")}</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {uniqueCategories.map((c, i) => (
              <button key={c.key} onClick={() => setDialog({ categoryKey: c.key })}
                className="min-h-[64px] rounded-xl border bg-card p-3 text-left shadow-sm transition hover:border-teal-500 active:scale-[0.99]">
                <div className="font-bold leading-tight">{language === "ta" ? c.nameTa : c.nameEn}</div>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card><CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div><Label>{t("Period","காலம்")}</Label>
          <Select value={preset} onValueChange={applyPreset}><SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{["today", "week", "month", "custom"].map((p) => <SelectItem key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</SelectItem>)}</SelectContent></Select></div>
        <div><Label>{t("From","முதல்")}</Label><Input type="date" value={range.from} onChange={(e) => { setPreset("custom"); setRange({ ...range, from: e.target.value }); }} /></div>
        <div><Label>To</Label><Input type="date" value={range.to} onChange={(e) => { setPreset("custom"); setRange({ ...range, to: e.target.value }); }} /></div>
        <div><Label>Branch / கிளை</Label>
          <Select value={branch} onValueChange={setBranch}><SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All branches / அனைத்து கிளைகள்</SelectItem>
              {branches.map((b: any) => <SelectItem key={b.id} value={String(b.id)}>{branchName(b.id)}</SelectItem>)}</SelectContent></Select></div>
        <div><Label>Category</Label>
          <Select value={category} onValueChange={setCategory}><SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All</SelectItem>
              {uniqueCategories.map((c) => <SelectItem key={c.key} value={c.key}>{c.nameTa} / {c.nameEn}</SelectItem>)}</SelectContent></Select></div>
        <div><Label>Payment mode</Label>
          <Select value={mode} onValueChange={setMode}><SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All</SelectItem>{MODES.map((m) => <SelectItem key={m} value={m}>{m.toUpperCase()}</SelectItem>)}</SelectContent></Select></div>
        <div className="relative lg:col-span-3"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Search paid to / notes / bill no" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <div className="flex flex-wrap gap-2 lg:col-span-3">
          <Button variant="outline" onClick={printDoc}><Printer className="mr-1 h-4 w-4" />Print</Button>
          <Button variant="outline" onClick={() => generateReportPDF(reportRows, "Expense_Report", headers, "Expense Report", {
            titleTa: "செலவு அறிக்கை", shopInfo: (shop as any) ?? {}, dateRange: { startDate: range.from, endDate: range.to },
            showTotal: true, totalLabel: "Total / மொத்தம்", totalValue: inr(summary?.total ?? 0),
            footerNote: "Purchase charges deducted from supplier are not expenses again in Profit & Loss.",
            footerNoteTa: "கொள்முதல் கட்டணங்கள் இலாப நட்டத்தில் மீண்டும் சேர்க்கப்படாது.",
            columnWidths: [12, 20, 18, 9, 11, 13, 10, 14],
          }).catch((e) => toast({ title: e.message, variant: "destructive" }))}><Receipt className="mr-1 h-4 w-4" />PDF</Button>
          <Button variant="outline" onClick={() => downloadCsv(`expenses-${range.from}-${range.to}.csv`, headers, reportRows)}>
            <Download className="mr-1 h-4 w-4" />Excel / CSV</Button>
        </div>
      </CardContent></Card>

      <div className="grid gap-3 lg:grid-cols-3">
        {([["Category breakup", summary?.byCategory, (k: string) => categoryLabel(k, categories)],
           ["Payment mode", summary?.byPaymentMode, (k: string) => k.toUpperCase()],
           ["Branch-wise", summary?.byBranch, (k: string) => branchName(parseInt(k, 10))]] as const).map(([title, rows, label]) => (
          <Card key={title}><CardHeader className="pb-2"><CardTitle className="text-base">{title}</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {(rows ?? []).length === 0 && <p className="text-sm text-muted-foreground">No expenses in this period.</p>}
              {(rows ?? []).map((r: any) => (
                <div key={r.key}>
                  <div className="flex justify-between gap-2 text-sm"><span className="min-w-0 truncate">{label(r.key)}</span><b>{inr(r.amount)}</b></div>
                  <div className="h-2 rounded bg-muted"><div className="h-2 rounded bg-teal-600" style={{ width: `${summary?.total ? Math.min(100, (r.amount / summary.total) * 100) : 0}%` }} /></div>
                </div>
              ))}
            </CardContent></Card>
        ))}
      </div>

      <Card><CardHeader className="pb-2"><CardTitle className="text-base">Expenses / செலவுகள் ({expenses.length})</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[760px] text-sm">
            <thead><tr className="border-b text-left text-xs text-muted-foreground">
              {headers.concat("Actions").map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr></thead>
            <tbody>
              {isLoading && <tr><td className="px-3 py-6" colSpan={9}>Loading…</td></tr>}
              {!isLoading && expenses.length === 0 && <tr><td className="px-3 py-6 text-muted-foreground" colSpan={9}>No expenses recorded for this period. Use Quick add above.</td></tr>}
              {expenses.map((e) => (
                <tr key={e.id} className="border-b last:border-0">
                  <td className="px-3 py-2 whitespace-nowrap">{new Date(e.expenseDate).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}</td>
                  <td className="px-3 py-2">{categoryLabel(e.category, categories)}{e.notes ? <div className="text-xs text-muted-foreground">{e.notes}</div> : null}</td>
                  <td className="px-3 py-2">{e.paidTo ?? "—"}</td>
                  <td className="px-3 py-2">{e.paymentMode.toUpperCase()}</td>
                  <td className="px-3 py-2">{e.billNo ?? "—"}{e.attachmentUrl ? <> <a className="text-teal-700 underline" href={e.attachmentUrl} target="_blank" rel="noreferrer"><Paperclip className="inline h-3 w-3" /></a></> : null}</td>
                  <td className="px-3 py-2">{branchName(e.shopId)}</td>
                  <td className="px-3 py-2"><Badge variant={e.status === "approved" ? "default" : e.status === "pending" ? "secondary" : "destructive"}>{e.status}</Badge></td>
                  <td className="px-3 py-2 font-semibold whitespace-nowrap">{inr(parseFloat(e.amount))}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {e.status === "pending" && <>
                      <Button size="sm" variant="outline" className="mr-1" onClick={() => mutate.mutate({ method: "PATCH", url: `/api/expenses/${e.id}`, body: { status: "approved" } })}>Approve</Button>
                      <Button size="sm" variant="outline" className="mr-1" onClick={() => mutate.mutate({ method: "PATCH", url: `/api/expenses/${e.id}`, body: { status: "rejected" } })}>Reject</Button></>}
                    <Button size="icon" variant="ghost" onClick={() => setDialog({ expense: e })}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" onClick={() => { if (confirm("Delete this expense?")) mutate.mutate({ method: "DELETE", url: `/api/expenses/${e.id}` }); }}><Trash2 className="h-4 w-4" /></Button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="font-bold"><td className="px-3 py-2" colSpan={7}>Total (approved)</td><td className="px-3 py-2">{inr(summary?.total ?? 0)}</td><td /></tr></tfoot>
          </table>
        </CardContent></Card>

      {recurring.length > 0 && (
        <Card><CardHeader className="pb-2"><CardTitle className="text-base">Recurring templates</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {recurring.map((r: any) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>{categoryLabel(r.category, categories)} — {inr(parseFloat(r.amount))} on day {r.dayOfMonth} · {branchName(r.shopId)} {r.isActive ? "" : "(paused)"}</span>
                <Button size="sm" variant="outline" onClick={() => mutate.mutate({ method: "PATCH", url: `/api/expenses/recurring/${r.id}`, body: { isActive: !r.isActive } })}>
                  {r.isActive ? "Pause" : "Resume"}</Button>
              </div>
            ))}
          </CardContent></Card>
      )}

      {dialog && <ExpenseDialog categories={uniqueCategories} branches={branches} initial={dialog}
        onClose={() => setDialog(null)}
        onSave={async (body: any, file: File | null) => {
          if (file) {
            const form = new FormData(); form.append("file", file);
            const res = await fetch("/api/expenses/attachment", { method: "POST", body: form, credentials: "include" });
            const json = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(json.error || "Attachment upload failed");
            body.attachmentUrl = json.url; body.attachmentName = json.name;
            if (json.storage === "local-ephemeral") toast({ title: "Attachment stored on this server only — configure S3/R2 for permanent storage." });
          }
          await mutate.mutateAsync(dialog.expense
            ? { method: "PATCH", url: `/api/expenses/${dialog.expense.id}`, body }
            : { method: "POST", url: "/api/expenses", body });
          setDialog(null);
        }} />}
      {recurringOpen && <RecurringDialog categories={uniqueCategories} branches={branches} onClose={() => setRecurringOpen(false)}
        onSave={async (body: any) => { await mutate.mutateAsync({ method: "POST", url: "/api/expenses/recurring", body }); setRecurringOpen(false); }} />}
      {categoryOpen && <CategoryDialog onClose={() => setCategoryOpen(false)}
        onSave={async (body: any) => { await mutate.mutateAsync({ method: "POST", url: "/api/expenses/categories", body }); qc.invalidateQueries({ queryKey: ["/api/expenses/categories"] }); setCategoryOpen(false); }} />}
    </div>
  );
}

function ExpenseDialog({ categories, branches, initial, onClose, onSave }: any) {
  const e = initial.expense as Expense | undefined;
  const [form, setForm] = useState({
    category: e?.category ?? initial.categoryKey ?? categories[0]?.key ?? "miscellaneous",
    amount: e?.amount ?? "", expenseDate: e ? e.expenseDate.slice(0, 10) : istToday(),
    paidTo: e?.paidTo ?? "", paymentMode: e?.paymentMode ?? "cash", billNo: e?.billNo ?? "",
    notes: e?.notes ?? "", shopId: e?.shopId ?? branches[0]?.id,
  });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setForm({ ...form, [k]: v });
  const cat = categories.find((c: Category) => c.key === form.category);
  return (
    <Dialog open onOpenChange={onClose}><DialogContent className="max-h-[92dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>{e ? "Edit" : "Add"} Expense / செலவு</DialogTitle></DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Label>Category / வகை</Label>
          <Select value={form.category} onValueChange={(v) => set("category", v)}><SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{categories.map((c: Category) => <SelectItem key={c.key} value={c.key}>{c.nameTa} / {c.nameEn}</SelectItem>)}</SelectContent></Select></div>
        <div><Label>Amount ₹ / தொகை</Label><Input type="number" min="0" step="0.01" value={form.amount} onChange={(ev) => set("amount", ev.target.value)} /></div>
        <div><Label>Date / தேதி</Label><Input type="date" value={form.expenseDate} onChange={(ev) => set("expenseDate", ev.target.value)} /></div>
        <div><Label>Branch / கிளை</Label>
          <Select value={String(form.shopId ?? "")} onValueChange={(v) => set("shopId", parseInt(v, 10))}><SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{branches.map((b: any) => <SelectItem key={b.id} value={String(b.id)}>{b.name}{b.englishName ? ` / ${b.englishName}` : ""}</SelectItem>)}</SelectContent></Select></div>
        <div><Label>Paid to / பெற்றவர்</Label><Input value={form.paidTo} onChange={(ev) => set("paidTo", ev.target.value)} /></div>
        <div><Label>Payment mode</Label>
          <Select value={form.paymentMode} onValueChange={(v) => set("paymentMode", v)}><SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{MODES.map((m) => <SelectItem key={m} value={m}>{m.toUpperCase()}</SelectItem>)}</SelectContent></Select></div>
        <div><Label>Bill / receipt no</Label><Input value={form.billNo} onChange={(ev) => set("billNo", ev.target.value)} /></div>
        <div><Label>Attachment photo/PDF</Label><Input type="file" accept="image/*,.pdf" onChange={(ev) => setFile(ev.target.files?.[0] ?? null)} /></div>
        <div className="sm:col-span-2"><Label>Notes</Label><Input value={form.notes} onChange={(ev) => set("notes", ev.target.value)} /></div>
      </div>
      {isPurchaseChargeCategory(form.category, categories) && (
        <p className="flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {cat?.nameEn} deducted from a supplier in a purchase is already counted in Profit &amp; Loss — record it here only if the shop paid it separately.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button disabled={busy || !form.amount} onClick={async () => {
          setBusy(true);
          try { await onSave({ ...form, categoryId: cat?.id ?? null }, file); } catch { /* toast shown */ } finally { setBusy(false); }
        }}>{busy ? "Saving…" : "Save / சேமி"}</Button>
      </div>
    </DialogContent></Dialog>
  );
}

function RecurringDialog({ categories, branches, onClose, onSave }: any) {
  const [form, setForm] = useState({ category: "rent", amount: "", dayOfMonth: 1, paidTo: "", paymentMode: "bank", notes: "", shopId: branches[0]?.id });
  const set = (k: string, v: any) => setForm({ ...form, [k]: v });
  return (
    <Dialog open onOpenChange={onClose}><DialogContent>
      <DialogHeader><DialogTitle>Recurring expense / மாதாந்திர செலவு</DialogTitle></DialogHeader>
      <p className="text-sm text-muted-foreground">Rent/salary template — auto-created once per month on the chosen day (idempotent).</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Label>Category</Label><Select value={form.category} onValueChange={(v) => set("category", v)}><SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{categories.map((c: Category) => <SelectItem key={c.key} value={c.key}>{c.nameTa} / {c.nameEn}</SelectItem>)}</SelectContent></Select></div>
        <div><Label>Amount ₹</Label><Input type="number" min="0" step="0.01" value={form.amount} onChange={(e) => set("amount", e.target.value)} /></div>
        <div><Label>Day of month (1–28)</Label><Input type="number" min="1" max="28" value={form.dayOfMonth} onChange={(e) => set("dayOfMonth", parseInt(e.target.value, 10) || 1)} /></div>
        <div><Label>Branch</Label><Select value={String(form.shopId ?? "")} onValueChange={(v) => set("shopId", parseInt(v, 10))}><SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{branches.map((b: any) => <SelectItem key={b.id} value={String(b.id)}>{b.name}</SelectItem>)}</SelectContent></Select></div>
        <div><Label>Paid to</Label><Input value={form.paidTo} onChange={(e) => set("paidTo", e.target.value)} /></div>
        <div><Label>Payment mode</Label><Select value={form.paymentMode} onValueChange={(v) => set("paymentMode", v)}><SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{MODES.map((m) => <SelectItem key={m} value={m}>{m.toUpperCase()}</SelectItem>)}</SelectContent></Select></div>
      </div>
      <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button disabled={!form.amount} onClick={() => onSave(form)}>Save template</Button></div>
    </DialogContent></Dialog>
  );
}

function CategoryDialog({ onClose, onSave }: any) {
  const [form, setForm] = useState({ nameEn: "", nameTa: "", isPurchaseCharge: false });
  return (
    <Dialog open onOpenChange={onClose}><DialogContent>
      <DialogHeader><DialogTitle>Add expense category</DialogTitle></DialogHeader>
      <div className="grid gap-3">
        <div><Label>English name</Label><Input value={form.nameEn} onChange={(e) => setForm({ ...form, nameEn: e.target.value })} /></div>
        <div><Label>தமிழ் பெயர்</Label><Input value={form.nameTa} onChange={(e) => setForm({ ...form, nameTa: e.target.value })} /></div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.isPurchaseCharge} onChange={(e) => setForm({ ...form, isPurchaseCharge: e.target.checked })} />
          This is also deducted in purchases (warn against double counting)
        </label>
      </div>
      <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button disabled={!form.nameEn || !form.nameTa} onClick={() => onSave(form)}>Save</Button></div>
    </DialogContent></Dialog>
  );
}
