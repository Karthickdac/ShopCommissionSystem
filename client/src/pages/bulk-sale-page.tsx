import { useEffect, useMemo, useRef, useState } from "react";
import { istToday } from "@/lib/date";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { queryClient } from "@/lib/queryClient";
import { useSaleMasters } from "@/components/sale-entry-common";
import { useAuth } from "@/hooks/use-auth";
import { openPrintDocument, currentPrintLang } from "@/utils/document-print";
import { PrintLanguageSelector } from "@/components/print-language-selector";
import { useShop } from "@/hooks/use-shop";
import { saveSaleBill, newSaveBillAttempt, type SaveBillAttempt } from "@/lib/save-sale-bill";
import { cleanQty, cleanMoney, cleanINR } from "@shared/number-format";

/**
 * Bulk Sale Entry — previous "Sales Allotment Entry" style restored exactly
 * as Karthick used it (yellow VB-style form, pink Add / blue Preview /
 * orange Print / green Final Submit, grey data grid). Backend underneath is
 * the fixed flow: one bill per customer with all items, idempotent save,
 * one WhatsApp per bill with every item.
 */
interface SaleLineItem {
  productId: number; productName: string; quantity: string; price: string; total: number;
  customerId: number; customerName: string; partyId: number; partyName: string; unit?: string;
}
let draftScope = "anon";
const ls = (k: string) => { try { return localStorage.getItem(`combinedSales_${draftScope}_${k}`) || ""; } catch { return ""; } };
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

export default function BulkSalePage() {
  const { t, language } = useLanguage();
  const { user } = useAuth();
  draftScope = `${(user as any)?.tenantId ?? (user as any)?.tenant?.id ?? 't'}-${(user as any)?.selectedShopId ?? 's'}-${(user as any)?.id ?? 'u'}`;
  const { toast } = useToast();
  const { customers, products, parties, places } = useSaleMasters();
  const { shop } = useShop();
  const customerDropdownRef = useRef<HTMLDivElement>(null);
  const attemptsRef = useRef<Map<number, SaveBillAttempt>>(new Map());
  const [saving, setSaving] = useState(false);
  const [sendWhatsApp, setSendWhatsApp] = useState(true);
  const [selectedCustomer, setSelectedCustomer] = useState(() => ls('selectedCustomer'));
  const [customerSearchTerm, setCustomerSearchTerm] = useState(() => ls('customerSearchTerm'));
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [selectedParty, setSelectedParty] = useState(() => ls('selectedParty'));
  const [selectedProduct, setSelectedProduct] = useState(() => ls('selectedProduct'));
  const [basePrice, setBasePrice] = useState(() => ls('basePrice'));
  const [currentQuantity, setCurrentQuantity] = useState(() => ls('currentQuantity'));
  const [billItems, setBillItems] = useState<SaleLineItem[]>(() => {
    try { return JSON.parse(ls('billItems') || '[]'); } catch { return []; }
  });
  const [saleDate, setSaleDate] = useState(() => ls('saleDate') || istToday());
  const { data: purchaseVouchers = [] } = useQuery<any[]>({ queryKey: ["/api/purchase-vouchers"], staleTime: 0, refetchOnWindowFocus: true });

  useEffect(() => {
    const h = (e: MouseEvent) => { if (customerDropdownRef.current && !customerDropdownRef.current.contains(e.target as Node)) setShowCustomerDropdown(false); };
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h);
  }, []);
  useEffect(() => { localStorage.setItem(`combinedSales_${draftScope}_billItems`, JSON.stringify(billItems)); }, [billItems]);
  useEffect(() => { localStorage.setItem(`combinedSales_${draftScope}_saleDate`, saleDate); }, [saleDate]);
  useEffect(() => { localStorage.setItem(`combinedSales_${draftScope}_selectedCustomer`, selectedCustomer); }, [selectedCustomer]);
  useEffect(() => { localStorage.setItem(`combinedSales_${draftScope}_customerSearchTerm`, customerSearchTerm); }, [customerSearchTerm]);
  useEffect(() => { localStorage.setItem(`combinedSales_${draftScope}_selectedParty`, selectedParty); }, [selectedParty]);
  useEffect(() => { localStorage.setItem(`combinedSales_${draftScope}_selectedProduct`, selectedProduct); }, [selectedProduct]);
  useEffect(() => { localStorage.setItem(`combinedSales_${draftScope}_basePrice`, basePrice); }, [basePrice]);
  useEffect(() => { localStorage.setItem(`combinedSales_${draftScope}_currentQuantity`, currentQuantity); }, [currentQuantity]);

  const getCustomerDisplayName = (customer: any) => {
    const place = places.find(p => p.id === customer.placeId);
    return place ? `${customer.name} - ${place.tamilName}` : customer.name;
  };
  const activeVouchers = useMemo(() => purchaseVouchers.filter((v: any) => v.isActive === true), [purchaseVouchers]);
  const availableParties = useMemo(() => {
    if (!activeVouchers.length) return parties;
    const ids = Array.from(new Set(activeVouchers.map((v: any) => v.partyId)));
    const f = parties.filter(p => ids.includes(p.id));
    return f.length ? f : parties;
  }, [activeVouchers, parties]);
  const availableProducts = useMemo(() => {
    if (!selectedParty || !activeVouchers.length) return products;
    const ids = Array.from(new Set(activeVouchers.filter((v: any) => v.partyId === parseInt(selectedParty)).map((v: any) => v.productId)));
    const f = products.filter(p => ids.includes(p.id));
    return f.length ? f : products;
  }, [activeVouchers, products, selectedParty]);

  const filteredCustomers = customers.filter(c => {
    const q = customerSearchTerm.toLowerCase();
    return getCustomerDisplayName(c).toLowerCase().includes(q) || c.name.toLowerCase().includes(q) ||
      (c.englishName && c.englishName.toLowerCase().includes(q));
  });
  const billTotal = billItems.reduce((s, i) => s + i.total, 0);
  const selectedCustomerData = customers.find(c => c.id === parseInt(selectedCustomer || "0"));
  const selectedPartyData = parties.find(p => p.id === parseInt(selectedParty || "0"));

  const addItemToBill = () => {
    if (!selectedProduct || !currentQuantity || !basePrice || !selectedCustomer || !selectedParty) {
      toast({ title: t("Error", "பிழை"), description: t("Please fill all fields", "அனைத்து புலங்களையும் நிரப்பவும்"), variant: "destructive" });
      return;
    }
    const product = products.find(p => p.id === parseInt(selectedProduct));
    const customer = customers.find(c => c.id === parseInt(selectedCustomer));
    const party = parties.find(p => p.id === parseInt(selectedParty));
    if (!product || !customer || !party) return;
    const quantity = parseFloat(currentQuantity), price = parseFloat(basePrice);
    setBillItems([...billItems, {
      productId: product.id, productName: product.tamilName, quantity: currentQuantity, price: basePrice,
      total: quantity * price, customerId: customer.id, customerName: getCustomerDisplayName(customer),
      partyId: party.id, partyName: party.name, unit: (product as any).unit || "kg",
    }]);
    setSelectedCustomer(""); setCustomerSearchTerm("");
    toast({ title: t("Item Added", "பொருள் சேர்க்கப்பட்டது"), description: `${product.tamilName} - ${quantity}${(product as any).unit || "kg"} @ ₹${price}` });
  };

  const removeItemFromBill = (idx: number) => {
    setBillItems(billItems.filter((_, i) => i !== idx));
    toast({ title: t("Item Removed", "பொருள் அகற்றப்பட்டது"), description: t("Item has been removed from the bill", "பில்லிலிருந்து பொருள் அகற்றப்பட்டது") });
  };

  const saveBill = async () => {
    if (!billItems.length || saving) return;
    setSaving(true);
    try {
      const byCustomer = new Map<number, SaleLineItem[]>();
      billItems.forEach(i => byCustomer.set(i.customerId, [...(byCustomer.get(i.customerId) ?? []), i]));
      const billNos: string[] = []; let whatsAppErrors = 0;
      // ONE bill per customer even when items come from different
      // suppliers: each line keeps its own partyId, so stock lots and
      // supplier bills allocate per supplier underneath.
      for (const [customerId, items] of Array.from(byCustomer.entries())) {
        if (!attemptsRef.current.has(customerId)) attemptsRef.current.set(customerId, newSaveBillAttempt());
        const customer: any = customers.find(c => c.id === customerId);
        const res = await saveSaleBill({
          customerId, customerMobile: customer?.mobile ?? customer?.phone ?? null,
          partyId: items[0].partyId, date: saleDate,
          items: items.map((i: SaleLineItem) => ({ productId: i.productId, partyId: i.partyId, quantity: parseFloat(i.quantity), price: parseFloat(i.price), unit: i.unit })),
          sendWhatsApp, attempt: attemptsRef.current.get(customerId)!,
        });
        billNos.push(res.billNo);
        if (res.whatsAppError) whatsAppErrors++;
      }
      toast({
        title: t("Bills Saved", "பில்கள் சேமிக்கப்பட்டன"),
        description: t(`${billItems.length} items saved across ${byCustomer.size} customer bills: ${billNos.join(", ")}`,
          `${billItems.length} பொருட்கள் ${byCustomer.size} வாடிக்கையாளர் பில்களில் சேமிக்கப்பட்டன: ${billNos.join(", ")}`) +
          (whatsAppErrors ? t(` · WhatsApp failed for ${whatsAppErrors} (retry from Notifications)`, ` · ${whatsAppErrors} WhatsApp தோல்வி`) : ""),
      });
      ['billItems','saleDate','selectedCustomer','customerSearchTerm','selectedParty','selectedProduct','basePrice','currentQuantity']
        .forEach(k => localStorage.removeItem(`combinedSales_${draftScope}_${k}`));
      attemptsRef.current.clear();
      setBillItems([]); setSelectedCustomer(""); setCustomerSearchTerm(""); setSelectedParty("");
      setSelectedProduct(""); setBasePrice(""); setCurrentQuantity("");
      setSaleDate(istToday());
      queryClient.invalidateQueries({ queryKey: ["/api/sales"] });
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
    } catch (e) {
      toast({ title: t("Error", "பிழை"), description: t("Failed to save bill: ", "பில் சேமிக்க முடியவில்லை: ") + (e as Error).message, variant: "destructive" });
    } finally { setSaving(false); }
  };

  const generateBillHTML = (): string => {
    const pl = currentPrintLang();
    const pt = (en: string, ta: string) => (pl === "ta" ? ta : en);
    const shopName = pl === "ta" ? ((shop as any)?.tamilName || (shop as any)?.name || "") : ((shop as any)?.name || "");
    const logo = (shop as any)?.logoUrl ? `<img src="${esc((shop as any).logoUrl)}" style="max-height:56px;max-width:160px;object-fit:contain" alt="">` : "";
    const grouped = new Map<number, { customerName: string; items: SaleLineItem[] }>();
    billItems.forEach(i => { const g = grouped.get(i.customerId) ?? { customerName: i.customerName, items: [] }; g.items.push(i); grouped.set(i.customerId, g); });
    return `<!DOCTYPE html><html><head><title>Combined Sales Preview - ${saleDate}</title>
      <style>@font-face{font-family:'Noto Sans Tamil';src:url('/fonts/NotoSansTamil-Regular.ttf')}body{font-family:'Noto Sans Tamil','Noto Sans',sans-serif;margin:20px;font-size:12px}.header{text-align:center;border-bottom:2px solid #000;padding-bottom:10px;margin-bottom:15px}
      .customer-section{margin-bottom:20px;border:1px solid #ccc;padding:10px}.customer-header{font-weight:bold;background:#f0f0f0;padding:5px;margin-bottom:10px}
      .items-table{width:100%;border-collapse:collapse;margin-bottom:10px}.items-table th,.items-table td{border:1px solid #000;padding:5px;text-align:left}
      .items-table th{background:#f0f0f0}.customer-total{text-align:right;font-weight:bold;margin-top:10px}
      .grand-total{text-align:center;font-size:16px;font-weight:bold;margin-top:20px;padding:10px;border:2px solid #000}</style></head><body>
      <div class="header">${logo}${shopName ? `<div style="font-size:18px;font-weight:800">${esc(shopName)}</div>` : ""}<h2>${pt("Sales Allotment Entry","விற்பனை ஒதுக்கீடு நுழைவு")}</h2><p>${pt("Combined Sales Preview","மொத்த விற்பனை முன்னோட்டம்")}</p><p>${pt("Date","தேதி")}: ${esc(saleDate)}</p></div>
      ${Array.from(grouped.values()).map(g => `<div class="customer-section"><div class="customer-header">${pt("Customer","வாடிக்கையாளர்")}: ${esc(g.customerName)}</div>
        <table class="items-table"><thead><tr><th>${pt("Product","பொருள்")}</th><th>${pt("Supplier","சப்ளையர்")}</th><th>${pt("Qty","அளவு")}</th><th>${pt("Rate","விலை")} (₹)</th><th>${pt("Amount","தொகை")} (₹)</th></tr></thead>
        <tbody>${g.items.map((i: SaleLineItem) => `<tr><td>${esc(i.productName)}</td><td>${esc(i.partyName)}</td><td>${esc(i.quantity)}</td><td>₹${esc(i.price)}</td><td>${cleanINR(i.total)}</td></tr>`).join('')}</tbody></table>
        <div class="customer-total">${pt("Customer Total","வாடிக்கையாளர் மொத்தம்")}: ${cleanINR(g.items.reduce((s: number, i: SaleLineItem) => s + i.total, 0))}</div></div>`).join('')}
      <div class="grand-total">${pt("Grand Total","மொத்தம்")}: ${cleanINR(billTotal)} | ${pt("Total Items","மொத்த பொருட்கள்")}: ${billItems.length}</div>
      <div style="text-align:center;margin-top:20px;font-size:10px">${pt('Generated on','உருவாக்கிய நேரம்')} ${new Date().toLocaleString(pl === 'ta' ? 'ta-IN' : 'en-IN')}</div></body></html>`;
  };
  const previewBill = () => { openPrintDocument(generateBillHTML()); };
  const printBill = () => { openPrintDocument(generateBillHTML()); };

  return (
    <div className="min-h-full bg-yellow-50 p-2 pb-28 sm:p-4 lg:pb-4">
      <div className="bg-white border-2 border-gray-400 rounded-md p-3 sm:p-4 mb-3 sm:mb-4">
        <div className="flex items-center justify-between gap-2 mb-2 sm:mb-4">
          <h1 className="text-lg font-bold text-gray-800">{t("Sales Allotment Entry", "விற்பனை ஒதுக்கீடு நுழைவு")}</h1>
          <Button variant="outline" size="sm" onClick={() => window.history.back()} className="border-gray-400">×</Button>
        </div>
        <div className="mb-3 flex items-end gap-2 sm:mb-4 sm:justify-end">
          <div className="w-full sm:w-48">
            <Label className="mb-0.5 block text-xs font-medium">{t("Date", "தேதி")}</Label>
            <Input type="date" value={saleDate} onChange={(e) => setSaleDate(e.target.value)} className="h-11 min-h-[44px] rounded-md border-gray-400 px-2 py-1.5" />
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-2 gap-y-2.5 items-end">
          <div>
            <Label className="mb-0.5 block text-xs leading-tight">{t("Supplier", "சப்ளையர்")}</Label>
            <Select value={selectedParty} onValueChange={setSelectedParty}>
              <SelectTrigger className="h-11 min-h-[44px] rounded-md px-2 py-1.5 text-sm border-gray-400"><SelectValue placeholder={t("Supplier", "சப்ளையர்")} /></SelectTrigger>
              <SelectContent>{availableParties.map(p => <SelectItem key={p.id} value={p.id.toString()}>{p.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label className="mb-0.5 block text-xs leading-tight">{t("Product", "பொருள்")}</Label>
            <Select value={selectedProduct} onValueChange={setSelectedProduct}>
              <SelectTrigger className="h-11 min-h-[44px] rounded-md px-2 py-1.5 text-sm border-gray-400"><SelectValue placeholder={t("Product", "பொருள்")} /></SelectTrigger>
              <SelectContent>{availableProducts.map(p => <SelectItem key={p.id} value={p.id.toString()}>{p.tamilName}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label className="mb-0.5 block text-xs leading-tight">{t("Price", "விலை")}</Label>
            <Input type="number" step="0.01" value={basePrice} onChange={(e) => setBasePrice(e.target.value)} placeholder="0.00" className="h-11 min-h-[44px] rounded-md px-2 py-1.5 text-sm border-gray-400" />
          </div>
          <div className="relative" ref={customerDropdownRef}>
            <Label className="mb-0.5 block text-xs leading-tight">{t("Customer", "வாடிக்கையாளர்")}</Label>
            <Input type="text" value={customerSearchTerm}
              onChange={(e) => { setCustomerSearchTerm(e.target.value); setShowCustomerDropdown(e.target.value.length > 0); if (!e.target.value) setSelectedCustomer(""); }}
              onFocus={() => setShowCustomerDropdown(customerSearchTerm.length > 0)}
              placeholder={t("Customer", "வாடிக்கையாளர்")} className="h-11 min-h-[44px] rounded-md px-2 py-1.5 text-sm border-gray-400" />
            {showCustomerDropdown && filteredCustomers.length > 0 && (
              <div className="absolute z-50 w-full mt-1 bg-white border border-gray-400 rounded-md shadow-lg max-h-48 overflow-y-auto">
                {filteredCustomers.slice(0, 10).map(customer => {
                  const place = places.find(p => p.id === customer.placeId);
                  return (
                    <div key={customer.id}
                      onClick={() => { setSelectedCustomer(customer.id.toString()); setCustomerSearchTerm(getCustomerDisplayName(customer)); setShowCustomerDropdown(false); setCurrentQuantity(""); }}
                      className="px-3 py-2 hover:bg-blue-50 cursor-pointer text-sm border-b border-gray-100 last:border-b-0">
                      <div className="font-medium break-words">{customer.name}</div>
                      {place && <div className="text-xs text-blue-600 break-words">{place.tamilName}</div>}
                    </div>
                  );
                })}
              </div>
            )}
            {showCustomerDropdown && customerSearchTerm.length > 0 && filteredCustomers.length === 0 && (
              <div className="absolute z-50 w-full mt-1 bg-white border border-gray-400 rounded-md shadow-lg p-3 text-sm text-gray-500">
                {t("No customers found", "வாடிக்கையாளர்கள் கிடைக்கவில்லை")}
              </div>
            )}
          </div>
          <div>
            <Label className="mb-0.5 block text-xs leading-tight">{t("Qty", "அளவு")}</Label>
            <Input type="number" step="0.1" value={currentQuantity} onChange={(e) => setCurrentQuantity(e.target.value)} placeholder="0.0" className="h-11 min-h-[44px] rounded-md px-2 py-1.5 text-sm border-gray-400" />
          </div>
          <div>
            <Label className="mb-0.5 block text-xs leading-tight">{t("Amount", "தொகை")}</Label>
            <Input value={currentQuantity && basePrice ? cleanMoney(parseFloat(currentQuantity) * parseFloat(basePrice)) : "0"} readOnly className="h-11 min-h-[44px] rounded-md px-2 py-1.5 text-sm border-gray-400 bg-gray-100" />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 sm:mt-4 sm:justify-end">
          <PrintLanguageSelector compact />
          <label className="flex min-h-[44px] items-center gap-2 pr-1 text-sm text-gray-700 sm:mr-auto sm:text-xs">
            <input type="checkbox" checked={sendWhatsApp} onChange={(e) => setSendWhatsApp(e.target.checked)} className="h-5 w-5 shrink-0" />
            WhatsApp
          </label>
          <Button size="sm" onClick={addItemToBill}
            disabled={!selectedProduct || !currentQuantity || !basePrice || !selectedCustomer || !selectedParty}
            className="h-11 min-h-[44px] min-w-0 flex-1 basis-0 gap-1 whitespace-normal px-0.5 text-[11px] leading-tight sm:flex-none sm:text-xs bg-pink-200 text-black border border-gray-400 hover:bg-pink-300">{t("Add", "சேர்")}</Button>
          {billItems.length > 0 && (<>
            <Button size="sm" onClick={previewBill} className="h-11 min-h-[44px] min-w-0 flex-1 basis-0 gap-1 whitespace-normal px-0.5 text-[11px] leading-tight sm:flex-none sm:text-xs bg-blue-200 text-black border border-gray-400 hover:bg-blue-300">{t("Preview", "முன்னோட்டம்")}</Button>
            <Button size="sm" onClick={printBill} className="h-11 min-h-[44px] min-w-0 flex-1 basis-0 gap-1 whitespace-normal px-0.5 text-[11px] leading-tight sm:flex-none sm:text-xs bg-orange-200 text-black border border-gray-400 hover:bg-orange-300">{t("Print", "அச்சிடு")}</Button>
          </>)}
          <Button size="sm" onClick={saveBill} disabled={billItems.length === 0 || saving}
            className="h-11 min-h-[44px] min-w-0 flex-[1.3] basis-0 gap-1 whitespace-normal px-0.5 text-[11px] leading-tight sm:flex-none sm:text-xs bg-green-200 text-black border border-gray-400 hover:bg-green-300">
            {saving ? t("Saving...", "சேமிக்கிறது...") : t("Final Submit", "இறுதி சமர்ப்பணம்")}
          </Button>
        </div>
      </div>
      <div className="overflow-hidden rounded-md border-2 border-gray-400 bg-white">
        <div className="max-h-96 overflow-y-auto">
          <table className="w-full table-fixed border-collapse text-[10px] leading-tight tracking-tight sm:tracking-normal sm:text-sm">
            <colgroup><col className="w-[13%]"/><col className="w-[16%]"/><col className="w-[12%]"/><col className="w-[24%]"/><col className="w-[11%]"/><col className="w-[16%]"/><col className="w-[8%]"/></colgroup>
            <thead className="sticky top-0 bg-gray-200"><tr className="border-b border-gray-400 text-left font-medium">
              <th className="break-words px-1 py-2 sm:px-2"><span className="sm:hidden">Supp.</span><span className="hidden sm:inline">{t("Supplier", "சப்ளையர்")}</span></th><th className="break-words px-1 py-2 sm:px-2"><span className="sm:hidden">Prod.</span><span className="hidden sm:inline">{t("Product", "பொருள்")}</span></th><th className="break-words px-1 py-2 text-right sm:px-2"><span className="sm:hidden">Rate</span><span className="hidden sm:inline">{t("Price", "விலை")}</span></th><th className="break-words px-1 py-2 sm:px-2"><span className="sm:hidden">Cust.</span><span className="hidden sm:inline">{t("Customer", "வாடிக்கையாளர்")}</span></th><th className="break-words px-1 py-2 text-right sm:px-2">{t("Qty", "அளவு")}</th><th className="break-words px-1 py-2 text-right sm:px-2"><span className="sm:hidden">Amt</span><span className="hidden sm:inline">{t("Amount", "தொகை")}</span></th><th className="px-0.5 py-2 text-center"><span className="sr-only">{t("Action", "செயல்")}</span>×</th>
            </tr></thead>
            <tbody>
            {billItems.length === 0 ? (
              <tr><td colSpan={7} className="p-8 text-center text-sm text-gray-500">{t("No items added", "பொருட்கள் சேர்க்கப்படவில்லை")}</td></tr>
            ) : billItems.map((item, index) => { const [cname, ...placeParts] = item.customerName.split(" - "); const place = placeParts.join(" - "); return (
              <tr key={index} className={`border-b border-gray-200 align-top hover:bg-gray-50 ${index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}`}>
                <td className="px-1 py-2 sm:px-2">
                  <select aria-label={t("Supplier", "சப்ளையர்")} value={item.partyId}
                    className="h-9 w-full min-w-0 rounded border border-gray-300 bg-white px-1 text-[11px] sm:text-sm"
                    onChange={(e) => {
                      const party = parties.find((p) => p.id === parseInt(e.target.value));
                      if (party) setBillItems(billItems.map((it, i) => i === index ? { ...it, partyId: party.id, partyName: party.name } : it));
                    }}>
                    {parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </td>
                <td className="break-words px-1 py-2 font-medium sm:px-2">{item.productName}</td>
                <td className="break-all px-1 py-2 text-right tabular-nums sm:px-2">₹{item.price}</td>
                <td className="break-words px-1 py-2 sm:px-2"><span className="font-medium">{cname}</span>{place && <span className="block text-[10px] text-blue-700 sm:text-xs">{place}</span>}</td>
                <td className="break-words px-1 py-2 text-right tabular-nums sm:px-2">{item.quantity} {(item as any).unit || "kg"}</td>
                <td className="whitespace-nowrap px-0.5 py-2 text-right font-medium tabular-nums sm:px-2">{cleanINR(item.total)}</td>
                <td className="px-0.5 py-1.5 text-center"><Button size="sm" aria-label={t("Delete item", "பொருள் அழி")} onClick={() => removeItemFromBill(index)} className="h-8 min-h-[32px] w-6 min-w-0 border border-gray-400 bg-red-200 p-0 text-base leading-none text-black hover:bg-red-300" title={t("Delete item", "பொருள் அழி")}>×</Button></td>
              </tr>); })}
            </tbody>
          </table>
        </div>
        {billItems.length > 0 && (
          <div className="border-t-2 border-gray-400 bg-gray-100 p-3">
            <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
              <div className="text-sm leading-relaxed">
                <span className="font-medium">{t("Customer", "வாடிக்கையாளர்")}:</span> {selectedCustomerData ? getCustomerDisplayName(selectedCustomerData) : ""}
                <span className="ml-3 font-medium">{t("Party", "கட்சி")}:</span> {selectedPartyData?.name}
                <span className="ml-3 font-medium">{t("Items", "பொருட்கள்")}:</span> {billItems.length}
              </div>
              <div className="text-lg font-bold tabular-nums text-blue-700">{t("Total", "மொத்தம்")}: {cleanINR(billTotal)}</div>
            </div>
          </div>
        )}
      </div>
      {billItems.length > 0 && (
        <div className="mt-2 p-2 bg-blue-100 border border-blue-400 rounded text-sm text-blue-700">
          {t("Bill ready with ${count} items for multiple customers", "பல வாடிக்கையாளர்களுக்கு ${count} பொருட்களுடன் பில் தயார்").replace('${count}', billItems.length.toString())}
        </div>
      )}
    </div>
  );
}
