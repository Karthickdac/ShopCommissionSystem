import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import {
  Activity, AlertTriangle, Building2, CalendarClock, CheckCircle2, Clock, Copy,
  Download, Eye, FileSpreadsheet, HeartPulse, IndianRupee, KeyRound, Loader2,
  Megaphone, MessageCircle, PauseCircle, Pencil, PlayCircle, Plus, Power,
  Receipt, RefreshCw, ScrollText, Search, Settings2, ShieldCheck,
  SlidersHorizontal, Trash2, TrendingUp, UserPlus, Users, Wallet,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { PlaceholderPriceNote } from "@/components/plan-cards";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { apiJson, apiRequest, queryClient } from "@/lib/queryClient";
import {
  formatDate, formatPaise, normalizeFeatures, normalizeList, normalizePlan,
  normalizePlans, normalizeUsage, type Plan, type SubscriptionInfo, type TenantInfo,
} from "@/types/api";
import { TRADE_TYPES, TRADE_TYPE_INFO, type TradeType } from "@shared/trade-types";

/* Defensive shapes: backend payloads may nest or flatten these fields. */
type Raw = Record<string, unknown>;
interface TenantRow extends TenantInfo {
  subscription?: SubscriptionInfo | null;
  plan?: unknown;
  effectiveStatus?: string;
  shopsCount?: number;
  usersCount?: number;
  usage?: unknown;
  whatsappConnected?: boolean;
}
interface TenantDetail {
  tenant?: TenantRow;
  subscription?: SubscriptionInfo | null;
  plan?: unknown;
  shops?: Raw[];
  users?: Raw[];
  usage?: unknown;
  invoices?: Raw[];
  payments?: Raw[];
  whatsapp?: Raw[];
  featureFlags?: Raw | null;
  limitOverrides?: Raw | null;
  audit?: Raw[];
}
interface Overview {
  counts?: Record<string, number>;
  tenantsTotal?: number;
  active?: number;
  trial?: number;
  pastDue?: number;
  suspended?: number;
  mrrPaise?: number;
  revenueTotalPaise?: number; revenueCollectedPaise?: number;
  revenueMonthPaise?: number; revenueThisMonthPaise?: number;
  pendingInvoices?: number; invoicesPending?: number;
  paidInvoices?: number; invoicesPaid?: number;
  trialConversionPct?: number; trialConversionPercent?: number;
  expiringTrials7d?: number;
  newShops30d?: number;
  whatsappConnectedShops?: number;
  byPlan?: Record<string, number> | Raw[];
  byStatus?: Record<string, number> | Raw[];
  byTrade?: Record<string, number> | Raw[];
  recentAudit?: Raw[];
}
interface AnnouncementRow {
  id: number | string;
  titleEn?: string | null;
  titleTa?: string | null;
  bodyEn?: string | null;
  bodyTa?: string | null;
  severity?: string | null;
  isActive?: boolean | null;
  createdAt?: string | null;
}
interface PlatformSettings {
  signupEnabled?: boolean;
  maintenanceMode?: boolean;
  whatsappEnabled?: boolean;
  [key: string]: unknown;
}
interface SecretOnce {
  title: string;
  username?: string;
  password: string;
  note?: string;
}

const asRecord = (v: unknown): Raw =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {};
const str = (v: unknown): string => (v === null || v === undefined ? "" : String(v));
const numOr = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const statusChip = (status?: string | null) => {
  const s = String(status ?? "").toLowerCase();
  if (["active", "paid", "connected", "open", "ok", "healthy", "success", "completed"].includes(s)) return "ent-chip-success";
  if (["trialing", "trial", "info", "qr_pending", "connecting"].includes(s)) return "ent-chip-info";
  if (["past_due", "grace", "pending", "warning", "unpaid", "overdue"].includes(s)) return "ent-chip-warning";
  if (["suspended", "cancelled", "canceled", "expired", "read_only", "failed", "disconnected", "critical", "error", "down"].includes(s)) return "ent-chip-danger";
  return "ent-chip-neutral";
};
const planNameOf = (row: { plan?: unknown; subscription?: SubscriptionInfo | null }) =>
  normalizePlan(row.plan)?.name ?? row.subscription?.planCode ?? "-";
const statusOf = (row: TenantRow) =>
  row.effectiveStatus ?? row.subscription?.effectiveStatus ?? row.subscription?.status ?? row.status ?? "-";
const renewalOf = (row: TenantRow) =>
  row.subscription?.trialEndsAt ?? row.subscription?.currentPeriodEnd ?? null;
const tradeLabelOf = (code: unknown, lang: string): string => {
  const info = TRADE_TYPE_INFO[str(code) as TradeType];
  if (!info) return str(code).replace(/_/g, " ") || "-";
  return lang === "ta" ? info.labelTa : info.labelEn;
};
/** Breakdown payloads arrive either as {key: count} or [{key/name/code, count}]. */
const breakdownEntries = (raw: Overview["byTrade"]): Array<[string, number]> => {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .map((r): [string, number] => [
        str(r.tradeType ?? r.planCode ?? r.status ?? r.key ?? r.code ?? r.name),
        numOr(r.count ?? r.total ?? r.value),
      ])
      .filter(([k]) => k);
  }
  return Object.entries(raw).map(([k, v]): [string, number] => [k, numOr(v)]);
};

const STATUS_OPTIONS = ["active", "trialing", "past_due", "grace", "suspended", "expired", "cancelled", "read_only"];
const PAYMENT_METHODS = ["upi", "cash", "bank_transfer", "razorpay", "card", "cheque", "other"];
const FEATURE_KEYS: Array<[string, string, string]> = [
  ["multiShop", "Multi-branch", "பல கிளைகள்"],
  ["whatsappWeb", "WhatsApp Web (QR)", "WhatsApp Web (QR)"],
  ["reportsPdf", "PDF reports", "PDF அறிக்கைகள்"],
  ["ocr", "OCR", "OCR"],
  ["staffLabour", "Staff & labour", "பணியாளர் & தொழிலாளர்"],
  ["vehicles", "Vehicles & loads", "வாகனங்கள் & லோடுகள்"],
  ["profitLoss", "Profit & Loss", "இலாப நட்டம்"],
  ["prioritySupport", "Priority support", "முன்னுரிமை ஆதரவு"],
];
const LIMIT_KEYS: Array<[string, string, string]> = [
  ["maxShops", "Max branches", "அதிகபட்ச கிளைகள்"],
  ["maxUsers", "Max users", "அதிகபட்ச பயனர்கள்"],
  ["maxBillsPerMonth", "Max bills / month", "அதிகபட்ச பில்கள் / மாதம்"],
  ["maxWhatsappPerMonth", "Max WhatsApp / month", "அதிகபட்ச WhatsApp / மாதம்"],
];

function useDownload() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [busyUrl, setBusyUrl] = useState<string | null>(null);
  const download = async (url: string, filename: string) => {
    setBusyUrl(url);
    try {
      const res = await apiRequest("GET", url);
      const blob = await res.blob();
      const disposition = res.headers.get("content-disposition") ?? "";
      const serverName = /filename="?([^";]+)"?/i.exec(disposition)?.[1];
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = serverName || filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
      toast({ title: t("Download started", "பதிவிறக்கம் தொடங்கியது"), description: serverName || filename });
    } catch (err) {
      toast({
        title: t("Export failed", "ஏற்றுமதி தோல்வி"),
        description: err instanceof Error ? err.message : String(err),
        variant: "destructive",
      });
    } finally {
      setBusyUrl(null);
    }
  };
  return { download, busyUrl };
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function Field({ label, htmlFor, children, className }: {
  label: string; htmlFor?: string; children: React.ReactNode; className?: string;
}) {
  return (
    <div className={`space-y-1.5 ${className ?? ""}`}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

function ErrorRetry({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useLanguage();
  return (
    <p className="ent-error" role="alert">
      {message}{" "}
      <button type="button" className="font-bold underline" onClick={onRetry}>
        {t("Retry", "மீண்டும் முயற்சி")}
      </button>
    </p>
  );
}

/** Temporary password shown exactly once, with copy buttons. */
function SecretOnceDialog({ secret, onClose }: { secret: SecretOnce | null; onClose: () => void }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const copy = async (text: string) => {
    const ok = await copyToClipboard(text);
    toast(ok
      ? { title: t("Copied", "நகலெடுக்கப்பட்டது") }
      : { title: t("Copy failed — select and copy manually", "நகல் தோல்வி — கைமுறையாக நகலெடுக்கவும்"), variant: "destructive" });
  };
  const row = (label: string, value: string) => (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <div className="flex gap-2">
        <Input readOnly value={value} className="h-11 font-mono text-sm" onFocus={(e) => e.target.select()} aria-label={label} />
        <Button type="button" variant="outline" className="h-11 shrink-0" onClick={() => copy(value)}>
          <Copy className="mr-1 h-4 w-4" />{t("Copy", "நகல்")}
        </Button>
      </div>
    </div>
  );
  return (
    <Dialog open={secret !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-teal-700" />{secret?.title}
          </DialogTitle>
          <DialogDescription>
            {t(
              "This temporary password is shown only once. Copy it now and share it with the shop owner; they will be asked to change it on first login.",
              "இந்தத் தற்காலிக கடவுச்சொல் ஒரு முறை மட்டுமே காட்டப்படும். இப்போதே நகலெடுத்து கடை உரிமையாளரிடம் கொடுக்கவும்; முதல் உள்நுழைவில் மாற்றக் கேட்கப்படும்.",
            )}
            {secret?.note ? ` ${secret.note}` : ""}
          </DialogDescription>
        </DialogHeader>
        {secret && (
          <div className="space-y-4">
            {secret.username && row(t("Username / mobile", "பயனர் பெயர் / மொபைல்"), secret.username)}
            {row(t("Temporary password", "தற்காலிக கடவுச்சொல்"), secret.password)}
            {secret.username && (
              <Button
                type="button" variant="outline" className="w-full"
                onClick={() => copy(`${t("Username", "பயனர் பெயர்")}: ${secret.username}\n${t("Temporary password", "தற்காலிக கடவுச்சொல்")}: ${secret.password}`)}
              >
                <Copy className="mr-2 h-4 w-4" />{t("Copy both (for WhatsApp)", "இரண்டையும் நகலெடு (WhatsApp-க்கு)")}
              </Button>
            )}
          </div>
        )}
        <DialogFooter>
          <Button className="bg-teal-600 text-white hover:bg-teal-700" onClick={onClose}>
            {t("I have saved it", "சேமித்துவிட்டேன்")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type ActionKind = "suspend" | "reactivate" | "extend-trial" | "change-plan" | "activate";

export default function PlatformPage() {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const { isPlatformAdmin } = useAuth();
  const [, setLocation] = useLocation();
  const { download, busyUrl } = useDownload();

  const [tab, setTab] = useState("tenants");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [planFilter, setPlanFilter] = useState("all");
  const [tradeFilter, setTradeFilter] = useState("all");
  const [auditTenantFilter, setAuditTenantFilter] = useState("all");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [action, setAction] = useState<{ kind: ActionKind; tenant: TenantRow } | null>(null);
  const [actionForm, setActionForm] = useState({ reason: "", days: "7", planCode: "starter", months: "1", amountRupees: "", note: "" });
  const [secret, setSecret] = useState<SecretOnce | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    businessName: "", ownerName: "", mobile: "", email: "", city: "", address: "",
    state: "", gstNumber: "", tradeType: "general_commission", shopName: "",
    planCode: "trial", months: "1",
  });
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    name: "", ownerName: "", mobile: "", email: "", city: "", address: "",
    state: "", gstNumber: "", tradeType: "general_commission",
  });
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentForm, setPaymentForm] = useState({
    amountRupees: "", method: "upi", note: "", planCode: "none", months: "1", activate: true,
  });
  const [userAction, setUserAction] = useState<{ kind: "reset" | "toggle"; user: Raw } | null>(null);
  // One idempotency key per dialog open: double-tap / retry of Activate or
  // Record payment returns the same invoice, never a duplicate paid one.
  const actionIdemKey = useRef("");
  const paymentIdemKey = useRef("");
  const newIdemKey = () =>
    (globalThis.crypto?.randomUUID?.() ?? `idem-${Date.now()}-${Math.random().toString(36).slice(2)}`);

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(id);
  }, [search]);

  const tenantQueryString = useMemo(() => {
    const q = new URLSearchParams();
    if (debouncedSearch) q.set("search", debouncedSearch);
    if (statusFilter !== "all") q.set("status", statusFilter);
    if (planFilter !== "all") q.set("plan", planFilter);
    if (tradeFilter !== "all") q.set("tradeType", tradeFilter);
    const s = q.toString();
    return s ? `?${s}` : "";
  }, [debouncedSearch, statusFilter, planFilter, tradeFilter]);

  const overview = useQuery({
    queryKey: ["/api/platform/overview"],
    queryFn: () => apiJson<Overview>("GET", "/api/platform/overview"),
    enabled: isPlatformAdmin,
    retry: false,
  });
  const tenants = useQuery({
    queryKey: ["/api/platform/tenants", tenantQueryString],
    queryFn: async (): Promise<TenantRow[]> => {
      const rows = normalizeList<Raw>(await apiJson("GET", `/api/platform/tenants${tenantQueryString}`), "tenants");
      return rows.map((row) => {
        const tenant = asRecord(row.tenant ?? row.business ?? row.shop);
        return { ...tenant, ...row, id: (tenant.id ?? row.id) as number } as TenantRow;
      });
    },
    enabled: isPlatformAdmin,
    retry: false,
  });
  const detail = useQuery({
    queryKey: ["/api/platform/tenants", "detail", selectedId],
    queryFn: () => apiJson<TenantDetail>("GET", `/api/platform/tenants/${selectedId}`),
    enabled: isPlatformAdmin && selectedId !== null,
    retry: false,
  });
  const platformPlans = useQuery({
    queryKey: ["/api/platform/plans"],
    queryFn: async (): Promise<Plan[]> => normalizePlans(await apiJson("GET", "/api/platform/plans")),
    enabled: isPlatformAdmin,
    retry: false,
  });
  const audit = useQuery({
    queryKey: ["/api/platform/audit", auditTenantFilter],
    queryFn: async () => {
      const q = auditTenantFilter === "all" ? "?limit=100" : `?limit=100&tenantId=${encodeURIComponent(auditTenantFilter)}`;
      return normalizeList<Raw>(await apiJson("GET", `/api/platform/audit${q}`), "audit");
    },
    enabled: isPlatformAdmin && tab === "audit",
    retry: false,
  });

  const invalidatePlatform = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/platform/overview"] });
    queryClient.invalidateQueries({ queryKey: ["/api/platform/tenants"] });
    queryClient.invalidateQueries({ queryKey: ["/api/platform/audit"] });
    queryClient.invalidateQueries({ queryKey: ["/api/platform/billing"] });
  };
  const failToast = (title: string) => (err: Error) =>
    toast({ title, description: err.message, variant: "destructive" });

  const actionMutation = useMutation({
    mutationFn: async () => {
      if (!action) return;
      const { kind, tenant } = action;
      const base = `/api/platform/tenants/${tenant.id}`;
      if (kind === "suspend") return apiJson("POST", `${base}/suspend`, { reason: actionForm.reason.trim() });
      if (kind === "reactivate") return apiJson("POST", `${base}/reactivate`, {});
      if (kind === "extend-trial") return apiJson("POST", `${base}/extend-trial`, { days: Number(actionForm.days) || 0 });
      if (kind === "change-plan") return apiJson("POST", `${base}/change-plan`, { planCode: actionForm.planCode });
      return apiJson("POST", `${base}/activate`, {
        planCode: actionForm.planCode,
        months: Number(actionForm.months) || 1,
        cycle: Number(actionForm.months) >= 12 ? "yearly" : "monthly",
        amountPaise: actionForm.amountRupees ? Math.round(Number(actionForm.amountRupees) * 100) : undefined,
        note: actionForm.note.trim() || undefined,
        idempotencyKey: actionIdemKey.current || undefined,
      });
    },
    onSuccess: () => {
      toast({ title: t("Done", "முடிந்தது"), description: t("Shop updated.", "வணிகம் புதுப்பிக்கப்பட்டது.") });
      setAction(null);
      invalidatePlatform();
    },
    onError: failToast(t("Action failed", "செயல் தோல்வி")),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiJson<Raw>("POST", "/api/platform/tenants", {
        businessName: createForm.businessName.trim(),
        ownerName: createForm.ownerName.trim() || undefined,
        mobile: createForm.mobile.trim(),
        email: createForm.email.trim() || undefined,
        city: createForm.city.trim() || undefined,
        address: createForm.address.trim() || undefined,
        state: createForm.state.trim() || undefined,
        gstNumber: createForm.gstNumber.trim() || undefined,
        tradeType: createForm.tradeType,
        shopName: createForm.shopName.trim() || undefined,
        planCode: createForm.planCode,
        months: createForm.planCode === "trial" ? undefined : Number(createForm.months) || 1,
      }),
    onSuccess: (res) => {
      const body = asRecord(res);
      const tenant = asRecord(body.tenant ?? body.business);
      const user = asRecord(body.user ?? body.owner);
      const newId = Number(tenant.id ?? body.tenantId ?? body.id) || null;
      setCreateOpen(false);
      if (newId) setSelectedId(newId);
      invalidatePlatform();
      const password = str(body.temporaryPassword ?? user.temporaryPassword);
      if (password) {
        setSecret({
          title: t("Shop created — login details", "கடை உருவாக்கப்பட்டது — உள்நுழைவு விவரங்கள்"),
          username: str(body.username ?? user.username ?? createForm.mobile.trim()) || undefined,
          password,
          note: createForm.businessName.trim(),
        });
      } else {
        toast({ title: t("Shop created", "கடை உருவாக்கப்பட்டது"), description: createForm.businessName.trim() });
      }
      setCreateForm({
        businessName: "", ownerName: "", mobile: "", email: "", city: "", address: "",
        state: "", gstNumber: "", tradeType: "general_commission", shopName: "",
        planCode: "trial", months: "1",
      });
    },
    onError: failToast(t("Could not create shop", "கடையை உருவாக்க முடியவில்லை")),
  });

  const editMutation = useMutation({
    mutationFn: () =>
      apiJson("PATCH", `/api/platform/tenants/${selectedId}`, {
        name: editForm.name.trim(),
        businessName: editForm.name.trim(),
        ownerName: editForm.ownerName.trim() || null,
        mobile: editForm.mobile.trim() || null,
        email: editForm.email.trim() || null,
        city: editForm.city.trim() || null,
        address: editForm.address.trim() || null,
        state: editForm.state.trim() || null,
        gstNumber: editForm.gstNumber.trim() || null,
        tradeType: editForm.tradeType,
      }),
    onSuccess: () => {
      toast({ title: t("Profile saved", "விவரம் சேமிக்கப்பட்டது") });
      setEditOpen(false);
      invalidatePlatform();
    },
    onError: failToast(t("Could not save profile", "விவரத்தைச் சேமிக்க முடியவில்லை")),
  });

  const paymentMutation = useMutation({
    mutationFn: () =>
      apiJson("POST", `/api/platform/tenants/${selectedId}/record-payment`, {
        amountPaise: Math.round((Number(paymentForm.amountRupees) || 0) * 100),
        method: paymentForm.method,
        note: paymentForm.note.trim() || undefined,
        planCode: paymentForm.planCode === "none" ? undefined : paymentForm.planCode,
        months: paymentForm.planCode === "none" ? undefined : Number(paymentForm.months) || 1,
        activate: paymentForm.activate,
        idempotencyKey: paymentIdemKey.current || undefined,
      }),
    onSuccess: () => {
      toast({
        title: t("Payment recorded", "பணம் பதிவு செய்யப்பட்டது"),
        description: paymentForm.activate
          ? t("Subscription activated / extended.", "சந்தா செயல்படுத்தப்பட்டது / நீட்டிக்கப்பட்டது.")
          : undefined,
      });
      setPaymentOpen(false);
      invalidatePlatform();
    },
    onError: failToast(t("Could not record payment", "பணத்தைப் பதிவு செய்ய முடியவில்லை")),
  });

  const userMutation = useMutation({
    mutationFn: async () => {
      if (!userAction || selectedId === null) return null;
      const base = `/api/platform/tenants/${selectedId}/users/${userAction.user.id}`;
      if (userAction.kind === "reset") {
        return apiJson<Raw>("POST", `${base}/reset-password`, {});
      }
      return apiJson<Raw>("POST", `${base}/toggle-active`, {
        isActive: userAction.user.isActive === false,
      });
    },
    onSuccess: (res) => {
      const wasReset = userAction?.kind === "reset";
      const username = str(userAction?.user.username ?? userAction?.user.mobile);
      setUserAction(null);
      invalidatePlatform();
      const password = str(asRecord(res).temporaryPassword);
      if (wasReset && password) {
        setSecret({
          title: t("Password reset — new login details", "கடவுச்சொல் மாற்றப்பட்டது — புதிய உள்நுழைவு விவரங்கள்"),
          username: username || undefined,
          password,
        });
      } else {
        toast({ title: t("Done", "முடிந்தது"), description: t("User updated.", "பயனர் புதுப்பிக்கப்பட்டார்.") });
      }
    },
    onError: failToast(t("User action failed", "பயனர் செயல் தோல்வி")),
  });

  const enterSupportView = async (shopId: number) => {
    try {
      await apiRequest("POST", "/api/select-shop", { shopId });
      queryClient.clear();
      window.location.replace("/");
    } catch (err) {
      toast({
        title: t("Could not open shop", "கடையைத் திறக்க முடியவில்லை"),
        description: err instanceof Error ? err.message : String(err),
        variant: "destructive",
      });
    }
  };

  const ov = overview.data;
  const counts: Record<string, number> = {
    tenants: ov?.tenantsTotal ?? ov?.counts?.tenants ?? ov?.counts?.total ?? 0,
    active: ov?.active ?? ov?.counts?.active ?? 0,
    trial: ov?.trial ?? ov?.counts?.trial ?? 0,
    pastDue: ov?.pastDue ?? ov?.counts?.pastDue ?? ov?.counts?.past_due ?? 0,
    suspended: ov?.suspended ?? ov?.counts?.suspended ?? 0,
  };
  const tenantRows = useMemo(() => tenants.data ?? [], [tenants.data]);
  const detailTenant: TenantRow | undefined = detail.data?.tenant
    ? { ...detail.data.tenant, subscription: detail.data.subscription ?? detail.data.tenant.subscription, plan: detail.data.plan ?? detail.data.tenant.plan }
    : tenantRows.find((r) => r.id === selectedId);
  const detailUsage = normalizeUsage(detail.data?.usage ?? detailTenant?.usage);
  const planOptions = (platformPlans.data ?? []).length > 0
    ? (platformPlans.data ?? [])
    : (["trial", "starter", "growth", "enterprise"] as const).map((code) => ({ code, name: code } as Plan));

  const auditRows = useMemo(() => {
    const rows = audit.data ?? [];
    if (auditTenantFilter === "all") return rows;
    // Server filters by tenantId; client-filter only when rows carry the field.
    if (!rows.some((r) => r.tenantId !== undefined && r.tenantId !== null)) return rows;
    return rows.filter((r) => String(r.tenantId) === auditTenantFilter);
  }, [audit.data, auditTenantFilter]);

  if (!isPlatformAdmin) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardContent className="space-y-3 p-6 text-center">
          <ShieldCheck className="mx-auto h-10 w-10 text-slate-400" />
          <p className="font-bold">{t("Platform console is for the Platform Admin only", "பிளாட்ஃபார்ம் கன்சோல் பிளாட்ஃபார்ம் நிர்வாகிக்கு மட்டும்")}</p>
          <Button asChild variant="outline"><Link href="/">{t("Back to dashboard", "டாஷ்போர்டிற்குத் திரும்பு")}</Link></Button>
        </CardContent>
      </Card>
    );
  }

  const statCards: Array<[string, string, React.ReactNode]> = [
    [t("Shops (businesses)", "கடைகள் (வணிகங்கள்)"), String(counts.tenants || tenantRows.length), <Building2 key="i" className="h-5 w-5 shrink-0 text-teal-700" />],
    [t("Active", "செயலில்"), String(counts.active), <PlayCircle key="i" className="h-5 w-5 shrink-0 text-emerald-600" />],
    [t("On trial", "சோதனையில்"), String(counts.trial), <Clock key="i" className="h-5 w-5 shrink-0 text-sky-600" />],
    [t("Past due", "தாமதம்"), String(counts.pastDue), <AlertTriangle key="i" className="h-5 w-5 shrink-0 text-amber-600" />],
    [t("Suspended", "நிறுத்தப்பட்டது"), String(counts.suspended), <PauseCircle key="i" className="h-5 w-5 shrink-0 text-red-600" />],
    [t("MRR", "MRR"), formatPaise(ov?.mrrPaise), <TrendingUp key="i" className="h-5 w-5 shrink-0 text-teal-700" />],
    [t("Revenue (total)", "வருவாய் (மொத்தம்)"), formatPaise(ov?.revenueTotalPaise ?? ov?.revenueCollectedPaise), <IndianRupee key="i" className="h-5 w-5 shrink-0 text-emerald-700" />],
    [t("Revenue (this month)", "வருவாய் (இந்த மாதம்)"), formatPaise(ov?.revenueMonthPaise ?? ov?.revenueThisMonthPaise), <Wallet key="i" className="h-5 w-5 shrink-0 text-emerald-600" />],
    [t("Trial conversion", "சோதனை மாற்றம்"), (ov?.trialConversionPct ?? ov?.trialConversionPercent) === undefined ? "-" : `${numOr(ov?.trialConversionPct ?? ov?.trialConversionPercent).toFixed(1)}%`, <CheckCircle2 key="i" className="h-5 w-5 shrink-0 text-teal-600" />],
    [t("Trials expiring (7 days)", "முடியும் சோதனைகள் (7 நாட்கள்)"), String(ov?.expiringTrials7d ?? "-"), <CalendarClock key="i" className="h-5 w-5 shrink-0 text-amber-600" />],
    [t("New shops (30 days)", "புதிய கடைகள் (30 நாட்கள்)"), String(ov?.newShops30d ?? "-"), <UserPlus key="i" className="h-5 w-5 shrink-0 text-sky-600" />],
    [t("WhatsApp connected shops", "WhatsApp இணைந்த கடைகள்"), String(ov?.whatsappConnectedShops ?? "-"), <MessageCircle key="i" className="h-5 w-5 shrink-0 text-emerald-600" />],
    [t("Pending invoices", "நிலுவை இன்வாய்ஸ்கள்"), String(ov?.pendingInvoices ?? ov?.invoicesPending ?? "-"), <Receipt key="i" className="h-5 w-5 shrink-0 text-amber-600" />],
    [t("Paid invoices", "செலுத்திய இன்வாய்ஸ்கள்"), String(ov?.paidInvoices ?? ov?.invoicesPaid ?? "-"), <Receipt key="i" className="h-5 w-5 shrink-0 text-emerald-600" />],
  ];
  const byTrade = breakdownEntries(ov?.byTrade);
  const byPlan = breakdownEntries(ov?.byPlan);

  const openAction = (kind: ActionKind, tenant: TenantRow) => {
    actionIdemKey.current = newIdemKey();
    setActionForm((f) => ({ ...f, reason: "", note: "", amountRupees: "", planCode: tenant.subscription?.planCode && tenant.subscription.planCode !== "trial" ? tenant.subscription.planCode : "starter" }));
    setAction({ kind, tenant });
  };
  const openEdit = () => {
    if (!detailTenant) return;
    setEditForm({
      name: detailTenant.name ?? "",
      ownerName: detailTenant.ownerName ?? "",
      mobile: detailTenant.mobile ?? "",
      email: detailTenant.email ?? "",
      city: detailTenant.city ?? "",
      address: detailTenant.address ?? "",
      state: detailTenant.state ?? "",
      gstNumber: detailTenant.gstNumber ?? "",
      tradeType: detailTenant.tradeType ?? "general_commission",
    });
    setEditOpen(true);
  };
  const openPayment = () => {
    paymentIdemKey.current = newIdemKey();
    setPaymentForm({
      amountRupees: "", method: "upi", note: "",
      planCode: detailTenant?.subscription?.planCode && detailTenant.subscription.planCode !== "trial"
        ? detailTenant.subscription.planCode : "none",
      months: "1", activate: true,
    });
    setPaymentOpen(true);
  };

  const auditTable = (rows: Raw[]) => (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("When", "எப்போது")}</TableHead>
            <TableHead>{t("Action", "செயல்")}</TableHead>
            <TableHead>{t("Shop", "கடை")}</TableHead>
            <TableHead>{t("By", "யாரால்")}</TableHead>
            <TableHead>{t("Details", "விவரங்கள்")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, i) => (
            <TableRow key={String(row.id ?? i)}>
              <TableCell className="whitespace-nowrap">{formatDate(row.createdAt as string)}</TableCell>
              <TableCell className="whitespace-nowrap font-medium">{String(row.action ?? "-")}</TableCell>
              <TableCell className="whitespace-nowrap">{String(row.tenantName ?? row.tenantId ?? "-")}</TableCell>
              <TableCell className="whitespace-nowrap">{String(row.actorName ?? row.username ?? "-")}</TableCell>
              <TableCell className="max-w-64 truncate" title={str(row.details ?? row.reason)}>{String(row.details ?? row.reason ?? "-")}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );

  const planSelect = (value: string, onChange: (v: string) => void, includeTrial: boolean, includeNone = false) => (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
      <SelectContent>
        {includeNone && <SelectItem value="none">{t("No plan change", "திட்ட மாற்றம் இல்லை")}</SelectItem>}
        {planOptions.filter((p) => includeTrial || p.code !== "trial").map((p) => (
          <SelectItem key={p.code} value={p.code}>
            {p.name}{p.priceMonthlyPaise ? ` — ${formatPaise(p.priceMonthlyPaise)}/${t("mo", "மாதம்")}` : ""}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
  const tradeSelect = (value: string, onChange: (v: string) => void) => (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
      <SelectContent>
        {TRADE_TYPES.map((code) => (
          <SelectItem key={code} value={code}>{tradeLabelOf(code, language)}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      {/* Distinct platform header */}
      <div className="rounded-2xl px-5 py-4 text-white" style={{ background: "linear-gradient(135deg,#1E1B4B,#0B1F3A)" }}>
        <div className="flex flex-wrap items-center gap-3">
          <ShieldCheck className="h-8 w-8 shrink-0 text-purple-300" />
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-extrabold tracking-tight md:text-2xl">
              {t("Platform console", "பிளாட்ஃபார்ம் கன்சோல்")}
              <Badge className="ml-3 bg-purple-500 align-middle text-white">Platform</Badge>
            </h1>
            <p className="text-sm text-slate-300">
              {t("All shops (businesses), branches, plans and subscriptions. Support view actions are audited.", "அனைத்து கடைகள் (வணிகங்கள்), திட்டங்கள், சந்தாக்கள். ஆதரவு செயல்கள் தணிக்கை செய்யப்படும்.")}
            </p>
          </div>
          <Button className="bg-teal-500 text-white hover:bg-teal-400" onClick={() => setCreateOpen(true)}>
            <Plus className="mr-1 h-4 w-4" />{t("Create shop", "கடை உருவாக்கு")}
          </Button>
          <Button variant="outline" className="border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white" onClick={() => setLocation("/")}>
            {t("Go to app", "செயலிக்குச் செல்")}
          </Button>
        </div>
      </div>

      {overview.isError && (
        <ErrorRetry message={t("Could not load platform overview.", "பிளாட்ஃபார்ம் சுருக்கத்தை ஏற்ற முடியவில்லை.")} onRetry={() => overview.refetch()} />
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-7">
        {statCards.map(([label, value, icon]) => (
          <div key={label} className="ent-stat min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="ent-stat-label">{label}</span>{icon}
            </div>
            <div className="ent-stat-value mt-1 truncate" title={value}>{overview.isLoading ? "…" : value}</div>
          </div>
        ))}
      </div>

      {(byTrade.length > 0 || byPlan.length > 0) && (
        <div className="grid gap-3 md:grid-cols-2">
          {byTrade.length > 0 && (
            <Card><CardContent className="space-y-2 p-4">
              <div className="ent-section-title">{t("Shops by trade", "வர்த்தக வகை வாரியாக கடைகள்")}</div>
              <div className="flex flex-wrap gap-1.5">
                {byTrade.map(([code, count]) => (
                  <button key={code} type="button" className="ent-chip-info min-h-[36px]"
                    onClick={() => { setTradeFilter(code); setTab("tenants"); }}>
                    {tradeLabelOf(code, language)} · {count}
                  </button>
                ))}
              </div>
            </CardContent></Card>
          )}
          {byPlan.length > 0 && (
            <Card><CardContent className="space-y-2 p-4">
              <div className="ent-section-title">{t("Shops by plan", "திட்டம் வாரியாக கடைகள்")}</div>
              <div className="flex flex-wrap gap-1.5">
                {byPlan.map(([code, count]) => (
                  <button key={code} type="button" className="ent-chip-neutral min-h-[36px]"
                    onClick={() => { setPlanFilter(code); setTab("tenants"); }}>
                    {planOptions.find((p) => p.code === code)?.name ?? code} · {count}
                  </button>
                ))}
              </div>
            </CardContent></Card>
          )}
        </div>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1">
          <TabsTrigger value="tenants" className="touch-48"><Building2 className="mr-2 h-4 w-4" />{t("Shops", "கடைகள்")}</TabsTrigger>
          <TabsTrigger value="billing" className="touch-48"><Receipt className="mr-2 h-4 w-4" />{t("Billing", "பில்லிங்")}</TabsTrigger>
          <TabsTrigger value="plans" className="touch-48"><Settings2 className="mr-2 h-4 w-4" />{t("Plans", "திட்டங்கள்")}</TabsTrigger>
          <TabsTrigger value="announcements" className="touch-48"><Megaphone className="mr-2 h-4 w-4" />{t("Announcements", "அறிவிப்புகள்")}</TabsTrigger>
          <TabsTrigger value="settings" className="touch-48"><SlidersHorizontal className="mr-2 h-4 w-4" />{t("Settings / Flags", "அமைப்புகள் / கொடிகள்")}</TabsTrigger>
          <TabsTrigger value="health" className="touch-48"><HeartPulse className="mr-2 h-4 w-4" />{t("Health", "நிலை")}</TabsTrigger>
          <TabsTrigger value="audit" className="touch-48"><ScrollText className="mr-2 h-4 w-4" />{t("Audit", "தணிக்கை")}</TabsTrigger>
        </TabsList>

        {/* Shops */}
        <TabsContent value="tenants" className="space-y-4">
          <Card>
            <CardHeader className="gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="flex-1 text-base">{t("Shops (businesses)", "கடைகள் (வணிகங்கள்)")}</CardTitle>
                <Button size="sm" variant="outline" className="h-11"
                  disabled={busyUrl !== null}
                  onClick={() => download(`/api/platform/export/shops.csv${tenantQueryString}`, "sandhaibook-shops.csv")}>
                  {busyUrl?.includes("shops.csv") ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Download className="mr-1 h-4 w-4" />}
                  {t("Export CSV", "CSV ஏற்றுமதி")}
                </Button>
                <Button size="sm" className="h-11 bg-teal-600 text-white hover:bg-teal-700" onClick={() => setCreateOpen(true)}>
                  <Plus className="mr-1 h-4 w-4" />{t("Create shop", "கடை உருவாக்கு")}
                </Button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-[1fr_180px_180px_200px]">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    className="h-11 pl-9"
                    placeholder={t("Search shop, owner, mobile, email…", "கடை, உரிமையாளர், மொபைல், மின்னஞ்சல் தேடு…")}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    aria-label={t("Search shops", "கடைகளைத் தேடு")}
                  />
                </div>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="h-11" aria-label={t("Filter by status", "நிலை வாரியாக வடிகட்டு")}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("All statuses", "அனைத்து நிலைகள்")}</SelectItem>
                    {STATUS_OPTIONS.map((s) => (
                      <SelectItem key={s} value={s}>{s.replace(/_/g, " ")}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={planFilter} onValueChange={setPlanFilter}>
                  <SelectTrigger className="h-11" aria-label={t("Filter by plan", "திட்டம் வாரியாக வடிகட்டு")}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("All plans", "அனைத்து திட்டங்கள்")}</SelectItem>
                    {planOptions.map((p) => (
                      <SelectItem key={p.code} value={p.code}>{p.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={tradeFilter} onValueChange={setTradeFilter}>
                  <SelectTrigger className="h-11" aria-label={t("Filter by trade", "வர்த்தகம் வாரியாக வடிகட்டு")}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("All trades", "அனைத்து வர்த்தகங்கள்")}</SelectItem>
                    {TRADE_TYPES.map((code) => (
                      <SelectItem key={code} value={code}>{tradeLabelOf(code, language)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {(statusFilter !== "all" || planFilter !== "all" || tradeFilter !== "all" || debouncedSearch) && (
                <button type="button" className="self-start text-sm font-semibold text-teal-700 underline"
                  onClick={() => { setSearch(""); setStatusFilter("all"); setPlanFilter("all"); setTradeFilter("all"); }}>
                  {t("Clear filters", "வடிகட்டிகளை நீக்கு")}
                </button>
              )}
            </CardHeader>
            <CardContent className="p-0 sm:p-6 sm:pt-0">
              {tenants.isLoading ? (
                <div className="ent-loading"><Loader2 className="h-5 w-5 animate-spin" />{t("Loading shops…", "கடைகள் (வணிகங்கள்) ஏற்றப்படுகின்றன…")}</div>
              ) : tenants.isError ? (
                <div className="px-4 pb-4">
                  <ErrorRetry message={t("Could not load shops.", "வணிகங்களை ஏற்ற முடியவில்லை.")} onRetry={() => tenants.refetch()} />
                </div>
              ) : tenantRows.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                  {debouncedSearch || statusFilter !== "all" || planFilter !== "all" || tradeFilter !== "all"
                    ? t("No shops match those filters.", "அந்த வடிகட்டிகளுக்கு கடைகள் இல்லை.")
                    : t("No shops yet. New signups will appear here.", "இன்னும் கடைகள் (வணிகங்கள்) இல்லை. புதிய பதிவுகள் இங்கு தோன்றும்.")}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("Shop", "கடை")}</TableHead>
                        <TableHead>{t("Owner / contact", "உரிமையாளர் / தொடர்பு")}</TableHead>
                        <TableHead>{t("Trade", "வர்த்தகம்")}</TableHead>
                        <TableHead>{t("Plan", "திட்டம்")}</TableHead>
                        <TableHead>{t("Status", "நிலை")}</TableHead>
                        <TableHead>{t("Branches / Users", "கிளைகள் / பயனர்கள்")}</TableHead>
                        <TableHead>{t("Usage (bills/WA)", "பயன்பாடு")}</TableHead>
                        <TableHead>{t("Trial / renewal", "சோதனை / புதுப்பித்தல்")}</TableHead>
                        <TableHead className="text-right">{t("Actions", "செயல்கள்")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {tenantRows.map((row) => {
                        const usage = normalizeUsage(row.usage);
                        return (
                          <TableRow key={row.id} className={selectedId === row.id ? "bg-purple-50" : undefined}>
                            <TableCell className="min-w-40">
                              <div className="font-semibold">{row.name}</div>
                              <div className="text-xs text-muted-foreground">
                                {row.slug ?? `#${row.id}`} · {formatDate(row.createdAt)}
                                {row.whatsappConnected && (
                                  <span className="ent-chip-success ml-2">WhatsApp</span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="min-w-40 text-sm">
                              <div>{row.ownerName ?? "-"}</div>
                              <div className="text-xs text-muted-foreground">{row.mobile ?? ""}{row.email ? ` · ${row.email}` : ""}</div>
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-sm">{tradeLabelOf(row.tradeType, language)}</TableCell>
                            <TableCell className="whitespace-nowrap">{planNameOf(row)}</TableCell>
                            <TableCell><span className={statusChip(statusOf(row))}>{String(statusOf(row)).replace(/_/g, " ")}</span></TableCell>
                            <TableCell className="whitespace-nowrap tabular-nums">{row.shopsCount ?? "-"} / {row.usersCount ?? "-"}</TableCell>
                            <TableCell className="whitespace-nowrap tabular-nums">{usage ? `${usage.bills} / ${usage.whatsapp}` : "-"}</TableCell>
                            <TableCell className="whitespace-nowrap">{formatDate(renewalOf(row))}</TableCell>
                            <TableCell>
                              <div className="flex flex-wrap justify-end gap-1.5">
                                <Button size="sm" variant="outline" onClick={() => setSelectedId(selectedId === row.id ? null : row.id)}>
                                  <Eye className="mr-1 h-4 w-4" />{t("View", "பார்")}
                                </Button>
                                <Button size="sm" variant="outline" onClick={() => openAction("activate", row)}>{t("Activate", "செயல்படுத்து")}</Button>
                                <Button size="sm" variant="outline" onClick={() => openAction("extend-trial", row)}>{t("Extend trial", "சோதனையை நீட்டி")}</Button>
                                {String(statusOf(row)).toLowerCase() === "suspended" ? (
                                  <Button size="sm" className="bg-teal-600 text-white hover:bg-teal-700" onClick={() => openAction("reactivate", row)}>{t("Reactivate", "மீண்டும் செயல்படுத்து")}</Button>
                                ) : (
                                  <Button size="sm" variant="destructive" onClick={() => openAction("suspend", row)}>{t("Suspend", "நிறுத்து")}</Button>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Tenant detail */}
          {selectedId !== null && (
            <Card className="border-purple-200">
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                  {detailTenant?.name ?? t("Shop detail", "கடை விவரம்")}
                  {detailTenant && <span className={statusChip(statusOf(detailTenant))}>{String(statusOf(detailTenant)).replace(/_/g, " ")}</span>}
                  {detail.isFetching && <Loader2 className="h-4 w-4 animate-spin" />}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                {detail.isError && (
                  <p className="ent-error" role="alert">{t("Could not load full detail; showing list data.", "முழு விவரத்தை ஏற்ற முடியவில்லை; பட்டியல் தரவு காட்டப்படுகிறது.")}</p>
                )}
                {detailTenant && (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" className="h-11 bg-teal-600 text-white hover:bg-teal-700" onClick={() => openAction("activate", detailTenant)}>{t("Manual activate", "கைமுறை செயல்படுத்தல்")}</Button>
                    <Button size="sm" variant="outline" className="h-11" onClick={openPayment}>
                      <IndianRupee className="mr-1 h-4 w-4" />{t("Record payment", "பணம் பதிவு செய்")}
                    </Button>
                    <Button size="sm" variant="outline" className="h-11" onClick={openEdit}>
                      <Pencil className="mr-1 h-4 w-4" />{t("Edit profile", "விவரம் திருத்து")}
                    </Button>
                    <Button size="sm" variant="outline" className="h-11" disabled={busyUrl !== null}
                      onClick={() => download(`/api/platform/tenants/${selectedId}/export.xlsx`, `sandhaibook-shop-${selectedId}.xlsx`)}>
                      {busyUrl?.includes("export.xlsx") ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FileSpreadsheet className="mr-1 h-4 w-4" />}
                      {t("Export shop XLSX", "கடை XLSX ஏற்றுமதி")}
                    </Button>
                    <Button size="sm" variant="outline" className="h-11" onClick={() => openAction("change-plan", detailTenant)}>{t("Change plan", "திட்டத்தை மாற்று")}</Button>
                    <Button size="sm" variant="outline" className="h-11" onClick={() => openAction("extend-trial", detailTenant)}>{t("Extend trial", "சோதனையை நீட்டி")}</Button>
                    {String(statusOf(detailTenant)).toLowerCase() === "suspended" ? (
                      <Button size="sm" variant="outline" className="h-11" onClick={() => openAction("reactivate", detailTenant)}>{t("Reactivate", "மீண்டும் செயல்படுத்து")}</Button>
                    ) : (
                      <Button size="sm" variant="destructive" className="h-11" onClick={() => openAction("suspend", detailTenant)}>{t("Suspend", "நிறுத்து")}</Button>
                    )}
                  </div>
                )}
                <div className="grid gap-4 text-sm md:grid-cols-3">
                  <div>
                    <div className="ent-section-title">{t("Subscription", "சந்தா")}</div>
                    <p className="mt-1">{t("Plan", "திட்டம்")}: <strong>{detailTenant ? planNameOf(detailTenant) : "-"}</strong></p>
                    <p>{t("Trial ends", "சோதனை முடிவு")}: {formatDate(detailTenant?.subscription?.trialEndsAt)}</p>
                    <p>{t("Period ends", "காலம் முடிவு")}: {formatDate(detailTenant?.subscription?.currentPeriodEnd)}</p>
                    <p>{t("Grace ends", "சலுகை முடிவு")}: {formatDate(detailTenant?.subscription?.graceEndsAt)}</p>
                  </div>
                  <div>
                    <div className="ent-section-title">{t("Usage", "பயன்பாடு")}</div>
                    <p className="mt-1 tabular-nums">
                      {detailUsage
                        ? `${t("Bills", "பில்கள்")} ${detailUsage.bills} · WhatsApp ${detailUsage.whatsapp} · OCR ${detailUsage.ocr}`
                        : t("No usage data.", "பயன்பாட்டுத் தரவு இல்லை.")}
                    </p>
                    <p className="tabular-nums">{t("Branches", "கிளைகள்")} {detailTenant?.shopsCount ?? detail.data?.shops?.length ?? "-"} · {t("Users", "பயனர்கள்")} {detailTenant?.usersCount ?? detail.data?.users?.length ?? "-"}</p>
                    <p>{t("Trade", "வர்த்தகம்")}: {tradeLabelOf(detailTenant?.tradeType, language)}</p>
                  </div>
                  <div>
                    <div className="ent-section-title">{t("Contact", "தொடர்பு")}</div>
                    <p className="mt-1">{detailTenant?.ownerName ?? "-"}</p>
                    <p>{detailTenant?.mobile ?? ""} {detailTenant?.email ?? ""}</p>
                    <p>{[detailTenant?.address, detailTenant?.city, detailTenant?.state].filter(Boolean).join(", ")}</p>
                    {detailTenant?.gstNumber && <p>GST: {detailTenant.gstNumber}</p>}
                  </div>
                </div>

                <div>
                  <div className="ent-section-title mb-2 flex items-center gap-1">
                    <MessageCircle className="h-4 w-4" />{t("WhatsApp by branch", "கிளை வாரியாக WhatsApp")}
                  </div>
                  {(detail.data?.whatsapp ?? []).length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t("No WhatsApp connection reported for this shop.", "இந்தக் கடைக்கு WhatsApp இணைப்பு இல்லை.")}</p>
                  ) : (
                    <ul className="grid gap-2 sm:grid-cols-2">
                      {(detail.data?.whatsapp ?? []).map((w, i) => {
                        const status = str(w.status ?? w.state ?? (w.connected === true || w.isConnected === true ? "connected" : "disconnected"));
                        return (
                          <li key={String(w.id ?? w.shopId ?? i)} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm">
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium">{str(w.shopName ?? w.name ?? w.branchName) || `${t("Branch", "கிளை")} #${str(w.shopId ?? w.id)}`}</span>
                              <span className="block text-xs text-muted-foreground">
                                {str(w.phoneNumber ?? w.phone ?? w.number)}
                                {(w.lastConnectedAt ?? w.lastSeenAt) ? ` · ${formatDate(str(w.lastConnectedAt ?? w.lastSeenAt))}` : ""}
                              </span>
                            </span>
                            <span className={statusChip(status)}>{status.replace(/_/g, " ")}</span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                <div>
                  <div className="ent-section-title mb-2">{t("Open Shop / View Data — full access as shop admin (audited)", "கடையைத் திற / தரவைப் பார் — கடை நிர்வாகி முழு அணுகல்")}</div>
                  {(detail.data?.shops ?? []).length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t("No shops returned for this business.", "இந்த வணிகத்திற்கு கடைகள் இல்லை.")}</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {(detail.data?.shops ?? []).map((shop) => (
                        <Button key={String(shop.id)} size="sm" className="h-11 bg-purple-700 font-bold text-white hover:bg-purple-800" onClick={() => enterSupportView(Number(shop.id))}>
                          <Eye className="mr-1 h-4 w-4" />
                          {t("Open Shop", "கடையைத் திற")}: {String(shop.name ?? `#${shop.id}`)}
                          {shop.tamilName ? <span className="ml-1 font-normal text-purple-200">({String(shop.tamilName)})</span> : null}
                        </Button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <div className="ent-section-title mb-2 flex items-center gap-1"><Users className="h-4 w-4" />{t("Users", "பயனர்கள்")}</div>
                  {(detail.data?.users ?? []).length === 0 ? (
                    <p className="text-sm text-muted-foreground">-</p>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {(detail.data?.users ?? []).map((u) => {
                        const inactive = u.isActive === false;
                        return (
                          <li key={String(u.id)} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                            <span className="min-w-40 flex-1">
                              <span className="font-medium">{String(u.fullName ?? u.username ?? `#${u.id}`)}</span>
                              <span className="block text-xs text-muted-foreground">
                                {str(u.username)}{u.mobile ? ` · ${str(u.mobile)}` : ""}{u.email ? ` · ${str(u.email)}` : ""}
                                {u.lastLoginAt ? ` · ${t("last login", "கடைசி உள்நுழைவு")} ${formatDate(str(u.lastLoginAt))}` : ""}
                              </span>
                            </span>
                            <span className="ent-chip-neutral">{String(u.role ?? "-")}</span>
                            {inactive
                              ? <span className="ent-chip-danger">{t("inactive", "செயலில் இல்லை")}</span>
                              : <span className="ent-chip-success">{t("active", "செயலில்")}</span>}
                            <Button size="sm" variant="outline" className="h-10"
                              onClick={() => setUserAction({ kind: "reset", user: u })}>
                              <KeyRound className="mr-1 h-4 w-4" />{t("Reset password", "கடவுச்சொல் மாற்று")}
                            </Button>
                            <Button size="sm" variant={inactive ? "outline" : "destructive"} className="h-10"
                              onClick={() => setUserAction({ kind: "toggle", user: u })}>
                              <Power className="mr-1 h-4 w-4" />
                              {inactive ? t("Activate", "செயல்படுத்து") : t("Deactivate", "செயலிழக்கச் செய்")}
                            </Button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                <FeatureFlagEditor
                  key={`${selectedId}-${JSON.stringify(detail.data?.featureFlags ?? {})}-${JSON.stringify(detail.data?.limitOverrides ?? {})}`}
                  tenantId={selectedId}
                  featureFlags={detail.data?.featureFlags}
                  limitOverrides={detail.data?.limitOverrides}
                  planFeatures={normalizePlan(detail.data?.plan ?? detailTenant?.plan)?.features}
                  onSaved={invalidatePlatform}
                />

                <div className="grid gap-4 lg:grid-cols-2">
                  <div>
                    <div className="ent-section-title mb-2">{t("Payments", "பணம் செலுத்தல்கள்")}</div>
                    {(detail.data?.payments ?? []).length === 0 ? (
                      <p className="text-sm text-muted-foreground">{t("No payments recorded.", "பணம் செலுத்தல்கள் இல்லை.")}</p>
                    ) : (
                      <ul className="space-y-1.5 text-sm">
                        {(detail.data?.payments ?? []).map((p, i) => (
                          <li key={String(p.id ?? i)} className="flex flex-wrap items-center gap-2 tabular-nums">
                            <span className="font-semibold">{formatPaise(numOr(p.amountPaise ?? p.totalPaise))}</span>
                            <span>{str(p.method).replace(/_/g, " ")}</span>
                            {p.planCode ? <span className="ent-chip-neutral">{str(p.planCode)}</span> : null}
                            {p.status ? <span className={statusChip(str(p.status))}>{str(p.status).replace(/_/g, " ")}</span> : null}
                            <span className="text-muted-foreground">{formatDate(str(p.createdAt ?? p.paidAt))}</span>
                            {p.note ? <span className="w-full truncate text-xs text-muted-foreground" title={str(p.note)}>{str(p.note)}</span> : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <div className="ent-section-title mb-2">{t("Invoices", "இன்வாய்ஸ்கள்")}</div>
                    {(detail.data?.invoices ?? []).length === 0 ? (
                      <p className="text-sm text-muted-foreground">{t("No invoices.", "இன்வாய்ஸ்கள் இல்லை.")}</p>
                    ) : (
                      <ul className="space-y-1.5 text-sm">
                        {(detail.data?.invoices ?? []).map((inv) => (
                          <li key={String(inv.id)} className="flex flex-wrap items-center gap-2 tabular-nums">
                            <span className="font-medium">{String(inv.invoiceNumber ?? `#${inv.id}`)}</span>
                            <span>{String(inv.planCode ?? "")}</span>
                            <span>{formatPaise(Number(inv.totalPaise ?? inv.amountPaise ?? 0))}</span>
                            <span className={statusChip(String(inv.status ?? ""))}>{String(inv.status ?? "-")}</span>
                            <span className="text-muted-foreground">{formatDate(inv.createdAt as string)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                {(detail.data?.audit ?? []).length > 0 && (
                  <div>
                    <div className="ent-section-title mb-2">{t("Recent audit", "சமீபத்திய தணிக்கை")}</div>
                    {auditTable(detail.data!.audit!)}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Billing */}
        <TabsContent value="billing">
          <BillingTab active={tab === "billing"} />
        </TabsContent>

        {/* Plans editor */}
        <TabsContent value="plans" className="space-y-4">
          <PlaceholderPriceNote />
          {platformPlans.isLoading ? (
            <div className="ent-loading"><Loader2 className="h-5 w-5 animate-spin" />{t("Loading plans…", "திட்டங்கள் ஏற்றப்படுகின்றன…")}</div>
          ) : platformPlans.isError || (platformPlans.data ?? []).length === 0 ? (
            <ErrorRetry message={t("Could not load plans for editing.", "திருத்த திட்டங்களை ஏற்ற முடியவில்லை.")} onRetry={() => platformPlans.refetch()} />
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {(platformPlans.data ?? []).map((plan) => (
                <PlanEditor key={plan.code} plan={plan} />
              ))}
            </div>
          )}
        </TabsContent>

        {/* Announcements */}
        <TabsContent value="announcements">
          <AnnouncementsTab active={tab === "announcements"} />
        </TabsContent>

        {/* Settings / flags */}
        <TabsContent value="settings">
          <SettingsTab active={tab === "settings"} />
        </TabsContent>

        {/* Health */}
        <TabsContent value="health">
          <HealthTab active={tab === "health"} />
        </TabsContent>

        {/* Audit */}
        <TabsContent value="audit">
          <Card>
            <CardHeader className="gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="flex-1 text-base">{t("Audit log", "தணிக்கைப் பதிவு")}</CardTitle>
                <Select value={auditTenantFilter} onValueChange={setAuditTenantFilter}>
                  <SelectTrigger className="h-11 w-full sm:w-64" aria-label={t("Filter audit by shop", "கடை வாரியாக தணிக்கை வடிகட்டு")}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("All shops", "அனைத்து கடைகள்")}</SelectItem>
                    {tenantRows.map((r) => (
                      <SelectItem key={r.id} value={String(r.id)}>{r.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button size="sm" variant="outline" className="h-11" disabled={busyUrl !== null}
                  onClick={() => download(
                    `/api/platform/export/audit.csv${auditTenantFilter === "all" ? "" : `?tenantId=${encodeURIComponent(auditTenantFilter)}`}`,
                    "sandhaibook-audit.csv",
                  )}>
                  {busyUrl?.includes("audit.csv") ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Download className="mr-1 h-4 w-4" />}
                  {t("Export CSV", "CSV ஏற்றுமதி")}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0 sm:p-6 sm:pt-0">
              {audit.isLoading ? (
                <div className="ent-loading"><Loader2 className="h-5 w-5 animate-spin" />{t("Loading audit log…", "தணிக்கைப் பதிவு ஏற்றப்படுகிறது…")}</div>
              ) : audit.isError ? (
                <div className="px-4 pb-4">
                  <ErrorRetry message={t("Could not load audit log.", "தணிக்கைப் பதிவை ஏற்ற முடியவில்லை.")} onRetry={() => audit.refetch()} />
                </div>
              ) : auditRows.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-muted-foreground">{t("No audit entries to show.", "காட்ட தணிக்கைப் பதிவுகள் இல்லை.")}</p>
              ) : (
                auditTable(auditRows)
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Create shop dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("Create shop", "கடை உருவாக்கு")}</DialogTitle>
            <DialogDescription>
              {t("Creates the business, first branch and owner login. A temporary password is shown once after creation.", "வணிகம், முதல் கிளை மற்றும் உரிமையாளர் உள்நுழைவு உருவாகும். தற்காலிக கடவுச்சொல் ஒரு முறை காட்டப்படும்.")}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={`${t("Business name", "வணிகப் பெயர்")} *`} htmlFor="create-business">
              <Input id="create-business" className="h-11" value={createForm.businessName}
                onChange={(e) => setCreateForm((f) => ({ ...f, businessName: e.target.value }))} />
            </Field>
            <Field label={t("Branch / shop name", "கிளை / கடைப் பெயர்")} htmlFor="create-shop">
              <Input id="create-shop" className="h-11" value={createForm.shopName}
                placeholder={t("Same as business if blank", "காலியாக இருந்தால் வணிகப் பெயர்")}
                onChange={(e) => setCreateForm((f) => ({ ...f, shopName: e.target.value }))} />
            </Field>
            <Field label={t("Owner name", "உரிமையாளர் பெயர்")} htmlFor="create-owner">
              <Input id="create-owner" className="h-11" value={createForm.ownerName}
                onChange={(e) => setCreateForm((f) => ({ ...f, ownerName: e.target.value }))} />
            </Field>
            <Field label={`${t("Mobile (login)", "மொபைல் (உள்நுழைவு)")} *`} htmlFor="create-mobile">
              <Input id="create-mobile" className="h-11" inputMode="tel" autoComplete="off" value={createForm.mobile}
                onChange={(e) => setCreateForm((f) => ({ ...f, mobile: e.target.value }))} />
            </Field>
            <Field label={t("Email", "மின்னஞ்சல்")} htmlFor="create-email">
              <Input id="create-email" className="h-11" type="email" value={createForm.email}
                onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))} />
            </Field>
            <Field label={t("Trade / market type", "வர்த்தகம் / சந்தை வகை")}>
              {tradeSelect(createForm.tradeType, (v) => setCreateForm((f) => ({ ...f, tradeType: v })))}
            </Field>
            <Field label={t("City", "நகரம்")} htmlFor="create-city">
              <Input id="create-city" className="h-11" value={createForm.city}
                onChange={(e) => setCreateForm((f) => ({ ...f, city: e.target.value }))} />
            </Field>
            <Field label={t("State", "மாநிலம்")} htmlFor="create-state">
              <Input id="create-state" className="h-11" value={createForm.state}
                onChange={(e) => setCreateForm((f) => ({ ...f, state: e.target.value }))} />
            </Field>
            <Field label={t("Address", "முகவரி")} htmlFor="create-address" className="sm:col-span-2">
              <Input id="create-address" className="h-11" value={createForm.address}
                onChange={(e) => setCreateForm((f) => ({ ...f, address: e.target.value }))} />
            </Field>
            <Field label={t("GST number", "GST எண்")} htmlFor="create-gst">
              <Input id="create-gst" className="h-11" value={createForm.gstNumber}
                onChange={(e) => setCreateForm((f) => ({ ...f, gstNumber: e.target.value.toUpperCase() }))} />
            </Field>
            <Field label={t("Starting plan", "தொடக்கத் திட்டம்")}>
              {planSelect(createForm.planCode, (v) => setCreateForm((f) => ({ ...f, planCode: v })), true)}
            </Field>
            {createForm.planCode !== "trial" && (
              <Field label={t("Months", "மாதங்கள்")} htmlFor="create-months">
                <Input id="create-months" className="h-11" type="number" min={1} max={36} value={createForm.months}
                  onChange={(e) => setCreateForm((f) => ({ ...f, months: e.target.value }))} />
              </Field>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>{t("Cancel", "ரத்து")}</Button>
            <Button className="bg-teal-600 text-white hover:bg-teal-700"
              disabled={createMutation.isPending || !createForm.businessName.trim() || createForm.mobile.trim().length < 10}
              onClick={() => createMutation.mutate()}>
              {createMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t("Create shop", "கடை உருவாக்கு")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit profile dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("Edit shop profile", "கடை விவரம் திருத்து")}</DialogTitle>
            <DialogDescription>{detailTenant?.name}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={`${t("Business name", "வணிகப் பெயர்")} *`} htmlFor="edit-name">
              <Input id="edit-name" className="h-11" value={editForm.name}
                onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} />
            </Field>
            <Field label={t("Owner name", "உரிமையாளர் பெயர்")} htmlFor="edit-owner">
              <Input id="edit-owner" className="h-11" value={editForm.ownerName}
                onChange={(e) => setEditForm((f) => ({ ...f, ownerName: e.target.value }))} />
            </Field>
            <Field label={t("Mobile", "மொபைல்")} htmlFor="edit-mobile">
              <Input id="edit-mobile" className="h-11" inputMode="tel" value={editForm.mobile}
                onChange={(e) => setEditForm((f) => ({ ...f, mobile: e.target.value }))} />
            </Field>
            <Field label={t("Email", "மின்னஞ்சல்")} htmlFor="edit-email">
              <Input id="edit-email" className="h-11" type="email" value={editForm.email}
                onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))} />
            </Field>
            <Field label={t("Trade / market type", "வர்த்தகம் / சந்தை வகை")}>
              {tradeSelect(editForm.tradeType, (v) => setEditForm((f) => ({ ...f, tradeType: v })))}
            </Field>
            <Field label={t("GST number", "GST எண்")} htmlFor="edit-gst">
              <Input id="edit-gst" className="h-11" value={editForm.gstNumber}
                onChange={(e) => setEditForm((f) => ({ ...f, gstNumber: e.target.value.toUpperCase() }))} />
            </Field>
            <Field label={t("City", "நகரம்")} htmlFor="edit-city">
              <Input id="edit-city" className="h-11" value={editForm.city}
                onChange={(e) => setEditForm((f) => ({ ...f, city: e.target.value }))} />
            </Field>
            <Field label={t("State", "மாநிலம்")} htmlFor="edit-state">
              <Input id="edit-state" className="h-11" value={editForm.state}
                onChange={(e) => setEditForm((f) => ({ ...f, state: e.target.value }))} />
            </Field>
            <Field label={t("Address", "முகவரி")} htmlFor="edit-address" className="sm:col-span-2">
              <Input id="edit-address" className="h-11" value={editForm.address}
                onChange={(e) => setEditForm((f) => ({ ...f, address: e.target.value }))} />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)}>{t("Cancel", "ரத்து")}</Button>
            <Button className="bg-teal-600 text-white hover:bg-teal-700"
              disabled={editMutation.isPending || !editForm.name.trim()}
              onClick={() => editMutation.mutate()}>
              {editMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t("Save profile", "விவரம் சேமி")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Record manual payment dialog */}
      <Dialog open={paymentOpen} onOpenChange={setPaymentOpen}>
        <DialogContent className="max-h-[92dvh] max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("Record manual payment", "கைமுறை பணம் பதிவு செய்")}</DialogTitle>
            <DialogDescription>
              {detailTenant?.name}
              {t(" — cash / UPI / bank payment received outside Razorpay.", " — Razorpay-க்கு வெளியே பெற்ற பணம் / UPI / வங்கி பணம்.")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label={`${t("Amount ₹", "தொகை ₹")} *`} htmlFor="pay-amount">
                <Input id="pay-amount" className="h-11" type="number" min={0} step="0.01" value={paymentForm.amountRupees}
                  onChange={(e) => setPaymentForm((f) => ({ ...f, amountRupees: e.target.value }))} />
              </Field>
              <Field label={t("Method", "முறை")}>
                <Select value={paymentForm.method} onValueChange={(v) => setPaymentForm((f) => ({ ...f, method: v }))}>
                  <SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PAYMENT_METHODS.map((m) => (
                      <SelectItem key={m} value={m}>{m.replace(/_/g, " ").toUpperCase()}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <Field label={t("Plan", "திட்டம்")}>
              {planSelect(paymentForm.planCode, (v) => setPaymentForm((f) => ({ ...f, planCode: v })), false, true)}
            </Field>
            {paymentForm.planCode !== "none" && (
              <Field label={t("Months", "மாதங்கள்")} htmlFor="pay-months">
                <Input id="pay-months" className="h-11" type="number" min={1} max={36} value={paymentForm.months}
                  onChange={(e) => setPaymentForm((f) => ({ ...f, months: e.target.value }))} />
              </Field>
            )}
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium">
              {t("Activate / extend subscription", "சந்தாவைச் செயல்படுத்து / நீட்டி")}
              <Switch checked={paymentForm.activate}
                onCheckedChange={(v) => setPaymentForm((f) => ({ ...f, activate: v }))}
                aria-label={t("Activate subscription", "சந்தாவைச் செயல்படுத்து")} />
            </label>
            <Field label={t("Note (optional)", "குறிப்பு (விருப்பம்)")} htmlFor="pay-note">
              <Input id="pay-note" className="h-11" value={paymentForm.note}
                placeholder={t("e.g. UPI ref / cash received", "எ.கா. UPI குறிப்பு / பணம் பெறப்பட்டது")}
                onChange={(e) => setPaymentForm((f) => ({ ...f, note: e.target.value }))} />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPaymentOpen(false)}>{t("Cancel", "ரத்து")}</Button>
            <Button className="bg-teal-600 text-white hover:bg-teal-700"
              disabled={paymentMutation.isPending || !(Number(paymentForm.amountRupees) > 0)}
              onClick={() => paymentMutation.mutate()}>
              {paymentMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t("Record payment", "பணம் பதிவு செய்")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* User reset / toggle confirm */}
      <Dialog open={userAction !== null} onOpenChange={(open) => !open && setUserAction(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {userAction?.kind === "reset"
                ? t("Reset this user's password?", "இந்தப் பயனரின் கடவுச்சொல்லை மாற்றவா?")
                : userAction?.user.isActive === false
                  ? t("Activate this user?", "இந்தப் பயனரைச் செயல்படுத்தவா?")
                  : t("Deactivate this user?", "இந்தப் பயனரைச் செயலிழக்கச் செய்யவா?")}
            </DialogTitle>
            <DialogDescription>
              {str(userAction?.user.fullName ?? userAction?.user.username)}
              {userAction?.kind === "reset" &&
                t(" — the old password stops working and a new temporary password is shown once.", " — பழைய கடவுச்சொல் வேலை செய்யாது; புதிய தற்காலிக கடவுச்சொல் ஒரு முறை காட்டப்படும்.")}
              {userAction?.kind === "toggle" && userAction.user.isActive !== false &&
                t(" — they will not be able to log in until reactivated.", " — மீண்டும் செயல்படுத்தும் வரை உள்நுழைய முடியாது.")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setUserAction(null)}>{t("Cancel", "ரத்து")}</Button>
            <Button
              variant={userAction?.kind === "toggle" && userAction.user.isActive !== false ? "destructive" : "default"}
              className={userAction?.kind === "toggle" && userAction.user.isActive !== false ? undefined : "bg-teal-600 text-white hover:bg-teal-700"}
              disabled={userMutation.isPending}
              onClick={() => userMutation.mutate()}
            >
              {userMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t("Confirm", "உறுதிப்படுத்து")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SecretOnceDialog secret={secret} onClose={() => setSecret(null)} />

      {/* Action confirm dialog */}
      <Dialog open={action !== null} onOpenChange={(open) => !open && setAction(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {action?.kind === "suspend" && t("Suspend business?", "வணிகத்தை நிறுத்தவா?")}
              {action?.kind === "reactivate" && t("Reactivate business?", "வணிகத்தை மீண்டும் செயல்படுத்தவா?")}
              {action?.kind === "extend-trial" && t("Extend trial", "சோதனையை நீட்டி")}
              {action?.kind === "change-plan" && t("Change plan", "திட்டத்தை மாற்று")}
              {action?.kind === "activate" && t("Manual activation", "கைமுறை செயல்படுத்தல்")}
            </DialogTitle>
            <DialogDescription>
              {action?.tenant.name}
              {action?.kind === "suspend" &&
                t(" — the business becomes read-only. Data stays viewable/exportable.", " — வணிகம் படிக்க மட்டும் ஆகும். தரவைப் பார்க்கவும் ஏற்றுமதி செய்யவும் முடியும்.")}
              {action?.kind === "activate" &&
                t(" — record a manual/offline payment and activate the plan. An invoice is created.", " — கைமுறை/ஆஃப்லைன் பணத்தைப் பதிவு செய்து திட்டத்தைச் செயல்படுத்தவும். இன்வாய்ஸ் உருவாகும்.")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {action?.kind === "suspend" && (
              <div className="space-y-2">
                <Label htmlFor="reason">{t("Reason", "காரணம்")} *</Label>
                <Input id="reason" value={actionForm.reason} onChange={(e) => setActionForm((f) => ({ ...f, reason: e.target.value }))} placeholder={t("e.g. Payment not received", "எ.கா. பணம் வரவில்லை")} />
              </div>
            )}
            {action?.kind === "extend-trial" && (
              <div className="space-y-2">
                <Label htmlFor="days">{t("Extra days", "கூடுதல் நாட்கள்")}</Label>
                <Input id="days" type="number" min={1} max={90} value={actionForm.days} onChange={(e) => setActionForm((f) => ({ ...f, days: e.target.value }))} />
              </div>
            )}
            {(action?.kind === "change-plan" || action?.kind === "activate") && (
              <div className="space-y-2">
                <Label>{t("Plan", "திட்டம்")}</Label>
                {planSelect(actionForm.planCode, (v) => setActionForm((f) => ({ ...f, planCode: v })), false)}
              </div>
            )}
            {action?.kind === "activate" && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="months">{t("Months", "மாதங்கள்")}</Label>
                    <Input id="months" type="number" min={1} max={36} value={actionForm.months} onChange={(e) => setActionForm((f) => ({ ...f, months: e.target.value }))} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="amount">{t("Amount received ₹ (optional)", "பெற்ற தொகை ₹ (விருப்பம்)")}</Label>
                    <Input id="amount" type="number" min={0} value={actionForm.amountRupees} onChange={(e) => setActionForm((f) => ({ ...f, amountRupees: e.target.value }))} placeholder={t("Plan price if blank", "காலியாக இருந்தால் திட்ட விலை")} />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="note">{t("Note (optional)", "குறிப்பு (விருப்பம்)")}</Label>
                  <Input id="note" value={actionForm.note} onChange={(e) => setActionForm((f) => ({ ...f, note: e.target.value }))} placeholder={t("e.g. UPI / cash received", "எ.கா. UPI / பணம் பெறப்பட்டது")} />
                </div>
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAction(null)}>{t("Cancel", "ரத்து")}</Button>
            <Button
              variant={action?.kind === "suspend" ? "destructive" : "default"}
              className={action?.kind === "suspend" ? undefined : "bg-teal-600 text-white hover:bg-teal-700"}
              disabled={actionMutation.isPending || (action?.kind === "suspend" && !actionForm.reason.trim())}
              onClick={() => actionMutation.mutate()}
            >
              {actionMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t("Confirm", "உறுதிப்படுத்து")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Per-shop feature flags + limit overrides (PATCH tenants/:id/feature-flags). */
function FeatureFlagEditor({ tenantId, featureFlags, limitOverrides, planFeatures, onSaved }: {
  tenantId: number;
  featureFlags?: Raw | null;
  limitOverrides?: Raw | null;
  planFeatures?: Plan["features"];
  onSaved: () => void;
}) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const extraFlagKeys = Object.keys(featureFlags ?? {}).filter(
    (k) => !FEATURE_KEYS.some(([key]) => key === k),
  );
  const allFlagKeys: Array<[string, string, string]> = [
    ...FEATURE_KEYS,
    ...extraFlagKeys.map((k): [string, string, string] => [k, k.replace(/([A-Z])/g, " $1").trim(), k]),
  ];
  const [flags, setFlags] = useState<Record<string, boolean>>(() => {
    const fromPlan = normalizeFeatures(planFeatures ?? {});
    const out: Record<string, boolean> = {};
    for (const [key] of allFlagKeys) {
      const override = featureFlags?.[key];
      out[key] = typeof override === "boolean"
        ? override
        : Boolean((fromPlan as unknown as Record<string, unknown>)[key]);
    }
    return out;
  });
  const [limits, setLimits] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const [key] of LIMIT_KEYS) {
      const v = limitOverrides?.[key];
      out[key] = v === null || v === undefined ? "" : String(v);
    }
    return out;
  });

  const save = useMutation({
    mutationFn: () => {
      const limitPayload: Record<string, number | null> = {};
      for (const [key] of LIMIT_KEYS) {
        limitPayload[key] = limits[key].trim() === "" ? null : Number(limits[key]);
      }
      return apiJson("PATCH", `/api/platform/tenants/${tenantId}/feature-flags`, {
        flags,
        limits: limitPayload,
      });
    },
    onSuccess: () => {
      toast({ title: t("Flags & limits saved", "கொடிகள் & வரம்புகள் சேமிக்கப்பட்டன") });
      onSaved();
    },
    onError: (err: Error) =>
      toast({ title: t("Could not save flags", "கொடிகளைச் சேமிக்க முடியவில்லை"), description: err.message, variant: "destructive" }),
  });

  return (
    <div className="rounded-2xl border border-slate-200 p-4">
      <div className="ent-section-title mb-1 flex items-center gap-1">
        <SlidersHorizontal className="h-4 w-4" />
        {t("Feature flags & limit overrides (this shop)", "அம்சக் கொடிகள் & வரம்பு மாற்றங்கள் (இந்தக் கடை)")}
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        {t("Overrides apply only to this shop, on top of its plan. Blank limit = plan limit.", "இந்த மாற்றங்கள் இந்தக் கடைக்கு மட்டும், திட்டத்திற்கு மேல். காலி வரம்பு = திட்ட வரம்பு.")}
      </p>
      <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {allFlagKeys.map(([key, en, ta]) => (
          <label key={key} className="flex cursor-pointer items-center justify-between gap-3 py-1 text-sm font-medium">
            {t(en, ta)}
            <Switch checked={!!flags[key]} aria-label={t(en, ta)}
              onCheckedChange={(v) => setFlags((f) => ({ ...f, [key]: v }))} />
          </label>
        ))}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {LIMIT_KEYS.map(([key, en, ta]) => (
          <Field key={key} label={t(en, ta)} htmlFor={`limit-${tenantId}-${key}`}>
            <Input id={`limit-${tenantId}-${key}`} className="h-11" type="number" min={0}
              value={limits[key]} placeholder={t("Plan limit", "திட்ட வரம்பு")}
              onChange={(e) => setLimits((l) => ({ ...l, [key]: e.target.value }))} />
          </Field>
        ))}
      </div>
      <Button className="mt-4 h-11 bg-teal-600 text-white hover:bg-teal-700"
        disabled={save.isPending} onClick={() => save.mutate()}>
        {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {t("Save flags & limits", "கொடிகள் & வரம்புகள் சேமி")}
      </Button>
    </div>
  );
}

function BillingTab({ active }: { active: boolean }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const voidMutation = useMutation({
    mutationFn: (id: number) =>
      apiJson("POST", `/api/platform/billing/invoices/${id}/void`, { reason: "Duplicate / wrongly generated" }),
    onSuccess: () => {
      toast({ title: t("Invoice voided", "இன்வாய்ஸ் ரத்து செய்யப்பட்டது") });
      queryClient.invalidateQueries({ queryKey: ["/api/platform/billing"] });
      queryClient.invalidateQueries({ queryKey: ["/api/platform/overview"] });
    },
    onError: (err: Error) =>
      toast({ title: t("Void failed", "ரத்து தோல்வி"), description: err.message, variant: "destructive" }),
  });
  const { download, busyUrl } = useDownload();
  const [status, setStatus] = useState("all");
  const billing = useQuery({
    queryKey: ["/api/platform/billing", status],
    queryFn: async (): Promise<{ invoices: Raw[]; payments: Raw[] }> => {
      const q = status === "all" ? "" : `?status=${encodeURIComponent(status)}`;
      const body = asRecord(await apiJson("GET", `/api/platform/billing${q}`));
      return {
        invoices: normalizeList<Raw>(body.invoices ?? body, "invoices"),
        payments: normalizeList<Raw>(body.payments ?? [], "payments"),
      };
    },
    enabled: active,
    retry: false,
  });
  const invoices = billing.data?.invoices ?? [];
  const payments = billing.data?.payments ?? [];
  const invoiceTotal = invoices.filter((i) => str(i.status) !== "void").reduce((s, i) => s + numOr(i.totalPaise ?? i.amountPaise), 0);
  const paymentTotal = payments.reduce((s, p) => s + numOr(p.amountPaise ?? p.totalPaise), 0);
  const shopName = (r: Raw) => str(r.tenantName ?? r.businessName ?? r.shopName ?? (r.tenantId ? `#${str(r.tenantId)}` : "-"));

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="flex-1 text-base">{t("Platform billing", "பிளாட்ஃபார்ம் பில்லிங்")}</CardTitle>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="h-11 w-full sm:w-48" aria-label={t("Filter by status", "நிலை வாரியாக வடிகட்டு")}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("All statuses", "அனைத்து நிலைகள்")}</SelectItem>
                {["pending", "paid", "void", "failed"].map((s) => (
                  <SelectItem key={s} value={s}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="sm" variant="outline" className="h-11" disabled={busyUrl !== null}
              onClick={() => download(
                `/api/platform/export/billing.csv${status === "all" ? "" : `?status=${encodeURIComponent(status)}`}`,
                "sandhaibook-billing.csv",
              )}>
              {busyUrl?.includes("billing.csv") ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Download className="mr-1 h-4 w-4" />}
              {t("Export CSV", "CSV ஏற்றுமதி")}
            </Button>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <span className="ent-chip-neutral">{t("Invoices", "இன்வாய்ஸ்கள்")}: {invoices.length} · {formatPaise(invoiceTotal)}</span>
            <span className="ent-chip-success">{t("Payments", "பணம் செலுத்தல்கள்")}: {payments.length} · {formatPaise(paymentTotal)}</span>
          </div>
        </CardHeader>
        <CardContent className="space-y-6 p-0 sm:p-6 sm:pt-0">
          {billing.isLoading ? (
            <div className="ent-loading"><Loader2 className="h-5 w-5 animate-spin" />{t("Loading billing…", "பில்லிங் ஏற்றப்படுகிறது…")}</div>
          ) : billing.isError ? (
            <div className="px-4 pb-4">
              <ErrorRetry message={t("Could not load billing.", "பில்லிங்கை ஏற்ற முடியவில்லை.")} onRetry={() => billing.refetch()} />
            </div>
          ) : (
            <>
              <div>
                <div className="ent-section-title mb-2 px-4 sm:px-0">{t("Invoices", "இன்வாய்ஸ்கள்")}</div>
                {invoices.length === 0 ? (
                  <p className="px-4 text-sm text-muted-foreground sm:px-0">{t("No invoices.", "இன்வாய்ஸ்கள் இல்லை.")}</p>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader><TableRow>
                        <TableHead>{t("Invoice", "இன்வாய்ஸ்")}</TableHead>
                        <TableHead>{t("Shop", "கடை")}</TableHead>
                        <TableHead>{t("Plan", "திட்டம்")}</TableHead>
                        <TableHead className="text-right">{t("Amount", "தொகை")}</TableHead>
                        <TableHead>{t("Status", "நிலை")}</TableHead>
                        <TableHead>{t("Source", "மூலம்")}</TableHead>
                        <TableHead>{t("Date / due", "தேதி / கெடு")}</TableHead>
                        <TableHead className="text-right">{t("Action", "செயல்")}</TableHead>
                      </TableRow></TableHeader>
                      <TableBody>
                        {invoices.map((inv, i) => (
                          <TableRow key={String(inv.id ?? i)}>
                            <TableCell className="whitespace-nowrap font-medium">{str(inv.invoiceNumber) || `#${str(inv.id)}`}</TableCell>
                            <TableCell className="min-w-36">{shopName(inv)}</TableCell>
                            <TableCell className="whitespace-nowrap">{str(inv.planCode) || "-"}</TableCell>
                            <TableCell className="whitespace-nowrap text-right tabular-nums">{formatPaise(numOr(inv.totalPaise ?? inv.amountPaise))}</TableCell>
                            <TableCell><span className={statusChip(str(inv.status))}>{str(inv.status).replace(/_/g, " ") || "-"}</span></TableCell>
                            <TableCell className="whitespace-nowrap text-xs">
                              {str(inv.paymentSource) === "razorpay"
                                ? t("Razorpay", "Razorpay")
                                : t("Manual record", "கைமுறை பதிவு")}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {formatDate(str(inv.createdAt))}
                              {inv.dueDate ? <span className="block text-xs text-muted-foreground">{t("due", "கெடு")} {formatDate(str(inv.dueDate))}</span> : null}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-right">
                              {str(inv.status) !== "void" && inv.id ? (
                                <Button size="sm" variant="outline" className="h-9"
                                  disabled={voidMutation.isPending}
                                  onClick={() => {
                                    if (window.confirm(t(
                                      "Void this invoice? Revenue will drop it. Subscription period is not changed.",
                                      "இந்த இன்வாய்ஸை ரத்து செய்யவா? வருவாயில் இருந்து நீங்கும். சந்தா காலம் மாறாது.",
                                    ))) voidMutation.mutate(Number(inv.id));
                                  }}>
                                  {t("Void", "ரத்து")}
                                </Button>
                              ) : null}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>
              <div>
                <div className="ent-section-title mb-2 px-4 sm:px-0">{t("Payments", "பணம் செலுத்தல்கள்")}</div>
                {payments.length === 0 ? (
                  <p className="px-4 text-sm text-muted-foreground sm:px-0">{t("No payments recorded.", "பணம் செலுத்தல்கள் இல்லை.")}</p>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader><TableRow>
                        <TableHead>{t("Shop", "கடை")}</TableHead>
                        <TableHead className="text-right">{t("Amount", "தொகை")}</TableHead>
                        <TableHead>{t("Method", "முறை")}</TableHead>
                        <TableHead>{t("Plan", "திட்டம்")}</TableHead>
                        <TableHead>{t("Status", "நிலை")}</TableHead>
                        <TableHead>{t("Date", "தேதி")}</TableHead>
                        <TableHead>{t("Note / ref", "குறிப்பு")}</TableHead>
                      </TableRow></TableHeader>
                      <TableBody>
                        {payments.map((p, i) => (
                          <TableRow key={String(p.id ?? i)}>
                            <TableCell className="min-w-36">{shopName(p)}</TableCell>
                            <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums">{formatPaise(numOr(p.amountPaise ?? p.totalPaise))}</TableCell>
                            <TableCell className="whitespace-nowrap">{str(p.method).replace(/_/g, " ") || "-"}</TableCell>
                            <TableCell className="whitespace-nowrap">{str(p.planCode) || "-"}</TableCell>
                            <TableCell>{p.status ? <span className={statusChip(str(p.status))}>{str(p.status).replace(/_/g, " ")}</span> : "-"}</TableCell>
                            <TableCell className="whitespace-nowrap">{formatDate(str(p.createdAt ?? p.paidAt))}</TableCell>
                            <TableCell className="max-w-56 truncate" title={str(p.note ?? p.reference)}>{str(p.note ?? p.reference) || "-"}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function AnnouncementsTab({ active }: { active: boolean }) {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const [editing, setEditing] = useState<AnnouncementRow | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [deleting, setDeleting] = useState<AnnouncementRow | null>(null);
  const [form, setForm] = useState({ titleEn: "", titleTa: "", bodyEn: "", bodyTa: "", severity: "info", isActive: true });

  const announcements = useQuery({
    queryKey: ["/api/platform/announcements"],
    queryFn: async (): Promise<AnnouncementRow[]> =>
      normalizeList<AnnouncementRow>(await apiJson("GET", "/api/platform/announcements"), "announcements"),
    enabled: active,
    retry: false,
  });
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/platform/announcements"] });
    queryClient.invalidateQueries({ queryKey: ["/api/announcements"] });
  };
  const fail = (err: Error) =>
    toast({ title: t("Announcement action failed", "அறிவிப்புச் செயல் தோல்வி"), description: err.message, variant: "destructive" });

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        titleEn: form.titleEn.trim(),
        titleTa: form.titleTa.trim(),
        bodyEn: form.bodyEn.trim(),
        bodyTa: form.bodyTa.trim(),
        severity: form.severity,
        isActive: form.isActive,
      };
      return editing
        ? apiJson("PATCH", `/api/platform/announcements/${editing.id}`, payload)
        : apiJson("POST", "/api/platform/announcements", payload);
    },
    onSuccess: () => {
      toast({ title: editing ? t("Announcement saved", "அறிவிப்பு சேமிக்கப்பட்டது") : t("Announcement published", "அறிவிப்பு வெளியிடப்பட்டது") });
      setFormOpen(false);
      setEditing(null);
      invalidate();
    },
    onError: fail,
  });
  const toggle = useMutation({
    mutationFn: (a: AnnouncementRow) =>
      apiJson("PATCH", `/api/platform/announcements/${a.id}`, { isActive: a.isActive === false }),
    onSuccess: invalidate,
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: (a: AnnouncementRow) => apiJson("DELETE", `/api/platform/announcements/${a.id}`),
    onSuccess: () => {
      toast({ title: t("Announcement deleted", "அறிவிப்பு நீக்கப்பட்டது") });
      setDeleting(null);
      invalidate();
    },
    onError: fail,
  });

  const openCreate = () => {
    setEditing(null);
    setForm({ titleEn: "", titleTa: "", bodyEn: "", bodyTa: "", severity: "info", isActive: true });
    setFormOpen(true);
  };
  const openEdit = (a: AnnouncementRow) => {
    setEditing(a);
    setForm({
      titleEn: a.titleEn ?? "", titleTa: a.titleTa ?? "",
      bodyEn: a.bodyEn ?? "", bodyTa: a.bodyTa ?? "",
      severity: str(a.severity) || "info", isActive: a.isActive !== false,
    });
    setFormOpen(true);
  };
  const rows = announcements.data ?? [];

  return (
    <Card>
      <CardHeader className="gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="flex-1 text-base">{t("Announcements to shops", "கடைகளுக்கான அறிவிப்புகள்")}</CardTitle>
          <Button size="sm" className="h-11 bg-teal-600 text-white hover:bg-teal-700" onClick={openCreate}>
            <Plus className="mr-1 h-4 w-4" />{t("New announcement", "புதிய அறிவிப்பு")}
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          {t("Active announcements appear as a banner in every shop (one language at a time). Shops can dismiss each one.", "செயலில் உள்ள அறிவிப்புகள் ஒவ்வொரு கடையிலும் பேனராகத் தோன்றும் (ஒரு நேரத்தில் ஒரு மொழி). கடைகள் மூடலாம்.")}
        </p>
      </CardHeader>
      <CardContent>
        {announcements.isLoading ? (
          <div className="ent-loading"><Loader2 className="h-5 w-5 animate-spin" />{t("Loading announcements…", "அறிவிப்புகள் ஏற்றப்படுகின்றன…")}</div>
        ) : announcements.isError ? (
          <ErrorRetry message={t("Could not load announcements.", "அறிவிப்புகளை ஏற்ற முடியவில்லை.")} onRetry={() => announcements.refetch()} />
        ) : rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("No announcements yet.", "இன்னும் அறிவிப்புகள் இல்லை.")}</p>
        ) : (
          <ul className="space-y-3">
            {rows.map((a) => {
              const title = (language === "ta" ? a.titleTa || a.titleEn : a.titleEn || a.titleTa) ?? "";
              const body = (language === "ta" ? a.bodyTa || a.bodyEn : a.bodyEn || a.bodyTa) ?? "";
              return (
                <li key={String(a.id)} className="rounded-2xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 font-semibold">{title || "-"}</span>
                    <span className={statusChip(str(a.severity) || "info")}>{str(a.severity) || "info"}</span>
                    {a.isActive === false
                      ? <span className="ent-chip-neutral">{t("inactive", "செயலில் இல்லை")}</span>
                      : <span className="ent-chip-success">{t("active", "செயலில்")}</span>}
                    <span className="text-xs text-muted-foreground">{formatDate(a.createdAt)}</span>
                  </div>
                  {body && <p className="mt-1 text-sm text-muted-foreground">{body}</p>}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outline" className="h-10" onClick={() => openEdit(a)}>
                      <Pencil className="mr-1 h-4 w-4" />{t("Edit", "திருத்து")}
                    </Button>
                    <span className="flex items-center gap-2 text-sm font-medium">
                      {t("Active", "செயலில்")}
                      <Switch checked={a.isActive !== false} disabled={toggle.isPending}
                        aria-label={t("Announcement active", "அறிவிப்பு செயலில்")}
                        onCheckedChange={() => toggle.mutate(a)} />
                    </span>
                    <Button size="sm" variant="destructive" className="h-10" onClick={() => setDeleting(a)}>
                      <Trash2 className="mr-1 h-4 w-4" />{t("Delete", "நீக்கு")}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? t("Edit announcement", "அறிவிப்பு திருத்து") : t("New announcement", "புதிய அறிவிப்பு")}</DialogTitle>
            <DialogDescription>
              {t("Write both languages; each shop sees only its selected language.", "இரு மொழிகளிலும் எழுதவும்; ஒவ்வொரு கடையும் தேர்ந்த மொழியை மட்டும் காணும்.")}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={`${t("Title (English)", "தலைப்பு (English)")} *`} htmlFor="ann-title-en">
              <Input id="ann-title-en" className="h-11" value={form.titleEn}
                onChange={(e) => setForm((f) => ({ ...f, titleEn: e.target.value }))} />
            </Field>
            <Field label={t("Title (Tamil)", "தலைப்பு (தமிழ்)")} htmlFor="ann-title-ta">
              <Input id="ann-title-ta" className="h-11" value={form.titleTa}
                onChange={(e) => setForm((f) => ({ ...f, titleTa: e.target.value }))} />
            </Field>
            <Field label={t("Message (English)", "செய்தி (English)")} htmlFor="ann-body-en">
              <Textarea id="ann-body-en" rows={3} value={form.bodyEn}
                onChange={(e) => setForm((f) => ({ ...f, bodyEn: e.target.value }))} />
            </Field>
            <Field label={t("Message (Tamil)", "செய்தி (தமிழ்)")} htmlFor="ann-body-ta">
              <Textarea id="ann-body-ta" rows={3} value={form.bodyTa}
                onChange={(e) => setForm((f) => ({ ...f, bodyTa: e.target.value }))} />
            </Field>
            <Field label={t("Severity", "முக்கியத்துவம்")}>
              <Select value={form.severity} onValueChange={(v) => setForm((f) => ({ ...f, severity: v }))}>
                <SelectTrigger className="h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="info">{t("Info", "தகவல்")}</SelectItem>
                  <SelectItem value="success">{t("Success", "வெற்றி")}</SelectItem>
                  <SelectItem value="warning">{t("Warning", "எச்சரிக்கை")}</SelectItem>
                  <SelectItem value="critical">{t("Critical", "மிக முக்கியம்")}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <label className="flex cursor-pointer items-center justify-between gap-3 self-end rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium">
              {t("Active (visible to shops)", "செயலில் (கடைகளுக்குத் தெரியும்)")}
              <Switch checked={form.isActive} aria-label={t("Announcement active", "அறிவிப்பு செயலில்")}
                onCheckedChange={(v) => setForm((f) => ({ ...f, isActive: v }))} />
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)}>{t("Cancel", "ரத்து")}</Button>
            <Button className="bg-teal-600 text-white hover:bg-teal-700"
              disabled={save.isPending || (!form.titleEn.trim() && !form.titleTa.trim())}
              onClick={() => save.mutate()}>
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {editing ? t("Save", "சேமி") : t("Publish", "வெளியிடு")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("Delete this announcement?", "இந்த அறிவிப்பை நீக்கவா?")}</DialogTitle>
            <DialogDescription>
              {(language === "ta" ? deleting?.titleTa || deleting?.titleEn : deleting?.titleEn || deleting?.titleTa) ?? ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>{t("Cancel", "ரத்து")}</Button>
            <Button variant="destructive" disabled={remove.isPending}
              onClick={() => deleting && remove.mutate(deleting)}>
              {remove.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t("Delete", "நீக்கு")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function SettingsTab({ active }: { active: boolean }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const settings = useQuery({
    queryKey: ["/api/platform/settings"],
    queryFn: async (): Promise<PlatformSettings> => {
      const body = asRecord(await apiJson("GET", "/api/platform/settings"));
      return asRecord(body.settings ?? body) as PlatformSettings;
    },
    enabled: active,
    retry: false,
  });
  const [local, setLocal] = useState<PlatformSettings | null>(null);
  useEffect(() => {
    if (settings.data) setLocal(settings.data);
  }, [settings.data]);

  const save = useMutation({
    mutationFn: (next: PlatformSettings) =>
      apiJson("PATCH", "/api/platform/settings", {
        signupEnabled: next.signupEnabled !== false,
        maintenanceMode: next.maintenanceMode === true,
        whatsappEnabled: next.whatsappEnabled !== false,
      }),
    onSuccess: () => {
      toast({ title: t("Settings saved", "அமைப்புகள் சேமிக்கப்பட்டன") });
      queryClient.invalidateQueries({ queryKey: ["/api/platform/settings"] });
    },
    onError: (err: Error) => {
      toast({ title: t("Could not save settings", "அமைப்புகளைச் சேமிக்க முடியவில்லை"), description: err.message, variant: "destructive" });
      settings.refetch();
    },
  });

  const value: PlatformSettings = local ?? settings.data ?? {};
  const toggle = (key: "signupEnabled" | "maintenanceMode" | "whatsappEnabled", v: boolean) => {
    const next = { ...value, [key]: v };
    setLocal(next);
    save.mutate(next);
  };
  const rows: Array<{
    key: "signupEnabled" | "maintenanceMode" | "whatsappEnabled";
    en: string; ta: string; descEn: string; descTa: string; danger?: boolean;
  }> = [
    {
      key: "signupEnabled", en: "New shop signups", ta: "புதிய கடைப் பதிவுகள்",
      descEn: "Allow new businesses to create an account and start a trial.",
      descTa: "புதிய வணிகங்கள் கணக்கு உருவாக்கி சோதனை தொடங்க அனுமதி.",
    },
    {
      key: "whatsappEnabled", en: "WhatsApp sending (platform-wide)", ta: "WhatsApp அனுப்புதல் (முழு பிளாட்ஃபார்ம்)",
      descEn: "Master switch for WhatsApp bills and reminders from every shop's own number.",
      descTa: "ஒவ்வொரு கடையின் சொந்த எண்ணிலிருந்து WhatsApp பில்கள் மற்றும் நினைவூட்டல்களுக்கான முதன்மை சுவிட்ச்.",
    },
    {
      key: "maintenanceMode", en: "Maintenance mode", ta: "பராமரிப்பு பயன்முறை",
      descEn: "Temporarily pause shop access while you deploy or fix something. Use with care.",
      descTa: "புதுப்பிப்பு அல்லது சரிசெய்தலின் போது கடை அணுகலைத் தற்காலிகமாக நிறுத்தவும். கவனமாகப் பயன்படுத்தவும்.",
      danger: true,
    },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("Platform settings", "பிளாட்ஃபார்ம் அமைப்புகள்")}</CardTitle>
        </CardHeader>
        <CardContent>
          {settings.isLoading ? (
            <div className="ent-loading"><Loader2 className="h-5 w-5 animate-spin" />{t("Loading settings…", "அமைப்புகள் ஏற்றப்படுகின்றன…")}</div>
          ) : settings.isError ? (
            <ErrorRetry message={t("Could not load platform settings.", "பிளாட்ஃபார்ம் அமைப்புகளை ஏற்ற முடியவில்லை.")} onRetry={() => settings.refetch()} />
          ) : (
            <div className="divide-y divide-slate-100">
              {rows.map((row) => {
                const checked = row.key === "maintenanceMode" ? value[row.key] === true : value[row.key] !== false;
                return (
                  <div key={row.key} className="flex flex-wrap items-center gap-3 py-4">
                    <div className="min-w-0 flex-1">
                      <p className={`font-semibold ${row.danger && checked ? "text-red-700" : ""}`}>{t(row.en, row.ta)}</p>
                      <p className="text-sm text-muted-foreground">{t(row.descEn, row.descTa)}</p>
                    </div>
                    <span className={checked ? (row.danger ? "ent-chip-danger" : "ent-chip-success") : "ent-chip-neutral"}>
                      {checked ? t("On", "ஆன்") : t("Off", "ஆஃப்")}
                    </span>
                    <Switch checked={checked} disabled={save.isPending}
                      aria-label={t(row.en, row.ta)}
                      onCheckedChange={(v) => toggle(row.key, v)} />
                  </div>
                );
              })}
              {save.isPending && (
                <p className="flex items-center gap-2 pt-3 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />{t("Saving…", "சேமிக்கிறது…")}
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardContent className="space-y-1 p-4 text-sm">
          <p className="font-semibold">{t("Per-shop feature flags", "கடை வாரியான அம்சக் கொடிகள்")}</p>
          <p className="text-muted-foreground">
            {t(
              "Feature flags and limit overrides are set per shop: open Shops → View a shop → Feature flags & limit overrides.",
              "அம்சக் கொடிகள் மற்றும் வரம்பு மாற்றங்கள் கடை வாரியாக அமைக்கப்படும்: கடைகள் → ஒரு கடையைப் பார் → அம்சக் கொடிகள் & வரம்பு மாற்றங்கள்.",
            )}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function HealthTab({ active }: { active: boolean }) {
  const { t } = useLanguage();
  const health = useQuery({
    queryKey: ["/api/platform/health"],
    queryFn: async (): Promise<Raw> => {
      const body = asRecord(await apiJson("GET", "/api/platform/health"));
      return asRecord(body.health ?? body);
    },
    enabled: active,
    retry: false,
    refetchInterval: active ? 30_000 : false,
  });
  const data = health.data ?? {};
  const overall = str(data.status ?? data.overall);
  const primitives = Object.entries(data).filter(
    ([k, v]) => k !== "status" && (v === null || ["string", "number", "boolean"].includes(typeof v)),
  );
  const nested = Object.entries(data).filter(
    ([, v]) => v !== null && typeof v === "object",
  );

  const formatValue = (key: string, v: unknown): React.ReactNode => {
    if (typeof v === "boolean") {
      return <span className={v ? "ent-chip-success" : "ent-chip-neutral"}>{v ? t("Yes", "ஆம்") : t("No", "இல்லை")}</span>;
    }
    if (v === null || v === undefined || v === "") return "-";
    if (typeof v === "number" && /uptime/i.test(key)) {
      const h = Math.floor(v / 3600);
      const m = Math.floor((v % 3600) / 60);
      return h > 0 ? `${h}h ${m}m` : `${m}m ${Math.floor(v % 60)}s`;
    }
    if (typeof v === "string" && /at$|time|date/i.test(key) && !Number.isNaN(Date.parse(v))) {
      return `${formatDate(v)} ${new Date(v).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`;
    }
    const s = String(v);
    if (/^(ok|healthy|connected|active|up|down|error|degraded|warning|critical|disconnected)$/i.test(s)) {
      return <span className={statusChip(s === "up" ? "ok" : s === "degraded" ? "warning" : s)}>{s}</span>;
    }
    return s;
  };
  const labelOf = (key: string) =>
    key.replace(/([A-Z])/g, " $1").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()).trim();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex flex-1 items-center gap-2 text-base font-bold">
          <Activity className="h-5 w-5 text-teal-700" />{t("System health", "அமைப்பு நிலை")}
          {overall && <span className={statusChip(overall === "up" ? "ok" : overall)}>{overall}</span>}
        </h2>
        <Button size="sm" variant="outline" className="h-11" disabled={health.isFetching} onClick={() => health.refetch()}>
          <RefreshCw className={`mr-1 h-4 w-4 ${health.isFetching ? "animate-spin" : ""}`} />
          {t("Refresh", "புதுப்பி")}
        </Button>
      </div>
      {health.isLoading ? (
        <div className="ent-loading"><Loader2 className="h-5 w-5 animate-spin" />{t("Checking health…", "நிலையைச் சரிபார்க்கிறது…")}</div>
      ) : health.isError ? (
        <ErrorRetry message={t("Could not load system health.", "அமைப்பு நிலையை ஏற்ற முடியவில்லை.")} onRetry={() => health.refetch()} />
      ) : primitives.length === 0 && nested.length === 0 ? (
        <Card><CardContent className="p-6 text-center text-sm text-muted-foreground">
          {t("Health endpoint returned no details.", "நிலை முனைப்புள்ளி விவரங்கள் எதையும் தரவில்லை.")}
        </CardContent></Card>
      ) : (
        <>
          {primitives.length > 0 && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
              {primitives.map(([key, v]) => (
                <div key={key} className="ent-stat min-w-0">
                  <div className="ent-stat-label">{labelOf(key)}</div>
                  <div className="mt-1 truncate text-lg font-bold tabular-nums" title={str(v)}>{formatValue(key, v)}</div>
                </div>
              ))}
            </div>
          )}
          {nested.length > 0 && (
            <div className="grid gap-4 md:grid-cols-2">
              {nested.map(([key, v]) => (
                <Card key={key}>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">{labelOf(key)}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {Array.isArray(v) ? (
                      v.length === 0 ? (
                        <p className="text-sm text-muted-foreground">-</p>
                      ) : (
                        <ul className="space-y-1.5 text-sm">
                          {v.map((item, i) => {
                            const rec = asRecord(item);
                            const name = str(rec.name ?? rec.key ?? rec.service ?? rec.check) || `#${i + 1}`;
                            const st = str(rec.status ?? rec.state ?? (rec.ok === true ? "ok" : rec.ok === false ? "error" : ""));
                            const extra = str(rec.message ?? rec.detail ?? rec.latencyMs ?? rec.value);
                            return (
                              <li key={i} className="flex flex-wrap items-center gap-2">
                                <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
                                {extra && <span className="text-xs text-muted-foreground">{extra}</span>}
                                {st && <span className={statusChip(st)}>{st}</span>}
                              </li>
                            );
                          })}
                        </ul>
                      )
                    ) : (
                      <dl className="space-y-1.5 text-sm">
                        {Object.entries(asRecord(v)).map(([k, val]) => (
                          <div key={k} className="flex flex-wrap items-center gap-2">
                            <dt className="min-w-0 flex-1 truncate font-medium">{labelOf(k)}</dt>
                            <dd className="tabular-nums">
                              {val !== null && typeof val === "object"
                                ? <span className="text-xs text-muted-foreground">{JSON.stringify(val)}</span>
                                : formatValue(k, val)}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function PlanEditor({ plan }: { plan: Plan }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [form, setForm] = useState({
    name: plan.name,
    description: plan.description ?? "",
    monthlyRupees: String(plan.priceMonthlyPaise / 100),
    yearlyRupees: String(plan.priceYearlyPaise / 100),
    maxShops: plan.maxShops === null ? "" : String(plan.maxShops),
    maxUsers: plan.maxUsers === null ? "" : String(plan.maxUsers),
    maxBillsPerMonth: plan.maxBillsPerMonth === null ? "" : String(plan.maxBillsPerMonth),
    maxWhatsappPerMonth: plan.maxWhatsappPerMonth === null ? "" : String(plan.maxWhatsappPerMonth),
    isActive: plan.isActive,
    features: { ...plan.features },
  });

  const save = useMutation({
    mutationFn: () => {
      const limit = (v: string) => (v.trim() === "" ? null : Number(v));
      return apiJson("PATCH", `/api/platform/plans/${plan.code}`, {
        name: form.name.trim(),
        description: form.description.trim() || null,
        priceMonthlyPaise: Math.round((Number(form.monthlyRupees) || 0) * 100),
        priceYearlyPaise: Math.round((Number(form.yearlyRupees) || 0) * 100),
        maxShops: limit(form.maxShops),
        maxUsers: limit(form.maxUsers),
        maxBillsPerMonth: limit(form.maxBillsPerMonth),
        maxWhatsappPerMonth: limit(form.maxWhatsappPerMonth),
        features: form.features,
        isActive: form.isActive,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/platform/plans"] });
      queryClient.invalidateQueries({ queryKey: ["/api/plans"] });
      toast({ title: t("Plan saved", "திட்டம் சேமிக்கப்பட்டது"), description: plan.code });
    },
    onError: (err: Error) =>
      toast({ title: t("Could not save plan", "திட்டத்தைச் சேமிக்க முடியவில்லை"), description: err.message, variant: "destructive" }),
  });

  const numField = (key: "monthlyRupees" | "yearlyRupees" | "maxShops" | "maxUsers" | "maxBillsPerMonth" | "maxWhatsappPerMonth", en: string, ta: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`${plan.code}-${key}`}>{t(en, ta)}</Label>
      <Input
        id={`${plan.code}-${key}`}
        type="number"
        min={0}
        className="h-10"
        value={form[key]}
        onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
        placeholder={key.startsWith("max") ? t("Blank = unlimited", "காலி = வரம்பற்றது") : undefined}
      />
    </div>
  );

  const featureRows: Array<[keyof Plan["features"], string, string]> = [
    ["multiShop", "Multi-branch", "பல கிளைகள்"],
    ["whatsappWeb", "WhatsApp Web (QR)", "WhatsApp Web (QR)"],
    ["reportsPdf", "PDF reports", "PDF அறிக்கைகள்"],
    ["ocr", "OCR", "OCR"],
    ["staffLabour", "Staff & labour", "பணியாளர் & தொழிலாளர்"],
    ["vehicles", "Vehicles & loads", "வாகனங்கள் & லோடுகள்"],
    ["profitLoss", "Profit & Loss", "இலாப நட்டம்"],
    ["prioritySupport", "Priority support", "முன்னுரிமை ஆதரவு"],
  ];

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          {plan.name}
          <Badge variant="outline">{plan.code}</Badge>
          <span className="text-xs font-medium text-teal-700">{t("Approved prices", "அங்கீகரிக்கப்பட்ட விலைகள்")}</span>
          <span className="ml-auto flex items-center gap-2 text-sm font-medium">
            {t("Active", "செயலில்")}
            <Switch checked={form.isActive} onCheckedChange={(v) => setForm((f) => ({ ...f, isActive: v }))} aria-label={t("Plan active", "திட்டம் செயலில்")} />
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={`${plan.code}-name`}>{t("Name", "பெயர்")}</Label>
            <Input id={`${plan.code}-name`} className="h-10" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${plan.code}-desc`}>{t("Description", "விளக்கம்")}</Label>
            <Input id={`${plan.code}-desc`} className="h-10" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
          </div>
          {numField("monthlyRupees", "Monthly price ₹", "மாத விலை ₹")}
          {numField("yearlyRupees", "Yearly price ₹", "ஆண்டு விலை ₹")}
          {numField("maxShops", "Max branches", "அதிகபட்ச கிளைகள்")}
          {numField("maxUsers", "Max users", "அதிகபட்ச பயனர்கள்")}
          {numField("maxBillsPerMonth", "Max bills / month", "அதிகபட்ச பில்கள் / மாதம்")}
          {numField("maxWhatsappPerMonth", "Max WhatsApp / month", "அதிகபட்ச WhatsApp / மாதம்")}
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {featureRows.map(([key, en, ta]) => (
            <label key={key} className="flex cursor-pointer items-center gap-2 text-sm font-medium">
              <Checkbox
                checked={form.features[key]}
                onCheckedChange={(v) => setForm((f) => ({ ...f, features: { ...f.features, [key]: v === true } }))}
              />
              {t(en, ta)}
            </label>
          ))}
        </div>
        <Button className="touch-48 bg-teal-600 text-white hover:bg-teal-700" disabled={save.isPending} onClick={() => save.mutate()}>
          {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {t("Save plan", "திட்டத்தைச் சேமி")}
        </Button>
      </CardContent>
    </Card>
  );
}
