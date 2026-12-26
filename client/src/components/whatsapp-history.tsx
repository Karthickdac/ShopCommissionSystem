import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/language-context";

export interface WhatsAppMessageLogRow {
  id: number;
  activity: string;
  provider?: string;
  recipient: string;
  recipientName?: string | null;
  recipientEnglishName?: string | null;
  status: string;
  attempts?: number;
  error: string | null;
  providerMessageId?: string | null;
  queuedAt?: string;
  sentAt: string | null;
  createdAt: string;
  updatedAt?: string | null;
}

const ACTIVITY_LABELS: Record<string, [string, string]> = {
  sale_bill: ["Sale bill", "விற்பனை பில்"],
  consolidated_bill: ["Consolidated bill", "ஒருங்கிணைந்த பில்"],
  collection_receipt: ["Collection receipt", "வசூல் ரசீது"],
  customer_reminder: ["Customer reminder", "வாடிக்கையாளர் நினைவூட்டல்"],
  supplier_bill: ["Supplier bill", "சப்ளையர் பில்"],
  supplier_payment_reminder: ["Supplier payment reminder", "சப்ளையர் கட்டண நினைவூட்டல்"],
  daily_summary: ["Daily summary", "தினசரி சுருக்கம்"],
  test: ["Test", "சோதனை"],
  custom: ["Message", "செய்தி"],
};

const STATUS_LABELS: Record<string, [string, string]> = {
  queued: ["Queued", "வரிசையில்"],
  sending: ["Sending", "அனுப்புகிறது"],
  sent: ["Sent", "அனுப்பப்பட்டது"],
  failed: ["Failed", "தோல்வி"],
  skipped: ["Skipped", "தவிர்க்கப்பட்டது"],
};

/** Always Asia/Kolkata, regardless of the viewer's device timezone. */
export function formatIST(value: string | null | undefined): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case "sent":
      return "bg-emerald-600 hover:bg-emerald-600 text-white";
    case "sending":
      return "bg-blue-600 hover:bg-blue-600 text-white";
    case "failed":
      return "bg-red-600 hover:bg-red-600 text-white";
    case "skipped":
      return "bg-amber-500 hover:bg-amber-500 text-white";
    default:
      return "";
  }
}

/**
 * Recent WhatsApp message history, newest first (server orders by
 * createdAt desc, id desc). Shows who it went to (customer/supplier name
 * when known), masked number, IST queued/sent times, and a truthful
 * status — "Sent" only for rows the provider accepted.
 */
export function WhatsAppHistoryList({ rows, shopId, onChanged }: { rows: WhatsAppMessageLogRow[]; shopId?: number; onChanged?: () => void }) {
  const [retrying, setRetrying] = useState<number | null>(null);
  const retry = async (id: number) => {
    if (!shopId) return;
    setRetrying(id);
    try {
      await fetch(`/api/whatsapp/messages/${shopId}/${id}/retry`, { method: "POST", credentials: "include" });
      onChanged?.();
    } finally { setRetrying(null); }
  };
  const { t, language } = useLanguage();
  const sorted = [...rows].sort((a, b) => {
    const byTime = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    return byTime !== 0 ? byTime : b.id - a.id;
  });
  return (
    <ul className="divide-y">
      {sorted.map((row) => {
        const activity = ACTIVITY_LABELS[row.activity]
          ? t(ACTIVITY_LABELS[row.activity][0], ACTIVITY_LABELS[row.activity][1])
          : row.activity.replace(/_/g, " ");
        const name =
          language === "ta"
            ? row.recipientName || row.recipientEnglishName
            : row.recipientEnglishName || row.recipientName;
        const statusLabel = STATUS_LABELS[row.status]
          ? t(STATUS_LABELS[row.status][0], STATUS_LABELS[row.status][1])
          : row.status;
        return (
          <li key={row.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
            <div className="min-w-0">
              <p className="truncate font-medium">
                {activity}
                {name ? <span className="ml-2">{name}</span> : null}
                <span className="ml-2 font-normal text-muted-foreground">{row.recipient}</span>
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {formatIST(row.createdAt)}
                {row.status === "sent" && row.sentAt
                  ? ` · ${t("Sent", "அனுப்பப்பட்டது")} ${formatIST(row.sentAt)}`
                  : ""}
                {row.error ? ` · ${row.error}` : ""}
              </p>
            </div>
            <span className="flex shrink-0 items-center gap-2">
              {shopId && (row.status === "queued" || row.status === "failed") ? (
                <Button size="sm" variant="outline" disabled={retrying === row.id} onClick={() => retry(row.id)}>
                  {retrying === row.id ? t("Sending…", "அனுப்புகிறது…") : t("Retry", "மீண்டும் முயற்சி")}
                </Button>
              ) : null}
              <Badge
                variant={row.status === "queued" ? "secondary" : "default"}
                className={statusBadgeClass(row.status)}
              >
                {statusLabel}
              </Badge>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
