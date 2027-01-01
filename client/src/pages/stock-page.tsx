import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { useLanguage } from "@/lib/language-context";
import { useRBAC } from "@/hooks/use-rbac";
import { useShop, useShops } from "@/hooks/use-shop";
import { apiJson } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { generateReportPDF, printReportDocument, currentPrintLang } from "@/utils/document-print";
import {
  Package, AlertTriangle, IndianRupee, Boxes, Plus, ArrowLeftRight,
  Printer, FileDown, FileSpreadsheet, History, Trash2, Settings2,
} from "lucide-react";

const todayIST = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const qtyFmt = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 3 });
const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const MOVEMENTS: Array<[string, string, string]> = [
  ["opening", "Opening Stock", "தொடக்க இருப்பு"],
  ["adjustment_in", "Adjustment In", "சரிசெய்தல் உள்ளே"],
  ["adjustment_out", "Adjustment Out", "சரிசெய்தல் வெளியே"],
  ["wastage", "Wastage", "வீணாதல்"],
  ["shortage", "Shortage", "குறைவு"],
  ["return_to_supplier", "Return to Supplier", "சப்ளையருக்கு திருப்பம்"],
];
const KIND_LABEL: Record<string, [string, string]> = {
  opening: ["Opening", "தொடக்கம்"], voucher_in: ["Voucher (Lot In)", "வௌச்சர் (லாட் உள்ளே)"],
  purchase_in: ["Supplier Bill In", "சப்ளையர் பில் உள்ளே"], sale_out: ["Sale Out", "விற்பனை வெளியே"],
  wastage: ["Wastage", "வீணாதல்"], shortage: ["Shortage", "குறைவு"],
  adjustment_in: ["Adjustment In", "சரிசெய்தல் உள்ளே"], adjustment_out: ["Adjustment Out", "சரிசெய்தல் வெளியே"],
  transfer_in: ["Transfer In", "மாற்றம் உள்ளே"], transfer_out: ["Transfer Out", "மாற்றம் வெளியே"],
  return_to_supplier: ["Return to Supplier", "சப்ளையர் திருப்பம்"],
};

export default function StockPage() {
  const { t, language } = useLanguage();
  const { can } = useRBAC();
  const canManage = can("inventory.stock_manage");
  const { shop } = useShop();
  const { shops } = useShops();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [branch, setBranch] = useState<string>("current");
  const [from, setFrom] = useState(todayIST().slice(0, 8) + "01");
  const [to, setTo] = useState(todayIST());
  const [search, setSearch] = useState("");
  const [onlyLow, setOnlyLow] = useState(false);
  const [entryOpen, setEntryOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [ledgerProduct, setLedgerProduct] = useState<any | null>(null);
  const [ownTransferOpen, setOwnTransferOpen] = useState(false);
  const [ownTransfer, setOwnTransfer] = useState<any>(null);
  const [lossOpen, setLossOpen] = useState(false);
  const [loss, setLoss] = useState<any>(null);
  const [form, setForm] = useState<any>({
    movementType: "opening", productId: "", quantity: "", rate: "",
    stockType: "own", partyId: "", movementDate: todayIST(), notes: "",
  });
  const [transfer, setTransfer] = useState<any>({
    fromShopId: "", toShopId: "", productId: "", quantity: "", stockType: "own", notes: "",
  });

  const branchParam = branch === "current" ? "" : `branch=${branch}&`;
  const { data, isLoading } = useQuery<any>({
    queryKey: ["/api/stock/summary", branch, from, to],
    queryFn: () => apiJson("GET", `/api/stock/summary?${branchParam}from=${from}&to=${to}`),
  });
  const { data: parties = [] } = useQuery<any[]>({ queryKey: ["/api/parties"] });
  const { data: unsoldData } = useQuery<any>({
    queryKey: ["/api/stock/unsold", branch],
    queryFn: () => apiJson("GET", `/api/stock/unsold?${branchParam}`),
  });
  const { data: ledger } = useQuery<any>({
    queryKey: ["/api/stock/ledger", ledgerProduct?.productId, branch, from, to],
    enabled: !!ledgerProduct,
    queryFn: () => apiJson("GET",
      `/api/stock/ledger/${ledgerProduct.productId}?${branchParam}from=${from}&to=${to}`),
  });

  const rows: any[] = useMemo(() => (data?.rows ?? []).filter((r: any) => {
    if (onlyLow && !r.lowStock) return false;
    const q = search.trim().toLowerCase();
    return !q || r.productName.toLowerCase().includes(q) || r.productNameTa.includes(search.trim());
  }), [data, search, onlyLow]);
  const totals = data?.totals ?? { products: 0, lowStock: 0, negative: 0, value: 0 };
  const settings = data?.settings ?? { enabled: true, allowNegative: true };
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["/api/stock/summary"] });
    qc.invalidateQueries({ queryKey: ["/api/stock/ledger"] });
    qc.invalidateQueries({ queryKey: ["/api/stock/unsold"] });
    qc.invalidateQueries({ queryKey: ["/api/purchase-bills"] });
    qc.invalidateQueries({ queryKey: ["/api/parties"] });
  };
  const fail = (e: any) => toast({ title: t("Failed", "தோல்வி"), description: e?.message || String(e), variant: "destructive" });

  const saveMovement = useMutation({
    mutationFn: () => apiJson("POST", "/api/stock/movements", {
      ...form, productId: Number(form.productId), quantity: Number(form.quantity),
      rate: form.rate === "" ? undefined : Number(form.rate),
      partyId: form.partyId ? Number(form.partyId) : undefined,
      shopId: branch !== "current" && branch !== "all" ? Number(branch) : undefined,
    }),
    onSuccess: () => { invalidate(); setEntryOpen(false);
      toast({ title: t("Stock entry saved", "இருப்பு பதிவு சேமிக்கப்பட்டது") }); },
    onError: fail,
  });
  const saveTransfer = useMutation({
    mutationFn: () => apiJson("POST", "/api/stock/transfer", {
      ...transfer, fromShopId: Number(transfer.fromShopId), toShopId: Number(transfer.toShopId),
      productId: Number(transfer.productId), quantity: Number(transfer.quantity),
    }),
    onSuccess: () => { invalidate(); setTransferOpen(false);
      toast({ title: t("Stock transferred", "இருப்பு மாற்றப்பட்டது") }); },
    onError: fail,
  });
  const saveSettings = useMutation({
    mutationFn: (next: any) => apiJson("PUT", "/api/stock/settings", next),
    onSuccess: invalidate, onError: fail,
  });
  const deleteMovement = useMutation({
    mutationFn: (id: number) => apiJson("DELETE", `/api/stock/movements/${id}`),
    onSuccess: invalidate, onError: fail,
  });
  const saveOwnTransfer = useMutation({
    mutationFn: () => ownTransfer?.transferId
      ? apiJson("PUT", `/api/stock/unsold-transfer/${ownTransfer.transferId}`, {
          quantity: Number(ownTransfer.quantity), price: Number(ownTransfer.price),
          commissionPercent: ownTransfer.commissionPercent === "" ? undefined : Number(ownTransfer.commissionPercent),
        })
      : apiJson("POST", "/api/stock/unsold-transfer", {
          stockPurchaseId: ownTransfer.stockPurchaseId,
          quantity: Number(ownTransfer.quantity), price: Number(ownTransfer.price),
          commissionPercent: ownTransfer.commissionPercent === "" ? undefined : Number(ownTransfer.commissionPercent),
          toPartyId: ownTransfer.toPartyId && ownTransfer.toPartyId !== "new" ? Number(ownTransfer.toPartyId) : undefined,
          newOwnSupplierName: ownTransfer.toPartyId === "new" ? ownTransfer.newOwnSupplierName : undefined,
          transferDate: ownTransfer.transferDate,
        }),
    onSuccess: () => { invalidate(); setOwnTransferOpen(false); setOwnTransfer(null);
      toast({ title: t("Stock transferred to own supplier", "இருப்பு சொந்த சப்ளையருக்கு மாற்றப்பட்டது") }); },
    onError: fail,
  });
  const saveLoss = useMutation({
    mutationFn: () => apiJson("POST", "/api/stock/loss", {
      stockPurchaseId: loss.stockPurchaseId, quantity: Number(loss.quantity),
      rate: Number(loss.rate), lossBearer: loss.lossBearer, reason: loss.reason,
      lossDate: loss.lossDate, notes: loss.notes || undefined,
    }),
    onSuccess: () => { invalidate(); setLossOpen(false); setLoss(null);
      toast({ title: t("Stock loss marked", "இருப்பு நட்டம் பதிவு செய்யப்பட்டது") }); },
    onError: fail,
  });
  const reverseLoss = useMutation({
    mutationFn: (id: number) => apiJson("DELETE", `/api/stock/loss/${id}`),
    onSuccess: () => { invalidate();
      toast({ title: t("Stock loss reversed", "இருப்பு நட்டம் திரும்பப் பெறப்பட்டது") }); },
    onError: fail,
  });
  const reverseOwnTransfer = useMutation({
    mutationFn: (id: number) => apiJson("DELETE", `/api/stock/unsold-transfer/${id}`),
    onSuccess: () => { invalidate();
      toast({ title: t("Transfer reversed", "மாற்றம் திரும்பப் பெறப்பட்டது") }); },
    onError: fail,
  });
  const saveReorder = useMutation({
    mutationFn: ({ productId, level }: any) =>
      apiJson("PUT", `/api/stock/reorder/${productId}`, { reorderLevel: level }),
    onSuccess: invalidate, onError: fail,
  });

  const nameOf = (r: any) => (language === "ta" ? r.productNameTa || r.productName : r.productName || r.productNameTa);
  const reportRows = () => {
    const ta = currentPrintLang() === "ta";
    return rows.map((r) => [
      ta ? r.productNameTa || r.productName : r.productName || r.productNameTa,
      ta ? r.branchNameTa || r.branchName : r.branchName, r.unit,
      qtyFmt(r.opening), qtyFmt(r.stockIn), qtyFmt(r.stockOut), qtyFmt(r.wastage),
      qtyFmt(r.closing), qtyFmt(r.ownClosing), qtyFmt(r.supplierLotClosing),
      inr(r.rate), inr(r.value),
    ]);
  };
  const HEADERS = ["Product", "Branch", "Unit", "Opening", "Stock In", "Stock Out",
    "Wastage", "Closing", "Own Stock", "Supplier Lot", "Rate", "Value"];
  const printReport = () => printReportDocument({
    shop: (shop as any) ?? {}, titleEn: "Stock / Inventory Report",
    titleTa: "இருப்பு அறிக்கை", period: `${from} to ${to}`,
    headers: HEADERS, rows: reportRows(),
    summaryLines: [`Stock value: ${inr(totals.value)}`, `Low stock items: ${totals.lowStock}`],
    summaryLinesTa: [`இருப்பு மதிப்பு: ${inr(totals.value)}`, `குறைந்த இருப்பு: ${totals.lowStock}`],
  });
  const pdfReport = () => void generateReportPDF(reportRows(), "stock_report", HEADERS,
    "Stock / Inventory Report", { titleTa: "இருப்பு அறிக்கை",
      dateRange: { startDate: from, endDate: to }, shopInfo: (shop as any) ?? null });
  const excelReport = async () => {
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.aoa_to_sheet([HEADERS, ...reportRows()]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Stock");
    XLSX.writeFile(wb, `stock_report_${to}.xlsx`);
  };

  const productOptions = (data?.rows ?? []).filter((r: any) =>
    branch === "all" ? true : true);
  const kpis = [
    { label: t("Products", "பொருட்கள்"), value: String(totals.products), icon: Package },
    { label: t("Stock Value", "இருப்பு மதிப்பு"), value: inr(totals.value), icon: IndianRupee },
    { label: t("Low Stock", "குறைந்த இருப்பு"), value: String(totals.lowStock), icon: AlertTriangle },
    { label: t("Negative Stock", "எதிர்மறை இருப்பு"), value: String(totals.negative), icon: Boxes },
  ];

  return (
    <div className="w-full min-w-0 max-w-full space-y-3 overflow-x-clip pb-[calc(88px+env(safe-area-inset-bottom))] sm:space-y-4 lg:pb-6">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="min-w-0 break-words text-xl font-extrabold leading-snug md:text-2xl" style={{ color: "#0B1F3A" }}>
          {t("Stock / Inventory", "இருப்பு / சரக்கு")}
        </h1>
        {!settings.enabled && <Badge variant="secondary">{t("Disabled", "முடக்கப்பட்டது")}</Badge>}
        <div className="flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto">
          <Button variant="outline" size="sm" onClick={printReport} className="min-h-[44px] min-w-[104px] flex-1 whitespace-normal sm:flex-none"><Printer className="mr-1 h-4 w-4" />{t("Print", "அச்சிடு")}</Button>
          <Button variant="outline" size="sm" onClick={pdfReport} className="min-h-[44px] min-w-[104px] flex-1 whitespace-normal sm:flex-none"><FileDown className="mr-1 h-4 w-4" />PDF</Button>
          <Button variant="outline" size="sm" onClick={excelReport} className="min-h-[44px] min-w-[104px] flex-1 whitespace-normal sm:flex-none"><FileSpreadsheet className="mr-1 h-4 w-4" />Excel</Button>
          {canManage && shops.length > 1 && (
            <Button variant="outline" size="sm" onClick={() => setTransferOpen(true)} className="min-h-[44px] min-w-[104px] flex-1 whitespace-normal sm:flex-none">
              <ArrowLeftRight className="mr-1 h-4 w-4" />{t("Transfer", "மாற்றம்")}</Button>
          )}
          {canManage && (
            <Button size="sm" onClick={() => setEntryOpen(true)} className="min-h-[44px] min-w-[104px] flex-1 whitespace-normal sm:flex-none">
              <Plus className="mr-1 h-4 w-4" />{t("Stock Entry", "இருப்பு பதிவு")}</Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-4">
        {kpis.map((k) => (
          <Card key={k.label} className="min-w-0 overflow-hidden"><CardContent className="flex min-w-0 items-center justify-between gap-2 p-3 md:p-5">
            <div className="min-w-0">
              <p className="break-words text-xs font-medium leading-snug text-slate-500">{k.label}</p>
              <p className="mt-1 min-w-0 break-words text-base font-extrabold tabular-nums [overflow-wrap:anywhere] sm:text-lg md:text-2xl" style={{ color: "#0B1F3A" }}>{k.value}</p>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <k.icon className="h-5 w-5" /></span>
          </CardContent></Card>
        ))}
      </div>

      <Card className="min-w-0 overflow-hidden"><CardContent className="grid grid-cols-1 items-end gap-3 p-3 sm:grid-cols-2 sm:p-3.5 lg:flex lg:flex-wrap">
        <div className="min-w-0 lg:min-w-[150px] lg:flex-1">
          <Label>{t("Branch", "கிளை")}</Label>
          <Select value={branch} onValueChange={setBranch}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="current">{t("Current Branch", "தற்போதைய கிளை")}</SelectItem>
              <SelectItem value="all">{t("All Branches", "அனைத்து கிளைகள்")}</SelectItem>
              {shops.map((s: any) => (
                <SelectItem key={s.id} value={String(s.id)}>
                  {language === "ta" ? s.tamilName || s.name : s.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="min-w-0"><Label className="mb-1 block">{t("From", "முதல்")}</Label>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
        <div className="min-w-0"><Label className="mb-1 block">{t("To (closing)", "வரை (முடிவு)")}</Label>
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        <div className="min-w-0 lg:min-w-[160px] lg:flex-1"><Label className="mb-1 block">{t("Search product", "பொருள் தேடு")}</Label>
          <Input value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <label className="flex min-h-[44px] items-center gap-2 text-sm font-medium">
          <Switch checked={onlyLow} onCheckedChange={setOnlyLow} />
          {t("Low stock only", "குறைந்த இருப்பு மட்டும்")}
        </label>
      </CardContent></Card>

      {canManage && (
        <Card className="min-w-0 overflow-hidden"><CardContent className="flex flex-wrap items-center gap-x-6 gap-y-1 p-3 text-sm sm:p-3.5">
          <span className="flex items-center gap-2 font-bold">
            <Settings2 className="h-4 w-4" />{t("Stock Settings", "இருப்பு அமைப்புகள்")}</span>
          <label className="flex min-h-[44px] min-w-0 items-center gap-2">
            <Switch checked={settings.enabled}
              onCheckedChange={(v) => saveSettings.mutate({ ...settings, enabled: v })} />
            {t("Stock enabled", "இருப்பு இயக்கம்")}</label>
          <label className="flex min-h-[44px] min-w-0 items-center gap-2">
            <Switch checked={settings.allowNegative}
              onCheckedChange={(v) => saveSettings.mutate({ ...settings, allowNegative: v })} />
            {t("Allow negative stock (off = block sale)", "எதிர்மறை இருப்பு அனுமதி (அணை = விற்பனை தடை)")}</label>
        </CardContent></Card>
      )}


      {/* Unsold stock per supplier + transfer to own supplier */}
      <Card className="min-w-0 overflow-hidden"><CardContent className="min-w-0 p-3 sm:p-3.5">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 break-words font-extrabold leading-snug" style={{ color: "#0B1F3A" }}>
            {t("Unsold / Retained Stock", "விற்பனையாகாத / மீத இருப்பு")}
          </h2>
          {(unsoldData?.ownSuppliers ?? []).map((o: any) => (
            <Badge key={o.id} variant="secondary" className="bg-purple-100 text-purple-800">
              {t("Own supplier", "சொந்த சப்ளையர்")}: {o.name}
            </Badge>
          ))}
        </div>
        <p className="mb-3 break-words text-xs leading-snug text-slate-500">
          {t("Stock items on supplier bills are not payable now. Transfer to your own-named supplier at a price: the actual supplier bill then includes it as sold, and the goods remain stock under your own supplier.",
             "சப்ளையர் பில்லில் உள்ள இருப்பு பொருட்களுக்கு இப்போது பணம் இல்லை. விலை வைத்து உங்கள் சொந்த சப்ளையருக்கு மாற்றினால், உண்மையான சப்ளையர் பில்லில் விற்றதாக சேரும்; பொருள் உங்கள் சொந்த இருப்பாகவே இருக்கும்.")}
        </p>
        <div className="max-w-full overflow-x-auto overscroll-x-contain rounded-lg border [-webkit-overflow-scrolling:touch]">
          <table className="w-full min-w-[760px] text-sm">
            <thead><tr className="border-b bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              {[t("Supplier", "சப்ளையர்"), t("Product", "பொருள்"), t("Bill", "பில்"),
                t("Stock Qty", "இருப்பு அளவு"), t("Remaining", "மீதம்"), ""]
                .map((h, i) => <th key={i} className="px-3 py-2.5 font-semibold">{h}</th>)}
            </tr></thead>
            <tbody>
              {(unsoldData?.unsold ?? []).filter((u: any) => u.remaining > 0).map((u: any) => (
                <tr key={u.id} className="border-b last:border-0 hover:bg-slate-50">
                  <td className="px-3 py-2.5 font-semibold">{u.partyName}</td>
                  <td className="px-3 py-2.5">{language === "ta" ? u.productNameTa || u.productName : u.productName}</td>
                  <td className="px-3 py-2.5 text-slate-600">{u.source === "voucher"
                    ? `${t("Voucher − Sales", "வவுச்சர் − விற்பனை")}: ${qtyFmt(u.received)} − ${qtyFmt(u.sold)} ${u.unit}`
                    : `${u.billNumber || "—"} · ${new Date(u.billDate).toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" })}`}</td>
                  <td className="px-3 py-2.5 tabular-nums">{qtyFmt(u.quantity)} {u.unit}</td>
                  <td className="px-3 py-2.5 font-extrabold tabular-nums">{qtyFmt(u.remaining)} {u.unit}</td>
                  <td className="px-3 py-2.5 text-right">
                    {u.source === "voucher" && (
                      <span className="text-xs text-slate-500">{t("Save supplier bill with Stock Items to transfer / mark waste", "மாற்ற / வீண் குறிக்க சப்ளையர் பில்லில் இருப்பு பொருளாக சேமிக்கவும்")}</span>
                    )}
                    {canManage && u.id > 0 && (
                      <span className="inline-flex flex-wrap justify-end gap-1">
                      <Button size="sm" variant="outline" className="min-h-[44px] whitespace-normal text-red-600" onClick={() => {
                        setLoss({
                          stockPurchaseId: u.id, quantity: String(u.remaining),
                          rate: u.suggestedRate ? String(u.suggestedRate) : "",
                          lossBearer: "supplier", reason: "rotten", lossDate: todayIST(), notes: "",
                          label: `${u.partyName} · ${language === "ta" ? u.productNameTa || u.productName : u.productName} · ${qtyFmt(u.remaining)} ${u.unit}`,
                        });
                        setLossOpen(true);
                      }}>
                        {t("Mark Rotten/Waste", "அழுகல்/வீண் குறி")}
                      </Button>
                      <Button size="sm" variant="outline" className="min-h-[44px] whitespace-normal" onClick={() => {
                        setOwnTransfer({
                          stockPurchaseId: u.id, quantity: String(u.remaining), price: "",
                          commissionPercent: "", toPartyId: unsoldData?.ownSuppliers?.[0]?.id ? String(unsoldData.ownSuppliers[0].id) : "new",
                          newOwnSupplierName: "", transferDate: todayIST(),
                          label: `${u.partyName} · ${language === "ta" ? u.productNameTa || u.productName : u.productName} · ${qtyFmt(u.remaining)} ${u.unit}`,
                        });
                        setOwnTransferOpen(true);
                      }}>
                        <ArrowLeftRight className="mr-1 h-4 w-4" />
                        {t("Transfer to Own Supplier", "சொந்த சப்ளையருக்கு மாற்று")}
                      </Button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {(unsoldData?.unsold ?? []).filter((u: any) => u.remaining > 0).length === 0 && (
                <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-500">
                  {t("No unsold stock. Retained stock = purchase voucher qty − sales.", "விற்பனையாகாத இருப்பு இல்லை. மீத இருப்பு = வவுச்சர் அளவு − விற்பனை.")}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>

        {(unsoldData?.transfers ?? []).length > 0 && (
          <div className="mt-4 max-w-full overflow-x-auto overscroll-x-contain rounded-lg border [-webkit-overflow-scrolling:touch]">
            <h3 className="mb-2 text-sm font-bold">{t("Own-Supplier Transfer History", "சொந்த சப்ளையர் மாற்ற வரலாறு")}</h3>
            <table className="w-full min-w-[760px] text-sm">
              <thead><tr className="border-b bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                {[t("Date", "தேதி"), t("From Supplier", "சப்ளையரிடமிருந்து"), t("Own Supplier", "சொந்த சப்ளையர்"),
                  t("Product", "பொருள்"), t("Qty × Price", "அளவு × விலை"), t("Status", "நிலை"), ""]
                  .map((h, i) => <th key={i} className="px-3 py-2.5 font-semibold">{h}</th>)}
              </tr></thead>
              <tbody>
                {(unsoldData?.transfers ?? []).map((tr: any) => (
                  <tr key={tr.id} className="border-b last:border-0">
                    <td className="px-3 py-2.5">{new Date(tr.transferDate).toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" })}</td>
                    <td className="px-3 py-2.5">{tr.fromPartyName}</td>
                    <td className="px-3 py-2.5 font-semibold text-purple-800">{tr.toPartyName}</td>
                    <td className="px-3 py-2.5">{language === "ta" ? tr.productNameTa || tr.productName : tr.productName}</td>
                    <td className="px-3 py-2.5 tabular-nums">{qtyFmt(tr.quantity)} {tr.unit || "kg"} × {inr(tr.price)}</td>
                    <td className="px-3 py-2.5">
                      <Badge variant="secondary" className={tr.status === "active" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500"}>
                        {tr.status === "active" ? t("Active — own stock", "செயலில் — சொந்த இருப்பு") : t("Reversed", "திரும்பப் பெறப்பட்டது")}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {canManage && tr.status === "active" && (
                        <span className="inline-flex flex-wrap justify-end gap-1">
                          <Button size="sm" variant="outline" className="min-h-[44px] whitespace-normal" onClick={() => {
                            setOwnTransfer({
                              transferId: tr.id, quantity: String(tr.quantity), price: String(tr.price),
                              commissionPercent: String(tr.commissionPercent),
                              label: `${tr.fromPartyName} → ${tr.toPartyName}`,
                            });
                            setOwnTransferOpen(true);
                          }}>{t("Edit", "திருத்து")}</Button>
                          <Button size="sm" variant="outline" className="min-h-[44px] whitespace-normal text-red-600"
                            disabled={reverseOwnTransfer.isPending}
                            onClick={() => reverseOwnTransfer.mutate(tr.id)}>
                            {t("Reverse", "திரும்பப் பெறு")}
                          </Button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {(unsoldData?.losses ?? []).length > 0 && (
          <div className="mt-4 max-w-full overflow-x-auto overscroll-x-contain rounded-lg border [-webkit-overflow-scrolling:touch]">
            <h3 className="mb-2 text-sm font-bold">{t("Rotten/Waste Stock Loss History", "அழுகல்/வீண் இருப்பு நட்ட வரலாறு")}</h3>
            <table className="w-full min-w-[760px] text-sm">
              <thead><tr className="border-b bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                {[t("Date", "தேதி"), t("Supplier", "சப்ளையர்"), t("Product", "பொருள்"),
                  t("Qty × Rate", "அளவு × விலை"), t("Loss Amount", "நட்ட தொகை"),
                  t("Loss Bearer", "நட்டம் யாருக்கு"), t("Status", "நிலை"), ""]
                  .map((h, i) => <th key={i} className="px-3 py-2.5 font-semibold">{h}</th>)}
              </tr></thead>
              <tbody>
                {(unsoldData?.losses ?? []).map((l: any) => (
                  <tr key={l.id} className="border-b last:border-0">
                    <td className="px-3 py-2.5">{new Date(l.lossDate).toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" })}</td>
                    <td className="px-3 py-2.5">{l.partyName}</td>
                    <td className="px-3 py-2.5">{language === "ta" ? l.productNameTa || l.productName : l.productName}</td>
                    <td className="px-3 py-2.5 tabular-nums">{qtyFmt(l.quantity)} {l.unit || "kg"} × {inr(l.rate)}</td>
                    <td className="px-3 py-2.5 font-bold tabular-nums text-red-600">{inr(l.amount)}</td>
                    <td className="px-3 py-2.5">
                      <Badge variant="secondary" className={l.lossBearer === "supplier" ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-700"}>
                        {l.lossBearer === "supplier"
                          ? t("Supplier — payable deducted", "சப்ளையர் — செலுத்த வேண்டியதில் கழிவு")
                          : t("Shop — P&L loss", "கடை — இலாப நட்டத்தில் நட்டம்")}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5">{l.status === "active" ? t("Active", "செயலில்") : t("Reversed", "திரும்பப் பெறப்பட்டது")}</td>
                    <td className="px-3 py-2.5 text-right">
                      {canManage && l.status === "active" && (
                        <Button size="sm" variant="outline" className="min-h-[44px] whitespace-normal text-red-600"
                          disabled={reverseLoss.isPending} onClick={() => reverseLoss.mutate(l.id)}>
                          {t("Reverse", "திரும்பப் பெறு")}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent></Card>

      <Card className="min-w-0 overflow-hidden"><CardContent className="max-w-full overflow-x-auto overscroll-x-contain p-0 [-webkit-overflow-scrolling:touch]">
        <table className="w-full min-w-[980px] text-sm">
          <thead><tr className="border-b bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            {[t("Product", "பொருள்"), t("Branch", "கிளை"), t("Opening", "தொடக்கம்"),
              t("In", "உள்ளே"), t("Out", "வெளியே"), t("Wastage/Shortage", "வீணாதல்/குறைவு"),
              t("Closing", "முடிவு இருப்பு"), t("Own / Lot", "சொந்தம் / லாட்"),
              t("Rate", "விலை"), t("Value", "மதிப்பு"), t("Low Alert", "குறை எச்சரிக்கை"), ""]
              .map((h, i) => <th key={i} className="px-3 py-2.5 font-semibold">{h}</th>)}
          </tr></thead>
          <tbody>
            {isLoading && <tr><td colSpan={12} className="px-3 py-8 text-center text-slate-500">{t("Loading…", "ஏற்றுகிறது…")}</td></tr>}
            {!isLoading && rows.length === 0 && (
              <tr><td colSpan={12} className="px-3 py-8 text-center text-slate-500">
                {t("No stock yet. Add opening stock or a purchase voucher.", "இருப்பு இல்லை. தொடக்க இருப்பு அல்லது கொள்முதல் வௌச்சர் சேர்க்கவும்.")}</td></tr>
            )}
            {rows.map((r: any) => (
              <tr key={`${r.shopId}-${r.productId}`} className="border-b last:border-0 hover:bg-slate-50">
                <td className="px-3 py-2.5 font-semibold">{nameOf(r)}
                  {r.lowStock && <Badge className="ml-2 bg-amber-100 text-amber-800" variant="secondary">
                    {t("Low", "குறைவு")}</Badge>}
                  {r.closing < 0 && <Badge className="ml-2 bg-red-100 text-red-700" variant="secondary">
                    {t("Negative", "எதிர்மறை")}</Badge>}
                </td>
                <td className="px-3 py-2.5 text-slate-600">{language === "ta" ? r.branchNameTa || r.branchName : r.branchName}</td>
                <td className="px-3 py-2.5 tabular-nums">{qtyFmt(r.opening)}</td>
                <td className="px-3 py-2.5 tabular-nums text-emerald-700">{qtyFmt(r.stockIn)}</td>
                <td className="px-3 py-2.5 tabular-nums text-red-600">{qtyFmt(r.stockOut)}</td>
                <td className="px-3 py-2.5 tabular-nums">{qtyFmt(r.wastage)}</td>
                <td className="px-3 py-2.5 font-extrabold tabular-nums">{qtyFmt(r.closing)} {r.unit}</td>
                <td className="px-3 py-2.5 tabular-nums text-slate-600">{qtyFmt(r.ownClosing)} / {qtyFmt(r.supplierLotClosing)}</td>
                <td className="px-3 py-2.5 tabular-nums">{inr(r.rate)}</td>
                <td className="px-3 py-2.5 font-semibold tabular-nums">{inr(r.value)}</td>
                <td className="px-3 py-2.5">
                  {canManage ? (
                    <Input className="min-h-[44px] w-20 min-w-0" type="number" min="0" defaultValue={r.reorderLevel || ""}
                      placeholder="0"
                      onBlur={(e) => {
                        const level = parseFloat(e.target.value) || 0;
                        if (level !== r.reorderLevel) saveReorder.mutate({ productId: r.productId, level });
                      }} />
                  ) : qtyFmt(r.reorderLevel)}
                </td>
                <td className="px-3 py-2.5">
                  <Button variant="ghost" size="sm" className="min-h-[44px] whitespace-normal" onClick={() => setLedgerProduct(r)}>
                    <History className="mr-1 h-4 w-4" />{t("Ledger", "பேரேடு")}</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent></Card>

      <p className="break-words text-xs leading-snug text-slate-500">
        {t("Active purchase voucher = supplier lot in. Supplier bill = stock in. Sale (POS/Bulk/Individual) = stock out. Closing = opening + in − out − wastage.",
           "செயலில் உள்ள கொள்முதல் வௌச்சர் = சப்ளையர் லாட் உள்ளே. சப்ளையர் பில் = இருப்பு உள்ளே. விற்பனை = இருப்பு வெளியே. முடிவு = தொடக்கம் + உள்ளே − வெளியே − வீணாதல்.")}
      </p>


      <Dialog open={lossOpen} onOpenChange={setLossOpen}>
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1rem)] overflow-x-clip overflow-y-auto p-3 sm:p-6">
          <DialogHeader><DialogTitle>
            {t("Mark Retained Stock Rotten/Waste", "தக்கவைத்த இருப்பை அழுகல்/வீண் என குறி")}
          </DialogTitle></DialogHeader>
          {loss && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <p className="text-sm font-semibold sm:col-span-2">{loss.label}</p>
              <div><Label>{t("Rotten/Waste Quantity", "அழுகிய/வீணான அளவு")}</Label>
                <Input type="number" min="0" step="any" value={loss.quantity}
                  onChange={(e) => setLoss({ ...loss, quantity: e.target.value })} /></div>
              <div><Label>{t("Rate ₹ / unit (loss value)", "விலை ₹ / அலகு (நட்ட மதிப்பு)")}</Label>
                <Input type="number" min="0" step="any" value={loss.rate}
                  onChange={(e) => setLoss({ ...loss, rate: e.target.value })} /></div>
              <div><Label>{t("Loss Bearer", "நட்டம் யாருக்கு")}</Label>
                <Select value={loss.lossBearer} onValueChange={(v) => setLoss({ ...loss, lossBearer: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="supplier">{t("Supplier bears loss", "சப்ளையர் நட்டம் ஏற்பார்")}</SelectItem>
                    <SelectItem value="shop">{t("Shop bears loss", "கடை நட்டம் ஏற்கும்")}</SelectItem>
                  </SelectContent>
                </Select></div>
              <div><Label>{t("Reason", "காரணம்")}</Label>
                <Select value={loss.reason} onValueChange={(v) => setLoss({ ...loss, reason: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="rotten">{t("Rotten", "அழுகல்")}</SelectItem>
                    <SelectItem value="waste">{t("Waste", "வீண்")}</SelectItem>
                    <SelectItem value="damage">{t("Damage", "சேதம்")}</SelectItem>
                    <SelectItem value="shortage">{t("Shortage", "குறைவு")}</SelectItem>
                  </SelectContent>
                </Select></div>
              <div><Label>{t("Loss date", "நட்ட தேதி")}</Label>
                <Input type="date" value={loss.lossDate}
                  onChange={(e) => setLoss({ ...loss, lossDate: e.target.value })} /></div>
              <div><Label>{t("Loss Amount", "நட்ட தொகை")}</Label>
                <p className="flex min-h-[44px] items-center font-extrabold tabular-nums text-red-600">
                  {inr((parseFloat(loss.quantity) || 0) * (parseFloat(loss.rate) || 0))}</p></div>
              <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800 sm:col-span-2">
                {loss.lossBearer === "supplier"
                  ? t("Supplier bears loss: this amount is deducted from the supplier bill payable. No shop P&L loss. Stock quantity reduces.",
                      "சப்ளையர் நட்டம் ஏற்பார்: இந்த தொகை சப்ளையர் பில் செலுத்த வேண்டியதில் கழிக்கப்படும். கடை இலாப நட்டத்தில் நட்டம் இல்லை. இருப்பு அளவு குறையும்.")
                  : t("Shop bears loss: supplier payable does not change. This amount reduces Overall P&L net profit. Stock quantity reduces.",
                      "கடை நட்டம் ஏற்கும்: சப்ளையருக்கு செலுத்த வேண்டியது மாறாது. இந்த தொகை மொத்த நிகர இலாபத்தை குறைக்கும். இருப்பு அளவு குறையும்.")}
              </p>
            </div>
          )}
          <Button disabled={!loss?.quantity || !loss?.rate || saveLoss.isPending}
            onClick={() => saveLoss.mutate()}>
            {t("Mark Loss", "நட்டத்தை குறி")}</Button>
        </DialogContent>
      </Dialog>

      <Dialog open={ownTransferOpen} onOpenChange={setOwnTransferOpen}>
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1rem)] overflow-x-clip overflow-y-auto p-3 sm:p-6">
          <DialogHeader><DialogTitle>
            {ownTransfer?.transferId
              ? t("Edit Own-Supplier Transfer", "சொந்த சப்ளையர் மாற்றம் திருத்து")
              : t("Transfer to Own Supplier", "சொந்த சப்ளையருக்கு மாற்று")}
          </DialogTitle></DialogHeader>
          {ownTransfer && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <p className="text-sm font-semibold sm:col-span-2">{ownTransfer.label}</p>
              {!ownTransfer.transferId && (
                <>
                  <div className="sm:col-span-2"><Label>{t("Own-named supplier", "சொந்த பெயர் சப்ளையர்")}</Label>
                    <Select value={ownTransfer.toPartyId}
                      onValueChange={(v) => setOwnTransfer({ ...ownTransfer, toPartyId: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {(unsoldData?.ownSuppliers ?? []).map((o: any) => (
                          <SelectItem key={o.id} value={String(o.id)}>{o.name}</SelectItem>
                        ))}
                        {parties.filter((p: any) => !p.isOwnSupplier).map((p: any) => (
                          <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
                        ))}
                        <SelectItem value="new">{t("+ Create own supplier", "+ சொந்த சப்ளையர் உருவாக்கு")}</SelectItem>
                      </SelectContent>
                    </Select></div>
                  {ownTransfer.toPartyId === "new" && (
                    <div className="sm:col-span-2"><Label>{t("Own supplier name (e.g. your shop name)", "சொந்த சப்ளையர் பெயர் (எ.கா. உங்கள் கடை பெயர்)")}</Label>
                      <Input value={ownTransfer.newOwnSupplierName}
                        onChange={(e) => setOwnTransfer({ ...ownTransfer, newOwnSupplierName: e.target.value })} /></div>
                  )}
                </>
              )}
              <div><Label>{t("Quantity", "அளவு")}</Label>
                <Input type="number" min="0" step="any" value={ownTransfer.quantity}
                  onChange={(e) => setOwnTransfer({ ...ownTransfer, quantity: e.target.value })} /></div>
              <div><Label>{t("Transfer price ₹ / unit", "மாற்ற விலை ₹ / அலகு")}</Label>
                <Input type="number" min="0" step="any" value={ownTransfer.price}
                  onChange={(e) => setOwnTransfer({ ...ownTransfer, price: e.target.value })} /></div>
              <div><Label>{t("Commission % (blank = bill %)", "கமிஷன் % (காலி = பில் %)")}</Label>
                <Input type="number" min="0" max="100" step="any" value={ownTransfer.commissionPercent}
                  onChange={(e) => setOwnTransfer({ ...ownTransfer, commissionPercent: e.target.value })} /></div>
              {!ownTransfer.transferId && (
                <div><Label>{t("Transfer date", "மாற்ற தேதி")}</Label>
                  <Input type="date" value={ownTransfer.transferDate}
                    onChange={(e) => setOwnTransfer({ ...ownTransfer, transferDate: e.target.value })} /></div>
              )}
              <p className="rounded-lg bg-purple-50 p-3 text-xs text-purple-800 sm:col-span-2">
                {t("Actual supplier bill will include this quantity as sold at this price (payable + commission). Goods remain stock under your own supplier.",
                   "உண்மையான சப்ளையர் பில்லில் இந்த அளவு இந்த விலையில் விற்றதாக சேரும் (செலுத்த வேண்டியது + கமிஷன்). பொருள் உங்கள் சொந்த இருப்பாகவே இருக்கும்.")}
              </p>
            </div>
          )}
          <Button disabled={!ownTransfer?.quantity || !ownTransfer?.price || saveOwnTransfer.isPending ||
            (ownTransfer?.toPartyId === "new" && !ownTransfer?.newOwnSupplierName?.trim())}
            onClick={() => saveOwnTransfer.mutate()}>
            {t("Save Transfer", "மாற்றத்தை சேமி")}</Button>
        </DialogContent>
      </Dialog>

      <Dialog open={entryOpen} onOpenChange={setEntryOpen}>
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1rem)] overflow-x-clip overflow-y-auto p-3 sm:p-6">
          <DialogHeader><DialogTitle>{t("Stock Entry", "இருப்பு பதிவு")}</DialogTitle></DialogHeader>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div><Label>{t("Type", "வகை")}</Label>
              <Select value={form.movementType} onValueChange={(v) => setForm({ ...form, movementType: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{MOVEMENTS.map(([v, en, ta]) =>
                  <SelectItem key={v} value={v}>{t(en, ta)}</SelectItem>)}</SelectContent>
              </Select></div>
            <div><Label>{t("Product", "பொருள்")}</Label>
              <Select value={form.productId} onValueChange={(v) => setForm({ ...form, productId: v })}>
                <SelectTrigger><SelectValue placeholder={t("Select", "தேர்வு")} /></SelectTrigger>
                <SelectContent>{productOptions.map((r: any) =>
                  <SelectItem key={`${r.shopId}-${r.productId}`} value={String(r.productId)}>
                    {nameOf(r)} ({r.unit})</SelectItem>)}</SelectContent>
              </Select></div>
            <div><Label>{t("Quantity", "அளவு")}</Label>
              <Input type="number" min="0" step="any" value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></div>
            <div><Label>{t("Rate ₹ (valuation)", "விலை ₹ (மதிப்பீடு)")}</Label>
              <Input type="number" min="0" step="any" value={form.rate}
                onChange={(e) => setForm({ ...form, rate: e.target.value })} /></div>
            <div><Label>{t("Stock of", "இருப்பு யாருடையது")}</Label>
              <Select value={form.stockType} onValueChange={(v) => setForm({ ...form, stockType: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="own">{t("Own Stock", "சொந்த இருப்பு")}</SelectItem>
                  <SelectItem value="supplier_lot">{t("Supplier Lot", "சப்ளையர் லாட்")}</SelectItem>
                </SelectContent>
              </Select></div>
            <div><Label>{t("Supplier (optional)", "சப்ளையர் (விருப்பம்)")}</Label>
              <Select value={form.partyId || "none"} onValueChange={(v) => setForm({ ...form, partyId: v === "none" ? "" : v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">—</SelectItem>
                  {parties.map((p: any) => <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>)}
                </SelectContent>
              </Select></div>
            <div><Label>{t("Date", "தேதி")}</Label>
              <Input type="date" value={form.movementDate}
                onChange={(e) => setForm({ ...form, movementDate: e.target.value })} /></div>
            <div><Label>{t("Notes", "குறிப்பு")}</Label>
              <Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          </div>
          <Button disabled={!form.productId || !form.quantity || saveMovement.isPending}
            onClick={() => saveMovement.mutate()}>
            {t("Save Entry", "பதிவை சேமி")}</Button>
        </DialogContent>
      </Dialog>

      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1rem)] overflow-x-clip overflow-y-auto p-3 sm:p-6">
          <DialogHeader><DialogTitle>{t("Branch Transfer", "கிளை மாற்றம்")}</DialogTitle></DialogHeader>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {([["fromShopId", t("From Branch", "எந்த கிளையிலிருந்து")],
               ["toShopId", t("To Branch", "எந்த கிளைக்கு")]] as const).map(([key, label]) => (
              <div key={key}><Label>{label}</Label>
                <Select value={transfer[key]} onValueChange={(v) => setTransfer({ ...transfer, [key]: v })}>
                  <SelectTrigger><SelectValue placeholder={t("Select", "தேர்வு")} /></SelectTrigger>
                  <SelectContent>{shops.map((s: any) =>
                    <SelectItem key={s.id} value={String(s.id)}>
                      {language === "ta" ? s.tamilName || s.name : s.name}</SelectItem>)}</SelectContent>
                </Select></div>
            ))}
            <div><Label>{t("Product (source branch)", "பொருள் (மூல கிளை)")}</Label>
              <Select value={transfer.productId} onValueChange={(v) => setTransfer({ ...transfer, productId: v })}>
                <SelectTrigger><SelectValue placeholder={t("Select", "தேர்வு")} /></SelectTrigger>
                <SelectContent>{(data?.rows ?? [])
                  .filter((r: any) => !transfer.fromShopId || String(r.shopId) === transfer.fromShopId)
                  .map((r: any) => <SelectItem key={`${r.shopId}-${r.productId}`} value={String(r.productId)}>
                    {nameOf(r)} — {qtyFmt(r.closing)} {r.unit}</SelectItem>)}</SelectContent>
              </Select></div>
            <div><Label>{t("Quantity", "அளவு")}</Label>
              <Input type="number" min="0" step="any" value={transfer.quantity}
                onChange={(e) => setTransfer({ ...transfer, quantity: e.target.value })} /></div>
          </div>
          <Button disabled={!transfer.fromShopId || !transfer.toShopId || !transfer.productId ||
            !transfer.quantity || saveTransfer.isPending}
            onClick={() => saveTransfer.mutate()}>
            {t("Transfer Stock", "இருப்பை மாற்று")}</Button>
        </DialogContent>
      </Dialog>

      <Dialog open={!!ledgerProduct} onOpenChange={(o) => !o && setLedgerProduct(null)}>
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1rem)] max-w-3xl overflow-x-clip overflow-y-auto p-3 sm:p-6">
          <DialogHeader><DialogTitle>
            {ledgerProduct ? `${nameOf(ledgerProduct)} — ${t("Stock Ledger", "இருப்பு பேரேடு")}` : ""}
          </DialogTitle></DialogHeader>
          <div className="max-w-full overflow-x-auto overscroll-x-contain rounded-lg border [-webkit-overflow-scrolling:touch]">
            <table className="w-full min-w-[640px] text-sm">
              <thead><tr className="border-b text-left text-xs uppercase text-slate-500">
                {[t("Date", "தேதி"), t("Type", "வகை"), t("Ref", "குறிப்பு எண்"),
                  t("Supplier/Branch", "சப்ளையர்/கிளை"), t("Qty", "அளவு"), t("Balance", "இருப்பு"), ""]
                  .map((h, i) => <th key={i} className="px-2 py-2">{h}</th>)}
              </tr></thead>
              <tbody>
                {(ledger?.rows ?? []).map((e: any) => (
                  <tr key={e.key} className="border-b last:border-0">
                    <td className="px-2 py-2">{new Date(e.date).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}</td>
                    <td className="px-2 py-2">{t(...(KIND_LABEL[e.kind] ?? [e.kind, e.kind]))}
                      <span className="ml-1 text-xs text-slate-400">
                        {e.stockType === "own" ? t("Own", "சொந்தம்") : t("Lot", "லாட்")}</span></td>
                    <td className="px-2 py-2">{e.refNo}</td>
                    <td className="px-2 py-2 text-slate-600">{e.partyName || e.branchName}</td>
                    <td className={`px-2 py-2 font-semibold tabular-nums ${e.quantity < 0 ? "text-red-600" : "text-emerald-700"}`}>
                      {e.quantity > 0 ? "+" : ""}{qtyFmt(e.quantity)}</td>
                    <td className="px-2 py-2 font-bold tabular-nums">{qtyFmt(e.balance)}</td>
                    <td className="px-2 py-2">{canManage && e.manualId && (
                      <Button variant="ghost" size="sm" aria-label="Delete" className="min-h-[44px] min-w-[44px]"
                        onClick={() => deleteMovement.mutate(e.manualId)}>
                        <Trash2 className="h-4 w-4 text-red-500" /></Button>)}
                    </td>
                  </tr>
                ))}
                {(ledger?.rows ?? []).length === 0 && (
                  <tr><td colSpan={7} className="px-2 py-6 text-center text-slate-500">
                    {t("No movements in this period", "இந்த காலத்தில் பதிவுகள் இல்லை")}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
