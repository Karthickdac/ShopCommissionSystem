import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Trash2, Save, Printer, MessageCircle, Copy, ClipboardPaste, Eraser } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/lib/language-context";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { BillTemplate } from "@/components/bill-template";
import {
  useSaleMasters, SearchSelect, PartyDateBar, todayIST,
  customerLabel, productLabel, balanceOf, formatINR,
} from "@/components/sale-entry-common";
import { saveSaleBill, newSaveBillAttempt, type SaveBillAttempt } from "@/lib/save-sale-bill";
import {
  groupBulkRows, parseBulkPaste, serializeBulkDraft, parseBulkDraft,
  lineTotal, type BulkSaleRow,
} from "@shared/sale-entry";
import type { CustomerWithBalance } from "@/types/api";

const DRAFT_KEY = "bulk-sale-draft-v1";
const emptyRow = (): BulkSaleRow => ({ customerId: null, productId: null, quantity: 0, price: 0 });
const numCls = "h-11 w-full min-w-0 rounded-md border border-input bg-background px-2 text-right text-base tabular-nums outline-none focus:ring-2 focus:ring-teal-600";

interface SavedBulkBill {
  billNo: string; customer: CustomerWithBalance; total: number; previous: number;
  items: { productId: number; quantity: number; price: number }[];
}

export default function BulkSalePage() {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const { customers, products, parties, places } = useSaleMasters();
  const [date, setDate] = useState(todayIST());
  const [partyId, setPartyId] = useState<number | null>(null);
  const [placeId, setPlaceId] = useState<number | null>(null);
  const [rows, setRows] = useState<BulkSaleRow[]>(() => Array.from({ length: 8 }, emptyRow));
  const [sendWhatsApp, setSendWhatsApp] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showIncomplete, setShowIncomplete] = useState(false);
  const [saved, setSaved] = useState<SavedBulkBill[]>([]);
  const [printIdx, setPrintIdx] = useState<number | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [showPaste, setShowPaste] = useState(false);
  const attemptsRef = useRef<Map<number, SaveBillAttempt>>(new Map());
  const restoredRef = useRef(false);

  // Draft restore once, then autosave every change.
  useEffect(() => {
    const draft = parseBulkDraft(localStorage.getItem(DRAFT_KEY));
    if (draft && draft.rows.some((r) => r.customerId || r.productId)) {
      setRows(draft.rows.length ? draft.rows : rows);
      if (draft.date) setDate(draft.date);
      setPartyId(draft.partyId);
      setPlaceId(draft.placeId);
      toast({ title: t("Draft restored", "வரைவு மீட்டமைக்கப்பட்டது") });
    }
    restoredRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!restoredRef.current || saved.length) return;
    localStorage.setItem(DRAFT_KEY, serializeBulkDraft({
      date, partyId, placeId, rows, savedAt: new Date().toISOString(),
    }));
  }, [date, partyId, placeId, rows, saved.length]);

  const visibleCustomers = useMemo(
    () => (placeId ? customers.filter((c) => c.placeId === placeId) : customers),
    [customers, placeId],
  );
  const { bills, incompleteRows, grandTotal } = useMemo(() => groupBulkRows(rows), [rows]);
  const perCustomer = useMemo(() => new Map(bills.map((b) => [b.customerId, b.total])), [bills]);

  const setRow = (idx: number, patch: Partial<BulkSaleRow>) =>
    setRows((prev) => prev.map((r, i) => {
      if (i !== idx) return r;
      const next = { ...r, ...patch };
      if (patch.productId && !r.price) {
        const p = products.find((x) => x.id === patch.productId);
        if (p) next.price = Number(p.price) || 0;
      }
      return next;
    }));

  const copyDown = (idx: number) =>
    setRows((prev) => {
      const src = prev[idx];
      const next = [...prev];
      if (idx + 1 >= next.length) next.push(emptyRow());
      next[idx + 1] = { ...next[idx + 1], productId: src.productId, price: src.price };
      return next;
    });

  const applyPaste = () => {
    const pasted = parseBulkPaste(pasteText);
    if (!pasted.length) {
      toast({ title: t("No rows found", "வரிகள் இல்லை"), description: t("Paste columns: Customer, Fish, Qty, Rate", "நெடுவரிசைகள்: வாடிக்கையாளர், மீன், அளவு, விலை"), variant: "destructive" });
      return;
    }
    const match = (name: string, labels: { id: number; names: string[] }[]) =>
      labels.find((l) => l.names.some((n) => n.trim().toLowerCase() === name.trim().toLowerCase()))?.id ?? null;
    const newRows: BulkSaleRow[] = pasted.map((p) => ({
      customerId: match(p.customerName, customers.map((c) => ({ id: c.id, names: [c.name, c.englishName ?? ""] }))),
      productId: match(p.productName, products.map((x) => ({ id: x.id, names: [x.tamilName, x.englishName] }))),
      quantity: p.quantity, price: p.price,
    }));
    setRows((prev) => [...prev.filter((r) => r.customerId || r.productId), ...newRows, emptyRow()]);
    setShowPaste(false);
    setPasteText("");
    const unmatched = newRows.filter((r) => !r.customerId || !r.productId).length;
    toast({
      title: t(`${newRows.length} rows added`, `${newRows.length} வரிகள் சேர்க்கப்பட்டன`),
      description: unmatched ? t(`${unmatched} rows need customer/fish selection`, `${unmatched} வரிகளில் வாடிக்கையாளர்/மீன் தேர்வு தேவை`) : undefined,
    });
  };

  const save = async () => {
    if (!partyId) {
      toast({ title: t("Select a supplier", "சப்ளையரைத் தேர்ந்தெடுக்கவும்"), variant: "destructive" });
      return;
    }
    if (incompleteRows.length) {
      setShowIncomplete(true);
      toast({ title: t("Complete highlighted rows", "குறிக்கப்பட்ட வரிகளை நிரப்பவும்"), variant: "destructive" });
      return;
    }
    if (!bills.length) {
      toast({ title: t("Add at least one row", "குறைந்தது ஒரு வரி சேர்க்கவும்"), variant: "destructive" });
      return;
    }
    if (sendWhatsApp && !window.confirm(
      t(`Send WhatsApp bill to ${bills.length} customers?`, `${bills.length} வாடிக்கையாளர்களுக்கு WhatsApp பில் அனுப்பவா?`),
    )) return;
    if (saving) return;
    setSaving(true);
    const done: SavedBulkBill[] = [];
    const waErrors: string[] = [];
    try {
      for (const bill of bills) {
        const customer = customers.find((c) => c.id === bill.customerId)!;
        if (!attemptsRef.current.has(bill.customerId)) {
          attemptsRef.current.set(bill.customerId, newSaveBillAttempt());
        }
        const result = await saveSaleBill({
          customerId: bill.customerId, customerMobile: customer.mobile, partyId,
          date, items: bill.items as any, sendWhatsApp,
          attempt: attemptsRef.current.get(bill.customerId)!,
        });
        if (result.whatsAppError) waErrors.push(`${customerLabel(customer, language)}: ${result.whatsAppError}`);
        done.push({
          billNo: result.billNo, customer, total: result.total,
          previous: balanceOf(customer), items: bill.items as any,
        });
      }
      setSaved(done);
      localStorage.removeItem(DRAFT_KEY);
      attemptsRef.current.clear();
      toast({
        title: t(`${done.length} bills saved`, `${done.length} பில்கள் சேமிக்கப்பட்டன`),
        description: `${t("Grand total", "மொத்தம்")} ${formatINR(grandTotal)}`,
      });
      if (waErrors.length) {
        toast({ title: t("Some WhatsApp bills not sent", "சில WhatsApp பில்கள் அனுப்பப்படவில்லை"), description: waErrors.join("; "), variant: "destructive" });
      }
      queryClient.invalidateQueries({ queryKey: ["/api/sales"] });
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
    } catch (e) {
      // Attempts keep their bill numbers/keys: pressing Save again resumes
      // idempotently without duplicating bills already saved.
      if (done.length) setSaved(done);
      toast({
        title: t("Save stopped — press Save again to resume", "சேமிப்பு நின்றது — மீண்டும் சேமி அழுத்தவும்"),
        description: e instanceof Error ? e.message : "", variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const clearAll = () => {
    setRows(Array.from({ length: 8 }, emptyRow));
    setSaved([]);
    setShowIncomplete(false);
    attemptsRef.current.clear();
    localStorage.removeItem(DRAFT_KEY);
  };

  const printBill = printIdx !== null ? saved[printIdx] : null;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 p-3 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold sm:text-2xl">{t("Bulk Sale Entry", "மொத்த விற்பனை பதிவு")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("Many customers in one screen. One bill per customer. Draft saves automatically.",
               "பல வாடிக்கையாளர்கள் ஒரே திரையில். ஒவ்வொருவருக்கும் ஒரு பில். வரைவு தானாகச் சேமிக்கும்.")}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="h-11" onClick={() => setShowPaste((v) => !v)}>
            <ClipboardPaste className="mr-2 h-4 w-4" />{t("Paste Excel", "Excel ஒட்டு")}
          </Button>
          <Button variant="outline" className="h-11" onClick={clearAll}>
            <Eraser className="mr-2 h-4 w-4" />{t("Clear", "அழி")}
          </Button>
        </div>
      </div>

      {showPaste && (
        <Card><CardContent className="space-y-2 pt-6">
          <p className="text-sm text-muted-foreground">{t("Columns: Customer, Fish, Qty, Rate — copy from Excel and paste.", "நெடுவரிசைகள்: வாடிக்கையாளர், மீன், அளவு, விலை — Excel-இல் இருந்து நகலெடுத்து ஒட்டவும்.")}</p>
          <textarea className="min-h-28 w-full rounded-md border border-input bg-background p-3 text-base outline-none focus:ring-2 focus:ring-teal-600"
            value={pasteText} onChange={(e) => setPasteText(e.target.value)} />
          <Button className="h-11" onClick={applyPaste}>{t("Add rows", "வரிகளைச் சேர்")}</Button>
        </CardContent></Card>
      )}

      <Card><CardContent className="pt-6">
        <PartyDateBar date={date} setDate={setDate} partyId={partyId} setPartyId={setPartyId}
          parties={parties} placeId={placeId} setPlaceId={setPlaceId} places={places} />
      </CardContent></Card>

      <Card><CardContent className="space-y-2 pt-6">
        <div className="hidden grid-cols-[1.2fr_1fr_90px_90px_110px_88px] gap-2 text-xs font-medium text-muted-foreground lg:grid">
          <span>{t("Customer", "வாடிக்கையாளர்")}</span><span>{t("Fish", "மீன்")}</span>
          <span className="text-right">{t("Qty", "அளவு")}</span><span className="text-right">{t("Rate", "விலை")}</span>
          <span className="text-right">{t("Amount", "தொகை")}</span><span />
        </div>
        {rows.map((row, idx) => {
          const invalid = showIncomplete && incompleteRows.includes(idx);
          return (
            <div key={idx} className={`grid grid-cols-2 gap-2 rounded-lg p-1 lg:grid-cols-[1.2fr_1fr_90px_90px_110px_88px] lg:items-center ${invalid ? "bg-red-50 ring-1 ring-red-400" : ""}`}>
              <SearchSelect id={`bulk-cust-${idx}`} value={row.customerId} invalid={invalid && !row.customerId}
                onChange={(id) => setRow(idx, { customerId: id })}
                placeholder={t("Customer", "வாடிக்கையாளர்")}
                options={visibleCustomers.map((c) => ({
                  id: c.id, label: customerLabel(c, language),
                  hint: `${c.mobile ?? ""} · ${formatINR(balanceOf(c))}`,
                }))} />
              <SearchSelect id={`bulk-fish-${idx}`} value={row.productId} invalid={invalid && !row.productId}
                onChange={(id) => setRow(idx, { productId: id })}
                placeholder={t("Fish", "மீன்")}
                options={products.map((p) => ({ id: p.id, label: productLabel(p, language), hint: `${p.unit} · ${formatINR(p.price)}` }))} />
              <input className={numCls} inputMode="decimal" type="number" min="0" step="any" aria-label={t("Quantity", "அளவு")}
                value={row.quantity || ""} onChange={(e) => setRow(idx, { quantity: Number(e.target.value) || 0 })} />
              <input className={numCls} inputMode="decimal" type="number" min="0" step="any" aria-label={t("Rate", "விலை")}
                value={row.price || ""} onChange={(e) => setRow(idx, { price: Number(e.target.value) || 0 })} />
              <div className="flex flex-col items-end justify-center text-sm tabular-nums">
                <span className="font-medium">{formatINR(lineTotal(row))}</span>
                {row.customerId && perCustomer.has(row.customerId) && (
                  <span className="hidden whitespace-nowrap text-xs text-muted-foreground xl:block">
                    {t("bill", "பில்")} {formatINR(perCustomer.get(row.customerId))}
                  </span>
                )}
              </div>
              <div className="flex justify-end">
                <Button type="button" variant="ghost" size="icon" className="h-11 w-11"
                  aria-label={t("Copy fish and rate to next row", "மீன் மற்றும் விலையை அடுத்த வரிக்கு நகலெடு")}
                  onClick={() => copyDown(idx)}><Copy className="h-4 w-4" /></Button>
                <Button type="button" variant="ghost" size="icon" className="h-11 w-11"
                  aria-label={t("Remove row", "வரியை நீக்கவும்")}
                  onClick={() => setRows((p) => p.length > 1 ? p.filter((_, i) => i !== idx) : [emptyRow()])}>
                  <Trash2 className="h-4 w-4" /></Button>
              </div>
            </div>
          );
        })}
        <Button type="button" variant="outline" className="h-11"
          onClick={() => setRows((p) => [...p, ...Array.from({ length: 5 }, emptyRow)])}>
          <Plus className="mr-2 h-4 w-4" />{t("Add 5 rows", "5 வரிகள் சேர்")}
        </Button>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="h-5 w-5 accent-teal-700" checked={sendWhatsApp}
              onChange={(e) => setSendWhatsApp(e.target.checked)} />
            <MessageCircle className="h-4 w-4" />
            {t(`WhatsApp bill to each customer (${bills.length})`, `ஒவ்வொரு வாடிக்கையாளருக்கும் WhatsApp பில் (${bills.length})`)}
          </label>
          <div className="text-right text-sm tabular-nums">
            <div>{bills.length} {t("bills", "பில்கள்")} · {t("Grand total", "மொத்தம்")}: <strong>{formatINR(grandTotal)}</strong></div>
          </div>
        </div>
      </CardContent></Card>

      {saved.length > 0 && (
        <Card><CardContent className="space-y-2 pt-6">
          <h2 className="font-semibold">{t("Saved bills", "சேமிக்கப்பட்ட பில்கள்")}</h2>
          {saved.map((b, i) => (
            <div key={b.billNo} className="flex flex-wrap items-center justify-between gap-2 border-b py-2 last:border-0">
              <span className="text-sm"><strong>{b.billNo}</strong> · {customerLabel(b.customer, language)} · {b.items.length} {t("items", "பொருட்கள்")}</span>
              <span className="flex items-center gap-2">
                <strong className="tabular-nums">{formatINR(b.total)}</strong>
                <Button variant="outline" size="sm" className="h-10" onClick={() => setPrintIdx(i)}>
                  <Printer className="mr-1 h-4 w-4" />{t("Print", "அச்சிடு")}
                </Button>
              </span>
            </div>
          ))}
          <Button variant="outline" className="h-11" onClick={clearAll}>
            <Plus className="mr-2 h-4 w-4" />{t("New bulk entry", "புதிய மொத்த பதிவு")}
          </Button>
        </CardContent></Card>
      )}

      {!saved.length && (
        <Button className="h-12 w-full text-base sm:w-auto sm:px-10" disabled={saving} onClick={save}>
          <Save className="mr-2 h-5 w-5" />
          {saving ? t("Saving…", "சேமிக்கிறது…") : t(`Save ${bills.length} bills`, `${bills.length} பில்களைச் சேமி`)}
        </Button>
      )}

      {printBill && (
        <BillTemplate isOpen onClose={() => setPrintIdx(null)}
          billNo={printBill.billNo} billDate={date} customer={printBill.customer}
          total={printBill.total} previousBalance={printBill.previous} todayCollection={0}
          closingBalance={printBill.previous + printBill.total}
          billItems={printBill.items.map((i) => ({
            productId: i.productId,
            product: products.find((p) => p.id === i.productId)!,
            quantity: i.quantity, price: i.price, total: lineTotal(i),
          }))} />
      )}
    </div>
  );
}
