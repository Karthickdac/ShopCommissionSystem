import { lazy, Suspense } from "react";
import { useLocation } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { WhatsAppHistoryList, type WhatsAppMessageLogRow } from "@/components/whatsapp-history";
import { QrCode, BellRing, MessageSquareText, History } from "lucide-react";

const ConnectionTab = lazy(() => import("@/pages/WhatsAppSettings"));
const NotificationsTab = lazy(() => import("@/components/sms-notifications").then((m) => ({ default: m.SMSNotifications })));
const TemplatesTab = lazy(() => import("@/components/whatsapp-templates").then((m) => ({ default: m.WhatsAppTemplates })));

/** One WhatsApp hub: Connection / Notifications / Templates / Log.
 *  Old /whatsapp-settings, /sms-notifications, /whatsapp-templates, /whatsapp-test redirect here. */
export default function WhatsAppHubPage() {
  const { t } = useLanguage();
  const [, setLocation] = useLocation();
  const segment = window.location.pathname.split("/")[2];
  const tab = segment || new URLSearchParams(window.location.search).get("tab") || "connection";
  const tabs = [
    { key: "connection", label: t("Connection", "இணைப்பு"), icon: QrCode },
    { key: "notifications", label: t("Notifications", "அறிவிப்புகள்"), icon: BellRing },
    { key: "templates", label: t("WhatsApp Templates", "WhatsApp டெம்ப்ளேட்"), icon: MessageSquareText },
    { key: "log", label: t("Message Log", "செய்தி பதிவு"), icon: History },
  ];
  const active = tabs.some((x) => x.key === tab) ? tab : "connection";
  return (
    <div className="space-y-4">
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist" aria-label="WhatsApp">
        {tabs.map((x) => (
          <button key={x.key} type="button" role="tab" aria-selected={active === x.key}
            onClick={() => setLocation(`/whatsapp/${x.key}`)}
            className={`flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition-colors ${
              active === x.key ? "bg-teal-600 text-white shadow-sm" : "bg-white text-slate-600 border hover:border-teal-300"}`}>
            <x.icon className="h-4 w-4" />{x.label}
          </button>
        ))}
      </div>
      <Suspense fallback={<div className="ent-loading min-h-[40vh]"><span className="h-8 w-8 animate-spin rounded-full border-[3px] border-teal-100 border-t-teal-600" /></div>}>
        {active === "connection" && <ConnectionTab />}
        {active === "notifications" && <NotificationsTab />}
        {active === "templates" && <TemplatesTab />}
        {active === "log" && <MessageLog />}
      </Suspense>
    </div>
  );
}

function MessageLog() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const qc = useQueryClient();
  const shopId = user?.shopId;
  const { data: rows = [], isLoading } = useQuery<WhatsAppMessageLogRow[]>({
    queryKey: ["whatsapp-messages", shopId],
    enabled: Boolean(shopId),
    queryFn: async () => {
      const res = await fetch(`/api/whatsapp/messages/${shopId}?limit=50`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load messages");
      return res.json();
    },
  });
  return (
    <Card>
      <CardHeader><CardTitle className="text-lg">{t("Recent WhatsApp messages", "சமீபத்திய WhatsApp செய்திகள்")}</CardTitle></CardHeader>
      <CardContent>
        {isLoading
          ? <p className="py-6 text-center text-sm text-slate-500">{t("Loading…", "ஏற்றுகிறது…")}</p>
          : rows.length === 0
            ? <p className="py-6 text-center text-sm text-slate-500">{t("No messages yet.", "இன்னும் செய்திகள் இல்லை.")}</p>
            : <WhatsAppHistoryList rows={rows} shopId={shopId ?? undefined} onChanged={() => qc.invalidateQueries({ queryKey: ["whatsapp-messages", shopId] })} />}
      </CardContent>
    </Card>
  );
}
