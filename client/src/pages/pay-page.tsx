import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import QRCode from "qrcode";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { formatPaise } from "@/types/api";

export default function PayPage({ token }: { token: string }) {
  const q = useQuery({
    queryKey: ["/api/pay", token],
    queryFn: async () => {
      const res = await fetch(`/api/pay/${encodeURIComponent(token)}`);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || "Payment link not found");
      return body;
    },
    retry: false,
  });
  const [amount, setAmount] = useState("");
  const [utr, setUtr] = useState("");
  const [qr, setQr] = useState("");
  const d = q.data;
  useEffect(() => {
    if (d?.upi?.uri) {
      const uri = amount && Number(amount) > 0
        ? `${d.upi.uri}&am=${Number(amount).toFixed(2)}` : d.upi.uri;
      QRCode.toDataURL(uri, { width: 260, margin: 1 }).then(setQr).catch(() => setQr(""));
    }
  }, [d?.upi?.uri, amount]);
  const claim = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/pay/${encodeURIComponent(token)}/claim`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountRupees: Number(amount), utr }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || "Could not submit");
      return body;
    },
  });
  if (q.isLoading) return <div className="ent-loading min-h-[60vh]"><Loader2 className="h-6 w-6 animate-spin" />Loading…</div>;
  if (q.isError || !d) return (
    <div className="mx-auto max-w-md p-6 text-center">
      <h1 className="text-xl font-bold">SandhaiBook</h1>
      <p className="mt-3 text-muted-foreground">{(q.error as Error)?.message || "Payment link not found"}</p>
    </div>
  );
  const closed = ["paid", "expired", "cancelled"].includes(d.status) || d.balancePaise <= 0;
  return (
    <div className="mx-auto w-full max-w-md space-y-4 p-4 py-8">
      <div className="text-center">
        {d.shopLogoUrl ? <img src={d.shopLogoUrl} alt="" className="mx-auto mb-2 max-h-20 max-w-[180px] object-contain" /> : <div className="text-sm font-semibold text-teal-700">SandhaiBook</div>}
        <h1 className="text-2xl font-extrabold" style={{ color: "#0B1F3A" }}>{d.shopName}</h1>
        <p className="text-muted-foreground">{d.customerName} · {d.reference}</p>
        {d.testMode && <Badge className="mt-2 bg-amber-100 text-amber-800">TEST link — no real money / சோதனை இணைப்பு</Badge>}
      </div>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-center text-base">Outstanding balance / மீதி இருப்பு</CardTitle>
          <div className="text-center text-4xl font-extrabold tabular-nums" style={{ color: "#0B1F3A" }}>
            {formatPaise(d.balancePaise)}
          </div>
          <p className="text-center text-sm text-muted-foreground">
            Pay any part amount / எந்த பகுதி தொகையும் செலுத்தலாம்
            {d.minAmountPaise > 0 && <> · Min {formatPaise(d.minAmountPaise)}</>}
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          {closed ? (
            <p className="flex items-center justify-center gap-2 py-4 font-semibold text-teal-700">
              <CheckCircle2 className="h-5 w-5" />
              {d.balancePaise <= 0 ? "Fully paid. Thank you! / முழுமையாக செலுத்தப்பட்டது. நன்றி!" : `Link ${d.status}`}
            </p>
          ) : claim.isSuccess ? (
            <p className="flex items-center justify-center gap-2 py-4 text-center font-semibold text-teal-700">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              Submitted. Shop will verify and your balance will update. / சமர்ப்பிக்கப்பட்டது. கடை சரிபார்த்ததும் இருப்பு புதுப்பிக்கப்படும்.
            </p>
          ) : (
            <>
              <div className="space-y-1.5">
                <Label>Amount ₹ / தொகை ₹</Label>
                <Input type="number" inputMode="decimal" min={1} value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder={String(d.balancePaise / 100)} className="h-12 text-lg" />
                {d.upi?.suggestedPaise && (
                  <button type="button" className="text-sm font-medium text-teal-700 underline"
                    onClick={() => setAmount(String(d.upi.suggestedPaise / 100))}>
                    Suggested exact amount {formatPaise(d.upi.suggestedPaise)} (easy matching)
                  </button>
                )}
              </div>
              {d.upi && (
                <div className="space-y-3 text-center">
                  {qr && <img src={qr} alt="UPI QR code" className="mx-auto h-60 w-60 rounded-xl border bg-white p-2" />}
                  <div className="text-sm text-muted-foreground">UPI ID: <strong className="text-foreground">{d.upi.upiId}</strong></div>
                  <Button asChild className="touch-48 w-full bg-teal-600 text-white hover:bg-teal-700">
                    <a href={amount && Number(amount) > 0 ? `${d.upi.uri}&am=${Number(amount).toFixed(2)}` : d.upi.uri}>
                      Pay with UPI app / UPI செயலியில் செலுத்து
                    </a>
                  </Button>
                </div>
              )}
              {d.razorpayUrl && (
                <Button asChild variant="outline" className="touch-48 w-full">
                  <a href={d.razorpayUrl}>Pay by card / netbanking (Razorpay)</a>
                </Button>
              )}
              {d.upi && (
                <div className="space-y-3 border-t pt-4">
                  <p className="font-semibold">I have paid / நான் செலுத்திவிட்டேன்</p>
                  <div className="space-y-1.5">
                    <Label>12-digit UTR / reference number</Label>
                    <Input inputMode="numeric" maxLength={12} value={utr}
                      onChange={(e) => setUtr(e.target.value.replace(/\D/g, ""))} placeholder="123456789012" />
                  </div>
                  {claim.isError && <p className="text-sm font-medium text-red-700">{(claim.error as Error).message}</p>}
                  <Button className="touch-48 w-full" disabled={!amount || utr.length !== 12 || claim.isPending}
                    onClick={() => claim.mutate()}>
                    {claim.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Submit for verification / சரிபார்ப்புக்கு அனுப்பு
                  </Button>
                </div>
              )}
            </>
          )}
          {Array.isArray(d.bills) && d.bills.length > 0 && (
            <div className="space-y-1 border-t pt-3 text-sm">
              {d.bills.map((b: any) => (
                <div key={b.billNo + b.date} className="flex justify-between gap-2">
                  <span>{b.billNo}</span>
                  <span className="tabular-nums">{formatPaise(b.totalPaise)} · {b.status}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      <p className="text-center text-xs text-muted-foreground">
        Money goes directly to {d.shopName}. Powered by SandhaiBook.
      </p>
    </div>
  );
}
