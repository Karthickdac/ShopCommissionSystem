import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { queryClient } from "@/lib/queryClient";
import { useSaleMasters } from "@/components/sale-entry-common";
import { saveSaleBill, newSaveBillAttempt, type SaveBillAttempt } from "@/lib/save-sale-bill";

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
const ls = (k: string) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };

export default function BulkSalePage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const { customers, products, parties, places } = useSaleMasters();
  const customerDropdownRef = useRef<HTMLDivElement>(null);
  const attemptsRef = useRef<Map<number, SaveBillAttempt>>(new Map());
  const [saving, setSaving] = useState(false);
  const [sendWhatsApp, setSendWhatsApp] = useState(true);
  const [selectedCustomer, setSelectedCustomer] = useState(() => ls('combinedSales_selectedCustomer'));
  const [customerSearchTerm, setCustomerSearchTerm] = useState(() => ls('combinedSales_customerSearchTerm'));
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [selectedParty, setSelectedParty] = useState(() => ls('combinedSales_selectedParty'));
  const [selectedProduct, setSelectedProduct] = useState(() => ls('combinedSales_selectedProduct'));
  const [basePrice, setBasePrice] = useState(() => ls('combinedSales_basePrice'));
  const [currentQuantity, setCurrentQuantity] = useState(() => ls('combinedSales_currentQuantity'));
  const [billItems, setBillItems] = useState<SaleLineItem[]>(() => {
    try { return JSON.parse(ls('combinedSales_billItems') || '[]'); } catch { return []; }
  });
  const [saleDate, setSaleDate] = useState(() => ls('combinedSales_saleDate') || new Date().toISOString().split('T')[0]);
  const { data: purchaseVouchers = [] } = useQuery<any[]>({ queryKey: ["/api/purchase-vouchers"], staleTime: 0, refetchOnWindowFocus: true });

  useEffect(() => {
    const h = (e: MouseEvent) => { if (customerDropdownRef.current && !customerDropdownRef.current.contains(e.target as Node)) setShowCustomerDropdown(false); };
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h);
  }, []);
  useEffect(() => { localStorage.setItem('combinedSales_billItems', JSON.stringify(billItems)); }, [billItems]);
  useEffect(() => { localStorage.setItem('combinedSales_saleDate', saleDate); }, [saleDate]);
  useEffect(() => { localStorage.setItem('combinedSales_selectedCustomer', selectedCustomer); }, [selectedCustomer]);
  useEffect(() => { localStorage.setItem('combinedSales_customerSearchTerm', customerSearchTerm); }, [customerSearchTerm]);
  useEffect(() => { localStorage.setItem('combinedSales_selectedParty', selectedParty); }, [selectedParty]);
  useEffect(() => { localStorage.setItem('combinedSales_selectedProduct', selectedProduct); }, [selectedProduct]);
  useEffect(() => { localStorage.setItem('combinedSales_basePrice', basePrice); }, [basePrice]);
  useEffect(() => { localStorage.setItem('combinedSales_currentQuantity', currentQuantity); }, [currentQuantity]);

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
      for (const [customerId, items] of Array.from(byCustomer.entries())) {
        const byParty = new Map<number, SaleLineItem[]>();
        items.forEach(i => byParty.set(i.partyId, [...(byParty.get(i.partyId) ?? []), i]));
        for (const [partyId, partyItems] of Array.from(byParty.entries())) {
          const key = customerId * 100000 + partyId;
          if (!attemptsRef.current.has(key)) attemptsRef.current.set(key, newSaveBillAttempt());
          const customer: any = customers.find(c => c.id === customerId);
          const res = await saveSaleBill({
            customerId, customerMobile: customer?.mobile ?? customer?.phone ?? null,
            partyId, date: saleDate,
            items: partyItems.map((i: SaleLineItem) => ({ productId: i.productId, quantity: parseFloat(i.quantity), price: parseFloat(i.price), unit: i.unit })),
            sendWhatsApp, attempt: attemptsRef.current.get(key)!,
          });
          billNos.push(res.billNo);
          if (res.whatsAppError) whatsAppErrors++;
        }
      }
      toast({
        title: t("Bills Saved", "பில்கள் சேமிக்கப்பட்டன"),
        description: t(`${billItems.length} items saved across ${byCustomer.size} customer bills: ${billNos.join(", ")}`,
          `${billItems.length} பொருட்கள் ${byCustomer.size} வாடிக்கையாளர் பில்களில் சேமிக்கப்பட்டன: ${billNos.join(", ")}`) +
          (whatsAppErrors ? t(` · WhatsApp failed for ${whatsAppErrors} (retry from Notifications)`, ` · ${whatsAppErrors} WhatsApp தோல்வி`) : ""),
      });
      ['combinedSales_billItems','combinedSales_saleDate','combinedSales_selectedCustomer','combinedSales_customerSearchTerm','combinedSales_selectedParty','combinedSales_selectedProduct','combinedSales_basePrice','combinedSales_currentQuantity']
        .forEach(k => localStorage.removeItem(k));
      attemptsRef.current.clear();
      setBillItems([]); setSelectedCustomer(""); setCustomerSearchTerm(""); setSelectedParty("");
      setSelectedProduct(""); setBasePrice(""); setCurrentQuantity("");
      setSaleDate(new Date().toISOString().split('T')[0]);
      queryClient.invalidateQueries({ queryKey: ["/api/sales"] });
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
    } catch (e) {
      toast({ title: t("Error", "பிழை"), description: t("Failed to save bill: ", "பில் சேமிக்க முடியவில்லை: ") + (e as Error).message, variant: "destructive" });
    } finally { setSaving(false); }
  };

  const generateBillHTML = (): string => {
    const grouped = new Map<number, { customerName: string; items: SaleLineItem[] }>();
    billItems.forEach(i => { const g = grouped.get(i.customerId) ?? { customerName: i.customerName, items: [] }; g.items.push(i); grouped.set(i.customerId, g); });
    return `<!DOCTYPE html><html><head><title>Combined Sales Preview - ${saleDate}</title>
      <style>body{font-family:Arial,sans-serif;margin:20px;font-size:12px}.header{text-align:center;border-bottom:2px solid #000;padding-bottom:10px;margin-bottom:15px}
      .customer-section{margin-bottom:20px;border:1px solid #ccc;padding:10px}.customer-header{font-weight:bold;background:#f0f0f0;padding:5px;margin-bottom:10px}
      .items-table{width:100%;border-collapse:collapse;margin-bottom:10px}.items-table th,.items-table td{border:1px solid #000;padding:5px;text-align:left}
      .items-table th{background:#f0f0f0}.customer-total{text-align:right;font-weight:bold;margin-top:10px}
      .grand-total{text-align:center;font-size:16px;font-weight:bold;margin-top:20px;padding:10px;border:2px solid #000}</style></head><body>
      <div class="header"><h2>Sales Allotment Entry</h2><p>Combined Sales Preview</p><p>Date: ${new Date(saleDate).toLocaleDateString()}</p></div>
      ${Array.from(grouped.values()).map(g => `<div class="customer-section"><div class="customer-header">Customer: ${g.customerName}</div>
        <table class="items-table"><thead><tr><th>Product</th><th>Supplier</th><th>Qty</th><th>Rate (₹)</th><th>Amount (₹)</th></tr></thead>
        <tbody>${g.items.map((i: SaleLineItem) => `<tr><td>${i.productName}</td><td>${i.partyName}</td><td>${i.quantity}</td><td>₹${i.price}</td><td>₹${i.total.toFixed(2)}</td></tr>`).join('')}</tbody></table>
        <div class="customer-total">Customer Total: ₹${g.items.reduce((s: number, i: SaleLineItem) => s + i.total, 0).toFixed(2)}</div></div>`).join('')}
      <div class="grand-total">Grand Total: ₹${billTotal.toFixed(2)} | Total Items: ${billItems.length}</div>
      <div style="text-align:center;margin-top:20px;font-size:10px">Generated on ${new Date().toLocaleString()}</div></body></html>`;
  };
  const previewBill = () => { const w = window.open('', '_blank'); if (w) { w.document.write(generateBillHTML()); w.document.close(); } };
  const printBill = () => { const w = window.open('', '_blank'); if (w) { w.document.write(generateBillHTML()); w.document.close(); w.print(); } };

  return (
    <div className="h-full bg-yellow-50 p-4">
      <div className="bg-white border-2 border-gray-400 rounded-md p-4 mb-4">
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-lg font-bold text-gray-800">{t("Sales Allotment Entry", "விற்பனை ஒதுக்கீடு நுழைவு")}</h1>
          <Button variant="outline" size="sm" onClick={() => window.history.back()} className="border-gray-400">×</Button>
        </div>
        <div className="flex justify-end mb-4">
          <div className="w-48">
            <Label className="text-sm font-medium">{t("Date", "தேதி")}</Label>
            <Input type="date" value={saleDate} onChange={(e) => setSaleDate(e.target.value)} className="border-gray-400" />
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 items-end">
          <div>
            <Label className="text-xs">{t("Supplier", "சப்ளையர்")}</Label>
            <Select value={selectedParty} onValueChange={setSelectedParty}>
              <SelectTrigger className="h-8 text-sm border-gray-400"><SelectValue placeholder={t("Supplier", "சப்ளையர்")} /></SelectTrigger>
              <SelectContent>{availableParties.map(p => <SelectItem key={p.id} value={p.id.toString()}>{p.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">{t("Product", "பொருள்")}</Label>
            <Select value={selectedProduct} onValueChange={setSelectedProduct}>
              <SelectTrigger className="h-8 text-sm border-gray-400"><SelectValue placeholder={t("Product", "பொருள்")} /></SelectTrigger>
              <SelectContent>{availableProducts.map(p => <SelectItem key={p.id} value={p.id.toString()}>{p.tamilName}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">{t("Price", "விலை")}</Label>
            <Input type="number" step="0.01" value={basePrice} onChange={(e) => setBasePrice(e.target.value)} placeholder="0.00" className="h-8 text-sm border-gray-400" />
          </div>
          <div className="relative" ref={customerDropdownRef}>
            <Label className="text-xs">{t("Customer", "வாடிக்கையாளர்")}</Label>
            <Input type="text" value={customerSearchTerm}
              onChange={(e) => { setCustomerSearchTerm(e.target.value); setShowCustomerDropdown(e.target.value.length > 0); if (!e.target.value) setSelectedCustomer(""); }}
              onFocus={() => setShowCustomerDropdown(customerSearchTerm.length > 0)}
              placeholder={t("Customer", "வாடிக்கையாளர்")} className="h-8 text-sm border-gray-400" />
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
            <Label className="text-xs">{t("Qty", "அளவு")}</Label>
            <Input type="number" step="0.1" value={currentQuantity} onChange={(e) => setCurrentQuantity(e.target.value)} placeholder="0.0" className="h-8 text-sm border-gray-400" />
          </div>
          <div>
            <Label className="text-xs">{t("Amount", "தொகை")}</Label>
            <Input value={currentQuantity && basePrice ? (parseFloat(currentQuantity) * parseFloat(basePrice)).toFixed(2) : "0.00"} readOnly className="h-8 text-sm border-gray-400 bg-gray-100" />
          </div>
        </div>
        <div className="flex flex-wrap gap-2 mt-4 justify-end items-center">
          <label className="mr-auto flex items-center gap-2 text-xs text-gray-700">
            <input type="checkbox" checked={sendWhatsApp} onChange={(e) => setSendWhatsApp(e.target.checked)} className="h-4 w-4" />
            WhatsApp
          </label>
          <Button size="sm" onClick={addItemToBill}
            disabled={!selectedProduct || !currentQuantity || !basePrice || !selectedCustomer || !selectedParty}
            className="h-8 text-xs bg-pink-200 text-black border border-gray-400 hover:bg-pink-300">{t("Add", "சேர்")}</Button>
          {billItems.length > 0 && (<>
            <Button size="sm" onClick={previewBill} className="h-8 text-xs bg-blue-200 text-black border border-gray-400 hover:bg-blue-300">{t("Preview", "முன்னோட்டம்")}</Button>
            <Button size="sm" onClick={printBill} className="h-8 text-xs bg-orange-200 text-black border border-gray-400 hover:bg-orange-300">{t("Print", "அச்சிடு")}</Button>
          </>)}
          <Button size="sm" onClick={saveBill} disabled={billItems.length === 0 || saving}
            className="h-8 text-xs bg-green-200 text-black border border-gray-400 hover:bg-green-300">
            {saving ? t("Saving...", "சேமிக்கிறது...") : t("Final Submit", "இறுதி சமர்ப்பணம்")}
          </Button>
        </div>
      </div>
      <div className="bg-white border-2 border-gray-400 rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <div className="bg-gray-200 border-b border-gray-400 p-2 min-w-[600px]">
            <div className="grid grid-cols-7 gap-2 text-xs font-medium">
              <div>{t("Supplier", "சப்ளையர்")}</div><div>{t("Product", "பொருள்")}</div><div>{t("Price", "விலை")}</div>
              <div>{t("Customer", "வாடிக்கையாளர்")}</div><div>{t("Qty", "அளவு")}</div><div>{t("Amount", "தொகை")}</div><div>{t("Action", "செயல்")}</div>
            </div>
          </div>
          <div className="max-h-96 overflow-y-auto min-w-[600px]">
            {billItems.length === 0 ? (
              <div className="p-8 text-center text-gray-500">{t("No items added", "பொருட்கள் சேர்க்கப்படவில்லை")}</div>
            ) : billItems.map((item, index) => (
              <div key={index} className={`grid grid-cols-7 gap-2 p-2 text-sm border-b border-gray-200 hover:bg-gray-50 ${index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}`}>
                <div className="font-medium">{item.partyName}</div>
                <div className="font-medium">{item.productName}</div>
                <div>₹{item.price}</div>
                <div>{item.customerName}</div>
                <div>{item.quantity} {(item as any).unit || "kg"}</div>
                <div className="font-medium">₹{item.total.toFixed(2)}</div>
                <div>
                  <Button size="sm" onClick={() => removeItemFromBill(index)}
                    className="h-6 w-6 text-xs bg-red-200 text-black border border-gray-400 hover:bg-red-300 p-0"
                    title={t("Delete item", "பொருள் அழி")}>×</Button>
                </div>
              </div>
            ))}
          </div>
        </div>
        {billItems.length > 0 && (
          <div className="bg-gray-100 border-t-2 border-gray-400 p-3">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <div className="text-sm">
                <span className="font-medium">{t("Customer", "வாடிக்கையாளர்")}:</span> {selectedCustomerData ? getCustomerDisplayName(selectedCustomerData) : ""}
                <span className="ml-4 font-medium">{t("Party", "கட்சி")}:</span> {selectedPartyData?.name}
                <span className="ml-4 font-medium">{t("Items", "பொருட்கள்")}:</span> {billItems.length}
              </div>
              <div className="text-lg font-bold text-blue-700">{t("Total", "மொத்தம்")}: ₹{billTotal.toFixed(2)}</div>
            </div>
          </div>
        )}
      </div>
      {billItems.length > 0 && (
        <div className="mt-2 p-2 bg-blue-100 border border-blue-400 rounded text-sm text-blue-700">
          📋 {t("Bill ready with ${count} items for multiple customers", "பல வாடிக்கையாளர்களுக்கு ${count} பொருட்களுடன் பில் தயார்").replace('${count}', billItems.length.toString())}
        </div>
      )}
    </div>
  );
}
