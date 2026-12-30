import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { PhoneCall, Play, ShieldCheck, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { useLanguage } from "@/lib/language-context";
import { useToast } from "@/hooks/use-toast";
import { apiJson, queryClient } from "@/lib/queryClient";

const inr = (p: number) => `₹${(p / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
type Tone = "soft" | "firm" | "scolding";
type Voice = "male" | "female";

export default function CollectionCallsPage() {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const [minDays, setMinDays] = useState(0);
  const [minAmount, setMinAmount] = useState(0);
  const [branchId, setBranchId] = useState("current");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [tone, setTone] = useState<Tone>("firm");
  const [voice, setVoice] = useState<Voice>("male");
  const [payBy, setPayBy] = useState("");
  const [settings, setSettings] = useState<any>(null);
  const [review, setReview] = useState<any>(null);
  const [simMsgs, setSimMsgs] = useState<{ role: string; text: string }[]>([]);
  const [simState, setSimState] = useState<any>(null);
  const [simInput, setSimInput] = useState("");
  const simSend = async (message?: string) => {
    const r = await apiJson<any>("POST", "/api/collection-calls/simulator", {
      message, state: simState, tone, voice,
      customerName: first?.name, balancePaise: first?.balancePaise, oldestDays: first?.oldestDays,
    });
    setSimState(r.state);
    setSimMsgs((m) => [...(message ? [...m, { role: "customer", text: message }] : m),
      { role: "agent", text: r.reply + (r.done ? ` [${r.outcome}]` : "") }]);
    setSimInput("");
  };

  const q = useQuery({
    queryKey: ["/api/collection-calls/overview", minDays, minAmount, branchId],
    queryFn: () => apiJson<any>("GET",
      `/api/collection-calls/overview?minDays=${minDays}&minAmount=${minAmount}&branchId=${branchId}`),
  });
  const data = q.data;
  useEffect(() => {
    if (data?.settings && !settings) {
      setSettings(data.settings);
      setTone(data.settings.defaultTone || "firm");
      setVoice(data.settings.defaultVoice || "male");
    }
  }, [data, settings]);
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["/api/collection-calls/overview"] });
  const act = useMutation({
    mutationFn: ({ url, body, method = "POST" }: any) => apiJson<any>(method, url, body ?? {}),
    onSuccess: (r: any) => { invalidate(); toast({ title: r?.message || t("Done", "முடிந்தது") }); },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });

  const overdue: any[] = data?.overdue ?? [];
  const selectedRows = useMemo(() => overdue.filter((r) => selected.has(r.customerId)), [overdue, selected]);
  const first = selectedRows[0] || overdue.find((r) => r.eligible) || overdue[0];
  const preview = useQuery({
    queryKey: ["call-preview", tone, voice, first?.customerId, payBy],
    queryFn: () => apiJson<any>("POST", "/api/collection-calls/preview", {
      tone, voice, payByDate: payBy || null,
      customerName: first?.name, balancePaise: first?.balancePaise, oldestDays: first?.oldestDays,
    }),
    enabled: Boolean(data),
  });

  // Real human Tamil TTS audio from the server (ElevenLabs/Cartesia, Sarvam fallback) — never browser speechSynthesis, which reads Tamil in a
  // robotic English voice on phones without a Tamil voice.
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const playPreview = async () => {
    setPreviewLoading(true);
    try {
      const res = await fetch("/api/collection-calls/preview-audio", {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tone, voice, payByDate: payBy || null,
          customerName: first?.name, balancePaise: first?.balancePaise,
          oldestDays: first?.oldestDays }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || `Voice preview failed (${res.status})`);
      }
      const url = URL.createObjectURL(await res.blob());
      setPreviewAudioUrl((old) => { if (old) URL.revokeObjectURL(old); return url; });
      requestAnimationFrame(() => previewAudioRef.current?.play().catch(() => {}));
    } catch (e: any) {
      toast({ title: e.message, variant: "destructive" });
    } finally { setPreviewLoading(false); }
  };

  const createBatch = async () => {
    try {
      const r = await apiJson<any>("POST", "/api/collection-calls/batches", {
        customerIds: Array.from(selected), tone, voice, payByDate: payBy || null,
      });
      setReview(r); invalidate();
    } catch (e: any) { toast({ title: e.message, variant: "destructive" }); }
  };

  if (q.isLoading) return <div className="p-6">{t("Loading…", "ஏற்றுகிறது…")}</div>;
  if (q.error) return <div className="p-6 text-red-600">{(q.error as Error).message}</div>;
  const sim = data.provider.simulation;
  const tones: [Tone, string, string][] = [
    ["soft", "Soft", "மென்மையான"], ["firm", "Firm", "உறுதியான"],
    ["scolding", "Exact scolding (reel style)", "திட்டும் தொனி (ரீல் பாணி)"],
  ];
  const voices: [Voice, string, string][] = [
    ["male", "Ratan — Male voice", "ரதன் — ஆண் குரல்"],
    ["female", "Ishita — Female voice", "இஷிதா — பெண் குரல்"],
  ];

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-6">
      <div>
        <h1 className="ent-page-title flex items-center gap-2"><PhoneCall className="h-6 w-6" />
          {t("AI Call Reminders", "AI அழைப்பு நினைவூட்டல்")}</h1>
        <p className="ent-page-subtitle">{t(
          "Shop approval first, then call. No automatic calls. Customers can pay full or any part amount.",
          "முதலில் கடை ஒப்புதல், பிறகே அழைப்பு. தானியங்கி அழைப்பு இல்லை. முழுத் தொகையோ பகுதித் தொகையோ செலுத்தலாம்.")}</p>
      </div>

      <Card className={sim ? "border-amber-400 bg-amber-50" : "border-emerald-300"}>
        <CardContent className="flex flex-wrap items-center gap-2 pt-4 text-sm">
          <Badge variant={sim ? "destructive" : "default"}>{sim ? "SIMULATION" : data.provider.provider.toUpperCase()}</Badge>
          <span>{sim
            ? t("No telephony provider configured — no real calls will be made. Script and voice preview only.",
                "தொலைபேசி வழங்குநர் அமைக்கப்படவில்லை — உண்மையான அழைப்பு செல்லாது. ஸ்கிரிப்ட் மற்றும் குரல் முன்னோட்டம் மட்டும்.")
            : data.provider.note}</span>
          <span className="text-muted-foreground">
            {t("Hours", "நேரம்")} {data.guardrails.hoursIst} IST ·{" "}
            {data.guardrails.withinHoursNow ? t("within hours", "அழைப்பு நேரத்தில் உள்ளது")
              : t("outside calling hours", "அழைப்பு நேரத்திற்கு வெளியே")} ·{" "}
            {t("max", "அதிகபட்சம்")} {data.guardrails.maxAttemptsPerDay}/{t("day", "நாள்")}
          </span>
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          [t("Overdue", "நிலுவை"), data.summary.overdueCount],
          [t("Eligible to call", "அழைக்கத் தகுதி"), data.summary.eligibleCount],
          [t("Mobile missing", "மொபைல் இல்லை"), data.summary.mobileMissingCount],
          [t("Total balance", "மொத்த நிலுவை"), inr(data.summary.totalBalancePaise)],
        ].map(([label, value]: any) => (
          <Card key={label}><CardContent className="pt-4">
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className="text-xl font-bold">{value}</div>
          </CardContent></Card>
        ))}
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">{t("1. Select overdue customers", "1. நிலுவை வாடிக்கையாளர்களைத் தேர்ந்தெடுக்கவும்")}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-3">
            <label className="text-sm">{t("Min days", "குறைந்த நாட்கள்")}
              <Input type="number" className="w-24" value={minDays} onChange={(e) => setMinDays(Number(e.target.value))} /></label>
            <label className="text-sm">{t("Min amount ₹", "குறைந்த தொகை ₹")}
              <Input type="number" className="w-28" value={minAmount} onChange={(e) => setMinAmount(Number(e.target.value))} /></label>
            <label className="text-sm">{t("Branch", "கிளை")}
              <select className="block h-10 rounded-md border px-2" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                <option value="current">{t("Current branch", "தற்போதைய கிளை")}</option>
                <option value="all">{t("All branches", "அனைத்து கிளைகளும்")}</option>
                {(data.branches ?? []).map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select></label>
            <Button variant="outline" className="self-end" onClick={() =>
              setSelected(new Set(overdue.filter((r) => r.eligible).map((r) => r.customerId)))}>
              {t("Select all eligible", "தகுதியான அனைவரையும் தேர்ந்தெடு")}</Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead><tr className="border-b text-left text-muted-foreground">
                <th className="p-2"></th><th className="p-2">{t("Customer", "வாடிக்கையாளர்")}</th>
                <th className="p-2">{t("Balance", "நிலுவை")}</th><th className="p-2">{t("Oldest", "பழமையானது")}</th>
                <th className="p-2">{t("Mobile", "மொபைல்")}</th><th className="p-2">{t("Last outcome", "கடைசி முடிவு")}</th>
                <th className="p-2">{t("Status", "நிலை")}</th></tr></thead>
              <tbody>{overdue.map((r) => (
                <tr key={r.customerId} className="border-b">
                  <td className="p-2"><input type="checkbox" disabled={!r.eligible}
                    checked={selected.has(r.customerId)}
                    onChange={(e) => setSelected((s) => { const n = new Set(s);
                      e.target.checked ? n.add(r.customerId) : n.delete(r.customerId); return n; })} /></td>
                  <td className="p-2 font-medium">{language === "ta" ? r.name : (r.englishName || r.name)}
                    <div className="text-xs text-muted-foreground">{r.branchName}</div></td>
                  <td className="p-2">{inr(r.balancePaise)}</td>
                  <td className="p-2">{r.oldestDays} {t("days", "நாட்கள்")}</td>
                  <td className="p-2">{r.mobileValid ? r.mobile : <Badge variant="destructive">{t("Missing", "இல்லை")}</Badge>}</td>
                  <td className="p-2">{r.lastOutcome || "—"}</td>
                  <td className="p-2">{r.eligible
                    ? <Badge>{t("Eligible", "தகுதி")}</Badge>
                    : <Badge variant="secondary">{r.blockReason}</Badge>}</td>
                </tr>))}</tbody>
            </table>
            {!overdue.length && <p className="p-3 text-muted-foreground">{t("No overdue customers.", "நிலுவை வாடிக்கையாளர்கள் இல்லை.")}</p>}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">{t("2. Tone, voice and script preview", "2. தொனி, குரல் மற்றும் ஸ்கிரிப்ட் முன்னோட்டம்")}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label>{t("Tone", "தொனி")}</Label>
            <div className="mt-1 flex flex-wrap gap-2">{tones.map(([v, en, ta]) => (
              <Button key={v} variant={tone === v ? "default" : "outline"} onClick={() => setTone(v)}>{t(en, ta)}</Button>))}</div>
          </div>
          <div>
            <Label>{t("Voice (per batch; shop default in settings)", "குரல் (இந்த தொகுதிக்கு; கடை இயல்பு அமைப்பில்)")}</Label>
            <div className="mt-1 flex flex-wrap gap-2">{voices.map(([v, en, ta]) => (
              <Button key={v} variant={voice === v ? "default" : "outline"} onClick={() => setVoice(v)}>
                <Volume2 className="mr-1 h-4 w-4" />{t(en, ta)}</Button>))}</div>
            <p className="mt-1 text-xs text-muted-foreground">{t(
              "Human Tamil voice (ElevenLabs/Cartesia) — male / female. Preview and live call use the same voice.",
              "மனித தமிழ் குரல் — ஆண் / பெண். முன்னோட்டமும் நேரடி அழைப்பும் அதே குரல்.")}</p>
          </div>
          <label className="block text-sm">{t("Pay by date", "செலுத்த வேண்டிய தேதி")}
            <Input type="date" className="w-48" value={payBy} onChange={(e) => setPayBy(e.target.value)} /></label>
          <div className="rounded-md bg-muted p-3 text-sm leading-relaxed">
            {preview.data?.script || t("Loading script…", "ஸ்கிரிப்ட் ஏற்றுகிறது…")}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={previewLoading} onClick={playPreview}><Play className="mr-1 h-4 w-4" />
              {previewLoading
                ? t("Generating Tamil voice… (first time may take ~1 min)", "தமிழ் குரல் உருவாகிறது… (முதல் முறை ~1 நிமிடம்)")
                : t("Play Tamil voice preview", "தமிழ் குரல் முன்னோட்டம் கேள்")}</Button>
            {previewAudioUrl && (
              <audio ref={previewAudioRef} controls src={previewAudioUrl}
                className="h-10 w-full max-w-sm" preload="auto" />)}
            <Button disabled={!selected.size} onClick={createBatch}>
              <ShieldCheck className="mr-1 h-4 w-4" />
              {t(`Review batch (${selected.size} customers, ${inr(selectedRows.reduce((s, r) => s + r.balancePaise, 0))})`,
                 `தொகுதியைச் சரிபார் (${selected.size} பேர், ${inr(selectedRows.reduce((s, r) => s + r.balancePaise, 0))})`)}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{t(
            "DTMF: 1 payment link on WhatsApp · 2 pay tomorrow · 3 already paid · 4 dispute · 9 opt-out. Firm scolding only — no abuse or threats. Call records retained per settings.",
            "DTMF: 1 வாட்ஸ்அப் கட்டண இணைப்பு · 2 நாளை செலுத்துவேன் · 3 ஏற்கனவே செலுத்தினேன் · 4 கணக்கு சந்தேகம் · 9 அழைப்பு வேண்டாம். உறுதியான திட்டல் மட்டும் — திட்டு வார்த்தை/மிரட்டல் இல்லை.")}</p>
        </CardContent>
      </Card>

      {review?.batch && (
        <Card className="border-primary">
          <CardHeader><CardTitle className="text-base">{t("3. Approve & call", "3. ஒப்புதல் அளித்து அழைக்கவும்")}</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p>{t("Batch", "தொகுதி")} #{review.batch.id} · {review.batch.customerCount} {t("customers", "வாடிக்கையாளர்கள்")} ·{" "}
              {inr(review.batch.totalBalancePaise)} · {review.batch.tone} · {review.batch.voice} ·{" "}
              {review.batch.simulation ? "SIMULATION" : review.batch.provider}</p>
            <ul className="list-disc pl-5">{review.calls.map((c: any) => (
              <li key={c.id}>{c.customerName} — {inr(c.balancePaise)} — {c.mobile}</li>))}</ul>
            {review.skipped?.length > 0 && <p className="text-amber-700">
              {t("Skipped", "தவிர்க்கப்பட்டது")}: {review.skipped.map((s: any) => `${s.name} (${s.reason})`).join(", ")}</p>}
            <div className="flex flex-wrap gap-2">
              <Button disabled={act.isPending} onClick={() => act.mutate(
                { url: `/api/collection-calls/batches/${review.batch.id}/approve` },
                { onSuccess: () => setReview(null) })}>
                {act.isPending && !sim ? t("Waking voice server…", "குரல் சர்வர் எழுப்பப்படுகிறது…") : sim ? t("Approve & simulate", "ஒப்புதல் அளித்து உருவகப்படுத்து") : t("Approve & call", "ஒப்புதல் அளித்து அழை")}</Button>
              <Button variant="outline" onClick={() => act.mutate(
                { url: `/api/collection-calls/batches/${review.batch.id}/cancel` },
                { onSuccess: () => setReview(null) })}>{t("Cancel batch", "தொகுதியை ரத்து செய்")}</Button>
            </div>
          </CardContent>
        </Card>
      )}


      <Card>
        <CardHeader><CardTitle className="text-base">{t("Conversation simulator (simulation)", "உரையாடல் உருவகப்படுத்தி")}</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p className="text-muted-foreground">{t(
            "Text-chat test of the conversational agent — try: நாளை செலுத்துகிறேன் · 5000 partial · ஏற்கனவே செலுத்திவிட்டேன் · கணக்கில் சந்தேகம் · அழைக்க வேண்டாம்",
            "உரையாடல் முகவரை உரையில் சோதிக்கவும் — நாளை செலுத்துகிறேன் · 5000 பகுதி · ஏற்கனவே செலுத்திவிட்டேன் · சந்தேகம் · வேண்டாம்")}</p>
          <div className="space-y-2">
            {simMsgs.map((m, i) => (
              <div key={i} className={m.role === "agent" ? "rounded-md bg-muted p-2" : "rounded-md bg-primary/10 p-2 text-right"}>
                <b>{m.role === "agent" ? t("Agent", "முகவர்") : t("Customer", "வாடிக்கையாளர்")}:</b> {m.text}
              </div>))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => { setSimMsgs([]); setSimState(null); setTimeout(() => simSend(), 0); }}>
              {t("Start simulation call", "உருவக அழைப்பைத் தொடங்கு")}</Button>
            <Input className="min-w-[220px] flex-1" value={simInput} onChange={(e) => setSimInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && simInput && simSend(simInput)}
              placeholder={t("Customer reply…", "வாடிக்கையாளர் பதில்…")} />
            <Button disabled={!simInput} onClick={() => simSend(simInput)}>{t("Send", "அனுப்பு")}</Button>
          </div>
        </CardContent>
      </Card>

      {settings && (
        <Card>
          <CardHeader><CardTitle className="text-base">{t("Settings", "அமைப்புகள்")}</CardTitle></CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <label className="flex items-center justify-between text-sm">{t("Enabled", "இயக்கப்பட்டது")}
              <Switch checked={settings.enabled} onCheckedChange={(v) => setSettings({ ...settings, enabled: v })} /></label>
            <label className="flex items-center justify-between text-sm">{t("WhatsApp payment link after call", "அழைப்புக்குப் பின் வாட்ஸ்அப் கட்டண இணைப்பு")}
              <Switch checked={settings.sendWhatsappAfterCall}
                onCheckedChange={(v) => setSettings({ ...settings, sendWhatsappAfterCall: v })} /></label>
            <label className="text-sm">{t("Default tone", "இயல்பு தொனி")}
              <select className="block h-10 w-full rounded-md border px-2" value={settings.defaultTone}
                onChange={(e) => setSettings({ ...settings, defaultTone: e.target.value })}>
                {tones.map(([v, en, ta]) => <option key={v} value={v}>{t(en, ta)}</option>)}</select></label>
            <label className="text-sm">{t("Default voice", "இயல்பு குரல்")}
              <select className="block h-10 w-full rounded-md border px-2" value={settings.defaultVoice}
                onChange={(e) => setSettings({ ...settings, defaultVoice: e.target.value })}>
                {voices.map(([v, en, ta]) => <option key={v} value={v}>{t(en, ta)}</option>)}</select></label>
            <label className="text-sm">{t("Caller ID (provider number)", "அழைப்பாளர் எண்")}
              <Input value={settings.callerId || ""} onChange={(e) => setSettings({ ...settings, callerId: e.target.value })} /></label>
            <label className="text-sm">{t("Owner test mobile", "உரிமையாளர் சோதனை மொபைல்")}
              <Input value={settings.ownerTestMobile || ""} onChange={(e) => setSettings({ ...settings, ownerTestMobile: e.target.value })} /></label>
            <label className="text-sm">{t("Calling hours IST (start–end)", "அழைப்பு நேரம் IST")}
              <div className="flex gap-2">
                <Input type="number" value={settings.startHourIst} onChange={(e) => setSettings({ ...settings, startHourIst: Number(e.target.value) })} />
                <Input type="number" value={settings.endHourIst} onChange={(e) => setSettings({ ...settings, endHourIst: Number(e.target.value) })} />
              </div></label>
            <label className="text-sm">{t("Max attempts / customer / day", "ஒரு நாளில் அதிகபட்ச முயற்சி")}
              <Input type="number" min={1} max={2} value={settings.maxAttemptsPerDay}
                onChange={(e) => setSettings({ ...settings, maxAttemptsPerDay: Number(e.target.value) })} /></label>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <Button onClick={() => act.mutate({ url: "/api/collection-calls/settings", method: "PUT", body: settings })}>
                {t("Save settings", "அமைப்புகளைச் சேமி")}</Button>
              <Button variant="outline" disabled={act.isPending} onClick={() => act.mutate({ url: "/api/collection-calls/test-call",
                body: { voice, tone, mobile: settings.ownerTestMobile } })}>
                {act.isPending ? t("Waking voice server…", "குரல் சர்வர் எழுப்பப்படுகிறது…")
                  : `${t("Test call to owner", "உரிமையாளருக்கு சோதனை அழைப்பு")} (${voice})`}</Button>
            </div>
            <p className="text-xs text-muted-foreground sm:col-span-2">{t(
              "Provider secrets are environment-only (Exotel / Plivo / Twilio). Without them this page stays in SIMULATION. Opt-out (DTMF 9) and wrong numbers are never called again.",
              "வழங்குநர் ரகசியங்கள் environment-இல் மட்டும் (Exotel / Plivo / Twilio). இல்லையெனில் SIMULATION மட்டும். வேண்டாம் என்றவர்களையும் தவறான எண்களையும் மீண்டும் அழைக்காது.")}</p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle className="text-base">{t("Call log & reports", "அழைப்பு பதிவு & அறிக்கைகள்")}</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p>{t("Outcomes", "முடிவுகள்")}: {Object.entries(data.summary.outcomeCounts)
            .map(([k, v]: any) => `${k}: ${v}`).join(" · ") || "—"} ·{" "}
            {t("Collected within 7 days after call", "அழைப்புக்குப் பின் 7 நாட்களில் வசூல்")}: {inr(data.summary.collectedAfterCallPaise)}</p>
          {data.summary.promised.length > 0 && <p>{t("Promised to pay", "செலுத்துவதாக உறுதி")}:{" "}
            {data.summary.promised.map((c: any) => `${c.customerName} (${c.promisedDate})`).join(", ")}</p>}
          <div className="overflow-x-auto"><table className="w-full min-w-[760px]">
            <thead><tr className="border-b text-left text-muted-foreground">
              <th className="p-2">{t("Customer", "வாடிக்கையாளர்")}</th><th className="p-2">{t("Balance", "நிலுவை")}</th>
              <th className="p-2">{t("Tone / Voice", "தொனி / குரல்")}</th><th className="p-2">{t("Status", "நிலை")}</th>
              <th className="p-2">{t("Outcome", "முடிவு")}</th><th className="p-2">WhatsApp</th><th className="p-2"></th></tr></thead>
            <tbody>{(data.log ?? []).map((c: any) => (
              <tr key={c.id} className="border-b">
                <td className="p-2">{c.customerName}{c.isTestCall ? " (test)" : ""}
                  <div className="text-xs text-muted-foreground">{c.mobile || ""} · {new Date(c.createdAt).toLocaleString("en-IN")}</div></td>
                <td className="p-2">{inr(c.balancePaise)}</td>
                <td className="p-2">{c.tone} / {c.voice}{c.simulation ? " · SIM" : ""}</td>
                <td className="p-2">{c.status}</td><td className="p-2">{c.outcome || "—"}</td>
                <td className="p-2">{c.whatsappStatus || "—"}</td>
                <td className="p-2"><div className="flex flex-wrap gap-1">
                  {["simulated", "calling"].includes(c.status) && ["1", "2", "3", "4", "9"].map((d) => (
                    <Button key={d} size="sm" variant="outline" title={`DTMF ${d}`}
                      onClick={() => act.mutate({ url: `/api/collection-calls/calls/${c.id}/outcome`, body: { dtmf: d } })}>{d}</Button>))}
                  {["simulated", "calling", "no_answer"].includes(c.status) && (
                    <Button size="sm" variant="ghost" onClick={() => act.mutate(
                      { url: `/api/collection-calls/calls/${c.id}/outcome`, body: { outcome: "no_answer" } })}>
                      {t("No answer", "பதில் இல்லை")}</Button>)}
                  {c.status === "no_answer" && (
                    <Button size="sm" variant="ghost" onClick={() => act.mutate(
                      { url: `/api/collection-calls/calls/${c.id}/retry` })}>{t("Retry", "மீண்டும்")}</Button>)}
                </div></td>
              </tr>))}</tbody>
          </table></div>
        </CardContent>
      </Card>
    </div>
  );
}
