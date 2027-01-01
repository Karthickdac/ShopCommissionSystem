import React, { useMemo, useRef, useState } from "react";
import { productAliasesFor } from "@shared/product-aliases";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/lib/language-context";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { useQuery } from "@tanstack/react-query";
import type { Product, Party } from "@shared/schema";
import type { OcrBill } from "@shared/ocr-bill";
import { Camera, ScanLine, Loader2, AlertTriangle, CheckCircle2, Plus, Trash2 } from "lucide-react";

export interface OcrAppliedItem {
  productId: number;
  product: Product;
  totalKg: number;
  rate: number;
  amount: number;
  box: number | null;
  name: string;
}
export interface OcrApplied {
  partyId?: number;
  date: string;
  billNumbers: string[];
  supplierName: string;
  items: OcrAppliedItem[];
  grandTotal: number;
  roundedTotal: number;
}

interface ReviewRow {
  key: string;
  name: string;
  english: string;
  box: string;
  kg: string;
  totalKg: string;
  rate: string;
  amount: string;
  confidence: number;
  page: number;
  productId?: number;
}

const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const num = (v: string) => parseFloat(v) || 0;

function matchProduct(name: string, english: string, products: Product[]): Product | undefined {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9\u0B80-\u0BFF]/gi, "");
  const aliasKeys = [...productAliasesFor(name), ...productAliasesFor(english)].map(norm);
  const keys = [norm(name), norm(english), ...aliasKeys].filter((k) => k.length >= 2);
  if (!keys.length) return undefined;
  return products.find((p) => {
    const t = norm(p.tamilName || ""), e = norm(p.englishName || "");
    // Koli (கோலி, fish) and Kozhi (கோழி) are different items — never cross-match.
    const keyKoli = keys.some((k) => k.includes("koli") || k.includes("கோலி"));
    const keyKozhi = keys.some((k) => k.includes("kozhi") || k.includes("கோழி"));
    const prodKoli = e.includes("koli") || t.includes("கோலி");
    const prodKozhi = e.includes("kozhi") || t.includes("கோழி");
    if (keyKoli && prodKozhi && !prodKoli) return false;
    if (keyKozhi && prodKoli && !prodKozhi) return false;
    return keys.some((k) => (t && (t.includes(k) || k.includes(t))) || (e && (e.includes(k) || k.includes(e))));
  });
}
function matchParty(supplier: string, mobile: string, parties: Party[]): Party | undefined {
  const digits = mobile.replace(/\D/g, "").slice(-10);
  if (digits.length === 10) {
    const byMobile = parties.find((p) => (p.mobile || "").replace(/\D/g, "").slice(-10) === digits);
    if (byMobile) return byMobile;
  }
  const s = supplier.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (s.length < 3) return undefined;
  return parties.find((p) => {
    const n = p.name.toLowerCase().replace(/[^a-z0-9]/g, "");
    return n && (n.includes(s) || s.includes(n));
  });
}

/** Downscale to max 1600px JPEG so multi-page upload stays fast/small. */
async function fileToBase64(file: File): Promise<{ data: string; mediaType: string; preview: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    return { data: dataUrl.split(",")[1], mediaType: "image/jpeg", preview: dataUrl };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function OcrBillUpload({ products, parties, onApply }: {
  products: Product[];
  parties: Party[];
  onApply: (applied: OcrApplied) => void;
}) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [previews, setPreviews] = useState<string[]>([]);
  const [bill, setBill] = useState<OcrBill | null>(null);
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [partyId, setPartyId] = useState<number | undefined>();
  const [date, setDate] = useState("");
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState<string | null>(null);

  const { data: status } = useQuery<{ configured: boolean }>({
    queryKey: ["/api/ocr/status"],
    queryFn: async () => (await fetch("/api/ocr/status")).json(),
    staleTime: 5 * 60_000,
  });

  const itemsTotal = useMemo(() => rows.reduce((s, r) => s + num(r.amount), 0), [rows]);
  const unmatched = rows.filter((r) => !r.productId).length;

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const picked = Array.from(files).slice(0, 4);
    setBusy(true);
    try {
      await fetch("/api/ocr/prewarm").catch(() => undefined);
      const images = await Promise.all(picked.map(fileToBase64));
      setPreviews(images.map((i) => i.preview));
      const res = await fetch("/api/ocr/purchase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ images: images.map(({ data, mediaType }) => ({ data, mediaType })) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error([data.error, data.details].filter(Boolean).join(" — ") || t("Could not read the bill photo", "பில் புகைப்படத்தைப் படிக்க முடியவில்லை"));
      const parsed = data as OcrBill;
      setBill(parsed);
      setRows(parsed.items.map((i, idx) => ({
        key: `${idx}-${i.productName}`,
        name: i.productName, english: i.productNameEnglish,
        box: i.box ? String(i.box) : "", kg: i.kg ? String(i.kg) : "",
        totalKg: String(i.totalKg), rate: String(i.rate), amount: String(i.amount),
        confidence: i.confidence, page: i.page,
        productId: matchProduct(i.productName, i.productNameEnglish, products)?.id,
      })));
      setPartyId(matchParty(parsed.supplierName, parsed.supplierMobile, parties)?.id);
      setDate(parsed.date || "");
      setOpen(true);
      if (!parsed.items.length) {
        toast({ title: t("No rows read", "வரிசைகள் படிக்கப்படவில்லை"), description: t("Try a clearer, straight photo of the full bill.", "பில் முழுவதும் தெளிவாக, நேராகப் புகைப்படம் எடுக்கவும்."), variant: "destructive" });
      }
    } catch (e: any) {
      toast({ title: t("OCR failed", "OCR தோல்வி"), description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const updateRow = (key: string, field: keyof ReviewRow, value: string) => {
    setRows((prev) => prev.map((r) => {
      if (r.key !== key) return r;
      const next = { ...r, [field]: value };
      if (field === "box" || field === "kg") {
        const b = num(next.box), k = num(next.kg);
        if (b > 0 && k > 0) next.totalKg = String(Math.round(b * k * 1000) / 1000);
        else if (k > 0) next.totalKg = next.kg;
      }
      if (["box", "kg", "totalKg", "rate"].includes(field)) {
        const amt = num(next.totalKg) * num(next.rate);
        if (amt > 0) next.amount = String(Math.round(amt * 100) / 100);
      }
      return next;
    }));
  };

  const createProduct = async (row: ReviewRow) => {
    setCreating(row.key);
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tamilName: row.name || row.english,
          englishName: row.english || row.name,
          price: row.rate || "0",
          unit: "kg",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Could not create product");
      await queryClient.invalidateQueries({ queryKey: ["/api/products"] });
      setRows((prev) => prev.map((r) => (r.key === row.key ? { ...r, productId: data.id } : r)));
      toast({ title: t("Product created", "பொருள் உருவாக்கப்பட்டது"), description: row.name });
    } catch (e: any) {
      toast({ title: t("Error", "பிழை"), description: e.message, variant: "destructive" });
    } finally { setCreating(null); }
  };

  const createSupplier = async () => {
    if (!bill?.supplierName) return;
    setCreating("supplier");
    try {
      const res = await fetch("/api/parties", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: bill.supplierName,
          mobile: bill.supplierMobile || undefined,
          address: bill.supplierPlace || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Could not create supplier");
      await queryClient.invalidateQueries({ queryKey: ["/api/parties"] });
      setPartyId(data.id);
      toast({ title: t("Supplier created", "விநியோகஸ்தர் உருவாக்கப்பட்டார்"), description: bill.supplierName });
    } catch (e: any) {
      toast({ title: t("Error", "பிழை"), description: e.message, variant: "destructive" });
    } finally { setCreating(null); }
  };

  const apply = () => {
    if (!bill) return;
    const items: OcrAppliedItem[] = [];
    for (const r of rows) {
      const product = products.find((p) => p.id === r.productId);
      if (!product || num(r.totalKg) <= 0 || num(r.rate) <= 0) continue;
      items.push({
        productId: product.id, product,
        totalKg: num(r.totalKg), rate: num(r.rate), amount: num(r.amount),
        box: num(r.box) > 0 ? num(r.box) : null, name: r.name,
      });
    }
    if (!items.length) {
      toast({ title: t("Nothing to apply", "பயன்படுத்த எதுவும் இல்லை"), description: t("Match each row to a product first.", "ஒவ்வொரு வரிசையையும் ஒரு பொருளுடன் பொருத்தவும்."), variant: "destructive" });
      return;
    }
    onApply({
      partyId, date, billNumbers: bill.billNumbers, supplierName: bill.supplierName,
      items, grandTotal: bill.grandTotal, roundedTotal: bill.roundedTotal,
    });
    setOpen(false);
    toast({
      title: t("Bill filled — please check and save", "பில் நிரப்பப்பட்டது — சரிபார்த்து சேமிக்கவும்"),
      description: `${items.length} ${t("items", "பொருட்கள்")} · ${inr(itemsTotal)}`,
    });
  };

  return (
    <div className="mb-6 rounded-lg border border-blue-200 bg-blue-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold text-blue-900">
            <ScanLine className="h-5 w-5" />
            {t("OCR Auto-Fill — bill photo", "OCR தானியங்கி நிரப்புதல் — பில் புகைப்படம்")}
          </h3>
          <p className="mt-1 text-sm text-blue-700">
            {t("Upload handwritten bill / notebook pages (up to 4). Check every row before saving — nothing saves automatically.",
               "கையெழுத்து பில் / நோட்டு பக்கங்களைப் பதிவேற்றவும் (4 வரை). சேமிக்கும் முன் ஒவ்வொரு வரிசையையும் சரிபார்க்கவும் — தானாக எதுவும் சேமிக்காது.")}
          </p>
          {status && !status.configured && (
            <p className="mt-1 flex items-center gap-1 text-sm font-medium text-amber-700">
              <AlertTriangle className="h-4 w-4" />
              {t("OCR is not activated yet on the server.",
                 "OCR இன்னும் சர்வரில் செயல்படவில்லை.")}
            </p>
          )}
        </div>
        <Button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="shrink-0">
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Camera className="mr-2 h-4 w-4" />}
          {busy ? t("Reading bill…", "பில் படிக்கிறது…") : t("Upload bill photo", "பில் புகைப்படம் பதிவேற்று")}
        </Button>
        <input ref={fileRef} type="file" accept="image/*" multiple className="hidden"
          onChange={(e) => handleFiles(e.target.files)} />
      </div>
      {previews.length > 0 && (
        <div className="mt-3 flex gap-2 overflow-x-auto">
          {previews.map((p, i) => (
            <img key={i} src={p} alt={`Bill page ${i + 1}`} className="h-24 rounded border object-cover" />
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("Check the bill reading", "பில் வாசிப்பைச் சரிபார்க்கவும்")}</DialogTitle>
          </DialogHeader>
          {bill && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-sm font-medium">
                    {t("Supplier", "விநியோகஸ்தர்")}{bill.supplierName ? `: ${bill.supplierName}` : ""}
                  </label>
                  <div className="flex gap-2">
                    <Select value={partyId?.toString() || ""} onValueChange={(v) => setPartyId(parseInt(v))}>
                      <SelectTrigger className="bg-white"><SelectValue placeholder={t("Select supplier", "விநியோகஸ்தரைத் தேர்ந்தெடுக்கவும்")} /></SelectTrigger>
                      <SelectContent>
                        {parties.map((p) => <SelectItem key={p.id} value={p.id.toString()}>{p.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    {!partyId && bill.supplierName && (
                      <Button type="button" variant="outline" size="sm" disabled={creating === "supplier"} onClick={createSupplier}>
                        <Plus className="mr-1 h-4 w-4" />{t("Create", "உருவாக்கு")}
                      </Button>
                    )}
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium">{t("Bill date", "பில் தேதி")}</label>
                  <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="bg-white" />
                </div>
                <div className="text-sm">
                  <div>{t("Bill No", "பில் எண்")}: <b>{bill.billNumbers.join(", ") || "—"}</b></div>
                  <div>{t("Buyer on bill", "பில்லில் வாங்குபவர்")}: <b>{bill.buyerName || "—"}</b></div>
                  <div>{t("Boxes", "பெட்டிகள்")}: <b>{bill.totalBoxes || "—"}</b></div>
                </div>
              </div>

              {bill.warnings.length > 0 && (
                <div className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                  {bill.warnings.map((w, i) => (
                    <div key={i} className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>{w}</span></div>
                  ))}
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead>
                    <tr className="border-b text-left">
                      <th className="p-2">{t("Item (as written)", "பொருள் (எழுதியபடி)")}</th>
                      <th className="w-44 p-2">{t("Product", "தயாரிப்பு")}</th>
                      <th className="w-16 p-2">{t("Box", "பெட்டி")}</th>
                      <th className="w-20 p-2">{t("Kg", "கிலோ")}</th>
                      <th className="w-24 p-2">{t("Total kg", "மொத்த கிலோ")}</th>
                      <th className="w-24 p-2">{t("Rate ₹", "விலை ₹")}</th>
                      <th className="w-28 p-2">{t("Amount ₹", "தொகை ₹")}</th>
                      <th className="w-16 p-2">{t("Sure", "உறுதி")}</th>
                      <th className="w-10 p-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const mismatch = Math.abs(num(r.totalKg) * num(r.rate) - num(r.amount)) > Math.max(1, num(r.amount) * 0.005);
                      return (
                        <tr key={r.key} className={`border-b ${!r.productId ? "bg-red-50" : mismatch ? "bg-amber-50" : ""}`}>
                          <td className="p-1">
                            <Input value={r.name} onChange={(e) => updateRow(r.key, "name", e.target.value)} className="bg-white" />
                            {r.english && r.english !== r.name && <div className="px-1 text-xs text-slate-500">{r.english} · p{r.page}</div>}
                          </td>
                          <td className="p-1">
                            <div className="flex gap-1">
                              <Select value={r.productId?.toString() || ""}
                                onValueChange={(v) => setRows((prev) => prev.map((x) => x.key === r.key ? { ...x, productId: parseInt(v) } : x))}>
                                <SelectTrigger className="bg-white"><SelectValue placeholder={t("Match product", "பொருளைப் பொருத்து")} /></SelectTrigger>
                                <SelectContent>
                                  {products.map((p) => (
                                    <SelectItem key={p.id} value={p.id.toString()}>{p.tamilName} · {p.englishName}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              {!r.productId && (
                                <Button type="button" variant="outline" size="icon" title={t("Create product", "பொருள் உருவாக்கு")}
                                  disabled={creating === r.key} onClick={() => createProduct(r)}>
                                  <Plus className="h-4 w-4" />
                                </Button>
                              )}
                            </div>
                          </td>
                          <td className="p-1"><Input type="number" value={r.box} onChange={(e) => updateRow(r.key, "box", e.target.value)} className="bg-white" /></td>
                          <td className="p-1"><Input type="number" value={r.kg} onChange={(e) => updateRow(r.key, "kg", e.target.value)} className="bg-white" /></td>
                          <td className="p-1"><Input type="number" value={r.totalKg} onChange={(e) => updateRow(r.key, "totalKg", e.target.value)} className="bg-white font-medium" /></td>
                          <td className="p-1"><Input type="number" value={r.rate} onChange={(e) => updateRow(r.key, "rate", e.target.value)} className="bg-white" /></td>
                          <td className="p-1"><Input type="number" value={r.amount} onChange={(e) => updateRow(r.key, "amount", e.target.value)} className="bg-white font-medium" /></td>
                          <td className="p-2">
                            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${r.confidence >= 0.85 ? "bg-green-100 text-green-800" : r.confidence >= 0.7 ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-800"}`}>
                              {Math.round(r.confidence * 100)}%
                            </span>
                          </td>
                          <td className="p-1">
                            <Button type="button" variant="ghost" size="icon" onClick={() => setRows((prev) => prev.filter((x) => x.key !== r.key))}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded bg-slate-50 p-3 text-sm">
                <div className="space-y-0.5">
                  <div>{t("Items total", "பொருட்கள் மொத்தம்")}: <b>{inr(itemsTotal)}</b>
                    {bill.pageSubtotals.some((s) => s > 0) && <> · {t("Page subtotals", "பக்க மொத்தங்கள்")}: {bill.pageSubtotals.map(inr).join(" + ")}</>}
                  </div>
                  <div>
                    {t("Bill grand total", "பில் மொத்தம்")}: <b>{bill.grandTotal ? inr(bill.grandTotal) : "—"}</b>
                    {bill.roundedTotal > 0 && <> · {t("Rounded payable", "வட்டமிட்ட தொகை")}: <b>{inr(bill.roundedTotal)}</b></>}
                    {bill.grandTotal > 0 && Math.abs(itemsTotal - bill.grandTotal) <= 1
                      ? <span className="ml-2 inline-flex items-center gap-1 font-medium text-green-700"><CheckCircle2 className="h-4 w-4" />{t("Matches", "பொருந்துகிறது")}</span>
                      : bill.grandTotal > 0 && <span className="ml-2 font-medium text-red-700">{t("Difference", "வித்தியாசம்")}: {inr(Math.abs(itemsTotal - bill.grandTotal))}</span>}
                  </div>
                  {unmatched > 0 && <div className="font-medium text-red-700">{unmatched} {t("row(s) not matched to a product — match or create before applying.", "வரிசை(கள்) பொருளுடன் பொருந்தவில்லை — பொருத்தவும் அல்லது உருவாக்கவும்.")}</div>}
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => setOpen(false)}>{t("Cancel", "ரத்து")}</Button>
                  <Button type="button" onClick={apply} disabled={!rows.length}>
                    {t("Apply to form (not saved yet)", "படிவத்தில் நிரப்பு (இன்னும் சேமிக்கவில்லை)")}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
