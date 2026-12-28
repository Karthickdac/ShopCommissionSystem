import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, Copy, Link2, Loader2, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { useLanguage } from "@/lib/language-context";
import { useToast } from "@/hooks/use-toast";
import { apiJson, queryClient } from "@/lib/queryClient";
import { formatPaise } from "@/types/api";

export default function PaymentLinksPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const data = useQuery({ queryKey: ["/api/payment-links"], queryFn: () => apiJson<any>("GET", "/api/payment-links") });
  const customers = useQuery({ queryKey: ["/api/customers"], queryFn: () => apiJson<any[]>("GET", "/api/customers") });
  const [form, setForm] = useState<any>(null);
  const [customerId, setCustomerId] = useState("");
  const [provider, setProvider] = useState<"upi" | "razorpay">("upi");
  useEffect(() => {
    if (data.data?.settings && !form) {
      const s = data.data.settings;
      setForm({ ...s, minAmountRupees: (s.minAmountPaise ?? 10000) / 100, razorpayKeySecret: "", razorpayWebhookSecret: "" });
    }
  }, [data.data, form]);
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["/api/payment-links"] });
  const save = useMutation({
    mutationFn: () => apiJson("PUT", "/api/payment-links/settings", form),
    onSuccess: () => { invalidate(); toast({ title: t("Payment settings saved", "கட்டண அமைப்புகள் சேமிக்கப்பட்டன") }); },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });
  const create = useMutation({
    mutationFn: () => apiJson<any>("POST", "/api/payment-links", { customerId: Number(customerId), provider }),
    onSuccess: (link) => { invalidate(); toast({ title: t("Payment link ready", "கட்டண இணைப்பு தயார்"), description: link.payUrl }); },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });
  const act = useMutation({
    mutationFn: ({ url, body }: any) => apiJson("POST", url, body ?? {}),
    onSuccess: () => { invalidate(); toast({ title: t("Done", "முடிந்தது") }); },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });
  const pending = (data.data?.payments ?? []).filter((p: any) => p.status === "pending_verification");
  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));
  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-6">
      <div>
        <h1 className="ent-page-title">{t("Payment Links", "கட்டண இணைப்புகள்")}</h1>
        <p className="ent-page-subtitle">{t(
          "Free UPI (₹0 fee) is the default. Razorpay is optional with your own keys (~2% fee). Money goes to your shop account, never the platform. Customers can pay any part amount.",
          "இலவச UPI (₹0 கட்டணம்) முதன்மையானது. Razorpay உங்கள் சொந்த keys உடன் விருப்பம் (~2% கட்டணம்). பணம் உங்கள் கடை கணக்கிற்கே செல்லும். வாடிக்கையாளர் எந்த பகுதி தொகையும் செலுத்தலாம்.")}</p>
      </div>

      {pending.length > 0 && (
        <Card className="border-amber-300">
          <CardHeader><CardTitle className="text-base">{t("Pending UPI verification", "UPI சரிபார்ப்பு நிலுவையில்")} ({pending.length})</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {pending.map((p: any) => (
              <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-xl border p-3">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{p.customerName} · {formatPaise(p.amountPaise)}</div>
                  <div className="text-sm text-muted-foreground">UTR {p.utr} · {p.ageHours}h {t("ago", "முன்பு")}</div>
                </div>
                <Button className="touch-48 bg-teal-600 text-white hover:bg-teal-700"
                  onClick={() => act.mutate({ url: `/api/payment-links/payments/${p.id}/approve` })}>
                  <Check className="mr-1 h-4 w-4" />{t("Approve", "அங்கீகரி")}
                </Button>
                <Button variant="outline" className="touch-48"
                  onClick={() => act.mutate({ url: `/api/payment-links/payments/${p.id}/reject` })}>
                  <X className="mr-1 h-4 w-4" />{t("Reject", "நிராகரி")}
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">{t("Settings", "அமைப்புகள்")}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {!form ? <Loader2 className="h-5 w-5 animate-spin" /> : <>
              <label className="flex items-center justify-between gap-3 font-medium">
                {t("Free UPI enabled (₹0 fee)", "இலவச UPI இயக்கு (₹0 கட்டணம்)")}
                <Switch checked={form.upiEnabled} onCheckedChange={(v) => set("upiEnabled", v)} />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5"><Label>{t("Shop UPI ID", "கடை UPI ID")}</Label>
                  <Input value={form.upiId} onChange={(e) => set("upiId", e.target.value)} placeholder="shop@okhdfcbank" /></div>
                <div className="space-y-1.5"><Label>{t("Payee name", "பெறுபவர் பெயர்")}</Label>
                  <Input value={form.payeeName} onChange={(e) => set("payeeName", e.target.value)} /></div>
              </div>
              <label className="flex items-center justify-between gap-3 font-medium">
                {t("Razorpay links (own keys, ~2% fee)", "Razorpay இணைப்புகள் (சொந்த keys, ~2% கட்டணம்)")}
                <Switch checked={form.razorpayEnabled} onCheckedChange={(v) => set("razorpayEnabled", v)} />
              </label>
              {form.razorpayTestMode && <Badge className="bg-amber-100 text-amber-800">{t("Razorpay TEST mode — no real money", "Razorpay சோதனை — உண்மையான பணம் இல்லை")}</Badge>}
              <div className="space-y-3">
                <div className="space-y-1.5"><Label>Razorpay Key ID</Label>
                  <Input value={form.razorpayKeyId} onChange={(e) => set("razorpayKeyId", e.target.value)} placeholder="rzp_test_… / rzp_live_…" /></div>
                <div className="space-y-1.5"><Label>{t("Key secret (stored encrypted)", "Key secret (மறைகுறியாக்கி சேமிக்கப்படும்)")}</Label>
                  <Input type="password" value={form.razorpayKeySecret} onChange={(e) => set("razorpayKeySecret", e.target.value)}
                    placeholder={form.razorpayConfigured ? "•••••••• (saved)" : ""} /></div>
                <div className="space-y-1.5"><Label>{t("Webhook secret (stored encrypted)", "Webhook secret")}</Label>
                  <Input type="password" value={form.razorpayWebhookSecret} onChange={(e) => set("razorpayWebhookSecret", e.target.value)} /></div>
                <p className="break-all text-xs text-muted-foreground">
                  {t("Webhook URL for Razorpay dashboard", "Razorpay dashboard webhook URL")}: {form.webhookUrl}
                </p>
                <p className="text-xs text-muted-foreground">{t(
                  "GST is not required to open a Razorpay account as an individual; Razorpay may ask for PAN/bank KYC.",
                  "தனிநபராக Razorpay கணக்கு திறக்க GST தேவையில்லை; PAN/வங்கி KYC கேட்கலாம்.")}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5"><Label>{t("Minimum part payment ₹", "குறைந்தபட்ச பகுதி கட்டணம் ₹")}</Label>
                  <Input type="number" min={1} value={form.minAmountRupees} onChange={(e) => set("minAmountRupees", e.target.value)} /></div>
                <div className="space-y-1.5"><Label>{t("Link expiry (days)", "இணைப்பு காலாவதி (நாட்கள்)")}</Label>
                  <Input type="number" min={1} max={90} value={form.expiryDays} onChange={(e) => set("expiryDays", e.target.value)} /></div>
              </div>
              <label className="flex items-center justify-between gap-3 text-sm font-medium">
                {t("Unique-paise amount suggestion (easy bank matching)", "தனித்துவ பைசா தொகை பரிந்துரை")}
                <Switch checked={form.uniquePaise} onCheckedChange={(v) => set("uniquePaise", v)} />
              </label>
              <Button className="touch-48 w-full bg-teal-600 text-white hover:bg-teal-700" disabled={save.isPending} onClick={() => save.mutate()}>
                {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t("Save settings", "அமைப்புகளைச் சேமி")}
              </Button>
            </>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">{t("Create link for customer", "வாடிக்கையாளருக்கு இணைப்பு உருவாக்கு")}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5"><Label>{t("Customer", "வாடிக்கையாளர்")}</Label>
              <select className="h-11 w-full rounded-xl border bg-white px-3" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                <option value="">{t("Select customer", "வாடிக்கையாளரைத் தேர்ந்தெடு")}</option>
                {(customers.data ?? []).map((c: any) => (
                  <option key={c.id} value={c.id}>{c.englishName || c.name} — {formatPaise(Math.round(Number(c.currentBalance || 0) * 100))}</option>
                ))}
              </select></div>
            <div className="grid grid-cols-2 gap-2">
              {(["upi", "razorpay"] as const).map((p) => (
                <Button key={p} variant={provider === p ? "default" : "outline"} className="touch-48"
                  onClick={() => setProvider(p)}>
                  {p === "upi" ? t("Free UPI", "இலவச UPI") : "Razorpay"}
                </Button>
              ))}
            </div>
            <Button className="touch-48 w-full bg-teal-600 text-white hover:bg-teal-700"
              disabled={!customerId || create.isPending} onClick={() => create.mutate()}>
              <Link2 className="mr-2 h-4 w-4" />{t("Create / reuse link", "இணைப்பு உருவாக்கு")}
            </Button>
            <p className="text-sm text-muted-foreground">{t(
              "WhatsApp bills and reminders automatically include this link when enabled.",
              "இயக்கப்பட்டால் WhatsApp பில்கள் மற்றும் நினைவூட்டல்களில் இந்த இணைப்பு தானாகச் சேரும்.")}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">{t("Links", "இணைப்புகள்")}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {(data.data?.links ?? []).length === 0 && (
            <p className="text-sm text-muted-foreground">{t("No payment links yet.", "இன்னும் கட்டண இணைப்புகள் இல்லை.")}</p>)}
          {(data.data?.links ?? []).map((l: any) => (
            <div key={l.id} className="flex flex-wrap items-center gap-3 rounded-xl border p-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 font-semibold">
                  {l.customerName}
                  <Badge variant="outline">{l.provider === "upi" ? "Free UPI" : "Razorpay"}</Badge>
                  <Badge variant="outline">{l.expired ? "expired" : l.status}</Badge>
                  {l.testMode && <Badge className="bg-amber-100 text-amber-800">TEST</Badge>}
                </div>
                <div className="text-sm text-muted-foreground">
                  {l.reference} · {t("Due", "செலுத்த வேண்டியது")} {formatPaise(l.amountDuePaise)} · {t("Paid", "செலுத்தியது")} {formatPaise(l.paidPaise)} · {t("Remaining", "மீதி")} {formatPaise(l.remainingPaise)}
                </div>
              </div>
              <Button variant="outline" size="sm" className="touch-48" onClick={() => { navigator.clipboard?.writeText(l.payUrl); toast({ title: t("Link copied", "இணைப்பு நகலெடுக்கப்பட்டது") }); }}>
                <Copy className="mr-1 h-4 w-4" />{t("Copy", "நகல்")}
              </Button>
              <Button variant="outline" size="sm" className="touch-48" onClick={() => {
                if (l.testMode && !window.confirm(t("This is a TEST link. Send on WhatsApp anyway?", "இது சோதனை இணைப்பு. WhatsApp-இல் அனுப்பவா?"))) return;
                act.mutate({ url: `/api/payment-links/${l.id}/resend`, body: { confirmTest: true } });
              }}>
                <Send className="mr-1 h-4 w-4" />WhatsApp
              </Button>
              {["active", "partial"].includes(l.status) && (
                <Button variant="outline" size="sm" className="touch-48"
                  onClick={() => act.mutate({ url: `/api/payment-links/${l.id}/cancel` })}>
                  {t("Cancel", "ரத்து")}
                </Button>)}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
