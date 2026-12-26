// WhatsApp provider + activity definitions shared by client and server.

export const WHATSAPP_PROVIDERS = ["whatsapp_web", "mtech", "none"] as const;
export type WhatsAppProviderName = (typeof WHATSAPP_PROVIDERS)[number];

export const WHATSAPP_ACTIVITIES = [
  "sale_bill",
  "consolidated_bill",
  "collection_receipt",
  "customer_reminder",
  "supplier_bill",
  "supplier_payment_reminder",
  "daily_summary",
  "test",
  "custom",
] as const;
export type WhatsAppActivity = (typeof WHATSAPP_ACTIVITIES)[number];

/** Activities the shop admin can toggle (test/custom are manual admin actions). */
export const TOGGLEABLE_ACTIVITIES = [
  "sale_bill",
  "consolidated_bill",
  "collection_receipt",
  "customer_reminder",
  "supplier_bill",
  "supplier_payment_reminder",
  "daily_summary",
] as const;
export type ToggleableWhatsAppActivity = (typeof TOGGLEABLE_ACTIVITIES)[number];

export interface WhatsAppActivityMeta {
  key: ToggleableWhatsAppActivity;
  labelEn: string;
  labelTa: string;
  descriptionEn: string;
  descriptionTa: string;
  /** Column on whatsapp_settings that gates this activity. */
  settingField:
    | "billNotificationEnabled"
    | "consolidatedBillEnabled"
    | "collectionConfirmationEnabled"
    | "customerReminderEnabled"
    | "supplierBillEnabled"
    | "supplierPaymentReminderEnabled"
    | "dailySummaryEnabled";
}

export const WHATSAPP_ACTIVITY_META: WhatsAppActivityMeta[] = [
  {
    key: "sale_bill",
    labelEn: "Sale bill",
    labelTa: "விற்பனை பில்",
    descriptionEn: "Bill confirmation to the customer after a sale (POS / manual).",
    descriptionTa: "விற்பனைக்குப் பிறகு வாடிக்கையாளருக்கு பில் உறுதிப்படுத்தல்.",
    settingField: "billNotificationEnabled",
  },
  {
    key: "consolidated_bill",
    labelEn: "Consolidated daily bill",
    labelTa: "ஒருங்கிணைந்த தினசரி பில்",
    descriptionEn: "One combined bill for all of a customer's sales on a day.",
    descriptionTa: "ஒரு நாளில் வாடிக்கையாளரின் அனைத்து விற்பனைகளுக்கும் ஒரே பில்.",
    settingField: "consolidatedBillEnabled",
  },
  {
    key: "collection_receipt",
    labelEn: "Collection receipt",
    labelTa: "வசூல் ரசீது",
    descriptionEn: "Payment receipt when money is collected from a customer.",
    descriptionTa: "வாடிக்கையாளரிடம் பணம் வசூலிக்கும் போது ரசீது.",
    settingField: "collectionConfirmationEnabled",
  },
  {
    key: "customer_reminder",
    labelEn: "Customer balance reminder",
    labelTa: "வாடிக்கையாளர் நிலுவை நினைவூட்டல்",
    descriptionEn: "Outstanding-balance / payment reminder to customers.",
    descriptionTa: "வாடிக்கையாளர்களுக்கு நிலுவைத் தொகை நினைவூட்டல்.",
    settingField: "customerReminderEnabled",
  },
  {
    key: "supplier_bill",
    labelEn: "Supplier / commission bill",
    labelTa: "சப்ளையர் / கமிஷன் பில்",
    descriptionEn: "Commission bill (sales total, commission, charges, net) to the supplier.",
    descriptionTa: "சப்ளையருக்கு கமிஷன் பில் (மொத்தம், கமிஷன், கட்டணங்கள், நிகரம்).",
    settingField: "supplierBillEnabled",
  },
  {
    key: "supplier_payment_reminder",
    labelEn: "Supplier payment reminder",
    labelTa: "சப்ளையர் பணம் நினைவூட்டல்",
    descriptionEn: "Balance-to-pay summary sent to the supplier.",
    descriptionTa: "சப்ளையருக்கு செலுத்த வேண்டிய இருப்பு சுருக்கம்.",
    settingField: "supplierPaymentReminderEnabled",
  },
  {
    key: "daily_summary",
    labelEn: "Daily summary to admin",
    labelTa: "நிர்வாகிக்கு தினசரி சுருக்கம்",
    descriptionEn: "Daily sales / collections / outstanding summary to the admin number.",
    descriptionTa: "நிர்வாகி எண்ணுக்கு தினசரி விற்பனை / வசூல் / நிலுவை சுருக்கம்.",
    settingField: "dailySummaryEnabled",
  },
];

export type WhatsAppActivityToggles = Record<ToggleableWhatsAppActivity, boolean>;

export const DEFAULT_ACTIVITY_TOGGLES: WhatsAppActivityToggles = {
  sale_bill: true,
  consolidated_bill: true,
  collection_receipt: true,
  customer_reminder: true,
  supplier_bill: true,
  supplier_payment_reminder: true,
  daily_summary: true,
};

/** Conservative anti-ban defaults: one message every 5s per shop, 200/day — low-volume transactional use only, no bulk/marketing. */
export const DEFAULT_SEND_DELAY_MS = 5000;
export const DEFAULT_DAILY_CAP = 200;
export const MIN_SEND_DELAY_MS = 1000;
export const MAX_SEND_DELAY_MS = 60000;
export const MIN_DAILY_CAP = 1;
export const MAX_DAILY_CAP = 2000;

export type WhatsAppConnectionState =
  | "disconnected"
  | "connecting"
  | "waiting_for_scan"
  | "connected"
  | "error";

export interface ProviderSelectionInput {
  provider?: string | null;
  isEnabled?: boolean | null;
  mtechInstanceId?: string | null;
  hasMtechToken?: boolean;
  webPaired?: boolean;
}

export type ProviderSelection =
  | { ready: true; provider: "whatsapp_web" | "mtech" }
  | { ready: false; provider: WhatsAppProviderName; reason: string };

/** Which provider will actually send for a shop, and why not if none. */
export function selectProvider(input: ProviderSelectionInput): ProviderSelection {
  const provider = (WHATSAPP_PROVIDERS as readonly string[]).includes(input.provider || "")
    ? (input.provider as WhatsAppProviderName)
    : "whatsapp_web";
  if (!input.isEnabled || provider === "none") {
    return { ready: false, provider, reason: "WhatsApp is disabled for this shop" };
  }
  if (provider === "whatsapp_web") {
    return input.webPaired
      ? { ready: true, provider }
      : { ready: false, provider, reason: "WhatsApp Web is not connected yet — scan the QR code in WhatsApp settings" };
  }
  return input.mtechInstanceId && input.hasMtechToken
    ? { ready: true, provider: "mtech" }
    : { ready: false, provider: "mtech", reason: "MTech instance ID / access token not configured" };
}
