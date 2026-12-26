import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { useShop } from "@/hooks/use-shop";
import { apiRequest } from "@/lib/queryClient";
import { printReportDocument, generateReportPDF, printBillDocument } from "@/utils/document-print";
import { STAFF_ROLE_INFO, WORK_TYPE_LABELS, WORK_TYPES } from "@shared/staff";
import { downloadCsv, inr, istToday } from "./finance-common";
import { CalendarCheck, Download, IndianRupee, KeyRound, Lock, Pencil, Plus, Printer, Search, Trash2, UserCheck, Users, Wallet } from "lucide-react";

async function api(method: string, url: string, body?: any) {
  const res = await apiRequest(method, url, body);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || json.message || "Request failed");
  return json;
}
const initials = (s: any) => (s.fullName || s.name || s.username || "?").trim().split(/\s+/).slice(0, 2).map((x: string) => x[0]).join("").toUpperCase();

export default function StaffPage() {
  const { t } = useLanguage(); const { toast } = useToast(); const qc = useQueryClient();
  const { shop } = useShop();
  const [search, setSearch] = useState(""); const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all"); const [branchFilter, setBranchFilter] = useState("all");
  const [staffDialog, setStaffDialog] = useState<any>(null);
  const [labourDialog, setLabourDialog] = useState<any>(null);
  const [tempPw, setTempPw] = useState<any>(null);
  const [attDate, setAttDate] = useState(istToday());
  const [attMarks, setAttMarks] = useState<Record<number, string>>({});
  const [musterMarks, setMusterMarks] = useState<Record<number, any>>({});
  const [period, setPeriod] = useState(istToday().slice(0, 7));
  const [payDialog, setPayDialog] = useState<any>(null);
  const [activity, setActivity] = useState<any>(null);

  const staffQ = useQuery<any>({ queryKey: ["/api/staff"], queryFn: () => api("GET", "/api/staff") });
  const labourQ = useQuery<any>({ queryKey: ["/api/labour"], queryFn: () => api("GET", "/api/labour") });
  const attQ = useQuery<any>({ queryKey: ["/api/staff/attendance", attDate], queryFn: () => api("GET", `/api/staff/attendance?date=${attDate}`) });
  const musterQ = useQuery<any>({ queryKey: ["/api/labour/muster", attDate], queryFn: () => api("GET", `/api/labour/muster?from=${attDate}&to=${attDate}`) });
  const payrollQ = useQuery<any>({ queryKey: ["/api/staff/payroll", period], queryFn: () => api("GET", `/api/staff/payroll?period=${period}`) });
  const registerQ = useQuery<any>({
    queryKey: ["/api/labour/register", period],
    queryFn: () => api("GET", `/api/labour/register?from=${period}-01&to=${istToday()}`),
  });
  const staff = staffQ.data?.staff ?? []; const branches = staffQ.data?.branches ?? [];
  const labourers = labourQ.data?.labourers ?? [];
  const invalidate = () => { qc.invalidateQueries({ queryKey: ["/api/staff"] }); qc.invalidateQueries({ queryKey: ["/api/labour"] }); };
  const mutate = useMutation({
    mutationFn: ({ method, url, body }: any) => api(method, url, body),
    onSuccess: (data: any) => {
      invalidate(); qc.invalidateQueries({ queryKey: ["/api/staff/payroll"] });
      qc.invalidateQueries({ queryKey: ["/api/labour/register"] }); qc.invalidateQueries({ queryKey: ["/api/expenses"] });
      if (data?.temporaryPassword) setTempPw(data.temporaryPassword);
      toast({ title: t("Saved", "சேமிக்கப்பட்டது") });
    },
    onError: (e: any) => toast({ title: e.message, variant: "destructive" }),
  });
  const filtered = useMemo(() => staff.filter((s: any) =>
    (roleFilter === "all" || s.role === roleFilter) &&
    (statusFilter === "all" || (statusFilter === "active") === s.isActive) &&
    (branchFilter === "all" || s.branchIds.includes(Number(branchFilter))) &&
    (!search || `${s.fullName} ${s.nameTa} ${s.mobile}`.toLowerCase().includes(search.toLowerCase()))),
  [staff, search, roleFilter, statusFilter, branchFilter]);

  const report = (titleEn: string, titleTa: string, headers: string[], rows: any[][],
    periodLabel: string, totalsRow?: any[], columnWidths?: number[]) => ({
    shop: (shop as any) ?? {}, titleEn, titleTa, period: periodLabel, headers,
    rows: rows.map((r) => r.map((v) => (typeof v === "number" ? v : String(v ?? "")))),
    totalsRow, columnWidths,
  });
  const pdfReport = (doc: ReturnType<typeof report>, filename: string) =>
    void generateReportPDF(doc.rows as any, filename, doc.headers, doc.titleEn, {
      titleTa: doc.titleTa, shopInfo: doc.shop,
      dateRange: { startDate: doc.period, endDate: doc.period },
    }).catch((e) => toast({ title: e.message, variant: "destructive" }));
  const staffDoc = () => report("Staff List", "பணியாளர் பட்டியல்",
    ["Name / பெயர்", "Mobile", "Role / பணி", "Branch / கிளை", "Status"],
    filtered.map((s: any) => [`${s.nameTa || ""} ${s.fullName || s.username}`.trim(), s.mobile || "",
      `${STAFF_ROLE_INFO[s.role]?.en || s.role} / ${STAFF_ROLE_INFO[s.role]?.ta || ""}`,
      s.branches.map((b: any) => b.name).join(", "), s.isActive ? "Active" : "Inactive"]),
    attDate, undefined, [30, 16, 22, 20, 12]);
  const printStaff = () => printReportDocument(staffDoc());
  const musterDoc = () => {
    const rows = labourers.map((l: any) => {
      const m = (musterQ.data?.muster ?? []).find((x: any) => x.labourerId === l.id);
      return [`${l.nameTa || ""} ${l.name}`.trim(),
        `${WORK_TYPE_LABELS[l.workType]?.en || l.workType} / ${WORK_TYPE_LABELS[l.workType]?.ta || ""}`,
        m?.status || "-", m ? Number(m.netPayable) : "", ""];
    });
    const total = rows.reduce((sum: number, r: any[]) => sum + (typeof r[3] === "number" ? r[3] : 0), 0);
    return report("Daily Muster Sheet", "தினசரி வருகை பட்டியல்",
      ["Labourer / தொழிலாளர்", "Work / வேலை", "Status", "Wage / கூலி", "Signature / கையொப்பம்"],
      rows, attDate, ["", "", "Total / மொத்தம்", total, ""], [30, 24, 14, 14, 18]);
  };
  const printMuster = () => printReportDocument(musterDoc());
  const attendanceDoc = () => report("Attendance Register", "வருகை பதிவேடு",
    ["Staff / பணியாளர்", "Role / பணி", "Status", "Signature / கையொப்பம்"],
    staff.filter((x: any) => x.isActive).map((x: any) => {
      const a = (attQ.data?.attendance ?? []).find((r: any) => r.userId === x.id);
      return [`${x.nameTa || ""} ${x.fullName || x.username}`.trim(),
        `${STAFF_ROLE_INFO[x.role]?.en || x.role} / ${STAFF_ROLE_INFO[x.role]?.ta || ""}`,
        attMarks[x.id] ?? a?.status ?? "-", ""];
    }), attDate, undefined, [36, 26, 16, 22]);
  const salaryDoc = () => {
    const rows = (payrollQ.data?.rows ?? []).map((r: any) => [
      `${r.staff.nameTa || ""} ${r.staff.fullName || ""}`.trim(), r.payableDays,
      r.gross, r.outstandingAdvances, r.payroll ? Number(r.payroll.netAmount) : r.net, ""]);
    const tot = (i: number) => rows.reduce((sum: number, r: any[]) => sum + (Number(r[i]) || 0), 0);
    return report("Salary Register", "சம்பள பதிவேடு",
      ["Staff / பணியாளர்", "Payable Days", "Gross", "Advance", "Net / நிகரம்", "Signature"],
      rows, period, ["Total / மொத்தம்", tot(1), tot(2), tot(3), tot(4), ""],
      [30, 14, 16, 14, 16, 16]);
  };
  const printSalary = () => printReportDocument(salaryDoc());
  const wageDoc = () => {
    const rows = (registerQ.data?.rows ?? []).map((r: any) => [
      `${r.labourer.nameTa || ""} ${r.labourer.name}`.trim(),
      `${WORK_TYPE_LABELS[r.labourer.workType]?.en || r.labourer.workType} / ${WORK_TYPE_LABELS[r.labourer.workType]?.ta || ""}`,
      `${r.present}/${r.half}/${r.absent}`, r.overtimeHours, r.earnedInPeriod, r.labourer.pendingPayable, ""]);
    const tot = (i: number) => rows.reduce((sum: number, r: any[]) => sum + (Number(r[i]) || 0), 0);
    return report("Labour Wage Register", "தொழிலாளர் கூலி பதிவேடு",
      ["Labourer / தொழிலாளர்", "Work / வேலை", "Present/Half/Absent", "OT hrs", "Earned", "Pending", "Signature"],
      rows, period, ["Total / மொத்தம்", "", "", tot(3), tot(4), tot(5), ""],
      [26, 20, 16, 10, 14, 14, 16]);
  };
  const printPayslip = (r: any) => printBillDocument({
    shop: (shop as any) ?? {}, titleEn: "Salary Payslip", titleTa: "சம்பள ரசீது",
    billNo: `PAY-${period}-${r.staff.id}`,
    dateTime: new Date().toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" }),
    partyLabelEn: "Staff", partyLabelTa: "பணியாளர்",
    partyName: `${r.staff.nameTa || ""} ${r.staff.fullName || ""}`.trim(),
    partySub: `${period} • ${t("Payable days", "சம்பள நாட்கள்")}: ${r.payableDays}`,
    summary: [
      { labelEn: "Gross Salary", labelTa: "மொத்த சம்பளம்", amount: r.gross },
      { labelEn: "Less: Advance", labelTa: "குறை: முன்பணம்", amount: r.outstandingAdvances, deduction: true },
      { labelEn: "Net Salary", labelTa: "நிகர சம்பளம்", amount: r.payroll ? Number(r.payroll.netAmount) : r.net, bold: true },
    ],
    amountInWordsFor: Math.abs(r.payroll ? Number(r.payroll.netAmount) : r.net),
    signatureLabelEn: "Staff Signature", signatureLabelTa: "பணியாளர் கையொப்பம்",
    paper: "A4",
  });
  const printWageReceipt = (r: any) => printBillDocument({
    shop: (shop as any) ?? {}, titleEn: "Labour Wage Receipt", titleTa: "தொழிலாளர் கூலி ரசீது",
    billNo: `WAGE-${period}-${r.labourer.id}`,
    dateTime: new Date().toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" }),
    partyLabelEn: "Labourer", partyLabelTa: "தொழிலாளர்",
    partyName: `${r.labourer.nameTa || ""} ${r.labourer.name}`.trim(),
    partySub: `${period} • ${t("Present/Half/Absent", "வருகை/அரை/வராதது")}: ${r.present}/${r.half}/${r.absent} • OT ${r.overtimeHours}h`,
    summary: [
      { labelEn: "Earned in Period", labelTa: "காலத்தில் சம்பாதித்தது", amount: r.earnedInPeriod },
      { labelEn: "Pending Payable", labelTa: "நிலுவை கூலி", amount: r.labourer.pendingPayable, bold: true },
    ],
    amountInWordsFor: Math.abs(r.labourer.pendingPayable),
    signatureLabelEn: "Labourer Signature", signatureLabelTa: "தொழிலாளர் கையொப்பம்",
    paper: "thermal80",
  });
  return (
    <div className="mx-auto max-w-7xl space-y-4 p-3 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t("Staff Management", "பணியாளர் மேலாண்மை")}</h1>
          <p className="text-sm text-muted-foreground">{t("Login staff, daily-wage labour, attendance and salary", "உள்நுழைவு பணியாளர், தினக்கூலி, வருகை மற்றும் சம்பளம்")}</p>
        </div>
        <Badge variant="secondary"><Users className="mr-1 h-4 w-4" />{staffQ.data?.usage?.users ?? 0} / {staffQ.data?.usage?.maxUsers ?? "∞"} {t("users", "பயனர்கள்")}</Badge>
      </div>

      <Tabs defaultValue="staff">
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="staff">{t("Staff", "பணியாளர்")}</TabsTrigger>
          <TabsTrigger value="labour">{t("Daily Wages Labour", "தினக்கூலி தொழிலாளர்")}</TabsTrigger>
          <TabsTrigger value="attendance">{t("Attendance / Muster", "வருகை")}</TabsTrigger>
          <TabsTrigger value="payroll">{t("Salary & Wages", "சம்பளம் & கூலி")}</TabsTrigger>
        </TabsList>

        <TabsContent value="staff" className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-[200px] flex-1"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-8" placeholder={t("Search name / mobile", "பெயர் / மொபைல்")} value={search} onChange={(e) => setSearch(e.target.value)} /></div>
            <Select value={roleFilter} onValueChange={setRoleFilter}><SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">{t("All roles", "அனைத்து பணிகள்")}</SelectItem>
                {Object.entries(STAFF_ROLE_INFO).map(([k, v]) => <SelectItem key={k} value={k}>{v.ta} / {v.en}</SelectItem>)}</SelectContent></Select>
            <Select value={branchFilter} onValueChange={setBranchFilter}><SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">{t("All branches", "அனைத்து கிளைகள்")}</SelectItem>
                {branches.map((b: any) => <SelectItem key={b.id} value={String(b.id)}>{b.name}</SelectItem>)}</SelectContent></Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">All</SelectItem><SelectItem value="active">Active</SelectItem><SelectItem value="inactive">Inactive</SelectItem></SelectContent></Select>
            <Button onClick={() => setStaffDialog({})}><Plus className="mr-1 h-4 w-4" />{t("Add Staff", "பணியாளர் சேர்")}</Button>
            <Button variant="outline" onClick={printStaff}><Printer className="mr-1 h-4 w-4" />{t("Print", "அச்சிடு")}</Button>
            <Button variant="outline" onClick={() => pdfReport(staffDoc(), "Staff_List")}>PDF</Button>
            <Button variant="outline" onClick={() => downloadCsv("staff.csv", ["Name", "Mobile", "Role", "Branch", "Status"],
              filtered.map((s: any) => [s.fullName || "", s.mobile || "", s.role, s.branches.map((b: any) => b.name).join(";"), s.isActive ? "active" : "inactive"]))}>
              <Download className="mr-1 h-4 w-4" />Excel</Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((s: any) => (
              <Card key={s.id}><CardContent className="space-y-2 p-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 font-bold text-white">{initials(s)}</div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{s.nameTa ? `${s.nameTa} · ` : ""}{s.fullName || s.username}</div>
                    <div className="text-sm text-muted-foreground">{s.mobile} {s.email ? `· ${s.email}` : ""}</div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      <Badge className={STAFF_ROLE_INFO[s.role]?.color}>{STAFF_ROLE_INFO[s.role]?.ta} / {STAFF_ROLE_INFO[s.role]?.en}</Badge>
                      <Badge variant={s.isActive ? "default" : "destructive"}>{s.isActive ? "Active" : "Inactive"}</Badge>
                      {s.locked && <Badge variant="destructive">Locked</Badge>}
                    </div>
                  </div>
                </div>
                <div className="text-sm">{s.branches.map((b: any) => b.name).join(", ") || "-"}</div>
                <div className="text-xs text-muted-foreground">
                  {t("Last login", "கடைசி உள்நுழைவு")}: {s.lastLoginAt ? new Date(s.lastLoginAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "-"}
                  {Number(s.salaryAmount) > 0 && <> · {s.salaryType === "daily" ? t("Daily", "தினசரி") : t("Monthly", "மாத")}: {inr(Number(s.salaryAmount))}</>}
                  {s.aadhaarMasked && <> · Aadhaar {s.aadhaarMasked}</>}
                </div>
                <div className="flex flex-wrap gap-1">
                  <Button size="sm" variant="outline" onClick={() => setStaffDialog(s)}><Pencil className="h-3 w-3" /></Button>
                  <Button size="sm" variant="outline" title="Reset password" onClick={() => mutate.mutate({ method: "POST", url: `/api/staff/${s.id}/reset-password`, body: {} })}><KeyRound className="h-3 w-3" /></Button>
                  {s.locked && <Button size="sm" variant="outline" onClick={() => mutate.mutate({ method: "POST", url: `/api/staff/${s.id}/unlock`, body: {} })}><Lock className="h-3 w-3" />Unlock</Button>}
                  <Button size="sm" variant="outline" onClick={async () => setActivity(await api("GET", `/api/staff/${s.id}/activity`))}>{t("Activity", "செயல்பாடு")}</Button>
                  <Button size="sm" variant={s.isActive ? "destructive" : "default"}
                    onClick={() => mutate.mutate({ method: "PATCH", url: `/api/staff/${s.id}`, body: { isActive: !s.isActive } })}>
                    {s.isActive ? t("Deactivate", "முடக்கு") : t("Activate", "செயல்படுத்து")}</Button>
                  <Button size="sm" variant="ghost" onClick={() => confirm("Delete staff?") && mutate.mutate({ method: "DELETE", url: `/api/staff/${s.id}` })}><Trash2 className="h-3 w-3" /></Button>
                </div>
              </CardContent></Card>
            ))}
          </div>
          {!filtered.length && <p className="py-8 text-center text-muted-foreground">{staffQ.isLoading ? "Loading…" : t("No staff found", "பணியாளர் இல்லை")}</p>}
        </TabsContent>

        <TabsContent value="labour" className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setLabourDialog({})}><Plus className="mr-1 h-4 w-4" />{t("Add Labourer (no login)", "தொழிலாளர் சேர்")}</Button>
            <Button variant="outline" onClick={printMuster}><Printer className="mr-1 h-4 w-4" />{t("Muster Print", "வருகை அச்சு")}</Button>
            <Button variant="outline" onClick={() => pdfReport(musterDoc(), "Muster_Sheet")}>{t("Muster PDF", "வருகை PDF")}</Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {labourers.map((l: any) => (
              <Card key={l.id}><CardContent className="space-y-2 p-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-amber-500 to-orange-600 font-bold text-white">{initials(l)}</div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{l.nameTa ? `${l.nameTa} · ` : ""}{l.name}</div>
                    <div className="text-sm text-muted-foreground">{l.mobile || "-"} {l.place ? `· ${l.place}` : ""}</div>
                    <Badge variant="secondary">{WORK_TYPE_LABELS[l.workType]?.ta || l.workType} / {WORK_TYPE_LABELS[l.workType]?.en || ""}</Badge>
                    {!l.isActive && <Badge variant="destructive" className="ml-1">Inactive</Badge>}
                  </div>
                </div>
                <div className="text-sm">{t("Daily wage", "தினக்கூலி")}: <b>{inr(Number(l.dailyWage))}</b>
                  {l.halfDayWage && <> · {t("Half", "அரை")}: {inr(Number(l.halfDayWage))}</>}
                  {Number(l.overtimePerHour) > 0 && <> · OT/hr: {inr(Number(l.overtimePerHour))}</>}</div>
                <div className="text-sm">{t("Pending payable", "நிலுவை")}: <b className="text-orange-600">{inr(l.pendingPayable)}</b>
                  {l.outstandingAdvance > 0 && <> · {t("Advance", "முன்பணம்")}: {inr(l.outstandingAdvance)}</>}</div>
                <div className="flex flex-wrap gap-1">
                  <Button size="sm" variant="outline" onClick={() => setLabourDialog(l)}><Pencil className="h-3 w-3" /></Button>
                  <Button size="sm" onClick={() => setPayDialog({ type: "labour", labourer: l })}><Wallet className="mr-1 h-3 w-3" />{t("Pay Wages", "கூலி கொடு")}</Button>
                  <Button size="sm" variant="outline" onClick={() => {
                    const amt = prompt(t("Advance amount ₹", "முன்பணம் ₹")); if (amt) mutate.mutate({ method: "POST", url: "/api/labour/advances", body: { labourerId: l.id, amount: Number(amt) } });
                  }}>{t("Advance", "முன்பணம்")}</Button>
                  <Button size="sm" variant="ghost" onClick={() => mutate.mutate({ method: "PATCH", url: `/api/labour/${l.id}`, body: { isActive: !l.isActive } })}>
                    {l.isActive ? t("Deactivate", "முடக்கு") : t("Activate", "செயல்படுத்து")}</Button>
                </div>
              </CardContent></Card>
            ))}
          </div>
          {!labourers.length && <p className="py-8 text-center text-muted-foreground">{t("No labourers yet — add loading/cleaning/helpers here. No login needed.", "தொழிலாளர் இல்லை")}</p>}
        </TabsContent>

        <TabsContent value="attendance" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Label>{t("Date", "தேதி")}</Label>
            <Input type="date" className="w-44" value={attDate} onChange={(e) => { setAttDate(e.target.value); setAttMarks({}); setMusterMarks({}); }} />
            <Button variant="outline" onClick={() => {
              const m: any = {}; staff.filter((s: any) => s.isActive).forEach((s: any) => m[s.id] = "present"); setAttMarks(m);
              const lm: any = {}; labourers.filter((l: any) => l.isActive).forEach((l: any) => lm[l.id] = { status: "present", overtimeHours: 0, advanceGiven: 0 }); setMusterMarks(lm);
            }}><UserCheck className="mr-1 h-4 w-4" />{t("Mark all present", "அனைவரும் வருகை")}</Button>
            <Button variant="outline" onClick={async () => {
              const y = new Date(new Date(attDate).getTime() - 86400000).toISOString().slice(0, 10);
              const [a, m] = await Promise.all([api("GET", `/api/staff/attendance?date=${y}`), api("GET", `/api/labour/muster?from=${y}&to=${y}`)]);
              const am: any = {}; a.attendance.forEach((r: any) => am[r.userId] = r.status); setAttMarks(am);
              const lm: any = {}; m.muster.forEach((r: any) => lm[r.labourerId] = { status: r.status, overtimeHours: Number(r.overtimeHours), advanceGiven: 0 }); setMusterMarks(lm);
              toast({ title: t("Copied yesterday", "நேற்று நகல்") });
            }}>{t("Copy yesterday", "நேற்று நகல்")}</Button>
            <Button variant="outline" onClick={() => printReportDocument(attendanceDoc())}><Printer className="mr-1 h-4 w-4" />{t("Attendance Register", "வருகை பதிவேடு")}</Button>
          </div>
          <Card><CardHeader><CardTitle className="text-base">{t("Staff Attendance", "பணியாளர் வருகை")}</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {staff.filter((s: any) => s.isActive).map((s: any) => {
                const existing = (attQ.data?.attendance ?? []).find((a: any) => a.userId === s.id);
                const val = attMarks[s.id] ?? existing?.status ?? "";
                return <div key={s.id} className="flex flex-wrap items-center gap-2 border-b pb-2">
                  <div className="min-w-[180px] flex-1 font-medium">{s.nameTa || ""} {s.fullName || s.username}</div>
                  {["present", "half_day", "absent", "leave"].map((st) => (
                    <Button key={st} size="sm" variant={val === st ? "default" : "outline"}
                      onClick={() => setAttMarks({ ...attMarks, [s.id]: st })}>
                      {{ present: "Present / வருகை", half_day: "Half / அரை", absent: "Absent", leave: "Leave / விடுப்பு" }[st]}</Button>
                  ))}
                </div>;
              })}
              <Button onClick={() => mutate.mutate({ method: "POST", url: "/api/staff/attendance", body: { date: attDate,
                entries: Object.entries(attMarks).map(([userId, status]) => ({ userId: Number(userId), status })) } })}>
                <CalendarCheck className="mr-1 h-4 w-4" />{t("Save Staff Attendance", "வருகை சேமி")}</Button>
            </CardContent></Card>
          <Card><CardHeader><CardTitle className="text-base">{t("Labour Muster (daily wages)", "தொழிலாளர் வருகை / கூலி")}</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {labourers.filter((l: any) => l.isActive).map((l: any) => {
                const existing = (musterQ.data?.muster ?? []).find((m: any) => m.labourerId === l.id);
                const mark = musterMarks[l.id] ?? (existing ? { status: existing.status, overtimeHours: Number(existing.overtimeHours), advanceGiven: 0 } : {});
                const set = (patch: any) => setMusterMarks({ ...musterMarks, [l.id]: { ...mark, ...patch } });
                return <div key={l.id} className="flex flex-wrap items-center gap-2 border-b pb-2">
                  <div className="min-w-[180px] flex-1"><span className="font-medium">{l.nameTa || ""} {l.name}</span>
                    <span className="text-sm text-muted-foreground"> · {inr(Number(l.dailyWage))}/day</span></div>
                  {["present", "half_day", "absent"].map((st) => (
                    <Button key={st} size="sm" variant={mark.status === st ? "default" : "outline"} onClick={() => set({ status: st })}>
                      {{ present: "Present", half_day: "Half", absent: "Absent" }[st]}</Button>
                  ))}
                  <Input type="number" className="w-24" placeholder="OT hrs" value={mark.overtimeHours ?? ""} onChange={(e) => set({ overtimeHours: Number(e.target.value) })} />
                  <Input type="number" className="w-28" placeholder="Advance ₹" value={mark.advanceGiven ?? ""} onChange={(e) => set({ advanceGiven: Number(e.target.value) })} />
                </div>;
              })}
              <Button onClick={() => mutate.mutate({ method: "POST", url: "/api/labour/muster", body: { date: attDate,
                entries: Object.entries(musterMarks).filter(([, v]: any) => v.status).map(([labourerId, v]: any) => ({ labourerId: Number(labourerId), ...v })) } })}>
                <CalendarCheck className="mr-1 h-4 w-4" />{t("Save Muster", "வருகை சேமி")}</Button>
            </CardContent></Card>
        </TabsContent>

        <TabsContent value="payroll" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Label>{t("Month", "மாதம்")}</Label>
            <Input type="month" className="w-44" value={period} onChange={(e) => setPeriod(e.target.value)} />
            <Button variant="outline" onClick={printSalary}><Printer className="mr-1 h-4 w-4" />{t("Salary Register", "சம்பள பதிவேடு")}</Button>
            <Button variant="outline" onClick={() => pdfReport(salaryDoc(), "Salary_Register")}>PDF</Button>
            <Button variant="outline" onClick={() => printReportDocument(wageDoc())}><Printer className="mr-1 h-4 w-4" />{t("Wage Register", "கூலி பதிவேடு")}</Button>
            <Button variant="outline" onClick={() => pdfReport(wageDoc(), "Wage_Register")}>PDF</Button>
            <Button variant="outline" onClick={() => downloadCsv(`wage-register-${period}.csv`,
              ["Labourer", "Present", "Half", "Absent", "OT hrs", "Earned", "Pending"],
              (registerQ.data?.rows ?? []).map((r: any) => [r.labourer.name, r.present, r.half, r.absent, r.overtimeHours, r.earnedInPeriod, r.labourer.pendingPayable]))}>
              <Download className="mr-1 h-4 w-4" />{t("Wage Register Excel", "கூலி பதிவேடு")}</Button>
          </div>
          <Card><CardHeader><CardTitle className="text-base">{t("Staff Salary", "பணியாளர் சம்பளம்")} — {period}</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm"><thead><tr className="border-b text-left">
                <th className="py-2">Staff</th><th>Present/Half/Leave</th><th>Payable</th><th>Gross</th><th>Advance</th><th>Net</th><th></th></tr></thead>
                <tbody>{(payrollQ.data?.rows ?? []).map((r: any) => (
                  <tr key={r.staff.id} className="border-b">
                    <td className="py-2 font-medium">{r.staff.nameTa || ""} {r.staff.fullName}</td>
                    <td>{r.presentDays}/{r.halfDays}/{r.leaveDays}</td><td>{r.payableDays}</td>
                    <td>{inr(r.gross)}</td><td>{inr(r.outstandingAdvances)}</td>
                    <td><b>{inr(r.payroll ? Number(r.payroll.netAmount) : r.net)}</b></td>
                    <td><span className="flex gap-1">
                      <Button size="sm" variant="outline" onClick={() => printPayslip(r)}>{t("Payslip", "சம்பள ரசீது")}</Button>
                      {r.payroll?.status === "paid" ? <Badge>Paid</Badge> :
                      <Button size="sm" onClick={() => setPayDialog({ type: "salary", row: r })}><IndianRupee className="mr-1 h-3 w-3" />Pay</Button>}
                    </span></td>
                  </tr>))}</tbody></table>
            </CardContent></Card>
          <Card><CardHeader><CardTitle className="text-base">{t("Labour Wage Register", "தொழிலாளர் கூலி பதிவேடு")} — {period} · {t("Total cost", "மொத்தம்")}: {inr(registerQ.data?.totalCost ?? 0)}</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm"><thead><tr className="border-b text-left">
                <th className="py-2">Labourer</th><th>Work</th><th>Present/Half/Absent</th><th>OT hrs</th><th>Earned</th><th>Pending</th><th></th></tr></thead>
                <tbody>{(registerQ.data?.rows ?? []).map((r: any) => (
                  <tr key={r.labourer.id} className="border-b">
                    <td className="py-2 font-medium">{r.labourer.nameTa || ""} {r.labourer.name}</td>
                    <td>{WORK_TYPE_LABELS[r.labourer.workType]?.ta || r.labourer.workType}</td>
                    <td>{r.present}/{r.half}/{r.absent}</td><td>{r.overtimeHours}</td>
                    <td>{inr(r.earnedInPeriod)}</td><td><b>{inr(r.labourer.pendingPayable)}</b></td>
                    <td><span className="flex gap-1"><Button size="sm" variant="outline" onClick={() => printWageReceipt(r)}>{t("Receipt", "ரசீது")}</Button><Button size="sm" onClick={() => setPayDialog({ type: "labour", labourer: r.labourer })}>Pay</Button></span></td>
                  </tr>))}</tbody></table>
              {!!registerQ.data?.byWorkType && <p className="mt-2 text-sm text-muted-foreground">
                {Object.entries(registerQ.data.byWorkType).map(([k, v]: any) => `${WORK_TYPE_LABELS[k]?.ta || k}: ${inr(v)}`).join(" · ")}</p>}
            </CardContent></Card>
        </TabsContent>
      </Tabs>

      {staffDialog && <StaffForm initial={staffDialog} branches={branches} onClose={() => setStaffDialog(null)}
        onSave={(body: any) => { mutate.mutate(staffDialog.id
          ? { method: "PATCH", url: `/api/staff/${staffDialog.id}`, body }
          : { method: "POST", url: "/api/staff", body }); setStaffDialog(null); }} />}
      {labourDialog && <LabourForm initial={labourDialog} branches={branches} onClose={() => setLabourDialog(null)}
        onSave={(body: any) => { mutate.mutate(labourDialog.id
          ? { method: "PATCH", url: `/api/labour/${labourDialog.id}`, body }
          : { method: "POST", url: "/api/labour", body }); setLabourDialog(null); }} />}
      {payDialog && <PayForm dialog={payDialog} period={period} onClose={() => setPayDialog(null)}
        onSave={(body: any) => { mutate.mutate(payDialog.type === "salary"
          ? { method: "POST", url: "/api/staff/payroll/pay", body: { userId: payDialog.row.staff.id, period, ...body } }
          : { method: "POST", url: "/api/labour/payments", body: { labourerId: payDialog.labourer.id, ...body } }); setPayDialog(null); }} />}
      <Dialog open={!!tempPw} onOpenChange={() => setTempPw(null)}><DialogContent>
        <DialogHeader><DialogTitle>{t("Temporary Password (show once)", "தற்காலிக கடவுச்சொல்")}</DialogTitle></DialogHeader>
        <p className="rounded bg-muted p-3 text-center font-mono text-lg">{tempPw}</p>
        <p className="text-sm text-muted-foreground">{t("Staff must change it on first login. Share it privately.", "முதல் உள்நுழைவில் மாற்ற வேண்டும்.")}</p>
      </DialogContent></Dialog>
      <Dialog open={!!activity} onOpenChange={() => setActivity(null)}><DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{t("Staff Activity", "பணியாளர் செயல்பாடு")}</DialogTitle></DialogHeader>
        {activity && <div className="space-y-2 text-sm">
          <p>Sales: {activity.counts.sales} ({inr(activity.totals.sales)}) · Purchases: {activity.counts.purchases} ·
            Collections: {activity.counts.collections} ({inr(activity.totals.collections)}) · Expenses: {activity.counts.expenses} ({inr(activity.totals.expenses)})</p>
          {(activity.audit ?? []).slice(0, 30).map((a: any) => (
            <div key={a.id} className="border-b pb-1">{new Date(a.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} — {a.action}</div>))}
        </div>}
      </DialogContent></Dialog>
    </div>
  );
}

function Field({ label, ...props }: any) {
  return <div className="space-y-1"><Label>{label}</Label><Input {...props} /></div>;
}
function StaffForm({ initial, branches, onClose, onSave }: any) {
  const [f, setF] = useState<any>({ role: "cashier", salaryType: "monthly", branchIds: initial.branchIds ?? [], ...initial });
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  return <Dialog open onOpenChange={onClose}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
    <DialogHeader><DialogTitle>{initial.id ? "Edit Staff / பணியாளர் திருத்து" : "Add Staff / பணியாளர் சேர்"}</DialogTitle></DialogHeader>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Name (English) *" value={f.fullName ?? ""} onChange={(e: any) => set("fullName", e.target.value)} />
      <Field label="பெயர் (Tamil)" value={f.nameTa ?? ""} onChange={(e: any) => set("nameTa", e.target.value)} />
      <Field label="Mobile (username) *" value={f.mobile ?? ""} onChange={(e: any) => set("mobile", e.target.value)} />
      <Field label="Email" value={f.email ?? ""} onChange={(e: any) => set("email", e.target.value)} />
      <div className="space-y-1"><Label>Role / பணி</Label>
        <Select value={f.role} onValueChange={(v) => set("role", v)}><SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{Object.entries(STAFF_ROLE_INFO).map(([k, v]) => <SelectItem key={k} value={k}>{v.ta} / {v.en}</SelectItem>)}</SelectContent></Select>
        <p className="text-xs text-muted-foreground">{STAFF_ROLE_INFO[f.role]?.summaryTa} · {STAFF_ROLE_INFO[f.role]?.summaryEn}</p></div>
      <div className="space-y-1"><Label>Branch(es) / கிளை</Label>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button size="sm" variant={f.allBranches ? "default" : "outline"} onClick={() => set("allBranches", !f.allBranches)}>All branches</Button>
          {branches.map((b: any) => <Button key={b.id} size="sm" variant={(f.branchIds ?? []).includes(b.id) ? "default" : "outline"}
            onClick={() => set("branchIds", (f.branchIds ?? []).includes(b.id) ? f.branchIds.filter((x: number) => x !== b.id) : [...(f.branchIds ?? []), b.id])}>{b.name}</Button>)}
        </div></div>
      <Field label="Joining date" type="date" value={f.joiningDate ?? ""} onChange={(e: any) => set("joiningDate", e.target.value)} />
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1"><Label>Salary type</Label>
          <Select value={f.salaryType} onValueChange={(v) => set("salaryType", v)}><SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="monthly">Monthly / மாதம்</SelectItem><SelectItem value="daily">Daily / தினசரி</SelectItem></SelectContent></Select></div>
        <Field label="Salary ₹" type="number" value={f.salaryAmount ?? ""} onChange={(e: any) => set("salaryAmount", e.target.value)} />
      </div>
      <Field label="Address / முகவரி" value={f.address ?? ""} onChange={(e: any) => set("address", e.target.value)} />
      <Field label="Emergency contact name" value={f.emergencyName ?? ""} onChange={(e: any) => set("emergencyName", e.target.value)} />
      <Field label="Emergency phone" value={f.emergencyPhone ?? ""} onChange={(e: any) => set("emergencyPhone", e.target.value)} />
      <Field label={`Aadhaar (optional, masked) ${f.aadhaarMasked ?? ""}`} value={f.aadhaar ?? ""} onChange={(e: any) => set("aadhaar", e.target.value)} />
      <Field label={`Bank / UPI for salary (masked) ${f.bankMasked ?? ""}`} value={f.bankDetails ?? ""} onChange={(e: any) => set("bankDetails", e.target.value)} />
    </div>
    <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button>
      <Button onClick={() => onSave(f)}>Save / சேமி</Button></div>
  </DialogContent></Dialog>;
}
function LabourForm({ initial, branches, onClose, onSave }: any) {
  const [f, setF] = useState<any>({ workType: "loading", shopId: initial.shopId ?? branches[0]?.id, ...initial });
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  return <Dialog open onOpenChange={onClose}><DialogContent className="max-h-[90vh] overflow-y-auto">
    <DialogHeader><DialogTitle>{initial.id ? "Edit Labourer" : "Add Daily-Wage Labourer / தினக்கூலி தொழிலாளர்"}</DialogTitle></DialogHeader>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Name (English) *" value={f.name ?? ""} onChange={(e: any) => set("name", e.target.value)} />
      <Field label="பெயர் (Tamil)" value={f.nameTa ?? ""} onChange={(e: any) => set("nameTa", e.target.value)} />
      <Field label="Mobile (optional)" value={f.mobile ?? ""} onChange={(e: any) => set("mobile", e.target.value)} />
      <Field label="Place / Village / ஊர்" value={f.place ?? ""} onChange={(e: any) => set("place", e.target.value)} />
      <div className="space-y-1"><Label>Work type / வேலை</Label>
        <Select value={f.workType} onValueChange={(v) => set("workType", v)}><SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{WORK_TYPES.map((w) => <SelectItem key={w} value={w}>{WORK_TYPE_LABELS[w].ta} / {WORK_TYPE_LABELS[w].en}</SelectItem>)}</SelectContent></Select></div>
      <div className="space-y-1"><Label>Branch / கிளை</Label>
        <Select value={String(f.shopId ?? "")} onValueChange={(v) => set("shopId", Number(v))}><SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{branches.map((b: any) => <SelectItem key={b.id} value={String(b.id)}>{b.name}</SelectItem>)}</SelectContent></Select></div>
      <Field label="Daily wage ₹ *" type="number" value={f.dailyWage ?? ""} onChange={(e: any) => set("dailyWage", e.target.value)} />
      <Field label="Half-day wage ₹" type="number" value={f.halfDayWage ?? ""} onChange={(e: any) => set("halfDayWage", e.target.value)} />
      <Field label="Overtime ₹/hour" type="number" value={f.overtimePerHour ?? ""} onChange={(e: any) => set("overtimePerHour", e.target.value)} />
    </div>
    <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button>
      <Button onClick={() => onSave(f)}>Save / சேமி</Button></div>
  </DialogContent></Dialog>;
}
function PayForm({ dialog, period, onClose, onSave }: any) {
  const isSalary = dialog.type === "salary";
  const [f, setF] = useState<any>({
    paymentMode: "cash", sendWhatsApp: true,
    fromDate: `${period}-01`, toDate: istToday(),
    amountPaid: isSalary ? undefined : dialog.labourer.pendingPayable,
  });
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  return <Dialog open onOpenChange={onClose}><DialogContent>
    <DialogHeader><DialogTitle>{isSalary
      ? `Pay Salary — ${dialog.row.staff.fullName} (${period})`
      : `Pay Wages — ${dialog.labourer.name}`}</DialogTitle></DialogHeader>
    <div className="grid gap-3">
      {isSalary ? <>
        <p className="text-sm">Payable days {dialog.row.payableDays} · Gross {inr(dialog.row.gross)} · Advance {inr(dialog.row.outstandingAdvances)} · Net <b>{inr(dialog.row.net)}</b></p>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Overtime ₹" type="number" value={f.overtime ?? ""} onChange={(e: any) => set("overtime", Number(e.target.value))} />
          <Field label="Bonus ₹" type="number" value={f.bonus ?? ""} onChange={(e: any) => set("bonus", Number(e.target.value))} />
          <Field label="Deductions ₹" type="number" value={f.deductions ?? ""} onChange={(e: any) => set("deductions", Number(e.target.value))} />
        </div>
      </> : <>
        <p className="text-sm">Pending payable <b>{inr(dialog.labourer.pendingPayable)}</b> · Advance outstanding {inr(dialog.labourer.outstandingAdvance)}</p>
        <div className="grid grid-cols-2 gap-2">
          <Field label="From" type="date" value={f.fromDate} onChange={(e: any) => set("fromDate", e.target.value)} />
          <Field label="To" type="date" value={f.toDate} onChange={(e: any) => set("toDate", e.target.value)} />
          <Field label="Amount paid ₹" type="number" value={f.amountPaid ?? ""} onChange={(e: any) => set("amountPaid", Number(e.target.value))} />
          <Field label="Advance deduct ₹" type="number" value={f.advanceDeducted ?? ""} onChange={(e: any) => set("advanceDeducted", Number(e.target.value))} />
        </div>
      </>}
      <div className="space-y-1"><Label>Payment mode</Label>
        <Select value={f.paymentMode} onValueChange={(v) => set("paymentMode", v)}><SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{["cash", "upi", "bank", "cheque"].map((m) => <SelectItem key={m} value={m}>{m.toUpperCase()}</SelectItem>)}</SelectContent></Select></div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={!!f.sendWhatsApp} onChange={(e) => set("sendWhatsApp", e.target.checked)} />
        Send payslip on WhatsApp / வாட்ஸ்அப்பில் அனுப்பு</label>
      <p className="text-xs text-muted-foreground">Payment creates a {isSalary ? "Salary" : "Labour/Wages"} expense once (Profit &amp; Loss).</p>
    </div>
    <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button>
      <Button onClick={() => onSave(f)}>Pay / கொடு</Button></div>
  </DialogContent></Dialog>;
}
