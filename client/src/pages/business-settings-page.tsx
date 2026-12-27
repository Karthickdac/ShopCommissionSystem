import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Building2, Download, Loader2, Lock, Save, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { useAuth } from "@/hooks/use-auth";
import { useEntitlements } from "@/hooks/use-entitlements";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { ApiError, apiJson, apiRequest, queryClient } from "@/lib/queryClient";
import { formatDate, normalizeList, type TenantInfo } from "@/types/api";
import { TRADE_TYPES, TRADE_TYPE_INFO } from "@shared/trade-types";

interface AuditRow {
  id: number;
  action?: string;
  entity?: string;
  entityId?: string | number;
  actorName?: string;
  username?: string;
  details?: string;
  createdAt?: string;
}

type ProfileForm = {
  name: string; ownerName: string; email: string; mobile: string;
  gstNumber: string; address: string; city: string; state: string;
  logoUrl: string; brandColor: string;
  tradeType: string; customTradeName: string; productLabel: string;
};

const emptyForm: ProfileForm = {
  name: "", ownerName: "", email: "", mobile: "", gstNumber: "",
  address: "", city: "", state: "", logoUrl: "", brandColor: "#0D9488",
  tradeType: "general_commission", customTradeName: "", productLabel: "",
};

export default function BusinessSettingsPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const { isTenantAdmin, isPlatformAdmin, tenant } = useAuth();
  const ent = useEntitlements();
  const [form, setForm] = useState<ProfileForm>(emptyForm);
  const [exporting, setExporting] = useState(false);

  const profile = useQuery({
    queryKey: ["/api/tenant/profile"],
    queryFn: async (): Promise<TenantInfo> => {
      const body = await apiJson<Record<string, unknown>>("GET", "/api/tenant/profile");
      return ((body?.tenant as TenantInfo) ?? body) as TenantInfo;
    },
    enabled: isTenantAdmin,
    retry: false,
  });

  const audit = useQuery({
    queryKey: ["/api/tenant/audit"],
    queryFn: async (): Promise<AuditRow[]> => {
      const body = await apiJson("GET", "/api/tenant/audit");
      return normalizeList<AuditRow>(body, "audit");
    },
    enabled: isTenantAdmin,
    retry: false,
  });

  useEffect(() => {
    const src = profile.data ?? tenant;
    if (src) {
      setForm({
        name: src.name ?? "",
        ownerName: src.ownerName ?? "",
        email: src.email ?? "",
        mobile: src.mobile ?? "",
        gstNumber: src.gstNumber ?? "",
        address: src.address ?? "",
        city: src.city ?? "",
        state: src.state ?? "",
        logoUrl: src.logoUrl ?? "",
        brandColor: src.brandColor || "#0D9488",
        tradeType: src.tradeType || "general_commission",
        customTradeName: src.customTradeName ?? "",
        productLabel: src.productLabel ?? "",
      });
    }
  }, [profile.data, tenant]);

  const saveMutation = useMutation({
    mutationFn: () =>
      apiJson("PATCH", "/api/tenant/profile", {
        name: form.name.trim(),
        ownerName: form.ownerName.trim() || null,
        email: form.email.trim() || null,
        mobile: form.mobile.trim() || null,
        gstNumber: form.gstNumber.trim() || null,
        address: form.address.trim() || null,
        city: form.city.trim() || null,
        state: form.state.trim() || null,
        logoUrl: form.logoUrl.trim() || null,
        brandColor: form.brandColor || null,
        tradeType: form.tradeType,
        customTradeName: form.customTradeName.trim() || null,
        productLabel: form.productLabel.trim() || null,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tenant/profile"] });
      queryClient.invalidateQueries({ queryKey: ["/api/user"] });
      toast({ title: t("Business profile saved", "கடை விவரம் சேமிக்கப்பட்டது") });
    },
    onError: (err: Error) => {
      toast({
        title: t("Could not save", "சேமிக்க முடியவில்லை"),
        description:
          err instanceof ApiError && err.isSubscriptionBlocked
            ? t("Read-only mode: profile changes resume after subscription activation. Export below still works.", "படிக்க மட்டும் பயன்முறை: சந்தா செயல்படுத்திய பிறகு மாற்றங்கள் மீண்டும் தொடங்கும். ஏற்றுமதி இன்னும் வேலை செய்யும்.")
            : err.message,
        variant: "destructive",
      });
    },
  });

  const importTemplateMutation = useMutation({
    mutationFn: () => apiJson("POST", "/api/tenant/trade-template", { tradeType: form.tradeType }),
    onSuccess: (r: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/products"] });
      toast({ title: t("Trade template imported", "வர்த்தக டெம்ப்ளேட் இறக்குமதி செய்யப்பட்டது"),
        description: t(`${r?.added ?? 0} products added, ${r?.skipped ?? 0} already present. Set rates in Masters.`,
                       `${r?.added ?? 0} பொருட்கள் சேர்க்கப்பட்டன, ${r?.skipped ?? 0} ஏற்கனவே உள்ளன. மாஸ்டரில் விலை அமைக்கவும்.`) });
    },
    onError: (err: Error) => toast({ title: t("Import failed", "இறக்குமதி தோல்வி"), description: err.message, variant: "destructive" }),
  });

  const handleExport = async () => {
    setExporting(true);
    try {
      const res = await apiRequest("GET", "/api/tenant/export");
      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const match = disposition.match(/filename="?([^";]+)"?/);
      const filename = match?.[1] ?? `business-export-${new Date().toISOString().slice(0, 10)}.xlsx`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast({ title: t("Export downloaded", "ஏற்றுமதி பதிவிறக்கப்பட்டது"), description: filename });
    } catch (err) {
      toast({
        title: t("Export failed", "ஏற்றுமதி தோல்வி"),
        description: err instanceof Error ? err.message : String(err),
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  };

  if (!isTenantAdmin) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardContent className="space-y-3 p-6 text-center">
          <Lock className="mx-auto h-10 w-10 text-slate-400" />
          <p className="font-bold">
            {isPlatformAdmin
              ? t("Shop settings belong to each shop (business)", "கடை அமைப்புகள் ஒவ்வொரு வணிகத்திற்கும் உரியவை")
              : t("Shop settings are managed by your Shop Admin", "கடை அமைப்புகளை உங்கள் கடை நிர்வாகி நிர்வகிக்கிறார்")}
          </p>
          <Button asChild variant="outline">
            <Link href={isPlatformAdmin ? "/platform" : "/"}>
              {isPlatformAdmin ? t("Open platform console", "பிளாட்ஃபார்ம் கன்சோலைத் திற") : t("Back to dashboard", "டாஷ்போர்டிற்குத் திரும்பு")}
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const set = (key: keyof ProfileForm) => (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const fields: Array<[keyof ProfileForm, string, string, string?]> = [
    ["name", "Shop (business) name", "வணிகப் பெயர்"],
    ["ownerName", "Owner name", "உரிமையாளர் பெயர்"],
    ["email", "Email", "மின்னஞ்சல்", "email"],
    ["mobile", "Mobile", "மொபைல்", "tel"],
    ["gstNumber", "GST number", "GST எண்"],
    ["city", "City", "நகரம்"],
    ["state", "State", "மாநிலம்"],
    ["logoUrl", "Logo URL", "லோகோ URL", "url"],
  ];

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      <div>
        <h1 className="ent-page-title">{t("Shop settings", "கடை அமைப்புகள்")}</h1>
        <p className="ent-page-subtitle">
          {t("Profile and branding for your whole business.", "உங்கள் முழு வணிகத்திற்கான விவரம் மற்றும் பிராண்டிங்.")}
          {profile.data?.slug ? ` · ${profile.data.slug}` : ""}
        </p>
      </div>

      {ent.isReadOnly && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900" role="alert">
          <strong>{t("Read-only mode.", "படிக்க மட்டும் பயன்முறை.")}</strong>{" "}
          {t(
            "Saving profile changes may be paused until the subscription is active again. Data export below remains available.",
            "சந்தா மீண்டும் செயலில் வரும் வரை விவர மாற்றங்கள் நிறுத்தப்படலாம். கீழே தரவு ஏற்றுமதி கிடைக்கும்.",
          )}{" "}
          <Link href="/billing" className="font-bold underline">{t("Go to Billing", "பில்லிங்கிற்குச் செல்")}</Link>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Building2 className="h-5 w-5 text-teal-700" />
            {t("Business profile", "கடை விவரம்")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {profile.isLoading ? (
            <div className="ent-loading"><Loader2 className="h-5 w-5 animate-spin" />{t("Loading…", "ஏற்றுகிறது…")}</div>
          ) : (
            <form
              className="space-y-4"
              onSubmit={(e) => { e.preventDefault(); saveMutation.mutate(); }}
            >
              {profile.isError && (
                <p className="ent-error" role="alert">
                  {t("Could not load the saved profile; showing account details instead.", "சேமித்த விவரத்தை ஏற்ற முடியவில்லை; கணக்கு விவரங்கள் காட்டப்படுகின்றன.")}
                </p>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                {fields.map(([key, en, ta, type]) => (
                  <div key={key} className="space-y-2">
                    <Label htmlFor={key}>{t(en, ta)}</Label>
                    <Input id={key} type={type ?? "text"} className="h-11" value={form[key]} onChange={set(key)} />
                  </div>
                ))}
                <div className="space-y-2">
                  <Label htmlFor="tradeType">{t("Trade / market type", "வர்த்தகம் / சந்தை வகை")}</Label>
                  <select id="tradeType" className="flex h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={form.tradeType}
                    onChange={(e) => setForm((prev) => ({ ...prev, tradeType: e.target.value }))}>
                    {TRADE_TYPES.map((code) => (
                      <option key={code} value={code}>{t(TRADE_TYPE_INFO[code].labelEn, TRADE_TYPE_INFO[code].labelTa)}</option>
                    ))}
                  </select>
                </div>
                {form.tradeType === "other" && (
                  <div className="space-y-2">
                    <Label htmlFor="customTradeName">{t("Your trade name", "உங்கள் வர்த்தகப் பெயர்")}</Label>
                    <Input id="customTradeName" className="h-11" value={form.customTradeName} onChange={set("customTradeName")} />
                  </div>
                )}
                <div className="space-y-2">
                  <Label htmlFor="productLabel">{t("Product label (optional)", "பொருள் பெயர் (விருப்பம்)")}</Label>
                  <Input id="productLabel" className="h-11" value={form.productLabel} onChange={set("productLabel")}
                    placeholder={t(TRADE_TYPE_INFO[form.tradeType as keyof typeof TRADE_TYPE_INFO]?.productLabelEn ?? "Item",
                                   TRADE_TYPE_INFO[form.tradeType as keyof typeof TRADE_TYPE_INFO]?.productLabelTa ?? "பொருள்")} />
                </div>
                <div className="space-y-2">
                  <Label>{t("Trade product template", "வர்த்தக பொருள் டெம்ப்ளேட்")}</Label>
                  <Button type="button" variant="outline" className="h-11 w-full"
                    disabled={importTemplateMutation.isPending}
                    onClick={() => importTemplateMutation.mutate()}>
                    {importTemplateMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {t("Import template products", "டெம்ப்ளேட் பொருட்களை இறக்குமதி செய்")}
                  </Button>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="brandColor">{t("Brand colour", "பிராண்ட் நிறம்")}</Label>
                  <div className="flex items-center gap-2">
                    <input
                      id="brandColor"
                      type="color"
                      className="h-11 w-14 shrink-0 cursor-pointer rounded-lg border bg-white p-1"
                      value={/^#[0-9a-fA-F]{6}$/.test(form.brandColor) ? form.brandColor : "#0D9488"}
                      onChange={set("brandColor")}
                    />
                    <Input className="h-11" value={form.brandColor} onChange={set("brandColor")} aria-label={t("Brand colour hex", "பிராண்ட் நிறம்")} />
                  </div>
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="address">{t("Address", "முகவரி")}</Label>
                  <Textarea id="address" value={form.address} onChange={set("address")} rows={3} />
                </div>
              </div>
              {form.logoUrl && (
                <div className="flex items-center gap-3 text-sm text-muted-foreground">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={form.logoUrl} alt="" className="h-12 w-12 rounded-lg border object-contain" />
                  {t("Logo preview", "லோகோ முன்னோட்டம்")}
                </div>
              )}
              <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-muted-foreground">
                {t(
                  "Printed bills use each shop's own header (name, Tamil name, address, GST). Edit those per shop in",
                  "அச்சிட்ட பில்கள் ஒவ்வொரு கடையின் சொந்த தலைப்பைப் (பெயர், தமிழ் பெயர், முகவரி, GST) பயன்படுத்துகின்றன. அவற்றை ஒவ்வொரு கடைக்கும் திருத்தவும்:",
                )}{" "}
                <Link href="/admin/shops" className="font-semibold text-teal-700 hover:underline">
                  {t("Branch Management", "கிளை மேலாண்மை")}
                </Link>
                {t(" and Bill Templates.", " மற்றும் பில் டெம்ப்ளேட்களில்.")}
              </p>
              <Button
                type="submit"
                className="touch-48 bg-teal-600 text-white hover:bg-teal-700"
                disabled={saveMutation.isPending || !form.name.trim()}
              >
                {saveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                {t("Save profile", "விவரத்தைச் சேமி")}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Download className="h-5 w-5 text-teal-700" />
            {t("Your data", "உங்கள் தரவு")}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {t(
              "Download an Excel (XLSX) export of your shop data — customers, products, bills and collections. Available even in read-only mode.",
              "உங்கள் வணிகத் தரவின் Excel (XLSX) ஏற்றுமதியைப் பதிவிறக்கவும் — வாடிக்கையாளர்கள், பொருட்கள், பில்கள், வசூல். படிக்க மட்டும் பயன்முறையிலும் கிடைக்கும்.",
            )}
          </p>
          <Button variant="outline" className="touch-48" onClick={handleExport} disabled={exporting}>
            {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
            {t("Download XLSX export", "XLSX ஏற்றுமதியைப் பதிவிறக்கு")}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ScrollText className="h-5 w-5 text-teal-700" />
            {t("Recent activity (audit log)", "சமீபத்திய செயல்பாடு (தணிக்கைப் பதிவு)")}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 sm:p-6 sm:pt-0">
          {audit.isLoading ? (
            <div className="ent-loading"><Loader2 className="h-5 w-5 animate-spin" />{t("Loading…", "ஏற்றுகிறது…")}</div>
          ) : audit.isError || (audit.data ?? []).length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              {t("No audit entries to show yet.", "காட்ட தணிக்கைப் பதிவுகள் இன்னும் இல்லை.")}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("When", "எப்போது")}</TableHead>
                    <TableHead>{t("Action", "செயல்")}</TableHead>
                    <TableHead>{t("By", "யாரால்")}</TableHead>
                    <TableHead>{t("Details", "விவரங்கள்")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(audit.data ?? []).slice(0, 25).map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="whitespace-nowrap">{formatDate(row.createdAt)}</TableCell>
                      <TableCell className="whitespace-nowrap font-medium">
                        {row.action ?? "-"}
                        {row.entity ? <span className="text-muted-foreground"> · {row.entity}{row.entityId ? ` #${row.entityId}` : ""}</span> : null}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{row.actorName ?? row.username ?? "-"}</TableCell>
                      <TableCell className="max-w-64 truncate">{row.details ?? "-"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
