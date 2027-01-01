import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/lib/language-context";
import { WhatsAppHistoryList, type WhatsAppMessageLogRow } from "@/components/whatsapp-history";
import {
  WHATSAPP_ACTIVITY_META,
  DEFAULT_ACTIVITY_TOGGLES,
  type WhatsAppActivityToggles,
  type WhatsAppProviderName,
} from "@shared/whatsapp";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MessageSquare,
  QrCode,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Unplug,
  XCircle,
} from "lucide-react";

interface WebStatus {
  state: "disconnected" | "connecting" | "waiting_for_scan" | "connected" | "error";
  paired: boolean;
  connectedNumber: string | null;
  connectedName: string | null;
  qrDataUrl: string | null;
  qrExpiresAt: string | null;
  lastError: string | null;
  lastConnectedAt: string | null;
}

interface Settings {
  provider: WhatsAppProviderName;
  isEnabled: boolean;
  isTestMode: boolean;
  defaultLanguage: "tamil" | "english";
  activities: WhatsAppActivityToggles;
  sendDelayMs: number;
  dailyCap: number;
  botEnabled?: boolean;
  botAdminMobiles?: string[];
  web: WebStatus;
}

type MessageLogRow = WhatsAppMessageLogRow;

function statusBadge(status: WebStatus | undefined, t: (en: string, ta: string) => string) {
  switch (status?.state) {
    case "connected":
      return <Badge className="bg-emerald-600 hover:bg-emerald-600">{t("Connected", "இணைக்கப்பட்டது")}</Badge>;
    case "waiting_for_scan":
      return <Badge className="bg-amber-500 hover:bg-amber-500">{t("Waiting for QR scan", "QR ஸ்கேனுக்காக காத்திருக்கிறது")}</Badge>;
    case "connecting":
      return <Badge variant="secondary">{t("Connecting…", "இணைக்கிறது…")}</Badge>;
    case "error":
      return <Badge variant="destructive">{t("Error", "பிழை")}</Badge>;
    default:
      return <Badge variant="outline">{status?.paired ? t("Paired — reconnecting", "இணைக்கப்பட்டது — மீண்டும் இணைக்கிறது") : t("Not connected", "இணைக்கப்படவில்லை")}</Badge>;
  }
}

export default function WhatsAppSettings() {
  const { toast } = useToast();
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const queryClient = useQueryClient();
  const shopId = user?.shopId;
  const isMockQr = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("mockQr") === "1";

  const [provider, setProvider] = useState<WhatsAppProviderName>("whatsapp_web");
  const [isEnabled, setIsEnabled] = useState(false);
  const [defaultLanguage, setDefaultLanguage] = useState<"tamil" | "english">("tamil");
  const [activities, setActivities] = useState<WhatsAppActivityToggles>({ ...DEFAULT_ACTIVITY_TOGGLES });
  const [sendDelaySec, setSendDelaySec] = useState(5);
  const [dailyCap, setDailyCap] = useState(200);
  const [botEnabled, setBotEnabled] = useState(false);
  const [botAdminMobiles, setBotAdminMobiles] = useState("");
  const [testMobile, setTestMobile] = useState("");
  const [testMessage, setTestMessage] = useState("");
  const [mockQrUrl, setMockQrUrl] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const settingsQuery = useQuery<Settings>({
    queryKey: ["whatsapp-settings", shopId],
    enabled: Boolean(shopId),
    queryFn: async () => {
      const res = await fetch(`/api/whatsapp/settings/${shopId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch settings");
      return res.json();
    },
  });

  useEffect(() => {
    const s = settingsQuery.data;
    if (!s || hydrated) return;
    setProvider(s.provider || "whatsapp_web");
    setIsEnabled(Boolean(s.isEnabled));
    setDefaultLanguage(s.defaultLanguage || "tamil");
    setActivities({ ...DEFAULT_ACTIVITY_TOGGLES, ...s.activities });
    setSendDelaySec(Math.round((s.sendDelayMs || 5000) / 1000));
    setDailyCap(s.dailyCap || 200);
    setBotEnabled(Boolean(s.botEnabled));
    setBotAdminMobiles((s.botAdminMobiles ?? []).join(", "));
    setHydrated(true);
  }, [settingsQuery.data, hydrated]);

  const webStatusQuery = useQuery<WebStatus>({
    queryKey: ["whatsapp-web-status", shopId],
    enabled: Boolean(shopId),
    refetchInterval: (query) => {
      const state = query.state.data?.state;
      return state === "waiting_for_scan" || state === "connecting" ? 3000 : 15000;
    },
    queryFn: async () => {
      const res = await fetch(`/api/whatsapp/web/status/${shopId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch WhatsApp Web status");
      return res.json();
    },
  });
  const webStatus = webStatusQuery.data ?? settingsQuery.data?.web;

  useEffect(() => {
    if (!isMockQr) return;
    QRCode.toDataURL("MOCK-QR-FOR-SCREENSHOT-ONLY-NOT-A-REAL-WHATSAPP-CODE", { width: 320, margin: 2 })
      .then(setMockQrUrl)
      .catch(() => setMockQrUrl(null));
  }, [isMockQr]);

  const messagesQuery = useQuery<MessageLogRow[]>({
    queryKey: ["whatsapp-messages", shopId],
    enabled: Boolean(shopId),
    refetchInterval: 15000,
    queryFn: async () => {
      const res = await fetch(`/api/whatsapp/messages/${shopId}?limit=30`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch messages");
      return res.json();
    },
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["whatsapp-settings", shopId] });
    queryClient.invalidateQueries({ queryKey: ["whatsapp-web-status", shopId] });
    queryClient.invalidateQueries({ queryKey: ["whatsapp-messages", shopId] });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/whatsapp/settings/${shopId}`, {
        provider,
        isEnabled,
        defaultLanguage,
        activities,
        sendDelayMs: Math.round(sendDelaySec * 1000),
        dailyCap,
        botEnabled,
        botAdminMobiles,
      });
      return res.json();
    },
    onSuccess: () => {
      toast({ description: t("WhatsApp settings saved", "WhatsApp அமைப்புகள் சேமிக்கப்பட்டன") });
      invalidate();
    },
    onError: (e: any) => toast({ variant: "destructive", description: e.message || "Failed to save settings" }),
  });

  // Pairing stream: one held-open request per round streams QR ->
  // scan -> connected, keeping the server socket alive while scanning
  // (a plain connect request returns after the QR and the serverless
  // socket then dies before the scan). Auto fresh-QR rounds on timeout.
  const connectMutation = useMutation({
    mutationFn: async (): Promise<WebStatus | null> => {
      let last: WebStatus | null = null;
      for (let round = 0; round < 4; round++) {
        const res = await fetch(`/api/whatsapp/web/connect-stream/${shopId}`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
        if (!res.ok || !res.body) {
          const body = await res.json().catch(() => ({} as any));
          throw new Error(body.error || "Failed to start connection");
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let timedOut = false;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split("\n\n");
          buffer = blocks.pop() ?? "";
          for (const block of blocks) {
            const event = /^event: (.+)$/m.exec(block)?.[1] ?? "status";
            const dataLine = /^data: (.+)$/m.exec(block)?.[1];
            if (!dataLine) continue;
            let parsed: WebStatus;
            try { parsed = JSON.parse(dataLine) as WebStatus; } catch { continue; }
            last = parsed;
            queryClient.setQueryData(["whatsapp-web-status", shopId], parsed);
            if (event === "timeout") timedOut = true;
          }
          if ((last as WebStatus | null)?.state === "connected" || (last as WebStatus | null)?.state === "error") return last;
        }
        if (!timedOut && (last as WebStatus | null)?.state !== "waiting_for_scan" && (last as WebStatus | null)?.state !== "connecting") break;
      }
      return last;
    },
    onSuccess: (status) => {
      setProvider("whatsapp_web");
      setIsEnabled(true);
      if (status?.state === "connected") {
        toast({ description: t("WhatsApp connected", "WhatsApp இணைக்கப்பட்டது") });
      } else if (status?.state === "error" && status.lastError) {
        toast({ variant: "destructive", description: status.lastError });
      }
      invalidate();
    },
    onError: (e: any) => toast({ variant: "destructive", description: e.message || "Failed to start connection" }),
  });

  const disconnectMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/whatsapp/web/disconnect/${shopId}`, {});
      return res.json();
    },
    onSuccess: () => {
      toast({ description: t("WhatsApp Web disconnected", "WhatsApp Web துண்டிக்கப்பட்டது") });
      invalidate();
    },
    onError: (e: any) => toast({ variant: "destructive", description: e.message || "Failed to disconnect" }),
  });

  const testMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/whatsapp/send-message/${shopId}`, {
        mobile: testMobile,
        message: testMessage || t("Hello! This is a test message from your shop. WhatsApp sending is working.", "வணக்கம்! இது உங்கள் கடையிலிருந்து சோதனை செய்தி. WhatsApp அனுப்புதல் வேலை செய்கிறது."),
      });
      return res.json();
    },
    onSuccess: (data: any) => {
      toast({ description: data.sent ? t("Test message sent on WhatsApp", "சோதனை செய்தி WhatsApp-இல் அனுப்பப்பட்டது") : (data.message || t("Test message queued", "சோதனை செய்தி வரிசையில் உள்ளது")) });
      invalidate();
    },
    onError: (e: any) => toast({ variant: "destructive", description: e.message || "Failed to queue test message" }),
  });

  const qrUrl = webStatus?.qrDataUrl || (isMockQr ? mockQrUrl : null);
  const showQr = provider === "whatsapp_web" && (webStatus?.state === "waiting_for_scan" || isMockQr) && qrUrl;

  const providerCards = useMemo(
    () => [
      {
        key: "whatsapp_web" as const,
        title: t("WhatsApp Web — your business number (recommended)", "WhatsApp Web — உங்கள் வணிக எண் (பரிந்துரைக்கப்படுகிறது)"),
        desc: t(
          "Connect your own business WhatsApp by scanning a QR code. No API keys, no per-message charges. For bills, receipts and reminders to your known customers/suppliers only.",
          "QR குறியீட்டை ஸ்கேன் செய்து உங்கள் சொந்த வணிக WhatsApp-ஐ இணைக்கவும். API விசைகள் இல்லை, செய்திக்கு கட்டணம் இல்லை. உங்கள் வாடிக்கையாளர்கள்/சப்ளையர்களுக்கு பில், ரசீது, நினைவூட்டல்களுக்கு மட்டும்.",
        ),
      },
      {
        key: "none" as const,
        title: t("Off", "அணைக்கப்பட்டது"),
        desc: t("Do not send WhatsApp messages from this shop.", "இந்தக் கடையிலிருந்து WhatsApp செய்திகள் அனுப்ப வேண்டாம்."),
      },
    ],
    [t],
  );

  if (settingsQuery.isLoading) {
    return (
      <div className="mx-auto w-full max-w-6xl space-y-4 p-4 sm:p-6">
        <div className="h-8 w-64 animate-pulse rounded bg-muted" />
        <div className="h-72 animate-pulse rounded-xl bg-muted" />
      </div>
    );
  }

  if (settingsQuery.isError) {
    return (
      <div className="mx-auto w-full max-w-6xl p-4 sm:p-6">
        <Card>
          <CardHeader>
            <CardTitle>{t("WhatsApp Settings", "WhatsApp அமைப்புகள்")}</CardTitle>
            <CardDescription>
              {t(
                "Only the shop admin can configure WhatsApp. Please sign in as admin, or ask your admin to connect the business WhatsApp.",
                "கடை நிர்வாகி மட்டுமே WhatsApp-ஐ அமைக்க முடியும். நிர்வாகியாக உள்நுழையவும்.",
              )}
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600/10 text-emerald-700">
            <MessageSquare className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{t("WhatsApp Settings", "WhatsApp அமைப்புகள்")}</h1>
            <p className="text-sm text-muted-foreground">
              {t(
                "Bills, receipts and reminders from your own business WhatsApp — low-volume, transactional only.",
                "உங்கள் சொந்த வணிக WhatsApp-இலிருந்து பில், ரசீது, நினைவூட்டல்கள் — குறைந்த அளவு, பரிவர்த்தனை மட்டும்.",
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {statusBadge(webStatus, t)}
          <div className="flex items-center gap-2 rounded-full border px-3 py-1.5">
            <Switch checked={isEnabled} onCheckedChange={setIsEnabled} aria-label="Enable WhatsApp" />
            <span className="text-sm font-medium">{t("Enabled", "இயக்கப்பட்டது")}</span>
          </div>
        </div>
      </div>

      {/* Provider selection */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t("1. Choose how WhatsApp sends", "1. WhatsApp எப்படி அனுப்ப வேண்டும் என்பதைத் தேர்ந்தெடுக்கவும்")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          {providerCards.map((card) => (
            <button
              key={card.key}
              type="button"
              onClick={() => setProvider(card.key)}
              className={`rounded-xl border p-4 text-left transition hover:border-emerald-600/60 ${
                provider === card.key ? "border-emerald-600 bg-emerald-600/5 ring-1 ring-emerald-600" : "border-border"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold leading-snug">{card.title}</span>
                {provider === card.key && <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />}
              </div>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{card.desc}</p>
            </button>
          ))}
        </CardContent>
      </Card>

      {/* WhatsApp Web QR pairing — primary path */}
      {provider === "whatsapp_web" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <QrCode className="h-5 w-5 text-emerald-700" />
              {t("2. Connect your business WhatsApp (QR scan)", "2. உங்கள் வணிக WhatsApp-ஐ இணைக்கவும் (QR ஸ்கேன்)")}
            </CardTitle>
            <CardDescription>
              {t(
                "Use a dedicated business number if possible. You scan once; the connection is remembered securely on the server and reconnects after restarts.",
                "முடிந்தால் தனி வணிக எண்ணைப் பயன்படுத்தவும். ஒருமுறை ஸ்கேன் செய்தால் போதும்; இணைப்பு சர்வரில் பாதுகாப்பாக நினைவில் வைக்கப்பட்டு மறுதொடக்கத்திற்குப் பிறகும் மீண்டும் இணையும்.",
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-6 md:grid-cols-[320px_1fr]">
            <div className="flex flex-col items-center gap-3">
              <div className="flex h-[280px] w-[280px] max-w-full items-center justify-center rounded-2xl border bg-white p-3">
                {webStatus?.state === "connected" && !isMockQr ? (
                  <div className="space-y-2 text-center">
                    <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" />
                    <p className="font-semibold text-emerald-700">{t("Connected", "இணைக்கப்பட்டது")}</p>
                    {webStatus.connectedNumber && <p className="text-sm text-muted-foreground">{webStatus.connectedNumber}</p>}
                    {webStatus.connectedName && <p className="text-sm text-muted-foreground">{webStatus.connectedName}</p>}
                  </div>
                ) : showQr ? (
                  <div className="text-center">
                    <img src={qrUrl!} alt={t("WhatsApp QR code", "WhatsApp QR குறியீடு")} className="mx-auto h-[240px] w-[240px]" />
                    {isMockQr && (
                      <p className="mt-1 text-xs font-semibold text-amber-600">
                        {t("Demo QR for preview only — not a real code", "முன்னோட்டத்திற்கான டெமோ QR — உண்மையான குறியீடு அல்ல")}
                      </p>
                    )}
                  </div>
                ) : webStatus?.state === "connecting" || connectMutation.isPending ? (
                  <div className="space-y-2 text-center text-muted-foreground">
                    <Loader2 className="mx-auto h-10 w-10 animate-spin" />
                    <p className="text-sm">{t("Preparing QR code…", "QR குறியீடு தயாராகிறது…")}</p>
                  </div>
                ) : (
                  <div className="space-y-2 px-4 text-center text-muted-foreground">
                    <Smartphone className="mx-auto h-12 w-12" />
                    <p className="text-sm">
                      {t("Tap Connect, then scan the QR code with your business WhatsApp.", "Connect ஐத் தட்டி, உங்கள் வணிக WhatsApp மூலம் QR குறியீட்டை ஸ்கேன் செய்யவும்.")}
                    </p>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {webStatus?.state !== "connected" ? (
                  <Button onClick={() => connectMutation.mutate()} disabled={connectMutation.isPending || webStatus?.state === "waiting_for_scan" || webStatus?.state === "connecting"} className="bg-emerald-600 hover:bg-emerald-700">
                    {connectMutation.isPending || webStatus?.state === "waiting_for_scan" || webStatus?.state === "connecting" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <QrCode className="mr-2 h-4 w-4" />}
                    {webStatus?.state === "waiting_for_scan" ? t("Waiting for scan — do not tap again", "ஸ்கேனுக்காக காத்திருக்கிறது — மீண்டும் தட்டாதீர்கள்") : webStatus?.state === "connecting" ? t("Connecting…", "இணைக்கிறது…") : webStatus?.paired ? t("Reconnect", "மீண்டும் இணை") : t("Connect WhatsApp", "WhatsApp இணை")}
                  </Button>
                ) : (
                  <Button variant="outline" onClick={() => connectMutation.mutate()} disabled={connectMutation.isPending}>
                    <RefreshCw className="mr-2 h-4 w-4" />
                    {t("Reconnect", "மீண்டும் இணை")}
                  </Button>
                )}
                {(webStatus?.paired || webStatus?.state === "connected") && (
                  <Button
                    variant="outline"
                    className="text-destructive hover:text-destructive"
                    disabled={disconnectMutation.isPending}
                    onClick={() => {
                      if (window.confirm(t("Disconnect WhatsApp and remove the saved session? You will need to scan QR again.", "WhatsApp-ஐ துண்டித்து சேமித்த அமர்வை நீக்கவா? மீண்டும் QR ஸ்கேன் செய்ய வேண்டும்."))) {
                        disconnectMutation.mutate();
                      }
                    }}
                  >
                    <Unplug className="mr-2 h-4 w-4" />
                    {t("Disconnect", "துண்டி")}
                  </Button>
                )}
              </div>
              {webStatus?.lastError && (
                <p className="flex items-start gap-1.5 text-center text-sm text-destructive">
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0" /> {webStatus.lastError}
                </p>
              )}
            </div>

            <div className="space-y-4">
              <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed">
                <li>{t("On the phone with your business WhatsApp, open WhatsApp.", "உங்கள் வணிக WhatsApp உள்ள தொலைபேசியில் WhatsApp-ஐத் திறக்கவும்.")}</li>
                <li>{t("Go to Settings → Linked devices → Link a device.", "Settings → Linked devices → Link a device என்பதற்குச் செல்லவும்.")}</li>
                <li>{t("Point the phone camera at the QR code shown here.", "இங்கே காட்டப்படும் QR குறியீட்டை தொலைபேசி கேமராவால் ஸ்கேன் செய்யவும்.")}</li>
                <li>{t("Wait for “Connected”, then send yourself a test message below.", "“Connected” என்று வரும் வரை காத்திருந்து, கீழே உங்களுக்கே சோதனை செய்தி அனுப்பவும்.")}</li>
                <li>{t("Keep this page open while pairing. If it shows disconnected, tap Reconnect and scan the fresh QR.", "இணைக்கும் போது இந்தப் பக்கத்தைத் திறந்து வைக்கவும். துண்டிக்கப்பட்டால் Reconnect தட்டி புதிய QR-ஐ ஸ்கேன் செய்யவும்.")}</li>
              </ol>
              <div className="flex gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm leading-relaxed">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <div>
                  <p className="font-semibold">{t("Please use responsibly — no bulk messages", "பொறுப்புடன் பயன்படுத்தவும் — மொத்த செய்திகள் வேண்டாம்")}</p>
                  <p className="mt-1 text-muted-foreground">
                    {t(
                      "This links your number like WhatsApp Web. It is meant only for bills, receipts and reminders to customers/suppliers who already do business with you. Bulk or marketing messages can get your number restricted or banned by WhatsApp. Messages are paced one-by-one with a daily cap for safety. For high-volume or marketing use, the official WhatsApp Business Platform is the safer long-term option.",
                      "இது WhatsApp Web போல உங்கள் எண்ணை இணைக்கிறது. உங்களுடன் ஏற்கனவே வணிகம் செய்யும் வாடிக்கையாளர்கள்/சப்ளையர்களுக்கு பில், ரசீது, நினைவூட்டல்களுக்கு மட்டுமே. மொத்த அல்லது சந்தைப்படுத்தல் செய்திகள் உங்கள் எண்ணை WhatsApp தடை செய்ய வழிவகுக்கும். பாதுகாப்பிற்காக செய்திகள் ஒவ்வொன்றாக இடைவெளியுடனும் தினசரி வரம்புடனும் அனுப்பப்படும்.",
                    )}
                  </p>
                </div>
              </div>
              <div className="flex gap-3 rounded-xl border p-4 text-sm leading-relaxed">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                <p className="text-muted-foreground">
                  {t(
                    "Only the shop admin can connect/disconnect or see the QR code. The linked session is stored encrypted on the server. Disconnecting here unlinks the device and deletes the saved session.",
                    "கடை நிர்வாகி மட்டுமே இணைக்க/துண்டிக்க அல்லது QR குறியீட்டைப் பார்க்க முடியும். இணைக்கப்பட்ட அமர்வு சர்வரில் மறைகுறியாக்கப்பட்டு சேமிக்கப்படும்.",
                  )}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Activities */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t("3. Which activities send WhatsApp?", "3. எந்த செயல்பாடுகள் WhatsApp அனுப்ப வேண்டும்?")}</CardTitle>
          <CardDescription>
            {t(
              "Each activity can be turned on/off. Templates (Tamil/English) are managed in WA Templates.",
              "ஒவ்வொரு செயல்பாட்டையும் இயக்க/அணைக்கலாம். வார்ப்புருக்கள் WA Templates-இல் நிர்வகிக்கப்படும்.",
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          {WHATSAPP_ACTIVITY_META.map((meta) => (
            <div key={meta.key} className="flex items-start justify-between gap-3 rounded-xl border p-4">
              <div>
                <p className="font-medium leading-snug">{language === "ta" ? meta.labelTa : meta.labelEn}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  {language === "ta" ? meta.descriptionTa : meta.descriptionEn}
                </p>
              </div>
              <Switch
                checked={activities[meta.key]}
                onCheckedChange={(checked) => setActivities((a) => ({ ...a, [meta.key]: checked }))}
                aria-label={meta.labelEn}
              />
            </div>
          ))}
          <div className="flex items-start justify-between gap-3 rounded-xl border p-4 sm:col-span-2">
            <div>
              <p className="font-medium leading-snug">{t("Customer WhatsApp bot", "வாடிக்கையாளர் WhatsApp bot")}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {t("Customers can message this WhatsApp number (text or voice note, Tamil/English) to ask their outstanding, purchases on a date, bill PDF or payment link. Only the customer's own account is shown, matched by mobile number.", "வாடிக்கையாளர்கள் இந்த WhatsApp எண்ணுக்கு (text அல்லது voice note, தமிழ்/English) நிலுவை, தேதி வாரியாக வாங்கியவை, பில் PDF, payment link கேட்கலாம். Mobile எண்ணால் அடையாளம் கண்டு அவர்களின் கணக்கு மட்டும் காட்டப்படும்.")}
              </p>
            </div>
            <Switch checked={botEnabled} aria-label="Customer WhatsApp bot" onCheckedChange={async (checked) => {
              setBotEnabled(checked);
              // Auto-save immediately: the separate Save button below
              // was easy to miss, leaving the bot silently OFF.
              try {
                const res = await apiRequest("POST", `/api/whatsapp/settings/${shopId}`, {
                  provider, isEnabled, defaultLanguage, activities,
                  sendDelayMs: Math.round(sendDelaySec * 1000), dailyCap,
                  botEnabled: checked,
                  botAdminMobiles,
                });
                await res.json();
                toast({ description: checked
                  ? t("Customer WhatsApp bot ON", "வாடிக்கையாளர் WhatsApp bot ON")
                  : t("Customer WhatsApp bot OFF", "வாடிக்கையாளர் WhatsApp bot OFF") });
                invalidate();
              } catch (e: any) {
                setBotEnabled(!checked);
                toast({ variant: "destructive", description: e.message || "Failed to save settings" });
              }
            }} />
            <div className="mt-4 space-y-2 sm:col-span-2">
              <Label>{t("Admin mobiles (bot)", "Admin mobile எண்கள் (bot)")}</Label>
              <Input
                value={botAdminMobiles}
                onChange={(e) => setBotAdminMobiles(e.target.value)}
                placeholder="9876543210, 8765432109"
                inputMode="tel"
              />
              <p className="text-sm text-muted-foreground">
                {t("These numbers (and shop admin logins) can message the shop WhatsApp with a customer name — e.g. \"GM Round Road balance?\" — and get that customer's balance, recent bills and collections. Save settings after editing.", "இந்த எண்கள் (மற்றும் shop admin login) shop WhatsApp-க்கு customer பெயர் சொல்லி — \"GM Round Road balance?\" — கேட்டால் அந்த customer-இன் நிலுவை, சமீபத்திய பில்கள், வசூல் கிடைக்கும். திருத்திய பிறகு Save செய்யுங்கள்.")}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Language + pacing + save */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t("4. Language & safe sending pace", "4. மொழி & பாதுகாப்பான அனுப்பும் வேகம்")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label>{t("Default message language", "இயல்புநிலை செய்தி மொழி")}</Label>
              <Select value={defaultLanguage} onValueChange={(v) => setDefaultLanguage(v as "tamil" | "english")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="tamil">தமிழ் (Tamil)</SelectItem>
                  <SelectItem value="english">English</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{t("Gap between messages (seconds)", "செய்திகளுக்கு இடையே இடைவெளி (வினாடிகள்)")}</Label>
              <Input type="number" min={1} max={60} value={sendDelaySec} onChange={(e) => setSendDelaySec(Number(e.target.value))} />
              <p className="text-xs text-muted-foreground">{t("Recommended: 5 seconds or more.", "பரிந்துரை: 5 வினாடிகள் அல்லது அதற்கு மேல்.")}</p>
            </div>
            <div className="space-y-2">
              <Label>{t("Daily message cap", "தினசரி செய்தி வரம்பு")}</Label>
              <Input type="number" min={1} max={2000} value={dailyCap} onChange={(e) => setDailyCap(Number(e.target.value))} />
              <p className="text-xs text-muted-foreground">{t("Recommended: 200/day for a shop number. Extra messages stay queued for tomorrow.", "பரிந்துரை: கடை எண்ணுக்கு 200/நாள். கூடுதல் செய்திகள் நாளைக்கு வரிசையில் இருக்கும்.")}</p>
            </div>
          </div>
          <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending} className="bg-emerald-600 hover:bg-emerald-700">
            {saveMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {t("Save WhatsApp settings", "WhatsApp அமைப்புகளைச் சேமி")}
          </Button>
        </CardContent>
      </Card>

      {/* Test + recent messages */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">{t("Send a test message", "சோதனை செய்தி அனுப்பவும்")}</CardTitle>
            <CardDescription>
              {t("Send to your own number first to confirm delivery.", "விநியோகத்தை உறுதிப்படுத்த முதலில் உங்கள் சொந்த எண்ணுக்கு அனுப்பவும்.")}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-2">
              <Label>{t("Your mobile number", "உங்கள் மொபைல் எண்")}</Label>
              <Input value={testMobile} onChange={(e) => setTestMobile(e.target.value)} placeholder="98765 43210" inputMode="tel" />
            </div>
            <div className="space-y-2">
              <Label>{t("Message (optional)", "செய்தி (விருப்பம்)")}</Label>
              <Input value={testMessage} onChange={(e) => setTestMessage(e.target.value)} placeholder={t("Hello! Test from your shop.", "வணக்கம்! உங்கள் கடையிலிருந்து சோதனை.")} />
            </div>
            {webStatus?.state !== "connected" && (
              <p className="text-sm text-amber-600">{t("Connect WhatsApp above first — test sending unlocks when status shows Connected.", "முதலில் மேலே WhatsApp-ஐ இணைக்கவும் — Connected என்று காட்டும்போது சோதனை அனுப்பலாம்.")}</p>
            )}
            <Button onClick={() => testMutation.mutate()} disabled={testMutation.isPending || !testMobile || webStatus?.state !== "connected"} variant="outline">
              {testMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
              {t("Send test message", "சோதனை செய்தி அனுப்பு")}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">{t("Recent WhatsApp messages", "சமீபத்திய WhatsApp செய்திகள்")}</CardTitle>
            <CardDescription>{t("Queued → sent/failed, with recipient numbers masked.", "வரிசையில் → அனுப்பப்பட்டது/தோல்வி, எண்கள் மறைக்கப்பட்டுள்ளன.")}</CardDescription>
          </CardHeader>
          <CardContent>
            {messagesQuery.data && messagesQuery.data.length > 0 ? (
              <WhatsAppHistoryList rows={messagesQuery.data.slice(0, 12)} shopId={shopId ?? undefined} onChanged={() => messagesQuery.refetch()} />
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {t("No WhatsApp messages yet. Bills and receipts will appear here.", "இன்னும் WhatsApp செய்திகள் இல்லை. பில்கள் மற்றும் ரசீதுகள் இங்கே தோன்றும்.")}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
