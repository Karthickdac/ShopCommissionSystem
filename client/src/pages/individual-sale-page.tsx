import { useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { Plus, Trash2, Save, Printer, MessageCircle, PencilLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/lib/language-context";
import { useTrade } from "@/hooks/use-trade";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { BillTemplate } from "@/components/bill-template";
import {
  useSaleMasters, SearchSelect, PartyDateBar, todayIST,
  customerLabel, productLabel, balanceOf, formatINR,
} from "@/components/sale-entry-common";
import { saveSaleBill, newSaveBillAttempt, type SaveBillAttempt } from "@/lib/save-sale-bill";
import { validateIndividualSale, individualTotal, lineTotal, type SaleEntryLine } from "@shared/sale-entry";
import type { CustomerWithBalance } from "@/types/api";
import { cleanQty, cleanMoney, cleanINR } from "@shared/number-format";

const emptyLine = (partyId: number | null = null): SaleEntryLine => ({ productId: null, quantity: 0, price: 0, partyId });
const numCls = "h-11 w-full min-w-0 rounded-md border border-input bg-background px-2 text-right text-base tabular-nums outline-none focus:ring-2 focus:ring-teal-600";

export default function IndividualSalePage() {
  const { t, language } = useLanguage();
  const { productName } = useTrade();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const { customers, products, parties, places } = useSaleMasters();
  const [date, setDate] = useState(todayIST());
  const [partyId, setPartyId] = useState<number | null>(null);
  const [placeId, setPlaceId] = useState<number | null>(null);
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [items, setItems] = useState<SaleEntryLine[]>([emptyLine(), emptyLine()]);
  const [collection, setCollection] = useState("");
  const [sendWhatsApp, setSendWhatsApp] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedBill, setSavedBill] = useState<{ billNo: string; customer: CustomerWithBalance; items: SaleEntryLine[]; total: number; previous: number; collected: number } | null>(null);
  const [showPrint, setShowPrint] = useState(false);
  const attemptRef = useRef<SaveBillAttempt | null>(null);

  const visibleCustomers = useMemo(
    () => (placeId ? customers.filter((c) => c.placeId === placeId) : customers),
    [customers, placeId],
  );
  const customer = customers.find((c) => c.id === customerId) ?? null;
  const previous = customer ? balanceOf(customer) : 0;
  const total = individualTotal(items);
  const collected = Number(collection) || 0;

  const setItem = (idx: number, patch: Partial<SaleEntryLine>) =>
    setItems((prev) => prev.map((it, i) => {
      if (i !== idx) return it;
      const next = { ...it, ...patch };
      if (patch.productId && !it.price) {
        const p = products.find((x) => x.id === patch.productId);
        if (p) next.price = Number(p.price) || 0;
      }
      return next;
    }));

  const save = async () => {
    const errors = validateIndividualSale({ customerId, partyId, items, collectionAmount: collected });
    if (errors.length) {
      toast({
        title: t("Check the entry", "பதிவைச் சரிபார்க்கவும்"),
        description: errors.includes("customer_required") ? t("Select a customer", "வாடிக்கையாளரைத் தேர்ந்தெடுக்கவும்")
          : errors.includes("party_required") ? t("Select a supplier", "சப்ளையரைத் தேர்ந்தெடுக்கவும்")
          : t(`Complete every item row (${productName}, quantity, rate)`, `ஒவ்வொரு பொருள் வரியையும் நிரப்பவும் (${productName}, அளவு, விலை)`),
        variant: "destructive",
      });
      return;
    }
    if (saving) return;
    setSaving(true);
    try {
      if (!attemptRef.current) attemptRef.current = newSaveBillAttempt();
      const cleanItems = items.filter((i) => i.productId && i.quantity > 0);
      const result = await saveSaleBill({
        customerId: customerId!, customerMobile: customer?.mobile, partyId: partyId ?? cleanItems[0]?.partyId!,
        date, items: cleanItems as any, collectionAmount: collected,
        sendWhatsApp, attempt: attemptRef.current,
      });
      attemptRef.current = null;
      setSavedBill({ billNo: result.billNo, customer: customer!, items: cleanItems, total: result.total, previous, collected });
      toast({ title: t("Bill saved", "பில் சேமிக்கப்பட்டது"), description: `${result.billNo} · ${formatINR(result.total)}` });
      if (result.whatsAppError) {
        toast({ title: t("Bill saved — WhatsApp not sent", "பில் சேமிக்கப்பட்டது — WhatsApp அனுப்பப்படவில்லை"), description: result.whatsAppError, variant: "destructive" });
      }
      queryClient.invalidateQueries({ queryKey: ["/api/sales"] });
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
      queryClient.invalidateQueries({ queryKey: ["/api/collections"] });
    } catch (e) {
      toast({ title: t("Save failed", "சேமிப்பு தோல்வி"), description: e instanceof Error ? e.message : "", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const newBill = () => {
    setSavedBill(null);
    setItems([emptyLine(), emptyLine()]);
    setCollection("");
    attemptRef.current = null;
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-3 p-2 pb-28 sm:space-y-4 sm:p-6 lg:pb-6">
      <div>
        <h1 className="text-xl font-bold sm:text-2xl">{t("Individual Sale Entry", "தனி விற்பனை பதிவு")}</h1>
        <p className="text-sm text-muted-foreground">{t("One customer, many items, one bill.", "ஒரு வாடிக்கையாளர், பல பொருட்கள், ஒரு பில்.")}</p>
      </div>

      <Card>
        <CardContent className="space-y-4 pt-6">
          <PartyDateBar date={date} setDate={setDate} partyId={partyId} setPartyId={(v) => {
              setItems((prev) => prev.map((it) => (!it.partyId || it.partyId === partyId) ? { ...it, partyId: v } : it));
              setPartyId(v);
            }}
            parties={parties} placeId={placeId} setPlaceId={setPlaceId} places={places} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-sm font-medium">{t("Customer", "வாடிக்கையாளர்")}</span>
              <SearchSelect id="ind-customer" value={customerId} onChange={setCustomerId}
                placeholder={t("Search name / mobile", "பெயர் / மொபைல் தேடவும்")}
                options={visibleCustomers.map((c) => ({
                  id: c.id, label: customerLabel(c, language),
                  hint: `${c.mobile ?? ""} · ${formatINR(balanceOf(c))}`,
                }))} />
            </label>
            <div className="flex items-end pb-1 text-sm">
              {customer && (
                <span>{t("Previous balance", "முந்தைய இருப்பு")}: <strong className="tabular-nums">{formatINR(previous)}</strong>
                  {customer.mobile ? ` · ${customer.mobile}` : ""}</span>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">{t("Items", "பொருட்கள்")}</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          <div className="hidden grid-cols-[1fr_170px_110px_110px_120px_44px] gap-2 text-xs font-medium text-muted-foreground sm:grid">
            <span>{productName}</span><span>{t("Supplier", "சப்ளையர்")}</span><span className="text-right">{t("Qty", "அளவு")}</span>
            <span className="text-right">{t("Rate", "விலை")}</span><span className="text-right">{t("Amount", "தொகை")}</span><span />
          </div>
          {items.map((item, idx) => (
            <div key={idx} className="grid grid-cols-[minmax(0,1fr)_76px_76px_40px] items-center gap-1.5 sm:gap-2 sm:grid-cols-[1fr_170px_110px_110px_120px_44px]">
              <SearchSelect id={`ind-item-${idx}`} value={item.productId}
                onChange={(id) => setItem(idx, { productId: id })}
                placeholder={t(`Search ${productName}`, `${productName} தேடவும்`)}
                options={products.map((p) => ({ id: p.id, label: productLabel(p, language), hint: `${p.unit} · ${formatINR(p.price)}` }))} />
              <select aria-label={t("Supplier", "சப்ளையர்")}
                className="order-5 col-span-4 h-11 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-teal-600 sm:order-none sm:col-span-1"
                value={item.partyId ?? partyId ?? ""}
                onChange={(e) => setItem(idx, { partyId: e.target.value ? Number(e.target.value) : null })}>
                <option value="">{t("Select supplier", "சப்ளையரைத் தேர்ந்தெடுக்கவும்")}</option>
                {parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <input className={numCls} inputMode="decimal" type="number" min="0" step="any" aria-label={t("Quantity", "அளவு")}
                value={item.quantity || ""} onChange={(e) => setItem(idx, { quantity: Number(e.target.value) || 0 })} />
              <input className={numCls} inputMode="decimal" type="number" min="0" step="any" aria-label={t("Rate", "விலை")}
                value={item.price || ""} onChange={(e) => setItem(idx, { price: Number(e.target.value) || 0 })} />
              <div className="order-5 col-span-4 -mt-1 text-right text-sm font-medium tabular-nums sm:order-none sm:col-span-1 sm:mt-0">{formatINR(lineTotal(item))}</div>
              <Button type="button" variant="ghost" size="icon" className="order-4 h-11 w-10 min-w-0 sm:order-none sm:w-11"
                aria-label={t("Remove item", "பொருளை நீக்கவும்")}
                onClick={() => setItems((prev) => prev.length > 1 ? prev.filter((_, i) => i !== idx) : [emptyLine()])}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          <Button type="button" variant="outline" className="h-11" onClick={() => setItems((p) => [...p, emptyLine(partyId)])}>
            <Plus className="mr-2 h-4 w-4" />{t("Add item", "பொருள் சேர்")}
          </Button>

          <div className="grid grid-cols-1 gap-3 border-t pt-4 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-sm font-medium">{t("Collection received (optional)", "பெற்ற வசூல் (விருப்பம்)")}</span>
              <input className={numCls} inputMode="decimal" type="number" min="0" step="any"
                value={collection} onChange={(e) => setCollection(e.target.value)} placeholder="0" />
            </label>
            <label className="flex items-center gap-2 pt-6 text-sm font-medium">
              <input type="checkbox" className="h-5 w-5 accent-teal-700" checked={sendWhatsApp}
                onChange={(e) => setSendWhatsApp(e.target.checked)} />
              <MessageCircle className="h-4 w-4" />{t("Send WhatsApp bill", "WhatsApp பில் அனுப்பவும்")}
            </label>
            <div className="space-y-1 pt-2 text-right text-sm tabular-nums">
              <div>{t("Bill total", "பில் மொத்தம்")}: <strong>{formatINR(total)}</strong></div>
              <div className="text-muted-foreground">
                {t("Balance after bill", "பில்லுக்குப் பின் இருப்பு")}: {formatINR(previous + total - collected)}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {savedBill ? (
        <div className="flex flex-wrap gap-2">
          <Button className="h-11" onClick={() => setShowPrint(true)}>
            <Printer className="mr-2 h-4 w-4" />{t("Print", "அச்சிடு")} {savedBill.billNo}
          </Button>
          <Button variant="outline" className="h-11" onClick={newBill}>
            <Plus className="mr-2 h-4 w-4" />{t("New bill", "புதிய பில்")}
          </Button>
          <Button variant="outline" className="h-11" onClick={() => setLocation("/sales-bills-management")}>
            <PencilLine className="mr-2 h-4 w-4" />{t("Edit / delete in Sale Bills", "விற்பனை பில்களில் திருத்து / நீக்கு")}
          </Button>
        </div>
      ) : (
        <Button className="h-12 w-full text-base sm:w-auto sm:px-10" disabled={saving} onClick={save}>
          <Save className="mr-2 h-5 w-5" />{saving ? t("Saving…", "சேமிக்கிறது…") : t("Save bill", "பில்லைச் சேமி")}
        </Button>
      )}

      {savedBill && (
        <BillTemplate isOpen={showPrint} onClose={() => setShowPrint(false)}
          billNo={savedBill.billNo} billDate={date} customer={savedBill.customer}
          total={savedBill.total} previousBalance={savedBill.previous}
          todayCollection={savedBill.collected}
          closingBalance={savedBill.previous + savedBill.total - savedBill.collected}
          billItems={savedBill.items.map((i) => ({
            productId: i.productId!,
            product: products.find((p) => p.id === i.productId)!,
            quantity: i.quantity, price: i.price, total: lineTotal(i),
          }))} />
      )}
    </div>
  );
}
