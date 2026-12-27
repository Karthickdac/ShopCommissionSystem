import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import {
  AlertTriangle, Building2, Clock, Eye, Loader2, PauseCircle, PlayCircle,
  ScrollText, Search, Settings2, ShieldCheck, TrendingUp, Users,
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
import { PlaceholderPriceNote } from "@/components/plan-cards";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { apiJson, apiRequest, queryClient } from "@/lib/queryClient";
import {
  formatDate, formatPaise, normalizeList, normalizePlan, normalizePlans,
  normalizeUsage, type Plan, type SubscriptionInfo, type TenantInfo,
} from "@/types/api";

/* Defensive shapes: backend payloads may nest or flatten these fields. */
interface TenantRow extends TenantInfo {
  subscription?: SubscriptionInfo | null;
  plan?: unknown;
  effectiveStatus?: string;
  shopsCount?: number;
  usersCount?: number;
  usage?: unknown;
}
interface TenantDetail {
  tenant?: TenantRow;
  subscription?: SubscriptionInfo | null;
  plan?: unknown;
  shops?: Array<Record<string, unknown>>;
  users?: Array<Record<string, unknown>>;
  usage?: unknown;
  invoices?: Array<Record<string, unknown>>;
  audit?: Array<Record<string, unknown>>;
}
interface Overview {
  counts?: Record<string, number>;
  tenantsTotal?: number;
  active?: number;
  trial?: number;
  pastDue?: number;
  suspended?: number;
  mrrPaise?: number;
  byPlan?: Record<string, number> | Array<Record<string, unknown>>;
  byStatus?: Record<string, number> | Array<Record<string, unknown>>;
  recentAudit?: Array<Record<string, unknown>>;
}

const statusChip = (status?: string | null) => {
  const s = String(status ?? "").toLowerCase();
  if (["active"].includes(s)) return "ent-chip-success";
  if (["trialing", "trial"].includes(s)) return "ent-chip-info";
  if (["past_due", "grace"].includes(s)) return "ent-chip-warning";
  if (["suspended", "cancelled", "canceled", "expired", "read_only"].includes(s)) return "ent-chip-danger";
  return "ent-chip-neutral";
};
const planNameOf = (row: { plan?: unknown; subscription?: SubscriptionInfo | null }) =>
  normalizePlan(row.plan)?.name ?? row.subscription?.planCode ?? "-";
const statusOf = (row: TenantRow) =>
  row.effectiveStatus ?? row.subscription?.effectiveStatus ?? row.subscription?.status ?? row.status ?? "-";
const renewalOf = (row: TenantRow) =>
  row.subscription?.trialEndsAt ?? row.subscription?.currentPeriodEnd ?? null;

type ActionKind = "suspend" | "reactivate" | "extend-trial" | "change-plan" | "activate";

export default function PlatformPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const { isPlatformAdmin } = useAuth();
  const [, setLocation] = useLocation();
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [action, setAction] = useState<{ kind: ActionKind; tenant: TenantRow } | null>(null);
  const [actionForm, setActionForm] = useState({ reason: "", days: "7", planCode: "starter", months: "1", amountRupees: "", note: "" });

  const overview = useQuery({
    queryKey: ["/api/platform/overview"],
    queryFn: () => apiJson<Overview>("GET", "/api/platform/overview"),
    enabled: isPlatformAdmin,
    retry: false,
  });
  const tenants = useQuery({
    queryKey: ["/api/platform/tenants", search],
    queryFn: async (): Promise<TenantRow[]> => {
      const q = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
      const rows = normalizeList<Record<string, unknown>>(await apiJson("GET", `/api/platform/tenants${q}`), "tenants");
      return rows.map((row) => {
        const tenant = (row.tenant ?? row.business ?? row.shop ?? {}) as Record<string, unknown>;
        return { ...tenant, ...row, id: (tenant.id ?? row.id) as number } as TenantRow;
      });
    },
    enabled: isPlatformAdmin,
    retry: false,
  });
  const detail = useQuery({
    queryKey: ["/api/platform/tenants", selectedId],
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
    queryKey: ["/api/platform/audit"],
    queryFn: async () =>
      normalizeList<Record<string, unknown>>(await apiJson("GET", "/api/platform/audit?limit=50"), "audit"),
    enabled: isPlatformAdmin,
    retry: false,
  });

  const invalidatePlatform = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/platform/overview"] });
    queryClient.invalidateQueries({ queryKey: ["/api/platform/tenants"] });
    queryClient.invalidateQueries({ queryKey: ["/api/platform/audit"] });
  };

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
      });
    },
    onSuccess: () => {
      toast({ title: t("Done", "முடிந்தது"), description: t("Shop updated.", "வணிகம் புதுப்பிக்கப்பட்டது.") });
      setAction(null);
      invalidatePlatform();
    },
    onError: (err: Error) =>
      toast({ title: t("Action failed", "செயல் தோல்வி"), description: err.message, variant: "destructive" }),
  });

  const enterSupportView = async (shopId: number) => {
    try {
      await apiRequest("POST", "/api/select-shop", { shopId });
      queryClient.clear();
      window.location.replace("/");
    } catch (err) {
      toast({
        title: t("Could not enter support view", "ஆதரவு பார்வையில் நுழைய முடியவில்லை"),
        description: err instanceof Error ? err.message : String(err),
        variant: "destructive",
      });
    }
  };

  const counts: Record<string, number> = {
    tenants: overview.data?.tenantsTotal ?? overview.data?.counts?.tenants ?? overview.data?.counts?.total ?? 0,
    active: overview.data?.active ?? overview.data?.counts?.active ?? 0,
    trial: overview.data?.trial ?? overview.data?.counts?.trial ?? 0,
    pastDue: overview.data?.pastDue ?? overview.data?.counts?.pastDue ?? overview.data?.counts?.past_due ?? 0,
    suspended: overview.data?.suspended ?? overview.data?.counts?.suspended ?? 0,
  };
  const tenantRows = useMemo(() => tenants.data ?? [], [tenants.data]);
  const detailTenant: TenantRow | undefined = detail.data?.tenant
    ? { ...detail.data.tenant, subscription: detail.data.subscription ?? detail.data.tenant.subscription, plan: detail.data.plan ?? detail.data.tenant.plan }
    : tenantRows.find((r) => r.id === selectedId);
  const detailUsage = normalizeUsage(detail.data?.usage ?? detailTenant?.usage);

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
    [t("Shops (businesses)", "கடைகள் (வணிகங்கள்)"), String(counts.tenants ?? counts.total ?? tenantRows.length), <Building2 key="i" className="h-5 w-5 text-teal-700" />],
    [t("Active", "செயலில்"), String(counts.active ?? "-"), <PlayCircle key="i" className="h-5 w-5 text-emerald-600" />],
    [t("On trial", "சோதனையில்"), String(counts.trial ?? counts.trialing ?? "-"), <Clock key="i" className="h-5 w-5 text-sky-600" />],
    [t("Past due", "தாமதம்"), String(counts.pastDue ?? counts.past_due ?? "-"), <AlertTriangle key="i" className="h-5 w-5 text-amber-600" />],
    [t("Suspended", "நிறுத்தப்பட்டது"), String(counts.suspended ?? "-"), <PauseCircle key="i" className="h-5 w-5 text-red-600" />],
    [t("MRR", "MRR"), formatPaise(overview.data?.mrrPaise), <TrendingUp key="i" className="h-5 w-5 text-teal-700" />],
  ];

  const openAction = (kind: ActionKind, tenant: TenantRow) => {
    setActionForm((f) => ({ ...f, reason: "", note: "", amountRupees: "", planCode: tenant.subscription?.planCode && tenant.subscription.planCode !== "trial" ? tenant.subscription.planCode : "starter" }));
    setAction({ kind, tenant });
  };

  const auditTable = (rows: Array<Record<string, unknown>>) => (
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
              <TableCell className="max-w-64 truncate">{String(row.details ?? row.reason ?? "-")}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      {/* Distinct platform header */}
      <div className="rounded-2xl px-5 py-4 text-white" style={{ background: "linear-gradient(135deg,#1E1B4B,#0B1F3A)" }}>
        <div className="flex flex-wrap items-center gap-3">
          <ShieldCheck className="h-8 w-8 text-purple-300" />
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-extrabold tracking-tight md:text-2xl">
              {t("Platform console", "பிளாட்ஃபார்ம் கன்சோல்")}
              <Badge className="ml-3 bg-purple-500 text-white align-middle">Platform</Badge>
            </h1>
            <p className="text-sm text-slate-300">
              {t("All shops (businesses), branches, plans and subscriptions. Support view actions are audited.", "அனைத்து கடைகள் (வணிகங்கள்), திட்டங்கள், சந்தாக்கள். ஆதரவு செயல்கள் தணிக்கை செய்யப்படும்.")}
            </p>
          </div>
          <Button variant="outline" className="border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white" onClick={() => setLocation("/")}>
            {t("Go to app", "செயலிக்குச் செல்")}
          </Button>
        </div>
      </div>

      {overview.isError && (
        <div className="ent-error" role="alert">
          {t("Could not load platform overview.", "பிளாட்ஃபார்ம் சுருக்கத்தை ஏற்ற முடியவில்லை.")}{" "}
          <button type="button" className="font-bold underline" onClick={() => overview.refetch()}>{t("Retry", "மீண்டும் முயற்சி")}</button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {statCards.map(([label, value, icon]) => (
          <div key={label} className="ent-stat min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="ent-stat-label">{label}</span>{icon}
            </div>
            <div className="ent-stat-value mt-1 truncate">{overview.isLoading ? "…" : value}</div>
          </div>
        ))}
      </div>

      <Tabs defaultValue="tenants">
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="tenants" className="touch-48"><Building2 className="mr-2 h-4 w-4" />{t("Shops (businesses)", "கடைகள் (வணிகங்கள்)")}</TabsTrigger>
          <TabsTrigger value="plans" className="touch-48"><Settings2 className="mr-2 h-4 w-4" />{t("Plans & prices", "திட்டங்கள் & விலைகள்")}</TabsTrigger>
          <TabsTrigger value="audit" className="touch-48"><ScrollText className="mr-2 h-4 w-4" />{t("Audit log", "தணிக்கைப் பதிவு")}</TabsTrigger>
        </TabsList>

        {/* Tenants */}
        <TabsContent value="tenants" className="space-y-4">
          <Card>
            <CardHeader className="gap-3">
              <CardTitle className="text-base">{t("Shops (businesses)", "கடைகள் (வணிகங்கள்)")}</CardTitle>
              <div className="relative max-w-md">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="h-11 pl-9"
                  placeholder={t("Search shop, owner, mobile, email…", "கடை, உரிமையாளர், மொபைல், மின்னஞ்சல் தேடு…")}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label={t("Search shops", "கடைகளைத் தேடு")}
                />
              </div>
            </CardHeader>
            <CardContent className="p-0 sm:p-6 sm:pt-0">
              {tenants.isLoading ? (
                <div className="ent-loading"><Loader2 className="h-5 w-5 animate-spin" />{t("Loading shops…", "கடைகள் (வணிகங்கள்) ஏற்றப்படுகின்றன…")}</div>
              ) : tenants.isError ? (
                <p className="ent-error mx-4 mb-4" role="alert">
                  {t("Could not load shops.", "வணிகங்களை ஏற்ற முடியவில்லை.")}{" "}
                  <button type="button" className="font-bold underline" onClick={() => tenants.refetch()}>{t("Retry", "மீண்டும் முயற்சி")}</button>
                </p>
              ) : tenantRows.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                  {search ? t("No shops match that search.", "அந்தத் தேடலுக்கு கடைகள் (வணிகங்கள்) இல்லை.") : t("No shops yet. New signups will appear here.", "இன்னும் கடைகள் (வணிகங்கள்) இல்லை. புதிய பதிவுகள் இங்கு தோன்றும்.")}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("Shop", "கடை")}</TableHead>
                        <TableHead>{t("Owner / contact", "உரிமையாளர் / தொடர்பு")}</TableHead>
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
                              <div className="text-xs text-muted-foreground">{row.slug ?? `#${row.id}`} · {formatDate(row.createdAt)}</div>
                            </TableCell>
                            <TableCell className="min-w-40 text-sm">
                              <div>{row.ownerName ?? "-"}</div>
                              <div className="text-xs text-muted-foreground">{row.mobile ?? ""}{row.email ? ` · ${row.email}` : ""}</div>
                            </TableCell>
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
                    <Button size="sm" className="bg-teal-600 text-white hover:bg-teal-700" onClick={() => openAction("activate", detailTenant)}>{t("Manual activate", "கைமுறை செயல்படுத்தல்")}</Button>
                    <Button size="sm" variant="outline" onClick={() => openAction("change-plan", detailTenant)}>{t("Change plan", "திட்டத்தை மாற்று")}</Button>
                    <Button size="sm" variant="outline" onClick={() => openAction("extend-trial", detailTenant)}>{t("Extend trial", "சோதனையை நீட்டி")}</Button>
                    {String(statusOf(detailTenant)).toLowerCase() === "suspended" ? (
                      <Button size="sm" variant="outline" onClick={() => openAction("reactivate", detailTenant)}>{t("Reactivate", "மீண்டும் செயல்படுத்து")}</Button>
                    ) : (
                      <Button size="sm" variant="destructive" onClick={() => openAction("suspend", detailTenant)}>{t("Suspend", "நிறுத்து")}</Button>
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
                  </div>
                  <div>
                    <div className="ent-section-title">{t("Contact", "தொடர்பு")}</div>
                    <p className="mt-1">{detailTenant?.ownerName ?? "-"}</p>
                    <p>{detailTenant?.mobile ?? ""} {detailTenant?.email ?? ""}</p>
                    <p>{detailTenant?.city ?? ""} {detailTenant?.state ?? ""}</p>
                  </div>
                </div>

                <div>
                  <div className="ent-section-title mb-2">{t("Shops — enter support view", "கடைகள் — ஆதரவு பார்வையில் நுழை")}</div>
                  {(detail.data?.shops ?? []).length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t("No shops returned for this business.", "இந்த வணிகத்திற்கு கடைகள் இல்லை.")}</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {(detail.data?.shops ?? []).map((shop) => (
                        <Button key={String(shop.id)} variant="outline" size="sm" onClick={() => enterSupportView(Number(shop.id))}>
                          <Eye className="mr-1 h-4 w-4" />
                          {String(shop.name ?? `#${shop.id}`)}
                          {shop.tamilName ? <span className="ml-1 text-muted-foreground">({String(shop.tamilName)})</span> : null}
                        </Button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <div>
                    <div className="ent-section-title mb-2 flex items-center gap-1"><Users className="h-4 w-4" />{t("Users", "பயனர்கள்")}</div>
                    {(detail.data?.users ?? []).length === 0 ? (
                      <p className="text-sm text-muted-foreground">-</p>
                    ) : (
                      <ul className="space-y-1 text-sm">
                        {(detail.data?.users ?? []).map((u) => (
                          <li key={String(u.id)} className="flex flex-wrap gap-2">
                            <span className="font-medium">{String(u.fullName ?? u.username ?? `#${u.id}`)}</span>
                            <span className="ent-chip-neutral">{String(u.role ?? "-")}</span>
                            <span className="text-muted-foreground">{String(u.mobile ?? u.email ?? "")}</span>
                            {u.isActive === false && <span className="ent-chip-danger">{t("inactive", "செயலில் இல்லை")}</span>}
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
                      <ul className="space-y-1 text-sm">
                        {(detail.data?.invoices ?? []).map((inv) => (
                          <li key={String(inv.id)} className="flex flex-wrap gap-2 tabular-nums">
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

        {/* Plans editor */}
        <TabsContent value="plans" className="space-y-4">
          <PlaceholderPriceNote />
          {platformPlans.isLoading ? (
            <div className="ent-loading"><Loader2 className="h-5 w-5 animate-spin" />{t("Loading plans…", "திட்டங்கள் ஏற்றப்படுகின்றன…")}</div>
          ) : platformPlans.isError || (platformPlans.data ?? []).length === 0 ? (
            <p className="ent-error" role="alert">
              {t("Could not load plans for editing.", "திருத்த திட்டங்களை ஏற்ற முடியவில்லை.")}{" "}
              <button type="button" className="font-bold underline" onClick={() => platformPlans.refetch()}>{t("Retry", "மீண்டும் முயற்சி")}</button>
            </p>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {(platformPlans.data ?? []).map((plan) => (
                <PlanEditor key={plan.code} plan={plan} />
              ))}
            </div>
          )}
        </TabsContent>

        {/* Audit */}
        <TabsContent value="audit">
          <Card>
            <CardContent className="p-0 sm:p-6">
              {audit.isLoading ? (
                <div className="ent-loading"><Loader2 className="h-5 w-5 animate-spin" />{t("Loading audit log…", "தணிக்கைப் பதிவு ஏற்றப்படுகிறது…")}</div>
              ) : audit.isError || (audit.data ?? []).length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-muted-foreground">{t("No audit entries to show.", "காட்ட தணிக்கைப் பதிவுகள் இல்லை.")}</p>
              ) : (
                auditTable(audit.data ?? [])
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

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
                <Select value={actionForm.planCode} onValueChange={(v) => setActionForm((f) => ({ ...f, planCode: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(platformPlans.data ?? []).filter((p) => p.code !== "trial").map((p) => (
                      <SelectItem key={p.code} value={p.code}>
                        {p.name} — {formatPaise(p.priceMonthlyPaise)}/{t("mo", "மாதம்")} 
                      </SelectItem>
                    ))}
                    {(platformPlans.data ?? []).length === 0 &&
                      ["starter", "growth", "enterprise"].map((code) => (
                        <SelectItem key={code} value={code}>{code}</SelectItem>
                      ))}
                  </SelectContent>
                </Select>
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
